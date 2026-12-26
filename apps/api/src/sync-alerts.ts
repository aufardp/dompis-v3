import { and, desc, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { appendAuditEvent, schema } from '@dompis/db';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';

type Db = BunSQLDatabase<typeof schema>;
type WatchdogDb = Pick<Db, 'select' | 'insert' | 'update'>;
const errorSchema = t.Object({ error: t.String() });
const reconciliationSchema = t.Object({
	enabled: t.Boolean(), seedComplete: t.Boolean(), due: t.Number(), unverified: t.Number(),
	completed: t.Number(), oldestVerifiedAt: t.Nullable(t.Date()), verifiedLastHour: t.Number(),
	reconciledLastHour: t.Number(), completedLastHour: t.Number(), completedLastDay: t.Number(), oldestDueAt: t.Nullable(t.Date()),
	deferred: t.Array(t.Object({ reason: t.String(), count: t.Number() })),
	gaps: t.Array(t.Object({ stream: t.String(), startAt: t.Date(), endAt: t.Date(), cursorAt: t.Date(), unresolved: t.Number(), state: t.String(), lastRunId: t.Nullable(t.String()) }))
});
const telegramEndpoint = 'https://api.telegram.org/bot';

function telegramTokenStatus() {
	const token = Bun.env.TELEGRAM_BOT_TOKEN?.trim();
	if (!token) return 'missing' as const;
	return /^[0-9]{5,20}:[A-Za-z0-9_-]{20,}$/.test(token) ? 'configured' as const : 'invalid' as const;
}

function telegramConfigured(): boolean {
	return telegramTokenStatus() === 'configured';
}

async function sendTelegram(chatId: string, text: string): Promise<string | null> {
	const token = Bun.env.TELEGRAM_BOT_TOKEN?.trim();
	if (!token || !telegramConfigured()) return 'telegram_not_configured';
	try {
		const response = await fetch(`${telegramEndpoint}${token}/sendMessage`, {
			method: 'POST', headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
			signal: AbortSignal.timeout(10_000)
		});
		const payload = await response.json() as { ok?: boolean; error_code?: number };
		return response.ok && payload.ok === true ? null : `telegram_http_${response.status}`;
	} catch (error) {
		return error instanceof Error && error.name === 'TimeoutError' ? 'telegram_timeout' : 'telegram_network_error';
	}
}

async function readSettings(db: Pick<Db, 'select'>) {
	const [row] = await db.select().from(schema.syncAlertSettings).where(eq(schema.syncAlertSettings.singleton, true)).limit(1);
	if (!row) throw new Error('sync_alert_settings_missing');
	return row;
}

async function readReconciliation(db: Pick<Db, 'select'>) {
	const [control] = await db.select().from(schema.nossaReconciliation).where(eq(schema.nossaReconciliation.singleton, true));
	if (!control) throw new Error('nossa_reconciliation_missing');
	const watch = schema.nossaTicketWatch;
	const [counts, deferred, gaps] = await Promise.all([
		db.select({
			due: sql<number>`count(*) FILTER (WHERE ${watch.completedAt} IS NULL AND ${watch.dueAt} <= now())::int`,
			unverified: sql<number>`count(*) FILTER (WHERE ${watch.completedAt} IS NULL AND ${watch.verifiedAt} IS NULL)::int`,
			completed: sql<number>`count(*) FILTER (WHERE ${watch.completedAt} IS NOT NULL)::int`,
			oldestVerifiedAt: sql<Date | null>`min(${watch.verifiedAt}) FILTER (WHERE ${watch.completedAt} IS NULL)`.mapWith(watch.verifiedAt),
			verifiedLastHour: sql<number>`count(*) FILTER (WHERE ${watch.completedAt} IS NULL AND ${watch.verifiedAt} >= now()-interval '1 hour')::int`,
			reconciledLastHour: sql<number>`count(*) FILTER (WHERE ${watch.reconciledAt} >= now()-interval '1 hour')::int`,
			oldestDueAt: sql<Date | null>`min(${watch.dueAt}) FILTER (WHERE ${watch.completedAt} IS NULL AND ${watch.dueAt} <= now())`.mapWith(watch.dueAt),
			completedLastDay: sql<number>`count(*) FILTER (WHERE ${watch.completedAt} >= now()-interval '1 day')::int`,
			completedLastHour: sql<number>`count(*) FILTER (WHERE ${watch.completedAt} >= now()-interval '1 hour')::int`
		}).from(watch),
		db.select({ reason: sql<string>`${watch.reason}`, count: sql<number>`count(*)::int` }).from(watch)
			.where(sql`${watch.reason} IS NOT NULL AND ${watch.completedAt} IS NULL`).groupBy(watch.reason).orderBy(sql`count(*) desc`, watch.reason),
		db.select({
			stream: schema.nossaRecoveryWindows.stream, startAt: schema.nossaRecoveryWindows.startAt,
			endAt: schema.nossaRecoveryWindows.endAt, cursorAt: schema.nossaRecoveryWindows.cursorAt,
			unresolved: sql<number>`jsonb_array_length(${schema.nossaRecoveryWindows.unresolved})`,
			state: schema.nossaRecoveryWindows.state,
			lastRunId: schema.nossaRecoveryWindows.lastRunId
		}).from(schema.nossaRecoveryWindows).orderBy(desc(schema.nossaRecoveryWindows.endAt)).limit(20)
	]);
	return { enabled: control.enabled, seedComplete: control.seedComplete, ...counts[0]!, deferred, gaps };
}

async function readAuthRecovery(db: Pick<Db, 'select'>) {
	const audit = schema.auditEvents;
	const [event] = await db.select({ openedAt: audit.createdAt }).from(audit)
		.where(eq(audit.action, 'sync.auth_gate_recovered'))
		.orderBy(desc(audit.createdAt), desc(audit.id)).limit(1);
	if (!event) return null;
	const { openedAt } = event;

	const runs = schema.syncRuns;
	async function readSuccess(stream: 'open' | 'closed') {
		const [run] = await db.select({ finishedAt: runs.finishedAt }).from(runs)
			.where(and(eq(runs.stream, stream), eq(runs.origin, 'scheduled_poll'),
				gt(runs.startedAt, openedAt), gt(runs.httpSuccesses, 0),
				or(isNull(runs.errorCode), eq(runs.errorCode, 'coverage_unproven')), gt(runs.finishedAt, openedAt)))
			.orderBy(desc(runs.startedAt)).limit(1);
		return run?.finishedAt ?? null;
	}
	const [open, closed] = await Promise.all([readSuccess('open'), readSuccess('closed')]);
	return { openedAt, open, closed };
}

const deliveryPending = 'telegram_delivery_pending';
const deliveryLeaseMs = 90_000;
type AlertDelivery = { key: string; chatId: string; text: string; recovery: boolean; claimedAt: Date };

/** Claim under the existing cross-process lock, then release the transaction before delivery. */
export async function runSyncWatchdogTick(db: Db, send = sendTelegram): Promise<void> {
	const deliveries = await db.transaction(async transaction => {
		await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('dompis-sync-watchdog', 0))`);
		return claimSyncWatchdogDeliveries(transaction);
	});
	const states = schema.syncAlertStates;
	for (const delivery of deliveries) {
		const error = await send(delivery.chatId, delivery.text);
		const now = new Date();
		await db.update(states).set({
			updatedAt: now, lastDeliveryErrorCode: error,
			...(error ? {} : { lastNotifiedAt: now }),
			...(delivery.recovery && !error ? { active: false, firstDetectedAt: null } : {})
		}).where(and(eq(states.alertKey, delivery.key), eq(states.lastAttemptAt, delivery.claimedAt),
			eq(states.lastDeliveryErrorCode, deliveryPending)));
		console.info({ event: 'sync_watchdog_alert_delivery', alertKey: delivery.key, delivered: error === null, errorCode: error });
	}
}

async function claimSyncWatchdogDeliveries(db: WatchdogDb): Promise<AlertDelivery[]> {
	const settings = await readSettings(db);
	if (!settings.enabled || !settings.telegramChatId) {
		await db.update(schema.syncAlertStates).set({ active: false, firstDetectedAt: null, lastDeliveryErrorCode: null, updatedAt: new Date() }).where(eq(schema.syncAlertStates.active, true));
		return [];
	}
	const [controlRows, heartbeatRows, gateRows] = await Promise.all([
		db.select({ enabled: schema.syncControl.pollingEnabled }).from(schema.syncControl).where(eq(schema.syncControl.singleton, true)).limit(1),
		db.select({ heartbeatAt: schema.syncWorkerHeartbeats.heartbeatAt }).from(schema.syncWorkerHeartbeats).where(eq(schema.syncWorkerHeartbeats.singleton, true)).limit(1),
		db.select({ authPaused: schema.syncRequestGate.authPaused }).from(schema.syncRequestGate).where(eq(schema.syncRequestGate.gateKey, 'nossa')).limit(1)
	]);
	const pollingEnabled = controlRows[0]?.enabled === true;
	const now = Date.now();
	const workerAge = heartbeatRows[0] ? now - heartbeatRows[0].heartbeatAt.getTime() : Number.POSITIVE_INFINITY;
	const conditions = new Map<string, string>();
	if (workerAge > settings.workerStaleSeconds * 1000) {
		conditions.set('worker_missing', `Worker tidak mengirim heartbeat selama ${Number.isFinite(workerAge) ? Math.floor(workerAge / 1000) : 'lebih dari'} detik. Polling ${pollingEnabled ? 'aktif' : 'dijeda'}.`);
	}
	// An auth-paused gate needs operator attention even while polling is paused;
	// unlike stale-polling alerts, this state can remain latched across restarts.
	if (gateRows[0]?.authPaused) conditions.set('auth_paused', 'Gate NOSSA berhenti karena autentikasi upstream ditolak (401). Periksa credential provider, lalu pulihkan gate dari halaman Sinkronisasi.');
	if (pollingEnabled) {
		for (const stream of ['open', 'closed'] as const) {
			const [lastSuccess] = await db.select({ finishedAt: schema.syncRuns.finishedAt }).from(schema.syncRuns)
				.where(and(eq(schema.syncRuns.stream, stream), eq(schema.syncRuns.origin, 'scheduled_poll'), gt(schema.syncRuns.httpSuccesses, 0),
					or(isNull(schema.syncRuns.errorCode), eq(schema.syncRuns.errorCode, 'coverage_unproven')),
					sql`${schema.syncRuns.finishedAt} IS NOT NULL`))
				.orderBy(desc(schema.syncRuns.finishedAt)).limit(1);
			const ageMs = lastSuccess?.finishedAt ? now - lastSuccess.finishedAt.getTime() : Number.POSITIVE_INFINITY;
			const thresholdMinutes = stream === 'open' ? settings.openStaleMinutes : settings.closedStaleMinutes;
			if (ageMs > thresholdMinutes * 60_000) {
				conditions.set(`${stream}_stale`, `Stream ${stream} belum mencapai akhir siklus valid selama ${Number.isFinite(ageMs) ? Math.floor(ageMs / 60_000) : 'lebih dari'} menit (ambang ${thresholdMinutes} menit).`);
			}
		}
	}

	if (pollingEnabled) {
		const [control] = await db.select({ enabled: schema.nossaReconciliation.enabled }).from(schema.nossaReconciliation);
		if (control?.enabled) {
			const [overdue] = await db.select({ dueAt: schema.nossaTicketWatch.dueAt }).from(schema.nossaTicketWatch)
				.where(sql`${schema.nossaTicketWatch.completedAt} IS NULL AND ${schema.nossaTicketWatch.dueAt} <= now()-interval '1 day'`).limit(1);
			if (overdue) conditions.set('reconciliation_stale', 'Ada tiket yang melewati jadwal verifikasi lebih dari 24 jam. Periksa antrean rekonsiliasi.');
		}
	}

	const states = await db.select().from(schema.syncAlertStates);
	const byKey = new Map(states.map((state) => [state.alertKey, state]));
	const deliveries: AlertDelivery[] = [];
	for (const key of ['worker_missing', 'auth_paused', 'open_stale', 'closed_stale', 'reconciliation_stale']) {
		const activeText = conditions.get(key);
		const previous = byKey.get(key);
		const lastAttempt = previous?.lastAttemptAt?.getTime() ?? 0;
		if (previous?.lastDeliveryErrorCode === deliveryPending && now < lastAttempt + deliveryLeaseMs) continue;
		const recovery = !activeText && previous?.active === true;
		if (!activeText && !recovery) continue;
		const delay = previous?.lastDeliveryErrorCode ? 60_000 : settings.repeatMinutes * 60_000;
		if (previous?.active && (!recovery || previous.lastDeliveryErrorCode) && now < lastAttempt + delay) continue;
		const claimedAt = new Date();
		const title = key === 'auth_paused' ? 'Gate NOSSA dibuka' : 'Kondisi pemantauan berakhir';
		const text = recovery
			? `✅ DOMPIS · ${title}\nKondisi: ${key}\nPolling: ${pollingEnabled ? 'aktif' : 'dijeda'}\nWaktu: ${claimedAt.toISOString()}`
			: `${previous?.active ? '🔁 DOMPIS · Pengingat gangguan sinkronisasi' : '🚨 DOMPIS · Gangguan sinkronisasi'}\n${activeText}\nDiperiksa: ${claimedAt.toISOString()}\nTindak lanjut: buka Admin → Sinkronisasi.`;
		const claim = { active: true, firstDetectedAt: previous?.firstDetectedAt ?? claimedAt,
			lastAttemptAt: claimedAt, updatedAt: claimedAt, lastDeliveryErrorCode: deliveryPending };
		await db.insert(schema.syncAlertStates).values({ alertKey: key, ...claim })
			.onConflictDoUpdate({ target: schema.syncAlertStates.alertKey, set: claim });
		deliveries.push({ key, chatId: settings.telegramChatId, text, recovery, claimedAt });
	}
	return deliveries;
}

export function startSyncWatchdog(db: Db | undefined): () => void {
	if (!db) return () => {};
	let busy = false;
	const tick = async () => {
		if (busy) return;
		busy = true;
		try { await runSyncWatchdogTick(db); }
		catch (error) { console.error({ event: 'sync_watchdog_tick_failed', errorType: error instanceof Error ? error.name : 'unknown' }); }
		finally { busy = false; }
	};
	void tick();
	const timer = setInterval(() => void tick(), 30_000);
	return () => clearInterval(timer);
}

export function createSyncAlertRoutes(db: Db | undefined, appOrigin: string | undefined) {
	return new Elysia({ name: 'dompis-sync-alerts' }).use(createPermissionGuard(db))
		.get('/api/admin/nossa-reconciliation', async ({ authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!authorization.globalScope) { set.status = 403; return { error: 'global_scope_required' }; }
			if (!db) { set.status = 503; return { error: 'reconciliation_unavailable' }; }
			return readReconciliation(db);
		}, { requirePermission: 'sync.manage', response: { 200: reconciliationSchema, 403: errorSchema, 503: errorSchema } })
		.patch('/api/admin/nossa-reconciliation', async ({ authorization, body, cookie, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (validateMutationSecurity(request, cookie['__Host-dompis_csrf']?.value, appOrigin) !== 'allowed' || !authorization.globalScope) {
				set.status = 403; return { error: 'forbidden' };
			}
			if (!db) { set.status = 503; return { error: 'reconciliation_unavailable' }; }
			const [actor] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users)
				.where(and(eq(schema.users.id, authorization.userId), eq(schema.users.active, true))).limit(1);
			if (!actor || !(await Bun.password.verify(body.currentPassword, actor.passwordHash))) {
				set.status = 403; return { error: 'reauthentication_required' };
			}
			const requestId = set.headers['x-request-id'];
			return db.transaction(async tx => {
				const [updated] = await tx.update(schema.nossaReconciliation).set({ enabled: body.enabled })
					.where(eq(schema.nossaReconciliation.singleton, true)).returning({ enabled: schema.nossaReconciliation.enabled });
				if (!updated) throw new Error('nossa_reconciliation_missing');
				await appendAuditEvent(tx, { actorId: authorization.userId, action: 'sync.reconciliation_changed', targetId: null,
					requestId: typeof requestId === 'string' ? requestId : 'unknown', metadata: { enabled: updated.enabled } });
				return updated;
			});
		}, { body: t.Object({ enabled: t.Boolean(), currentPassword: t.String({ minLength: 1, maxLength: 1024 }) }),
			cookie: t.Cookie({ '__Host-dompis_csrf': t.Optional(t.String()) }), requirePermission: 'sync.manage',
			response: { 200: t.Object({ enabled: t.Boolean() }), 403: errorSchema, 422: t.Object({ error: t.Literal('invalid_request'), requestId: t.String() }), 503: errorSchema } })

		.get('/api/admin/sync-alerts', async ({ authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!db) { set.status = 503; return { error: 'sync_alerts_unavailable' as const }; }
			if (!authorization.globalScope) { set.status = 403; return { error: 'global_scope_required' as const }; }
			try {
				const [settings, states, gateRows, authRecovery] = await Promise.all([
					readSettings(db),
					db.select().from(schema.syncAlertStates),
					db.select({ authPaused: schema.syncRequestGate.authPaused, circuitUntil: schema.syncRequestGate.circuitUntil }).from(schema.syncRequestGate)
						.where(eq(schema.syncRequestGate.gateKey, 'nossa')).limit(1),
					readAuthRecovery(db)
				]);
				return { settings: { enabled: settings.enabled, telegramChatId: settings.telegramChatId ?? '', openStaleMinutes: settings.openStaleMinutes, closedStaleMinutes: settings.closedStaleMinutes, workerStaleSeconds: settings.workerStaleSeconds, repeatMinutes: settings.repeatMinutes, updatedAt: settings.updatedAt }, telegramConfigured: telegramConfigured(), tokenStatus: telegramTokenStatus(), states, authGatePaused: gateRows[0]?.authPaused ?? null, circuitUntil: gateRows[0]?.circuitUntil ?? null, authRecovery };
			} catch { set.status = 503; return { error: 'sync_alerts_unavailable' as const }; }
		}, { requirePermission: 'sync.manage', response: { 200: t.Object({ settings: t.Object({ enabled: t.Boolean(), telegramChatId: t.String(), openStaleMinutes: t.Number(), closedStaleMinutes: t.Number(), workerStaleSeconds: t.Number(), repeatMinutes: t.Number(), updatedAt: t.Date() }), telegramConfigured: t.Boolean(), tokenStatus: t.String(), authGatePaused: t.Nullable(t.Boolean()), circuitUntil: t.Nullable(t.Date()), authRecovery: t.Nullable(t.Object({ openedAt: t.Date(), open: t.Nullable(t.Date()), closed: t.Nullable(t.Date()) })), states: t.Array(t.Object({ alertKey: t.String(), active: t.Boolean(), firstDetectedAt: t.Nullable(t.Date()), lastNotifiedAt: t.Nullable(t.Date()), lastAttemptAt: t.Nullable(t.Date()), lastDeliveryErrorCode: t.Nullable(t.String()), updatedAt: t.Date() })) }), 403: errorSchema, 503: errorSchema } })
		.patch('/api/admin/sync-alerts', async ({ authorization, body, cookie, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			const security = validateMutationSecurity(request, cookie['__Host-dompis_csrf']?.value, appOrigin);
			if (security !== 'allowed') { set.status = 403; return { error: security === 'origin_rejected' ? 'request_origin_rejected' as const : 'csrf_rejected' as const }; }
			if (!db) { set.status = 503; return { error: 'sync_alerts_unavailable' as const }; }
			const [actor] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users).where(and(eq(schema.users.id, authorization.userId), eq(schema.users.active, true))).limit(1);
			if (!authorization.globalScope || !actor || !(await Bun.password.verify(body.currentPassword, actor.passwordHash))) { set.status = 403; return { error: 'reauthentication_required' as const }; }
			if (body.enabled && (!telegramConfigured() || !body.telegramChatId.trim())) { set.status = 400; return { error: 'telegram_configuration_required' as const }; }
			const [updated] = await db.update(schema.syncAlertSettings).set({ enabled: body.enabled, telegramChatId: body.telegramChatId.trim() || null, openStaleMinutes: body.openStaleMinutes, closedStaleMinutes: body.closedStaleMinutes, workerStaleSeconds: body.workerStaleSeconds, repeatMinutes: body.repeatMinutes, updatedBy: authorization.userId, updatedAt: new Date() }).where(eq(schema.syncAlertSettings.singleton, true)).returning({ enabled: schema.syncAlertSettings.enabled });
			const requestIdHeader = set.headers['x-request-id'];
			await appendAuditEvent(db, { actorId: authorization.userId, action: 'sync.alert_settings_changed', targetId: null, requestId: typeof requestIdHeader === 'string' ? requestIdHeader : 'unknown', metadata: { enabled: body.enabled, openStaleMinutes: body.openStaleMinutes, closedStaleMinutes: body.closedStaleMinutes, workerStaleSeconds: body.workerStaleSeconds, repeatMinutes: body.repeatMinutes, chatIdConfigured: Boolean(body.telegramChatId.trim()) } });
			return { enabled: updated?.enabled ?? false };
		}, { body: t.Object({ enabled: t.Boolean(), telegramChatId: t.String({ maxLength: 128 }), openStaleMinutes: t.Integer({ minimum: 4, maximum: 1440 }), closedStaleMinutes: t.Integer({ minimum: 5, maximum: 1440 }), workerStaleSeconds: t.Integer({ minimum: 45, maximum: 3600 }), repeatMinutes: t.Integer({ minimum: 5, maximum: 1440 }), currentPassword: t.String({ minLength: 1, maxLength: 1024 }) }), cookie: t.Cookie({ '__Host-dompis_csrf': t.Optional(t.String()) }), requirePermission: 'sync.manage', response: { 200: t.Object({ enabled: t.Boolean() }), 400: errorSchema, 403: errorSchema, 503: errorSchema } })
		.post('/api/admin/sync-alerts/test', async ({ authorization, cookie, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			const security = validateMutationSecurity(request, cookie['__Host-dompis_csrf']?.value, appOrigin);
			if (security !== 'allowed') { set.status = 403; return { error: security === 'origin_rejected' ? 'request_origin_rejected' as const : 'csrf_rejected' as const }; }
			if (!db || !telegramConfigured()) { set.status = 503; return { error: 'telegram_not_configured' as const }; }
			const settings = await readSettings(db);
			if (!settings.telegramChatId) { set.status = 400; return { error: 'telegram_chat_required' as const }; }
			const deliveryError = await sendTelegram(settings.telegramChatId, `✅ DOMPIS · Pesan uji monitoring\nTelegram terhubung. Watchdog memeriksa worker dan polling NOSSA setiap 30 detik.\nWaktu: ${new Date().toISOString()}`);
			if (deliveryError) { set.status = 502; return { error: deliveryError }; }
			return { sent: true };
		}, { cookie: t.Cookie({ '__Host-dompis_csrf': t.Optional(t.String()) }), requirePermission: 'sync.manage', response: { 200: t.Object({ sent: t.Boolean() }), 400: errorSchema, 403: errorSchema, 502: errorSchema, 503: errorSchema } })
		.post('/api/admin/sync-alerts/recover-auth', async ({ authorization, cookie, request, body, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			const security = validateMutationSecurity(request, cookie['__Host-dompis_csrf']?.value, appOrigin);
			if (security !== 'allowed') { set.status = 403; return { error: security === 'origin_rejected' ? 'request_origin_rejected' as const : 'csrf_rejected' as const }; }
			if (!db || !authorization.globalScope) { set.status = db ? 403 : 503; return { error: db ? 'global_scope_required' as const : 'sync_alerts_unavailable' as const }; }
			const [actor] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users).where(and(eq(schema.users.id, authorization.userId), eq(schema.users.active, true))).limit(1);
			if (!actor || !(await Bun.password.verify(body.currentPassword, actor.passwordHash))) { set.status = 403; return { error: 'reauthentication_required' as const }; }
			const recovered = await db.transaction(async (tx) => {
				const now = new Date();
				const [gate] = await tx.update(schema.syncRequestGate)
					.set({ authPaused: false, consecutiveFailures: 0, circuitUntil: null, nextAllowedAt: now, updatedAt: now })
					.where(and(eq(schema.syncRequestGate.gateKey, 'nossa'), eq(schema.syncRequestGate.authPaused, true),
						or(isNull(schema.syncRequestGate.leaseUntil), lte(schema.syncRequestGate.leaseUntil, now))))
					.returning({ gateKey: schema.syncRequestGate.gateKey });
				if (!gate) return false;
				const requestId = set.headers['x-request-id'];
				await appendAuditEvent(tx, { actorId: authorization.userId, action: 'sync.auth_gate_recovered',
					targetId: null, requestId: typeof requestId === 'string' ? requestId : 'unknown', metadata: { gateKey: gate.gateKey } });
				return true;
			});
			if (!recovered) { set.status = 409; return { error: 'auth_gate_not_recoverable' as const }; }
			return { recovered: true };
		}, { body: t.Object({ currentPassword: t.String({ minLength: 1, maxLength: 1024 }) }), cookie: t.Cookie({ '__Host-dompis_csrf': t.Optional(t.String()) }), requirePermission: 'sync.manage', response: { 200: t.Object({ recovered: t.Boolean() }), 403: errorSchema, 409: errorSchema, 422: t.Object({ error: t.Literal('invalid_request'), requestId: t.String() }), 503: errorSchema } });
}
