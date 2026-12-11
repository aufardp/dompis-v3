import { and, desc, eq, sql } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { appendAuditEvent, database, readSyncControl, readSyncWorkerHeartbeat, schema, updateSyncControlRow } from '@dompis/db';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';

type SyncControlDatabase = NonNullable<typeof database>;
type SyncControlReader = Pick<SyncControlDatabase, 'select'>;
const csrfCookieName = '__Host-dompis_csrf';
const staleHeartbeatMs = 45_000;
const latestRunSchema = t.Nullable(t.Object({
	id: t.String(),
	status: t.String(),
	startedAt: t.Date(),
	finishedAt: t.Nullable(t.Date()),
	pages: t.Number(),
	fetched: t.String(),
	inserted: t.String(),
	updated: t.String(),
	unchanged: t.String(),
	rejected: t.String(),
	errorCode: t.Nullable(t.String()),
	lastSuccessfulAt: t.Nullable(t.Date()),
	freshness: t.Union([t.Literal('fresh'), t.Literal('stale')])
}));
const errorSchema = t.Object({ error: t.String() });

function sanitizeErrorCode(errorCode: string | null): string | null {
	return errorCode && /^[a-z0-9_]{1,80}$/.test(errorCode) ? errorCode : errorCode ? 'sync_run_error' : null;
}

async function loadLatestRun(databaseConnection: SyncControlDatabase, stream: 'open' | 'closed', asOf: Date, intervalMs: number) {
	const [[run], [success]] = await Promise.all([databaseConnection.select({
		id: schema.syncRuns.id,
		status: schema.syncRuns.status,
		startedAt: schema.syncRuns.startedAt,
		finishedAt: schema.syncRuns.finishedAt,
		pages: schema.syncRuns.pages,
		fetched: schema.syncRuns.fetched,
		inserted: schema.syncRuns.inserted,
		updated: schema.syncRuns.updated,
		unchanged: schema.syncRuns.unchanged,
		rejected: schema.syncRuns.rejected,
		errorCode: schema.syncRuns.errorCode
	}).from(schema.syncRuns).where(eq(schema.syncRuns.stream, stream)).orderBy(desc(schema.syncRuns.startedAt)).limit(1), databaseConnection.select({
		lastSuccessfulAt: schema.syncRuns.finishedAt
	}).from(schema.syncRuns).where(and(eq(schema.syncRuns.stream, stream), eq(schema.syncRuns.status, 'succeeded')))
		.orderBy(desc(schema.syncRuns.finishedAt)).limit(1)]);
	const lastSuccessfulAt = success?.lastSuccessfulAt ?? null;
	if (!run) return null;
	return {
		...run,
		fetched: String(run.fetched),
		inserted: String(run.inserted),
		updated: String(run.updated),
		unchanged: String(run.unchanged),
		rejected: String(run.rejected),
		errorCode: sanitizeErrorCode(run.errorCode),
		lastSuccessfulAt,
		freshness: asOf.getTime() - (run.finishedAt?.getTime() ?? run.startedAt.getTime()) > intervalMs * 2 ? 'stale' as const : 'fresh' as const
	};
}

async function isCurrentSyncManager(databaseConnection: SyncControlReader, actorId: string): Promise<boolean> {
	const [actor] = await databaseConnection.select({
		active: schema.users.active,
		globalScope: schema.users.globalScope,
		roleCode: schema.roles.code,
		roleActive: schema.roles.active
	}).from(schema.users).innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id)).where(eq(schema.users.id, actorId)).limit(1);
	if (actor?.active !== true || actor.roleActive !== true || actor.roleCode !== 'superadmin' || actor.globalScope !== true) return false;
	const permission = await databaseConnection.select({ id: schema.permissions.id }).from(schema.rolePermissions)
		.innerJoin(schema.permissions, eq(schema.rolePermissions.permissionId, schema.permissions.id))
		.innerJoin(schema.roles, eq(schema.rolePermissions.roleId, schema.roles.id))
		.where(and(eq(schema.roles.code, 'superadmin'), eq(schema.roles.active, true), eq(schema.permissions.code, 'sync.manage'))).limit(1);
	return permission.length === 1;
}

