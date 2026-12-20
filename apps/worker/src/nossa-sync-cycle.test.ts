import { expect, test } from 'bun:test';
import type { NossaWindowPageResponseResult } from '@dompis/contracts';
import { fetchNossaWindowPage, type NossaPageFetchResult } from './nossa-client';
import { runNossaSyncCycle } from './nossa-sync-cycle';

const baseRow = { Incident: 'INC-SYNTHETIC-1', Status: 'BACKEND', summary: 'synthetic' };

function page(
	offset: number,
	rows: readonly Record<string, unknown>[],
	resource: 'nossa' | 'nossa_closed' = 'nossa',
	rejectedRows: readonly { incident: string | null; reason: 'invalid_source_field' | 'invalid_incident' | 'invalid_alias'; sourceRow: unknown }[] = []
): NossaPageFetchResult {
	return { ok: true, page: {
		ok: true, requestedResource: resource, observedResource: resource, generatedAt: '2026-12-02T00:00:00+07:00',
		limit: 10, offset, rowCount: rows.length + rejectedRows.length, rejections: rejectedRows,
		observations: rows.map((sourceRow) => ({ incident: String(sourceRow.Incident), status: String(sourceRow.Status), sourceStatusDate: null, sourceLastUpdate: null, sourceRow }))
	} as Extract<NossaWindowPageResponseResult, { readonly ok: true }> };
}

test('writes validated page observations in bounded batches and leaves coverage provisional', async () => {
	const writes: Array<{ incidents: string[]; sourcePayload: Readonly<Record<string, unknown>> | undefined; countPage: false }> = [];
	const result = await runNossaSyncCycle({
		runId: '00000000-0000-4000-8000-000000000001',
		stream: 'open', sourceEndpoint: 'nossa',
		request: { baseUrl: 'https://bridge.example', resource: 'nossa', limit: 10, dateFrom: '2026-12-02', dateTo: '2026-12-03' },
		fetchPage: async ({ offset }) => page(offset, offset === 0 ? [baseRow] : []),
		derive: () => ({ lifecycle: 'open', operationalBucket: 'IN_PROGRESS', kpiSeg: 'UNKNOWN', ruleVersion: 'test' }),
		writeBatch: async (batch) => { writes.push({
			incidents: batch.observations.map(({ incident }) => incident),
			sourcePayload: batch.observations[0]?.sourcePayload,
			countPage: batch.countPage
		}); return { inserted: 0 }; },
		onRejected: async () => {}
	});

	expect(writes).toEqual([{ incidents: ['INC-SYNTHETIC-1'], sourcePayload: baseRow, countPage: false }]);
	expect(result.scanState).toBe('observed_end');
	expect(result.coverageProven).toBe(false);
	expect(result.checkpointEligible).toBe(false);
	expect(result.databaseWriteMs).toBeGreaterThanOrEqual(0);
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
		onRejected: async ({ rejections }) => { rejected.push(...rejections.map((entry) => ({
			incident: entry.incident ?? null, reason: entry.reason, fingerprint: entry.fingerprint
		}))); }
	});

	expect(result.rejected).toBe(1);
	expect(rejected).toHaveLength(1);
	expect(rejected[0]).toMatchObject({ incident: 'INC-SYNTHETIC-1', reason: 'invalid_source_field' });
	expect(rejected[0]?.fingerprint).toBeInstanceOf(Uint8Array);
	expect(rejected[0]?.fingerprint).toHaveLength(32);
});

