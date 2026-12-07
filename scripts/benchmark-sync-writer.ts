import { SQL } from 'bun';
import { getVerifiedTestDatabaseUrl } from '../packages/db/src/test-database-guard';
import { writeNossaTicketBatch } from '../packages/db/src/nossa-ticket-writer';
import { buildWriterObservationBatch, isWriterConcurrentTarget, parseWriterFixtureSize } from './dase/writer-fixture';

const name = 'dompis_v3_test_dase_writer';
const url = getVerifiedTestDatabaseUrl(Bun.env.DASE_BENCH_DATABASE_URL, name);
const batchSize = Number(Bun.argv[2]);
const repetitions = Number(Bun.argv[3] ?? 3);
const sampleSize = parseWriterFixtureSize(Bun.env.DASE_BENCH_SAMPLE_SIZE);
const concurrent = Bun.env.DASE_BENCH_CONCURRENT_READ === 'true';
const reader = concurrent ? new SQL({ url, max: 1 }) : null;
const zones: string[] = [];
if (![1, 100, 500].includes(batchSize) || !Number.isInteger(repetitions) || repetitions < 1 || repetitions > 3)
	throw new Error('dase_benchmark_arguments_rejected');
const database = new SQL({ url, max: 1 });
const derive = (state: Readonly<Record<string, unknown>>) => ({
	...(zones.length ? { workzoneId: zones[Number(String(state.incident).split('-').at(-1)) % zones.length] } : {}),
	lifecycle: 'open' as const,
	operationalBucket: 'unknown',
	kpiSeg: 'unknown',
	ruleVersion: 'dase-fixture-v1'
});

