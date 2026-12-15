import { SQL } from 'bun';
import { drizzle } from 'drizzle-orm/bun-sql';
import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';
import { getTicketSyncHealth } from './tickets';
import * as schema from './schema';

class RollbackFixture extends Error {}

test('sync health returns the latest run and latest successful timestamp per stream', async () => {
	const databaseUrl = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	const client = new SQL(databaseUrl, { max: 1 });
	const database = drizzle({ client, schema });
	const now = new Date('2099-01-01T00:00:00.000Z');
	const openSuccess = new Date(now.getTime() - 10_000);
	const closedSuccess = new Date(now.getTime() - 5_000);
	try {
		await database.transaction(async (transaction) => {
			await transaction.insert(schema.syncRuns).values([
				{ stream: 'open', status: 'succeeded', startedAt: openSuccess, finishedAt: openSuccess },
				{ stream: 'open', status: 'partial', startedAt: now, finishedAt: now },
				{ stream: 'closed', status: 'succeeded', startedAt: closedSuccess, finishedAt: closedSuccess }
			]);
			const health = await getTicketSyncHealth(transaction, false);
			expect(health.resources.nossa).toMatchObject({
				status: 'partial',
				startedAt: now.toISOString(),
				lastSuccessfulAt: openSuccess.toISOString()
			});
			expect(health.resources.nossa_closed).toMatchObject({
				status: 'succeeded',
				startedAt: closedSuccess.toISOString(),
				lastSuccessfulAt: closedSuccess.toISOString()
			});
			throw new RollbackFixture();
		});
	} catch (error) {
		if (!(error instanceof RollbackFixture)) throw error;
	} finally {
		await client.close();
	}
});
