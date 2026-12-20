import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { Elysia } from 'elysia';
import { eq } from 'drizzle-orm';
import { createSession, database, schema } from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createSyncAlertRoutes } from './sync-alerts';

test('reconciliation controls require global permission, CSRF and password', async () => {
	getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	if (!database) throw new Error('test_database_missing');
	const password = 'synthetic-password-for-tests';
	const token = randomBytes(32).toString('base64url');
	const csrf = randomBytes(32).toString('base64url');
	const origin = 'https://localhost';
	const path = '/api/admin/nossa-reconciliation';
	const name = 'test-reconciliation-api';
	const [permission] = await database.select().from(schema.permissions).where(eq(schema.permissions.code, 'sync.manage'));
	if (!permission) throw new Error('sync_manage_missing');
	const [role] = await database.insert(schema.roles).values({ code: name, name }).returning();
	if (!role) throw new Error('role_missing');
	try {
		await database.insert(schema.rolePermissions).values({ roleId: role.id, permissionId: permission.id });
		const [actor] = await database.insert(schema.users).values({ username: name, displayName: name,
			roleId: role.id, globalScope: false, passwordHash: await Bun.password.hash(password) }).returning();
		if (!actor) throw new Error('actor_missing');
		await createSession(database, actor.id, hashSessionToken(token), new Date(Date.now() + 60_000));
		const app = new Elysia().use(createSyncAlertRoutes(database, origin));
		const headers = { cookie: `__Host-dompis_session=${token}; __Host-dompis_csrf=${csrf}`, origin,
			'x-csrf-token': csrf, 'content-type': 'application/json' };
		const get = () => app.handle(new Request(origin + path, { headers }));
		const patch = (currentPassword: string, csrfHeader = csrf, enabled = true) => app.handle(new Request(origin + path, {
			method: 'PATCH', headers: { ...headers, 'x-csrf-token': csrfHeader }, body: JSON.stringify({ enabled, currentPassword })
		}));
		expect((await get()).status).toBe(403);
		await database.update(schema.users).set({ globalScope: true }).where(eq(schema.users.id, actor.id));
		const before = await get();
		expect(before.status).toBe(200);
		expect(await before.json()).toMatchObject({ enabled: false, gaps: [], deferred: [] });
		expect((await patch(password, 'invalid')).status).toBe(403);
		expect((await patch('wrong-password')).status).toBe(403);
		const enable = await patch(password);
		expect(enable.status).toBe(200);
		expect(await enable.json()).toEqual({ enabled: true });
		const [entry] = await database.select().from(schema.auditEvents).where(eq(schema.auditEvents.actorId, actor.id));
		expect(entry).toMatchObject({ action: 'sync.reconciliation_changed', metadata: { enabled: true } });
		expect((await patch(password, csrf, false)).status).toBe(200);
	} finally {
		await database.update(schema.nossaReconciliation).set({ enabled: false });
		const [actor] = await database.select().from(schema.users).where(eq(schema.users.username, name));
		if (actor) {
			await database.delete(schema.auditEvents).where(eq(schema.auditEvents.actorId, actor.id));
			await database.delete(schema.users).where(eq(schema.users.id, actor.id));
		}
		await database.delete(schema.rolePermissions).where(eq(schema.rolePermissions.roleId, role.id));
		await database.delete(schema.roles).where(eq(schema.roles.id, role.id));
	}
});
