import { expect, test } from 'bun:test';
import { buildNossaPollRequests, buildNossaRunLogFields, nossaReviewIntervalMs } from './nossa-poll-scheduler';
import type { NossaSyncCycleResult } from './nossa-sync-cycle';

test('builds the overlapping open window and rolling 24-hour closed window in WIB', () => {
	const requests = buildNossaPollRequests(Date.parse('2026-12-02T03:00:00.000Z'));
	expect(requests.open).toMatchObject({
		resource: 'nossa', dateFrom: '2026-12-02 09:45:00', dateTo: '2026-12-02 10:00:00', limit: 1000
	});
	expect(requests.closed).toMatchObject({
		resource: 'nossa_closed', dateFrom: '2026-12-01 10:00:00', dateTo: '2026-12-02 10:00:00', limit: 1000
	});
});

test('includes only the sanitized internal scan failure code in run log fields', () => {
	const result = {
		scanState: 'failed', observations: [], pagesFetched: 0, rejected: 0, projected: 0,
		coverageProven: false, checkpointEligible: false, failureReason: 'status_date_order_regression'
	} as NossaSyncCycleResult;
	expect(buildNossaRunLogFields('nossa_closed', result)).toEqual({
		resource: 'nossa_closed', scan_state: 'failed', failure_reason: 'status_date_order_regression',
		pages_fetched: 0, projected: 0, rejected: 0, coverage_proven: false
	});
});

test('schedules reconciliation turns at ten-second intervals under the shared request limiter', () => {
	expect(nossaReviewIntervalMs).toBe(10_000);
});
