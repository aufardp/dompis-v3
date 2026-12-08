import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { fetchNossaWindowPage } from './nossa-client';
import { loadNossaCatalogSnapshot } from './nossa-catalog';
import { runNossaSyncCycleWithDatabase } from './nossa-sync-cycle';

test('persists child incidents and GAMAS parent relation from closed endpoint fallback', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const token = randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
	const parent = `INC-PARENT-${token}`;
	const children = [`INC-CHILD-${token}-1`, `INC-CHILD-${token}-2`];
	const runId = randomUUID();
	const catalogValueId = Math.max(1, Number.parseInt(token, 16) & 0x7fffffff);
	const paths: string[] = [];
	let catalogInserted = false;
	const [revisionBefore] = await database`SELECT revision FROM public.sync_revision WHERE singleton=true`;
	try {
		const [catalogCollision] = await database`SELECT 1 FROM public.source_vlookup WHERE value_id=${catalogValueId}`;
		if (catalogCollision) throw new Error('synthetic_catalog_key_collision');
		await database`INSERT INTO public.source_vlookup(value_id,jenis_tiket,customer_type_key,jenis_tiket_2_val,realm_b2b,flag_1)
			VALUES(${catalogValueId},'REGULER',NULL,NULL,NULL,NULL)`;
		catalogInserted = true;
		await database`INSERT INTO public.sync_runs(id,stream,origin,status)
			VALUES(${runId}::uuid,'closed','incident_review','running')`;
		const catalog = await loadNossaCatalogSnapshot(database);
		const response = {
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
		const result = await runNossaSyncCycleWithDatabase({
			database,
			runId,
			stream: 'closed',
			sourceEndpoint: 'nossa_closed',
			request: { resource: 'nossa_closed', incident: parent, baseUrl: 'https://bridge.example',
				dateFrom: '2026-12-07', dateTo: '2026-12-07', limit: 100 },
			fetchPage: (request) => fetchNossaWindowPage(request, { fetchImpl: async (input) => {
				paths.push(new URL(String(input)).pathname);
				return Response.json(response);
			} }),
			derive: catalog.derive
		});

		expect(result).toMatchObject({ scanState: 'observed_end', projected: 2, rejected: 0, checkpointEligible: false });
		expect(paths).toEqual(['/api/metabase-bridge/nossa-closed']);
		const tickets = await database`SELECT incident,gamas_incident,source_endpoint,status FROM public.tickets
			WHERE incident=ANY(${children}::text[]) ORDER BY incident`;
		expect(tickets).toEqual([...children].sort().map((incident) => ({
			incident, gamas_incident: parent, source_endpoint: 'nossa_closed', status: 'BACKEND'
		})));
		const canonicalBeforeReplay = await database`SELECT id,incident,version,source_hash,gamas_incident
			FROM public.tickets WHERE incident=ANY(${children}::text[]) ORDER BY incident`;
		const [revisionBeforeReplay] = await database`SELECT revision FROM public.sync_revision WHERE singleton=true`;
		const [eventsBeforeReplay] = await database`SELECT count(*)::int AS count FROM public.ticket_status_events
			WHERE ticket_id IN (SELECT id FROM public.tickets WHERE incident=ANY(${children}::text[]))`;
		const replay = await runNossaSyncCycleWithDatabase({
			database,
			runId,
			stream: 'closed',
			sourceEndpoint: 'nossa_closed',
			request: { resource: 'nossa_closed', incident: parent, baseUrl: 'https://bridge.example',
				dateFrom: '2026-12-07', dateTo: '2026-12-07', limit: 100 },
			fetchPage: (request) => fetchNossaWindowPage(request, { fetchImpl: async () => Response.json(response) }),
			derive: catalog.derive
		});
		expect(replay).toMatchObject({ scanState: 'observed_end', projected: 2, rejected: 0, checkpointEligible: false });
		const canonicalAfterReplay = await database`SELECT id,incident,version,source_hash,gamas_incident
			FROM public.tickets WHERE incident=ANY(${children}::text[]) ORDER BY incident`;
		const [revisionAfterReplay] = await database`SELECT revision FROM public.sync_revision WHERE singleton=true`;
		const [eventsAfterReplay] = await database`SELECT count(*)::int AS count FROM public.ticket_status_events
			WHERE ticket_id IN (SELECT id FROM public.tickets WHERE incident=ANY(${children}::text[]))`;
		expect(canonicalAfterReplay).toEqual(canonicalBeforeReplay);
		expect(revisionAfterReplay.revision).toBe(revisionBeforeReplay.revision);
		expect(eventsAfterReplay.count).toBe(eventsBeforeReplay.count);
		const [parentTicket] = await database`SELECT incident FROM public.tickets WHERE incident=${parent}`;
		expect(parentTicket).toBeUndefined();
	} finally {
		try {
			await database.begin(async (transaction) => {
				await transaction`DELETE FROM public.sync_quarantine WHERE run_id=${runId}::uuid`;
				await transaction`DELETE FROM public.ticket_status_events WHERE ticket_id IN
					(SELECT id FROM public.tickets WHERE incident=ANY(${children}::text[]))`;
				await transaction`DELETE FROM public.tickets WHERE incident=ANY(${children}::text[])`;
				await transaction`DELETE FROM public.sync_runs WHERE id=${runId}::uuid`;
			});
			if (catalogInserted) await database`DELETE FROM public.source_vlookup WHERE value_id=${catalogValueId}`;
			if (revisionBefore) await database`UPDATE public.sync_revision SET revision=${revisionBefore.revision} WHERE singleton=true`;
			else await database`DELETE FROM public.sync_revision WHERE singleton=true`;
			const [remaining] = await database`SELECT
				(SELECT count(*)::int FROM public.tickets WHERE incident=ANY(${children}::text[]) OR incident=${parent}) AS tickets,
				(SELECT count(*)::int FROM public.sync_runs WHERE id=${runId}::uuid) AS runs,
				(SELECT count(*)::int FROM public.sync_quarantine WHERE run_id=${runId}::uuid) AS quarantine,
				(SELECT count(*)::int FROM public.source_vlookup WHERE value_id=${catalogValueId}) AS catalog`;
			expect(remaining).toEqual({ tickets: 0, runs: 0, quarantine: 0, catalog: 0 });
		} finally {
			await database.close();
		}
	}
});
