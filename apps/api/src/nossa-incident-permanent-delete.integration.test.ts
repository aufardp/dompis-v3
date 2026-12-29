import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { Elysia } from 'elysia';
import { createSession, schema } from '@dompis/db';
import { drizzle } from 'drizzle-orm/bun-sql';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createNossaIncidentBatchRoutes } from './nossa-incident-batches';
import { fetchNossaWindowPage } from '../../worker/src/nossa-client';
import { processOneNossaIncidentBatchItem } from '../../worker/src/nossa-incident-batch-queue';
import { createNossaRunTelemetry } from '../../worker/src/nossa-run-telemetry';
import { runNossaSyncStream } from '../../worker/src/nossa-sync-run';

test('manual batch history restores active and completed results for the creator only', async () => {
	const url = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	const owner = new SQL(url, { max: 1 });
	const runtime = new SQL(url, { max: 1 });
	const suffix = randomUUID().slice(0, 8);
	const token = randomBytes(32).toString('base64url');
	const origin = 'https://localhost';
	const path = '/api/admin/nossa/incident-batches';
	try {
		const [actor, other] = await owner<{ id: string }[]>`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
			SELECT usernames.name,'Synthetic','fixture',r.id,true FROM roles r
			CROSS JOIN (VALUES (${'history-' + suffix}),(${'outside-' + suffix})) usernames(name)
			WHERE r.code='superadmin' RETURNING id`;
		if (!actor || !other) throw new Error('synthetic_actors_missing');
		const [active, completed, removed, csv, outside] = await owner<{ id: string; request_id: string }[]>`
			INSERT INTO sync_ingestion_batches(created_by,request_id,request_hash,total_items,status,completed_items,
				failed_items,not_found_items,finished_at,items_purged_at,expires_at,csv_import)
			SELECT creator,uuidv7(),decode(repeat('00',32),'hex'),2,status,
				CASE WHEN status='queued' THEN 0 ELSE 2 END,
				CASE WHEN status='queued' THEN 0 ELSE 1 END,CASE WHEN status='queued' THEN 0 ELSE 1 END,
				CASE WHEN status='queued' THEN NULL ELSE now() END,
				CASE WHEN purged THEN now() ELSE NULL END,now()+interval '1 hour',imported
			FROM (VALUES (${actor.id}::uuid,'queued',false,false),(${actor.id}::uuid,'partial',false,false),
				(${actor.id}::uuid,'partial',true,false),(${actor.id}::uuid,'partial',false,true),(${other.id}::uuid,'partial',false,false))
				AS fixtures(creator,status,purged,imported)
			RETURNING id,request_id`;
		if (!active || !completed || !removed || !csv || !outside) throw new Error('synthetic_batches_missing');
		await owner`INSERT INTO sync_ingestion_batch_items(batch_id,incident,position,status,finished_at)
			VALUES (${completed.id}::uuid,${'HISTORY-FAILED-' + suffix.toUpperCase()},0,'failed',now()),
			(${completed.id}::uuid,${'HISTORY-MISSING-' + suffix.toUpperCase()},1,'not_found',now())`;
		await createSession(drizzle({ client: owner, schema }), actor.id, hashSessionToken(token), new Date(Date.now() + 120_000));
		await runtime`SET ROLE dompis_api`;
		const app = new Elysia().use(createNossaIncidentBatchRoutes(drizzle({ client: runtime, schema }), origin,
			{ NOSSA_INCIDENT_PERMANENT_DELETE_ENABLED: 'true' }));
		const get = (suffix: string) => app.handle(new Request(origin + path + suffix,
			{ headers: { cookie: `__Host-dompis_session=${token}`, origin } }));
		const response = await get('/queue-summary');
		expect(response.status).toBe(200);
		const lists = await response.json() as { activeBatches: { requestId: string }[]; recentBatches: { requestId: string }[] };
		expect(lists.activeBatches.map((item) => item.requestId)).toEqual([active.request_id]);
		expect(lists.recentBatches.map((item) => item.requestId)).toEqual([completed.request_id]);
		expect(await (await get('/' + completed.request_id)).json()).toMatchObject({ purgeEnabled: true,
			batch: { items: [{ status: 'failed' }, { status: 'not_found' }] } });
		expect((await get('/' + outside.request_id)).status).toBe(404);
	} finally {
		await owner`DELETE FROM users WHERE username IN (${'history-' + suffix},${'outside-' + suffix})`;
		await Promise.all([owner.close(), runtime.close()]);
	}
});

