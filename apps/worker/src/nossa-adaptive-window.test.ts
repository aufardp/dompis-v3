import { expect, test } from 'bun:test';
import type { NossaWindowPageResponseResult } from '@dompis/contracts';
import type { NossaPageFetchResult } from './nossa-client';
import { scanNossaAdaptiveWindowPages } from './nossa-adaptive-window';

function page(request: { resource: 'nossa' | 'nossa_closed'; limit: number; offset: number; dateFrom: string; dateTo: string }, count: number): NossaPageFetchResult {
	return { ok: true, page: {
		ok: true, requestedResource: request.resource, observedResource: request.resource,
		generatedAt: '2026-12-02T00:00:00+07:00', limit: request.limit, offset: request.offset,
		rowCount: count,
		rejections: [],
		observations: Array.from({ length: count }, (_, index) => {
			const incident = request.dateFrom === '2026-12-01 00:00:00' && request.dateTo === '2026-12-01 00:00:01'
				? `INC-PARENT-${request.offset + index}`
				: request.dateFrom.endsWith('00:00:00') ? 'INC-LEFT' : 'INC-RIGHT';
			return { incident, status: 'BACKEND', sourceStatusDate: null, sourceLastUpdate: null, sourceRow: { Incident: incident, Status: 'BACKEND' } };
		})
	} as Extract<NossaWindowPageResponseResult, { readonly ok: true }> };
}

test('splits a saturated inclusive-second range into adjacent child requests with no second overlap', async () => {
	const calls: Array<{ from: string; to: string; offset: number }> = [];
	const result = await scanNossaAdaptiveWindowPages({
		baseUrl: 'https://bridge.example', resource: 'nossa', limit: 1000,
		dateFrom: '2026-12-01 00:00:00', dateTo: '2026-12-01 00:00:01'
	}, async (request) => {
		calls.push({ from: request.dateFrom, to: request.dateTo, offset: request.offset });
		const parent = request.dateFrom === '2026-12-01 00:00:00' && request.dateTo === '2026-12-01 00:00:01';
		return page(request, parent ? 1000 : 1);
	});

	expect(result.scanState).toBe('observed_end');
	expect(result.pagesFetched).toBe(8);
	expect(calls.slice(-2)).toEqual([
		{ from: '2026-12-01 00:00:00', to: '2026-12-01 00:00:00', offset: 0 },
		{ from: '2026-12-01 00:00:01', to: '2026-12-01 00:00:01', offset: 0 }
	]);
	expect(new Set(result.observations.map(({ incident }) => incident)).size).toBe(6002);
	expect(result.coverageProven).toBe(false);
	expect(result.checkpointEligible).toBe(false);
});

test('stops at the configured child-window ceiling and preserves provisional observations', async () => {
	let calls = 0;
	const result = await scanNossaAdaptiveWindowPages({
		baseUrl: 'https://bridge.example', resource: 'nossa', limit: 1000,
		dateFrom: '2026-12-01 00:00:00', dateTo: '2026-12-01 00:00:01'
	}, async (request) => {
		calls += 1;
		return page(request, 1000);
	}, { maximumWindows: 1 });

	expect(calls).toBe(6);
	expect(result.scanState).toBe('split_required');
	expect(result.failureReason).toBe('child_window_limit');
	expect(result.observations).toHaveLength(6000);
	expect(result.checkpointEligible).toBe(false);
});
