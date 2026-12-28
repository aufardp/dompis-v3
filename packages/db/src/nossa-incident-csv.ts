import { createHash } from 'node:crypto';
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { maxNossaIncidentCsvChunkItems, type NossaIncidentCsvAction, type NossaIncidentCsvItem, type NossaIncidentCsvItemStatus, type NossaIncidentCsvStatus, type NossaIncidentCsvSummary } from '../../contracts/src/nossa-incident-csv';
import { appendAuditEvent } from './audit';
import * as schema from './schema';

type Db = BunSQLDatabase<typeof schema>;
const { nossaIncidentCsvJobs: jobs, nossaIncidentCsvItems: items, nossaIncidentCsvChunks: chunks } = schema;

export class NossaIncidentCsvError extends Error {
	constructor(readonly status: 400 | 404 | 409, message: string) { super(message); }
}

export async function createNossaIncidentCsvJob(db: Db, actorId: string, input: { id: string; fileDigest: string; expectedRows: number }, requestId: string) {
	await db.transaction(async tx => {
		const [inserted] = await tx.insert(jobs).values({ ...input, createdBy: actorId }).onConflictDoNothing().returning({ id: jobs.id });
		if (inserted) {
			await appendAuditEvent(tx, { actorId, action: 'sync.incident_csv_upload_created', targetId: inserted.id, requestId,
				metadata: { expectedRows: input.expectedRows } });
			return;
		}
		const [existing] = await tx.select().from(jobs).where(and(eq(jobs.id, input.id), eq(jobs.createdBy, actorId))).limit(1);
		if (existing?.fileDigest !== input.fileDigest || existing.expectedRows !== input.expectedRows)
			throw new NossaIncidentCsvError(409, 'csv_upload_conflict');
	});
	return readNossaIncidentCsvJob(db, actorId, input.id);
}

async function lockJob(tx: Db, actorId: string, id: string) {
	const [job] = await tx.select().from(jobs).where(and(eq(jobs.id, id), eq(jobs.createdBy, actorId))).limit(1).for('update');
	if (!job) throw new NossaIncidentCsvError(404, 'csv_job_not_found');
	return job;
}

export function appendNossaIncidentCsvChunk(db: Db, actorId: string, id: string, index: number, incidents: readonly string[]) {
	const digest = createHash('sha256').update(incidents.join('\n')).digest('hex');
	return db.transaction(async tx => {
		await tx.execute(sql`SET LOCAL lock_timeout='400ms'`);
		await tx.execute(sql`SET LOCAL statement_timeout='2500ms'`);
		const job = await lockJob(tx, actorId, id);
		if (index < job.nextChunk) {
			const [receipt] = await tx.select({ digest: chunks.digest }).from(chunks)
				.where(and(eq(chunks.jobId, id), eq(chunks.chunkIndex, index))).limit(1);
			if (receipt?.digest !== digest) throw new NossaIncidentCsvError(409, 'csv_chunk_conflict');
			return { nextChunk: job.nextChunk };
		}
		if (job.status !== 'uploading' || job.nextChunk !== index) throw new NossaIncidentCsvError(409, 'csv_chunk_out_of_order');
		const expected = Math.min(maxNossaIncidentCsvChunkItems, job.expectedRows - job.uploadedRows);
		if (expected <= 0 || incidents.length !== expected) throw new NossaIncidentCsvError(400, 'csv_chunk_size');
		const inserted = await tx.insert(items).values(incidents.map((incident, offset) => ({
			jobId: id, incident, position: job.uploadedRows + offset + 1
		}))).onConflictDoNothing({ target: [items.jobId, items.incident] }).returning({ position: items.position });
		await tx.insert(chunks).values({ jobId: id, chunkIndex: index, digest });
		await tx.update(jobs).set({
			uploadedRows: job.uploadedRows + incidents.length, uniqueRows: job.uniqueRows + inserted.length, nextChunk: index + 1
		}).where(eq(jobs.id, id));
		return { nextChunk: index + 1 };
	});
}

