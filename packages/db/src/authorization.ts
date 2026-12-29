import { and, eq, gt, isNull, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import * as schema from './schema';

/** Matches a stored scope grant for the user in the enclosing SQL query. */
export function hasUserScopeGrant(scopeGrantColumn: AnyPgColumn, targetOrganizationId: string): SQL<boolean> {
	const areaEligibility = scopeGrantColumn === schema.userScopes.areaId
		? sql`AND EXISTS (
			SELECT 1 FROM ${schema.areas}
			WHERE ${schema.areas.id} = ${targetOrganizationId}
				AND ${schema.areas.isScopeGrantable} = TRUE
		)`
		: sql.empty();
	return sql<boolean>`EXISTS (
		SELECT 1 FROM ${schema.userScopes}
		WHERE ${schema.userScopes.userId} = ${schema.users.id}
			AND ${scopeGrantColumn} = ${targetOrganizationId}
			${areaEligibility}
	)`;
}

type AuthorizationReader = Pick<BunSQLDatabase<typeof schema>, 'select'>;

export interface AuthorizationContext {
	readonly userId: string;
	readonly username: string;
	readonly displayName: string;
	readonly globalScope: boolean;
	readonly mustChangePassword: boolean;
	readonly scopeVersion: number;
	readonly permissions: ReadonlySet<string>;
}

export type TicketAuthorizationContext = Pick<AuthorizationContext, 'userId' | 'globalScope' | 'permissions'>;
export interface ActiveUserAuthorizationContext extends TicketAuthorizationContext { readonly scopeVersion: number; }

/**
 * Loads authorization state only from an unrevoked, unexpired session token hash.
 * The raw browser token must never be passed here or stored in the database.
 */
export async function loadAuthorizationContext(
	database: AuthorizationReader,
	tokenHash: Uint8Array,
	now = new Date()
): Promise<(AuthorizationContext & { readonly roleCode: string; readonly pageDenials: ReadonlySet<string> }) | null> {
	const [identity] = await database
		.select({
			userId: schema.users.id,
			username: schema.users.username,
			displayName: schema.users.displayName,
			roleId: schema.users.roleId,
			roleCode: schema.roles.code,
			globalScope: schema.users.globalScope,
			mustChangePassword: schema.users.mustChangePassword,
			scopeVersion: schema.users.scopeVersion
		})
		.from(schema.sessions)
		.innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
		.innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id))
		.where(and(
			eq(schema.sessions.tokenHash, tokenHash),
			isNull(schema.sessions.revokedAt),
			gt(schema.sessions.expiresAt, now),
			eq(schema.users.active, true),
			eq(schema.roles.active, true)
		))
		.limit(1);

	if (!identity) return null;

	const [grants, denials] = await Promise.all([
		database.select({ code: schema.permissions.code }).from(schema.rolePermissions)
			.innerJoin(schema.permissions, eq(schema.rolePermissions.permissionId, schema.permissions.id))
			.where(eq(schema.rolePermissions.roleId, identity.roleId)),
		database.select({ page: schema.rolePageDenials.page }).from(schema.rolePageDenials)
			.where(eq(schema.rolePageDenials.roleId, identity.roleId))
	]);

	return {
		userId: identity.userId,
		username: identity.username,
		displayName: identity.displayName,
		roleCode: identity.roleCode,
		globalScope: identity.globalScope,
		mustChangePassword: identity.mustChangePassword,
		scopeVersion: identity.scopeVersion,
		permissions: new Set(grants.map((grant) => grant.code)),
		pageDenials: new Set(denials.map(({ page }) => page))
	};
}

/** Loads a fresh active user's role/scope snapshot for background work; browser sessions are checked by the API routes. */
export async function loadActiveUserAuthorizationContext(
	database: AuthorizationReader,
	userId: string
): Promise<ActiveUserAuthorizationContext | null> {
	const [identity] = await database
		.select({
			userId: schema.users.id,
			roleId: schema.users.roleId,
			globalScope: schema.users.globalScope,
			scopeVersion: schema.users.scopeVersion
		})
		.from(schema.users)
		.innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id))
		.where(and(eq(schema.users.id, userId), eq(schema.users.active, true), eq(schema.roles.active, true)))
		.limit(1);
	if (!identity) return null;
	const grants = await database.select({ code: schema.permissions.code })
		.from(schema.rolePermissions)
		.innerJoin(schema.permissions, eq(schema.rolePermissions.permissionId, schema.permissions.id))
		.where(eq(schema.rolePermissions.roleId, identity.roleId));
	return { userId: identity.userId, globalScope: identity.globalScope,
		scopeVersion: identity.scopeVersion, permissions: new Set(grants.map((grant) => grant.code)) };
}

