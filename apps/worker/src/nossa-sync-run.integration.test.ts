import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import type { NossaWindowPageResponseResult } from '@dompis/contracts';
import type { NossaPageFetchResult } from './nossa-client';
import { runNossaSyncStream } from './nossa-sync-run';

test('persists a provisional sync run and ticket through the runtime composition', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const incident = 'SYNC-RUNTIME-SYNTHETIC';
	const catalogValueId = 987654;
	let runId: string | undefined;
	const [revisionBefore] = await database`SELECT revision FROM sync_revision WHERE singleton=true`;
	try {
		await database`INSERT INTO source_vlookup(value_id,jenis_tiket,customer_type_key,jenis_tiket_2_val,realm_b2b,flag_1)
			VALUES(${catalogValueId},'REGULER',NULL,NULL,NULL,NULL)`;
		const fetchPage = async (request: { resource: 'nossa' | 'nossa_closed'; limit: number; offset: number }): Promise<NossaPageFetchResult> => ({
			ok: true,
			page: {
				ok: true,
				requestedResource: request.resource,
				observedResource: request.resource,
				generatedAt: '2026-12-02T00:00:00+07:00',
				limit: request.limit,
				offset: request.offset,
				observations: [{
					incident,
					status: 'BACKEND',
					sourceStatusDate: null,
					sourceLastUpdate: null,
					sourceRow: {
						Incident: incident,
						Status: 'BACKEND',
						Source: 'CUSTOMER',
						Segment: 2,
						channel: '10',
						customer_segment: 'RBS',
						service_id: 'SYNTHETIC-001',
						service_type: 'INTERNET',
						CUSTOMER_TYPE: 'Regular',
						summary: 'synthetic integration row'
					}
				}]
			} as Extract<NossaWindowPageResponseResult, { readonly ok: true }>
		});

		const result = await runNossaSyncStream({
			database,
			resource: 'nossa',
			request: {
				baseUrl: 'https://bridge.example',
				resource: 'nossa',
				dateFrom: '2026-12-01 00:00:00',
				dateTo: '2026-12-02 00:00:00',
				limit: 1000
			},
			fetchPage
		});

		expect(result).toMatchObject({ scanState: 'observed_end', pagesFetched: 1, projected: 1, rejected: 0, checkpointEligible: false });
		const [run] = await database`SELECT id,status,pages,fetched,inserted,updated,unchanged,rejected,error_code FROM sync_runs WHERE stream='open' ORDER BY started_at DESC LIMIT 1`;
		runId = run.id as string;
		expect(run).toMatchObject({ status: 'partial', pages: 1, fetched: '1', inserted: '1', rejected: '0', error_code: 'coverage_unproven' });
		const [ticket] = await database`SELECT incident,status,lifecycle,summary FROM tickets WHERE incident=${incident}`;
		expect(ticket).toEqual({ incident, status: 'BACKEND', lifecycle: 'open', summary: 'synthetic integration row' });
		const [checkpointCount] = await database`SELECT count(*)::int AS count FROM sync_checkpoints`;
		expect(checkpointCount.count).toBe(0);
	} finally {
		try {
			if (runId) await database.begin(async (transaction) => {
				await transaction`DELETE FROM sync_quarantine WHERE run_id=${runId}::uuid`;
				await transaction`DELETE FROM ticket_status_events WHERE ticket_id IN (SELECT id FROM tickets WHERE incident=${incident})`;
				await transaction`DELETE FROM tickets WHERE incident=${incident}`;
				await transaction`DELETE FROM sync_runs WHERE id=${runId}::uuid`;
			});
			await database`DELETE FROM source_vlookup WHERE value_id=${catalogValueId}`;
			if (revisionBefore) await database`UPDATE sync_revision SET revision=${revisionBefore.revision} WHERE singleton=true`;
			else await database`DELETE FROM sync_revision WHERE singleton=true`;
		} finally {
			await database.close();
		}
	}
});
