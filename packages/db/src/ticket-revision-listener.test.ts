import { expect, test } from 'bun:test';
import { sql } from 'drizzle-orm';
import { database, listenForTicketChanges } from './index';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';

getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
if (!database) throw new Error('ticket_revision_listener_test_database_not_configured');
const databaseConnection = database;

test('subscribes to committed ticket revision notifications and releases the listener', async () => {
	let resolvePayload: ((payload: string) => void) | undefined;
	const notification = new Promise<string>((resolve) => { resolvePayload = resolve; });
	const subscription = await listenForTicketChanges((payload) => resolvePayload?.(payload), async () => {});
	try {
		await databaseConnection.execute(sql`SELECT pg_notify('tickets_changed','54321')`);
		const received = await Promise.race([
			notification,
			new Promise<never>((_, reject) => setTimeout(() => reject(new Error('ticket_revision_notification_timeout')), 3000))
		]);
		expect(received).toBe('54321');
	} finally {
		await subscription.unlisten();
	}
});
