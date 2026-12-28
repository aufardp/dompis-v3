import { expect, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Elysia } from 'elysia';
import { createSession, database, schema } from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createNossaIncidentFocusRoutes } from './nossa-incident-focus';

test('focus mode requires a global superadmin, validates duration and records activation and stop', async () => {
	getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	if (!database) throw new Error('test_database_missing');
	const password = 'synthetic-focus-password';
	const token = randomBytes(32).toString('base64url');
	const csrf = randomBytes(32).toString('base64url');
	const origin = 'https://localhost';
	const [role] = await database.select().from(schema.roles).where(eq(schema.roles.code, 'superadmin')).limit(1);
	if (!role) throw new Error('superadmin_role_missing');
	const [actor] = await database.insert(schema.users).values({ username: `focus-${randomBytes(8).toString('hex')}`,
		displayName: 'Focus test', roleId: role.id, globalScope: false, passwordHash: await Bun.password.hash(password) }).returning();
	if (!actor) throw new Error('focus_test_actor_missing');
	const [before] = await database.select({ until: schema.syncControl.incidentFocusUntil,
		updatedBy: schema.syncControl.incidentFocusUpdatedBy, updatedAt: schema.syncControl.incidentFocusUpdatedAt })
		.from(schema.syncControl).where(eq(schema.syncControl.singleton, true)).limit(1);
	await createSession(database, actor.id, hashSessionToken(token), new Date(Date.now() + 60_000));
	const app = new Elysia().use(createNossaIncidentFocusRoutes(database, origin));
	const headers = { cookie: `__Host-dompis_session=${token}; __Host-dompis_csrf=${csrf}`, origin,
		'x-csrf-token': csrf, 'content-type': 'application/json' };
	const post = (path: string, body: unknown, csrfToken = csrf) => app.handle(new Request(origin + path, {
		method: 'POST', headers: { ...headers, 'x-csrf-token': csrfToken }, body: JSON.stringify(body)
	}));
	try {
		expect((await post('/api/admin/nossa/incident-focus/activate', { durationMinutes: 60, currentPassword: password })).status).toBe(403);
		await database.update(schema.users).set({ globalScope: true }).where(eq(schema.users.id, actor.id));
		expect((await post('/api/admin/nossa/incident-focus/activate', { durationMinutes: 60, currentPassword: password }, 'invalid')).status).toBe(403);
		expect((await post('/api/admin/nossa/incident-focus/activate', { durationMinutes: 90, currentPassword: password })).status).toBe(400);
		expect((await post('/api/admin/nossa/incident-focus/activate', { durationMinutes: 60, currentPassword: 'wrong' })).status).toBe(403);
		const rejected = await post('/api/admin/nossa/incident-focus/activate', { durationMinutes: 60, currentPassword: password, batchId: randomUUID() });
		expect(rejected.status).toBe(409);
		const [batch] = await database.insert(schema.syncIngestionBatches).values({
			createdBy: actor.id, requestId: randomUUID(), requestHash: Buffer.alloc(32), totalItems: 1,
			expiresAt: new Date(Date.now() + 60_000)
		}).returning({ id: schema.syncIngestionBatches.id });
		const activated = await post('/api/admin/nossa/incident-focus/activate', { durationMinutes: 60, currentPassword: password, batchId: batch!.id });
		expect(activated.status).toBe(200);
		expect(await activated.json()).toMatchObject({ active: true, updatedBy: actor.id, batchId: batch!.id });
		const stopped = await post('/api/admin/nossa/incident-focus/stop', { currentPassword: password });
		expect(stopped.status).toBe(200);
		expect(await stopped.json()).toMatchObject({ active: false, endsAt: null, updatedBy: actor.id, batchId: null });
		const entries = await database.select().from(schema.auditEvents).where(eq(schema.auditEvents.actorId, actor.id));
		expect(entries.map((entry) => entry.action)).toContain('sync.incident_focus_changed');
	} finally {
		await database.update(schema.syncControl).set({ incidentFocusUntil: before?.until ?? null,
			incidentFocusUpdatedBy: before?.updatedBy ?? null, incidentFocusUpdatedAt: before?.updatedAt ?? null })
			.where(eq(schema.syncControl.singleton, true));
		await database.delete(schema.auditEvents).where(eq(schema.auditEvents.actorId, actor.id));
		await database.delete(schema.sessions).where(eq(schema.sessions.userId, actor.id));
		await database.delete(schema.users).where(eq(schema.users.id, actor.id));
	}
});

