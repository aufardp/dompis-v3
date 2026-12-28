import { SQL } from 'bun';
import { closeSync, chmodSync, fsyncSync, mkdtempSync, openSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import {
	classifyOperationalBucket, resolveNossaClassificationCategory,
	type OperationalBucket
} from '../packages/contracts/src';
import { operationalBucketRuleVersion } from '../packages/contracts/src/operational-bucket';

type Mode = 'preview' | 'run-all' | 'rollback';
type Cohort = 'channel-28' | 'top-olo' | 'all-unknown' | 'all-unknown-open' | 'all-unknown-closed';
type DatabaseTarget = { host: string; socket: string; database: string; port: number };
type TicketRow = {
	id: string;
	version: string;
	lifecycle: 'open' | 'closed';
	rule_version: string;
	operational_bucket: string;
	source_ticket: string | null;
	channel: string | null;
	classification_flag: string | null;
	classification_path: string | null;
	jenis_tiket_1: string | null;
	jenis_tiket_2: string | null;
	sqm_update_reason: string | null;
	symptom: string | null;
};
type JournalRow = {
	id: string;
	version: string;
	previous_bucket: OperationalBucket;
	previous_rule_version: string;
	applied_bucket: OperationalBucket;
	applied_rule_version: string;
};
type Journal = { format: 'operational-bucket-backfill-v1'; target: DatabaseTarget; rows: JournalRow[] };
type Preview = {
	mode: 'preview';
	cohort: Cohort;
	database: string;
	candidateTickets: number;
	actionableTickets: number;
	skippedByPrecedence: number;
	remainsUnknown: number;
	wouldChangeBucket: number;
	wouldUpdateRuleVersionOnly: number;
	wouldUpdateTotal: number;
	transitions: Record<string, number>;
	lifecycleTransitions: Record<string, number>;
	highWaterId: string | null;
};

const defaultBatchSize = 1000;
const maximumBatchSize = 2500;
const OPERATIONAL_BUCKET_RULE_VERSION = 'operational-bucket-v9';
const scanSelectSql = `SELECT t.id::text, t.version::text, t.lifecycle, t.rule_version, t.operational_bucket,
	t.source_ticket, t.channel, t.classification_flag, t.classification_path,
	t.jenis_tiket_1, t.jenis_tiket_2, t.sqm_update_reason, t.symptom
	FROM public.tickets t
	WHERE ($1::uuid IS NULL OR t.id > $1::uuid) AND t.id <= $2::uuid
	AND `;
const cohortPredicates: Record<Cohort, string> = {
	'channel-28': `upper(btrim(coalesce(t.source_ticket, ''))) = 'PROACTIVE'
		AND btrim(coalesce(t.channel, '')) = '28'
		AND upper(btrim(coalesce(t.jenis_tiket_1, ''))) IN ('SQM', 'SQM-CCAN', 'UNSPEC', 'UNSPEC B2B')`,
	'top-olo': `t.operational_bucket = 'unknown'
		AND upper(btrim(coalesce(t.source_ticket, ''))) = 'CUSTOMER'
		AND upper(btrim(coalesce(t.jenis_tiket_1, ''))) = 'TOP OLO'`,
	'all-unknown': `t.operational_bucket = 'unknown'`,
	'all-unknown-open': `t.operational_bucket = 'unknown' AND t.lifecycle = 'open'`,
	'all-unknown-closed': `t.operational_bucket = 'unknown' AND t.lifecycle = 'closed'`
};
const updateInputSql = `jsonb_to_recordset($1::jsonb) AS j(
	id uuid, version bigint, previous_bucket text, previous_rule_version text,
	applied_bucket text, applied_rule_version text)`;

function parseOptions(args: readonly string[]) {
	const mode = args[0] ?? 'preview';
	if (mode !== 'preview' && mode !== 'run-all' && mode !== 'rollback') throw new Error('invalid_mode');
	const entries = new Map<string, string>();
	for (const arg of args.slice(1)) {
		const match = /^--(limit|journal-directory|cohort)=(.+)$/.exec(arg);
		if (!match || entries.has(match[1]!)) throw new Error('invalid_argument');
		entries.set(match[1]!, match[2]!);
	}
	const limit = Number(entries.get('limit') ?? defaultBatchSize);
	const journalDirectory = entries.get('journal-directory');
	const cohort = entries.get('cohort') ?? 'channel-28';
	if (!Object.hasOwn(cohortPredicates, cohort)) throw new Error('invalid_cohort');
	if (!Number.isSafeInteger(limit) || limit < 1 || limit > maximumBatchSize ||
		(mode !== 'rollback' && journalDirectory !== undefined) || (mode === 'rollback' && entries.has('cohort')) ||
		(mode === 'rollback' && (!journalDirectory || entries.has('limit')))) throw new Error('invalid_options');
	return { mode, limit, journalDirectory, cohort } as const;
}

function isOperationalBucket(value: unknown): value is OperationalBucket {
	return value === 'kpi_customer' || value === 'kpi_proactive' || value === 'non_kpi_unspec' ||
		value === 'non_technical' || value === 'sqm_update' || value === 'obsolete' || value === 'unknown' || value === 'gamas';
}

function isAllUnknownCohort(cohort: Cohort): boolean {
	return cohort === 'all-unknown' || cohort === 'all-unknown-open' || cohort === 'all-unknown-closed';
}

function nextRuleVersion(current: string, bucketChanged: boolean, cohort: Cohort, bucket: OperationalBucket, typeOne: string | null, channel: string | null, sourceTicket: string | null): string {
	if (isAllUnknownCohort(cohort)) {
		const ruleVersion = operationalBucketRuleVersion(bucket, typeOne, channel, sourceTicket);
		if (current.includes(`${ruleVersion}-backfill`)) return current;
		if (/operational-bucket-v\d+/.test(current)) return current.replace(/operational-bucket-v\d+/g, ruleVersion);
		return bucketChanged ? `${current}+${ruleVersion}-backfill` : current;
	}
	if (cohort === 'top-olo' || cohort === 'channel-28') {
		const ruleVersion = operationalBucketRuleVersion(bucket, typeOne, channel, sourceTicket);
		if (current.includes(`${ruleVersion}-backfill`)) return current;
		if (/operational-bucket-v\d+/.test(current)) return current.replace(/operational-bucket-v\d+/g, ruleVersion);
		return bucketChanged ? `${current}+${ruleVersion}-backfill` : current;
	}
	if (current.includes(`${OPERATIONAL_BUCKET_RULE_VERSION}-backfill`)) return current;
	if (/operational-bucket-v\d+/.test(current)) {
		return current.replace(/operational-bucket-v\d+/g, OPERATIONAL_BUCKET_RULE_VERSION);
	}
	return bucketChanged ? `${current}+${OPERATIONAL_BUCKET_RULE_VERSION}-backfill` : current;
}

function project(row: TicketRow): { bucket: OperationalBucket } {
	if (!isOperationalBucket(row.operational_bucket) || typeof row.rule_version !== 'string' ||
		typeof row.id !== 'string' || !/^\d+$/.test(row.version)) throw new Error('ticket_row_invalid');
	const bucket = classifyOperationalBucket({
		sourceTicket: row.source_ticket,
		channel: row.channel,
		classificationFlag: resolveNossaClassificationCategory(row.classification_flag, row.symptom),
		classificationPath: row.classification_path,
		ticketTypeOne: row.jenis_tiket_1,
		ticketTypeTwo: row.jenis_tiket_2,
		sqmUpdateReason: row.sqm_update_reason
	});
	return { bucket };
}

function isCohortTarget(row: TicketRow, cohort: Cohort): boolean {
	const source = row.source_ticket?.trim().toUpperCase();
	const typeOne = row.jenis_tiket_1?.trim().toUpperCase();
	const technical = resolveNossaClassificationCategory(row.classification_flag, row.symptom) === 'TECHNICAL';
	if (isAllUnknownCohort(cohort)) return row.operational_bucket === 'unknown' &&
		(cohort === 'all-unknown' || (cohort === 'all-unknown-open' && row.lifecycle === 'open') ||
			(cohort === 'all-unknown-closed' && row.lifecycle === 'closed'));
	if (cohort === 'top-olo') return row.operational_bucket === 'unknown' && source === 'CUSTOMER' && typeOne === 'TOP OLO' && technical;
	return source === 'PROACTIVE' && row.channel?.trim() === '28' &&
		['SQM', 'SQM-CCAN', 'UNSPEC', 'UNSPEC B2B'].includes(typeOne ?? '') && technical;
}

function expectedCohortBucket(row: TicketRow, cohort: Cohort): OperationalBucket {
	if (cohort === 'top-olo') return 'kpi_customer';
	const typeOne = row.jenis_tiket_1?.trim().toUpperCase();
	return typeOne === 'SQM' || typeOne === 'SQM-CCAN' ? 'kpi_proactive' : 'non_kpi_unspec';
}

function parseTarget(): { database: SQL; target: Omit<DatabaseTarget, 'port'> } {
	const dsn = Bun.env.NOSSA_BUCKET_BACKFILL_DATABASE_URL;
	if (!dsn) throw new Error('database_url_missing');
	const url = new URL(dsn);
	const socket = url.searchParams.get('host');
	const expectedDatabase = decodeURIComponent(url.pathname.slice(1));
	if (url.protocol !== 'postgresql:' || url.hostname !== 'localhost' || !socket?.startsWith('/') ||
		socket.startsWith('//') || socket.includes(',') || url.searchParams.getAll('host').length !== 1 ||
		url.searchParams.has('hostaddr') || !/^dompis_v3(?:_test_[a-z0-9_]+)?$/.test(expectedDatabase)) {
		throw new Error('database_target_rejected');
	}
	return {
		database: new SQL({ url: dsn, max: 1, connectionTimeout: 5 }),
		target: { host: hostname(), socket, database: expectedDatabase }
	};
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

function createJournalDirectory(): string {
	const parent = Bun.env.NOSSA_BUCKET_BACKFILL_JOURNAL_ROOT ?? homedir();
	const directory = mkdtempSync(join(parent, '.dompis-bucket-backfill-'));
	chmodSync(directory, 0o700);
	return directory;
}

function requireTerminal(): void {
	if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('interactive_terminal_required');
}

async function confirm(question: string): Promise<boolean> {
	const terminal = createInterface({ input: process.stdin, output: process.stdout });
	try {
		return (await terminal.question(`${question} [y/N] `)).trim().toLowerCase() === 'y';
	} finally {
		terminal.close();
	}
}

async function readPage(tx: SQL, cohort: Cohort, cursor: string | null, highWaterId: string, limit: number, lockRows: boolean): Promise<TicketRow[]> {
	const scanSql = `${scanSelectSql}${cohortPredicates[cohort]} ORDER BY t.id LIMIT $3`;
	const query = lockRows ? `${scanSql} FOR UPDATE OF t` : scanSql;
	return await tx.unsafe<TicketRow[]>(query, [cursor, highWaterId, limit]);
}

async function createPreview(database: SQL, target: Omit<DatabaseTarget, 'port'>, cohort: Cohort, limit: number): Promise<Preview> {
	return await database.begin(async (tx) => {
		await tx`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
		await tx`SET LOCAL lock_timeout = '2s'`;
		await tx`SET LOCAL statement_timeout = '60s'`;
		const [identity] = await tx`SELECT current_database() AS database, inet_server_addr() IS NULL AS local,
			current_setting('port')::int AS port`;
		if (identity?.database !== target.database || identity.local !== true) throw new Error('database_identity_rejected');
		const [maximum] = await tx`SELECT id::text AS high_water_id FROM public.tickets ORDER BY id DESC LIMIT 1`;
		const highWaterId = typeof maximum?.high_water_id === 'string' ? maximum.high_water_id : null;
		if (!highWaterId) return {
			mode: 'preview', cohort, database: target.database, candidateTickets: 0, actionableTickets: 0,
			skippedByPrecedence: 0, remainsUnknown: 0, wouldChangeBucket: 0,
			wouldUpdateRuleVersionOnly: 0, wouldUpdateTotal: 0, transitions: {}, lifecycleTransitions: {}, highWaterId: null
		};
		let cursor: string | null = null;
		let candidateTickets = 0;
		let actionableTickets = 0;
		let skippedByPrecedence = 0;
		let remainsUnknown = 0;
		let wouldChangeBucket = 0;
		let wouldUpdateRuleVersionOnly = 0;
		const transitions: Record<string, number> = {};
		const lifecycleTransitions: Record<string, number> = {};
		for (;;) {
			const rows = await readPage(tx, cohort, cursor, highWaterId, limit, false);
			if (!rows.length) break;
			for (const row of rows) {
				if (!isCohortTarget(row, cohort)) continue;
				candidateTickets++;
				const projection = project(row);
				if (isAllUnknownCohort(cohort) && projection.bucket === 'unknown') {
					remainsUnknown++;
					continue;
				}
				if (!isAllUnknownCohort(cohort) && projection.bucket !== expectedCohortBucket(row, cohort)) {
					skippedByPrecedence++;
					continue;
				}
				actionableTickets++;
				const bucketChanged = projection.bucket !== row.operational_bucket;
				const ruleChanged = nextRuleVersion(row.rule_version, true, cohort, projection.bucket, row.jenis_tiket_1, row.channel, row.source_ticket) !== row.rule_version;
				if (bucketChanged) {
					wouldChangeBucket++;
					const transition = `${row.operational_bucket}->${projection.bucket}`;
					transitions[transition] = (transitions[transition] ?? 0) + 1;
					const lifecycleTransition = `${row.lifecycle}:${transition}`;
					lifecycleTransitions[lifecycleTransition] = (lifecycleTransitions[lifecycleTransition] ?? 0) + 1;
				} else if (ruleChanged) wouldUpdateRuleVersionOnly++;
			}
			cursor = rows.at(-1)!.id;
		}
		return {
			mode: 'preview', cohort, database: target.database, candidateTickets, actionableTickets,
			skippedByPrecedence, remainsUnknown, wouldChangeBucket,
			wouldUpdateRuleVersionOnly, wouldUpdateTotal: wouldChangeBucket + wouldUpdateRuleVersionOnly,
			transitions: Object.fromEntries(Object.entries(transitions).sort(([left], [right]) => left.localeCompare(right))),
			lifecycleTransitions: Object.fromEntries(Object.entries(lifecycleTransitions).sort(([left], [right]) => left.localeCompare(right))),
			highWaterId
		};
	});
}

function publicPreview(preview: Preview): Omit<Preview, 'highWaterId'> {
	const { highWaterId, ...summary } = preview;
	void highWaterId;
	return summary;
}

function isJournal(value: unknown): value is Journal {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const candidate = value as Record<string, unknown>;
	if (candidate.format !== 'operational-bucket-backfill-v1' || typeof candidate.target !== 'object' ||
		candidate.target === null || !Array.isArray(candidate.rows) || candidate.rows.length < 1 ||
		candidate.rows.length > maximumBatchSize) return false;
	const target = candidate.target as Record<string, unknown>;
	if (typeof target.database !== 'string' || typeof target.socket !== 'string' || typeof target.host !== 'string' ||
		typeof target.port !== 'number') return false;
	return candidate.rows.every((value) => {
		if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
		const row = value as Record<string, unknown>;
		return typeof row.id === 'string' && /^[\da-f-]{36}$/i.test(row.id) &&
			typeof row.version === 'string' && /^\d+$/.test(row.version) &&
			isOperationalBucket(row.previous_bucket) && typeof row.previous_rule_version === 'string' &&
			isOperationalBucket(row.applied_bucket) && typeof row.applied_rule_version === 'string';
	});
}

async function bumpRevision(tx: SQL): Promise<void> {
	const [revision] = await tx`UPDATE public.sync_revision SET revision = revision + 1,
		updated_at = transaction_timestamp() WHERE singleton = true RETURNING revision`;
	if (!revision) throw new Error('sync_revision_missing');
	await tx`SELECT pg_notify('tickets_changed', ${String(revision.revision)})`;
}

async function runAll(database: SQL, targetBase: Omit<DatabaseTarget, 'port'>, cohort: Cohort, limit: number): Promise<void> {
	requireTerminal();
	const [identity] = await database`SELECT current_database() AS database, inet_server_addr() IS NULL AS local,
		current_setting('port')::int AS port`;
	if (identity?.database !== targetBase.database || identity.local !== true) throw new Error('database_identity_rejected');
	const target: DatabaseTarget = { ...targetBase, port: Number(identity.port) };
	let sessionLockHeld = false;
	if (!isAllUnknownCohort(cohort)) {
		const [lock] = await database`SELECT pg_try_advisory_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
		if (lock?.acquired !== true) throw new Error('ticket_writer_busy');
		sessionLockHeld = true;
	}
	try {
		const preview = await createPreview(database, targetBase, cohort, Math.max(limit, 2500));
		const { highWaterId, ...summary } = preview;
		console.log(JSON.stringify({ ...summary, batchSize: limit,
			writerLock: isAllUnknownCohort(cohort) ? 'per-batch' : 'held' }, null, 2));
		if (preview.wouldUpdateTotal === 0 || highWaterId === null) return;
		const description = cohort === 'top-olo'
			? 'TOP OLO Customer teknis yang saat ini unknown'
			: isAllUnknownCohort(cohort)
				? `tiket unknown yang bisa diklasifikasikan${cohort === 'all-unknown-open' ? ' dan lifecycle Open' : cohort === 'all-unknown-closed' ? ' dan lifecycle Closed' : ''}`
				: 'bucket channel 28 sesuai jenis tiket';
		if (!await confirm(`Terapkan ${description} pada maksimal ${preview.actionableTickets} tiket di ${target.database}?`)) {
			console.log(JSON.stringify({ mode: 'cancelled', updated: 0 }));
			return;
		}

		const journalDirectory = createJournalDirectory();
		console.log(JSON.stringify({ journalDirectory }));
		let cursor: string | null = null;
		let batchNumber = 0;
		let scanned = 0;
		let eligibleScanned = 0;
		let remainsUnknown = 0;
		let updated = 0;
		let bucketChanges = 0;
		for (;;) {
			const result = await database.begin(async (tx) => {
				await tx`SET LOCAL lock_timeout = '3s'`;
				await tx`SET LOCAL statement_timeout = '60s'`;
				if (isAllUnknownCohort(cohort)) {
					await tx`SELECT pg_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0))`;
				}
				const rows = await readPage(tx, cohort, cursor, highWaterId, limit, true);
				if (!rows.length) return { cursor, scanned: 0, eligible: 0, unresolved: 0, updated: 0, bucketChanges: 0 };
				const journalRows: JournalRow[] = [];
				let eligible = 0;
				let unresolved = 0;
				for (const row of rows) {
					if (!isCohortTarget(row, cohort)) continue;
					const projection = project(row);
					if (isAllUnknownCohort(cohort) && projection.bucket === 'unknown') { unresolved++; continue; }
					if (!isAllUnknownCohort(cohort) && projection.bucket !== expectedCohortBucket(row, cohort)) continue;
					eligible++;
					const appliedRuleVersion = nextRuleVersion(row.rule_version, true, cohort, projection.bucket, row.jenis_tiket_1, row.channel, row.source_ticket);
					if (projection.bucket === row.operational_bucket && appliedRuleVersion === row.rule_version) continue;
					if (!isOperationalBucket(row.operational_bucket)) throw new Error('ticket_row_invalid');
					journalRows.push({
						id: row.id, version: row.version, previous_bucket: row.operational_bucket,
						previous_rule_version: row.rule_version, applied_bucket: projection.bucket,
						applied_rule_version: appliedRuleVersion
					});
				}
				if (journalRows.length) {
					batchNumber++;
					const path = join(journalDirectory, `batch-${String(batchNumber).padStart(7, '0')}.json`);
					saveJournal(path, { format: 'operational-bucket-backfill-v1', target, rows: journalRows });
					const changed = await tx.unsafe<{ id: string }[]>(`UPDATE public.tickets t SET
						operational_bucket = j.applied_bucket, rule_version = j.applied_rule_version,
						version = t.version + 1, updated_at = transaction_timestamp()
						FROM ${updateInputSql}
						WHERE t.id = j.id AND t.version = j.version
							AND t.operational_bucket = j.previous_bucket AND t.rule_version = j.previous_rule_version
						RETURNING t.id`, [journalRows]);
					if (changed.length !== journalRows.length) throw new Error('backfill_update_conflict');
					await bumpRevision(tx);
				}
				return {
					cursor: rows.at(-1)!.id, scanned: rows.length, eligible, unresolved, updated: journalRows.length,
					bucketChanges: journalRows.filter((row) => row.previous_bucket !== row.applied_bucket).length
				};
			});
			if (result.scanned === 0) break;
			cursor = result.cursor;
			scanned += result.scanned;
			eligibleScanned += result.eligible;
			remainsUnknown += result.unresolved;
			updated += result.updated;
			bucketChanges += result.bucketChanges;
			if (batchNumber > 0 && batchNumber % 20 === 0) {
				console.log(JSON.stringify({ mode: 'progress', cohort, scannedCandidates: scanned, actionableScanned: eligibleScanned,
					actionableTotal: preview.actionableTickets, remainsUnknown, updated, bucketChanges }));
			}
		}
		console.log(JSON.stringify({ mode: 'complete', cohort, scannedCandidates: scanned, actionableScanned: eligibleScanned,
			actionableTotal: preview.actionableTickets, skippedByPrecedence: preview.skippedByPrecedence,
			remainsUnknown, updated, bucketChanges, unchanged: eligibleScanned - updated, journalBatches: batchNumber, journalDirectory }));
	} finally {
		if (sessionLockHeld) await database`SELECT pg_advisory_unlock(hashtextextended('dompis-ticket-writer',0))`;
	}
}

async function rollback(database: SQL, targetBase: Omit<DatabaseTarget, 'port'>, directory: string): Promise<void> {
	requireTerminal();
	const [identity] = await database`SELECT current_database() AS database, inet_server_addr() IS NULL AS local,
		current_setting('port')::int AS port`;
	if (identity?.database !== targetBase.database || identity.local !== true) throw new Error('database_identity_rejected');
	const target: DatabaseTarget = { ...targetBase, port: Number(identity.port) };
	const files = readdirSync(directory).filter((name) => /^batch-\d{7}\.json$/.test(name)).sort().reverse();
	if (!files.length) throw new Error('journal_directory_empty');
	const [lock] = await database`SELECT pg_try_advisory_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
	if (lock?.acquired !== true) throw new Error('ticket_writer_busy');
	try {
		let restored = 0;
		let alreadyOriginal = 0;
		for (const file of files) {
			const parsed: unknown = JSON.parse(readFileSync(join(directory, file), 'utf8'));
			if (!isJournal(parsed) || JSON.stringify(parsed.target) !== JSON.stringify(target)) throw new Error('journal_target_rejected');
			const result = await database.begin(async (tx) => {
				await tx`SET LOCAL lock_timeout = '3s'`;
				await tx`SET LOCAL statement_timeout = '60s'`;
				const current = await tx.unsafe<{ id: string; version: string; operational_bucket: string; rule_version: string }[]>(
					`SELECT t.id::text, t.version::text, t.operational_bucket, t.rule_version
						FROM public.tickets t JOIN ${updateInputSql} ON t.id = j.id FOR UPDATE OF t`, [parsed.rows]);
				if (current.length !== parsed.rows.length) throw new Error('rollback_conflict');
				const byId = new Map(current.map((row) => [row.id, row]));
				let appliedRows = 0;
				let originalRows = 0;
				for (const row of parsed.rows) {
					const actual = byId.get(row.id);
					if (actual?.version === incrementDecimal(row.version) && actual.operational_bucket === row.applied_bucket &&
						actual.rule_version === row.applied_rule_version) appliedRows++;
					else if (actual?.version === row.version && actual.operational_bucket === row.previous_bucket &&
						actual.rule_version === row.previous_rule_version) originalRows++;
					else throw new Error('rollback_conflict');
				}
				if (appliedRows > 0 && originalRows > 0) throw new Error('rollback_conflict');
				if (appliedRows === 0) return { restored: 0, alreadyOriginal: originalRows };
				const changed = await tx.unsafe<{ id: string }[]>(`UPDATE public.tickets t SET
					operational_bucket = j.previous_bucket, rule_version = j.previous_rule_version,
					version = t.version + 1, updated_at = transaction_timestamp()
					FROM ${updateInputSql}
					WHERE t.id = j.id AND t.version = j.version + 1
						AND t.operational_bucket = j.applied_bucket AND t.rule_version = j.applied_rule_version
					RETURNING t.id`, [parsed.rows]);
				if (changed.length !== parsed.rows.length) throw new Error('rollback_conflict');
				await bumpRevision(tx);
				return { restored: changed.length, alreadyOriginal: 0 };
			});
			restored += result.restored;
			alreadyOriginal += result.alreadyOriginal;
		}
		console.log(JSON.stringify({ mode: 'rollback_complete', batches: files.length, restored, alreadyOriginal, journalDirectory: directory }));
	} finally {
		await database`SELECT pg_advisory_unlock(hashtextextended('dompis-ticket-writer',0))`;
	}
}

function incrementDecimal(value: string): string {
	const digits = value.split('').map((digit) => digit.charCodeAt(0) - 48);
	for (let index = digits.length - 1; index >= 0; index--) {
		if (digits[index]! < 9) { digits[index] = digits[index]! + 1; return digits.join(''); }
		digits[index] = 0;
	}
	return `1${digits.join('')}`;
}

try {
	const args = parseOptions(process.argv.slice(2));
	const { database, target } = parseTarget();
	try {
		if (args.mode === 'preview') {
			console.log(JSON.stringify(publicPreview(await createPreview(database, target, args.cohort, Math.max(args.limit, 2500))), null, 2));
		} else if (args.mode === 'run-all') await runAll(database, target, args.cohort, args.limit);
		else await rollback(database, target, args.journalDirectory!);
	} finally {
		await database.close();
	}
} catch (error) {
	const message = error instanceof Error ? error.message : '';
	const safe = /^[a-z][a-z_]{2,48}$/.test(message);
	const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' &&
		/^[A-Z][A-Z0-9_]{2,60}$/.test(error.code) ? error.code : undefined;
	const cause = typeof error === 'object' && error !== null && 'cause' in error ? error.cause : null;
	const causeCode = typeof cause === 'object' && cause !== null && 'code' in cause && typeof cause.code === 'string' &&
		/^[A-Z0-9_]{5,60}$/.test(cause.code) ? cause.code : undefined;
	console.error(JSON.stringify({ error: safe ? message : 'operational_bucket_backfill_failed',
		...(code ? { code } : {}), ...(causeCode ? { causeCode } : {}) }));
	process.exitCode = 1;
}
