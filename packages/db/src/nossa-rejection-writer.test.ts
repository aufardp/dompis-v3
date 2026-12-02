import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { writeNossaRejections } from './nossa-rejection-writer';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';

test('stores safe quarantine metadata once and increments rejected only for new rows', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const fingerprint = new Uint8Array(32).fill(7);
	let runId: string | undefined;
	try {
		const [run] = await database`INSERT INTO sync_runs(stream,status) VALUES('open','running') RETURNING id`;
		runId = run.id as string;
		const rejection = { incident: 'REJECT-1', reason: 'invalid_source_field' as const, fingerprint };
		expect(await writeNossaRejections(database, { runId, stream: 'open', rejections: [rejection] })).toEqual({ inserted: 1 });
		expect(await writeNossaRejections(database, { runId, stream: 'open', rejections: [rejection] })).toEqual({ inserted: 0 });
		const [quarantine] = await database`SELECT incident,reason,payload FROM sync_quarantine WHERE run_id=${runId}::uuid`;
		const [counters] = await database`SELECT fetched,rejected FROM sync_runs WHERE id=${runId}::uuid`;
		expect(quarantine).toEqual({ incident: 'REJECT-1', reason: 'invalid_source_field', payload: null });
		expect(counters).toEqual({ fetched: '2', rejected: '1' });
	} finally {
		try {
			if (runId) await database.begin(async (transaction) => {
				await transaction`DELETE FROM sync_quarantine WHERE run_id=${runId}::uuid`;
				await transaction`DELETE FROM sync_runs WHERE id=${runId}::uuid`;
			});
		} finally {
			await database.close();
		}
	}
});

test('rejects oversized or non-digest fingerprints before database access', async () => {
	const fakeDatabase = {} as SQL;
	await expect(writeNossaRejections(fakeDatabase, {
		runId: randomUUID(), stream: 'open', rejections: [{ reason: 'invalid_alias', fingerprint: new Uint8Array(4) }]
	})).rejects.toThrow('invalid_nossa_rejection');
});
