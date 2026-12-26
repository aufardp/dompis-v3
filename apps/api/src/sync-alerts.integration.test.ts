import { expect, test } from 'bun:test';
import { database } from '@dompis/db';
import { sql } from 'drizzle-orm';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { runSyncWatchdogTick } from './sync-alerts';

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
