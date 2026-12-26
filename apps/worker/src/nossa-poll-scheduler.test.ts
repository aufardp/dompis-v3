import { expect, test } from 'bun:test';
import * as pollScheduler from './nossa-poll-scheduler';
import { buildNossaPollRequests, buildNossaRunLogFields, buildWorkerMemoryLogFields, nextNossaPollAt, nossaReviewIntervalMs } from './nossa-poll-scheduler';
import type { NossaSyncRunResult } from './nossa-sync-run';

type PausableFetch = ((input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) & {
	isAuthPaused(): boolean;
	isCircuitOpen(): boolean;
};

test('builds recent windows and keeps a separate 24-hour closed reconciliation in WIB', () => {
	const now = Date.parse('2026-12-02T03:00:00.000Z');
	const requests = buildNossaPollRequests(now);
	expect(requests.open).toMatchObject({
		resource: 'nossa', dateFrom: '2026-12-02 09:45:00', dateTo: '2026-12-02 10:00:00', limit: 1000
	});
	expect(requests.closed).toMatchObject({
		resource: 'nossa_closed', dateFrom: '2026-12-02 09:30:00', dateTo: '2026-12-02 10:00:00', limit: 1000
	});
	expect(buildNossaPollRequests(now, true).closed).toMatchObject({
		resource: 'nossa_closed', dateFrom: '2026-12-01 10:00:00', dateTo: '2026-12-02 10:00:00', limit: 1000
	});
});

test('counts polling interval from start and leaves a short gap after an overrun', () => {
	expect(nextNossaPollAt(1000, 31_000, 120_000)).toBe(121_000);
	expect(nextNossaPollAt(1000, 136_000, 120_000)).toBe(146_000);
});

test('includes only the sanitized internal scan failure code in run log fields', () => {
	const result = {
		scanState: 'failed', observations: [], rejections: [], pagesFetched: 0, rejected: 0, projected: 0,
		coverageProven: false, checkpointEligible: false, failureReason: 'status_date_order_regression',
		runId: '00000000-0000-4000-8000-000000000001', inserted: 0, updated: 0, unchanged: 0,
		telemetry: { upstreamAttempts: 0, httpSuccesses: 0, httpRedirects: 0, httpClientErrors: 0, httpServerErrors: 0,
			httpNetworkErrors: 0, http429: 0, gateWaitMs: 0, gateWaitMaxMs: 0, gateDatabaseMs: 0, gateDatabaseMaxMs: 0,
			httpResponseMs: 0, httpResponseMaxMs: 0, retryAfterCount: 0, circuitOpenCount: 0, authPauseCount: 0 }
	} as NossaSyncRunResult;
	expect(buildNossaRunLogFields('nossa_closed', result)).toEqual({
		resource: 'nossa_closed', scan_state: 'failed', failure_reason: 'status_date_order_regression',
		pages_fetched: 0, projected: 0, rejected: 0, inserted: 0, updated: 0, unchanged: 0,
		database_write_ms: null, first_page_to_commit_ms: null, coverage_proven: false
	});
});

test('schedules reconciliation turns at ten-second intervals under the shared request limiter', () => {
	expect(nossaReviewIntervalMs).toBe(10_000);
});

test('reports bounded process memory fields without source identifiers', () => {
	const memory = buildWorkerMemoryLogFields();
	expect(memory.worker_rss_mb).toBeGreaterThanOrEqual(0);
	expect(memory.worker_heap_used_mb).toBeGreaterThanOrEqual(0);
	expect(memory.worker_external_mb).toBeGreaterThanOrEqual(0);
	expect(JSON.stringify(memory)).not.toMatch(/incident|payload|token/i);
});

test('a 401 pauses the shared limiter and prevents subsequent network requests', async () => {
	const factory = Reflect.get(pollScheduler, 'createRateLimitedFetch') as (
		requestsPerMinute: number,
		fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
		wait: (milliseconds: number) => Promise<void>,
		now: () => number
	) => PausableFetch;
	expect(typeof factory).toBe('function');
	let now = 1_000;
	let networkRequests = 0;
	const waits: number[] = [];
	const limitedFetch = factory(20, async () => {
		networkRequests += 1;
		return new Response(null, { status: 401 });
	}, async (milliseconds) => {
		waits.push(milliseconds);
		now += milliseconds;
	}, () => now);

	const first = await limitedFetch('https://provider.invalid/nossa');
	const second = await limitedFetch('https://provider.invalid/nossa-closed');
	const third = await limitedFetch('https://provider.invalid/nossa');

	expect([first.status, second.status, third.status]).toEqual([401, 401, 401]);
	expect(limitedFetch.isAuthPaused()).toBe(true);
	expect(networkRequests).toBe(1);
	expect(waits).toEqual([]);
});

test('Retry-After from one resource delays the next resource through the shared limiter', async () => {
	const factory = Reflect.get(pollScheduler, 'createRateLimitedFetch') as (
		requestsPerMinute: number,
		fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
		wait: (milliseconds: number) => Promise<void>,
		now: () => number
	) => PausableFetch;
	let now = 1_000;
	const requestTimes: number[] = [];
	const waits: number[] = [];
	const limitedFetch = factory(20, async () => {
		requestTimes.push(now);
		return requestTimes.length === 1
			? new Response(null, { status: 429, headers: { 'Retry-After': '7' } })
			: new Response(null, { status: 200 });
	}, async (milliseconds) => {
		waits.push(milliseconds);
		now += milliseconds;
	}, () => now);

	const limited = await limitedFetch('https://provider.invalid/nossa');
	const nextResource = await limitedFetch('https://provider.invalid/nossa-closed');

	expect([limited.status, nextResource.status]).toEqual([429, 200]);
	expect(requestTimes).toEqual([1_000, 8_000]);
	expect(waits).toEqual([7_000]);
});

test('opens a shared circuit after repeated transport failures and closes it after one recovery probe', async () => {
	const factory = Reflect.get(pollScheduler, 'createRateLimitedFetch') as (
		requestsPerMinute: number,
		fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
		wait: (milliseconds: number) => Promise<void>,
		now: () => number
	) => PausableFetch;
	let now = 1_000;
	let networkRequests = 0;
	const requestTimes: number[] = [];
	const waits: number[] = [];
	const limitedFetch = factory(20, async () => {
		networkRequests += 1;
		requestTimes.push(now);
		if (networkRequests <= 2) return new Response(null, { status: 502 });
		if (networkRequests === 3) throw new DOMException('timeout', 'TimeoutError');
		return new Response(null, { status: 200 });
	}, async (milliseconds) => {
		waits.push(milliseconds);
		now += milliseconds;
	}, () => now);
	expect(typeof limitedFetch.isCircuitOpen).toBe('function');

	await limitedFetch('https://provider.invalid/nossa');
	await limitedFetch('https://provider.invalid/nossa-closed');
	let timedOut = false;
	try { await limitedFetch('https://provider.invalid/nossa'); }
	catch { timedOut = true; }
	const blocked = await limitedFetch('https://provider.invalid/nossa-closed');

	expect(timedOut).toBe(true);
	expect(limitedFetch.isCircuitOpen()).toBe(true);
	expect(blocked.status).toBe(503);
	expect(blocked.headers.get('retry-after')).toBe('30');
	expect(networkRequests).toBe(3);
	expect(waits).toEqual([3_000, 3_000]);

	now = 37_000;
	const recoveryProbe = await limitedFetch('https://provider.invalid/nossa');

	expect(recoveryProbe.status).toBe(200);
	expect(limitedFetch.isCircuitOpen()).toBe(false);
	expect(networkRequests).toBe(4);
	expect(requestTimes).toEqual([1_000, 4_000, 7_000, 37_000]);
});

test('reopens the shared circuit when the recovery probe still returns a server error', async () => {
	const factory = Reflect.get(pollScheduler, 'createRateLimitedFetch') as (
		requestsPerMinute: number,
		fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
		wait: (milliseconds: number) => Promise<void>,
		now: () => number
	) => PausableFetch;
	let now = 1_000;
	let networkRequests = 0;
	const limitedFetch = factory(20, async () => {
		networkRequests += 1;
		return new Response(null, { status: networkRequests <= 3 ? 502 : 503 });
	}, async (milliseconds) => { now += milliseconds; }, () => now);

	await limitedFetch('https://provider.invalid/nossa');
	await limitedFetch('https://provider.invalid/nossa');
	await limitedFetch('https://provider.invalid/nossa');
	now = 37_000;
	const failedProbe = await limitedFetch('https://provider.invalid/nossa');
	const blocked = await limitedFetch('https://provider.invalid/nossa-closed');

	expect(failedProbe.status).toBe(503);
	expect(limitedFetch.isCircuitOpen()).toBe(true);
	expect(blocked.status).toBe(503);
	expect(blocked.headers.get('retry-after')).toBe('30');
	expect(networkRequests).toBe(4);
});

test('emits sanitized events when the circuit opens and recovers', async () => {
	const factory = Reflect.get(pollScheduler, 'createRateLimitedFetch') as (
		requestsPerMinute: number,
		fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
		wait: (milliseconds: number) => Promise<void>,
		now: () => number,
		onCircuitEvent: (event: { readonly type: 'opened' | 'recovered'; readonly cooldownMs?: number }) => void
	) => PausableFetch;
	let now = 1_000;
	let requests = 0;
	const events: { type: 'opened' | 'recovered'; cooldownMs?: number }[] = [];
	const limitedFetch = factory(20, async () => {
		requests += 1;
		return requests <= 3 ? new Response(null, { status: 502 }) : new Response(null, { status: 200 });
	}, async (milliseconds) => { now += milliseconds; }, () => now, (event) => events.push(event));
	await limitedFetch('https://provider.invalid/nossa');
	await limitedFetch('https://provider.invalid/nossa');
	await limitedFetch('https://provider.invalid/nossa');
	now = 37_000;
	await limitedFetch('https://provider.invalid/nossa');

	expect(events).toEqual([
		{ type: 'opened', cooldownMs: 30_000 },
		{ type: 'recovered' }
	]);
});

test('reserves time for polling and uses a short slot after an overrun', () => {
	expect(pollScheduler.catchUpRequestTimeoutMs(10_000, 20)).toBe(8000);
	expect(pollScheduler.catchUpRequestTimeoutMs(6_999, 20)).toBeNull();
	expect(pollScheduler.catchUpRequestTimeoutMs(10_000, 5)).toBeNull();
	expect(pollScheduler.catchUpRequestTimeoutMs(60_000, 20)).toBe(15_000);
	expect(pollScheduler.catchUpRequestTimeoutMs(32_000, 20, 30_000)).toBe(30_000);
	expect(pollScheduler.catchUpRequestTimeoutMs(25_000, 20, 30_000)).toBe(23_000);
});

test('backs off exact Closed after three physical timeouts and retries a single probe', () => {
	const timeout = { failureReason: 'transport_timeout',
		telemetry: { upstreamAttempts: 1, httpNetworkErrors: 1 } } as NossaSyncRunResult;
	const record = pollScheduler.recordClosedLookupOutcome;
	const first = record({ timeouts: 0, retryAt: 0 }, timeout, 1000);
	const second = record(first, timeout, 2000);
	expect(second).toEqual({ timeouts: 2, retryAt: 0 });
	expect(record(second, undefined, 2500)).toEqual(second);
	const opened = record(second, timeout, 3000);
	expect(opened).toEqual({ timeouts: 3, retryAt: 123_000 });
	expect(record(opened, timeout, 123_000).retryAt).toBe(243_000);
	const success = { telemetry: { upstreamAttempts: 1, httpNetworkErrors: 0 } } as NossaSyncRunResult;
	expect(record(opened, success, 123_000)).toEqual({ timeouts: 0, retryAt: 0 });
});
