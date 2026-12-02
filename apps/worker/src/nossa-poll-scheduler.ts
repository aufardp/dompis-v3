import { reviewOldIncident, reviewWeek, type ReviewRequest } from './nossa-review';
import type { SQL } from 'bun';
import type { NossaWindowResource } from '@dompis/contracts';
import type { NossaPageFetchInput, NossaPageFetchOptions } from './nossa-client';
import { fetchNossaWindowPage } from './nossa-client';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import { runNossaSyncStream } from './nossa-sync-run';
import type { NossaSyncCycleResult } from './nossa-sync-cycle';
import type { NossaRuntimeConfigResult } from './nossa-runtime-config';

const openPollIntervalMs = 2 * 60_000;
const closedPollIntervalMs = 5 * 60_000;
const openOverlapSeconds = 15 * 60;
const closedLookbackSeconds = 24 * 60 * 60;
const pageLimit = 1000;
export const nossaReviewIntervalMs = 10_000;

type EnabledNossaRuntimeConfig = Extract<NossaRuntimeConfigResult, { readonly ok: true; readonly enabled: true }>;
type FetchFunction = NonNullable<NossaPageFetchOptions['fetchImpl']>;
type WaitFunction = (milliseconds: number) => Promise<void>;

export function buildNossaPollRequests(nowMilliseconds: number) {
	if (!Number.isFinite(nowMilliseconds)) throw new Error('invalid_nossa_poll_clock');
	const end = Math.floor(nowMilliseconds / 1000);
	return {
		open: {
			resource: 'nossa' as const,
			dateFrom: formatNossaWibSecond(end - openOverlapSeconds),
			dateTo: formatNossaWibSecond(end),
			limit: pageLimit
		},
		closed: {
			resource: 'nossa_closed' as const,
			dateFrom: formatNossaWibSecond(end - closedLookbackSeconds),
			dateTo: formatNossaWibSecond(end),
			limit: pageLimit
		}
	};
}

export function buildNossaRunLogFields(resource: NossaWindowResource, result: NossaSyncCycleResult) {
	return {
		resource,
		scan_state: result.scanState,
		failure_reason: result.failureReason ?? null,
		pages_fetched: result.pagesFetched,
		projected: result.projected,
		rejected: result.rejected,
		coverage_proven: result.coverageProven
	};
}

function retryAfterMs(value: string | null, nowMilliseconds: number): number {
	if (value === null) return 0;
	const trimmed = value.trim();
	if (/^[0-9]+$/.test(trimmed)) {
		const delay = BigInt(trimmed) * 1000n;
		return Number(delay > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : delay);
	}
	const parsed = Date.parse(trimmed);
	return Number.isFinite(parsed) ? Math.max(0, parsed - nowMilliseconds) : 0;
}

function createRateLimitedFetch(
	requestsPerMinute: number,
	fetchImpl: FetchFunction,
	wait: WaitFunction,
	now: () => number
): FetchFunction {
	const spacingMs = Math.ceil(60_000 / requestsPerMinute);
	let requestAllowedAt = 0;
	return async (input, init) => {
		const delay = requestAllowedAt - now();
		if (delay > 0) await wait(delay);
		requestAllowedAt = now() + spacingMs;
		const response = await fetchImpl(input, init);
		const completedAt = now();
		requestAllowedAt = Math.max(completedAt + spacingMs,
			completedAt + retryAfterMs(response.headers.get('retry-after'), completedAt));
		return response;
	};
}

export interface NossaPollSchedulerOptions {
	readonly database: SQL;
	readonly config: EnabledNossaRuntimeConfig;
	readonly signal: AbortSignal;
	readonly fetchImpl?: FetchFunction;
	readonly wait?: WaitFunction;
	readonly now?: () => number;
}

/** Run open and recent-closed scans serially, with one shared request-rate gate and no checkpoint writes. */
export async function runNossaPollScheduler(options: NossaPollSchedulerOptions): Promise<void> {
	const now = options.now ?? Date.now;
	const wait = options.wait ?? ((milliseconds) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
	const rawFetch = options.fetchImpl ?? fetch;
	const fetchImpl = createRateLimitedFetch(options.config.requestsPerMinute, rawFetch, wait, now);
	const headers = new Headers();
	headers.set(options.config.apiKeyHeader, `${options.config.apiKeyPrefix}${options.config.apiKey}`);
	let nextOpenAt = 0;
	let nextClosedAt = 0;
	let nextReviewAt = 0;
	let reviewIncidentNext = true;

	const run = async (request: ReviewRequest) => {
		const input: Omit<NossaPageFetchInput, 'offset'> = { ...request, baseUrl: options.config.baseUrl };
		try {
			const result = await runNossaSyncStream({
				database: options.database,
				resource: request.resource,
				request: input,
				fetchPage: (pageRequest) => request.onePage && pageRequest.offset > 0
					? Promise.resolve({ ok: false, reason: 'review_page_budget' })
					: fetchNossaWindowPage({ ...pageRequest, baseUrl: options.config.baseUrl }, {
					headers,
					fetchImpl
				})
			});
			console.info({ event: 'nossa_sync_run_finished', ...buildNossaRunLogFields(request.resource, result) });
			return result;
		} catch {
			console.error({ event: 'nossa_sync_run_failed', resource: request.resource, error: 'sync_run_failed' });
		}
	};

	while (!options.signal.aborted) {
		let currentTime = now();
		if (currentTime >= nextOpenAt) {
			await run(buildNossaPollRequests(currentTime).open);
			nextOpenAt = now() + openPollIntervalMs;
		}
		if (options.signal.aborted) break;
		currentTime = now();
		if (currentTime >= nextClosedAt) {
			await run(buildNossaPollRequests(currentTime).closed);
			nextClosedAt = now() + closedPollIntervalMs;
		}
		currentTime = now();
		if (!options.signal.aborted && currentTime >= nextReviewAt && currentTime < Math.min(nextOpenAt, nextClosedAt)) {
			const review = reviewIncidentNext ? reviewOldIncident : reviewWeek;
			try {
				await review(options.database, currentTime, run);
			} catch {
				console.error({ event: 'nossa_review_failed', task: reviewIncidentNext ? 'incident' : 'week' });
			}
			reviewIncidentNext = !reviewIncidentNext;
			nextReviewAt = now() + nossaReviewIntervalMs;
		}
		const nextRunAt = Math.min(nextOpenAt, nextClosedAt, nextReviewAt);
		await wait(Math.max(1, Math.min(1000, nextRunAt - now())));
	}
}
