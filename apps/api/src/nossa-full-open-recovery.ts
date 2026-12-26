import {
	emptyFullOpenRecoveryCounters, fullOpenRecoveryFlag, fullOpenRecoveryProfileCap, fullOpenRecoveryProfiles,
	fullOpenRecoveryRange, fullOpenRecoveryRateFlag, nextFullOpenRecoveryStatus, type FullOpenRecoveryStatus
} from '@dompis/contracts';
import { appendAuditEvent, database, schema } from '@dompis/db';
import { and, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { Elysia, status, t } from 'elysia';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';
import { isCurrentSyncManager } from './sync-control';

type Store = NonNullable<typeof database>;
type Tx = Parameters<Parameters<Store['transaction']>[0]>[0];
const prefix = '/api/admin/sync-control/full-open-recovery/jobs';
const cookieName = '__Host-dompis_csrf';
const cookie = t.Cookie({ [cookieName]: t.Optional(t.String()) });
const uuid = t.String({ format: 'uuid' });
const password = t.String({ minLength: 1, maxLength: 1024 });
const jobs = schema.nossaFullOpenRecoveryJobs;
const windows = schema.nossaFullOpenRecoveryWindows;

export function safePostgresCode(error: unknown): string {
	let current = error;
	for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth++) {
		const record = current as Record<string, unknown>;
		for (const key of ['errno', 'code']) {
			const candidate = record[key];
			if (typeof candidate === 'string' && /^[0-9A-Z]{5}$/.test(candidate)) return candidate;
		}
		current = record.cause;
	}
	return 'unknown';
}

function safeConstraintName(error: unknown): string | undefined {
	let current = error;
	for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth++) {
		const record = current as Record<string, unknown>;
		for (const key of ['constraint_name', 'constraint']) {
			const candidate = record[key];
			if (typeof candidate === 'string' && /^[a-z0-9_]{1,100}$/.test(candidate)) return candidate;
		}
		current = record.cause;
	}
	return undefined;
}

function logMutationFailure(action: string, id: string, requestId: string, error: unknown) {
	console.error({ event: 'nossa_full_open_recovery_mutation_failed', action, job_id: id,
		request_id: requestId, sql_state: safePostgresCode(error), constraint: safeConstraintName(error) });
}

async function authenticateMutation(tx: Tx, userId: string, currentPassword: string) {
	// Match the lock used by existing user and sync management paths.
	await tx.execute(sql`SET LOCAL lock_timeout='250ms'`);
	await tx.execute(sql`LOCK TABLE ${schema.users} IN SHARE ROW EXCLUSIVE MODE`);
	if (!await isCurrentSyncManager(tx, userId)) return 'forbidden';
	const [actor] = await tx.select({ hash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, userId));
	return actor && await Bun.password.verify(currentPassword, actor.hash) ? null : 'reauthentication_required';
}

