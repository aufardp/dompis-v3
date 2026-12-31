import { nossaManagedRequestLimit } from '@dompis/contracts';
import { and, desc, eq, gte, gt, isNotNull, isNull, or, sql } from 'drizzle-orm';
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
	origin: t.Nullable(t.String()),
	status: t.String(),
	startedAt: t.Date(),
	finishedAt: t.Nullable(t.Date()),
	windowFrom: t.Nullable(t.Date()),
	windowTo: t.Nullable(t.Date()),
	durationMs: t.Number(),
	pages: t.Number(),
	fetched: t.String(),
	inserted: t.String(),
	updated: t.String(),
	unchanged: t.String(),
	rejected: t.String(),
	upstreamAttempts: t.Number(),
	httpSuccesses: t.Number(),
	httpRedirects: t.Number(),
	httpClientErrors: t.Number(),
	httpServerErrors: t.Number(),
	httpNetworkErrors: t.Number(),
	http429: t.Number(),
	gateWaitMs: t.String(),
	gateWaitMaxMs: t.Number(),
	gateDatabaseMs: t.String(),
	gateDatabaseMaxMs: t.Number(),
	httpResponseMs: t.String(),
	httpResponseMaxMs: t.Number(),
	retryAfterCount: t.Number(),
	circuitOpenCount: t.Number(),
	authPauseCount: t.Number(),
	errorCode: t.Nullable(t.String()),
	lastSuccessfulAt: t.Nullable(t.Date()),
	freshness: t.Union([t.Literal('fresh'), t.Literal('stale')])
}));
const recentRunSchema = t.Array(t.Object({
	id: t.String(), stream: t.String(), origin: t.Nullable(t.String()), status: t.String(),
	startedAt: t.Date(), finishedAt: t.Nullable(t.Date()), windowFrom: t.Nullable(t.Date()), windowTo: t.Nullable(t.Date()), durationMs: t.Number(),
	pages: t.Number(), fetched: t.String(), inserted: t.String(), updated: t.String(), unchanged: t.String(), rejected: t.String(), errorCode: t.Nullable(t.String()),
	upstreamAttempts: t.Number(), httpSuccesses: t.Number(), httpRedirects: t.Number(), httpClientErrors: t.Number(), httpServerErrors: t.Number(), httpNetworkErrors: t.Number(), http429: t.Number(),
	gateWaitMs: t.String(), gateWaitMaxMs: t.Number(), gateDatabaseMs: t.String(), gateDatabaseMaxMs: t.Number(), httpResponseMs: t.String(), httpResponseMaxMs: t.Number(),
	retryAfterCount: t.Number(), circuitOpenCount: t.Number(), authPauseCount: t.Number()
}));
const runtimeSummarySchema = t.Object({
	runs: t.Number(), partialRuns: t.Number(), failedRuns: t.Number(), longRunning: t.Number(), inserted: t.String(), updated: t.String(), rejected: t.String(),
	upstreamAttempts: t.Number(), pollingAttempts: t.Number(), backgroundAttempts: t.Number(), http429: t.Number(), httpNetworkErrors: t.Number(), httpServerErrors: t.Number(),
	gateWaitMs: t.String(), gateDatabaseMs: t.String(), httpResponseMs: t.String()
});
const inventorySchema = t.Nullable(t.Object({
	startSeconds: t.Nullable(t.Number()), endSeconds: t.Nullable(t.Number()), widthSeconds: t.Nullable(t.Number()),
	cycleStartedAt: t.Nullable(t.Number()), windowsCompleted: t.Nullable(t.Number()), unresolvedWindows: t.Nullable(t.Number()),
	lastCycleUnresolvedWindows: t.Nullable(t.Number()), lastCycleWindowsCompleted: t.Nullable(t.Number()),
	nextCycleAt: t.Nullable(t.Number()), retryAfter: t.Nullable(t.Number())
}));
const errorSchema = t.Object({ error: t.String() });

function sanitizeErrorCode(errorCode: string | null): string | null {
	return errorCode && /^[a-z0-9_]{1,80}$/.test(errorCode) ? errorCode : errorCode ? 'sync_run_error' : null;
}

