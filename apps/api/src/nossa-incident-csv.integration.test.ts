import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { randomBytes, randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/bun-sql';
import { eq } from 'drizzle-orm';
import { Elysia } from 'elysia';
import { createSession, database, schema } from '@dompis/db';
import { hashSessionToken } from './auth';
import { createNossaIncidentCsvRoutes } from './nossa-incident-csv';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { advanceNossaIncidentCsv } from '../../worker/src/nossa-incident-csv';
import { processOneNossaIncidentBatchItem, maintainNossaIncidentBatchQueue } from '../../worker/src/nossa-incident-batch-queue';
import { runNossaPollScheduler } from '../../worker/src/nossa-poll-scheduler';
import { runNossaSyncStream } from '../../worker/src/nossa-sync-run';
import { fetchNossaWindowPage } from '../../worker/src/nossa-client';
import { createNossaRunTelemetry } from '../../worker/src/nossa-run-telemetry';

const path = '/api/admin/nossa/incident-imports';
const origin = 'https://localhost';

test('CSV API authenticates ownership, resumes chunks, and processes real queue and writer through mock NOSSA', async () => {
	const url = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	if (!database) throw new Error('test_database_missing');
	const admin = new SQL(url, { max: 1 });
	const roleUrl = (role: string) => { const target = new URL(url); target.username = role; return target.toString(); };
	const runtime = new SQL(roleUrl('dompis_worker'), { max: 2 });
	const apiPool = new SQL(roleUrl('dompis_api'), { max: 2 });
	const api = drizzle({ client: apiPool, schema });
	const app = new Elysia().use(createNossaIncidentCsvRoutes(api, origin, { NOSSA_INCIDENT_CSV_ENABLED: 'true' }));
	const disabled = new Elysia().use(createNossaIncidentCsvRoutes(api, origin, {}));
	const [role] = await database.select().from(schema.roles).where(eq(schema.roles.code, 'superadmin')).limit(1);
	if (!role) throw new Error('superadmin_role_missing');
	const actors: string[] = [];
	const id = randomUUID();
	const secondId = randomUUID();
	const prefix = `CSV-${randomBytes(4).toString('hex').toUpperCase()}-`;
	const insertedIncident = `${prefix}WRITER-1`;
	const closedIncident = `${prefix}WRITER-2`;
	const notFoundIncident = `-${prefix}MISSING`;
	const invalidIncident = `${prefix}MALFORMED`;
	const crashIncident = `${prefix}CRASH`;
	const catalogValueId = 2_000_000_000 + randomBytes(2).readUInt16BE();
	let mockMalformed = true;
	async function actor(globalScope: boolean) {
		if (!database) throw new Error('test_database_missing');
		const [user] = await database.insert(schema.users).values({ username: `csv-${randomBytes(8).toString('hex')}`,
			displayName: 'Synthetic CSV test', roleId: role!.id, globalScope, passwordHash: 'synthetic' }).returning();
		if (!user) throw new Error('test_actor_missing');
		actors.push(user.id);
		const token = randomBytes(32).toString('base64url');
		const csrf = randomBytes(32).toString('base64url');
		await createSession(database, user.id, hashSessionToken(token), new Date(Date.now() + 3_600_000));
		return (route = '', method = 'GET', body?: unknown, wrongCsrf = false, handler = app) => handler.handle(new Request(origin + path + route, {
			method, headers: { cookie: `__Host-dompis_session=${token}; __Host-dompis_csrf=${csrf}`, origin,
				'x-csrf-token': wrongCsrf ? 'invalid' : csrf, 'content-type': 'application/json' },
			...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) })
		}));
	}
	const jobPath = `/${id}`;
	const [owner, other, scoped] = [await actor(true), await actor(true), await actor(false)];
	let revision = 0;
	async function act(action: string, actionId = randomUUID(), expectedRevision = revision) {
		const response = await owner(jobPath + '/actions', 'POST', { action, actionId, revision: expectedRevision });
		const payload = await response.json();
		expect(response.status, JSON.stringify(payload)).toBe(200);
		revision = payload.job.revision;
		return payload.job;
	}
	async function current() { const response = await owner(jobPath); expect(response.status).toBe(200); return (await response.json()).job; }
	async function runPhase(stop: number) {
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), 75_000);
		const calls: { stream: string; incident: string | null }[] = [];
		try {
			await runNossaPollScheduler({
				database: runtime, signal: controller.signal,
				config: { ok: true, enabled: true, databaseUrl: url, baseUrl: 'https://bridge.example', apiKey: 'synthetic',
					apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ', requestsPerMinute: 40, incidentCsv: true },
				fetchImpl: async input => {
					const endpoint = new URL(String(input));
					const resource = endpoint.pathname.endsWith('/nossa-closed') ? 'nossa_closed' : 'nossa';
					const incident = endpoint.searchParams.get('incident');
					calls.push({ stream: resource, incident });
					const matched = incident === insertedIncident || (incident === closedIncident && resource === 'nossa_closed') ||
						(incident === invalidIncident && !mockMalformed);
					const rows = matched ? [{ Incident: incident, Status: resource === 'nossa_closed' ? 'CLOSED' : 'BACKEND',
						Status_Date: '2026-12-25T15:00:00+07:00' }] : [];
					if (calls.filter(call => call.incident !== null).length >= stop) controller.abort();
					return Response.json({ ok: true, resource, generated_at: '2026-12-25T15:40:00+07:00',
						...(incident ? { matched_by: 'incident', is_induk: false, induk_gamas: null,
							filters: { incident: incident === invalidIncident && mockMalformed ? `${prefix}WRONG` : incident } } : { filters: [] }),
						meta: { count: rows.length, limit: Number(endpoint.searchParams.get('limit')),
							offset: Number(endpoint.searchParams.get('offset')), ...(incident ? { is_induk: false } : {}) }, data: rows });
				}
			});
		} finally { clearTimeout(timeout); }
		await advanceNossaIncidentCsv(runtime, false);
		await advanceNossaIncidentCsv(runtime, true);
		expect(calls.slice(0, 2)).toEqual([{ stream: 'nossa', incident: null }, { stream: 'nossa_closed', incident: null }]);
		expect(calls.filter(call => call.incident !== null)).toHaveLength(stop);
	}
	try {
		const draft = { id, fileDigest: 'a'.repeat(64), expectedRows: 5 };
		expect((await owner('', 'GET', undefined, false, disabled)).status).toBe(404);
		expect((await scoped('', 'POST', draft)).status).toBe(403);
		expect((await owner('', 'POST', draft, true)).status).toBe(403);
		const created = await owner('', 'POST', draft);
		expect(created.status, await created.clone().text()).toBe(200);
		expect(await (await owner()).json()).toMatchObject({ maxRows: 200_000, jobs: [{ id, status: 'uploading' }] });
		expect(await (await other()).json()).toMatchObject({ jobs: [] });
		expect((await owner('', 'POST', { ...draft, id: secondId })).status).toBe(409);
		expect((await other(jobPath)).status).toBe(404);
		expect((await owner(jobPath + '/complete', 'POST')).status).toBe(409);
		const chunk = { incidents: [insertedIncident, closedIncident, notFoundIncident, invalidIncident, insertedIncident.toLowerCase()] };
		expect((await owner(jobPath + '/chunks/1', 'PUT', chunk)).status).toBe(409);
		const padded = await owner(jobPath + '/chunks/0', 'PUT', JSON.stringify(chunk) + ' '.repeat(12300));
		expect(padded.status).toBeGreaterThanOrEqual(400);
		const uploaded = await owner(jobPath + '/chunks/0', 'PUT', chunk);
		expect(uploaded.status, await uploaded.clone().text()).toBe(200);
		expect(await uploaded.json()).toEqual({ nextChunk: 1 });
		expect((await owner(jobPath + '/chunks/0', 'PUT', chunk)).status).toBe(200);
		expect((await owner(jobPath + '/chunks/0', 'PUT', { incidents: [...chunk.incidents].reverse() })).status).toBe(409);
		expect((await owner(jobPath + '/complete', 'POST')).status).toBe(200);
		expect(await current()).toMatchObject({ status: 'ready', uniqueRows: 4, uploadedRows: 5 });
		const actionId = randomUUID();
		expect(await act('start', actionId)).toMatchObject({ status: 'queued', revision: 1 });
		expect(await act('start', actionId, 0)).toMatchObject({ status: 'queued', revision: 1 });
		expect(await act('pause')).toMatchObject({ status: 'paused' });
		expect(await advanceNossaIncidentCsv(runtime, true)).toBeNull();
		expect(await act('resume')).toMatchObject({ status: 'queued' });
		const child = await advanceNossaIncidentCsv(runtime, true);
		expect(child).not.toBeNull();
		expect(await processOneNossaIncidentBatchItem(runtime, randomUUID(), Date.now(), async () => { throw new Error('manual leaked CSV'); })).toBe(false);
		expect(await act('pause')).toMatchObject({ status: 'paused' });
		await admin`UPDATE public.sync_ingestion_batches SET expires_at=now()-interval '25 hours' WHERE id=${child!.batchId}::uuid`;
		await maintainNossaIncidentBatchQueue(runtime, Date.now());
		expect(await advanceNossaIncidentCsv(runtime, true)).toBeNull();
		expect(await processOneNossaIncidentBatchItem(runtime, randomUUID(), Date.now(), async () => { throw new Error('CSV ran while paused'); }, null, false, undefined, child!)).toBe(false);
		expect(await act('resume')).toMatchObject({ status: 'queued' });
		await admin`INSERT INTO public.source_vlookup(value_id,jenis_tiket) VALUES(${catalogValueId},'REGULER') ON CONFLICT DO NOTHING`;
		await admin`UPDATE public.nossa_reconciliation SET enabled=false,seed_complete=true WHERE singleton`;
		await admin`UPDATE public.sync_control SET polling_enabled=true,requests_per_minute=40 WHERE singleton`;
		await admin`UPDATE public.sync_request_gate SET next_allowed_at='-infinity',auth_paused=false,circuit_until=NULL WHERE gate_key='nossa'`;
		// Drain real Open/Closed lookup steps through the existing scheduler and its durable gate.
		await runPhase(6);
		expect(await current()).toMatchObject({ status: 'completed', succeeded: 2, notFound: 1, failed: 1, requests: 6 });
		expect((await admin`SELECT status FROM public.tickets WHERE incident=${closedIncident}`)[0]?.status).toBe('CLOSED');
		const failures = await owner(jobPath + '/items?status=failed');
		expect(await failures.json()).toMatchObject({ items: [{ incident: invalidIncident, status: 'failed' }] });
		expect((await owner(jobPath + '/items?incident=' + insertedIncident)).status).toBe(200);
		const exportResult = await owner(jobPath + '/results.csv');
		expect(exportResult.status).toBe(200);
		expect(await exportResult.text()).toContain(`"'${notFoundIncident}","not_found"`);
		mockMalformed = false;
		expect(await act('retry-failed')).toMatchObject({ status: 'queued' });
		await runPhase(1);
		expect(await current()).toMatchObject({ status: 'completed', succeeded: 3, notFound: 1, failed: 0, requests: 7 });
		expect((await admin`SELECT count(*)::int AS n FROM public.tickets WHERE incident=${insertedIncident}`)[0]?.n).toBe(1);
		const secondPath = `/${secondId}`;
		expect((await owner('', 'POST', { id: secondId, fileDigest: 'c'.repeat(64), expectedRows: 1 })).status).toBe(200);
		expect((await owner(secondPath + '/chunks/0', 'PUT', { incidents: [`${prefix}CANCEL`] })).status).toBe(200);
		expect((await owner(secondPath + '/complete', 'POST')).status).toBe(200);
		expect((await owner(secondPath + '/actions', 'POST', { action: 'start', actionId: randomUUID(), revision: 0 })).status).toBe(200);
		const cancelledBatch = await advanceNossaIncidentCsv(runtime, true);
		expect(cancelledBatch?.jobId).toBe(secondId);
		expect((await owner(secondPath + '/actions', 'POST', { action: 'cancel', actionId: randomUUID(), revision: 1 })).status).toBe(200);
		const maintenanceAbort = new AbortController();
		let maintenanceWaits = 0;
		let maintenanceTime = Date.now();
		let physicalDuringCancellation = 0;
		await admin`UPDATE public.sync_request_gate SET auth_paused=false,next_allowed_at='-infinity',circuit_until=NULL
			WHERE gate_key='nossa'`;
		await runNossaPollScheduler({
			database: runtime, signal: maintenanceAbort.signal, now: () => maintenanceTime,
			wait: async () => { maintenanceTime += 61_000; if (++maintenanceWaits >= 3) maintenanceAbort.abort(); },
			config: { ok: true, enabled: true, databaseUrl: url, baseUrl: 'https://bridge.example', apiKey: 'synthetic',
				apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ', requestsPerMinute: 40, incidentCsv: true },
			fetchImpl: async () => { physicalDuringCancellation++; return new Response(null, { status: 401 }); }
		});
		expect(physicalDuringCancellation).toBe(1);
		expect(await (await owner(secondPath)).json()).toMatchObject({ job: { status: 'cancelled', requests: 0, activeBatchTotal: null } });

		const thirdId = randomUUID();
		const thirdPath = `/${thirdId}`;
		expect((await owner('', 'POST', { id: thirdId, fileDigest: 'd'.repeat(64), expectedRows: 1 })).status).toBe(200);
		expect((await owner(thirdPath + '/chunks/0', 'PUT', { incidents: [crashIncident] })).status).toBe(200);
		expect((await owner(thirdPath + '/complete', 'POST')).status).toBe(200);
		expect((await owner(thirdPath + '/actions', 'POST', { action: 'start', actionId: randomUUID(), revision: 0 })).status).toBe(200);
		const crashBatch = await advanceNossaIncidentCsv(runtime, true);
		if (!crashBatch) throw new Error('csv_crash_batch_missing');
		let loseResult = false;
		const lookup: Parameters<typeof processOneNossaIncidentBatchItem>[3] = async ({ resource, incident, persistDecision }) => {
			const telemetry = createNossaRunTelemetry();
			const result = await runNossaSyncStream({
				database: runtime, resource, origin: 'incident_review', telemetry: telemetry.snapshot,
				...(persistDecision ? { persistIncidentDecision: persistDecision } : {}),
				request: { baseUrl: 'https://fixture.invalid', resource, incident, limit: 100, dateFrom: '2026-01-01', dateTo: '2026-01-01' },
				fetchPage: page => fetchNossaWindowPage(page, { maxAttempts: 1, fetchImpl: async () => {
					telemetry.record({ type: 'request_gate_admitted', wait_ms: 0, gate_database_ms: 0 });
					telemetry.record({ type: 'request_http_finished', status: 200, http_response_ms: 1 });
					return Response.json({ ok: true, resource, matched_by: 'incident', is_induk: false, induk_gamas: null,
						filters: { incident }, meta: { count: 1, limit: 100, offset: 0, is_induk: false },
						data: [{ Incident: incident, Status: 'BACKEND', Status_Date: '2026-12-25T15:00:00+07:00' }], generated_at: 'fixture' });
				} })
			});
			if (loseResult) throw new Error('fixture_lost_result_after_commit');
			return result;
		};
		let unlock = () => {};
		let locked = () => {};
		const holding = new Promise<void>(resolve => { unlock = resolve; });
		const ready = new Promise<void>(resolve => { locked = resolve; });
		const competingWriter = admin.begin(async tx => {
			await tx`SELECT pg_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0))`;
			locked();
			await holding;
		});
		await ready;
		try {
			await expect(processOneNossaIncidentBatchItem(runtime, randomUUID(), Date.now(), lookup, null, false, undefined, crashBatch))
				.rejects.toThrow('csv_database_busy');
		} finally { unlock(); await competingWriter; }
		expect((await admin`SELECT status,attempts,error_code FROM public.sync_ingestion_batch_items
			WHERE batch_id=${crashBatch.batchId}::uuid`)[0]).toEqual({ status: 'processing', attempts: 1, error_code: 'csv_database_busy' });
		await admin`UPDATE public.sync_ingestion_batch_items SET lease_until=now()-interval '1 second'
			WHERE batch_id=${crashBatch.batchId}::uuid`;
		loseResult = true;
		expect(await processOneNossaIncidentBatchItem(runtime, randomUUID(), Date.now(), lookup, null, false, undefined, crashBatch)).toBe(true);
		expect((await admin`SELECT status,attempts,outcome FROM public.sync_ingestion_batch_items
			WHERE batch_id=${crashBatch.batchId}::uuid`)[0]).toEqual({ status: 'succeeded', attempts: 2, outcome: 'inserted' });
		await advanceNossaIncidentCsv(runtime, false);
		await advanceNossaIncidentCsv(runtime, true);
		expect(await (await owner(thirdPath)).json()).toMatchObject({ job: { status: 'completed', succeeded: 1, requests: 2 } });
	} finally {
		await apiPool.close();
		await runtime.close();
		await admin`DELETE FROM public.audit_events WHERE actor_id=ANY(${actors}::uuid[])`;
		await admin`DELETE FROM public.users WHERE id=ANY(${actors}::uuid[])`;
		await admin`DELETE FROM public.ticket_status_events WHERE ticket_id IN
			(SELECT id FROM public.tickets WHERE incident IN (${insertedIncident},${closedIncident},${invalidIncident},${crashIncident}))`;
		await admin`DELETE FROM public.tickets WHERE incident IN (${insertedIncident},${closedIncident},${invalidIncident},${crashIncident})`;
		await admin`DELETE FROM public.source_vlookup WHERE value_id=${catalogValueId}`;
		await admin`UPDATE public.sync_request_gate SET auth_paused=false,next_allowed_at='-infinity',circuit_until=NULL WHERE gate_key='nossa'`;
		await admin.close();
	}
}, 160_000);
