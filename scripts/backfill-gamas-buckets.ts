import { SQL, type TransactionSQL } from 'bun';
import { gamasTicketTypes, isGamasTicketType, GAMAS_OPERATIONAL_BUCKET_RULE_VERSION } from '../packages/contracts/src/operational-bucket';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const scanPageSize = 2000;
const gamasPredicate = `(upper(btrim(t.jenis_tiket_1)) = 'GAMAS' OR
	upper(btrim(t.jenis_tiket_2)) = ANY($1::text[]))`;

function readOptions() {
	const [mode = 'preview', ...args] = Bun.argv.slice(2);
	const options = new Map<string, string>();
	for (const arg of args) {
		const match = /^--(run|confirm|batch-size|batches)=(.+)$/.exec(arg);
		if (!match || options.has(match[1]!)) throw new Error('invalid_option');
		options.set(match[1]!, match[2]!);
	}
	const run = options.get('run');
	const limit = Number(options.get('batch-size') ?? 200);
	const batches = Number(options.get('batches') ?? 1);
	if (!['preview', 'apply', 'rollback'].includes(mode) || (run !== undefined && !uuid.test(run)) ||
		(mode === 'rollback' && !run) || (mode === 'preview' && options.size > 0) ||
		!Number.isSafeInteger(limit) || limit < 1 || limit > 500 ||
		!Number.isSafeInteger(batches) || batches < 1 || batches > 1000) throw new Error('invalid_options');
	return { mode, run, confirm: options.get('confirm'), limit, batches };
}

function readTarget() {
	const dsn = Bun.env.NOSSA_BUCKET_BACKFILL_DATABASE_URL;
	if (!dsn) throw new Error('database_url_missing');
	const url = new URL(dsn);
	const socket = url.searchParams.get('host');
	const name = decodeURIComponent(url.pathname.slice(1));
	if (url.protocol !== 'postgresql:' || url.hostname !== 'localhost' ||
		!socket || !/^\/[^/,][^,]*$/.test(socket) || url.searchParams.getAll('host').length !== 1 ||
		url.searchParams.has('hostaddr') || !/^dompis_v3(?:_test_[a-z0-9_]+)?$/.test(name)) {
		throw new Error('database_target_rejected');
	}
	return { db: new SQL({ url: dsn, max: 1, connectionTimeout: 5 }), name };
}