export function createSyncControlRoutes(databaseConnection: SyncControlDatabase | undefined, appOrigin: string | undefined) {
	return new Elysia({ name: 'dompis-sync-control' }).use(createPermissionGuard(databaseConnection))
		.get('/api/admin/sync-control', async ({ authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!databaseConnection) { set.status = 503; return { error: 'sync_control_unavailable' as const }; }
			if (!authorization.globalScope) { set.status = 403; return { error: 'global_scope_required' as const }; }
			if (!(await isCurrentSyncManager(databaseConnection, authorization.userId))) { set.status = 403; return { error: 'forbidden' as const }; }
			try {
				const asOf = new Date();
				const [control, heartbeat, latestOpenRun, latestClosedRun] = await Promise.all([
					readSyncControl(databaseConnection),
					readSyncWorkerHeartbeat(databaseConnection),
					loadLatestRun(databaseConnection, 'open', asOf, 2 * 60_000),
					loadLatestRun(databaseConnection, 'closed', asOf, 5 * 60_000)
				]);
				const workerConnected = heartbeat !== null && asOf.getTime() - heartbeat.heartbeatAt.getTime() <= staleHeartbeatMs;
				return {
					control,
					worker: {
						connected: workerConnected,
						heartbeatAt: heartbeat?.heartbeatAt ?? null,
						heartbeatAgeSeconds: heartbeat ? Math.max(0, Math.floor((asOf.getTime() - heartbeat.heartbeatAt.getTime()) / 1000)) : null,
						appliedControlRevision: heartbeat?.appliedControlRevision ?? null
					},
					pollingStatus: !workerConnected ? 'disconnected' as const : control.pollingEnabled ? 'running' as const : 'paused' as const,
					cadenceMinutes: { open: 2, closed: 5 },
					asOf,
					latestRuns: { open: latestOpenRun, closed: latestClosedRun }
				};
			} catch {
				console.error({ event: 'sync_control_read_failed' });
				set.status = 503;
				return { error: 'sync_control_unavailable' as const };
			}
		}, {
			requirePermission: 'sync.manage',
			response: {
				200: t.Object({
					control: t.Object({ pollingEnabled: t.Boolean(), requestsPerMinute: t.Number(), updatedAt: t.Date(), revision: t.Number(), updatedBy: t.Nullable(t.String()) }),
					worker: t.Object({ connected: t.Boolean(), heartbeatAt: t.Nullable(t.Date()), heartbeatAgeSeconds: t.Nullable(t.Number()), appliedControlRevision: t.Nullable(t.Number()) }),
					pollingStatus: t.Union([t.Literal('disconnected'), t.Literal('running'), t.Literal('paused')]),
					cadenceMinutes: t.Object({ open: t.Literal(2), closed: t.Literal(5) }),
					asOf: t.Date(),
					latestRuns: t.Object({ open: latestRunSchema, closed: latestRunSchema })
				}),
				401: errorSchema, 403: errorSchema, 422: t.Object({ error: t.Literal('invalid_request'), requestId: t.String() }), 503: errorSchema
			}
		})
		.patch('/api/admin/sync-control', async ({ authorization, body, cookie, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			const security = validateMutationSecurity(request, cookie[csrfCookieName]?.value, appOrigin);
			if (security !== 'allowed') { set.status = 403; return { error: security === 'origin_rejected' ? 'request_origin_rejected' as const : 'csrf_rejected' as const }; }
			if (!databaseConnection) { set.status = 503; return { error: 'sync_control_unavailable' as const }; }
			if (!authorization.globalScope) { set.status = 403; return { error: 'global_scope_required' as const }; }
			if (body.pollingEnabled === undefined && body.requestsPerMinute === undefined) { set.status = 400; return { error: 'sync_control_patch_empty' as const }; }
			if (body.requestsPerMinute !== undefined && (!Number.isSafeInteger(body.requestsPerMinute) || body.requestsPerMinute < 1 || body.requestsPerMinute > 50)) {
				set.status = 400; return { error: 'sync_control_rate_invalid' as const };
			}
			if (body.pollingEnabled === true) {
				const heartbeat = await readSyncWorkerHeartbeat(databaseConnection);
				if (!heartbeat || Date.now() - heartbeat.heartbeatAt.getTime() > staleHeartbeatMs) {
					set.status = 409; return { error: 'worker_not_connected' as const };
				}
				const [actor] = await databaseConnection.select({ passwordHash: schema.users.passwordHash }).from(schema.users)
					.where(and(eq(schema.users.id, authorization.userId), eq(schema.users.active, true))).limit(1);
				if (!actor || !body.currentPassword || !(await Bun.password.verify(body.currentPassword, actor.passwordHash))) {
					set.status = 403; return { error: 'reauthentication_required' as const };
				}
			}
			try {
				const outcome = await databaseConnection.transaction(async (transaction) => {
					await transaction.execute(sql`LOCK TABLE ${schema.users} IN SHARE ROW EXCLUSIVE MODE`);
					if (!(await isCurrentSyncManager(transaction, authorization.userId))) throw new Error('sync_actor_authorization_changed');
					const changed = await updateSyncControlRow(transaction, {
						...(body.pollingEnabled === undefined ? {} : { pollingEnabled: body.pollingEnabled }),
						...(body.requestsPerMinute === undefined ? {} : { requestsPerMinute: body.requestsPerMinute }),
						updatedBy: authorization.userId
					});
					const requestIdHeader = set.headers['x-request-id'];
					const requestId = typeof requestIdHeader === 'string' ? requestIdHeader : 'unknown';
					if (changed.before.pollingEnabled !== changed.after.pollingEnabled) {
						await appendAuditEvent(transaction, { actorId: authorization.userId, action: 'sync.polling_changed', targetId: null, requestId,
							metadata: { before: changed.before.pollingEnabled, after: changed.after.pollingEnabled } });
					}
					if (changed.before.requestsPerMinute !== changed.after.requestsPerMinute) {
						await appendAuditEvent(transaction, { actorId: authorization.userId, action: 'sync.request_rate_changed', targetId: null, requestId,
							metadata: { before: changed.before.requestsPerMinute, after: changed.after.requestsPerMinute } });
					}
					return changed.after;
				});
				return { control: outcome };
			} catch (error: unknown) {
				if (error instanceof Error && error.message === 'sync_actor_authorization_changed') { set.status = 403; return { error: 'forbidden' as const }; }
				if (error instanceof Error && error.message === 'sync_control_unavailable') { set.status = 503; return { error: 'sync_control_unavailable' as const }; }
				throw error;
			}
		}, {
			body: t.Object({ pollingEnabled: t.Optional(t.Boolean()), requestsPerMinute: t.Optional(t.Numeric({ minimum: 1, maximum: 50, multipleOf: 1 })), currentPassword: t.Optional(t.String({ minLength: 1, maxLength: 1024 })) }),
			cookie: t.Cookie({ [csrfCookieName]: t.Optional(t.String()) }),
			requirePermission: 'sync.manage',
			response: {
				200: t.Object({ control: t.Object({ pollingEnabled: t.Boolean(), requestsPerMinute: t.Number(), updatedAt: t.Date(), revision: t.Number(), updatedBy: t.Nullable(t.String()) }) }),
				400: errorSchema, 401: errorSchema, 403: errorSchema, 409: errorSchema, 422: t.Object({ error: t.Literal('invalid_request'), requestId: t.String() }), 503: errorSchema
			}
		});
}
