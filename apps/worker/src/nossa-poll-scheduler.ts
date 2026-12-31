import { canRunFullOpenRecovery, processNossaFullOpenRecoverySlot } from './nossa-full-open-recovery';
import { discoverLegacyNossaRecoveryWindows, discoverNossaRecoveryWindows, readNossaBackgroundState, reviewNossaRecoveryWindow, reviewNossaWatchedTicket, seedNossaTicketWatch } from './nossa-reconciliation';
import { nextBackgroundReviewDelay, nextNossaBackgroundRequestAt, nossaFocusedBackgroundLimit, shouldPrioritizeManualIncident } from './nossa-incident-focus-priority';
import { reviewOpenInventory, reviewWeek, type ReviewRequest } from './nossa-review';
import { randomUUID } from 'node:crypto';
import type { SQL } from 'bun';
import { effectiveNossaRequestLimit, nossaManagedRequestLimit, nossaRateLimitFallbackMs, type NossaWindowResource } from '@dompis/contracts';
import type { NossaPageFetchInput, NossaPageFetchOptions, NossaPageFetchResult } from './nossa-client';
import { createNossaCircuitOpenResponse, fetchNossaWindowPage } from './nossa-client';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import { classifyNossaSyncFailure, runNossaSyncStream, type NossaSyncRunOrigin, type NossaSyncRunResult } from './nossa-sync-run';
import { NossaIncidentCsvDatabaseBusy, type PersistNossaIncidentDecision } from './nossa-sync-cycle';
import type { NossaRuntimeConfigResult } from './nossa-runtime-config';
import { createNossaRequestGate } from './nossa-request-gate';
import { createNossaRunTelemetry } from './nossa-run-telemetry';
import { readNossaSyncControl } from './nossa-sync-control';
import { processNossaHistoricalSlot } from './nossa-historical-scan';
import { advanceNossaIncidentCsv } from './nossa-incident-csv';
import { maintainNossaIncidentBatchQueue, processOneNossaIncidentBatchItem } from './nossa-incident-batch-queue';

const openPollIntervalMs = 2 * 60_000;
const closedPollIntervalMs = 5 * 60_000;
const openOverlapSeconds = 15 * 60;
const closedLookbackSeconds = 30 * 60;
const closedReconciliationLookbackSeconds = 24 * 60 * 60;
const closedReconciliationIntervalMs = 60 * 60_000;
const minimumPollGapMs = 10_000;
const pageLimit = 1000;
const manualIncidentPageLimit = 100;
export const nossaReviewIntervalMs = 10_000;
const pollLatenessToleranceMs = 15_000;
const catchUpSafetyMs = 2000;
const backgroundRequestTimeoutMs = 15_000;
const manualClosedTimeoutMs = 30_000;
const closedLookupCooldownMs = 120_000;

export function catchUpRequestTimeoutMs(timeUntilPoll: number, requestsPerMinute: number, maxTimeoutMs = backgroundRequestTimeoutMs): number | null {
	const available = Math.floor(timeUntilPoll - catchUpSafetyMs);
	if (available < Math.max(5000, Math.ceil(60_000 / requestsPerMinute))) return null;
	return Math.min(maxTimeoutMs, available);
}

export function recordClosedLookupOutcome(
	state: { timeouts: number; retryAt: number }, result: NossaSyncRunResult | undefined, now: number
) {
	if (result?.failureReason === 'transport_timeout' && result.telemetry.httpNetworkErrors > 0) {
		const timeouts = Math.min(3, state.timeouts + 1);
		return { timeouts, retryAt: timeouts === 3 ? now + closedLookupCooldownMs : 0 };
	}
	if ((result?.telemetry.upstreamAttempts ?? 0) > 0) return { timeouts: 0, retryAt: 0 };
	return state;
}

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

