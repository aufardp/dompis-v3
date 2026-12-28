import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { nossaIncidentCsvFlag } from '@dompis/contracts';
import { appendAuditEvent, database, schema } from '@dompis/db';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';
import { isCurrentSyncManager } from './sync-control';
import { incidentFocusDurations, incidentFocusIsActive, normalizeIncidentFocusDuration } from './nossa-incident-focus-policy';

type FocusDatabase = NonNullable<typeof database>;
const csrfCookieName = '__Host-dompis_csrf';
const focusRateLimit = new Map<string, { startedAt: number; count: number }>();
const focusRateWindowMs = 60_000;

function consumeFocusRateLimit(actorId: string, now: number): boolean {
	const current = focusRateLimit.get(actorId);
	if (!current || now - current.startedAt >= focusRateWindowMs) {
		focusRateLimit.set(actorId, { startedAt: now, count: 1 });
		return true;
	}
	if (current.count >= 6) return false;
	current.count += 1;
	return true;
}

async function verifySuperadminPassword(db: FocusDatabase, actorId: string, password: string): Promise<boolean> {
	const [actor] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users)
		.where(eq(schema.users.id, actorId)).limit(1);
	return Boolean(actor && await Bun.password.verify(password, actor.passwordHash));
}

function rejectMutation(request: Request, csrfCookie: string | undefined, appOrigin: string | undefined): boolean {
	return validateMutationSecurity(request, csrfCookie, appOrigin) !== 'allowed';
}

