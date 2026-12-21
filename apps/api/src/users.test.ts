import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { createSession, database, schema } from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createUserRoutes } from './users';

getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
if (!database) throw new Error('user_test_database_not_configured');
const db = database;
const appOrigin = 'https://dompis.example.test';
const csrfToken = randomBytes(32).toString('base64url');

class RollbackFixture extends Error {}

function firstInserted<T>(rows: readonly T[], label: string): T {
	const row = rows[0];
	if (!row) throw new Error(`synthetic_${label}_insert_missing`);
	return row;
}

test('superadmin can reset credentials and change user status without weakening scope safeguards', async () => {
	try {
		await db.transaction(async (tx) => {
			const [superadminRole] = await tx.select({ id: schema.roles.id }).from(schema.roles)
				.where(eq(schema.roles.code, 'superadmin')).limit(1);
			const [officerRole] = await tx.select({ id: schema.roles.id }).from(schema.roles)
				.where(eq(schema.roles.code, 'officer')).limit(1);
			if (!superadminRole || !officerRole) throw new Error('user_test_roles_not_seeded');

			const actorPassword = 'synthetic-admin-password-42';
			const actor = firstInserted(await tx.insert(schema.users).values({
				username: `user-admin-${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`,
				displayName: 'Synthetic User Administrator',
				passwordHash: await Bun.password.hash(actorPassword, { algorithm: 'argon2id' }),
				roleId: superadminRole.id,
				globalScope: true
			}).returning({ id: schema.users.id }), 'admin');
			const actorToken = randomBytes(32).toString('base64url');
			await createSession(tx, actor.id, hashSessionToken(actorToken), new Date(Date.now() + 60 * 60 * 1000));

			const area = firstInserted(await tx.insert(schema.areas).values({
				code: `ADMIN-AREA-${crypto.randomUUID().slice(0, 8)}`, name: 'Synthetic admin area'
			}).returning({ id: schema.areas.id }), 'area');
			const region = firstInserted(await tx.insert(schema.regions).values({
				areaId: area.id, code: `REG-${crypto.randomUUID().slice(0, 8)}`, name: 'Synthetic admin region'
			}).returning({ id: schema.regions.id }), 'region');
			const branch = firstInserted(await tx.insert(schema.branches).values({
				regionId: region.id, code: `BR-${crypto.randomUUID().slice(0, 8)}`, name: 'Synthetic admin branch'
			}).returning({ id: schema.branches.id }), 'branch');
			const serviceArea = firstInserted(await tx.insert(schema.serviceAreas).values({
				branchId: branch.id, code: `SA-${crypto.randomUUID().slice(0, 8)}`, name: 'Synthetic admin service area'
			}).returning({ id: schema.serviceAreas.id }), 'service_area');
			const workzone = firstInserted(await tx.insert(schema.workzones).values({
				serviceAreaId: serviceArea.id, code: `WZ-${crypto.randomUUID().slice(0, 8)}`, name: 'Synthetic admin workzone'
			}).returning({ id: schema.workzones.id }), 'workzone');

			const app = createUserRoutes(tx, appOrigin);
			const authHeaders = {
				cookie: `__Host-dompis_session=${actorToken}; __Host-dompis_csrf=${csrfToken}`,
				origin: appOrigin,
				'x-csrf-token': csrfToken
			};
			const sendPasswordReset = (targetId: string, body: Record<string, string>, headers = authHeaders) => app.handle(new Request(
				`http://localhost/api/admin/users/${targetId}/reset-password`, {
					method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body)
				}
			));
			const list = await app.handle(new Request('http://localhost/api/admin/users?limit=1', {
				headers: { cookie: `__Host-dompis_session=${actorToken}` }
			}));
			expect(list.status).toBe(200);
			expect((await list.json() as { users: unknown[] }).users.length).toBe(1);

			const username = `synthetic_user_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
			const secondSearchUser = firstInserted(await tx.insert(schema.users).values({
				username: `${username}_second`, displayName: `Second ${username}`, passwordHash: 'synthetic-not-used-for-login',
				roleId: officerRole.id
			}).returning({ id: schema.users.id }), 'second_search_user');
			await tx.insert(schema.users).values({
				username: `syntheticxuser_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`,
				displayName: 'Wildcard lookalike', passwordHash: 'synthetic-not-used-for-login', roleId: officerRole.id
			});
			const create = await app.handle(new Request('http://localhost/api/admin/users', {
				method: 'POST',
				headers: { ...authHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					username, displayName: 'Synthetic Scoped User', roleCode: 'officer', password: 'abcdefgh',
					passwordConfirm: 'abcdefgh', globalScope: false, scopes: [{ level: 'area', targetId: area.id }]
				})
			}));
			const shortCreate = await app.handle(new Request('http://localhost/api/admin/users', {
				method: 'POST', headers: { ...authHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({ username: `${username}_short`, displayName: 'Too Short User', roleCode: 'officer',
					password: '1234567', passwordConfirm: '1234567', globalScope: false, scopes: [] })
			}));
			expect(shortCreate.status).toBe(422);
			expect(create.status).toBe(201);
			const { id: userId } = await create.json() as { id: string };
			const resetToken = randomBytes(32).toString('base64url');
			const secondResetToken = randomBytes(32).toString('base64url');
			const expiredResetToken = randomBytes(32).toString('base64url');
			await createSession(tx, userId, hashSessionToken(resetToken), new Date(Date.now() + 60 * 60 * 1000));
			await createSession(tx, userId, hashSessionToken(secondResetToken), new Date(Date.now() + 2 * 60 * 60 * 1000));
			const expiredCreatedAt = new Date(Date.now() - 2 * 60 * 1000);
			await tx.insert(schema.sessions).values({ userId, tokenHash: hashSessionToken(expiredResetToken),
				createdAt: expiredCreatedAt, expiresAt: new Date(expiredCreatedAt.getTime() + 60 * 1000) });
			const noManageToken = randomBytes(32).toString('base64url');
			await createSession(tx, secondSearchUser.id, hashSessionToken(noManageToken), new Date(Date.now() + 60 * 60 * 1000));
			expect((await sendPasswordReset(userId, {}, { ...authHeaders, 'x-csrf-token': 'invalid' })).status).toBe(403);
			expect((await sendPasswordReset(userId, {}, { ...authHeaders, origin: 'https://attacker.example' })).status).toBe(403);
			expect((await sendPasswordReset(actor.id, {})).status).toBe(409);
			expect((await sendPasswordReset(crypto.randomUUID(), {})).status).toBe(404);
			const noManageHeaders = {
				cookie: `__Host-dompis_session=${noManageToken}; __Host-dompis_csrf=${csrfToken}`,
				origin: appOrigin, 'x-csrf-token': csrfToken
			};
			expect((await sendPasswordReset(userId, {}, noManageHeaders)).status).toBe(403);
			const [unchangedTarget] = await tx.select({ passwordHash: schema.users.passwordHash }).from(schema.users)
				.where(eq(schema.users.id, userId)).limit(1);
			expect(await Bun.password.verify('abcdefgh', unchangedTarget!.passwordHash)).toBe(true);
			const unchangedSessions = await tx.select({ revokedAt: schema.sessions.revokedAt }).from(schema.sessions)
				.where(and(eq(schema.sessions.userId, userId), inArray(schema.sessions.tokenHash, [
					hashSessionToken(resetToken), hashSessionToken(secondResetToken)
				])));
			expect(unchangedSessions.every((session) => session.revokedAt === null)).toBe(true);
			const rejectedResetAudits = await tx.select({ id: schema.auditEvents.id }).from(schema.auditEvents)
				.where(and(eq(schema.auditEvents.targetId, userId), eq(schema.auditEvents.action, 'user.password_reset')));
			expect(rejectedResetAudits).toHaveLength(0);
			const reset = await sendPasswordReset(userId, {});
			expect(reset.status).toBe(200);
			expect(await reset.json()).toEqual({ status: 'password_reset' });
			const [resetUser] = await tx.select({ passwordHash: schema.users.passwordHash }).from(schema.users)
				.where(eq(schema.users.id, userId)).limit(1);
			expect(await Bun.password.verify(username, resetUser!.passwordHash)).toBe(true);
			const [resetFlag] = await tx.select({ mustChangePassword: schema.users.mustChangePassword }).from(schema.users)
				.where(eq(schema.users.id, userId)).limit(1);
			expect(resetFlag?.mustChangePassword).toBe(true);
			const resetSessions = await tx.select({ tokenHash: schema.sessions.tokenHash, revokedAt: schema.sessions.revokedAt })
				.from(schema.sessions).where(and(eq(schema.sessions.userId, userId), inArray(schema.sessions.tokenHash, [
					hashSessionToken(resetToken), hashSessionToken(secondResetToken), hashSessionToken(expiredResetToken)
				])));
			expect(resetSessions.filter((session) => session.revokedAt instanceof Date)).toHaveLength(2);
			expect(resetSessions.find((session) => Buffer.from(session.tokenHash).equals(hashSessionToken(expiredResetToken)))?.revokedAt).toBeNull();
			const resetAudit = await tx.select({ action: schema.auditEvents.action, metadata: schema.auditEvents.metadata }).from(schema.auditEvents)
				.where(and(eq(schema.auditEvents.targetId, userId), eq(schema.auditEvents.action, 'user.password_reset')));
			expect(resetAudit).toHaveLength(1);
			expect(resetAudit[0]?.metadata).toEqual({ revokedSessionCount: 2 });

			const usernameSearch = await app.handle(new Request(
				`http://localhost/api/admin/users?search=${encodeURIComponent(username.slice(0, 12).toUpperCase())}&limit=1`,
				{ headers: { cookie: `__Host-dompis_session=${actorToken}` } }
			));
			expect(usernameSearch.status).toBe(200);
			const firstSearchPage = await usernameSearch.json() as { users: Array<{ id: string }>; nextCursor: string | null };
			expect(firstSearchPage.users).toHaveLength(1);
			expect(firstSearchPage.nextCursor).toBeTruthy();

			const secondSearchPageResponse = await app.handle(new Request(
				`http://localhost/api/admin/users?search=${encodeURIComponent(username.slice(0, 12).toUpperCase())}&limit=1&after=${firstSearchPage.nextCursor}`,
				{ headers: { cookie: `__Host-dompis_session=${actorToken}` } }
			));
			expect(secondSearchPageResponse.status).toBe(200);
			const secondSearchPage = await secondSearchPageResponse.json() as { users: Array<{ id: string }>; nextCursor: string | null };
			expect(secondSearchPage.users).toHaveLength(1);
			expect(secondSearchPage.users[0]?.id).toBe(secondSearchUser.id);
			expect(secondSearchPage.nextCursor).toBeNull();

			const underscoreSearch = await app.handle(new Request('http://localhost/api/admin/users?search=synthetic_user', {
				headers: { cookie: `__Host-dompis_session=${actorToken}` }
			}));
			expect((await underscoreSearch.json() as { users: unknown[] }).users).toHaveLength(2);

			const displaySearch = await app.handle(new Request('http://localhost/api/admin/users?search=scoped%20user', {
				headers: { cookie: `__Host-dompis_session=${actorToken}` }
			}));
			expect(displaySearch.status).toBe(200);
			expect((await displaySearch.json() as { users: Array<{ id: string }> }).users.map((user) => user.id)).toEqual([userId]);

			const wildcardSearch = await app.handle(new Request('http://localhost/api/admin/users?search=%25', {
				headers: { cookie: `__Host-dompis_session=${actorToken}` }
			}));
			expect(wildcardSearch.status).toBe(200);
			expect((await wildcardSearch.json() as { users: unknown[] }).users).toHaveLength(0);
			const backslashSearch = await app.handle(new Request('http://localhost/api/admin/users?search=%5C', {
				headers: { cookie: `__Host-dompis_session=${actorToken}` }
			}));
			expect((await backslashSearch.json() as { users: unknown[] }).users).toHaveLength(0);

			await tx.update(schema.users).set({ globalScope: false }).where(eq(schema.users.id, actor.id));
			const withoutGlobalScope = await app.handle(new Request('http://localhost/api/admin/users?search=scoped', {
				headers: { cookie: `__Host-dompis_session=${actorToken}` }
			}));
			expect(withoutGlobalScope.status).toBe(403);
			await tx.update(schema.users).set({ globalScope: true }).where(eq(schema.users.id, actor.id));

			const detail = await app.handle(new Request(`http://localhost/api/admin/users/${userId}`, {
				headers: { cookie: `__Host-dompis_session=${actorToken}` }
			}));
			expect(detail.status).toBe(200);
			const detailBody = await detail.json() as { username: string; scopes: Array<{ areaId: string | null }> };
			expect(detailBody.username).toBe(username);
			expect(detailBody.scopes).toHaveLength(1);
			expect(detailBody.scopes[0]?.areaId).toBe(area.id);

			await tx.update(schema.areas).set({ isScopeGrantable: false }).where(eq(schema.areas.id, area.id));
			const areaOptions = await app.handle(new Request('http://localhost/api/admin/scope-options?level=area', {
				headers: authHeaders
			}));
			expect(areaOptions.status).toBe(200);
			expect((await areaOptions.json() as { options: unknown[] }).options).toContainEqual(expect.objectContaining({
				id: area.id, grantable: false
			}));
			const regionOptions = await app.handle(new Request(`http://localhost/api/admin/scope-options?level=region&parentId=${area.id}`, {
				headers: authHeaders
			}));
			expect(regionOptions.status).toBe(200);
			expect((await regionOptions.json() as { options: unknown[] }).options).toContainEqual(expect.objectContaining({ id: region.id }));
			const blockedCreate = await app.handle(new Request('http://localhost/api/admin/users', {
				method: 'POST',
				headers: { ...authHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					username: `${username}_blocked`, displayName: 'Synthetic Rejected User', roleCode: 'officer',
					password: 'synthetic-user-password-42', passwordConfirm: 'synthetic-user-password-42',
					globalScope: false, scopes: [{ level: 'area', targetId: area.id }]
				})
			}));
			expect(blockedCreate.status).toBe(400);
			expect(await blockedCreate.json()).toEqual({ error: 'scope_target_unavailable' });
			const blockedReplacement = await app.handle(new Request(`http://localhost/api/admin/users/${userId}/scopes`, {
				method: 'PUT',
				headers: { ...authHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({ globalScope: false, currentPassword: actorPassword, scopes: [{ level: 'area', targetId: area.id }] })
			}));
			expect(blockedReplacement.status).toBe(400);
			expect(await blockedReplacement.json()).toEqual({ error: 'scope_target_unavailable' });
			const targetToken = randomBytes(32).toString('base64url');
			await createSession(tx, userId, hashSessionToken(targetToken), new Date(Date.now() + 60 * 60 * 1000));
			const replaceScopes = await app.handle(new Request(`http://localhost/api/admin/users/${userId}/scopes`, {
				method: 'PUT',
				headers: { ...authHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({ globalScope: false, currentPassword: actorPassword, scopes: [{ level: 'workzone', targetId: workzone.id }] })
			}));
			expect(replaceScopes.status).toBe(200);
			expect(await replaceScopes.json()).toEqual({ status: 'updated' });
			const [updatedUser] = await tx.select({ scopeVersion: schema.users.scopeVersion }).from(schema.users)
				.where(eq(schema.users.id, userId)).limit(1);
			expect(updatedUser?.scopeVersion).toBe(2);
			const [revokedSession] = await tx.select({ revokedAt: schema.sessions.revokedAt }).from(schema.sessions)
				.where(eq(schema.sessions.tokenHash, hashSessionToken(targetToken))).limit(1);
			expect(revokedSession?.revokedAt).toBeInstanceOf(Date);

			const deactivate = await app.handle(new Request(`http://localhost/api/admin/users/${userId}/status`, {
				method: 'PATCH', headers: { ...authHeaders, 'content-type': 'application/json' }, body: JSON.stringify({ active: false })
			}));
			expect(deactivate.status).toBe(200);
			expect(await deactivate.json()).toEqual({ status: 'deactivated' });
			const [deactivatedUser] = await tx.select({ active: schema.users.active }).from(schema.users)
				.where(eq(schema.users.id, userId)).limit(1);
			expect(deactivatedUser?.active).toBe(false);
			const inactiveReset = await sendPasswordReset(userId, {});
			expect(inactiveReset.status).toBe(200);
			const [inactiveResetUser] = await tx.select({ active: schema.users.active, mustChangePassword: schema.users.mustChangePassword })
				.from(schema.users).where(eq(schema.users.id, userId)).limit(1);
			expect(inactiveResetUser?.active).toBe(false);
			expect(inactiveResetUser?.mustChangePassword).toBe(true);
			const activate = await app.handle(new Request(`http://localhost/api/admin/users/${userId}/status`, {
				method: 'PATCH', headers: { ...authHeaders, 'content-type': 'application/json' }, body: JSON.stringify({ active: true })
			}));
			expect(activate.status).toBe(200);
			expect(await activate.json()).toEqual({ status: 'activated' });
			const [stillRevoked] = await tx.select({ revokedAt: schema.sessions.revokedAt }).from(schema.sessions)
				.where(eq(schema.sessions.tokenHash, hashSessionToken(targetToken))).limit(1);
			expect(stillRevoked?.revokedAt).toBeInstanceOf(Date);
			const idempotentActivate = await app.handle(new Request(`http://localhost/api/admin/users/${userId}/status`, {
				method: 'PATCH', headers: { ...authHeaders, 'content-type': 'application/json' }, body: JSON.stringify({ active: true })
			}));
			expect(await idempotentActivate.json()).toEqual({ status: 'unchanged' });
			const auditActions = await tx.select({ action: schema.auditEvents.action }).from(schema.auditEvents)
				.where(eq(schema.auditEvents.targetId, userId)).orderBy(schema.auditEvents.createdAt);
			expect(auditActions.map((event) => event.action)).toEqual([
				'user.created', 'user.password_reset', 'user.scope_updated', 'user.deactivated', 'user.password_reset', 'user.activated'
			]);

			const updateProfile = await app.handle(new Request(`http://localhost/api/admin/users/${userId}/profile`, {
				method: 'PATCH', headers: { ...authHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({ username: `${username}_edited`, displayName: 'Updated Synthetic User', currentPassword: actorPassword })
			}));
			expect(updateProfile.status).toBe(200);
			expect(await updateProfile.json()).toEqual({ status: 'profile_updated', usernameChanged: true, displayNameChanged: true });
			const [profileUser] = await tx.select({ username: schema.users.username, displayName: schema.users.displayName }).from(schema.users)
				.where(eq(schema.users.id, userId)).limit(1);
			expect(profileUser).toEqual({ username: `${username}_edited`, displayName: 'Updated Synthetic User' });
			const duplicateProfile = await app.handle(new Request(`http://localhost/api/admin/users/${userId}/profile`, {
				method: 'PATCH', headers: { ...authHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({ username: `${username}_second`, displayName: 'Updated Synthetic User', currentPassword: actorPassword })
			}));
			expect(duplicateProfile.status).toBe(409);

			const sendRoleChange = (targetId: string, roleCode: string, password = actorPassword) => app.handle(new Request(
				`http://localhost/api/admin/users/${targetId}/role`, {
					method: 'PATCH', headers: { ...authHeaders, 'content-type': 'application/json' },
					body: JSON.stringify({ roleCode, currentPassword: password })
				}
			));
			const roleSessionToken = randomBytes(32).toString('base64url');
			await createSession(tx, userId, hashSessionToken(roleSessionToken), new Date(Date.now() + 60 * 60 * 1000));
			expect((await sendRoleChange(userId, 'team_leader', 'wrong-password')).status).toBe(403);
			expect((await sendRoleChange(actor.id, 'officer')).status).toBe(409);
			const roleChange = await sendRoleChange(userId, 'team_leader');
			expect(roleChange.status).toBe(200);
			expect(await roleChange.json()).toEqual({ status: 'updated', revokedSessionCount: 1 });
			const [changedRole] = await tx.select({ roleCode: schema.roles.code, globalScope: schema.users.globalScope,
				scopeVersion: schema.users.scopeVersion }).from(schema.users)
				.innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id)).where(eq(schema.users.id, userId)).limit(1);
			expect(changedRole).toEqual({ roleCode: 'team_leader', globalScope: false, scopeVersion: 3 });
			const preservedScope = await tx.select({ id: schema.userScopes.id }).from(schema.userScopes).where(eq(schema.userScopes.userId, userId));
			expect(preservedScope).toHaveLength(1);
			const [revokedRoleSession] = await tx.select({ revokedAt: schema.sessions.revokedAt }).from(schema.sessions)
				.where(eq(schema.sessions.tokenHash, hashSessionToken(roleSessionToken))).limit(1);
			expect(revokedRoleSession?.revokedAt).toBeInstanceOf(Date);

			const promote = await sendRoleChange(userId, 'superadmin');
			expect(promote.status).toBe(200);
			const [promotedRole] = await tx.select({ roleCode: schema.roles.code, globalScope: schema.users.globalScope,
				scopeVersion: schema.users.scopeVersion }).from(schema.users)
				.innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id)).where(eq(schema.users.id, userId)).limit(1);
			expect(promotedRole).toEqual({ roleCode: 'superadmin', globalScope: true, scopeVersion: 4 });
			expect(await tx.select({ id: schema.userScopes.id }).from(schema.userScopes).where(eq(schema.userScopes.userId, userId))).toHaveLength(0);
			const demote = await sendRoleChange(userId, 'officer');
			expect(demote.status).toBe(200);
			const [demotedRole] = await tx.select({ roleCode: schema.roles.code, globalScope: schema.users.globalScope,
				scopeVersion: schema.users.scopeVersion }).from(schema.users)
				.innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id)).where(eq(schema.users.id, userId)).limit(1);
			expect(demotedRole).toEqual({ roleCode: 'officer', globalScope: false, scopeVersion: 5 });
			const roleAudits = await tx.select({ metadata: schema.auditEvents.metadata }).from(schema.auditEvents)
				.where(and(eq(schema.auditEvents.targetId, userId), eq(schema.auditEvents.action, 'user.role_updated')));
			expect(roleAudits).toHaveLength(3);

			const selfDeactivation = await app.handle(new Request(`http://localhost/api/admin/users/${actor.id}/status`, {
				method: 'PATCH', headers: { ...authHeaders, 'content-type': 'application/json' }, body: JSON.stringify({ active: false })
			}));
			expect(selfDeactivation.status).toBe(409);

			throw new RollbackFixture('rollback_synthetic_user_management_fixtures');
		});
	} catch (error: unknown) {
		if (!(error instanceof RollbackFixture)) throw error;
	}
});