test('writes valid rows and batches malformed source rows as fingerprints while retaining pagination', async () => {
	const writes: string[] = [];
	const rejectionBatches: Array<readonly { incident?: string; reason: string; fingerprint: Uint8Array }[]> = [];
	const invalidRow = { Incident: 'INC-SYNTHETIC-REJECTED', Status: null, source_private: 'private row payload' };
	const result = await runNossaSyncCycle({
		runId: '00000000-0000-4000-8000-000000000001',
		stream: 'open', sourceEndpoint: 'nossa',
		request: { baseUrl: 'https://bridge.example', resource: 'nossa', limit: 10, dateFrom: '2026-12-02', dateTo: '2026-12-03' },
		fetchPage: async ({ offset }) => offset === 0
			? page(0, [baseRow], 'nossa', [{ incident: 'INC-SYNTHETIC-REJECTED', reason: 'invalid_source_field', sourceRow: invalidRow }])
			: page(offset, []),
		derive: () => ({ lifecycle: 'open', operationalBucket: 'IN_PROGRESS', kpiSeg: 'UNKNOWN', ruleVersion: 'test' }),
		writeBatch: async ({ observations }) => { writes.push(...observations.map(({ incident }) => incident)); return { inserted: 0 }; },
		onRejected: async ({ rejections }) => { rejectionBatches.push(rejections); }
	});

	expect(writes).toEqual(['INC-SYNTHETIC-1']);
	expect(rejectionBatches).toHaveLength(1);
	expect(rejectionBatches[0]).toHaveLength(1);
	expect(rejectionBatches[0]?.[0]).toMatchObject({ incident: 'INC-SYNTHETIC-REJECTED', reason: 'invalid_source_field' });
	expect(rejectionBatches[0]?.[0]?.fingerprint).toHaveLength(32);
	expect(JSON.stringify(rejectionBatches)).not.toContain('private row payload');
	expect(result).toMatchObject({ scanState: 'observed_end', failureReason: 'row_rejected', projected: 1, rejected: 1,
		coverageProven: false, checkpointEligible: false });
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
		writeBatch: async (batch) => { writes.push(batch); return { inserted: 0 }; },
		onRejected: async () => {}
	});

	expect(result).toMatchObject({ projected: 1, rejected: 0, checkpointEligible: false });
	expect(writes).toHaveLength(1);
	expect(writes[0]).toMatchObject({ sourceEndpoint: resource, stream, observations: [{ incident: baseRow.Incident, status }] });
});

test.each([false, true])('applies the requested GAMAS parent lookup policy (exact only: %s)', async (exactIncidentOnly) => {
	const parent = 'INC-PARENT';
	const children = ['INC-CHILD-1', 'INC-CHILD-2'];
	const fallbackResponse = {
		ok: true,
		resource: 'nossa',
		matched_by: 'induk_gamas',
		is_induk: true,
		induk_gamas: parent,
		filters: { incident: parent },
		meta: { count: 2, limit: 100, offset: 0, is_induk: true },
		data: children.map((Incident) => ({ Incident, Induk_gamas: parent, Status: 'BACKEND',
			Status_Date: '2026-12-07T16:00:00+07:00', Last_Update_Ticket: '2026-12-07T16:00:00+07:00' })),
		generated_at: '2026-12-07T16:01:00+07:00'
	};

	for (const resource of ['nossa', 'nossa_closed'] as const) {
		const writes: Array<{ sourceEndpoint: string; stream: string; observations: readonly { incident: string; fields: Readonly<Record<string, unknown>> }[] }> = [];
		const result = await runNossaSyncCycle({
			runId: '00000000-0000-4000-8000-000000000001',
			stream: resource === 'nossa' ? 'open' : 'closed', sourceEndpoint: resource, exactIncidentOnly,
			request: { baseUrl: 'https://bridge.example', resource, incident: parent, limit: 100,
				dateFrom: '2026-12-07', dateTo: '2026-12-07' },
			fetchPage: (request) => fetchNossaWindowPage(request, {
				fetchImpl: async () => Response.json(fallbackResponse)
			}),
			derive: () => ({}),
			writeBatch: async ({ sourceEndpoint, stream, observations }) => { writes.push({ sourceEndpoint, stream, observations }); return { inserted: 0 }; },
			onRejected: async () => {}
		});

		if (exactIncidentOnly) {
			expect(result).toMatchObject({ scanState: 'observed_end', observations: [], projected: 0 });
			expect(writes).toEqual([]);
			continue;
		}
		expect(result).toMatchObject({ scanState: 'observed_end', projected: 2, rejected: 0, checkpointEligible: false });
		expect(writes).toHaveLength(1);
		expect(writes[0]).toMatchObject({
			sourceEndpoint: resource,
			stream: resource === 'nossa' ? 'open' : 'closed',
			observations: children.map((incident) => ({ incident, status: 'BACKEND', fields: { gamasIncident: parent } }))
		});
		expect(writes[0]?.observations.map(({ incident }) => incident)).not.toContain(parent);
	}
});

