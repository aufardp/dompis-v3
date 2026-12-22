import { expect, test } from 'bun:test';
import { and, asc, eq } from 'drizzle-orm';
import { database, schema } from './index';
import { joinedTicketAccessPredicate, loadAuthorizationContext, preselectedTicketAccessPredicate, ticketAccessPredicate } from './authorization';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';

getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);

if (!database) throw new Error('authorization_test_database_not_configured');
const db = database;

class RollbackFixture extends Error {}

function firstInserted<T>(rows: readonly T[], label: string): T {
	const row = rows[0];
	if (!row) throw new Error(`synthetic_${label}_insert_missing`);
	return row;
}

test('senior leader has ticket and report read permission without admin permissions', async () => {
	const [seniorLeader] = await db.select({ id: schema.roles.id }).from(schema.roles)
		.where(eq(schema.roles.code, 'senior_leader')).limit(1);
	expect(seniorLeader).toBeDefined();
	if (!seniorLeader) return;
	const permissionRows = await db.select({ code: schema.permissions.code })
		.from(schema.rolePermissions)
		.innerJoin(schema.permissions, eq(schema.rolePermissions.permissionId, schema.permissions.id))
		.where(eq(schema.rolePermissions.roleId, seniorLeader.id));
	const permissions = new Set(permissionRows.map((permission) => permission.code));
	expect(permissions.has('tickets.read')).toBe(true);
	expect(permissions.has('users.read')).toBe(false);
	expect(permissions.has('users.manage')).toBe(false);
	expect(permissions.has('sync.manage')).toBe(false);
	expect(permissions.has('organization.manage')).toBe(false);
});

