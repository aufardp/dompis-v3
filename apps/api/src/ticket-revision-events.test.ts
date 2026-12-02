import { expect, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { createSession, database, schema } from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createTicketRevisionEventRoutes } from './ticket-revision-events';

getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
if (!database) throw new Error('ticket_revision_test_database_not_configured');
const databaseConnection = database;
class RollbackOnlyTestTransactionSignal extends Error {}

function decodeSseChunk(value: unknown): string {
	if (typeof value === 'string') return value;
	return value instanceof Uint8Array ? new TextDecoder().decode(value) : '';
}

test('ticket revision SSE requires tickets.read and sends only revision invalidations', async () => {
	try {
		await databaseConnection.transaction(async (databaseTransaction) => {
			const [superadminRole] = await databaseTransaction.select({ id: schema.roles.id })
				.from(schema.roles).where(eq(schema.roles.code, 'superadmin')).limit(1);
			const [permission] = await databaseTransaction.select({ id: schema.permissions.id })
				.from(schema.permissions).where(eq(schema.permissions.code, 'tickets.read')).limit(1);
			if (!superadminRole || !permission) throw new Error('ticket_revision_test_grant_unavailable');
			const suffix = randomUUID().replaceAll('-', '').slice(0, 18);
			const [user] = await databaseTransaction.insert(schema.users).values({
				username: `ticket_events_${suffix}`, displayName: 'Synthetic Ticket Events',
				passwordHash: 'synthetic-not-used', roleId: superadminRole.id, globalScope: true
			}).returning({ id: schema.users.id });
			if (!user) throw new Error('ticket_revision_test_user_missing');
			const token = randomBytes(32).toString('base64url');
			await createSession(databaseTransaction, user.id, hashSessionToken(token), new Date(Date.now() + 60 * 60_000));

			let notificationHandler: ((payload: string) => void) | undefined;
			let unlistenCalls = 0;
			const testApplication = createTicketRevisionEventRoutes(databaseTransaction, async (handler) => {
				notificationHandler = handler;
				return { unlisten: async () => { unlistenCalls += 1; } };
			});
			const denied = await testApplication.handle(new Request('http://localhost/api/tickets/events'));
			expect(denied.status).toBe(401);
			expect(notificationHandler).toBeUndefined();

			const response = await testApplication.handle(new Request('http://localhost/api/tickets/events', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(response.status).toBe(200);
			expect(response.headers.get('content-type')).toContain('text/event-stream');
			const reader = response.body?.getReader();
			if (!reader) throw new Error('ticket_revision_test_stream_missing');
			expect(notificationHandler).toBeDefined();
			const first = await reader.read();
			expect(first.done).toBe(false);
			const firstText = decodeSseChunk(first.value);
			expect(firstText).toContain('event: tickets_changed');
			expect(firstText).toMatch(/data: \{"revision":[0-9]+\}/);
			expect(firstText).not.toContain('incident');
			expect(firstText).not.toContain('status');

			notificationHandler?.('45');
			const changed = await reader.read();
			const changedText = decodeSseChunk(changed.value);
			expect(changedText).toContain('id: 45');
			await reader.cancel();
			expect(unlistenCalls).toBe(1);
			throw new RollbackOnlyTestTransactionSignal('rollback_ticket_revision_fixtures');
		});
	} catch (error: unknown) {
		if (!(error instanceof RollbackOnlyTestTransactionSignal)) throw error;
	}
});