export function createNossaFullOpenRecoveryRoutes(db: Store | undefined, appOrigin: string | undefined, env = Bun.env) {
	const enabled = env[fullOpenRecoveryFlag] === 'true';
	const maxRate = fullOpenRecoveryProfileCap(env[fullOpenRecoveryRateFlag]);
	const allowedProfiles = (Object.keys(fullOpenRecoveryProfiles) as (keyof typeof fullOpenRecoveryProfiles)[])
		.filter(profile => fullOpenRecoveryProfiles[profile] <= maxRate);
	const recent = new Map<string, number[]>();
	function mayMutate(userId: string) {
		const now = Date.now();
		for (const [key, attempts] of recent) if ((attempts.at(-1) ?? 0) <= now - 60_000) recent.delete(key);
		const attempts = (recent.get(userId) ?? []).filter(at => at > now - 60_000);
		if (attempts.length >= 6 || (!recent.has(userId) && recent.size >= 500)) return false;
		recent.set(userId, [...attempts, now]);
		return true;
	}
	return new Elysia({ name: 'dompis-nossa-full-open-recovery' }).use(createPermissionGuard(db))
		.get(prefix + '/current', async ({ authorization }) => {
			if (!db) return status(503, { error: 'recovery_unavailable' });
			if (!authorization.globalScope || !await isCurrentSyncManager(db, authorization.userId)) return status(403, { error: 'forbidden' });
			if (!enabled) return { enabled: false, job: null, profiles: [] };
			const [job] = await db.select({
				id: jobs.id, status: jobs.status, revision: jobs.revision, mode: jobs.mode, profile: jobs.profile, resource: jobs.resource,
				startAt: jobs.startAt, endAt: jobs.endAt, cutoffAt: jobs.cutoffAt, frontierAt: jobs.frontierAt,
				nextRequestAt: jobs.nextRequestAt, lastCommitAt: jobs.lastCommitAt, lastError: jobs.lastError, counters: jobs.counters,
				currentWindowId: jobs.currentWindowId
			}).from(jobs).where(sql`${jobs.id} = coalesce(
				(SELECT id FROM public.nossa_full_open_recovery_jobs WHERE status IN ('queued','running','paused') LIMIT 1),
				(SELECT id FROM public.nossa_full_open_recovery_jobs ORDER BY created_at DESC NULLS LAST, id DESC NULLS LAST LIMIT 1)
			)`).limit(1);
			const [control] = await db.select({ pollingEnabled: schema.syncControl.pollingEnabled, focusUntil: schema.syncControl.incidentFocusUntil,
				authPaused: schema.syncRequestGate.authPaused, circuitUntil: schema.syncRequestGate.circuitUntil,
				heartbeatAt: schema.syncWorkerHeartbeats.heartbeatAt })
				.from(schema.syncControl)
				.leftJoin(schema.syncRequestGate, eq(schema.syncRequestGate.gateKey, 'nossa'))
				.leftJoin(schema.syncWorkerHeartbeats, eq(schema.syncWorkerHeartbeats.singleton, true))
				.where(eq(schema.syncControl.singleton, true)).limit(1);
			const currentWindow = job?.currentWindowId ? (await db.select({
				startAt: windows.startAt, endAt: windows.endAt, offset: windows.offset
			}).from(windows).where(and(eq(windows.jobId, job.id), eq(windows.id, job.currentWindowId))).limit(1))[0] ?? null : null;
			const now = Date.now();
			const workerConnected = (control?.heartbeatAt?.getTime() ?? 0) >= now - 45_000;
			const waitReason = !job || !['running','queued'].includes(job.status) ? null
				: !workerConnected ? 'worker_disconnected'
				: !control?.pollingEnabled ? 'polling_paused'
				: control.authPaused ? 'unauthorized'
				: (control.circuitUntil?.getTime() ?? 0) > now ? 'circuit_open'
				: currentWindow ? null
				: job.lastError ?? ((control.focusUntil?.getTime() ?? 0) > now ? 'incident_focus' : 'waiting_for_poll_slot');
			return { enabled: true, profiles: allowedProfiles, coverage: 'unverified', workerConnected,
				pollingEnabled: control?.pollingEnabled ?? false, job: job ? { ...job, currentWindowId: undefined,
					counters: { ...emptyFullOpenRecoveryCounters, ...job.counters }, currentWindow, waitReason } : null };
		}, { requirePermission: 'sync.manage' })
		.get(prefix + '/:id/windows', async ({ authorization, params, query }) => {
			if (!db || !enabled) return status(503, { error: 'recovery_unavailable' });
			if (!authorization.globalScope || !await isCurrentSyncManager(db, authorization.userId)) return status(403, { error: 'forbidden' });
			const [pivot] = query.after ? await db.select({ start: windows.startAt }).from(windows)
				.where(and(eq(windows.jobId, params.id), eq(windows.id, query.after))).limit(1) : [];
			if (query.after && !pivot) return status(400, { error: 'invalid_cursor' });
			const rows = await db.select({ id: windows.id, startAt: windows.startAt, endAt: windows.endAt, reason: windows.reason, issueSamples: windows.issueSamples })
				.from(windows).where(and(eq(windows.jobId, params.id), eq(windows.state, 'unresolved'),
					pivot ? sql`(${windows.startAt},${windows.id}) > (${pivot.start}::timestamptz,${query.after}::uuid)` : undefined))
				.orderBy(windows.startAt, windows.id).limit(51);
			return { windows: rows.slice(0, 50), nextCursor: rows.length > 50 ? rows[49]?.id ?? null : null };
		}, { requirePermission: 'sync.manage', params: t.Object({ id: uuid }), query: t.Object({ after: t.Optional(uuid) }) })
		.post(prefix, async ({ authorization, request, cookie: cookies, body, set }) => {
			if (!db || !enabled) return status(503, { error: 'recovery_unavailable' });
			if (!authorization.globalScope || !await isCurrentSyncManager(db, authorization.userId) ||
				validateMutationSecurity(request, cookies[cookieName]?.value, appOrigin) !== 'allowed') return status(403, { error: 'forbidden' });
			if (!allowedProfiles.includes(body.profile)) return status(409, { error: 'profile_not_enabled' });
			if (!mayMutate(authorization.userId)) return status(429, { error: 'rate_limited' });
			try {
				return await db.transaction(async tx => {
					const error = await authenticateMutation(tx, authorization.userId, body.currentPassword);
					if (error) return status(403, { error });
					const mode = body.mode ?? 'recovery';
					const resource = body.resource ?? 'nossa';
					const [previous] = await tx.select().from(jobs).where(eq(jobs.requestId, body.requestId)).limit(1);
					if (previous) {
						if (previous.createdBy !== authorization.userId || previous.fromDate !== body.fromDate ||
							previous.toDate !== (body.toDate ?? null) || previous.mode !== mode || previous.profile !== body.profile || previous.resource !== resource) {
							return status(409, { error: 'request_id_conflict' });
						}
						return { id: previous.id, status: previous.status };
					}
					const [clock] = await tx.execute<{ now_ms: number }>(sql`SELECT (extract(epoch from clock_timestamp()) * 1000)::double precision AS now_ms`);
					const range = fullOpenRecoveryRange(body.fromDate, body.toDate, clock?.now_ms ?? NaN);
					if (!range || (mode === 'audit' && range.end.getTime() - range.start.getTime() > 7 * 86_400_000)) return status(400, { error: 'invalid_recovery_range' });
					// List only writable columns so PostgreSQL enforces the runtime role's INSERT grants.
					const [job] = await tx.execute<{ id: string; status: string }>(sql`
						INSERT INTO public.nossa_full_open_recovery_jobs
							(request_id,created_by,from_date,to_date,start_at,end_at,cutoff_at,frontier_at,profile,mode,resource)
						VALUES (${body.requestId},${authorization.userId},${body.fromDate},${body.toDate ?? null},
							${range.start.toISOString()},${range.end.toISOString()},${range.cutoff.toISOString()},${range.start.toISOString()},
							${body.profile},${mode},${resource})
						ON CONFLICT DO NOTHING RETURNING id,status`);
					if (!job) return status(409, { error: 'recovery_already_active' });
					await appendAuditEvent(tx, { actorId: authorization.userId, action: 'sync.full_open_recovery_started', targetId: job.id,
						requestId: String(set.headers['x-request-id'] ?? 'unknown'), metadata: { mode, resource, profile: body.profile, fromDate: body.fromDate, toDate: body.toDate ?? null } });
					return status(202, job);
				});
			} catch {
				return status(503, { error: 'recovery_write_unavailable' });
			}
		}, { requirePermission: 'sync.manage', cookie, body: t.Object({ requestId: uuid,
			fromDate: t.String({ minLength: 10, maxLength: 10 }), toDate: t.Optional(t.String({ minLength: 10, maxLength: 10 })),
			profile: t.Union([t.Literal('safe'),t.Literal('balanced'),t.Literal('accelerated')]),
			resource: t.Optional(t.Union([t.Literal('nossa'), t.Literal('nossa_closed')])),
			mode: t.Optional(t.Union([t.Literal('recovery'),t.Literal('audit')])), currentPassword: password }) })
		.patch(prefix + '/:id', async ({ authorization, request, cookie: cookies, params, body, set }) => {
			if (!db || !enabled) return status(503, { error: 'recovery_unavailable' });
			if (!authorization.globalScope || !await isCurrentSyncManager(db, authorization.userId) ||
				validateMutationSecurity(request, cookies[cookieName]?.value, appOrigin) !== 'allowed') return status(403, { error: 'forbidden' });
			if (!mayMutate(authorization.userId)) return status(429, { error: 'rate_limited' });
			try {
				return await db.transaction(async tx => {
					const error = await authenticateMutation(tx, authorization.userId, body.currentPassword);
					if (error) return status(403, { error });
					const [job] = await tx.select({ status: jobs.status, revision: jobs.revision, counters: jobs.counters })
						.from(jobs).where(eq(jobs.id, params.id)).for('update').limit(1);
					if (!job) return status(404, { error: 'recovery_not_found' });
					const next = nextFullOpenRecoveryStatus(job.status as FullOpenRecoveryStatus, body.action);
					if (body.revision !== job.revision || !next) return status(409, { error: 'recovery_state_changed' });
					const counters = { ...emptyFullOpenRecoveryCounters, ...job.counters };
					if (body.action === 'retry') {
						if (!body.windowId) return status(400, { error: 'window_required' });
						const [active] = await tx.select({ id: jobs.id }).from(jobs)
							.where(sql`${jobs.status} IN ('queued','running','paused')`).limit(1);
						if (active) return status(409, { error: 'recovery_already_active' });
						const [window] = await tx.execute<{ id: string }>(sql`
							UPDATE public.nossa_full_open_recovery_windows
							SET state='pending', page_offset=0, failures=0, retry_at=clock_timestamp(),
								reason=NULL, has_issues=false, history='[]'::jsonb, issue_samples='[]'::jsonb
							WHERE job_id=${params.id}::uuid AND id=${body.windowId}::uuid AND state='unresolved'
							RETURNING id`);
						if (!window) return status(409, { error: 'recovery_window_state_changed' });
						counters.windowsPending++;
						counters.windowsUnresolved = Math.max(0, counters.windowsUnresolved - 1);
					}
					await tx.update(jobs).set({ status: next, revision: job.revision + 1, leaseToken: null, leaseUntil: null,
						currentWindowId: null, lastError: null, counters }).where(eq(jobs.id, params.id));
					await appendAuditEvent(tx, { actorId: authorization.userId, action: 'sync.full_open_recovery_' + body.action, targetId: params.id,
						requestId: String(set.headers['x-request-id'] ?? 'unknown'), metadata: { windowId: body.windowId ?? null } });
					return { id: params.id, status: next };
				});
			} catch (error) {
				const requestId = String(set.headers['x-request-id'] ?? randomUUID());
				logMutationFailure(body.action, params.id, requestId, error);
				return status(503, { error: 'recovery_write_unavailable', requestId });
			}
		}, { requirePermission: 'sync.manage', cookie, params: t.Object({ id: uuid }),
			body: t.Object({ revision: t.Integer({ minimum: 1 }), windowId: t.Optional(uuid), currentPassword: password,
				action: t.Union([t.Literal('pause'),t.Literal('resume'),t.Literal('cancel'),t.Literal('retry')]) }) });
}