async function writerBatch<T>(db: SQL, work: (tx: TransactionSQL) => Promise<T>): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await db.begin(async tx => {
				await tx`SET LOCAL lock_timeout = '2s'`;
				await tx`SET LOCAL statement_timeout = '30s'`;
				const [lock] = await tx`SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
				if (!lock?.acquired) throw new Error('writer_busy');
				return work(tx);
			});
		} catch (error) {
			const retryable = error instanceof Error && (error.message === 'writer_busy' ||
				('errno' in error && ['55P03', '40P01'].includes(String(error.errno))));
			if (!retryable || attempt >= 3) throw error;
			await Bun.sleep(1000 * (attempt + 1));
		}
	}
}

async function notifyRevision(tx: TransactionSQL) {
	const [row] = await tx`INSERT INTO public.sync_revision(singleton,revision) VALUES(true,1)
		ON CONFLICT(singleton) DO UPDATE SET revision=public.sync_revision.revision+1,updated_at=transaction_timestamp()
		RETURNING revision`;
	await tx`SELECT pg_notify('tickets_changed',${String(row.revision)})`;
}

async function preview(db: SQL, name: string) {
	const transitions = await db.begin(async tx => {
		await tx`SET TRANSACTION READ ONLY`;
		await tx`SET LOCAL statement_timeout = '60s'`;
		return tx.unsafe(`SELECT t.operational_bucket AS previous_bucket, 'gamas' AS target_bucket,
			t.lifecycle, count(*)::int AS tickets FROM public.tickets t WHERE ${gamasPredicate}
			GROUP BY 1,2,3 ORDER BY 1,3`, [gamasTicketTypes]);
	});
	console.log(JSON.stringify({ mode: 'preview', database: name, transitions }, null, 2));
}

async function startRun(db: SQL) {
	const [run] = await db`INSERT INTO public.gamas_bucket_backfill_runs(high_water_id)
		SELECT id FROM public.tickets ORDER BY id DESC LIMIT 1 RETURNING id`;
	return run?.id as string | undefined;
}

async function applyBatch(tx: TransactionSQL, runId: string, limit: number) {
	const [run] = await tx`SELECT * FROM public.gamas_bucket_backfill_runs WHERE id=${runId}::uuid FOR UPDATE`;
	if (!run || run.rollback_started_at) throw new Error('run_unavailable');
	if (run.completed_at) return { changed: 0, done: true };
	const page = await tx<{ id: string; jenis_tiket_1: string | null; jenis_tiket_2: string | null; operational_bucket: string }[]>`
		SELECT id,jenis_tiket_1,jenis_tiket_2,operational_bucket FROM public.tickets
		WHERE id<=${run.high_water_id}::uuid AND id>coalesce(${run.cursor}::uuid,'00000000-0000-0000-0000-000000000000'::uuid)
		ORDER BY id LIMIT ${scanPageSize}`;
	if (!page.length) {
		await tx`UPDATE public.gamas_bucket_backfill_runs SET completed_at=clock_timestamp() WHERE id=${runId}::uuid`;
		return { changed: 0, done: true };
	}
	const candidates = page.filter(row => row.operational_bucket !== 'gamas' && isGamasTicketType(row.jenis_tiket_1, row.jenis_tiket_2))
		.slice(0, limit);
	const ids = candidates.map(row => row.id);
	const nextCursor = (ids.length === limit ? ids.at(-1) : page.at(-1)?.id)!;
	await tx`UPDATE public.gamas_bucket_backfill_runs SET cursor=${nextCursor}::uuid WHERE id=${runId}::uuid`;
	if (!ids.length) return { changed: 0, scanned: page.length, done: false };

	const locked = await tx<{ id: string; jenis_tiket_1: string | null; jenis_tiket_2: string | null; operational_bucket: string }[]>`
		SELECT id,jenis_tiket_1,jenis_tiket_2,operational_bucket FROM public.tickets WHERE id=ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
	const eligibleIds = locked.filter(row => row.operational_bucket !== 'gamas' && isGamasTicketType(row.jenis_tiket_1, row.jenis_tiket_2))
		.map(row => row.id);
	if (!eligibleIds.length) return { changed: 0, scanned: page.length, done: false };
	await tx`INSERT INTO public.gamas_bucket_backfill_journal
		(run_id,ticket_id,previous_bucket,previous_rule_version,applied_version,applied_rule_version)
		SELECT ${runId}::uuid,id,operational_bucket,rule_version,version+1,
			CASE WHEN rule_version ~ 'operational-bucket-v[0-9]+'
				THEN regexp_replace(rule_version,'operational-bucket-v[0-9]+',${GAMAS_OPERATIONAL_BUCKET_RULE_VERSION},'g')
				ELSE rule_version || '+' || ${GAMAS_OPERATIONAL_BUCKET_RULE_VERSION} END
		FROM public.tickets WHERE id=ANY(${eligibleIds}::uuid[])`;
	const changed = await tx`UPDATE public.tickets t
		SET operational_bucket='gamas',rule_version=j.applied_rule_version,version=j.applied_version,updated_at=transaction_timestamp()
		FROM public.gamas_bucket_backfill_journal j WHERE j.run_id=${runId}::uuid AND t.id=j.ticket_id
			AND t.id=ANY(${eligibleIds}::uuid[]) AND t.version = j.applied_version-1
		RETURNING t.id`;
	if (changed.length !== eligibleIds.length) throw new Error('backfill_update_conflict');
	await notifyRevision(tx);
	return { changed: changed.length, scanned: page.length, done: false };
}

async function rollbackBatch(tx: TransactionSQL, runId: string, limit: number) {
	const [run] = await tx`UPDATE public.gamas_bucket_backfill_runs
		SET rollback_started_at=coalesce(rollback_started_at,clock_timestamp())
		WHERE id=${runId}::uuid RETURNING rollback_cursor`;
	if (!run) throw new Error('run_unavailable');
	const journal = await tx<{ ticket_id: string }[]>`SELECT ticket_id FROM public.gamas_bucket_backfill_journal
		WHERE run_id=${runId}::uuid AND ticket_id>coalesce(${run.rollback_cursor}::uuid,'00000000-0000-0000-0000-000000000000'::uuid)
		ORDER BY ticket_id LIMIT ${limit}`;
	if (!journal.length) return { changed: 0, conflicts: 0, done: true };
	const ids = journal.map(row => row.ticket_id);
	const changed = await tx<{ id: string }[]>`UPDATE public.tickets t
		SET operational_bucket=j.previous_bucket,rule_version=j.previous_rule_version,version=t.version+1,updated_at=transaction_timestamp()
		FROM public.gamas_bucket_backfill_journal j WHERE j.run_id=${runId}::uuid AND t.id=j.ticket_id
			AND t.id=ANY(${ids}::uuid[]) AND t.version=j.applied_version
			AND t.operational_bucket='gamas' AND t.rule_version=j.applied_rule_version RETURNING t.id`;
	if (changed.length) {
		await tx`UPDATE public.gamas_bucket_backfill_journal SET restored_at=clock_timestamp()
			WHERE run_id=${runId}::uuid AND ticket_id=ANY(${changed.map(row => row.id)}::uuid[])`;
		await notifyRevision(tx);
	}
	await tx`UPDATE public.gamas_bucket_backfill_runs SET rollback_cursor=${ids.at(-1)}::uuid WHERE id=${runId}::uuid`;
	return { changed: changed.length, conflicts: ids.length - changed.length, done: false };
}

async function main() {
	const options = readOptions();
	const { db, name } = readTarget();
	try {
		const [identity] = await db`SELECT current_database() AS name,inet_server_addr() IS NULL AS local`;
		if (identity?.name !== name || !identity.local) throw new Error('database_target_rejected');
		if (options.mode === 'preview') return await preview(db, name);
		if (options.confirm !== name) throw new Error('database_confirmation_required');
		const run = options.run ?? await startRun(db);
		console.log(JSON.stringify({ mode: options.mode, database: name, run: run ?? null }));
		if (!run) return;
		const batch = options.mode === 'apply' ? applyBatch : rollbackBatch;
		for (let step = 0; step < options.batches; step++) {
			const result = await writerBatch(db, tx => batch(tx, run, options.limit));
			console.log(JSON.stringify({ run, batch: step + 1, ...result }));
			if (result.done) break;
			if (step + 1 < options.batches) await Bun.sleep(500);
		}
	} finally {
		await db.close();
	}
}

try {
	await main();
} catch (error) {
	const safeMessage = error instanceof Error && /^[a-z_]{3,40}$/.test(error.message) ? error.message : 'database_operation_failed';
	console.error(JSON.stringify({ error: safeMessage }));
	process.exitCode = 1;
}