test('CSV focus is scoped to a queued job and ends on completion without returning on retry', async () => {
	getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	if (!database) throw new Error('test_database_missing');
	const password = 'synthetic-csv-focus';
	const csrf = randomBytes(32).toString('base64url');
	const origin = 'https://localhost';
	const path = '/api/admin/nossa/incident-focus';
	const [role] = await database.select({ id: schema.roles.id }).from(schema.roles)
		.where(eq(schema.roles.code, 'superadmin')).limit(1);
	const passwordHash = await Bun.password.hash(password);
	const actors = await database.insert(schema.users).values([0, 1].map(() => ({
		username: 'csv-focus-' + randomUUID(), displayName: 'CSV focus test', roleId: role!.id,
		globalScope: true, passwordHash
	}))).returning({ id: schema.users.id });
	const tokens = await Promise.all(actors.map(async ({ id }) => {
		const token = randomBytes(32).toString('base64url');
		await createSession(database!, id, hashSessionToken(token), new Date(Date.now() + 60_000));
		return token;
	}));
	const [job] = await database.insert(schema.nossaIncidentCsvJobs).values({
		createdBy: actors[0]!.id, fileDigest: 'f'.repeat(64), expectedRows: 1, uploadedRows: 1, uniqueRows: 1, status: 'queued'
	}).returning({ id: schema.nossaIncidentCsvJobs.id });
	const app = new Elysia().use(createNossaIncidentFocusRoutes(database, origin, { NOSSA_INCIDENT_CSV_ENABLED: 'true' }));
	const disabledApp = new Elysia().use(createNossaIncidentFocusRoutes(database, origin, {}));
	const request = (actor: number, body?: unknown, csrfToken = csrf) => new Request(origin + (body ? path + '/activate' : path), {
		method: body ? 'POST' : 'GET', headers: { origin, 'content-type': 'application/json', 'x-csrf-token': csrfToken,
			cookie: '__Host-dompis_session=' + tokens[actor] + '; __Host-dompis_csrf=' + csrf },
		...(body ? { body: JSON.stringify(body) } : {})
	});
	const body = { csvJobId: job!.id, durationMinutes: 1440, currentPassword: password };
	const activeResponse = async (actor: number) => {
		const response = await app.handle(request(actor));
		expect(response.status).toBe(200);
		return response.json();
	};
	try {
		expect((await disabledApp.handle(request(0, body))).status).toBe(409);
		expect(await activeResponse(0)).toMatchObject({ active: false, csvEnabled: true, csvJob: { id: job!.id, uniqueRows: 1 } });
		expect((await app.handle(request(0, body, 'bad-csrf'))).status).toBe(403);
		expect((await app.handle(request(0, { ...body, batchId: randomUUID() }))).status).toBe(400);
		expect((await app.handle(request(1, body))).status).toBe(409);
		expect((await app.handle(request(0, { ...body, currentPassword: 'wrong' }))).status).toBe(403);
		const started = await app.handle(request(0, body));
		expect(started.status).toBe(200);
		const state = await started.json();
		expect(state).toMatchObject({ active: true, mode: 'csv', csvJobId: job!.id, batchId: null });
		expect(Date.parse(state.endsAt) - Date.parse(state.asOf)).toBe(86_400_000);
		expect(await activeResponse(0)).toMatchObject({ active: true, csvJobId: job!.id });
		expect(await activeResponse(1)).toMatchObject({ active: true, mode: 'csv', csvJobId: null, csvJob: null });
		await database.update(schema.nossaIncidentCsvJobs).set({ status: 'completed', finishedAt: new Date() }).where(eq(schema.nossaIncidentCsvJobs.id, job!.id));
		expect(await activeResponse(0)).toMatchObject({ active: false, csvJob: null });
		await database.update(schema.nossaIncidentCsvJobs).set({ status: 'queued', finishedAt: null, revision: 1 }).where(eq(schema.nossaIncidentCsvJobs.id, job!.id));
		expect(await activeResponse(0)).toMatchObject({ active: false, csvJob: { id: job!.id } });
		expect((await app.handle(request(0, body))).status).toBe(200);
		await database.update(schema.nossaIncidentCsvJobs).set({ status: 'paused', revision: 2 }).where(eq(schema.nossaIncidentCsvJobs.id, job!.id));
		expect(await activeResponse(0)).toMatchObject({ active: false, csvJob: null });
	} finally {
		await database.update(schema.syncControl).set({ incidentFocusUntil: null, incidentFocusCsvJobId: null, incidentFocusCsvRevision: null,
			incidentFocusUpdatedBy: null, incidentFocusUpdatedAt: null, updatedBy: null }).where(eq(schema.syncControl.singleton, true));
		for (const { id } of actors) {
			await database.delete(schema.auditEvents).where(eq(schema.auditEvents.actorId, id));
			await database.delete(schema.sessions).where(eq(schema.sessions.userId, id));
			await database.delete(schema.users).where(eq(schema.users.id, id));
		}
	}
});