async function loadLatestRun(databaseConnection: SyncControlDatabase, stream: 'open' | 'closed', asOf: Date, intervalMs: number) {
	const [[run], [success]] = await Promise.all([databaseConnection.select({
		id: schema.syncRuns.id,
		origin: schema.syncRuns.origin,
		status: schema.syncRuns.status,
		startedAt: schema.syncRuns.startedAt,
		finishedAt: schema.syncRuns.finishedAt,
		windowFrom: schema.syncRuns.windowFrom,
		windowTo: schema.syncRuns.windowTo,
		pages: schema.syncRuns.pages,
		fetched: schema.syncRuns.fetched,
		inserted: schema.syncRuns.inserted,
		updated: schema.syncRuns.updated,
		unchanged: schema.syncRuns.unchanged,
		rejected: schema.syncRuns.rejected,
		errorCode: schema.syncRuns.errorCode,
		upstreamAttempts: schema.syncRuns.upstreamAttempts,
		httpSuccesses: schema.syncRuns.httpSuccesses,
		httpRedirects: schema.syncRuns.httpRedirects,
		httpClientErrors: schema.syncRuns.httpClientErrors,
		httpServerErrors: schema.syncRuns.httpServerErrors,
		httpNetworkErrors: schema.syncRuns.httpNetworkErrors,
		http429: schema.syncRuns.http429,
		gateWaitMs: schema.syncRuns.gateWaitMs,
		gateWaitMaxMs: schema.syncRuns.gateWaitMaxMs,
		gateDatabaseMs: schema.syncRuns.gateDatabaseMs,
		gateDatabaseMaxMs: schema.syncRuns.gateDatabaseMaxMs,
		httpResponseMs: schema.syncRuns.httpResponseMs,
		httpResponseMaxMs: schema.syncRuns.httpResponseMaxMs,
		retryAfterCount: schema.syncRuns.retryAfterCount,
		circuitOpenCount: schema.syncRuns.circuitOpenCount,
		authPauseCount: schema.syncRuns.authPauseCount
	}).from(schema.syncRuns).where(and(eq(schema.syncRuns.stream, stream), eq(schema.syncRuns.origin, 'scheduled_poll'))).orderBy(desc(schema.syncRuns.startedAt)).limit(1), databaseConnection.select({
		lastSuccessfulAt: schema.syncRuns.finishedAt
	}).from(schema.syncRuns).where(and(eq(schema.syncRuns.stream, stream), eq(schema.syncRuns.origin, 'scheduled_poll'), gt(schema.syncRuns.httpSuccesses, 0),
		isNotNull(schema.syncRuns.finishedAt), or(isNull(schema.syncRuns.errorCode), eq(schema.syncRuns.errorCode, 'coverage_unproven'))))
		.orderBy(desc(schema.syncRuns.finishedAt)).limit(1)]);
	const lastSuccessfulAt = success?.lastSuccessfulAt ?? null;
	if (!run) return null;
	return {
		...run,
		durationMs: Math.max(0, (run.finishedAt ?? asOf).getTime() - run.startedAt.getTime()),
		fetched: String(run.fetched),
		inserted: String(run.inserted),
		updated: String(run.updated),
		unchanged: String(run.unchanged),
		rejected: String(run.rejected),
		gateWaitMs: String(run.gateWaitMs), gateDatabaseMs: String(run.gateDatabaseMs), httpResponseMs: String(run.httpResponseMs),
		errorCode: sanitizeErrorCode(run.errorCode),
		lastSuccessfulAt,
		freshness: asOf.getTime() - (run.finishedAt?.getTime() ?? run.startedAt.getTime()) > intervalMs * 2 ? 'stale' as const : 'fresh' as const
	};
}

