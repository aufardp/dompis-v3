import type { SQL, TransactionSQL } from 'bun';
import { createHash } from 'node:crypto';
import { maxNossaIncidentBatchSize } from '@dompis/contracts';

interface Job {
	readonly id: string;
	readonly created_by: string;
	readonly status: string;
	readonly active_batch_id: string | null;
	readonly retry_after_position: number | null;
	readonly allowed: boolean;
}

export interface NossaIncidentCsvBatch {
	readonly jobId: string;
	readonly batchId: string;
}

/** Advance one bounded checkpoint. A provider call runs later, outside this transaction. */
export function advanceNossaIncidentCsv(database: SQL, allowPromotion: boolean,
	focus?: { jobId: string; revision: number }): Promise<NossaIncidentCsvBatch | null> {
	return database.begin(async tx => {
		await tx`SET LOCAL lock_timeout='250ms'`;
		await tx`SET LOCAL statement_timeout='800ms'`;
		const [job] = await tx<Job[]>`SELECT j.id,j.created_by,j.status,j.active_batch_id,j.retry_after_position,
			EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.id=u.role_id
				WHERE u.id=j.created_by AND u.active AND u.global_scope AND r.active AND r.code='superadmin') AS allowed
			FROM public.nossa_incident_csv_jobs j WHERE j.status IN ('queued','running','paused','cancelling')
			${focus ? tx`AND j.id=${focus.jobId}::uuid AND j.revision=${focus.revision} AND j.status IN ('queued','running')` : tx``}
			LIMIT 1 FOR UPDATE OF j SKIP LOCKED`;
		if (!job) return null;
		const cancel = job.status === 'cancelling' || !job.allowed;
		if (job.active_batch_id) {
			const [batch] = await tx<{ finished: boolean; cancelling: boolean }[]>`
				SELECT finished_at IS NOT NULL AS finished,cancel_requested_at IS NOT NULL AS cancelling
				FROM public.sync_ingestion_batches WHERE id=${job.active_batch_id}::uuid FOR UPDATE`;
			if (batch?.finished) {
				await archiveBatch(tx, job, job.active_batch_id, cancel);
				return null;
			}
			if (cancel) {
				if (!batch?.cancelling) {
					await tx`UPDATE public.sync_ingestion_batches SET status='cancelling',cancel_requested_at=now()
						WHERE id=${job.active_batch_id}::uuid AND finished_at IS NULL`;
				}
				await tx`UPDATE public.nossa_incident_csv_jobs SET status='cancelling' WHERE id=${job.id}::uuid AND status<>'cancelling'`;
				return null;
			}
			return allowPromotion && job.status !== 'paused' ? { jobId: job.id, batchId: job.active_batch_id } : null;
		}
		if (cancel) {
			await tx`UPDATE public.nossa_incident_csv_jobs SET status='cancelled',finished_at=now() WHERE id=${job.id}::uuid`;
			return null;
		}
		if (!allowPromotion || job.status === 'paused') return null;
		const retry = job.retry_after_position;
		const rows = await tx<{ incident: string }[]>`SELECT incident FROM public.nossa_incident_csv_items
			WHERE job_id=${job.id}::uuid AND status=${retry === null ? 'queued' : 'failed'}
				AND position > ${retry ?? 0} ORDER BY position LIMIT ${maxNossaIncidentBatchSize}`;
		if (!rows.length) {
			await tx`UPDATE public.nossa_incident_csv_jobs SET status='completed',finished_at=now(),retry_after_position=NULL
				WHERE id=${job.id}::uuid`;
			return null;
		}
		const incidents = rows.map(row => row.incident);
		const digest = createHash('sha256').update(JSON.stringify(incidents)).digest();
		const [batch] = await tx<{ id: string }[]>`INSERT INTO public.sync_ingestion_batches
			(created_by,request_id,request_hash,total_items,expires_at,csv_import)
			VALUES(${job.created_by}::uuid,uuidv7(),${digest},${incidents.length},now()+interval '24 hours',true)
			RETURNING id`;
		if (!batch) throw new Error('csv_batch_insert_unavailable');
		await tx`INSERT INTO public.sync_ingestion_batch_items(batch_id,incident,position)
			SELECT ${batch.id}::uuid,x.incident,(x.ordinality-1)::int FROM unnest(${incidents}::text[]) WITH ORDINALITY AS x(incident,ordinality)`;
		await tx`UPDATE public.nossa_incident_csv_jobs SET status='running',active_batch_id=${batch.id}::uuid,
			started_at=coalesce(started_at,now()) WHERE id=${job.id}::uuid`;
		return { jobId: job.id, batchId: batch.id };
	});
}

async function archiveBatch(tx: TransactionSQL, job: Job, batchId: string, cancelling: boolean) {
	const [summary] = await tx<{ succeeded: number; not_found: number; failed: number; retried: number; requests: number; last_position: number | null }[]>`
		WITH finished AS MATERIALIZED (
			SELECT parent.position,parent.status AS previous,i.status,i.attempts,i.source_endpoint,i.outcome,i.error_code
			FROM public.sync_ingestion_batch_items i JOIN public.nossa_incident_csv_items parent
				ON parent.job_id=${job.id}::uuid AND parent.incident=i.incident
			WHERE i.batch_id=${batchId}::uuid
		), applied AS (
			UPDATE public.nossa_incident_csv_items parent SET attempts=parent.attempts+f.attempts,
				status=CASE WHEN f.status IN ('succeeded','failed','not_found') THEN f.status ELSE parent.status END,
				source_endpoint=CASE WHEN f.status IN ('succeeded','failed','not_found') THEN f.source_endpoint ELSE parent.source_endpoint END,
				outcome=CASE WHEN f.status IN ('succeeded','failed','not_found') THEN f.outcome ELSE parent.outcome END,
				error_code=CASE WHEN f.status IN ('succeeded','failed','not_found') THEN f.error_code ELSE parent.error_code END
			FROM finished f WHERE parent.job_id=${job.id}::uuid AND parent.position=f.position
				AND (f.attempts>0 OR f.status IN ('succeeded','failed','not_found'))
			RETURNING f.status,f.previous,f.attempts,f.position
		)
		SELECT count(*) FILTER (WHERE status='succeeded')::int AS succeeded,
			count(*) FILTER (WHERE status='not_found')::int AS not_found,
			count(*) FILTER (WHERE status='failed')::int AS failed,
			count(*) FILTER (WHERE previous='failed' AND status IN ('succeeded','not_found','failed'))::int AS retried,
			coalesce(sum(attempts),0)::int AS requests,max(position)::int AS last_position FROM applied`;
	if (!summary) throw new Error('csv_batch_archive_unavailable');
	await tx`UPDATE public.nossa_incident_csv_jobs SET active_batch_id=NULL,succeeded=succeeded+${summary.succeeded},
		not_found=not_found+${summary.not_found},failed=failed+${summary.failed}-${summary.retried},requests=requests+${summary.requests},
		retry_after_position=CASE WHEN retry_after_position IS NULL THEN NULL ELSE greatest(retry_after_position,${summary.last_position}::int) END,
		status=CASE WHEN ${cancelling} THEN 'cancelled' ELSE status END,finished_at=CASE WHEN ${cancelling} THEN now() ELSE NULL END
		WHERE id=${job.id}::uuid`;
}
