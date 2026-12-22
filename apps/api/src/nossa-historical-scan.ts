import { buildHistoricalWindows, historicalCurrentMonth, historicalReportRange, type HistoricalScanSnapshot } from '@dompis/contracts';
import { appendAuditEvent, database, schema } from '@dompis/db';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';
import { isCurrentSyncManager } from './sync-control';

type Store = NonNullable<typeof database>;
type Transaction = Parameters<Parameters<Store['transaction']>[0]>[0];
const path = '/api/admin/sync-control/historical-scans';
const cookie = t.Cookie({ '__Host-dompis_csrf': t.Optional(t.String()) });
const password = t.String({ minLength: 1, maxLength: 1024 });

async function verifyPassword(tx: Transaction, userId: string, currentPassword: string | undefined) {
	if (!currentPassword) return false;
	const [actor] = await tx.select({ hash: schema.users.passwordHash }).from(schema.users)
		.where(and(eq(schema.users.id, userId), eq(schema.users.active, true))).limit(1);
	return !!actor && await Bun.password.verify(currentPassword, actor.hash);
}

async function readSnapshot(db: Store): Promise<HistoricalScanSnapshot> {
	return db.transaction(async tx => {
		// A consistent snapshot keeps the progress counters in sync with the window state.
		await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
		const [control] = await tx.select({ pollingEnabled: schema.syncControl.pollingEnabled })
			.from(schema.syncControl).where(eq(schema.syncControl.singleton, true));
		const [gate] = await tx.select({ authPaused: schema.syncRequestGate.authPaused })
			.from(schema.syncRequestGate).where(eq(schema.syncRequestGate.gateKey, 'nossa'));
		const { nossaHistoricalScans: scans, nossaHistoricalCandidates: candidates, nossaHistoricalWindows: windows } = schema;
		const [scan] = await tx.select({
			id: scans.id, status: scans.status, fromMonth: scans.fromMonth, toMonth: scans.toMonth,
			cutoffAt: scans.cutoffAt, seedComplete: scans.seedComplete, lastRequestAt: scans.lastRequestAt, leaseUntil: scans.leaseUntil
		}).from(scans).orderBy(desc(scans.createdAt), desc(scans.id)).limit(1);
		const state = { pollingEnabled: control?.pollingEnabled === true, authPaused: gate?.authPaused === true };
		if (!scan) return { ...state, job: null };
		const totals = await tx.select({ result: candidates.result, total: sql<number>`count(*)::int` })
			.from(candidates).where(eq(candidates.scanId, scan.id)).groupBy(candidates.result);
		const counts = { unseen: 0, closed: 0, active: 0, review: 0 };
		for (const { result, total } of totals) {
			if (result === 'unseen' || result === 'closed' || result === 'active' || result === 'review') counts[result] = total;
		}
		const months = await tx.select({
			month: windows.month,
			resource: sql<'nossa' | 'nossa_closed'>`${windows.resource}`,
			pending: sql<number>`count(*) FILTER (WHERE ${windows.state}='pending')::int`,
			observed: sql<number>`count(*) FILTER (WHERE ${windows.state}='observed' AND ${windows.pages}>0)::int`,
			unresolved: sql<number>`count(*) FILTER (WHERE ${windows.state}='unresolved')::int`,
			pages: sql<number>`sum(${windows.pages})::int`,
			retryAt: sql<string | null>`min(${windows.retryAt}) FILTER (WHERE ${windows.state}='pending' AND ${windows.retryAt}>now())::text`
		}).from(windows).where(eq(windows.scanId, scan.id)).groupBy(windows.month, windows.resource)
			.orderBy(windows.month, windows.resource);
		return { ...state, job: {
			...scan, status: scan.status as NonNullable<HistoricalScanSnapshot['job']>['status'],
			cutoffAt: scan.cutoffAt.toISOString(), lastRequestAt: scan.lastRequestAt?.toISOString() ?? null,
			leaseUntil: scan.leaseUntil?.toISOString() ?? null, counts, months
		} };
	});
}