async function loadRecentRuns(databaseConnection: SyncControlDatabase, asOf: Date) {
	const rows = await databaseConnection.select({
		id: schema.syncRuns.id, stream: schema.syncRuns.stream, origin: schema.syncRuns.origin, status: schema.syncRuns.status,
		startedAt: schema.syncRuns.startedAt, finishedAt: schema.syncRuns.finishedAt,
		windowFrom: schema.syncRuns.windowFrom, windowTo: schema.syncRuns.windowTo,
		pages: schema.syncRuns.pages, fetched: schema.syncRuns.fetched, inserted: schema.syncRuns.inserted,
		updated: schema.syncRuns.updated, unchanged: schema.syncRuns.unchanged, rejected: schema.syncRuns.rejected,
		errorCode: schema.syncRuns.errorCode, upstreamAttempts: schema.syncRuns.upstreamAttempts,
		httpSuccesses: schema.syncRuns.httpSuccesses, httpRedirects: schema.syncRuns.httpRedirects,
		httpClientErrors: schema.syncRuns.httpClientErrors, httpServerErrors: schema.syncRuns.httpServerErrors,
		httpNetworkErrors: schema.syncRuns.httpNetworkErrors, http429: schema.syncRuns.http429,
		gateWaitMs: schema.syncRuns.gateWaitMs, gateWaitMaxMs: schema.syncRuns.gateWaitMaxMs,
		gateDatabaseMs: schema.syncRuns.gateDatabaseMs, gateDatabaseMaxMs: schema.syncRuns.gateDatabaseMaxMs,
		httpResponseMs: schema.syncRuns.httpResponseMs, httpResponseMaxMs: schema.syncRuns.httpResponseMaxMs,
		retryAfterCount: schema.syncRuns.retryAfterCount, circuitOpenCount: schema.syncRuns.circuitOpenCount,
		authPauseCount: schema.syncRuns.authPauseCount
	}).from(schema.syncRuns).orderBy(desc(schema.syncRuns.startedAt)).limit(50);
	return rows.map((run) => ({ ...run,
		durationMs: Math.max(0, (run.finishedAt ?? asOf).getTime() - run.startedAt.getTime()),
		fetched: String(run.fetched), inserted: String(run.inserted), updated: String(run.updated),
		unchanged: String(run.unchanged), rejected: String(run.rejected),
		gateWaitMs: String(run.gateWaitMs), gateDatabaseMs: String(run.gateDatabaseMs), httpResponseMs: String(run.httpResponseMs),
		errorCode: sanitizeErrorCode(run.errorCode)
	}));
}

async function loadRuntimeSummary(databaseConnection: SyncControlDatabase, asOf: Date) {
	const [summary] = await databaseConnection.select({
		runs: sql<number>`count(*)::int`,
		partialRuns: sql<number>`count(*) FILTER (WHERE ${schema.syncRuns.status}='partial')::int`,
		failedRuns: sql<number>`count(*) FILTER (WHERE ${schema.syncRuns.status}='failed')::int`,
		longRunning: sql<number>`count(*) FILTER (WHERE ${schema.syncRuns.status}='running'
			AND ${schema.syncRuns.startedAt} < ${new Date(asOf.getTime() - 30 * 60_000)}::timestamptz)::int`,
		inserted: sql<string>`COALESCE(sum(${schema.syncRuns.inserted}),0)::text`,
		updated: sql<string>`COALESCE(sum(${schema.syncRuns.updated}),0)::text`,
		rejected: sql<string>`COALESCE(sum(${schema.syncRuns.rejected}),0)::text`,
		upstreamAttempts: sql<number>`COALESCE(sum(${schema.syncRuns.upstreamAttempts}),0)::int`,
		pollingAttempts: sql<number>`COALESCE(sum(${schema.syncRuns.upstreamAttempts}) FILTER (WHERE ${schema.syncRuns.origin}='scheduled_poll'),0)::int`,
		backgroundAttempts: sql<number>`COALESCE(sum(${schema.syncRuns.upstreamAttempts}) FILTER (
			WHERE ${schema.syncRuns.origin} IN ('reconciliation','incident_review','weekly_review','open_inventory','historical_review','full_open_recovery')),0)::int`,
		http429: sql<number>`COALESCE(sum(${schema.syncRuns.http429}),0)::int`,
		httpNetworkErrors: sql<number>`COALESCE(sum(${schema.syncRuns.httpNetworkErrors}),0)::int`,
		httpServerErrors: sql<number>`COALESCE(sum(${schema.syncRuns.httpServerErrors}),0)::int`,
		gateWaitMs: sql<string>`COALESCE(sum(${schema.syncRuns.gateWaitMs}),0)::text`,
		gateDatabaseMs: sql<string>`COALESCE(sum(${schema.syncRuns.gateDatabaseMs}),0)::text`,
		httpResponseMs: sql<string>`COALESCE(sum(${schema.syncRuns.httpResponseMs}),0)::text`
	}).from(schema.syncRuns).where(gte(schema.syncRuns.startedAt, new Date(asOf.getTime() - 24 * 60 * 60 * 1000)));
	return summary ?? { runs: 0, partialRuns: 0, failedRuns: 0, longRunning: 0, inserted: '0', updated: '0', rejected: '0',
		upstreamAttempts: 0, pollingAttempts: 0, backgroundAttempts: 0, http429: 0, httpNetworkErrors: 0, httpServerErrors: 0, gateWaitMs: '0', gateDatabaseMs: '0', httpResponseMs: '0' };
}