const ticketHierarchy = sql`
	FROM ${schema.workzones}
	JOIN ${schema.serviceAreas}
		ON ${schema.serviceAreas.id} = ${schema.workzones.serviceAreaId}
	JOIN ${schema.branches}
		ON ${schema.branches.id} = ${schema.serviceAreas.branchId}
	JOIN ${schema.regions}
		ON ${schema.regions.id} = ${schema.branches.regionId}
	JOIN ${schema.areas}
		ON ${schema.areas.id} = ${schema.regions.areaId}
`;

/**
 * Produces a reusable ticket predicate. Callers must compose it with their
 * validated filters using AND; the context must come from loadAuthorizationContext.
 * The EXISTS scope branch avoids grant fan-out, unions mixed-level grants, and
 * denies unmapped tickets or any ticket under an inactive hierarchy node.
 */
export function ticketAccessPredicate(
	context: TicketAuthorizationContext,
	requiredPermission: string,
	workzoneId: AnyPgColumn = schema.tickets.workzoneId,
	hierarchyFilters: readonly SQL[] = []
): SQL<boolean> {
	if (!context.permissions.has(requiredPermission)) return sql<boolean>`FALSE`;

	return sql<boolean>`EXISTS (
		SELECT 1
		${ticketHierarchy}
		WHERE ${schema.workzones.id} = ${workzoneId}
			${sql.join(hierarchyFilters.map((filter) => sql`AND ${filter}`), sql` `)}
			AND ${joinedTicketAccessPredicate(context, requiredPermission)}
	)`;
}

/** Scope condition for a query that already inner joins the complete ticket hierarchy. */
export function joinedTicketAccessPredicate(context: TicketAuthorizationContext, requiredPermission: string): SQL<boolean> {
	if (!context.permissions.has(requiredPermission)) return sql<boolean>`FALSE`;
	return sql<boolean>`${schema.workzones.active} = TRUE
	AND ${schema.serviceAreas.active} = TRUE
	AND ${schema.branches.active} = TRUE
	AND ${schema.regions.active} = TRUE
	AND ${schema.areas.active} = TRUE
	AND (
		${context.globalScope}
		OR EXISTS (
			SELECT 1
			FROM ${schema.userScopes}
			WHERE ${schema.userScopes.userId} = ${context.userId}
				AND (
					(${schema.areas.isScopeGrantable} = TRUE AND ${schema.userScopes.areaId} = ${schema.areas.id})
					OR ${schema.userScopes.regionId} = ${schema.regions.id}
					OR ${schema.userScopes.branchId} = ${schema.branches.id}
					OR ${schema.userScopes.serviceAreaId} = ${schema.serviceAreas.id}
					OR ${schema.userScopes.workzoneId} = ${schema.workzones.id}
				)
		)
	)`;
}

export function selectAuthorizedWorkzoneIds(
	context: TicketAuthorizationContext,
	requiredPermission: string,
	hierarchyFilters: readonly SQL[] = []
): SQL {
	return sql`SELECT ${schema.workzones.id} AS id
		${ticketHierarchy}
		WHERE ${joinedTicketAccessPredicate(context, requiredPermission)}
			${sql.join(hierarchyFilters.map((filter) => sql`AND ${filter}`), sql` `)}`;
}

/** Materialize scope once per statement for reads that scan many tickets. */
export function preselectedTicketAccessPredicate(
	context: TicketAuthorizationContext,
	requiredPermission: string,
	hierarchyFilters: readonly SQL[] = []
): SQL<boolean> {
	if (!context.permissions.has(requiredPermission)) return sql<boolean>`FALSE`;
	return sql<boolean>`${schema.tickets.workzoneId} IN (
		WITH authorized_workzones AS MATERIALIZED (
			${selectAuthorizedWorkzoneIds(context, requiredPermission, hierarchyFilters)}
		)
		SELECT id FROM authorized_workzones
	)`;
}