export function createNossaHistoricalScanRoutes(db: Store | undefined, appOrigin: string | undefined) {
	const { nossaHistoricalScans: scans } = schema;
	return new Elysia({ name: 'dompis-nossa-historical-scans' }).use(createPermissionGuard(db))
		.get(path, async ({ authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!db) { set.status = 503; return { error: 'sync_control_unavailable' }; }
			if (!authorization.globalScope || !await isCurrentSyncManager(db, authorization.userId)) {
				set.status = 403; return { error: 'forbidden' };
			}
			return readSnapshot(db);
		}, { requirePermission: 'sync.manage' })
		.post(path, async ({ authorization, body, cookie, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (validateMutationSecurity(request, cookie['__Host-dompis_csrf']?.value, appOrigin) !== 'allowed') {
				set.status = 403; return { error: 'request_rejected' };
			}
			if (!db) { set.status = 503; return { error: 'sync_control_unavailable' }; }
			if (!authorization.globalScope) { set.status = 403; return { error: 'forbidden' }; }
			const cutoff = Date.now();
			const range = historicalReportRange(body.fromMonth, body.toMonth, cutoff);
			if (!range) { set.status = 400; return { error: 'invalid_report_months' }; }
			return db.transaction(async tx => {
				await tx.execute(sql`LOCK TABLE ${schema.users} IN SHARE ROW EXCLUSIVE MODE`);
				if (!await isCurrentSyncManager(tx, authorization.userId)) {
					set.status = 403; return { error: 'forbidden' };
				}
				if (!await verifyPassword(tx, authorization.userId, body.currentPassword)) {
					set.status = 403; return { error: 'reauthentication_required' };
				}
				const [job] = await tx.execute<{ id: string; status: string }>(sql`
					INSERT INTO public.nossa_historical_scans(created_by,from_month,to_month,report_from,report_until,cutoff_at)
					VALUES(${authorization.userId}::uuid,${body.fromMonth},${body.toMonth},
						${new Date(range.startAt * 1000)},${new Date(range.endAt * 1000)},${new Date(cutoff)})
					ON CONFLICT DO NOTHING RETURNING id,status`);
				if (!job) { set.status = 409; return { error: 'historical_scan_already_active' }; }
				const windows = buildHistoricalWindows(range.startAt, cutoff).map(window => sql`(
					${job.id}::uuid,${historicalCurrentMonth(window.startAt * 1000)},${window.resource},
					${new Date(window.startAt * 1000)},${new Date(window.endAt * 1000)})`);
				await tx.execute(sql`INSERT INTO public.nossa_historical_windows(scan_id,month,resource,start_at,end_at)
					VALUES ${sql.join(windows, sql`, `)}`);
				await appendAuditEvent(tx, {
					actorId: authorization.userId, action: 'sync.historical_scan_started', targetId: job.id,
					requestId: String(set.headers['x-request-id'] ?? 'unknown'),
					metadata: { fromMonth: body.fromMonth, toMonth: body.toMonth }
				});
				set.status = 202;
				return job;
			});
		}, { requirePermission: 'sync.manage', cookie,
			body: t.Object({ fromMonth: t.String({ maxLength: 7 }), toMonth: t.String({ maxLength: 7 }), currentPassword: password }) })
		.patch(path + '/:id', async ({ authorization, body, cookie, params, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (validateMutationSecurity(request, cookie['__Host-dompis_csrf']?.value, appOrigin) !== 'allowed') {
				set.status = 403; return { error: 'request_rejected' };
			}
			if (!db) { set.status = 503; return { error: 'sync_control_unavailable' }; }
			if (!authorization.globalScope) { set.status = 403; return { error: 'forbidden' }; }
			return db.transaction(async tx => {
				await tx.execute(sql`LOCK TABLE ${schema.users} IN SHARE ROW EXCLUSIVE MODE`);
				if (!await isCurrentSyncManager(tx, authorization.userId)) {
					set.status = 403; return { error: 'forbidden' };
				}
				const resume = body.action === 'resume';
				if (resume && !await verifyPassword(tx, authorization.userId, body.currentPassword)) {
					set.status = 403; return { error: 'reauthentication_required' };
				}
				const [changed] = await tx.update(scans).set({ status: resume ? 'queued' : 'paused', leaseToken: null, leaseUntil: null })
					.where(and(eq(scans.id, params.id), inArray(scans.status, resume ? ['paused'] : ['queued','running'])))
					.returning({ id: scans.id, status: scans.status });
				if (!changed) { set.status = 409; return { error: 'historical_scan_state_changed' }; }
				await appendAuditEvent(tx, {
					actorId: authorization.userId, action: resume ? 'sync.historical_scan_resumed' : 'sync.historical_scan_paused',
					targetId: changed.id, requestId: String(set.headers['x-request-id'] ?? 'unknown'), metadata: {}
				});
				return changed;
			});
		}, { requirePermission: 'sync.manage', cookie, params: t.Object({ id: t.String({ format: 'uuid' }) }),
			body: t.Object({ action: t.Union([t.Literal('pause'), t.Literal('resume')]), currentPassword: t.Optional(password) }) });
}
