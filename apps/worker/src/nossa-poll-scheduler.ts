import { discoverNossaRecoveryWindows, readNossaBackgroundState, reviewNossaRecoveryWindow, reviewNossaWatchedTicket, seedNossaTicketWatch } from './nossa-reconciliation';
import { reviewOpenInventory, reviewWeek, type ReviewRequest } from './nossa-review';
import { randomUUID } from 'node:crypto';
import type { SQL } from 'bun';
import type { NossaWindowResource } from '@dompis/contracts';
import type { NossaPageFetchInput, NossaPageFetchOptions } from './nossa-client';
import { createNossaCircuitOpenResponse, fetchNossaWindowPage } from './nossa-client';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import { runNossaSyncStream, type NossaSyncRunOrigin, type NossaSyncRunResult } from './nossa-sync-run';
import type { NossaRuntimeConfigResult } from './nossa-runtime-config';
import { createNossaRequestGate } from './nossa-request-gate';
import { createNossaRunTelemetry } from './nossa-run-telemetry';
import { readNossaSyncControl } from './nossa-sync-control';
import { maintainNossaIncidentBatchQueue, processOneNossaIncidentBatchItem } from './nossa-incident-batch-queue';

const openPollIntervalMs = 2 * 60_000;
const closedPollIntervalMs = 5 * 60_000;
const openOverlapSeconds = 15 * 60;
const closedLookbackSeconds = 30 * 60;
const closedReconciliationLookbackSeconds = 24 * 60 * 60;
const closedReconciliationIntervalMs = 60 * 60_000;
const minimumPollGapMs = 10_000;
const pageLimit = 1000;
export const nossaReviewIntervalMs = 10_000;
const reconciliationRequestsPerMinute = 20;

type EnabledNossaRuntimeConfig = Extract<NossaRuntimeConfigResult, { readonly ok: true; readonly enabled: true }>;
type FetchFunction = NonNullable<NossaPageFetchOptions['fetchImpl']>;
type WaitFunction = (milliseconds: number) => Promise<void>;
type CircuitEvent = { readonly type: 'opened'; readonly cooldownMs: number } | { readonly type: 'recovered' };
type RateLimitedFetch = FetchFunction & {
	readonly isAuthPaused: () => boolean;
	readonly clearAuthPause: () => void;
	readonly isCircuitOpen: () => boolean;
};
type ExactRunResult = NossaSyncRunResult;
const circuitFailureThreshold = 3;
const circuitCooldownMs = 30_000;

export function nextNossaPollAt(startedAt: number, finishedAt: number, intervalMs: number): number {
	return Math.max(startedAt + intervalMs, finishedAt + minimumPollGapMs);
}

export function buildNossaPollRequests(nowMilliseconds: number, reconcileClosed = false) {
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
			dateFrom: formatNossaWibSecond(end - (reconcileClosed ? closedReconciliationLookbackSeconds : closedLookbackSeconds)),
			dateTo: formatNossaWibSecond(end),
			limit: pageLimit
		}
	};
}

export function buildNossaRunLogFields(resource: NossaWindowResource, result: NossaSyncRunResult) {
	return {
		resource,
		scan_state: result.scanState,
		failure_reason: result.failureReason ?? null,
		pages_fetched: result.pagesFetched,
		projected: result.projected,
		rejected: result.rejected,
		inserted: result.inserted,
		updated: result.updated,
		unchanged: result.unchanged,
		database_write_ms: result.databaseWriteMs ?? null,
		first_page_to_commit_ms: result.firstPageToCommitMs ?? null,
		...(result.discovery ? { discovery: result.discovery } : {}),
		coverage_proven: result.coverageProven
	};
}

