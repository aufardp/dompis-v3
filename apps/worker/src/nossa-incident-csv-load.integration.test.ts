import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/bun-sql';
import {
	actOnNossaIncidentCsvJob, appendNossaIncidentCsvChunk, completeNossaIncidentCsvUpload, createNossaIncidentCsvJob,
	readNossaIncidentCsvJob, schema
} from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { advanceNossaIncidentCsv } from './nossa-incident-csv';

test('stages 200,000 IDs and persists 1,000 bounded batch results with a worker reconnect', async () => {
	const url = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	const admin = new SQL(url, { max: 2 });
	const db = drizzle({ client: admin, schema });
	let worker = new SQL(url, { max: 2 });
	const id = randomUUID();
	const [actor] = await admin<{ id: string }[]>`INSERT INTO public.users(username,display_name,role_id,global_scope,password_hash)
		SELECT ${`csv-load-${id}`},'CSV load test',id,true,'synthetic' FROM public.roles WHERE code='superadmin' RETURNING id`;
	if (!actor) throw new Error('csv_load_actor_missing');
	const count = 200_000;
	function p95(times: number[]): number {
		return Number((times.sort((left, right) => left - right).at(Math.ceil(times.length * .95) - 1) ?? 0).toFixed(3));
	}
	try {
		const [sampleAvailable] = await admin`SELECT to_regclass('public.nossa_csv_load_sample') IS NOT NULL AS present`;
		const sample = sampleAvailable?.present === true ?
			await admin<{ incident: string }[]>`SELECT incident FROM public.nossa_csv_load_sample ORDER BY incident LIMIT ${count}` : null;
		if (sample) expect(sample).toHaveLength(count);
		const ids = sample ? sample.map(row => row.incident) : Array.from({ length: count }, (_, index) => `CSV-LOAD-${index + 1}`);
		const uploadLatencies: number[] = [];
		const batchLatencies: number[] = [];
		await createNossaIncidentCsvJob(db, actor.id, { id, fileDigest: 'b'.repeat(64), expectedRows: count }, 'csv-load-setup');
		const stageFrom = performance.now();
		for (let index = 0; index < count / 250; index++) {
			const before = performance.now();
			const incidents = ids.slice(index * 250, (index + 1) * 250);
			await appendNossaIncidentCsvChunk(db, actor.id, id, index, incidents);
			uploadLatencies.push(performance.now() - before);
		}
		expect(await appendNossaIncidentCsvChunk(db, actor.id, id, 0, ids.slice(0, 250))).toEqual({ nextChunk: 800 });
		const uploadMs = performance.now() - stageFrom;
		await completeNossaIncidentCsvUpload(db, actor.id, id, 'csv-load-setup');
		await actOnNossaIncidentCsvJob(db, actor.id, id, { action: 'start', actionId: randomUUID(), revision: 0 }, 'csv-load-setup');
		const processFrom = performance.now();
		for (let index = 0; index < count / 200; index++) {
			const before = performance.now();
			const batch = await advanceNossaIncidentCsv(worker, true);
			if (!batch) throw new Error('csv_load_missing_batch');
			if (index === 500) {
				await worker.close();
				worker = new SQL(url, { max: 2 });
				expect(await advanceNossaIncidentCsv(worker, true)).toEqual(batch);
				expect(await readNossaIncidentCsvJob(db, actor.id, id)).toMatchObject({ succeeded: 80_000, failed: 10_000, notFound: 10_000 });
			}
			// Only the physical lookup results are synthesized here. Batch creation, archival and counters use production code.
			await admin.begin(async tx => {
				await tx`UPDATE public.sync_ingestion_batch_items SET status=CASE position%10 WHEN 0 THEN 'not_found' WHEN 1 THEN 'failed' ELSE 'succeeded' END,
					attempts=CASE position%10 WHEN 0 THEN 2 WHEN 1 THEN 3 ELSE 1 END,lookup_endpoint=NULL,finished_at=now(),
					error_code=CASE WHEN position%10=1 THEN 'transport_timeout' END,
					outcome=CASE WHEN position%10 NOT IN (0,1) THEN 'unchanged' END
				WHERE batch_id=${batch.batchId}::uuid`;
				await tx`UPDATE public.sync_ingestion_batches SET status='partial',completed_items=200,succeeded_items=160,not_found_items=20,
					failed_items=20,finished_at=now() WHERE id=${batch.batchId}::uuid`;
			});
			expect(await advanceNossaIncidentCsv(worker, false)).toBeNull();
			batchLatencies.push(performance.now() - before);
		}
		await advanceNossaIncidentCsv(worker, true);
		const result = await readNossaIncidentCsvJob(db, actor.id, id);
		expect(result).toMatchObject({ status: 'completed', uniqueRows: count, succeeded: 160_000, failed: 20_000, notFound: 20_000, requests: 260_000 });
		const [totals] = await admin`SELECT count(*)::int AS rows,count(DISTINCT incident)::int AS unique
			FROM public.nossa_incident_csv_items WHERE job_id=${id}::uuid`;
		expect(totals).toEqual({ rows: count, unique: count });
		console.info({
			event: 'csv_local_load_test', sample: sample ? 'local_incident_ids' : 'synthetic',
			rows: count, batches: 1000, upload_ms: Math.round(uploadMs), chunk_p95_ms: p95(uploadLatencies),
			process_ms: Math.round(performance.now() - processFrom), batch_p95_ms: p95(batchLatencies)
		});
	} finally {
		await worker.close();
		await admin`DELETE FROM public.audit_events WHERE actor_id=${actor.id}::uuid`;
		await admin`DELETE FROM public.users WHERE id=${actor.id}::uuid`;
		await admin.close();
	}
}, 160_000);
