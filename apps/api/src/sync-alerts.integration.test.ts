import { expect, test } from 'bun:test';
import { createSession, database, schema } from '@dompis/db';
import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createSyncAlertRoutes, runSyncWatchdogTick } from './sync-alerts';

test('lists an old recovery task and queues only the reviewed revision with authorized credentials', async () => {
	getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	if (!database) throw new Error('test_database_missing');
	const db = database;
	const origin = 'https://dompis.example';
	const secret = 'synthetic-password';
	const csrf = randomBytes(32).toString('base64url');
	const session = randomBytes(32).toString('base64url');
	const [actor] = await db.execute<{ id: string }>(sql`INSERT INTO public.users(username,display_name,role_id,global_scope,password_hash)
		SELECT 'sync-retry-fixture','Synthetic',id,false,${await Bun.password.hash(secret)} FROM public.roles WHERE code='superadmin' RETURNING id`);
	const [window] = await db.execute<{ id: string }>(sql`INSERT INTO public.nossa_recovery_windows(stream,start_at,end_at,cursor_at,state)
		VALUES('open','2026-01-01','2026-01-02','2026-01-02','incomplete') RETURNING id`);
	const [task] = await db.insert(schema.nossaRecoveryRetries).values({
		windowId: window!.id, startAt: new Date('2026-01-01T00:00:00Z'), endAt: new Date('2026-01-01T00:10:00Z'),
		state: 'needs_review', attempts: 3, reason: 'rejected_observations'
	}).returning({ id: schema.nossaRecoveryRetries.id });
	const app = () => createSyncAlertRoutes(db, origin, { NOSSA_RECOVERY_RETRY_ENABLED: 'true' });
	const base = origin + '/api/admin/nossa-reconciliation';
	const headers = { cookie: `__Host-dompis_session=${session}; __Host-dompis_csrf=${csrf}`, origin,
		'x-csrf-token': csrf, 'content-type': 'application/json' };
	const retry = (revision: string, currentPassword: string, csrfToken = csrf) => app().handle(new Request(base + '/retries/' + task!.id, {
		method: 'POST', headers: { ...headers, 'x-csrf-token': csrfToken }, body: JSON.stringify({ revision, currentPassword })
	}));
	try {
		await createSession(db, actor!.id, hashSessionToken(session), new Date(Date.now() + 120_000));
		expect((await app().handle(new Request(base + '/retries', { headers }))).status).toBe(403);
		await db.execute(sql`UPDATE public.users SET global_scope=true WHERE id=${actor!.id}::uuid`);
		const summary = await app().handle(new Request(base, { headers }));
		expect(summary.status).toBe(200);
		expect(await summary.json()).toMatchObject({ recoveryRetries: { needsReview: 1 } });
		const listing = await app().handle(new Request(base + '/retries', { headers }));
		expect(listing.status).toBe(200);
		const { items } = await listing.json() as { items: { id: string; revision: string }[] };
		expect(items.map(({ id }) => id)).toEqual([task!.id]);
		const revision = items[0]!.revision;
		expect((await retry(revision, secret, 'invalid')).status).toBe(403);
		expect((await retry(revision, 'wrong')).status).toBe(403);
		const concurrent = await Promise.all([retry(revision, secret), retry(revision, secret)]);
		expect(concurrent.map(result => result.status).sort()).toEqual([200, 409]);
		const [record] = await db.execute<{ state: string; attempts: number }>(sql`SELECT state,attempts FROM public.nossa_recovery_retries WHERE id=${task!.id}::uuid`);
		expect(record).toEqual({ state: 'queued', attempts: 0 });
		expect(await db.execute(sql`SELECT 1 FROM public.audit_events WHERE target_id=${task!.id}::uuid AND action='sync.recovery_retry_queued'`)).toHaveLength(1);
	} finally {
		await db.execute(sql`DELETE FROM public.audit_events WHERE actor_id=${actor!.id}::uuid`);
		await db.execute(sql`DELETE FROM public.nossa_recovery_windows WHERE id=${window!.id}::uuid`);
		await db.execute(sql`DELETE FROM public.sessions WHERE user_id=${actor!.id}::uuid`);
		await db.execute(sql`DELETE FROM public.users WHERE id=${actor!.id}::uuid`);
	}
});

test('releases the watchdog lock before sending and does not claim the same alert twice', async () => {
	getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	if (!database) throw new Error('test_database_missing');
	const db = database;
	await db.execute(sql`UPDATE public.sync_alert_settings SET enabled=true,telegram_chat_id='synthetic' WHERE singleton`);
	const [control] = await db.execute<{ polling_enabled: boolean }>(sql`SELECT polling_enabled FROM public.sync_control WHERE singleton`);
	await db.execute(sql`UPDATE public.sync_control SET polling_enabled=false WHERE singleton`);
	await db.execute(sql`DELETE FROM public.sync_worker_heartbeats`);
	const started = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	let sends = 0;
	const first = runSyncWatchdogTick(db, async () => {
		sends++;
		started.resolve();
		await release.promise;
		return null;
	});
	try {
		await Promise.race([started.promise, first.then(() => { throw new Error('alert_not_claimed'); })]);
		const [lock] = await db.transaction(tx => tx.execute<{ acquired: boolean }>(sql`
			SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-sync-watchdog', 0)) AS acquired`));
		expect(lock?.acquired).toBe(true);
		await runSyncWatchdogTick(db, async () => { sends++; return null; });
		expect(sends).toBe(1);
	} finally {
		release.resolve();
		await first;
		await db.execute(sql`UPDATE public.sync_alert_settings SET enabled=false,telegram_chat_id=NULL WHERE singleton`);
		await db.execute(sql`DELETE FROM public.sync_alert_states WHERE alert_key='worker_missing'`);
		await db.execute(sql`UPDATE public.sync_control SET polling_enabled=${control?.polling_enabled ?? true} WHERE singleton`);
	}
});
