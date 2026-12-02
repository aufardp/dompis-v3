import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeNossaTicketBatch } from './nossa-ticket-writer';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';

test('upserts changed canonical rows atomically, preserves identity, records lifecycle events, and skips exact replay', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const runStream = 'open';
	const incident = `SYNC-${randomUUID().toUpperCase()}`;
	let runId: string | undefined;
	const [revisionBefore] = await database`SELECT revision FROM sync_revision WHERE singleton=true`;
	try {
		const [run] = await database`INSERT INTO sync_runs(stream,status) VALUES(${runStream},'running') RETURNING id`;
		runId = run.id as string;
		const derive = (state: Readonly<Record<string, unknown>>) => ({
			lifecycle: state.status === 'CLOSED' ? 'closed' : 'open',
			operationalBucket: 'kpi_customer', kpiSeg: 'b2c', ruleVersion: 'nossa-v1'
		} as const);
		const first = await writeNossaTicketBatch(database, {
			runId, stream: runStream, sourceEndpoint: 'nossa',
			observations: [{ incident, status: 'BACKEND', fields: { status: 'BACKEND', summary: 'SYNTHETIC SUMMARY' } }],
			derive
		});
		expect(first).toMatchObject({ inserted: 1, updated: 0, unchanged: 0, revisionAdvanced: true });
		const [initial] = await database`SELECT id,version,first_source_seen_at,source_endpoint,summary FROM tickets WHERE incident=${incident}`;

		const second = await writeNossaTicketBatch(database, {
			runId, stream: runStream, sourceEndpoint: 'nossa_closed',
			observations: [{ incident, status: 'CLOSED', fields: { status: 'CLOSED', summary: null } }], derive
		});
		expect(second).toMatchObject({ inserted: 0, updated: 1, unchanged: 0, revisionAdvanced: true });
		const [changed] = await database`SELECT id,version,first_source_seen_at,source_endpoint,source_hash,summary FROM tickets WHERE incident=${incident}`;
		expect(changed.id).toBe(initial.id);
		expect(changed.version).toBe('2');
		expect(changed.first_source_seen_at).toEqual(initial.first_source_seen_at);
		expect(changed.source_endpoint).toBe('nossa_closed');
		expect(changed.summary).toBeNull();

		const replay = await writeNossaTicketBatch(database, {
			runId, stream: runStream, sourceEndpoint: 'nossa_closed',
			observations: [{ incident, status: 'CLOSED', fields: { status: 'CLOSED', summary: null } }], derive
		});
		expect(replay).toMatchObject({ inserted: 0, updated: 0, unchanged: 1, revisionAdvanced: false });
		const [eventCount] = await database`SELECT count(*)::int AS count FROM ticket_status_events WHERE ticket_id=${changed.id}`;
		const [revision] = await database`SELECT revision FROM sync_revision WHERE singleton=true`;
		const [runCounts] = await database`SELECT pages,fetched,inserted,updated,unchanged FROM sync_runs WHERE id=${runId}::uuid`;
		expect(eventCount.count).toBe(2);
		expect(Number(revision.revision)).toBe(2);
		expect(runCounts).toMatchObject({ pages: 3, fetched: '3', inserted: '1', updated: '1', unchanged: '1' });
	} finally {
		try {
			if (runId) await database.begin(async (transaction) => {
				await transaction`DELETE FROM ticket_status_events WHERE ticket_id IN (SELECT id FROM tickets WHERE incident=${incident})`;
				await transaction`DELETE FROM tickets WHERE incident=${incident}`;
				await transaction`DELETE FROM sync_runs WHERE id=${runId}::uuid`;
			});
			if (revisionBefore) await database`UPDATE sync_revision SET revision=${revisionBefore.revision} WHERE singleton=true`;
			else await database`DELETE FROM sync_revision WHERE singleton=true`;
		} finally {
			await database.close();
		}
	}
});