try {
	const [target] = await database`SELECT current_database() AS name, inet_server_addr() IS NULL AS local_socket`;
	if (target?.name !== name || target.local_socket !== true) throw new Error('dase_benchmark_target_rejected');
	await database`SET statement_timeout='10s'`;
	const [before] = await database`SELECT count(*)::int AS count FROM public.tickets`;
	if (before?.count !== 0) throw new Error('dase_benchmark_requires_empty_tickets');
	if (concurrent) {
		const [guard] = await database`SELECT inet_server_port() IS NULL AS socket, current_setting('port') AS port,
			current_setting('listen_addresses') AS addresses`;
		if (!guard || !isWriterConcurrentTarget({
			socket: guard.socket === true,
			port: String(guard.port),
			listenAddresses: String(guard.addresses)
		}))
			throw new Error('dase_concurrent_benchmark_requires_isolated_cluster');
		const workzones = await database`WITH a AS (
			INSERT INTO public.areas(code,name) VALUES ('DASE-A','Synthetic') RETURNING id
		), r AS (
			INSERT INTO public.regions(area_id,code,name) SELECT id,'DASE-R','Synthetic' FROM a RETURNING id
		), b AS (
			INSERT INTO public.branches(region_id,code,name) SELECT id,'DASE-B','Synthetic' FROM r RETURNING id
		), sa AS (
			INSERT INTO public.service_areas(branch_id,code,name) SELECT id,'DASE-SA','Synthetic' FROM b RETURNING id
		) INSERT INTO public.workzones(service_area_id,code,name)
			SELECT id,'DASE-W-' || i,'Synthetic' FROM sa CROSS JOIN generate_series(1,32) i RETURNING id::text`;
		for (const row of workzones) if (typeof row.id === 'string') zones.push(row.id);
		if (zones.length !== 32) throw new Error('dase_benchmark_workzones_missing');
		if (reader) await reader`SET statement_timeout='10s'`;
	}
	for (let repetition = 1; repetition <= repetitions; repetition++) {
		for (const stage of ['insert', 'replay', 'mixed'] as const) {
			const [run] = await database`INSERT INTO public.sync_runs (stream,status) VALUES ('open','running') RETURNING id`;
			if (typeof run?.id !== 'string') throw new Error('dase_benchmark_run_missing');
			const times: number[] = [];
			const summaryReadTimes: number[] = [];
			const listReadTimes: number[] = [];
			const [walBefore] = concurrent ? await database`SELECT pg_current_wal_insert_lsn()::text AS lsn` : [];
			let writing = true;
			const readLoop = (async () => {
				if (!reader) return;
				while (writing) {
					const t = performance.now();
					await reader`SELECT workzone_id,count(*) AS total,
						count(*) FILTER (WHERE lifecycle='open') AS open
						FROM public.tickets WHERE workzone_id IS NOT NULL
						GROUP BY workzone_id ORDER BY workzone_id LIMIT 32`;
					summaryReadTimes.push(performance.now() - t);
					const listStarted = performance.now();
					await reader`SELECT id,reported_at FROM public.tickets WHERE lifecycle='open' AND reported_at IS NOT NULL
						AND workzone_id=${zones[listReadTimes.length % zones.length]}::uuid ORDER BY reported_at DESC,id DESC LIMIT 51`;
					listReadTimes.push(performance.now() - listStarted);
					await Bun.sleep(20);
				}
			})();
			const reads = readLoop.then(() => ({ ok: true as const }), error => ({ ok: false as const, error }));
			const totals = { inserted: 0, updated: 0, unchanged: 0, changedBatches: 0 };
			const usage = process.cpuUsage();
			const start = performance.now();
			let peakRss = process.memoryUsage.rss();
			try {
				for (let i = 0; i < sampleSize; i += batchSize) {
					const observations = buildWriterObservationBatch(sampleSize,
						`DASE-${batchSize}-${repetition}`, stage, i, batchSize);
					const t = performance.now();
					const result = await writeNossaTicketBatch(database, {
						runId: run.id, stream: 'open', sourceEndpoint: 'nossa',
						observations, derive
					});
					times.push(performance.now() - t);
					totals.inserted += result.inserted;
					totals.updated += result.updated;
					totals.unchanged += result.unchanged;
					totals.changedBatches += Number(result.revisionAdvanced);
					if (times.length % 20 === 0) peakRss = Math.max(peakRss, process.memoryUsage.rss());
				}
			} finally {
				writing = false;
			}
			const elapsedMs = performance.now() - start;
			const readResult = await reads;
			if (!readResult.ok) throw readResult.error;
			const [walAfter] = walBefore?.lsn ? await database`SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(),${walBefore.lsn}::pg_lsn)::text AS bytes` : [];
			const cpu = process.cpuUsage(usage);
			const expected = stage === 'insert' ? [sampleSize, 0, 0] : stage === 'replay' ? [0, 0, sampleSize] : [0, sampleSize / 10, sampleSize * 0.9];
			if ([totals.inserted, totals.updated, totals.unchanged].some((count, index) => count !== expected[index])) throw new Error('dase_benchmark_counts_mismatch');
			await database`UPDATE public.sync_runs SET status='partial', finished_at=now(), error_code='synthetic_benchmark' WHERE id=${run.id}::uuid`;
			const sorted = times.sort((a, b) => a - b);
			const percentile = (p: number) => sorted[Math.ceil(sorted.length * p) - 1];
			const sampledP95 = (values: number[]) => values.sort((a,b) => a-b)[Math.ceil(values.length * .95) - 1];
			console.log(JSON.stringify({ batchSize, repetition, stage, ms: elapsedMs, recordsPerSecond: sampleSize * 1000 / elapsedMs,
				p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99),
				cpuMs: (cpu.user + cpu.system) / 1000, peakRssBytes: peakRss, ...totals,
				...(concurrent ? { walBytes: Number(walAfter?.bytes), listSamples: listReadTimes.length,
					summarySamples: summaryReadTimes.length, listP95Ms: sampledP95(listReadTimes),
					summaryP95Ms: sampledP95(summaryReadTimes) } : {}) }));
		}
	}
	const [after] = await database`SELECT count(*)::int AS count, count(DISTINCT incident)::int AS unique,
		count(*) FILTER (WHERE version=2)::int AS updated, count(DISTINCT workzone_id)::int AS workzones
		FROM public.tickets`;
	const [events] = await database`SELECT count(*)::int AS count FROM public.ticket_status_events`;
	if (after?.count !== sampleSize * repetitions || after.unique !== after.count || after.updated !== sampleSize * repetitions / 10 ||
		events?.count !== after.count) throw new Error('dase_benchmark_postcondition_failed');
	if (concurrent && after.workzones !== 32) throw new Error('dase_concurrent_workzone_count_mismatch');
	console.log(JSON.stringify({ verified: true, tickets: after.count, unique: after.unique, versionTwo: after.updated, statusEvents: events.count }));
} finally {
	await reader?.close();
	await database.close();
}