export function buildWorkerMemoryLogFields() {
	const memory = process.memoryUsage();
	const megabytes = (bytes: number) => Math.max(0, Math.round(bytes / (1024 * 1024)));
	return {
		worker_rss_mb: megabytes(memory.rss),
		worker_heap_used_mb: megabytes(memory.heapUsed),
		worker_external_mb: megabytes(memory.external)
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

export function createRateLimitedFetch(
	requestsPerMinute: number,
	fetchImpl: FetchFunction,
	wait: WaitFunction,
	now: () => number,
	onCircuitEvent: (event: CircuitEvent) => void = () => undefined,
	trackRetryAfter = true
): RateLimitedFetch {
	const spacingMs = Math.ceil(60_000 / requestsPerMinute);
	let requestAllowedAt = 0;
	let authPaused = false;
	let consecutiveFailures = 0;
	let circuitUntil: number | null = null;
	let probeInFlight = false;
	const openCircuit = (at: number) => {
		circuitUntil = at + circuitCooldownMs;
		consecutiveFailures = circuitFailureThreshold;
		onCircuitEvent({ type: 'opened', cooldownMs: circuitCooldownMs });
	};
	const limitedFetch: FetchFunction = async (input, init) => {
		if (authPaused) return new Response(null, { status: 401 });
		const circuitTime = now();
		if (circuitUntil !== null && circuitTime < circuitUntil) {
			return createNossaCircuitOpenResponse(Math.max(1, Math.ceil((circuitUntil - circuitTime) / 1000)));
		}
		if (probeInFlight) return createNossaCircuitOpenResponse(1);
		const delay = requestAllowedAt - now();
		if (delay > 0) await wait(delay);
		requestAllowedAt = now() + spacingMs;
		const isRecoveryProbe = circuitUntil !== null;
		if (isRecoveryProbe) probeInFlight = true;
		let response: Response;
		try {
			response = await fetchImpl(input, init);
		} catch (error) {
			consecutiveFailures += 1;
			if (isRecoveryProbe || consecutiveFailures >= circuitFailureThreshold) {
				openCircuit(now());
			}
			throw error;
		} finally {
			if (isRecoveryProbe) probeInFlight = false;
		}
		const completedAt = now();
		if (response.status === 401) authPaused = true;
		if (response.status >= 500) {
			consecutiveFailures += 1;
			if (isRecoveryProbe || consecutiveFailures >= circuitFailureThreshold) {
				openCircuit(completedAt);
			}
		} else {
			consecutiveFailures = 0;
			if (isRecoveryProbe) {
				circuitUntil = null;
				onCircuitEvent({ type: 'recovered' });
			}
		}
		requestAllowedAt = Math.max(completedAt + spacingMs,
			completedAt + (trackRetryAfter ? retryAfterMs(response.headers.get('retry-after'), completedAt) : 0));
		return response;
	};
	return Object.assign(limitedFetch, {
		isAuthPaused: () => authPaused,
		clearAuthPause: () => { authPaused = false; },
		isCircuitOpen: () => circuitUntil !== null || probeInFlight
	});
}

export interface NossaPollSchedulerOptions {
	readonly database: SQL;
	readonly workerId?: string;
	readonly config: EnabledNossaRuntimeConfig;
	readonly signal: AbortSignal;
	readonly fetchImpl?: FetchFunction;
	readonly wait?: WaitFunction;
	readonly now?: () => number;
}

/** Run open and recent-closed scans serially, with one shared request-rate gate and no checkpoint writes. */
export async function runNossaPollScheduler(options: NossaPollSchedulerOptions): Promise<void> {
	const now = options.now ?? Date.now;
	const queueWorkerId = options.workerId ?? randomUUID();
	const wait = options.wait ?? ((milliseconds) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
	let activeScheduledTelemetry: ReturnType<typeof createNossaRunTelemetry> | null = null;
	let activeBackgroundTelemetry: ReturnType<typeof createNossaRunTelemetry> | null = null;
	let backgroundRunLock: Promise<void> = Promise.resolve();
	const requestGate = createNossaRequestGate(options.database, {
		requestsPerMinute: 50,
		managedControl: true,
		fetchImpl: options.fetchImpl ?? fetch,
		wait,
		onGateEvent: (event) => {
			const { type, ...fields } = event;
			console.info({ event: type, ...fields });
			activeScheduledTelemetry?.record(event);
		}
	});
	// The database gate owns the configurable rate; this local guard enforces only the provider maximum.
	const fetchImpl = createRateLimitedFetch(50, requestGate, wait, now, (event) => {
		if (event.type === 'opened') {
			console.error({ event: 'nossa_sync_circuit_open', cooldown_seconds: event.cooldownMs / 1000 });
		} else {
			console.info({ event: 'nossa_sync_circuit_recovered' });
		}
	}, false);
	const reconciliationGate = createNossaRequestGate(options.database, {
		requestsPerMinute: reconciliationRequestsPerMinute,
		managedControl: true,
		fetchImpl: options.fetchImpl ?? fetch,
		wait,
		onGateEvent: (event) => {
			const { type, ...fields } = event;
			console.info({ event: type, ...fields });
			activeBackgroundTelemetry?.record(event);
		}
	});
	const reconciliationFetchImpl = createRateLimitedFetch(reconciliationRequestsPerMinute, reconciliationGate, wait, now, () => undefined, false);
	const headers = new Headers();
	headers.set(options.config.apiKeyHeader, `${options.config.apiKeyPrefix}${options.config.apiKey}`);
	let nextOpenAt = 0;
	let nextClosedAt = 0;
	let nextClosedReconciliationAt = 0;
	let nextReviewAt = 0;
	let nextOpenInventoryAt = 0;
	let reviewTurn = 0;
	let authPauseLogged = false;
	let controlFailureLogged = false;
	let nextManualQueueAt = 0;
	let nextRecoveryDiscoveryAt = 0;
	let nextLegacyReviewAt = 0;
	let backgroundTurn = 0;
	let nextQueueMaintenanceAt = 0;
	let initialScheduledPollsComplete = false;

	const run = async (
		request: ReviewRequest,
		origin: NossaSyncRunOrigin = 'scheduled_poll',
		maxAttempts?: number,
		exactIncidentOnly = false
	): Promise<ExactRunResult | undefined> => {
		const previousBackgroundRun = origin === 'scheduled_poll' ? null : backgroundRunLock;
		let releaseBackgroundRun: (() => void) | undefined;
		if (previousBackgroundRun) {
			backgroundRunLock = new Promise<void>((resolve) => { releaseBackgroundRun = resolve; });
			await previousBackgroundRun;
		}
		const input: Omit<NossaPageFetchInput, 'offset'> = { ...request, baseUrl: options.config.baseUrl };
		const runStartedAt = performance.now();
		const telemetry = createNossaRunTelemetry();
		const runFetchImpl = origin === 'scheduled_poll' ? fetchImpl : reconciliationFetchImpl;
		if (origin === 'scheduled_poll') activeScheduledTelemetry = telemetry;
		else activeBackgroundTelemetry = telemetry;
		try {
			const mode = options.config.discoveryMode;
			const discovery = (mode === 'shadow' || mode === 'canary') && origin === 'scheduled_poll' && request.resource === 'nossa'
				? { mode, fetch: () => fetchNossaWindowPage({ ...input, offset: 0, limit: 100 },
					{ headers, fetchImpl, discoveryHead: true }) }
				: undefined;
			const result = await runNossaSyncStream({
				...(discovery ? { discovery } : {}),
				database: options.database,
				resource: request.resource,
				origin,
				request: input,
				exactIncidentOnly,
				telemetry: telemetry.snapshot,
				fetchPage: (pageRequest) => request.onePage && pageRequest.offset > 0
					? Promise.resolve({ ok: false, reason: 'review_page_budget' })
					: fetchNossaWindowPage({ ...pageRequest, baseUrl: options.config.baseUrl }, {
						headers, fetchImpl: runFetchImpl, ...(maxAttempts === undefined ? {} : { maxAttempts })
					})
			});
			console.info({ event: 'nossa_sync_run_finished', ...buildNossaRunLogFields(request.resource, result),
				run_duration_ms: Math.max(0, Math.round(performance.now() - runStartedAt)), ...buildWorkerMemoryLogFields() });
			return result;
		} catch {
			console.error({ event: 'nossa_sync_run_failed', resource: request.resource, error: 'sync_run_failed',
			run_duration_ms: Math.max(0, Math.round(performance.now() - runStartedAt)), ...buildWorkerMemoryLogFields() });
		} finally {
			if (origin === 'scheduled_poll') activeScheduledTelemetry = null;
			else activeBackgroundTelemetry = null;
			releaseBackgroundRun?.();
		}
	};
	const runReview = (request: ReviewRequest, origin: NossaSyncRunOrigin) => run(request, origin, 1);

	// Keep watch verification moving during long paginated polls. Its requests still
	// pass through the same durable database gate, with an additional 20/min cap.
	const reconciliationLoop = async (): Promise<void> => {
		while (!options.signal.aborted) {
			try {
				if (!initialScheduledPollsComplete) {
					await wait(250);
					continue;
				}
				const control = await readNossaSyncControl(options.database);
				if (!control.pollingEnabled) {
					await wait(1000);
					continue;
				}
				const background = await readNossaBackgroundState(options.database);
				if (!background.enabled) {
					await wait(1000);
					continue;
				}
				await seedNossaTicketWatch(options.database);
				if (!background.admitted || reconciliationFetchImpl.isAuthPaused() || reconciliationFetchImpl.isCircuitOpen()) {
					await wait(500);
					continue;
				}
				const found = await reviewNossaWatchedTicket(options.database, now(), (request, origin) => run(request, origin, 1, true));
				if (!found) await wait(1000);
			} catch {
				console.error({ event: 'nossa_reconciliation_loop_failed' });
				await wait(1000);
			}
		}
	};
	const reconciliationTask = reconciliationLoop();

	while (!options.signal.aborted) {
		let control: Awaited<ReturnType<typeof readNossaSyncControl>>;
		try {
			control = await readNossaSyncControl(options.database);
			controlFailureLogged = false;
		} catch {
			if (!controlFailureLogged) console.error({ event: 'sync_worker_control_unavailable' });
			controlFailureLogged = true;
			await wait(1000);
			continue;
		}
		if (!control.pollingEnabled) {
			if (now() >= nextQueueMaintenanceAt) {
				try { await maintainNossaIncidentBatchQueue(options.database, now()); }
				catch { console.error({ event: 'nossa_incident_batch_queue_maintenance_failed' }); }
				nextQueueMaintenanceAt = now() + 60_000;
			}
			await wait(1000);
			continue;
		}
		if (fetchImpl.isAuthPaused()) {
			if (!authPauseLogged) {
				console.error({ event: 'nossa_sync_paused', reason: 'unauthorized' });
				authPauseLogged = true;
			}
			try {
				const [gate] = await options.database`SELECT auth_paused FROM public.sync_request_gate WHERE gate_key='nossa'`;
				if (gate?.auth_paused === false) {
					fetchImpl.clearAuthPause();
					authPauseLogged = false;
				}
			} catch {
				// Keep the local pause until the shared gate can be read again.
			}
			await wait(1000);
			continue;
		}
		let currentTime = now();
		if (currentTime >= nextOpenAt) {
			await run(buildNossaPollRequests(currentTime).open, 'scheduled_poll');
			nextOpenAt = nextNossaPollAt(currentTime, now(), openPollIntervalMs);
		}
		if (options.signal.aborted) break;
		if (fetchImpl.isAuthPaused()) continue;
		currentTime = now();
		if (currentTime >= nextClosedAt) {
			const reconcile = currentTime >= nextClosedReconciliationAt;
			if (reconcile) nextClosedReconciliationAt = currentTime + closedReconciliationIntervalMs;
			await run(buildNossaPollRequests(currentTime, reconcile).closed, 'scheduled_poll', reconcile ? 1 : undefined);
			nextClosedAt = nextNossaPollAt(currentTime, now(), closedPollIntervalMs);
		}
		initialScheduledPollsComplete = true;
		if (options.signal.aborted || fetchImpl.isAuthPaused()) continue;
		currentTime = now();
		if (currentTime >= nextReviewAt && Math.min(nextOpenAt, nextClosedAt) - currentTime >= 35_000 &&
			!fetchImpl.isCircuitOpen()) {
			try {
				const background = await readNossaBackgroundState(options.database);
				if (background.enabled && currentTime >= nextRecoveryDiscoveryAt) {
					await discoverNossaRecoveryWindows(options.database);
					nextRecoveryDiscoveryAt = now() + 60_000;
				}
				if (background.admitted) {
					const turn = backgroundTurn++ % 3;
					let processed = false;
					if (turn === 1 && currentTime >= nextManualQueueAt) {
						processed = await processOneNossaIncidentBatchItem(options.database, queueWorkerId, currentTime, ({ resource, incident }) => {
							const bound = formatNossaWibSecond(Math.floor(now() / 1000));
							return run({ resource, incident, limit: pageLimit, dateFrom: bound, dateTo: bound }, 'incident_review', 1);
						});
						nextManualQueueAt = now() + 5_000;
					}
					if (!processed && turn === 2 && background.enabled) {
						processed = await reviewNossaRecoveryWindow(options.database, currentTime, runReview);
					}
					if (!processed && currentTime >= nextLegacyReviewAt && turn === 2) {
						if (reviewTurn++ % 2 === 0) {
							await reviewWeek(options.database, currentTime, runReview);
							processed = true;
						} else if (currentTime >= nextOpenInventoryAt) {
							nextOpenInventoryAt = await reviewOpenInventory(options.database, currentTime, runReview) ?? 0;
							processed = true;
						}
						nextLegacyReviewAt = now() + nossaReviewIntervalMs;
					}
				}
				nextReviewAt = now() + (background.enabled ? 1_000 : nossaReviewIntervalMs);
			} catch {
				console.error({ event: 'nossa_background_reconciliation_failed' });
				nextReviewAt = now() + nossaReviewIntervalMs;
			}
		} else if (currentTime >= nextReviewAt) {
			nextReviewAt = currentTime + 1000;
		}

		const nextRunAt = Math.min(nextOpenAt, nextClosedAt, nextReviewAt);
		await wait(Math.max(1, Math.min(1000, nextRunAt - now())));
	}
	await reconciliationTask;
}