test.each([1, 2, 5])('ingests a variable GAMAS child count across pages (%i children)', async (childCount) => {
	const parent = 'INC-PARENT';
	const children = Array.from({ length: childCount }, (_, index) => `INC-CHILD-${index + 1}`);
	const writes: string[] = [];
	const result = await runNossaSyncCycle({
		runId: '00000000-0000-4000-8000-000000000001',
		stream: 'open', sourceEndpoint: 'nossa',
		request: { baseUrl: 'https://bridge.example', resource: 'nossa', incident: parent, limit: 2,
			dateFrom: '2026-12-07', dateTo: '2026-12-07' },
		fetchPage: (request) => fetchNossaWindowPage(request, {
			fetchImpl: async (input) => {
				const url = new URL(String(input));
				const offset = Number(url.searchParams.get('offset'));
				const limit = Number(url.searchParams.get('limit'));
				if (offset >= childCount) {
					return Response.json({
						ok: true, resource: 'nossa', filters: { incident: parent },
						meta: { count: 0, limit, offset }, data: [], generated_at: '2026-12-07T16:01:00+07:00'
					});
				}
				return Response.json({
				ok: true,
				resource: 'nossa',
				matched_by: 'induk_gamas',
				is_induk: true,
				induk_gamas: parent,
				filters: { incident: parent },
				meta: { count: childCount, limit, offset, is_induk: true },
				data: children.slice(offset, offset + limit).map((Incident) => ({ Incident, Induk_gamas: parent,
					Status: 'BACKEND', Status_Date: null, Last_Update_Ticket: null })),
				generated_at: '2026-12-07T16:01:00+07:00'
				});
			}
		}),
		derive: () => ({}),
		writeBatch: async ({ observations }) => { writes.push(...observations.map(({ incident }) => incident)); return { inserted: 0 }; },
		onRejected: async () => {}
	});

	expect(result).toMatchObject({ scanState: 'observed_end', projected: childCount, rejected: 0,
		checkpointEligible: false });
	expect(writes).toEqual(children);
	expect(writes).not.toContain(parent);
});

test.each([
	{ mode: 'shadow', headInserts: 0 },
	{ mode: 'canary', headInserts: 0 },
	{ mode: 'canary', headInserts: 1 }
] as const)('records discovery inserts for %s', async ({ mode, headInserts }) => {
	const order: string[] = [];
	const headRows = [baseRow, { ...baseRow, Incident: 'INC-HEAD-ONLY', GAUL: 2 },
		{ ...baseRow, Incident: 'INC-INVALID', ISOBSOLETE: 'maybe' }];
	const result = await runNossaSyncCycle({
		runId: 'synthetic-run', stream: 'open', sourceEndpoint: 'nossa',
		request: { baseUrl: 'https://bridge.example', resource: 'nossa', limit: 10, dateFrom: '2026-12-02', dateTo: '2026-12-03' },
		discovery: { mode, fetch: () => fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-12-02', dateTo: '2026-12-03', offset: 0, limit: 100
		}, { discoveryHead: true, maxAttempts: 1, fetchImpl: async input => {
			expect(new URL(String(input)).search).toBe('?limit=100&offset=0');
			return Response.json({ ok: true, resource: 'nossa', filters: [], generated_at: 'synthetic',
				meta: { limit: 100, offset: 0, count: headRows.length }, data: headRows });
		} }) },
		fetchPage: async () => {
			order.push('scan');
			return page(0, [{ ...baseRow, Status: 'CLOSED' }]);
		},
		derive: () => ({}),
		writeBatch: async batch => {
			order.push(...batch.observations.map(row => row.status));
			return { inserted: batch.observations.length === 2 ? headInserts : 1 };
		},
		onRejected: async ({ rejections }) => { expect(rejections).toHaveLength(1); order.push('quarantine'); }
	});
	expect(order).toEqual(mode === 'shadow' ? ['scan', 'CLOSED'] : ['BACKEND', 'BACKEND', 'quarantine', 'scan', 'CLOSED']);
	expect(result).toMatchObject({ pagesFetched: 2, checkpointEligible: false, discovery: {
		mode, valid: 2, rejected: 1, committed: mode === 'shadow' ? 0 : 2, outsideScan: 1, failure: null, inserted: headInserts
	} });
	if (headInserts > 0) expect(result.discovery?.fetchToFirstInsertMs).toBe(result.discovery?.fetchToCommitMs);
	else expect(result.discovery?.fetchToFirstInsertMs).toBeNull();
	expect(result.firstPageToCommitMs).toBeGreaterThanOrEqual(0);
});

