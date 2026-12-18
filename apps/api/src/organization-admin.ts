import { and, asc, eq, gt, ilike, inArray, or, sql } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { appendAuditEvent, database, schema } from '@dompis/db';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';

type OrganizationDatabase = NonNullable<typeof database>;
type OrganizationLevel = 'area' | 'region' | 'branch' | 'service_area' | 'workzone';
const levelSchema = t.Union([t.Literal('area'), t.Literal('region'), t.Literal('branch'), t.Literal('service_area'), t.Literal('workzone')]);
const errorSchema = t.Object({ error: t.String() });

function escapeSearch(value: string): string { return `%${value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`; }

function getDatabaseErrorCode(error: unknown): string | undefined {
	let cause: unknown = error;
	for (let depth = 0; depth < 3; depth += 1) {
		if (typeof cause !== 'object' || cause === null) return undefined;
		if ('code' in cause && typeof cause.code === 'string') return cause.code;
		cause = 'cause' in cause ? cause.cause : undefined;
	}
	return undefined;
}

async function loadRows(db: OrganizationDatabase, level: OrganizationLevel, search: string | undefined, active: boolean | undefined, parentId: string | undefined, after: string | undefined, limit: number) {
	const pattern = search?.trim() ? escapeSearch(search.trim()) : undefined;
	const searchPredicate = (code: AnyPgColumn, name: AnyPgColumn) => pattern ? or(ilike(code, pattern), ilike(name, pattern)) : undefined;
	if (level === 'area') return db.select({ id: schema.areas.id, code: schema.areas.code, name: schema.areas.name, active: schema.areas.active,
		parentId: sql<string | null>`NULL`, parentCode: sql<string | null>`NULL`, parentName: sql<string | null>`NULL`, updatedAt: schema.areas.updatedAt })
		.from(schema.areas).where(and(active === undefined ? undefined : eq(schema.areas.active, active), after ? gt(schema.areas.id, after) : undefined, searchPredicate(schema.areas.code, schema.areas.name)))
		.orderBy(asc(schema.areas.id)).limit(limit + 1);
	if (level === 'region') return db.select({ id: schema.regions.id, code: schema.regions.code, name: schema.regions.name, active: schema.regions.active,
		parentId: schema.areas.id, parentCode: schema.areas.code, parentName: schema.areas.name, updatedAt: schema.regions.updatedAt }).from(schema.regions)
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id)).where(and(parentId ? eq(schema.regions.areaId, parentId) : undefined,
		active === undefined ? undefined : eq(schema.regions.active, active), after ? gt(schema.regions.id, after) : undefined, searchPredicate(schema.regions.code, schema.regions.name)))
		.orderBy(asc(schema.regions.id)).limit(limit + 1);
	if (level === 'branch') return db.select({ id: schema.branches.id, code: schema.branches.code, name: schema.branches.name, active: schema.branches.active,
		parentId: schema.regions.id, parentCode: schema.regions.code, parentName: schema.regions.name, updatedAt: schema.branches.updatedAt }).from(schema.branches)
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id)).where(and(parentId ? eq(schema.branches.regionId, parentId) : undefined,
		active === undefined ? undefined : eq(schema.branches.active, active), after ? gt(schema.branches.id, after) : undefined, searchPredicate(schema.branches.code, schema.branches.name)))
		.orderBy(asc(schema.branches.id)).limit(limit + 1);
	if (level === 'service_area') return db.select({ id: schema.serviceAreas.id, code: schema.serviceAreas.code, name: schema.serviceAreas.name, active: schema.serviceAreas.active,
		parentId: schema.branches.id, parentCode: schema.branches.code, parentName: schema.branches.name, updatedAt: schema.serviceAreas.updatedAt }).from(schema.serviceAreas)
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id)).where(and(parentId ? eq(schema.serviceAreas.branchId, parentId) : undefined,
		active === undefined ? undefined : eq(schema.serviceAreas.active, active), after ? gt(schema.serviceAreas.id, after) : undefined, searchPredicate(schema.serviceAreas.code, schema.serviceAreas.name)))
		.orderBy(asc(schema.serviceAreas.id)).limit(limit + 1);
	return db.select({ id: schema.workzones.id, code: schema.workzones.code, name: schema.workzones.name, active: schema.workzones.active,
		parentId: schema.serviceAreas.id, parentCode: schema.serviceAreas.code, parentName: schema.serviceAreas.name, updatedAt: schema.workzones.updatedAt }).from(schema.workzones)
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id)).where(and(parentId ? eq(schema.workzones.serviceAreaId, parentId) : undefined,
		active === undefined ? undefined : eq(schema.workzones.active, active), after ? gt(schema.workzones.id, after) : undefined, searchPredicate(schema.workzones.code, schema.workzones.name)))
		.orderBy(asc(schema.workzones.id)).limit(limit + 1);
}