export async function isCurrentSyncManager(databaseConnection: SyncControlReader, actorId: string): Promise<boolean> {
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
				const [control, heartbeat, latestOpenRun, latestClosedRun, recentRuns, summary24h, inventoryRows] = await Promise.all([
					readSyncControl(databaseConnection),
					readSyncWorkerHeartbeat(databaseConnection),
					loadLatestRun(databaseConnection, 'open', asOf, 2 * 60_000),
					loadLatestRun(databaseConnection, 'closed', asOf, 5 * 60_000),
					loadRecentRuns(databaseConnection, asOf),
					loadRuntimeSummary(databaseConnection, asOf),
					databaseConnection.select().from(schema.nossaOpenInventoryStatus).limit(1)
				]);
				const workerConnected = heartbeat !== null && asOf.getTime() - heartbeat.heartbeatAt.getTime() <= staleHeartbeatMs;
				return {
					control,
					worker: {
						connected: workerConnected,
						heartbeatAt: heartbeat?.heartbeatAt ?? null,
						heartbeatAgeSeconds: heartbeat ? Math.max(0, Math.floor((asOf.getTime() - heartbeat.heartbeatAt.getTime()) / 1000)) : null,
						appliedControlRevision: heartbeat?.appliedControlRevision ?? null,
						workerRssMb: heartbeat?.workerRssMb ?? null,
						workerHeapUsedMb: heartbeat?.workerHeapUsedMb ?? null,
						workerExternalMb: heartbeat?.workerExternalMb ?? null,
						workerUptimeSeconds: heartbeat?.workerUptimeSeconds ?? null
					},
					pollingStatus: !workerConnected ? 'disconnected' as const : control.pollingEnabled ? 'running' as const : 'paused' as const,
					cadenceMinutes: { open: 2, closed: 5 },
					asOf,
					latestRuns: { open: latestOpenRun, closed: latestClosedRun },
					recentRuns,
					summary24h,
					inventory: inventoryRows[0] ?? null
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
					worker: t.Object({ connected: t.Boolean(), heartbeatAt: t.Nullable(t.Date()), heartbeatAgeSeconds: t.Nullable(t.Number()), appliedControlRevision: t.Nullable(t.Number()), workerRssMb: t.Nullable(t.Number()), workerHeapUsedMb: t.Nullable(t.Number()), workerExternalMb: t.Nullable(t.Number()), workerUptimeSeconds: t.Nullable(t.Number()) }),
					pollingStatus: t.Union([t.Literal('disconnected'), t.Literal('running'), t.Literal('paused')]),
					cadenceMinutes: t.Object({ open: t.Literal(2), closed: t.Literal(5) }),
					asOf: t.Date(),
					latestRuns: t.Object({ open: latestRunSchema, closed: latestRunSchema }),
					recentRuns: recentRunSchema,
					summary24h: runtimeSummarySchema,
					inventory: inventorySchema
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
			if (body.requestsPerMinute !== undefined && (!Number.isSafeInteger(body.requestsPerMinute) || body.requestsPerMinute < 1 || body.requestsPerMinute > nossaManagedRequestLimit)) {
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
			body: t.Object({ pollingEnabled: t.Optional(t.Boolean()), requestsPerMinute: t.Optional(t.Numeric({ minimum: 1, maximum: nossaManagedRequestLimit, multipleOf: 1 })), currentPassword: t.Optional(t.String({ minLength: 1, maxLength: 1024 })) }),
			cookie: t.Cookie({ [csrfCookieName]: t.Optional(t.String()) }),
			requirePermission: 'sync.manage',
			response: {
				200: t.Object({ control: t.Object({ pollingEnabled: t.Boolean(), requestsPerMinute: t.Number(), updatedAt: t.Date(), revision: t.Number(), updatedBy: t.Nullable(t.String()) }) }),
				400: errorSchema, 401: errorSchema, 403: errorSchema, 409: errorSchema, 422: t.Object({ error: t.Literal('invalid_request'), requestId: t.String() }), 503: errorSchema
			}
		});
}