export async function completeNossaIncidentCsvUpload(db: Db, actorId: string, id: string, requestId: string) {
	await db.transaction(async tx => {
		const job = await lockJob(tx, actorId, id);
		if (job.status === 'cancelled' || job.uploadedRows !== job.expectedRows || !job.uniqueRows) throw new NossaIncidentCsvError(409, 'csv_upload_incomplete');
		if (job.status !== 'uploading') return;
		await tx.update(jobs).set({ status: 'ready' }).where(eq(jobs.id, id));
		await appendAuditEvent(tx, { actorId, action: 'sync.incident_csv_upload_completed', targetId: id, requestId, metadata: { uniqueRows: job.uniqueRows } });
	});
	return readNossaIncidentCsvJob(db, actorId, id);
}

function nextStatus(status: string, action: NossaIncidentCsvAction, batch: string | null, failed: number): NossaIncidentCsvStatus | null {
	switch (action) {
		case 'start': return status === 'ready' ? 'queued' : null;
		case 'pause': return status === 'queued' || status === 'running' ? 'paused' : null;
		case 'resume': return status === 'paused' ? 'queued' : null;
		case 'cancel': return ['uploading', 'ready', 'queued', 'running', 'paused'].includes(status) ? (batch ? 'cancelling' : 'cancelled') : null;
		case 'retry-failed': return status === 'completed' && failed > 0 ? 'queued' : null;
	}
}

export async function actOnNossaIncidentCsvJob(db: Db, actorId: string, id: string,
	input: { action: NossaIncidentCsvAction; actionId: string; revision: number }, requestId: string) {
	await db.transaction(async tx => {
		await tx.execute(sql`SET LOCAL lock_timeout='500ms'`);
		const job = await lockJob(tx, actorId, id);
		if (job.lastActionId === input.actionId) {
			if (job.lastAction === input.action) return;
			throw new NossaIncidentCsvError(409, 'csv_job_changed');
		}
		if (job.revision !== input.revision) throw new NossaIncidentCsvError(409, 'csv_job_changed');
		const status = nextStatus(job.status, input.action, job.activeBatchId, job.failed);
		if (!status) throw new NossaIncidentCsvError(409, 'csv_job_changed');
		if (input.action === 'start' || input.action === 'retry-failed' || input.action === 'resume') {
			await tx.execute(sql`SELECT pg_advisory_xact_lock(437119, 54)`);
			const [active] = await tx.execute<{ found: boolean }>(sql`SELECT EXISTS (SELECT 1 FROM public.nossa_incident_csv_jobs
				WHERE id<>${id}::uuid AND status IN ('queued','running','paused','cancelling')) AS found`);
			if (active?.found) throw new NossaIncidentCsvError(409, 'csv_other_job_active');
		}
		await tx.update(jobs).set({ status, revision: job.revision + 1, lastActionId: input.actionId, lastAction: input.action,
			finishedAt: status === 'cancelled' ? new Date() : null,
			...(input.action === 'retry-failed' ? { retryAfterPosition: 0 } : {})
		}).where(eq(jobs.id, id));
		await appendAuditEvent(tx, { actorId, action: 'sync.incident_csv_action', targetId: id, requestId,
			metadata: { action: input.action, status } });
	});
	return readNossaIncidentCsvJob(db, actorId, id);
}