test('ticket access requires permission and active hierarchy scope', async () => {
	try {
		await db.transaction(async (tx) => {
			const suffix = crypto.randomUUID().replaceAll('-', '');
			const roleWithRead = firstInserted(await tx.insert(schema.roles).values({
				code: `scope-test-read-${suffix}`,
				name: 'Synthetic scope read role'
			}).returning({ id: schema.roles.id }), 'role');
			const roleWithoutRead = firstInserted(await tx.insert(schema.roles).values({
				code: `scope-test-deny-${suffix}`,
				name: 'Synthetic no-permission role'
			}).returning({ id: schema.roles.id }), 'role');
			const permissionCode = `tickets.read.${suffix}`;
			const permission = firstInserted(await tx.insert(schema.permissions).values({
				code: permissionCode,
				description: 'Synthetic test permission'
			}).returning({ id: schema.permissions.id }), 'permission');
			await tx.insert(schema.rolePermissions).values({
				roleId: roleWithRead.id,
				permissionId: permission.id
			});

			const areaA = firstInserted(await tx.insert(schema.areas).values({
				code: `A-${suffix}`,
				name: 'Synthetic Area A'
			}).returning({ id: schema.areas.id }), 'area');
			const areaB = firstInserted(await tx.insert(schema.areas).values({
				code: `B-${suffix}`,
				name: 'Synthetic Area B',
				isScopeGrantable: false
			}).returning({ id: schema.areas.id }), 'area');
			const regionA = firstInserted(await tx.insert(schema.regions).values({
				areaId: areaA.id,
				code: `R-${suffix}`,
				name: 'Synthetic Region A'
			}).returning({ id: schema.regions.id }), 'region');
			const regionB = firstInserted(await tx.insert(schema.regions).values({
				areaId: areaB.id,
				code: `R-${suffix}`,
				name: 'Synthetic Region B'
			}).returning({ id: schema.regions.id }), 'region');
			const branchA = firstInserted(await tx.insert(schema.branches).values({
				regionId: regionA.id,
				code: `B-${suffix}`,
				name: 'Synthetic Branch A'
			}).returning({ id: schema.branches.id }), 'branch');
			const branchB = firstInserted(await tx.insert(schema.branches).values({
				regionId: regionB.id,
				code: `B-${suffix}`,
				name: 'Synthetic Branch B'
			}).returning({ id: schema.branches.id }), 'branch');
			const siblingBranch = firstInserted(await tx.insert(schema.branches).values({
				regionId: regionA.id,
				code: `B-SIBLING-${suffix}`,
				name: 'Synthetic sibling branch'
			}).returning({ id: schema.branches.id }), 'branch');
			const serviceAreaA = firstInserted(await tx.insert(schema.serviceAreas).values({
				branchId: branchA.id,
				code: `SA-${suffix}`,
				name: 'Synthetic Service Area A'
			}).returning({ id: schema.serviceAreas.id }), 'service_area');
			const serviceAreaB = firstInserted(await tx.insert(schema.serviceAreas).values({
				branchId: branchB.id,
				code: `SA-${suffix}`,
				name: 'Synthetic Service Area B'
			}).returning({ id: schema.serviceAreas.id }), 'service_area');
			const siblingServiceArea = firstInserted(await tx.insert(schema.serviceAreas).values({
				branchId: branchA.id,
				code: `SA-SIBLING-${suffix}`,
				name: 'Synthetic sibling service area'
			}).returning({ id: schema.serviceAreas.id }), 'service_area');
			const siblingBranchServiceArea = firstInserted(await tx.insert(schema.serviceAreas).values({
				branchId: siblingBranch.id,
				code: `SA-${suffix}`,
				name: 'Synthetic service area in sibling branch'
			}).returning({ id: schema.serviceAreas.id }), 'service_area');
			const workzoneA1 = firstInserted(await tx.insert(schema.workzones).values({
				serviceAreaId: serviceAreaA.id,
				code: `W1-${suffix}`,
				name: 'Synthetic Workzone A1'
			}).returning({ id: schema.workzones.id }), 'workzone');
			const workzoneA2 = firstInserted(await tx.insert(schema.workzones).values({
				serviceAreaId: serviceAreaA.id,
				code: `W2-${suffix}`,
				name: 'Synthetic Workzone A2'
			}).returning({ id: schema.workzones.id }), 'workzone');
			const workzoneB = firstInserted(await tx.insert(schema.workzones).values({
				serviceAreaId: serviceAreaB.id,
				code: `W3-${suffix}`,
				name: 'Synthetic Workzone B'
			}).returning({ id: schema.workzones.id }), 'workzone');
			const siblingServiceAreaWorkzone = firstInserted(await tx.insert(schema.workzones).values({
				serviceAreaId: siblingServiceArea.id,
				code: `W4-${suffix}`,
				name: 'Synthetic Workzone in sibling service area'
			}).returning({ id: schema.workzones.id }), 'workzone');
			const siblingBranchWorkzone = firstInserted(await tx.insert(schema.workzones).values({
				serviceAreaId: siblingBranchServiceArea.id,
				code: `W5-${suffix}`,
				name: 'Synthetic Workzone in sibling branch'
			}).returning({ id: schema.workzones.id }), 'workzone');

			const scopedUser = firstInserted(await tx.insert(schema.users).values({
				username: `scoped-${suffix}`,
				displayName: 'Synthetic scoped user',
				passwordHash: 'synthetic-not-a-password-hash',
				roleId: roleWithRead.id
			}).returning({ id: schema.users.id }), 'user');
			const unscopedUser = firstInserted(await tx.insert(schema.users).values({
				username: `unscoped-${suffix}`,
				displayName: 'Synthetic user with no grant',
				passwordHash: 'synthetic-not-a-password-hash',
				roleId: roleWithRead.id
			}).returning({ id: schema.users.id }), 'user');
			const globalUser = firstInserted(await tx.insert(schema.users).values({
				username: `global-${suffix}`,
				displayName: 'Synthetic explicitly global user',
				passwordHash: 'synthetic-not-a-password-hash',
				roleId: roleWithRead.id,
				globalScope: true
			}).returning({ id: schema.users.id }), 'user');
			const pendingPasswordUser = firstInserted(await tx.insert(schema.users).values({
				username: `pending-${suffix}`,
				displayName: 'Synthetic pending-password user',
				passwordHash: 'synthetic-not-a-password-hash',
				roleId: roleWithRead.id,
				mustChangePassword: true
			}).returning({ id: schema.users.id }), 'user');
			const globalWithoutRead = firstInserted(await tx.insert(schema.users).values({
				username: `global-denied-${suffix}`,
				displayName: 'Synthetic global user without permission',
				passwordHash: 'synthetic-not-a-password-hash',
				roleId: roleWithoutRead.id,
				globalScope: true
			}).returning({ id: schema.users.id }), 'user');
			const scopedTokenHash = crypto.getRandomValues(new Uint8Array(32));
			const unscopedTokenHash = crypto.getRandomValues(new Uint8Array(32));
			const globalTokenHash = crypto.getRandomValues(new Uint8Array(32));
			const pendingPasswordTokenHash = crypto.getRandomValues(new Uint8Array(32));
			const deniedGlobalTokenHash = crypto.getRandomValues(new Uint8Array(32));
			const revokedTokenHash = crypto.getRandomValues(new Uint8Array(32));
			const expiredTokenHash = crypto.getRandomValues(new Uint8Array(32));
			const now = new Date();
			const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
			const expiredCreatedAt = new Date(now.getTime() - 2 * 60 * 60 * 1000);
			const expiredAt = new Date(now.getTime() - 60 * 60 * 1000);
			await tx.insert(schema.sessions).values([
				{ userId: scopedUser.id, tokenHash: scopedTokenHash, expiresAt },
				{ userId: unscopedUser.id, tokenHash: unscopedTokenHash, expiresAt },
				{ userId: globalUser.id, tokenHash: globalTokenHash, expiresAt },
				{ userId: pendingPasswordUser.id, tokenHash: pendingPasswordTokenHash, expiresAt },
				{ userId: globalWithoutRead.id, tokenHash: deniedGlobalTokenHash, expiresAt },
				{ userId: scopedUser.id, tokenHash: revokedTokenHash, expiresAt, revokedAt: now },
				{ userId: scopedUser.id, tokenHash: expiredTokenHash, createdAt: expiredCreatedAt, expiresAt: expiredAt }
			]);

			await tx.insert(schema.userScopes).values([
				{ userId: scopedUser.id, areaId: areaA.id },
				{ userId: scopedUser.id, areaId: areaB.id },
				{ userId: scopedUser.id, branchId: branchA.id }
			]);

			await tx.insert(schema.tickets).values([
				{
					incident: `SCOPE-A1-${suffix}`.toUpperCase(), workzoneId: workzoneA1.id,
					status: 'OPEN', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(),
					operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'scope-test'
				},
				{
					incident: `SCOPE-A2-${suffix}`.toUpperCase(), workzoneId: workzoneA2.id,
					status: 'OPEN', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(),
					operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'scope-test'
				},
				{
					incident: `SCOPE-B-${suffix}`.toUpperCase(), workzoneId: workzoneB.id,
					status: 'OPEN', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(),
					operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'scope-test'
				},
				{
					incident: `SCOPE-A3-${suffix}`.toUpperCase(), workzoneId: siblingServiceAreaWorkzone.id,
					status: 'BACKEND', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(),
					operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'scope-test'
				},
				{
					incident: `SCOPE-A4-${suffix}`.toUpperCase(), workzoneId: siblingBranchWorkzone.id,
					status: 'BACKEND', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(),
					operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'scope-test'
				}
			]);

			const scopedContext = await loadAuthorizationContext(tx, scopedTokenHash);
			const unscopedContext = await loadAuthorizationContext(tx, unscopedTokenHash);
			const globalContext = await loadAuthorizationContext(tx, globalTokenHash);
			const pendingPasswordContext = await loadAuthorizationContext(tx, pendingPasswordTokenHash);
			const deniedGlobalContext = await loadAuthorizationContext(tx, deniedGlobalTokenHash);
			expect(await loadAuthorizationContext(tx, revokedTokenHash)).toBeNull();
			expect(await loadAuthorizationContext(tx, expiredTokenHash)).toBeNull();
			expect(await loadAuthorizationContext(tx, crypto.getRandomValues(new Uint8Array(32)))).toBeNull();
			if (!scopedContext || !unscopedContext || !globalContext || !pendingPasswordContext || !deniedGlobalContext) {
				throw new Error('synthetic_authorization_context_missing');
			}
			expect(scopedContext.mustChangePassword).toBe(false);
			expect(pendingPasswordContext.mustChangePassword).toBe(true);

			const scopedTickets = await tx.select({ incident: schema.tickets.incident })
				.from(schema.tickets)
				.where(ticketAccessPredicate(scopedContext, permissionCode))
				.orderBy(asc(schema.tickets.incident));
			for (const context of [scopedContext, unscopedContext, globalContext, deniedGlobalContext]) {
				const expected = await tx.select({ id: schema.tickets.id }).from(schema.tickets)
					.where(ticketAccessPredicate(context, permissionCode)).orderBy(asc(schema.tickets.id));
				const actual = await tx.select({ id: schema.tickets.id }).from(schema.tickets)
					.innerJoin(schema.workzones, eq(schema.workzones.id, schema.tickets.workzoneId))
					.innerJoin(schema.serviceAreas, eq(schema.serviceAreas.id, schema.workzones.serviceAreaId))
					.innerJoin(schema.branches, eq(schema.branches.id, schema.serviceAreas.branchId))
					.innerJoin(schema.regions, eq(schema.regions.id, schema.branches.regionId))
					.innerJoin(schema.areas, eq(schema.areas.id, schema.regions.areaId))
					.where(joinedTicketAccessPredicate(context, permissionCode)).orderBy(asc(schema.tickets.id));
				expect(actual).toEqual(expected);
				const preselected = await tx.select({ id: schema.tickets.id }).from(schema.tickets)
					.where(preselectedTicketAccessPredicate(context, permissionCode)).orderBy(asc(schema.tickets.id));
				expect(preselected).toEqual(expected);
			}
			expect(scopedTickets.map((ticket) => ticket.incident)).toEqual([
				`SCOPE-A1-${suffix}`.toUpperCase(),
				`SCOPE-A2-${suffix}`.toUpperCase(),
				`SCOPE-A3-${suffix}`.toUpperCase(),
				`SCOPE-A4-${suffix}`.toUpperCase()
			]);

			const filteredTickets = await tx.select({ incident: schema.tickets.incident })
				.from(schema.tickets)
				.where(and(
					ticketAccessPredicate(scopedContext, permissionCode),
					eq(schema.tickets.workzoneId, workzoneA1.id)
				));
			expect(filteredTickets).toHaveLength(1);

			const unscopedTickets = await tx.select({ incident: schema.tickets.incident })
				.from(schema.tickets)
				.where(ticketAccessPredicate(unscopedContext, permissionCode));
			expect(unscopedTickets).toHaveLength(0);

			const globalTickets = await tx.select({ incident: schema.tickets.incident })
				.from(schema.tickets)
				.where(ticketAccessPredicate(globalContext, permissionCode))
				.orderBy(asc(schema.tickets.incident));
			expect(globalTickets).toHaveLength(5);

			const deniedGlobalTickets = await tx.select({ incident: schema.tickets.incident })
				.from(schema.tickets)
				.where(ticketAccessPredicate(deniedGlobalContext, permissionCode));
			expect(deniedGlobalTickets).toHaveLength(0);

			const scopeCases: Array<{
				grant: Partial<Pick<typeof schema.userScopes.$inferInsert, 'regionId' | 'branchId' | 'serviceAreaId' | 'workzoneId'>>;
				allowedWorkzones: string[];
			}> = [
				{ grant: { regionId: regionA.id }, allowedWorkzones: [
					workzoneA1.id, workzoneA2.id, siblingServiceAreaWorkzone.id, siblingBranchWorkzone.id
				] },
				{ grant: { branchId: branchA.id }, allowedWorkzones: [
					workzoneA1.id, workzoneA2.id, siblingServiceAreaWorkzone.id
				] },
				{ grant: { serviceAreaId: serviceAreaA.id }, allowedWorkzones: [workzoneA1.id, workzoneA2.id] },
				{ grant: { workzoneId: workzoneA1.id }, allowedWorkzones: [workzoneA1.id] }
			];

			for (const scopeCase of scopeCases) {
				await tx.delete(schema.userScopes).where(eq(schema.userScopes.userId, scopedUser.id));
				await tx.insert(schema.userScopes).values({ userId: scopedUser.id, ...scopeCase.grant });
				const rows = await tx.select({ workzoneId: schema.tickets.workzoneId })
					.from(schema.tickets)
					.where(ticketAccessPredicate(scopedContext, permissionCode));
				expect(rows.map((row) => row.workzoneId).sort()).toEqual(scopeCase.allowedWorkzones.sort());
			}

			const siblingFilterWithLeafGrant = await tx.select({ id: schema.tickets.id })
				.from(schema.tickets)
				.where(and(
					ticketAccessPredicate(scopedContext, permissionCode),
					eq(schema.tickets.workzoneId, workzoneA2.id)
				));
			expect(siblingFilterWithLeafGrant).toHaveLength(0);

			await tx.update(schema.areas).set({ active: false }).where(eq(schema.areas.id, areaA.id));
			const afterDeactivate = await tx.select({ incident: schema.tickets.incident })
				.from(schema.tickets)
				.where(ticketAccessPredicate(scopedContext, permissionCode));
			expect(afterDeactivate).toHaveLength(0);

			throw new RollbackFixture('rollback_synthetic_authorization_fixtures');
		});
	} catch (error: unknown) {
		if (!(error instanceof RollbackFixture)) throw error;
	}
});