test('hard deletion accepts exact misses from a long batch until it expires', async () => {
	const url = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	const owner = new SQL(url, { max: 1 });
	const runtime = new SQL(url, { max: 1 });
	const worker = new SQL(url, { max: 1 });
	const fixture = 'PURGE-' + randomUUID().slice(0, 8).toUpperCase();
	const [first, second, timedOut, inconsistent] = [`${fixture}-A`, `${fixture}-B`, `${fixture}-T`, `${fixture}-Z`];
	const incidents = [first, second, timedOut, inconsistent];
	const requestId = randomUUID();
	const origin = 'https://localhost';
	const path = `/api/admin/nossa/incident-batches/${requestId}/permanent-delete`;
	const password = 'synthetic-reauthentication';
	const token = randomBytes(32).toString('base64url');
	const csrf = randomBytes(32).toString('base64url');
	try {
		await owner`INSERT INTO source_vlookup(value_id,jenis_tiket) SELECT 2000000047,'REGULER'
			WHERE NOT EXISTS(SELECT 1 FROM source_vlookup)`;
		const [actor] = await owner`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
			SELECT ${fixture.toLowerCase()},'Synthetic',${await Bun.password.hash(password)},id,true FROM roles WHERE code='superadmin' RETURNING id`;
		const [batch] = await owner`INSERT INTO sync_ingestion_batches(created_by,request_id,request_hash,total_items,created_at,expires_at)
			VALUES(${actor.id}::uuid,${requestId}::uuid,decode(repeat('00',32),'hex'),${incidents.length},
				now()-interval '5 hours',now()+interval '19 hours') RETURNING id`;
		for (const [position, incident] of incidents.entries()) {
			await owner`INSERT INTO sync_ingestion_batch_items(batch_id,incident,position,attempts)
				VALUES(${batch.id}::uuid,${incident},${position},${incident === timedOut ? 2 : 0})`;
			await owner`INSERT INTO tickets(incident,status,lifecycle,data_origin,migrated_at,operational_bucket,kpi_seg,rule_version)
				VALUES(${incident},'BACKEND','open','legacy',now(),'kpi_customer','b2c','synthetic')`;
		}
		const [archiveRun] = await owner`INSERT INTO sync_runs(stream,status) VALUES('legacy_migration','running') RETURNING id`;
		await owner`INSERT INTO ticket_legacy_archive(legacy_ticket_id,ticket_id,run_id,legacy_payload,disposition,row_hash)
			SELECT ${Number.parseInt(fixture.slice(6), 16) + 1},id,${archiveRun.id}::uuid,'{}'::jsonb,'imported',decode(repeat('00',32),'hex') FROM tickets WHERE incident=${first}`;
		await owner`INSERT INTO ticket_status_events(ticket_id,ticket_version,to_status,to_lifecycle,source_endpoint)
			SELECT id,version,status,lifecycle,'nossa' FROM tickets WHERE incident=${first}`;
		await owner`INSERT INTO nossa_ticket_watch(ticket_id) SELECT id FROM tickets WHERE incident=${first}`;
		const [target] = await owner<{ id: string }[]>`SELECT id FROM tickets WHERE incident=${first}`;
		if (!target) throw new Error('synthetic_target_missing');
		await createSession(drizzle({ client: owner, schema }), actor.id, hashSessionToken(token), new Date(Date.now()+120_000));
		await runtime`SET ROLE dompis_api`;
		await worker`SET ROLE dompis_worker`;
		const workerId = randomUUID();
		const requests: string[] = [];
		const lookup: Parameters<typeof processOneNossaIncidentBatchItem>[3] = async ({ resource, incident }) => {
			const telemetry = createNossaRunTelemetry();
			return runNossaSyncStream({
				database: worker, resource, origin: 'incident_review', telemetry: telemetry.snapshot,
				request: { baseUrl: 'https://fixture.invalid', resource, incident, limit: 100, dateFrom: '2026-01-01', dateTo: '2026-01-01' },
				fetchPage: req => fetchNossaWindowPage(req, { maxAttempts: 1, fetchImpl: async (_, init) => {
					requests.push(`${incident}:${resource}`);
					expect(init?.method).toBe('GET');
					telemetry.record({ type: 'request_gate_admitted', wait_ms: 0, gate_database_ms: 0 });
					if (incident === timedOut && resource === 'nossa_closed') {
						telemetry.record({ type: 'request_http_finished', status: null, http_response_ms: 1 });
						throw new DOMException('fixture timeout', 'TimeoutError');
					}
					telemetry.record({ type: 'request_http_finished', status: 200, http_response_ms: 1 });
					return Response.json({ ok: true, resource, matched_by: 'incident', is_induk: false, induk_gamas: null,
						filters: { incident }, meta: { count: incident === inconsistent && resource === 'nossa_closed' ? 1 : 0,
							limit: req.limit, offset: req.offset }, data: [], generated_at: 'fixture' });
				} })
			});
		};
		for (const incident of incidents) {
			expect(await processOneNossaIncidentBatchItem(worker, workerId, Date.now(), lookup, batch.id, true)).toBe(true);
			expect(requests.slice(-2)).toEqual([`${incident}:nossa`, `${incident}:nossa_closed`]);
		}
		const [early] = await owner<{ item_id: string; open_run_id: string; closed_run_id: string }[]>`
			SELECT e.item_id,e.open_run_id,e.closed_run_id FROM nossa_incident_absence_evidence e
			WHERE e.ticket_id=${target.id}::uuid`;
		if (!early?.closed_run_id) throw new Error('early_absence_evidence_missing');
		await owner`UPDATE sync_runs SET started_at=started_at-interval '4 hours',finished_at=finished_at-interval '4 hours'
			WHERE id IN (${early.open_run_id}::uuid,${early.closed_run_id}::uuid)`;
		await owner`UPDATE nossa_incident_absence_evidence SET checked_from=checked_from-interval '4 hours'
			WHERE item_id=${early.item_id}::uuid`;
		await owner`UPDATE tickets SET updated_at=updated_at-interval '4 hours' WHERE id=${target.id}::uuid`;
		const db = drizzle({ client: runtime, schema });
		const app = new Elysia().use(createNossaIncidentBatchRoutes(db, origin, { NOSSA_INCIDENT_PERMANENT_DELETE_ENABLED: 'true' }));
		const disabled = new Elysia().use(createNossaIncidentBatchRoutes(db, origin, {}));
		const headers = { cookie: `__Host-dompis_session=${token}; __Host-dompis_csrf=${csrf}`, origin,
			'x-csrf-token': csrf, 'content-type': 'application/json' };
		const get = () => new Request(origin+path, { headers });
		const post = (digest: string, phrase: string, pass = password) => app.handle(new Request(origin+path, {
			method: 'POST', headers, body: JSON.stringify({ digest, confirmation: phrase, currentPassword: pass })
		}));
		expect((await disabled.handle(get())).status).toBe(404);
		const response = await app.handle(get());
		expect(response.status).toBe(200);
		const initial = await response.json() as { digest: string; items: { incident: string }[] };
		expect(initial.items.map(item => item.incident)).toEqual([first, second]);
		expect(initial.items[0]).toMatchObject({ statusEvents: 1, legacyArchives: 1 });
		await owner`UPDATE sync_ingestion_batches SET expires_at=clock_timestamp()-interval '1 second' WHERE id=${batch.id}::uuid`;
		const [expiredPreview] = await runtime`SELECT public.nossa_incident_batch_purge(
			${actor.id}::uuid,${requestId}::uuid,NULL,NULL,NULL) AS result`;
		expect(expiredPreview?.result).toEqual({ error: 'purge_batch_unavailable' });
		const [expiredConfirmation] = await runtime`SELECT public.nossa_incident_batch_purge(
			${actor.id}::uuid,${requestId}::uuid,${initial.digest},'HAPUS 2 TIKET','fixture') AS result`;
		expect(expiredConfirmation?.result).toEqual({ error: 'purge_batch_unavailable' });
		await owner`UPDATE sync_ingestion_batches SET expires_at=created_at+interval '24 hours' WHERE id=${batch.id}::uuid`;
		expect((await post(initial.digest, 'HAPUS 2 TIKET', 'wrong')).status).toBe(403);
		expect((await post(initial.digest, 'HAPUS 3 TIKET')).status).toBe(409);
		await owner`UPDATE tickets SET version=version+1 WHERE incident=${second}`;
		expect((await post(initial.digest, 'HAPUS 2 TIKET')).status).toBe(409);
		expect(await owner`SELECT id FROM tickets WHERE incident=ANY(${incidents}::text[])`).toHaveLength(incidents.length);
		const { digest, items } = await (await app.handle(get())).json() as typeof initial;
		expect(items.map(item => item.incident)).toEqual([first]);
		const receipt = await post(digest, 'HAPUS 1 TIKET');
		expect(receipt.status).toBe(200);
		const { auditId } = await receipt.json() as { auditId: string };
		expect(await owner<{ incident: string }[]>`SELECT incident FROM tickets WHERE incident=ANY(${incidents}::text[]) ORDER BY incident`)
			.toEqual([{ incident: second }, { incident: timedOut }, { incident: inconsistent }]);
		expect(await owner`SELECT id FROM ticket_legacy_archive WHERE run_id=${archiveRun.id}::uuid`).toHaveLength(0);
		expect(await owner`SELECT ticket_id FROM ticket_status_events WHERE ticket_id=${target.id}::uuid`).toHaveLength(0);
		expect(await owner`SELECT ticket_id FROM nossa_ticket_watch WHERE ticket_id=${target.id}::uuid`).toHaveLength(0);
		const [audit] = await owner`SELECT action,metadata FROM audit_events WHERE id=${auditId}::uuid`;
		expect(audit).toEqual({ action: 'sync.incident_batch_permanent_delete', metadata: { deleted: 1, incidents: [first] } });
		const [grants] = await owner`SELECT has_table_privilege('dompis_api','public.tickets','DELETE') AS api_delete,
			has_table_privilege('dompis_api','public.nossa_incident_absence_evidence','INSERT') AS api_forge,
			has_function_privilege('dompis_worker','public.nossa_incident_batch_purge(uuid,uuid,text,text,text)','EXECUTE') AS worker_delete`;
		expect(grants).toEqual({ api_delete: false, api_forge: false, worker_delete: false });
	} finally {
		await Promise.all([owner.close(), runtime.close(), worker.close()]);
	}
});
