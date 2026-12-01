import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { importLegacyTicketPage } from './legacy-ticket-import-page';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';
import { createSourceVlookupResolver } from '../../contracts/src/source-vlookup';

test('replays the committed page when the importer process dies before acknowledging it', async () => {
	const databaseUrl = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	const database = new SQL(databaseUrl);
	const archiveKey = randomBytes(32);
	const stream = 'legacy_migration:' + randomUUID();
	const incident = 'CRASH-' + randomUUID().toUpperCase();
	const legacyTicketId = randomBytes(4).readUInt32BE() % 2_000_000_000 + 1;
	const manifestFingerprint = 'b'.repeat(64);
	const source = { ...Object.fromEntries(legacyTicketArchiveFields.map(([name]) => [name, null])),
		incident, id_ticket: legacyTicketId, needs_validation: 0, is_manual: 0, status: 'CLOSED',
		reported_date: '2026-11-29T10:00:00+07:00', reported_date_dt: '2026-11-29 03:00:00.000000',
		resolve_date: '2026-11-29 04:00:00.000000', customer_segment: 'DCS', customer_type: 'Diamond' };
	let runIdentifier: string | undefined;
	try {
		const [run] = await database`INSERT INTO sync_runs(stream,status) VALUES('legacy_migration','running') RETURNING id`;
		runIdentifier = run.id as string;
		await database`INSERT INTO sync_checkpoints(stream,last_run_id,state) VALUES(${stream},${runIdentifier}::uuid,
			${JSON.stringify({ manifestFingerprint, lastCommittedLegacyTicketId: 0 })}::text::jsonb)`;
		const importPage = {
			stream, runId: runIdentifier, manifestFingerprint, previousId: 0, highWaterId: legacyTicketId,
			sourceRows: [source], workzones: new Map<string, string>(), sourceVlookup: createSourceVlookupResolver([]),
			archiveKey, keyId: 'crash-boundary-test'
		};
		const moduleUrl = new URL('./legacy-ticket-import-page.ts', import.meta.url).href;
		const sourceVlookupModuleUrl = new URL('../../contracts/src/source-vlookup.ts', import.meta.url).href;
		const childSource = `
			import { SQL } from 'bun';
			const { importLegacyTicketPage } = await import(${JSON.stringify(moduleUrl)});
			const { createSourceVlookupResolver } = await import(${JSON.stringify(sourceVlookupModuleUrl)});
			const importPage = JSON.parse(process.env.LEGACY_IMPORT_CRASH_PAGE);
			importPage.archiveKey = Buffer.from(importPage.archiveKey);
			importPage.workzones = new Map();
			importPage.sourceVlookup = createSourceVlookupResolver([]);
			const database = new SQL(process.env.DATABASE_URL);
			await importLegacyTicketPage(database, importPage);
			process.stdout.write('page_committed_before_ack\\n');
			process.kill(process.pid, 'SIGKILL');
		`;
		const child = spawn(process.execPath, ['-e', childSource], {
			stdio: ['ignore', 'pipe', 'pipe'],
			env: { ...process.env, DATABASE_URL: databaseUrl, LEGACY_IMPORT_CRASH_PAGE: JSON.stringify({
				...importPage, archiveKey: [...archiveKey]
			}) }
		});
		let childStandardOutput = '';
		let childStandardError = '';
		child.stdout.setEncoding('utf8').on('data', chunk => { childStandardOutput += chunk; });
		child.stderr.setEncoding('utf8').on('data', chunk => { childStandardError += chunk; });
		const childExit = await new Promise<{ signal: NodeJS.Signals | null }>((resolve, reject) => {
			const timeout = setTimeout(() => {
				child.kill('SIGKILL');
				reject(new Error('crash_test_child_timeout'));
			}, 10_000);
			child.once('error', error => { clearTimeout(timeout); reject(error); });
			child.once('close', (_exitCode, signal) => { clearTimeout(timeout); resolve({ signal }); });
		});
		expect(childStandardOutput).toContain('page_committed_before_ack');
		expect(childExit.signal).toBe('SIGKILL');
		expect(childStandardError).toBe('');
		const replayResult = await importLegacyTicketPage(database, importPage);
		expect(replayResult.replay).toBe(true);
		const [ticket] = await database`SELECT id::text,version FROM tickets WHERE incident=${incident}`;
		const [archive] = await database`SELECT count(*)::int AS count FROM ticket_legacy_archive WHERE run_id=${runIdentifier}::uuid`;
		const [checkpoint] = await database`SELECT state FROM sync_checkpoints WHERE stream=${stream}`;
		expect(ticket.id).toMatch(/^[a-f0-9-]{14}7/);
		expect(ticket.version).toBe('1');
		expect(archive.count).toBe(1);
		expect(checkpoint.state.lastCommittedLegacyTicketId).toBe(legacyTicketId);
	} finally {
		try {
			if (runIdentifier) await database.begin(async transaction => {
				await transaction`DELETE FROM ticket_legacy_archive WHERE run_id=${runIdentifier}::uuid`;
				await transaction`DELETE FROM tickets WHERE incident=${incident}`;
				await transaction`DELETE FROM sync_checkpoints WHERE stream=${stream}`;
				await transaction`DELETE FROM sync_runs WHERE id=${runIdentifier}::uuid`;
			});
		} finally {
			archiveKey.fill(0);
			await database.close();
		}
	}
});