export function createNossaIncidentFocusRoutes(db: FocusDatabase | undefined, appOrigin: string | undefined, env = Bun.env) {
	const csvEnabled = env[nossaIncidentCsvFlag] === 'true';
	const controlTable = schema.syncControl;
	const csvJobs = schema.nossaIncidentCsvJobs;
	const cookie = t.Cookie({ [csrfCookieName]: t.Optional(t.String()) });
	const currentPassword = t.String({ minLength: 1, maxLength: 1024 });
	const responseSchema = t.Object({
		active: t.Boolean(),
		endsAt: t.Nullable(t.Date()),
		updatedAt: t.Nullable(t.Date()),
		updatedBy: t.Nullable(t.String()),
		batchId: t.Nullable(t.String()),
		mode: t.Union([t.Literal('manual'), t.Literal('csv')]),
		csvJobId: t.Nullable(t.String()),
		csvEnabled: t.Optional(t.Boolean()),
		csvJob: t.Optional(t.Nullable(t.Object({ id: t.String(), createdAt: t.Date(), uniqueRows: t.Number() }))),
		asOf: t.Date()
	});

	return new Elysia({ name: 'dompis-nossa-incident-focus' }).use(createPermissionGuard(db))
		.get('/api/admin/nossa/incident-focus', async ({ authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!db) { set.status = 503; return { error: 'incident_focus_unavailable' as const }; }
			if (!authorization.globalScope || !(await isCurrentSyncManager(db, authorization.userId))) {
				set.status = 403; return { error: 'forbidden' as const };
			}
			try {
				const [control] = await db.select({
					endsAt: schema.syncControl.incidentFocusUntil,
					updatedAt: schema.syncControl.incidentFocusUpdatedAt,
					updatedBy: schema.syncControl.incidentFocusUpdatedBy,
					batchId: controlTable.incidentFocusBatchId,
					csvJobId: controlTable.incidentFocusCsvJobId,
					csvRevision: controlTable.incidentFocusCsvRevision,
					csvJobActive: sql<boolean>`CASE WHEN ${csvEnabled}::boolean AND ${controlTable.incidentFocusUntil}>now()
						THEN EXISTS (SELECT 1 FROM ${csvJobs} WHERE id=${controlTable.incidentFocusCsvJobId}
							AND revision=${controlTable.incidentFocusCsvRevision} AND status IN ('queued','running'))
						ELSE false END`
				}).from(schema.syncControl).where(eq(schema.syncControl.singleton, true)).limit(1);
				if (!control) { set.status = 503; return { error: 'incident_focus_unavailable' as const }; }
				const asOf = new Date();
				const mode = control.csvRevision === null ? 'manual' : 'csv';
				const selection = { id: csvJobs.id, createdAt: csvJobs.createdAt, uniqueRows: csvJobs.uniqueRows };
				const [ownJob] = csvEnabled ? await db.select(selection).from(csvJobs).where(and(
					eq(csvJobs.createdBy, authorization.userId), inArray(csvJobs.status, ['queued', 'running'])
				)).limit(1) : [];
				const active = incidentFocusIsActive(control.endsAt, asOf) && (mode === 'manual' || control.csvJobActive);
				const ownsFocus = control.updatedBy === authorization.userId;
				return { active, mode, endsAt: control.endsAt, updatedAt: control.updatedAt, updatedBy: control.updatedBy,
					batchId: ownsFocus ? control.batchId : null, csvJobId: ownsFocus ? control.csvJobId : null, csvEnabled,
					csvJob: ownJob ?? null, asOf };
			} catch {
				console.error({ event: 'nossa_incident_focus_read_failed' });
				set.status = 503;
				return { error: 'incident_focus_unavailable' as const };
			}
		}, {
			requirePermission: 'sync.manage',
			response: { 200: responseSchema, 401: t.Object({ error: t.String() }), 403: t.Object({ error: t.String() }), 503: t.Object({ error: t.String() }) }
		})
		.post('/api/admin/nossa/incident-focus/activate', async ({ authorization, body, cookie: cookies, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (rejectMutation(request, cookies[csrfCookieName]?.value, appOrigin)) {
				set.status = 403; return { error: 'request_rejected' as const };
			}
			if (!db) { set.status = 503; return { error: 'incident_focus_unavailable' as const }; }
			if (!authorization.globalScope || !(await isCurrentSyncManager(db, authorization.userId))) {
				set.status = 403; return { error: 'forbidden' as const };
			}
			if (body.batchId && body.csvJobId) { set.status = 400; return { error: 'incident_focus_target_invalid' as const }; }
			if (body.csvJobId && !csvEnabled) { set.status = 409; return { error: 'incident_focus_csv_disabled' as const }; }
			const durationMinutes = normalizeIncidentFocusDuration(body.durationMinutes, Boolean(body.csvJobId));
			if (durationMinutes === null) { set.status = 400; return { error: 'incident_focus_duration_invalid' as const }; }
			if (!consumeFocusRateLimit(authorization.userId, Date.now())) {
				set.status = 429; return { error: 'rate_limited' as const };
			}
			try {
				const result = await db.transaction(async (tx) => {
					await tx.execute(sql`LOCK TABLE ${schema.users} IN SHARE ROW EXCLUSIVE MODE`);
					if (!await isCurrentSyncManager(tx, authorization.userId)) return { error: 'forbidden' as const };
					if (!await verifySuperadminPassword(tx, authorization.userId, body.currentPassword)) {
						return { error: 'reauthentication_required' as const };
					}
					const [before] = await tx.select({ endsAt: schema.syncControl.incidentFocusUntil })
						.from(schema.syncControl).where(eq(schema.syncControl.singleton, true)).for('update').limit(1);
					if (!before) return { error: 'incident_focus_unavailable' as const };
					const now = new Date();
					const batches = schema.syncIngestionBatches;
					if (body.batchId) {
						const [batch] = await tx.select({ id: batches.id }).from(batches).where(and(
							eq(batches.id, body.batchId), eq(batches.createdBy, authorization.userId), eq(batches.csvImport, false),
							inArray(batches.status, ['queued', 'processing']), isNull(batches.cancelRequestedAt), gt(batches.expiresAt, now)
						)).limit(1);
						if (!batch) return { error: 'incident_focus_batch_unavailable' as const };
					}
					let csvRevision: number | null = null;
					if (body.csvJobId) {
						const [job] = await tx.select({ revision: csvJobs.revision }).from(csvJobs).where(and(
							eq(csvJobs.id, body.csvJobId), eq(csvJobs.createdBy, authorization.userId),
							inArray(csvJobs.status, ['queued', 'running'])
						)).limit(1);
						if (!job) return { error: 'incident_focus_csv_job_unavailable' as const };
						csvRevision = job.revision;
					}
					const endsAt = new Date(now.getTime() + durationMinutes * 60_000);
					const [after] = await tx.update(schema.syncControl).set({
						incidentFocusUntil: endsAt,
						incidentFocusBatchId: body.batchId ?? null,
						incidentFocusCsvJobId: body.csvJobId ?? null,
						incidentFocusCsvRevision: csvRevision,
						incidentFocusUpdatedBy: authorization.userId,
						incidentFocusUpdatedAt: now,
						updatedAt: now,
						updatedBy: authorization.userId,
						revision: sql`${schema.syncControl.revision} + 1`
					}).where(eq(schema.syncControl.singleton, true)).returning({ endsAt: schema.syncControl.incidentFocusUntil });
					const requestId = String(set.headers['x-request-id'] ?? 'unknown');
					await appendAuditEvent(tx, { actorId: authorization.userId, action: 'sync.incident_focus_changed', targetId: null,
						requestId, metadata: { active: true, batchId: body.batchId ?? null, csvJobId: body.csvJobId ?? null, durationMinutes, previousEndsAt: before.endsAt?.toISOString() ?? null, endsAt: after?.endsAt?.toISOString() ?? null } });
					return { active: incidentFocusIsActive(after?.endsAt, now), endsAt: after?.endsAt ?? null,
						updatedAt: now, updatedBy: authorization.userId, batchId: body.batchId ?? null, csvJobId: body.csvJobId ?? null,
						mode: body.csvJobId ? 'csv' as const : 'manual' as const, asOf: now };
				});
				if ('error' in result) {
					set.status = result.error === 'incident_focus_unavailable' ? 503 :
						result.error === 'incident_focus_batch_unavailable' || result.error === 'incident_focus_csv_job_unavailable' ? 409 : 403;
					return { error: result.error };
				}
				return result;
			} catch {
				console.error({ event: 'nossa_incident_focus_activate_failed' });
				set.status = 503;
				return { error: 'incident_focus_unavailable' as const };
			}
		}, {
			requirePermission: 'sync.manage', cookie,
			body: t.Object({ durationMinutes: t.Number(), batchId: t.Optional(t.String({ format: 'uuid' })),
				csvJobId: t.Optional(t.String({ format: 'uuid' })), currentPassword }),
			response: { 200: responseSchema, 409: t.Object({ error: t.String() }), 400: t.Object({ error: t.String() }), 401: t.Object({ error: t.String() }), 403: t.Object({ error: t.String() }), 429: t.Object({ error: t.String() }), 503: t.Object({ error: t.String() }) }
		})
		.post('/api/admin/nossa/incident-focus/stop', async ({ authorization, body, cookie: cookies, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (rejectMutation(request, cookies[csrfCookieName]?.value, appOrigin)) {
				set.status = 403; return { error: 'request_rejected' as const };
			}
			if (!db) { set.status = 503; return { error: 'incident_focus_unavailable' as const }; }
			if (!authorization.globalScope || !(await isCurrentSyncManager(db, authorization.userId))) {
				set.status = 403; return { error: 'forbidden' as const };
			}
			if (!consumeFocusRateLimit(authorization.userId, Date.now())) {
				set.status = 429; return { error: 'rate_limited' as const };
			}
			try {
				const result = await db.transaction(async (tx) => {
					await tx.execute(sql`LOCK TABLE ${schema.users} IN SHARE ROW EXCLUSIVE MODE`);
					if (!await isCurrentSyncManager(tx, authorization.userId)) return { error: 'forbidden' as const };
					if (!await verifySuperadminPassword(tx, authorization.userId, body.currentPassword)) {
						return { error: 'reauthentication_required' as const };
					}
					const [before] = await tx.select({ endsAt: schema.syncControl.incidentFocusUntil })
						.from(schema.syncControl).where(eq(schema.syncControl.singleton, true)).for('update').limit(1);
					if (!before) return { error: 'incident_focus_unavailable' as const };
					const now = new Date();
					const [after] = await tx.update(schema.syncControl).set({
						incidentFocusUntil: null,
						incidentFocusBatchId: null,
						incidentFocusCsvJobId: null,
						incidentFocusCsvRevision: null,
						incidentFocusUpdatedBy: authorization.userId,
						incidentFocusUpdatedAt: now,
						updatedAt: now,
						updatedBy: authorization.userId,
						revision: sql`${schema.syncControl.revision} + 1`
					}).where(eq(schema.syncControl.singleton, true)).returning({ endsAt: schema.syncControl.incidentFocusUntil });
					const requestId = String(set.headers['x-request-id'] ?? 'unknown');
					await appendAuditEvent(tx, { actorId: authorization.userId, action: 'sync.incident_focus_changed', targetId: null,
						requestId, metadata: { active: false, previousEndsAt: before.endsAt?.toISOString() ?? null } });
					return { active: false, endsAt: after?.endsAt ?? null, updatedAt: now, updatedBy: authorization.userId,
						batchId: null, csvJobId: null, mode: 'manual' as const, asOf: now };
				});
				if ('error' in result) {
					set.status = result.error === 'incident_focus_unavailable' ? 503 : 403;
					return { error: result.error };
				}
				return result;
			} catch {
				console.error({ event: 'nossa_incident_focus_stop_failed' });
				set.status = 503;
				return { error: 'incident_focus_unavailable' as const };
			}
		}, {
			requirePermission: 'sync.manage', cookie,
			body: t.Object({ currentPassword }),
			response: { 200: responseSchema, 401: t.Object({ error: t.String() }), 403: t.Object({ error: t.String() }), 429: t.Object({ error: t.String() }), 503: t.Object({ error: t.String() }) }
		});
}

export const supportedIncidentFocusDurations = incidentFocusDurations;
