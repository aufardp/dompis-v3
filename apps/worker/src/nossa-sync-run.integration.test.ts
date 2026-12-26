import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import type { NossaWindowPageResponseResult } from '@dompis/contracts';
import type { NossaPageFetchResult } from './nossa-client';
import { runNossaSyncStream } from './nossa-sync-run';

test('updates the same ticket to closed when /nossa reports CLOSED', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const incident = 'SYNC-RUNTIME-SYNTHETIC';
	const catalogValueId = 987654;
	const runIds: string[] = [];
	let sourceStatus = 'BACKEND';
	let includeInvalidRow = true;
	const invalidSourceRow = { Incident: 'SYNC-RUNTIME-REJECTED', Status: null, summary: 'private synthetic row' };
	const [revisionBefore] = await database`SELECT revision FROM sync_revision WHERE singleton=true`;
	try {
		await database`INSERT INTO source_vlookup(value_id,jenis_tiket,customer_type_key,jenis_tiket_2_val,realm_b2b,flag_1)
			VALUES(${catalogValueId},'REGULER',NULL,NULL,NULL,NULL)`;
		const fetchPage = async (request: { resource: 'nossa' | 'nossa_closed'; limit: number; offset: number }): Promise<NossaPageFetchResult> => {
			const statusDate = sourceStatus === 'CLOSED' ? '2026-12-01T01:00:00+07:00' : '2026-12-01T00:00:00+07:00';
			const rejections = includeInvalidRow
				? [{ incident: 'SYNC-RUNTIME-REJECTED', reason: 'invalid_source_field' as const, sourceRow: invalidSourceRow }]
				: [];
			return { ok: true,
			page: {
				ok: true,
				requestedResource: request.resource,
				observedResource: request.resource,
				generatedAt: '2026-12-02T00:00:00+07:00',
				limit: request.limit,
				offset: request.offset,
				rowCount: 1 + rejections.length,
				rejections,
				observations: [{
					incident,
					status: sourceStatus,
					sourceStatusDate: statusDate,
					sourceLastUpdate: null,
					sourceRow: {
						Incident: incident,
						Status: sourceStatus,
						Status_Date: statusDate,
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
			};
		};

		const sync = () => runNossaSyncStream({
			database,
			resource: 'nossa',
			origin: 'scheduled_poll',
			request: {
				baseUrl: 'https://bridge.example',
				resource: 'nossa',
				dateFrom: '2026-12-01 00:00:00',
				dateTo: '2026-12-02 00:00:00',
				limit: 1000
			},
			fetchPage
		});

		const result = await sync();
		expect(result).toMatchObject({ scanState: 'observed_end', failureReason: 'row_rejected', pagesFetched: 1,
			projected: 1, rejected: 1, inserted: 1, updated: 0, unchanged: 0, checkpointEligible: false });
		const [run] = await database`SELECT id,status,origin,pages,fetched,inserted,updated,unchanged,rejected,error_code,
			to_char(window_from AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS window_from,
			to_char(window_to AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS window_to
			FROM sync_runs WHERE stream='open' ORDER BY started_at DESC LIMIT 1`;
		runIds.push(run.id as string);
		expect(run).toMatchObject({
			status: 'partial', origin: 'scheduled_poll', pages: 1, fetched: '2', inserted: '1', rejected: '1', error_code: 'row_rejected',
			window_from: '2026-11-30T17:00:00Z', window_to: '2026-12-01T17:00:00Z'
		});
		const [ticket] = await database`SELECT id,incident,status,lifecycle,summary FROM tickets WHERE incident=${incident}`;
		expect(ticket).toMatchObject({ incident, status: 'BACKEND', lifecycle: 'open', summary: 'synthetic integration row' });
		const [quarantine] = await database`SELECT incident,reason,payload IS NULL AS payload_absent,octet_length(fingerprint) AS fingerprint_bytes FROM sync_quarantine WHERE run_id=${run.id}::uuid`;
		expect(quarantine).toEqual({ incident: 'SYNC-RUNTIME-REJECTED', reason: 'invalid_source_field', payload_absent: true, fingerprint_bytes: 32 });

		sourceStatus = 'CLOSED';
		includeInvalidRow = false;
		const closedResult = await sync();
		const [closedRun] = await database`SELECT id,updated FROM sync_runs WHERE stream='open' AND id<>${run.id}::uuid ORDER BY started_at DESC LIMIT 1`;
		runIds.push(closedRun.id as string);
		expect(closedResult).toMatchObject({ projected: 1, rejected: 0, inserted: 0, updated: 1, unchanged: 0, checkpointEligible: false });
		expect(closedRun.updated).toBe('1');
		const [closedTicket] = await database`SELECT id,status,lifecycle,source_endpoint FROM tickets WHERE incident=${incident}`;
		expect(closedTicket).toEqual({ id: ticket.id, status: 'CLOSED', lifecycle: 'closed', source_endpoint: 'nossa' });
		const [event] = await database`SELECT from_lifecycle,to_lifecycle,source_endpoint FROM ticket_status_events WHERE ticket_id=${ticket.id}::uuid ORDER BY ticket_version DESC LIMIT 1`;
		expect(event).toEqual({ from_lifecycle: 'open', to_lifecycle: 'closed', source_endpoint: 'nossa' });
		const [checkpointCount] = await database`SELECT count(*)::int AS count FROM sync_checkpoints`;
		expect(checkpointCount.count).toBe(0);
	} finally {
		try {
			if (runIds.length) await database.begin(async (transaction) => {
				await transaction`DELETE FROM sync_quarantine WHERE run_id=ANY(${runIds}::uuid[])`;
				await transaction`DELETE FROM ticket_status_events WHERE ticket_id IN (SELECT id FROM tickets WHERE incident=${incident})`;
				await transaction`DELETE FROM tickets WHERE incident=${incident}`;
				await transaction`DELETE FROM sync_runs WHERE id=ANY(${runIds}::uuid[])`;
			});
			await database`DELETE FROM source_vlookup WHERE value_id=${catalogValueId}`;
			if (revisionBefore) await database`UPDATE sync_revision SET revision=${revisionBefore.revision} WHERE singleton=true`;
			else await database`DELETE FROM sync_revision WHERE singleton=true`;
		} finally {
			await database.close();
		}
	}
});