test('continues the regular scan after a rate-limited discovery and retains partial coverage', async () => {
	const result = await runNossaSyncCycle({
		runId: 'synthetic-run', stream: 'open', sourceEndpoint: 'nossa',
		request: { baseUrl: 'https://bridge.example', resource: 'nossa', limit: 10, dateFrom: '2026-12-02', dateTo: '2026-12-03' },
		discovery: { mode: 'canary', fetch: async () => ({ ok: false, reason: 'rate_limited', retryAfterMs: 5000 }) },
		fetchPage: async () => page(0, [baseRow]), derive: () => ({}), writeBatch: async () => ({ inserted: 0 }), onRejected: async () => {}
	});
	expect(result).toMatchObject({ projected: 1, pagesFetched: 1, checkpointEligible: false,
		discovery: { failure: 'rate_limited', committed: 0, fetchToCommitMs: null, inserted: 0, fetchToFirstInsertMs: null } });
});

test.each(['tie', 'duplicate', 'out_of_order'] as const)('handles a full discovery page with %s timestamps or identities', async (variant) => {
	const rows = Array.from({ length: 100 }, (_, index) => ({
		Incident: 'SYNTH-' + (variant === 'duplicate' && index === 99 ? 0 : index),
		Status: 'BACKEND', Status_Date: variant === 'out_of_order' && index === 99
			? '2026-12-17T09:31:00+07:00' : '2026-12-17T09:30:00+07:00',
		C_RESOLVE_DATE: '2026-12-16T08:00:00+07:00', GAUL: 2, service_no: 'DEFAULT-REG-4'
	}));
	const result = await runNossaSyncCycle({
		runId: 'synthetic-run', stream: 'open', sourceEndpoint: 'nossa',
		request: { baseUrl: 'https://bridge.example', resource: 'nossa', limit: 10, dateFrom: '2026-12-02', dateTo: '2026-12-03' },
		discovery: { mode: 'canary', fetch: () => fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-12-02', dateTo: '2026-12-03', limit: 100, offset: 0
		}, { discoveryHead: true, fetchImpl: async () => Response.json({ ok: true, resource: 'nossa', filters: [],
			generated_at: 'synthetic', meta: { count: 100, limit: 100, offset: 0 }, data: rows }) }) },
		fetchPage: async () => page(0, []), derive: () => ({}), writeBatch: async ({ observations }) => {
			expect(observations.every(row => row.status === 'BACKEND')).toBe(true);
			return { inserted: observations.length };
		}, onRejected: async () => {}
	});
	const expectedFailure = { tie: null, duplicate: 'repeated_incident', out_of_order: 'status_date_order_regression' };
	expect(result).toMatchObject({ checkpointEligible: false, coverageProven: false,
		discovery: { committed: variant === 'tie' ? 100 : 0, failure: expectedFailure[variant] } });
});

test('records time spent waiting for a second regular page before the first regular commit', async () => {
	const rows = Array.from({ length: 10 }, (_, i) => ({ ...baseRow, Incident: 'INC-DELAY-' + i }));
	const result = await runNossaSyncCycle({
		runId: 'synthetic-run', stream: 'open', sourceEndpoint: 'nossa',
		request: { baseUrl: 'https://bridge.example', resource: 'nossa', limit: 10, dateFrom: '2026-12-02', dateTo: '2026-12-03' },
		fetchPage: async ({ offset }) => {
			if (offset === 0) return page(0, rows);
			await Bun.sleep(40);
			return page(offset, []);
		},
		derive: () => ({}), writeBatch: async () => ({ inserted: 0 }), onRejected: async () => {}
	});
	expect(result.firstPageToCommitMs).toBeGreaterThanOrEqual(30);
	expect(result.projected).toBe(10);
	expect(result.discovery).toBeUndefined();
});

test('bounds a discovery probe to one physical attempt on 429', async () => {
	let attempts = 0;
	const result = await fetchNossaWindowPage({
		baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-12-02', dateTo: '2026-12-03', limit: 100, offset: 0
	}, { discoveryHead: true, fetchImpl: async () => { attempts++; return new Response(null, { status: 429 }); } });
	expect(attempts).toBe(1);
	expect(result).toMatchObject({ ok: false, reason: 'rate_limited' });
});