export async function readNossaIncidentCsvJob(db: Db, actorId: string, id: string): Promise<(NossaIncidentCsvSummary & { revision: number }) | null> {
	const batch = schema.syncIngestionBatches;
	const [row] = await db.select({
		id: jobs.id, fileDigest: jobs.fileDigest, nextChunk: jobs.nextChunk, expectedRows: jobs.expectedRows,
		uploadedRows: jobs.uploadedRows, uniqueRows: jobs.uniqueRows, status: jobs.status, succeeded: jobs.succeeded,
		retrying: sql<boolean>`${jobs.retryAfterPosition} IS NOT NULL`,
		notFound: jobs.notFound, failed: jobs.failed, requests: jobs.requests, revision: jobs.revision, startedAt: jobs.startedAt,
		activeBatchTotal: batch.totalItems, activeBatchCompleted: batch.completedItems,
		waitingReason: sql<NossaIncidentCsvSummary['waitingReason']>`CASE WHEN ${jobs.status} NOT IN ('queued','running') THEN NULL
			WHEN (SELECT NOT polling_enabled FROM public.sync_control WHERE singleton) THEN 'polling_paused'
			WHEN (SELECT auth_paused FROM public.sync_request_gate WHERE gate_key='nossa') THEN 'upstream_auth'
			WHEN (SELECT circuit_until>now() FROM public.sync_request_gate WHERE gate_key='nossa') THEN 'upstream_cooldown'
			WHEN (SELECT incident_focus_until>now() AND incident_focus_csv_revision IS NULL
				FROM public.sync_control WHERE singleton) THEN 'incident_focus_active'
			WHEN EXISTS (SELECT 1 FROM public.sync_ingestion_batch_items i WHERE i.batch_id=${jobs.activeBatchId}
				AND i.status='processing' AND i.error_code='csv_database_busy' AND i.lease_until>now()) THEN 'database_pressure'
			WHEN (SELECT next_allowed_at>now() FROM public.sync_request_gate WHERE gate_key='nossa') THEN 'request_gate'
			ELSE 'background_slot' END`
	}).from(jobs).leftJoin(batch, eq(jobs.activeBatchId, batch.id))
		.where(and(eq(jobs.id, id), eq(jobs.createdBy, actorId))).limit(1);
	return row ? { ...row, status: row.status as NossaIncidentCsvStatus, startedAt: row.startedAt?.toISOString() ?? null } : null;
}

export async function listNossaIncidentCsvJobs(db: Db, actorId: string) {
	const projection = { id: jobs.id, status: jobs.status, expectedRows: jobs.expectedRows, createdAt: jobs.createdAt };
	const owner = eq(jobs.createdBy, actorId);
	const result = await db.execute<{
		id: string; status: string; expectedRows: number; createdAt: Date;
	}>(sql`
		(SELECT id,status,expected_rows AS "expectedRows",created_at AS "createdAt" FROM public.nossa_incident_csv_jobs
			WHERE created_by=${actorId}::uuid AND status IN ('queued','running','paused','cancelling') LIMIT 1)
		UNION ALL
		(SELECT id,status,expected_rows AS "expectedRows",created_at AS "createdAt" FROM public.nossa_incident_csv_jobs
			WHERE created_by=${actorId}::uuid AND status IN ('uploading','ready') LIMIT 1)
	`);
	const recent = await db.select(projection).from(jobs).where(owner).orderBy(desc(jobs.createdAt)).limit(10);
	const unique = new Map([...result, ...recent].map(row => [row.id, row]));
	return [...unique.values()].slice(0, 10);
}

export async function listNossaIncidentCsvItems(db: Db, id: string, input: { after: number; status?: NossaIncidentCsvItemStatus; incident?: string; limit: number }): Promise<NossaIncidentCsvItem[]> {
	const result = await db.select({
		position: items.position, incident: items.incident, status: items.status, attempts: items.attempts,
		sourceEndpoint: items.sourceEndpoint, outcome: items.outcome, errorCode: items.errorCode
	}).from(items).where(and(eq(items.jobId, id), gt(items.position, input.after),
		input.status ? eq(items.status, input.status) : undefined, input.incident ? eq(items.incident, input.incident) : undefined))
		.orderBy(asc(items.position)).limit(input.limit);
	return result.map(row => ({ ...row, status: row.status as NossaIncidentCsvItemStatus }));
}

export async function isNossaIncidentCsvExportRevision(db: Db, id: string, revision: number): Promise<boolean> {
	const [row] = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, id), eq(jobs.revision, revision))).limit(1);
	return row !== undefined;
}
