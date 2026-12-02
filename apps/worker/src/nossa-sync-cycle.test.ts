import { expect, test } from 'bun:test';
import type { NossaWindowPageResponseResult } from '@dompis/contracts';
import type { NossaPageFetchResult } from './nossa-client';
import { runNossaSyncCycle } from './nossa-sync-cycle';

const baseRow = { Incident: 'INC-SYNTHETIC-1', Status: 'BACKEND', summary: 'synthetic' };

function page(offset: number, rows: readonly Record<string, unknown>[], resource: 'nossa' | 'nossa_closed' = 'nossa'): NossaPageFetchResult {
	return { ok: true, page: {
		ok: true, requestedResource: resource, observedResource: resource, generatedAt: '2026-12-02T00:00:00+07:00',
		limit: 10, offset,
		observations: rows.map((sourceRow) => ({ incident: String(sourceRow.Incident), status: String(sourceRow.Status), sourceStatusDate: null, sourceLastUpdate: null, sourceRow }))
	} as Extract<NossaWindowPageResponseResult, { readonly ok: true }> };
}

test('writes validated page observations in bounded batches and leaves coverage provisional', async () => {
	const writes: Array<{ incidents: string[]; countPage: false }> = [];
	const result = await runNossaSyncCycle({
		runId: '00000000-0000-4000-8000-000000000001',
		stream: 'open', sourceEndpoint: 'nossa',
		request: { baseUrl: 'https://bridge.example', resource: 'nossa', limit: 10, dateFrom: '2026-12-02', dateTo: '2026-12-03' },
		fetchPage: async ({ offset }) => page(offset, offset === 0 ? [baseRow] : []),
		derive: () => ({ lifecycle: 'open', operationalBucket: 'IN_PROGRESS', kpiSeg: 'UNKNOWN', ruleVersion: 'test' }),
		writeBatch: async (batch) => { writes.push({ incidents: batch.observations.map(({ incident }) => incident), countPage: batch.countPage }); },
		onRejected: async () => {}
	});

	expect(writes).toEqual([{ incidents: ['INC-SYNTHETIC-1'], countPage: false }]);
	expect(result.scanState).toBe('observed_end');
	expect(result.coverageProven).toBe(false);
	expect(result.checkpointEligible).toBe(false);
});

test('quarantines invalid projections by digest without passing source values to the rejection sink', async () => {
	const rejected: Array<{ incident: string | null; reason: string; fingerprint: Uint8Array }> = [];
	const invalidRow = { ...baseRow, ISOBSOLETE: 'maybe' };
	const result = await runNossaSyncCycle({
		runId: '00000000-0000-4000-8000-000000000001',
		stream: 'open', sourceEndpoint: 'nossa',
		request: { baseUrl: 'https://bridge.example', resource: 'nossa', limit: 10, dateFrom: '2026-12-02', dateTo: '2026-12-03' },
		fetchPage: async ({ offset }) => page(offset, offset === 0 ? [invalidRow] : []),
		derive: () => ({}), writeBatch: async () => { throw new Error('must_not_write_invalid_projection'); },
		onRejected: async (entry) => { rejected.push(entry); }
	});

	expect(result.rejected).toBe(1);
	expect(rejected).toHaveLength(1);
	expect(rejected[0]).toMatchObject({ incident: 'INC-SYNTHETIC-1', reason: 'invalid_source_field' });
	expect(rejected[0]?.fingerprint).toBeInstanceOf(Uint8Array);
	expect(rejected[0]?.fingerprint).toHaveLength(32);
});

test.each([
	['nossa', 'open', 'CLOSED'],
	['nossa_closed', 'closed', 'BACKEND'],
	['nossa', 'open', 'UNMAPPED']
] as const)('passes a valid %s observation with status %s/%s to the writer', async (resource, stream, status) => {
	const writes: unknown[] = [];
	const result = await runNossaSyncCycle({
		runId: '00000000-0000-4000-8000-000000000001',
		stream, sourceEndpoint: resource,
		request: { baseUrl: 'https://bridge.example', resource, limit: 10, dateFrom: '2026-12-02', dateTo: '2026-12-03' },
		fetchPage: async ({ offset }) => page(offset, [{ ...baseRow, Status: status }], resource),
		derive: () => ({}),
		writeBatch: async (batch) => { writes.push(batch); },
		onRejected: async () => {}
	});

	expect(result).toMatchObject({ projected: 1, rejected: 0, checkpointEligible: false });
	expect(writes).toHaveLength(1);
	expect(writes[0]).toMatchObject({ sourceEndpoint: resource, stream, observations: [{ incident: baseRow.Incident, status }] });
});