export function isNossaPollHealthy(result: NossaSyncRunResult | undefined): boolean {
	return result !== undefined && result.telemetry.httpSuccesses > 0 &&
		(result.scanState === 'observed_end' || result.failureReason === 'repeated_incident') &&
		result.telemetry.http429 === 0 && result.telemetry.httpNetworkErrors === 0 &&
		result.telemetry.httpServerErrors === 0;
}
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
	let activeTelemetry: ReturnType<typeof createNossaRunTelemetry> | null = null;
	const backgroundStarts: number[] = [];
	let focusUntil = 0;
	let backgroundHeldUntil = 0;
	const focusIsActive = () => now() < focusUntil;
	const recordBackgroundStart = () => {
		backgroundStarts.push(now());
		if (backgroundStarts.length > nossaFocusedBackgroundLimit) backgroundStarts.shift();
	};
	const requestGate = createNossaRequestGate(options.database, {
		requestsPerMinute: nossaManagedRequestLimit,
		// Keep the lease valid through a long Closed lookup and gate completion.
		leaseMs: manualClosedTimeoutMs + 5_000,
		managedControl: true,
		fetchImpl: options.fetchImpl ?? fetch,
		wait,
		onGateEvent: (event) => {
			const { type, ...fields } = event;
			console.info({ event: type, ...fields });
			activeTelemetry?.record(event);
			if (event.type === 'request_gate_retry_after' || event.type === 'request_gate_circuit_open') {
				backgroundHeldUntil = Math.max(backgroundHeldUntil, now() + event.retry_after_seconds * 1000);
			}
		}
	});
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
	let nextRecoveryRetryAt = 0;
	let nextLegacyReviewAt = 0;
	let backgroundTurn = 0;
	let consecutiveFocusTurns = 0;
	let focusYieldTurn = 0;
	let nextQueueMaintenanceAt = 0;
	let nextCsvAt = 0;
	let csvHasBatch = false;
	let fullRecoveryTurns = 0;
	let nextFullRecoveryAt = 0;
	let fullRecoveryReady = false;
	let fullRecoveryHealthRequired = 0;

	let exactTurn = 0;
	let closedLookup = { timeouts: 0, retryAt: 0 };

	const run = async (
		request: ReviewRequest,
		origin: NossaSyncRunOrigin = 'scheduled_poll',
		maxAttempts?: number,
		exactIncidentOnly = false,
		backgroundSlot?: { readonly remaining: () => number; readonly canStart: () => boolean },
		persistIncidentDecision?: PersistNossaIncidentDecision
	): Promise<ExactRunResult | undefined> => {
		const input: Omit<NossaPageFetchInput, 'offset'> = { ...request, baseUrl: options.config.baseUrl };
		const runStartedAt = performance.now();
		const telemetry = createNossaRunTelemetry();
		const runFetchImpl: FetchFunction = backgroundSlot
			? (input, init) => requestGate.tryBackground(input, init, backgroundSlot.canStart, recordBackgroundStart)
			: requestGate;
		let usedBackgroundPage = false;
		let blockedPage: NossaPageFetchResult | undefined;
		const rememberBlockedPage = (result: NossaPageFetchResult) => {
			if (!result.ok && ['rate_limited', 'unauthorized', 'circuit_open', 'request_gate_unavailable'].includes(result.reason)) {
				blockedPage = result;
			}
			return result;
		};
		activeTelemetry = telemetry;
		try {
			const mode = options.config.discoveryMode;
			const discovery = (mode === 'shadow' || mode === 'canary') && origin === 'scheduled_poll' && request.resource === 'nossa'
				? { mode, fetch: () => fetchNossaWindowPage({ ...input, offset: 0, limit: 100 },
					{ headers, fetchImpl: requestGate, discoveryHead: true, retryRateLimited: false }).then(rememberBlockedPage) }
				: undefined;
			const result = await runNossaSyncStream({
				...(discovery ? { discovery } : {}),
				database: options.database,
				resource: request.resource,
				origin,
				request: input,
				exactIncidentOnly,
				...(persistIncidentDecision ? { persistIncidentDecision } : {}),
				telemetry: telemetry.snapshot,
				fetchPage: (pageRequest) => {
					if (blockedPage) return Promise.resolve(blockedPage);
					if (usedBackgroundPage || (request.onePage && pageRequest.offset > 0)) {
						return Promise.resolve({ ok: false, reason: 'review_page_budget' });
					}
					const remaining = backgroundSlot?.remaining();
					if (remaining !== undefined && (remaining < 1 || !backgroundSlot?.canStart())) {
						return Promise.resolve({ ok: false, reason: 'waiting_for_poll_slot' });
					}
					if (backgroundSlot) usedBackgroundPage = true;
					return fetchNossaWindowPage({ ...pageRequest, baseUrl: options.config.baseUrl }, {
						headers, fetchImpl: runFetchImpl, retryRateLimited: false, ...(maxAttempts === undefined ? {} : { maxAttempts }),
						...(remaining === undefined ? {} : { timeoutMs: remaining })
					}).then(rememberBlockedPage);
				}
			});
			console.info({ event: 'nossa_sync_run_finished', ...buildNossaRunLogFields(request.resource, result),
				run_duration_ms: Math.max(0, Math.round(performance.now() - runStartedAt)), ...buildWorkerMemoryLogFields() });
			return result;
		} catch (error) {
			if (error instanceof NossaIncidentCsvDatabaseBusy) throw error;
			console.error({ event: 'nossa_sync_run_failed', resource: request.resource, error: 'sync_run_failed',
				database_error_code: classifyNossaSyncFailure(error, 'cycle'),
			run_duration_ms: Math.max(0, Math.round(performance.now() - runStartedAt)), ...buildWorkerMemoryLogFields() });
		} finally {
			activeTelemetry = null;
		}
	};
	const timeUntilPoll = () => Math.min(nextOpenAt, nextClosedAt) - now();
	const pollHealthy = { open: false, closed: false };
	const runPoll = async (stream: 'open' | 'closed', dueAt: number, request: ReviewRequest, maxAttempts?: number) => {
		const startedAt = now();
		const result = await run(request, 'scheduled_poll', maxAttempts);
		const finishedAt = now();
		console.info({ event: 'nossa_poll_timing', stream, scheduled_at_ms: dueAt > 0 ? dueAt : null,
			started_at_ms: startedAt, finished_at_ms: finishedAt,
			lateness_ms: dueAt > 0 ? Math.max(0, startedAt - dueAt) : null,
			gate_wait_ms: result?.telemetry.gateWaitMs ?? null, database_write_ms: result?.databaseWriteMs ?? null });
		pollHealthy[stream] = isNossaPollHealthy(result);
		if (pollHealthy[stream] && fullRecoveryHealthRequired > 0) fullRecoveryHealthRequired--;
		const cadence = stream === 'open' ? openPollIntervalMs : closedPollIntervalMs;
		const delayed = (dueAt > 0 && startedAt - dueAt > pollLatenessToleranceMs) ||
			finishedAt - startedAt > cadence + pollLatenessToleranceMs;
		if (!pollHealthy[stream] || delayed) {
			backgroundHeldUntil = Math.max(backgroundHeldUntil, now() + nossaRateLimitFallbackMs);
			console.info({ event: 'nossa_background_held', reason: delayed ? 'poll_late' : 'poll_unhealthy', stream });
		}
	};
	const nextBackgroundSlotAt = () => Math.max(nextNossaBackgroundRequestAt(backgroundStarts, focusIsActive()), backgroundHeldUntil);
	const backgroundReady = () => pollHealthy.open && pollHealthy.closed && now() >= nextBackgroundSlotAt();
	const slotRetryDelayMs = () => {
		const remaining = nextBackgroundSlotAt() - now();
		return remaining > 0 ? Math.max(1000, Math.min(8000, remaining)) : 8000;
	};
	const backgroundTimeout = (configuredRate: number, maxTimeoutMs = backgroundRequestTimeoutMs) => {
		const rate = effectiveNossaRequestLimit(configuredRate);
		// Leave room for the gate's next admission and for committing this page.
		return catchUpRequestTimeoutMs(timeUntilPoll() - Math.ceil(60_000 / rate), rate, maxTimeoutMs);
	};
	const runBackground = async (request: ReviewRequest, origin: NossaSyncRunOrigin, configuredRate: number,
		persistIncidentDecision?: PersistNossaIncidentDecision) => {
		const manualClosed = origin === 'incident_review' && request.resource === 'nossa_closed';
		const timeout = backgroundTimeout(configuredRate, manualClosed ? manualClosedTimeoutMs : backgroundRequestTimeoutMs);
		if (options.signal.aborted || !backgroundReady() || timeout === null ||
			(manualClosed && timeout < backgroundRequestTimeoutMs)) return null;
		const deadline = now() + timeout;
		const result = await run(request, origin, 1, origin === 'reconciliation', {
			remaining: () => Math.floor(deadline - now()),
			canStart: () => !options.signal.aborted && backgroundReady() &&
				now() < deadline && backgroundTimeout(configuredRate) !== null
		}, persistIncidentDecision);
		if ((result?.telemetry.httpServerErrors ?? 0) > 0 || result?.failureReason === 'request_gate_unavailable') {
			backgroundHeldUntil = Math.max(backgroundHeldUntil, now() + nossaRateLimitFallbackMs);
			console.info({ event: 'nossa_background_held', reason: 'upstream_or_gate_unhealthy' });
		}
		if (result?.failureReason === 'waiting_for_poll_slot') return null;
		if (origin === 'reconciliation' && request.resource === 'nossa_closed') {
			const previousRetryAt = closedLookup.retryAt;
			closedLookup = recordClosedLookupOutcome(closedLookup, result, now());
			if (closedLookup.retryAt !== previousRetryAt) {
				console.info({ event: closedLookup.retryAt > 0
					? 'nossa_exact_closed_cooldown' : 'nossa_exact_closed_cooldown_cleared',
					retry_at: closedLookup.retryAt > 0 ? new Date(closedLookup.retryAt).toISOString() : null });
			}
		}
		return result;
	};

	const runHistoricalSlot = async (configuredRate: number) => {
		const timeout = backgroundTimeout(configuredRate);
		if (timeout === null || !backgroundReady()) return false;
		const deadline = now() + timeout;
		const canStart = () => !options.signal.aborted && backgroundReady() &&
			now() < deadline && backgroundTimeout(configuredRate) !== null;
		const telemetry = createNossaRunTelemetry();
		activeTelemetry = telemetry;
		try {
			return await processNossaHistoricalSlot(options.database, {
				canStart,
				telemetry: telemetry.snapshot,
				fetch: (request) => fetchNossaWindowPage({ ...request, baseUrl: options.config.baseUrl }, {
					headers, maxAttempts: 1, retryRateLimited: false, timeoutMs: Math.max(1, Math.floor(deadline - now())),
					fetchImpl: (input, init) => requestGate.tryBackground(input, init, canStart, recordBackgroundStart)
				})
			});
		} finally {
			activeTelemetry = null;
			const snapshot = telemetry.snapshot();
			if (snapshot.httpServerErrors > 0) backgroundHeldUntil = Math.max(backgroundHeldUntil, now() + nossaRateLimitFallbackMs);
		}
	};

	const runFullRecoverySlot = async (configuredRate: number) => {
		if (now() < nextFullRecoveryAt || fullRecoveryHealthRequired > 0) return false;
		if (process.memoryUsage.rss() > 512 * 1024 * 1024) {
			nextFullRecoveryAt = now() + 120_000;
			return false;
		}
		if (!fullRecoveryReady) {
			try { fullRecoveryReady = await canRunFullOpenRecovery(options.database); }
			catch { /* Disabled for this interval; foreground polling keeps its turn. */ }
			if (!fullRecoveryReady) {
				nextFullRecoveryAt = now() + 60_000;
				console.warn({ event: 'nossa_full_open_recovery_not_ready' });
				return false;
			}
		}
		const timeout = backgroundTimeout(configuredRate);
		if (timeout === null || !backgroundReady()) return false;
		const deadline = now() + timeout;
		const canStart = () => !options.signal.aborted && backgroundReady() &&
			now() < deadline && backgroundTimeout(configuredRate) !== null;
		const telemetry = createNossaRunTelemetry();
		activeTelemetry = telemetry;
		try {
			const result = await processNossaFullOpenRecoverySlot(options.database, {
				maxRate: options.config.fullOpenRecoveryRate ?? 1,
				canStart, canCommit: () => !options.signal.aborted && timeUntilPoll() >= catchUpSafetyMs,
				telemetry: telemetry.snapshot,
				fetch: (request) => fetchNossaWindowPage({ ...request, baseUrl: options.config.baseUrl }, {
					headers, maxAttempts: 1, retryRateLimited: false, recoveryBodyLimit: 8 * 1024 * 1024,
					timeoutMs: Math.max(1, Math.floor(deadline - now())),
					fetchImpl: (input, init) => requestGate.tryBackground(input, init, canStart, recordBackgroundStart)
				})
			});
			if (result === 'idle') nextFullRecoveryAt = now() + 30_000;
			if (result === 'database_held') {
				nextFullRecoveryAt = now() + 120_000;
				fullRecoveryHealthRequired = 2;
			}
			return result !== 'idle';
		} catch {
			nextFullRecoveryAt = now() + 120_000;
			fullRecoveryHealthRequired = 2;
			console.warn({ event: 'nossa_full_open_recovery_slot_failed' });
			return false;
		} finally {
			activeTelemetry = null;
			const snapshot = telemetry.snapshot();
			if (snapshot.httpServerErrors > 0) backgroundHeldUntil = Math.max(backgroundHeldUntil, now() + nossaRateLimitFallbackMs);
		}
	};

	const maintainQueueWhenDue = async () => {
		if (now() < nextQueueMaintenanceAt) return;
		if (options.config.incidentCsv) {
			try { await advanceNossaIncidentCsv(options.database, false); }
			catch { console.error({ event: 'nossa_incident_csv_checkpoint_unavailable' }); }
		}
		try { await maintainNossaIncidentBatchQueue(options.database, now()); }
		catch { console.error({ event: 'nossa_incident_batch_queue_maintenance_failed' }); }
		nextQueueMaintenanceAt = now() + 60_000;
	};

	while (!options.signal.aborted) {
		let control: Awaited<ReturnType<typeof readNossaSyncControl>>;
		try {
			control = await readNossaSyncControl(options.database, options.config.incidentCsv);
			controlFailureLogged = false;
		} catch {
			if (!controlFailureLogged) console.error({ event: 'sync_worker_control_unavailable' });
			controlFailureLogged = true;
			await wait(1000);
			continue;
		}
		focusUntil = control.incidentFocusCsvRevision === null ? control.incidentFocusUntil?.getTime() ?? 0 : 0;
		if (!control.pollingEnabled) {
			await maintainQueueWhenDue();
			await wait(1000);
			continue;
		}
		if (requestGate.isAuthPaused()) {
			if (!authPauseLogged) {
				console.error({ event: 'nossa_sync_paused', reason: 'unauthorized' });
				authPauseLogged = true;
			}
			try {
				const [gate] = await options.database`SELECT auth_paused FROM public.sync_request_gate WHERE gate_key='nossa'`;
				if (gate?.auth_paused === false) {
					requestGate.clearAuthPause();
					pollHealthy.open = pollHealthy.closed = false;
					nextOpenAt = nextClosedAt = 0;
					authPauseLogged = false;
				}
			} catch {
				// Keep the local pause until the shared gate can be read again.
			}
			if (options.config.incidentCsv) await maintainQueueWhenDue();
			await wait(1000);
			continue;
		}
		let currentTime = now();
		if (currentTime >= nextOpenAt) {
			await runPoll('open', nextOpenAt, buildNossaPollRequests(currentTime).open);
			nextOpenAt = nextNossaPollAt(currentTime, now(), openPollIntervalMs);
		}
		if (options.signal.aborted) break;
		if (requestGate.isAuthPaused()) continue;
		currentTime = now();
		if (currentTime >= nextClosedAt) {
			const reconcile = currentTime >= nextClosedReconciliationAt;
			if (reconcile) nextClosedReconciliationAt = currentTime + closedReconciliationIntervalMs;
			await runPoll('closed', nextClosedAt, buildNossaPollRequests(currentTime, reconcile).closed, reconcile ? 1 : undefined);
			nextClosedAt = nextNossaPollAt(currentTime, now(), closedPollIntervalMs);
		}
		if (options.signal.aborted || requestGate.isAuthPaused()) continue;
		if (timeUntilPoll() > 5_000) await maintainQueueWhenDue();
		currentTime = now();
		if (currentTime >= nextReviewAt && backgroundTimeout(control.requestsPerMinute) !== null) {
			const foregroundDueAt = Math.min(nextOpenAt, nextClosedAt);
			try {
				const background = await readNossaBackgroundState(options.database);
				if (background.enabled && currentTime >= nextRecoveryDiscoveryAt) {
					await (options.config.coverageGapRecovery ? discoverNossaRecoveryWindows : discoverLegacyNossaRecoveryWindows)(
						options.database, options.config.recoveryRetry);
					nextRecoveryDiscoveryAt = now() + 60_000;
				}
				if (background.enabled && !background.seedComplete) await seedNossaTicketWatch(options.database);
				if (background.admitted && backgroundReady()) {
					const runReview = async (request: ReviewRequest, origin: NossaSyncRunOrigin) =>
						(await runBackground(request, origin, control.requestsPerMinute)) ?? undefined;
					const reviewRecovery = (preferRetry: boolean) => reviewNossaRecoveryWindow(options.database, now(), runReview,
						options.config.recoveryRetry ? {
							retryEnabled: preferRetry && now() >= nextRecoveryRetryAt,
							onRetry: () => { nextRecoveryRetryAt = now() + 60_000; }
						} : undefined);
					const runManualIncident = ({ resource, incident, persistDecision }: Pick<ReviewRequest, 'resource'> & {
						incident: string; persistDecision?: PersistNossaIncidentDecision
					}) => {
						const bound = formatNossaWibSecond(Math.floor(now() / 1000));
						return runBackground({ resource, incident, limit: manualIncidentPageLimit, dateFrom: bound, dateTo: bound },
							'incident_review', control.requestsPerMinute, persistDecision);
					};
					const manualFocus = focusIsActive();
					const csvFocus = control.incidentFocusCsvJobId && control.incidentFocusCsvRevision !== null &&
						now() < (control.incidentFocusUntil?.getTime() ?? 0)
						? { jobId: control.incidentFocusCsvJobId, revision: control.incidentFocusCsvRevision } : null;
					const focusActive = manualFocus || csvFocus !== null;
					const yieldFocus = focusActive && consecutiveFocusTurns >= 4;
					if (yieldFocus || !focusActive) consecutiveFocusTurns = 0;
					// The sixth CSV yield gives full recovery a turn even while the CSV queue stays busy.
					const turn = yieldFocus ? focusYieldTurn++ % (csvFocus ? 6 : 5) : backgroundTurn % 5;
					const runCsvSlot = async (focus?: { jobId: string; revision: number }): Promise<boolean> => {
						if (!options.config.incidentCsv || manualFocus || now() < nextCsvAt ||
							!backgroundReady() || timeUntilPoll() <= 8_000 || backgroundTimeout(control.requestsPerMinute) === null) return false;
						try {
							const csv = await advanceNossaIncidentCsv(options.database, true, focus);
							csvHasBatch = csv !== null;
							nextCsvAt = now() + (csv ? 1000 : 10_000);
							return csv !== null && backgroundReady() && backgroundTimeout(control.requestsPerMinute) !== null &&
								await processOneNossaIncidentBatchItem(options.database, queueWorkerId, now(),
									runManualIncident, null, false, slotRetryDelayMs, csv);
						} catch {
							csvHasBatch = false;
							nextCsvAt = now() + 60_000;
							console.error({ event: 'nossa_incident_csv_checkpoint_unavailable' });
							return false;
						}
					};
					const prioritizeManual = !yieldFocus && shouldPrioritizeManualIncident({ focusActive: manualFocus, turn, now: currentTime,
						nextManualQueueAt, backgroundReady: backgroundReady() });
					let processed = csvFocus !== null && !yieldFocus && await runCsvSlot(csvFocus);
					if (processed) consecutiveFocusTurns++;
					if (!processed && prioritizeManual) {
						processed = await processOneNossaIncidentBatchItem(options.database, queueWorkerId, currentTime, runManualIncident,
							manualFocus ? control.incidentFocusBatchId : null, options.config.incidentPermanentDelete === true, slotRetryDelayMs);
						if (manualFocus && processed) consecutiveFocusTurns++;
						nextManualQueueAt = now() + 5_000;
					}
					if (!processed && (!yieldFocus || turn === 5) && options.config.fullOpenRecovery && fullRecoveryTurns >= 5 &&
							now() >= nextFullRecoveryAt && fullRecoveryHealthRequired === 0) {
							fullRecoveryTurns = 0;
							if (await runFullRecoverySlot(control.requestsPerMinute)) {
								nextReviewAt = now() + nextBackgroundReviewDelay(background.enabled, focusActive);
								continue;
							}
						}
						backgroundTurn++;
						if (options.config.fullOpenRecovery) fullRecoveryTurns = Math.min(5, fullRecoveryTurns + 1);
						if (!processed && turn === 4) processed = await runHistoricalSlot(control.requestsPerMinute);
					if (!processed && !prioritizeManual && turn === 2 && currentTime >= nextManualQueueAt) {
						processed = await processOneNossaIncidentBatchItem(options.database, queueWorkerId, currentTime, runManualIncident,
							null, options.config.incidentPermanentDelete === true, slotRetryDelayMs);
						nextManualQueueAt = now() + 5_000;
					}
					if (!processed && turn === 3 && currentTime >= nextLegacyReviewAt) {
						if (reviewTurn++ % 2 === 0) {
							await reviewWeek(options.database, currentTime, runReview);
							processed = true;
						} else if (currentTime >= nextOpenInventoryAt) {
							nextOpenInventoryAt = await reviewOpenInventory(options.database, currentTime, runReview) ?? 0;
							processed = true;
						}
						nextLegacyReviewAt = now() + nossaReviewIntervalMs;
					}
					if (!processed && turn === 1 && !yieldFocus) processed = await runCsvSlot();
					if (!processed && background.enabled && backgroundReady() &&
						backgroundTimeout(control.requestsPerMinute) !== null) {
						if (turn === 0) processed = await reviewRecovery(true);
						if (!processed) {
							processed = await reviewNossaWatchedTicket(options.database, currentTime, runReview, {
								allowClosed: now() >= closedLookup.retryAt, preferUnverified: exactTurn++ % 4 !== 3
							});
						}
						if (!processed && turn !== 0) processed = await reviewRecovery(false);
					}
					if (!processed && (turn !== 1 || yieldFocus)) await runCsvSlot();
				}
				nextReviewAt = now() + nextBackgroundReviewDelay(background.enabled || csvHasBatch || control.incidentFocusCsvJobId !== null, focusIsActive());
			} catch {
				console.error({ event: 'nossa_background_reconciliation_failed' });
				nextReviewAt = now() + nossaReviewIntervalMs;
			} finally {
				const overrunMs = now() - foregroundDueAt;
				if (overrunMs > 0 && !options.signal.aborted) {
					console.info({ event: 'nossa_background_overrun', overrun_ms: overrunMs });
				}
			}
		} else if (currentTime >= nextReviewAt) {
			nextReviewAt = currentTime + 1000;
		}

		const nextRunAt = Math.min(nextOpenAt, nextClosedAt, nextReviewAt);
		await wait(Math.max(1, Math.min(1000, nextRunAt - now())));
	}
}