async function loadNode(db: OrganizationDatabase, level: OrganizationLevel, id: string) {
	if (level === 'area') return db.select({ id: schema.areas.id, code: schema.areas.code, name: schema.areas.name, active: schema.areas.active }).from(schema.areas).where(eq(schema.areas.id, id)).limit(1);
	if (level === 'region') return db.select({ id: schema.regions.id, code: schema.regions.code, name: schema.regions.name, active: schema.regions.active }).from(schema.regions).where(eq(schema.regions.id, id)).limit(1);
	if (level === 'branch') return db.select({ id: schema.branches.id, code: schema.branches.code, name: schema.branches.name, active: schema.branches.active }).from(schema.branches).where(eq(schema.branches.id, id)).limit(1);
	if (level === 'service_area') return db.select({ id: schema.serviceAreas.id, code: schema.serviceAreas.code, name: schema.serviceAreas.name, active: schema.serviceAreas.active }).from(schema.serviceAreas).where(eq(schema.serviceAreas.id, id)).limit(1);
	return db.select({ id: schema.workzones.id, code: schema.workzones.code, name: schema.workzones.name, active: schema.workzones.active }).from(schema.workzones).where(eq(schema.workzones.id, id)).limit(1);
}

export function createOrganizationAdminRoutes(db: OrganizationDatabase | undefined, appOrigin?: string) {
	return new Elysia({ name: 'dompis-organization-admin' }).use(createPermissionGuard(db))
		.get('/api/admin/organization/manage-nodes', async ({ authorization, query, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!db) { set.status = 503; return { error: 'organization_unavailable' as const }; }
			if (!authorization.globalScope) { set.status = 403; return { error: 'global_scope_required' as const }; }
			const limit = query.limit ?? 50;
			const rows = await loadRows(db, query.level, query.search, query.active === 'active' ? true : query.active === 'inactive' ? false : undefined, query.parentId, query.after, limit);
			const hasMore = rows.length > limit;
			const nodes = rows.slice(0, limit);
			return { nodes, nextCursor: hasMore ? nodes.at(-1)?.id ?? null : null };
		}, { query: t.Object({ level: levelSchema, search: t.Optional(t.String({ minLength: 1, maxLength: 80 })), active: t.Optional(t.Union([t.Literal('active'), t.Literal('inactive'), t.Literal('all')])), parentId: t.Optional(t.String({ format: 'uuid' })), after: t.Optional(t.String({ format: 'uuid' })), limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })) }),
			requirePermission: 'organization.read', response: { 200: t.Object({ nodes: t.Array(t.Object({ id: t.String(), code: t.String(), name: t.String(), active: t.Boolean(), parentId: t.Nullable(t.String()), parentCode: t.Nullable(t.String()), parentName: t.Nullable(t.String()), updatedAt: t.Date() })), nextCursor: t.Nullable(t.String()) }), 401: errorSchema, 403: errorSchema, 422: t.Object({ error: t.Literal('invalid_request'), requestId: t.String() }), 500: errorSchema, 503: errorSchema } })
		.patch('/api/admin/organization/node', async ({ authorization, body, request, cookie, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			const csrfCookieName = '__Host-dompis_csrf';
			const security = validateMutationSecurity(request, cookie[csrfCookieName]?.value, appOrigin);
			if (security !== 'allowed') { set.status = 403; return { error: 'csrf_rejected' as const }; }
			if (!db) { set.status = 503; return { error: 'organization_unavailable' as const }; }
			if (!authorization.globalScope) { set.status = 403; return { error: 'global_scope_required' as const }; }
			const [actor] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users).where(and(eq(schema.users.id, authorization.userId), eq(schema.users.active, true))).limit(1);
			if (!actor || !(await Bun.password.verify(body.currentPassword, actor.passwordHash))) { set.status = 403; return { error: 'reauthentication_required' as const }; }
			const name = body.name.trim();
			if (!name || name.length > 120) { set.status = 400; return { error: 'invalid_organization_input' as const }; }
			try {
				const updated = await db.transaction(async (tx) => {
					await tx.execute(sql`LOCK TABLE ${schema.users} IN SHARE ROW EXCLUSIVE MODE`);
					const [currentActor] = await tx.select({ active: schema.users.active, globalScope: schema.users.globalScope, roleCode: schema.roles.code, roleActive: schema.roles.active })
						.from(schema.users).innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id)).where(eq(schema.users.id, authorization.userId)).limit(1);
					const grant = await tx.select({ id: schema.rolePermissions.id }).from(schema.rolePermissions).innerJoin(schema.permissions, eq(schema.rolePermissions.permissionId, schema.permissions.id))
						.innerJoin(schema.roles, eq(schema.rolePermissions.roleId, schema.roles.id)).where(and(eq(schema.roles.code, 'superadmin'), eq(schema.roles.active, true), eq(schema.permissions.code, 'organization.manage'))).limit(1);
					if (currentActor?.active !== true || currentActor.globalScope !== true || currentActor.roleActive !== true || currentActor.roleCode !== 'superadmin' || !grant.length) throw new Error('actor_authorization_changed');
					const current = await loadNode(tx, body.level, body.id);
					const before = current[0];
					if (!before) throw new Error('organization_node_not_found');
					const now = new Date();
					let rows: Array<{ id: string }>;
					if (body.level === 'area') rows = await tx.update(schema.areas).set({ name, updatedAt: now }).where(eq(schema.areas.id, body.id)).returning({ id: schema.areas.id });
					else if (body.level === 'region') rows = await tx.update(schema.regions).set({ name, updatedAt: now }).where(eq(schema.regions.id, body.id)).returning({ id: schema.regions.id });
					else if (body.level === 'branch') rows = await tx.update(schema.branches).set({ name, updatedAt: now }).where(eq(schema.branches.id, body.id)).returning({ id: schema.branches.id });
					else if (body.level === 'service_area') rows = await tx.update(schema.serviceAreas).set({ name, updatedAt: now }).where(eq(schema.serviceAreas.id, body.id)).returning({ id: schema.serviceAreas.id });
					else rows = await tx.update(schema.workzones).set({ name, updatedAt: now }).where(eq(schema.workzones.id, body.id)).returning({ id: schema.workzones.id });
					if (!rows.length) throw new Error('organization_node_not_found');
					await appendAuditEvent(tx, { actorId: authorization.userId, action: 'organization.node_renamed', targetId: body.id,
						requestId: request.headers.get('x-request-id') ?? 'unknown', metadata: { level: body.level, code: before.code, previousName: before.name, name } });
					return { id: body.id, name };
				});
				return updated;
			} catch (cause) {
				if (cause instanceof Error && cause.message === 'organization_node_not_found') { set.status = 404; return { error: 'organization_node_not_found' as const }; }
				if (cause instanceof Error && cause.message === 'actor_authorization_changed') { set.status = 403; return { error: 'forbidden' as const }; }
				throw cause;
			}
		}, { body: t.Object({ level: levelSchema, id: t.String({ format: 'uuid' }), name: t.String({ minLength: 1, maxLength: 120 }), currentPassword: t.String({ minLength: 1, maxLength: 1024 }) }), cookie: t.Cookie({ '__Host-dompis_csrf': t.Optional(t.String()) }), requirePermission: 'organization.manage',
			response: { 200: t.Object({ id: t.String(), name: t.String() }), 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 422: t.Object({ error: t.Literal('invalid_request'), requestId: t.String() }), 500: errorSchema, 503: errorSchema } })
			.patch('/api/admin/organization/node/active', async ({ authorization, body, request, cookie, set }) => {
				set.headers['cache-control'] = 'private, no-store';
				const security = validateMutationSecurity(request, cookie['__Host-dompis_csrf']?.value, appOrigin);
				if (security !== 'allowed') { set.status = 403; return { error: 'csrf_rejected' as const }; }
				if (!db) { set.status = 503; return { error: 'organization_unavailable' as const }; }
				if (!authorization.globalScope) { set.status = 403; return { error: 'global_scope_required' as const }; }
				const [actor] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users).where(and(eq(schema.users.id, authorization.userId), eq(schema.users.active, true))).limit(1);
				if (!actor || !(await Bun.password.verify(body.currentPassword, actor.passwordHash))) { set.status = 403; return { error: 'reauthentication_required' as const }; }
				try {
					return await db.transaction(async (tx) => {
						await tx.execute(sql`LOCK TABLE ${schema.users} IN SHARE ROW EXCLUSIVE MODE`);
						const [currentActor] = await tx.select({ active: schema.users.active, globalScope: schema.users.globalScope, roleCode: schema.roles.code, roleActive: schema.roles.active })
							.from(schema.users).innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id)).where(eq(schema.users.id, authorization.userId)).limit(1);
						const grant = await tx.select({ id: schema.rolePermissions.id }).from(schema.rolePermissions).innerJoin(schema.permissions, eq(schema.rolePermissions.permissionId, schema.permissions.id))
							.innerJoin(schema.roles, eq(schema.rolePermissions.roleId, schema.roles.id)).where(and(eq(schema.roles.code, 'superadmin'), eq(schema.roles.active, true), eq(schema.permissions.code, 'organization.manage'))).limit(1);
						if (currentActor?.active !== true || currentActor.globalScope !== true || currentActor.roleActive !== true || currentActor.roleCode !== 'superadmin' || !grant.length) throw new Error('actor_authorization_changed');
						const current = await loadNode(tx, body.level, body.id); const node = current[0];
						if (!node) throw new Error('organization_node_not_found');
						if (node.active === body.active) return { id: body.id, active: body.active, affectedUsers: 0, affectedNodes: 1 };
						if (body.active && body.level !== 'area') {
							const parentIsActive = body.level === 'region' ? (await tx.select({ active: schema.areas.active }).from(schema.areas).innerJoin(schema.regions, eq(schema.regions.areaId, schema.areas.id)).where(and(eq(schema.regions.id, body.id), eq(schema.areas.active, true))).limit(1)).length > 0
								: body.level === 'branch' ? (await tx.select({ id: schema.regions.id }).from(schema.branches).innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id)).innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id)).where(and(eq(schema.branches.id, body.id), eq(schema.regions.active, true), eq(schema.areas.active, true))).limit(1)).length > 0
								: body.level === 'service_area' ? (await tx.select({ id: schema.branches.id }).from(schema.serviceAreas).innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id)).innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id)).innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id)).where(and(eq(schema.serviceAreas.id, body.id), eq(schema.branches.active, true), eq(schema.regions.active, true), eq(schema.areas.active, true))).limit(1)).length > 0
								: (await tx.select({ id: schema.serviceAreas.id }).from(schema.workzones).innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id)).innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id)).innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id)).innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id)).where(and(eq(schema.workzones.id, body.id), eq(schema.serviceAreas.active, true), eq(schema.branches.active, true), eq(schema.regions.active, true), eq(schema.areas.active, true))).limit(1)).length > 0;
							if (!parentIsActive) throw new Error('active_parent_required');
						}
						let changed: Array<{ id: string }>;
					const now = new Date();
					if (body.level === 'area') changed = await tx.update(schema.areas).set({ active: body.active, updatedAt: now }).where(eq(schema.areas.id, body.id)).returning({ id: schema.areas.id });
					else if (body.level === 'region') changed = await tx.update(schema.regions).set({ active: body.active, updatedAt: now }).where(eq(schema.regions.id, body.id)).returning({ id: schema.regions.id });
					else if (body.level === 'branch') changed = await tx.update(schema.branches).set({ active: body.active, updatedAt: now }).where(eq(schema.branches.id, body.id)).returning({ id: schema.branches.id });
					else if (body.level === 'service_area') changed = await tx.update(schema.serviceAreas).set({ active: body.active, updatedAt: now }).where(eq(schema.serviceAreas.id, body.id)).returning({ id: schema.serviceAreas.id });
					else changed = await tx.update(schema.workzones).set({ active: body.active, updatedAt: now }).where(eq(schema.workzones.id, body.id)).returning({ id: schema.workzones.id });
					if (!changed.length) throw new Error('organization_node_not_found');
					const scopeIds: Record<OrganizationLevel, string[]> = { area: [], region: [], branch: [], service_area: [], workzone: [] };
					if (body.level === 'area') scopeIds.area.push(body.id);
					else if (body.level === 'region') {
						const [row] = await tx.select({ id: schema.regions.id, areaId: schema.regions.areaId }).from(schema.regions).where(eq(schema.regions.id, body.id)).limit(1);
						if (row) { scopeIds.region.push(row.id); scopeIds.area.push(row.areaId); }
					} else if (body.level === 'branch') {
						const [row] = await tx.select({ id: schema.branches.id, regionId: schema.branches.regionId, areaId: schema.regions.areaId }).from(schema.branches).innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id)).where(eq(schema.branches.id, body.id)).limit(1);
						if (row) { scopeIds.branch.push(row.id); scopeIds.region.push(row.regionId); scopeIds.area.push(row.areaId); }
					} else if (body.level === 'service_area') {
						const [row] = await tx.select({ id: schema.serviceAreas.id, branchId: schema.serviceAreas.branchId, regionId: schema.branches.regionId, areaId: schema.regions.areaId }).from(schema.serviceAreas).innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id)).innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id)).where(eq(schema.serviceAreas.id, body.id)).limit(1);
						if (row) { scopeIds.service_area.push(row.id); scopeIds.branch.push(row.branchId); scopeIds.region.push(row.regionId); scopeIds.area.push(row.areaId); }
					} else {
						const [row] = await tx.select({ id: schema.workzones.id, serviceAreaId: schema.workzones.serviceAreaId, branchId: schema.serviceAreas.branchId, regionId: schema.branches.regionId, areaId: schema.regions.areaId }).from(schema.workzones).innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id)).innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id)).innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id)).where(eq(schema.workzones.id, body.id)).limit(1);
						if (row) { scopeIds.workzone.push(row.id); scopeIds.service_area.push(row.serviceAreaId); scopeIds.branch.push(row.branchId); scopeIds.region.push(row.regionId); scopeIds.area.push(row.areaId); }
					}
					if (body.level === 'area') scopeIds.region = (await tx.select({ id: schema.regions.id }).from(schema.regions).where(inArray(schema.regions.areaId, scopeIds.area))).map((row) => row.id);
					if (body.level === 'area' || body.level === 'region') scopeIds.branch = scopeIds.region.length ? (await tx.select({ id: schema.branches.id }).from(schema.branches).where(inArray(schema.branches.regionId, scopeIds.region))).map((row) => row.id) : [];
					if (body.level === 'area' || body.level === 'region' || body.level === 'branch') scopeIds.service_area = scopeIds.branch.length ? (await tx.select({ id: schema.serviceAreas.id }).from(schema.serviceAreas).where(inArray(schema.serviceAreas.branchId, scopeIds.branch))).map((row) => row.id) : [];
					if (body.level !== 'workzone') scopeIds.workzone = scopeIds.service_area.length ? (await tx.select({ id: schema.workzones.id }).from(schema.workzones).where(inArray(schema.workzones.serviceAreaId, scopeIds.service_area))).map((row) => row.id) : [];
					if (!body.active) {
						if (scopeIds.region.length) await tx.update(schema.regions).set({ active: false, updatedAt: now }).where(inArray(schema.regions.id, scopeIds.region));
						if (scopeIds.branch.length) await tx.update(schema.branches).set({ active: false, updatedAt: now }).where(inArray(schema.branches.id, scopeIds.branch));
						if (scopeIds.service_area.length) await tx.update(schema.serviceAreas).set({ active: false, updatedAt: now }).where(inArray(schema.serviceAreas.id, scopeIds.service_area));
						if (scopeIds.workzone.length) await tx.update(schema.workzones).set({ active: false, updatedAt: now }).where(inArray(schema.workzones.id, scopeIds.workzone));
					}
					if (scopeIds.area.length) scopeIds.area = (await tx.select({ id: schema.areas.id }).from(schema.areas)
						.where(and(inArray(schema.areas.id, scopeIds.area), eq(schema.areas.isScopeGrantable, true)))).map((area) => area.id);
					const grantPredicates = [scopeIds.area.length ? inArray(schema.userScopes.areaId, scopeIds.area) : undefined,
						scopeIds.region.length ? inArray(schema.userScopes.regionId, scopeIds.region) : undefined,
						scopeIds.branch.length ? inArray(schema.userScopes.branchId, scopeIds.branch) : undefined,
						scopeIds.service_area.length ? inArray(schema.userScopes.serviceAreaId, scopeIds.service_area) : undefined,
						scopeIds.workzone.length ? inArray(schema.userScopes.workzoneId, scopeIds.workzone) : undefined].filter((predicate): predicate is NonNullable<typeof predicate> => predicate !== undefined);
					const impacted = or(eq(schema.users.globalScope, true), ...grantPredicates);
					const scopeUsers = await tx.selectDistinct({ id: schema.users.id }).from(schema.users).leftJoin(schema.userScopes, eq(schema.userScopes.userId, schema.users.id))
						.where(and(eq(schema.users.active, true), impacted));
					const affectedUserIds = scopeUsers.map((user) => user.id);
					if (affectedUserIds.length) {
						await tx.update(schema.users).set({ scopeVersion: sql`${schema.users.scopeVersion} + 1`, updatedAt: now }).where(inArray(schema.users.id, affectedUserIds));
						await tx.update(schema.sessions).set({ revokedAt: now }).where(and(inArray(schema.sessions.userId, affectedUserIds),
							sql`${schema.sessions.userId} <> ${authorization.userId}`, sql`${schema.sessions.revokedAt} IS NULL`, gt(schema.sessions.expiresAt, now)));
					}
					await appendAuditEvent(tx, { actorId: authorization.userId, action: body.active ? 'organization.node_activated' : 'organization.node_deactivated', targetId: body.id,
						requestId: request.headers.get('x-request-id') ?? 'unknown', metadata: { level: body.level, code: node.code, active: body.active, invalidatedUsers: affectedUserIds.length } });
					const affectedNodeIds = new Set([...scopeIds.region, ...scopeIds.branch, ...scopeIds.service_area, ...scopeIds.workzone]);
					const affectedNodes = body.active ? 1 : affectedNodeIds.size + (body.level === 'area' ? 1 : 0);
					return { id: body.id, active: body.active, affectedUsers: affectedUserIds.length, affectedNodes };
					});
				} catch (cause) {
					if (cause instanceof Error && cause.message === 'organization_node_not_found') { set.status = 404; return { error: 'organization_node_not_found' as const }; }
					if (cause instanceof Error && cause.message === 'actor_authorization_changed') { set.status = 403; return { error: 'forbidden' as const }; }
					if (cause instanceof Error && cause.message === 'active_parent_required') { set.status = 409; return { error: 'active_parent_required' as const }; }
					throw cause;
				}
			}, { body: t.Object({ level: levelSchema, id: t.String({ format: 'uuid' }), active: t.Boolean(), currentPassword: t.String({ minLength: 1, maxLength: 1024 }) }), cookie: t.Cookie({ '__Host-dompis_csrf': t.Optional(t.String()) }), requirePermission: 'organization.manage',
				response: { 200: t.Object({ id: t.String(), active: t.Boolean(), affectedUsers: t.Number(), affectedNodes: t.Number() }), 403: errorSchema, 404: errorSchema, 409: errorSchema, 422: t.Object({ error: t.Literal('invalid_request'), requestId: t.String() }), 500: errorSchema, 503: errorSchema } })
		.delete('/api/admin/organization/node', async ({ authorization, body, request, cookie, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			const security = validateMutationSecurity(request, cookie['__Host-dompis_csrf']?.value, appOrigin);
			if (security !== 'allowed') { set.status = 403; return { error: 'csrf_rejected' as const }; }
			if (!db) { set.status = 503; return { error: 'organization_unavailable' as const }; }
			if (!authorization.globalScope) { set.status = 403; return { error: 'global_scope_required' as const }; }
			const [actor] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users)
				.where(and(eq(schema.users.id, authorization.userId), eq(schema.users.active, true))).limit(1);
			if (!actor || !(await Bun.password.verify(body.currentPassword, actor.passwordHash))) { set.status = 403; return { error: 'reauthentication_required' as const }; }
			try {
				return await db.transaction(async (tx) => {
					await tx.execute(sql`LOCK TABLE ${schema.users} IN SHARE ROW EXCLUSIVE MODE`);
					const [currentActor] = await tx.select({ active: schema.users.active, globalScope: schema.users.globalScope, roleCode: schema.roles.code, roleActive: schema.roles.active })
						.from(schema.users).innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id)).where(eq(schema.users.id, authorization.userId)).limit(1);
					const grant = await tx.select({ id: schema.rolePermissions.id }).from(schema.rolePermissions)
						.innerJoin(schema.permissions, eq(schema.rolePermissions.permissionId, schema.permissions.id)).innerJoin(schema.roles, eq(schema.rolePermissions.roleId, schema.roles.id))
						.where(and(eq(schema.roles.code, 'superadmin'), eq(schema.roles.active, true), eq(schema.permissions.code, 'organization.manage'))).limit(1);
					if (currentActor?.active !== true || currentActor.globalScope !== true || currentActor.roleActive !== true || currentActor.roleCode !== 'superadmin' || !grant.length) throw new Error('actor_authorization_changed');
					const rows = await loadNode(tx, body.level, body.id);
					const node = rows[0];
					if (!node) throw new Error('organization_node_not_found');
					if (node.active) throw new Error('organization_node_must_be_inactive');
					const areaNodes = body.level === 'area' ? [{ ...node, active: node.active }] : [];
					const regionNodes = body.level === 'region' ? [{ ...node, active: node.active }]
						: body.level === 'area' ? await tx.select({ id: schema.regions.id, code: schema.regions.code, name: schema.regions.name, active: schema.regions.active }).from(schema.regions).where(eq(schema.regions.areaId, body.id)) : [];
					const regionIdsForChildren = body.level === 'region' ? [body.id] : regionNodes.map((row) => row.id);
					const branchNodes = body.level === 'branch' ? [{ ...node, active: node.active }]
						: regionIdsForChildren.length ? await tx.select({ id: schema.branches.id, code: schema.branches.code, name: schema.branches.name, active: schema.branches.active }).from(schema.branches).where(inArray(schema.branches.regionId, regionIdsForChildren)) : [];
					const branchIdsForChildren = body.level === 'branch' ? [body.id] : branchNodes.map((row) => row.id);
					const serviceAreaNodes = body.level === 'service_area' ? [{ ...node, active: node.active }]
						: branchIdsForChildren.length ? await tx.select({ id: schema.serviceAreas.id, code: schema.serviceAreas.code, name: schema.serviceAreas.name, active: schema.serviceAreas.active }).from(schema.serviceAreas).where(inArray(schema.serviceAreas.branchId, branchIdsForChildren)) : [];
					const serviceAreaIdsForChildren = body.level === 'service_area' ? [body.id] : serviceAreaNodes.map((row) => row.id);
					const workzoneNodes = body.level === 'workzone' ? [{ ...node, active: node.active }]
						: serviceAreaIdsForChildren.length ? await tx.select({ id: schema.workzones.id, code: schema.workzones.code, name: schema.workzones.name, active: schema.workzones.active }).from(schema.workzones).where(inArray(schema.workzones.serviceAreaId, serviceAreaIdsForChildren)) : [];
					const allNodes = [...areaNodes.map((row) => ({ ...row, level: 'area' as const })), ...regionNodes.map((row) => ({ ...row, level: 'region' as const })),
						...branchNodes.map((row) => ({ ...row, level: 'branch' as const })), ...serviceAreaNodes.map((row) => ({ ...row, level: 'service_area' as const })),
						...workzoneNodes.map((row) => ({ ...row, level: 'workzone' as const }))];
					if (allNodes.some((row) => row.active)) throw new Error('organization_subtree_must_be_inactive');
					const grantPredicates = [areaNodes.length ? inArray(schema.userScopes.areaId, areaNodes.map((row) => row.id)) : undefined,
						regionNodes.length ? inArray(schema.userScopes.regionId, regionNodes.map((row) => row.id)) : undefined,
						branchNodes.length ? inArray(schema.userScopes.branchId, branchNodes.map((row) => row.id)) : undefined,
						serviceAreaNodes.length ? inArray(schema.userScopes.serviceAreaId, serviceAreaNodes.map((row) => row.id)) : undefined,
						workzoneNodes.length ? inArray(schema.userScopes.workzoneId, workzoneNodes.map((row) => row.id)) : undefined]
						.filter((predicate): predicate is NonNullable<typeof predicate> => predicate !== undefined);
					if (grantPredicates.length && (await tx.select({ id: schema.userScopes.id }).from(schema.userScopes).where(or(...grantPredicates)).limit(1)).length) throw new Error('organization_node_has_scope_grants');
					if (workzoneNodes.length && (await tx.select({ id: schema.tickets.id }).from(schema.tickets).where(inArray(schema.tickets.workzoneId, workzoneNodes.map((row) => row.id))).limit(1)).length) {
						throw new Error('organization_node_has_tickets');
					}
					if (workzoneNodes.length) await tx.delete(schema.workzones).where(inArray(schema.workzones.id, workzoneNodes.map((row) => row.id)));
					if (serviceAreaNodes.length) await tx.delete(schema.serviceAreas).where(inArray(schema.serviceAreas.id, serviceAreaNodes.map((row) => row.id)));
					if (branchNodes.length) await tx.delete(schema.branches).where(inArray(schema.branches.id, branchNodes.map((row) => row.id)));
					if (regionNodes.length) await tx.delete(schema.regions).where(inArray(schema.regions.id, regionNodes.map((row) => row.id)));
					if (areaNodes.length) await tx.delete(schema.areas).where(inArray(schema.areas.id, areaNodes.map((row) => row.id)));
					for (const deletedNode of allNodes) {
						await appendAuditEvent(tx, { actorId: authorization.userId, action: 'organization.node_deleted', targetId: deletedNode.id,
							requestId: request.headers.get('x-request-id') ?? 'unknown', metadata: { level: deletedNode.level, code: deletedNode.code, name: deletedNode.name, rootId: body.id, cascade: deletedNode.id !== body.id } });
					}
					return { id: body.id, deleted: true as const, deletedCount: allNodes.length };
				});
			} catch (cause) {
				if (cause instanceof Error && cause.message === 'actor_authorization_changed') { set.status = 403; return { error: 'forbidden' as const }; }
				if (cause instanceof Error && cause.message === 'organization_node_not_found') { set.status = 404; return { error: 'organization_node_not_found' as const }; }
				if (cause instanceof Error && cause.message === 'organization_node_must_be_inactive') { set.status = 409; return { error: 'organization_node_must_be_inactive' as const }; }
				if (cause instanceof Error && cause.message === 'organization_subtree_must_be_inactive') { set.status = 409; return { error: 'organization_subtree_must_be_inactive' as const }; }
				if (cause instanceof Error && cause.message === 'organization_node_has_scope_grants') { set.status = 409; return { error: 'organization_node_has_scope_grants' as const }; }
				if (cause instanceof Error && cause.message === 'organization_node_has_tickets') { set.status = 409; return { error: 'organization_node_has_tickets' as const }; }
				if (getDatabaseErrorCode(cause) === '23503') { set.status = 409; return { error: 'organization_node_has_dependencies' as const }; }
				throw cause;
			}
		}, { body: t.Object({ level: levelSchema, id: t.String({ format: 'uuid' }), currentPassword: t.String({ minLength: 1, maxLength: 1024 }) }),
			cookie: t.Cookie({ '__Host-dompis_csrf': t.Optional(t.String()) }), requirePermission: 'organization.manage',
			response: { 200: t.Object({ id: t.String(), deleted: t.Literal(true), deletedCount: t.Number() }), 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema,
				422: t.Object({ error: t.Literal('invalid_request'), requestId: t.String() }), 500: errorSchema, 503: errorSchema } });
}
