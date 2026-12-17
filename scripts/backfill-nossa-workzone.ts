import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import { closeSync, fsyncSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import {
	normalizedNossaWorkzoneSql, nossaWorkzoneHierarchyActiveSql, nossaWorkzoneHierarchySql,
	nossaWorkzoneRuleVersion, unmappedNossaWorkzoneFlag
} from '../packages/db/src/nossa-workzone-sql';

type Mode = 'preview' | 'preview_all' | 'apply' | 'rollback';
type Lifecycle = 'open' | 'closed';
type Target = { host: string; socket: string; database: string; port: number };
type Candidate = { id: string; target_id: string; version: string };
type Row = Candidate & { rule_version: string; quality_flags: string[] };
type ApprovedBatch = { target: Target; candidates: Candidate[] };
type Journal = { format: 'nossa-workzone-v1'; target: Target; rows: Row[] };

const maximumBatchSize = 500;
const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const codesSql = `SELECT ${normalizedNossaWorkzoneSql('w.code')} AS code,
	(array_agg(w.id))[1] AS target_id, count(*) AS matches,
	bool_and(${nossaWorkzoneHierarchyActiveSql}) AS active
	${nossaWorkzoneHierarchySql}
	GROUP BY 1`;
const scopeSql = "t.workzone_id IS NULL AND t.first_source_seen_at IS NOT NULL AND t.source_endpoint IN ('nossa','nossa_closed')";
const eligibleSql = `${scopeSql} AND c.code <> '' AND c.matches = 1 AND c.active`;
const candidateJoinSql = `FROM public.tickets t JOIN codes c ON c.code = ${normalizedNossaWorkzoneSql('t.source_workzone')}`;
const candidateSql = `WITH codes AS (${codesSql})
	SELECT t.id, c.target_id, t.version::text, t.rule_version, t.quality_flags
	${candidateJoinSql}
	WHERE ${eligibleSql} AND t.lifecycle = $1
	ORDER BY t.id LIMIT $2`;
const inputRowsSql = 'jsonb_to_recordset($1::jsonb) AS j(id uuid, target_id uuid, version bigint, rule_version text, quality_flags text[])';

function options(args: readonly string[]) {
	const mode = args[0] ?? 'preview';
	if (mode !== 'preview' && mode !== 'apply' && mode !== 'rollback' &&
		mode !== 'run' && mode !== 'run-all') throw new Error('invalid_mode');
	const entries = new Map<string, string>();
	for (const arg of args.slice(1)) {
		const match = /^--(lifecycle|limit|token|journal)=(.+)$/.exec(arg);
		if (!match || entries.has(match[1]!)) throw new Error('invalid_argument');
		entries.set(match[1]!, match[2]!);
	}
	const lifecycle = entries.get('lifecycle') ?? 'open';
	const limit = Number(entries.get('limit') ?? 250);
	const journal = entries.get('journal');
	const token = entries.get('token');
	if ((lifecycle !== 'open' && lifecycle !== 'closed') || !Number.isSafeInteger(limit) ||
		limit < 1 || limit > maximumBatchSize ||
		((mode === 'preview' || mode === 'run') && (journal !== undefined || token !== undefined)) ||
		(mode === 'run-all' && (entries.has('lifecycle') || journal !== undefined || token !== undefined)) ||
		(mode === 'apply' && (!journal || !token || !/^[\da-f]{64}$/.test(token))) ||
		(mode === 'rollback' && (!journal || entries.size !== 1))) throw new Error('invalid_options');
	return { mode, lifecycle, limit, journal, token } as const;
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isJournal(value: unknown): value is Journal {
	if (!isObject(value) || value.format !== 'nossa-workzone-v1' || !isObject(value.target) ||
		!Array.isArray(value.rows) || value.rows.length < 1 || value.rows.length > maximumBatchSize) return false;
	return value.rows.every(row => isObject(row) && typeof row.id === 'string' && uuidPattern.test(row.id) &&
		typeof row.target_id === 'string' && uuidPattern.test(row.target_id) &&
		typeof row.version === 'string' && /^[1-9]\d{0,18}$/.test(row.version) &&
		typeof row.rule_version === 'string' && Array.isArray(row.quality_flags) &&
		row.quality_flags.every(flag => typeof flag === 'string')) &&
		new Set(value.rows.map(row => row.id)).size === value.rows.length;
}

function saveJournal(path: string, journal: Journal): void {
	const file = openSync(path, 'wx', 0o600);
	try {
		writeFileSync(file, JSON.stringify(journal) + '\n');
		fsyncSync(file);
	} finally {
		closeSync(file);
	}
}

function digest(target: Target, lifecycle: Lifecycle, rows: Row[]): string {
	return createHash('sha256').update(JSON.stringify({ target, lifecycle, rows })).digest('hex');
}

async function execute(mode: Mode, args: ReturnType<typeof options>, approved?: ApprovedBatch) {
	const dsn = Bun.env.NOSSA_WORKZONE_BACKFILL_DATABASE_URL;
	if (!dsn) throw new Error('database_url_missing');
	const url = new URL(dsn);
	const socket = url.searchParams.get('host');
	const expected = decodeURIComponent(url.pathname.slice(1));
	if (url.protocol !== 'postgresql:' || url.hostname !== 'localhost' || !socket?.startsWith('/') ||
		socket.startsWith('//') || socket.includes(',') || url.searchParams.getAll('host').length !== 1 ||
		url.searchParams.has('hostaddr') || !/^dompis_v3(?:_test_[a-z0-9_]+)?$/.test(expected)) {
		throw new Error('database_target_rejected');
	}
	const database = new SQL({ url: dsn, max: 1, connectionTimeout: 5 });
	try {
		return await database.begin(async tx => {
			if (mode === 'preview' || mode === 'preview_all') {
				await tx`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
			}
			await tx`SET LOCAL lock_timeout = '2s'`;
			await tx`SET LOCAL statement_timeout = '30s'`;
			const [identity] = await tx`SELECT current_database() AS database, inet_server_addr() IS NULL AS local,
				current_setting('port')::int AS port`;
			if (identity?.database !== expected || identity.local !== true) throw new Error('database_identity_rejected');
			const target: Target = { host: hostname(), socket, database: expected, port: Number(identity.port) };

			if (mode === 'preview' || mode === 'preview_all') {
				const counts = await tx.unsafe(`WITH codes AS (${codesSql}), classified AS (
					SELECT t.lifecycle, CASE WHEN nullif(${normalizedNossaWorkzoneSql('t.source_workzone')}, '') IS NULL THEN 'missing_code'
						WHEN c.matches IS NULL THEN 'unknown_code' WHEN c.matches > 1 THEN 'ambiguous'
						WHEN NOT c.active THEN 'inactive' ELSE 'eligible' END AS outcome
					FROM public.tickets t LEFT JOIN codes c ON c.code = ${normalizedNossaWorkzoneSql('t.source_workzone')}
					WHERE ${scopeSql} AND t.lifecycle IN ('open','closed')
				)
				SELECT lifecycle, outcome, count(*)::text AS tickets FROM classified GROUP BY 1, 2 ORDER BY 1, 2`);
				if (mode === 'preview_all') {
					const candidates = await tx.unsafe<Candidate[]>(`WITH codes AS (${codesSql})
						SELECT t.id, c.target_id, t.version::text
						${candidateJoinSql}
						WHERE ${eligibleSql} AND t.lifecycle IN ('open','closed')
						ORDER BY CASE t.lifecycle WHEN 'open' THEN 0 ELSE 1 END, t.id`);
					return { mode, database: expected, counts, target, candidates };
				}
				const rows = await tx.unsafe<Row[]>(candidateSql, [args.lifecycle, args.limit]);
				return { mode, database: expected, counts, lifecycle: args.lifecycle, batchSize: rows.length,
					token: rows.length ? digest(target, args.lifecycle, rows) : null };
			}

			const [lock] = await tx`SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
			if (!lock?.acquired) throw new Error('ticket_writer_busy');
			if (!args.journal) throw new Error('journal_path_missing');

			let changed: { id: string }[];
			if (mode === 'apply') {
				// Freeze edits to the hierarchy only for this bounded transaction.
				await tx`LOCK TABLE public.areas, public.regions, public.branches, public.service_areas, public.workzones IN SHARE MODE`;
				let rows: Row[];
				if (approved) {
					if (JSON.stringify(target) !== JSON.stringify(approved.target)) throw new Error('database_identity_rejected');
					rows = await tx.unsafe<Row[]>(`WITH codes AS (${codesSql})
						SELECT t.id, c.target_id, t.version::text, t.rule_version, t.quality_flags
						${candidateJoinSql}
						JOIN jsonb_to_recordset($1::jsonb) AS approved(id uuid, target_id uuid, version bigint)
							ON approved.id = t.id AND approved.target_id = c.target_id AND approved.version = t.version
						WHERE ${eligibleSql} AND t.lifecycle IN ('open','closed')
						ORDER BY t.id FOR UPDATE OF t`, [approved.candidates]);
					if (rows.length === 0) return { mode, database: expected, updated: 0 };
				} else {
					rows = await tx.unsafe<Row[]>(`${candidateSql} FOR UPDATE OF t`, [args.lifecycle, args.limit]);
					if (!rows.length || digest(target, args.lifecycle, rows) !== args.token) throw new Error('preview_changed');
				}
				saveJournal(args.journal, { format: 'nossa-workzone-v1', target, rows });
				changed = await tx.unsafe<{ id: string }[]>(`UPDATE public.tickets t SET
					workzone_id = j.target_id,
					quality_flags = array_remove(t.quality_flags, $2),
					rule_version = CASE WHEN right(t.rule_version, length($3)) = $3 THEN t.rule_version
						ELSE t.rule_version || $3 END,
					version = t.version + 1, updated_at = transaction_timestamp()
					FROM ${inputRowsSql} WHERE t.id = j.id AND t.version = j.version
						AND t.workzone_id IS NULL RETURNING t.id`,
					[rows, unmappedNossaWorkzoneFlag, `+${nossaWorkzoneRuleVersion}`]);
				if (changed.length !== rows.length) throw new Error('apply_count_mismatch');
			} else {
				const journal: unknown = JSON.parse(readFileSync(args.journal, 'utf8'));
				if (!isJournal(journal) || JSON.stringify(journal.target) !== JSON.stringify(target)) {
					throw new Error('journal_target_rejected');
				}
				changed = await tx.unsafe<{ id: string }[]>(`UPDATE public.tickets t SET
					workzone_id = NULL, quality_flags = j.quality_flags, rule_version = j.rule_version,
					version = t.version + 1, updated_at = transaction_timestamp()
					FROM ${inputRowsSql} WHERE t.id = j.id AND t.version = j.version + 1
						AND t.workzone_id = j.target_id RETURNING t.id`, [journal.rows]);
				if (changed.length !== journal.rows.length) throw new Error('rollback_conflict');
			}

			const [revision] = await tx`UPDATE public.sync_revision SET revision = revision + 1,
				updated_at = transaction_timestamp() WHERE singleton = true RETURNING revision`;
			if (!revision) throw new Error('sync_revision_missing');
			await tx`SELECT pg_notify('tickets_changed', ${String(revision.revision)})`;
			return { mode, database: expected, updated: changed.length, revision: String(revision.revision) };
		});
	} finally {
		await database.close();
	}
}

function print(result: object): void {
	console.log(JSON.stringify(result, null, 2));
}

function requireTerminal(): void {
	if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('interactive_terminal_required');
}

async function confirm(question: string): Promise<boolean> {
	const terminal = createInterface({ input: process.stdin, output: process.stdout });
	try {
		const answer = await terminal.question(`${question} [y/N] `);
		return answer.trim().toLowerCase() === 'y';
	} finally {
		terminal.close();
	}
}

function createJournalDirectory(): string {
	const journalParent = Bun.env.NOSSA_WORKZONE_BACKFILL_JOURNAL_ROOT ?? homedir();
	return mkdtempSync(join(journalParent, '.dompis-workzone-backfill-'));
}

async function runInteractive(args: ReturnType<typeof options>): Promise<void> {
	requireTerminal();
	const preview = await execute('preview', args);
	if (preview.mode !== 'preview') throw new Error('backfill_preview_missing');
	const { token, ...summary } = preview;
	print(summary);
	if (token === null) return;

	if (!await confirm(`Terapkan batch ${preview.batchSize} tiket ${args.lifecycle} di ${preview.database}?`)) {
		print({ mode: 'cancelled', updated: 0 });
		return;
	}

	const journal = join(createJournalDirectory(), 'journal.json');
	// Display the path before apply so the operator can recover it if the process stops.
	print({ journal });
	print(await execute('apply', { ...args, token, journal }));
}

async function applyApprovedBatch(args: ReturnType<typeof options>, approved: ApprovedBatch, journal: string) {
	for (let attempt = 0; ; attempt++) {
		try {
			const result = await execute('apply', { ...args, journal }, approved);
			if (result.mode !== 'apply') throw new Error('backfill_apply_missing');
			return result;
		} catch (error) {
			if (!(error instanceof Error) || error.message !== 'ticket_writer_busy' || attempt >= 9) throw error;
			await Bun.sleep(250);
		}
	}
}

async function runAll(args: ReturnType<typeof options>): Promise<void> {
	requireTerminal();
	const preview = await execute('preview_all', args);
	if (preview.mode !== 'preview_all') throw new Error('backfill_preview_missing');
	const { database, counts, candidates, target } = preview;
	const batches = Math.ceil(candidates.length / args.limit);
	print({ mode: 'preview_all', database, counts, eligible: candidates.length, batchSize: args.limit, batches });
	if (batches === 0) return;
	if (!await confirm(`Terapkan backfill untuk ${candidates.length} kandidat open dan closed di ${database} dalam ${batches} batch?`)) {
		print({ mode: 'cancelled', updated: 0 });
		return;
	}

	const journalDirectory = createJournalDirectory();
	print({ journalDirectory });
	let updated = 0;
	let skipped = 0;
	for (let index = 0; index < batches; index++) {
		const batch = index + 1;
		const planned = candidates.slice(index * args.limit, batch * args.limit);
		const journal = join(journalDirectory, `batch-${String(batch).padStart(6, '0')}.json`);
		try {
			const result = await applyApprovedBatch(args, { target, candidates: planned }, journal);
			updated += result.updated;
			skipped += planned.length - result.updated;
			print({ batch, batches, updated: result.updated, skipped: planned.length - result.updated, totalUpdated: updated });
		} catch (error) {
			print({ mode: 'stopped', batch, batches, updated, skipped, journalDirectory, attemptedJournal: journal });
			throw error;
		}
		if (batch < batches) await Bun.sleep(100);
	}
	print({ mode: 'complete', eligible: candidates.length, updated, skipped, journalDirectory });
}

try {
	const args = options(process.argv.slice(2));
	if (args.mode === 'run') await runInteractive(args);
	else if (args.mode === 'run-all') await runAll(args);
	else print(await execute(args.mode, args));
} catch (error) {
	// Driver details can contain connection or query values. Emit only a fixed error code.
	const message = error instanceof Error ? error.message : '';
	const rejected = /^[a-z][a-z_]{2,48}$/.test(message);
	console.error(JSON.stringify({ error: rejected ? message : 'workzone_backfill_failed' }));
	process.exitCode = 1;
}
