import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { appendAuditEvent } from './audit';
import * as schema from './schema';

type Db = BunSQLDatabase<typeof schema>;
type BatchStatus = 'queued' | 'processing' | 'cancelling' | 'succeeded' | 'partial' | 'failed' | 'expired' | 'cancelled';
type ItemStatus = 'queued' | 'processing' | 'succeeded' | 'not_found' | 'failed' | 'expired' | 'cancelled';
const activeBatchStatuses = ['queued', 'processing', 'cancelling'] as const;

export interface IncidentBatchItemView {
	readonly incident: string;
	readonly status: ItemStatus;
	readonly attempts: number;
	readonly lookupEndpoint: string | null;
	readonly sourceEndpoint: string | null;
	readonly outcome: string | null;
	readonly errorCode: string | null;
	readonly retryAt: Date | null;
	readonly startedAt: Date | null;
	readonly finishedAt: Date | null;
}

export interface IncidentBatchView {
	readonly id: string;
	readonly requestId: string;
	readonly status: BatchStatus;
	readonly totalItems: number;
	readonly completedItems: number;
	readonly succeededItems: number;
	readonly notFoundItems: number;
	readonly failedItems: number;
	readonly expiredItems: number;
	readonly cancelledItems: number;
	readonly createdAt: Date;
	readonly startedAt: Date | null;
	readonly finishedAt: Date | null;
	readonly expiresAt: Date;
	readonly cancelRequestedAt: Date | null;
	readonly duplicateCount: number;
	readonly items: readonly IncidentBatchItemView[];
}

export class IncidentBatchConflictError extends Error {
	constructor() { super('incident_batch_request_conflict'); }
}

function requestHash(incidents: readonly string[]): Buffer {
	return createHash('sha256').update(JSON.stringify(incidents)).digest();
}

function projectBatch(batch: typeof schema.syncIngestionBatches.$inferSelect, items: readonly (typeof schema.syncIngestionBatchItems.$inferSelect)[], duplicateCount: number): IncidentBatchView {
	return {
		id: batch.id, requestId: batch.requestId, status: batch.status as BatchStatus,
		totalItems: batch.totalItems, completedItems: batch.completedItems, succeededItems: batch.succeededItems,
		notFoundItems: batch.notFoundItems, failedItems: batch.failedItems, expiredItems: batch.expiredItems,
		cancelledItems: batch.cancelledItems,
		createdAt: batch.createdAt, startedAt: batch.startedAt, finishedAt: batch.finishedAt,
		expiresAt: batch.expiresAt, cancelRequestedAt: batch.cancelRequestedAt, duplicateCount,
		items: items.map((item) => ({ incident: item.incident, status: item.status as ItemStatus,
			attempts: item.attempts, lookupEndpoint: item.status === 'processing' ? item.lookupEndpoint : null,
			sourceEndpoint: item.sourceEndpoint, outcome: item.outcome,
			errorCode: item.errorCode, retryAt: item.status === 'processing' && item.errorCode ? item.leaseUntil : null,
			startedAt: item.startedAt, finishedAt: item.finishedAt }))
	};
}

async function readBatch(db: Db, creatorId: string, requestId: string, duplicateCount: number) {
	const [batch] = await db.select().from(schema.syncIngestionBatches).where(and(
		eq(schema.syncIngestionBatches.createdBy, creatorId), eq(schema.syncIngestionBatches.requestId, requestId), eq(schema.syncIngestionBatches.csvImport, false)
	)).limit(1);
	if (!batch) return null;
	const items = await db.select().from(schema.syncIngestionBatchItems)
		.where(eq(schema.syncIngestionBatchItems.batchId, batch.id)).orderBy(asc(schema.syncIngestionBatchItems.position)).limit(200);
	return projectBatch(batch, items, duplicateCount);
}

/** Atomically persist an idempotent request and all of its normalized incident items. */
export async function createOrResumeIncidentBatch(db: Db, input: {
	readonly creatorId: string;
	readonly requestId: string;
	readonly incidents: readonly string[];
	readonly duplicateCount: number;
	readonly auditRequestId: string;
}): Promise<{ readonly created: boolean; readonly batch: IncidentBatchView }> {
	const digest = requestHash(input.incidents);
	return db.transaction(async (tx) => {
		const [inserted] = await tx.insert(schema.syncIngestionBatches).values({
			createdBy: input.creatorId, requestId: input.requestId, requestHash: digest,
			totalItems: input.incidents.length, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
		}).onConflictDoNothing({ target: [schema.syncIngestionBatches.createdBy, schema.syncIngestionBatches.requestId] }).returning();
		if (inserted) {
			await tx.insert(schema.syncIngestionBatchItems).values(input.incidents.map((incident, position) => ({
				batchId: inserted.id, incident, position
			})));
			await appendAuditEvent(tx, { actorId: input.creatorId, action: 'sync.incident_batch_submitted',
				targetId: inserted.id, requestId: input.auditRequestId,
				metadata: { totalItems: input.incidents.length, duplicateCount: input.duplicateCount } });
			const items = await tx.select().from(schema.syncIngestionBatchItems)
				.where(eq(schema.syncIngestionBatchItems.batchId, inserted.id)).orderBy(asc(schema.syncIngestionBatchItems.position)).limit(200);
			return { created: true, batch: projectBatch(inserted, items, input.duplicateCount) };
		}
		const [existing] = await tx.select().from(schema.syncIngestionBatches).where(and(
			eq(schema.syncIngestionBatches.createdBy, input.creatorId), eq(schema.syncIngestionBatches.requestId, input.requestId), eq(schema.syncIngestionBatches.csvImport, false)
		)).limit(1);
		if (!existing || !Buffer.from(existing.requestHash).equals(digest)) throw new IncidentBatchConflictError();
		const items = await tx.select().from(schema.syncIngestionBatchItems)
			.where(eq(schema.syncIngestionBatchItems.batchId, existing.id)).orderBy(asc(schema.syncIngestionBatchItems.position)).limit(200);
		return { created: false, batch: projectBatch(existing, items, input.duplicateCount) };
	});
}

export function getIncidentBatchForCreator(db: Db, creatorId: string, requestId: string) {
	return readBatch(db, creatorId, requestId, 0);
}

export interface IncidentActiveBatchSummary {
	readonly id: string;
	readonly requestId: string;
	readonly status: BatchStatus;
	readonly totalItems: number;
	readonly completedItems: number;
	readonly createdAt: Date;
}

export interface IncidentQueueSummary {
	readonly activeBatches: number;
	readonly totalItems: number;
	readonly completedItems: number;
	readonly queuedItems: number;
	readonly processingItems: number;
}

export function listActiveIncidentBatchesForCreator(db: Db, creatorId: string) {
	const b = schema.syncIngestionBatches;
	return incidentBatchSummaries(db).where(and(eq(b.createdBy, creatorId), eq(b.csvImport, false), inArray(b.status, activeBatchStatuses)))
		.orderBy(asc(b.createdAt)).limit(50);
}

export function listRecentIncidentBatchesForCreator(db: Db, creatorId: string) {
	const b = schema.syncIngestionBatches;
	return incidentBatchSummaries(db).where(and(eq(b.createdBy, creatorId), eq(b.csvImport, false), isNotNull(b.finishedAt), isNull(b.itemsPurgedAt)))
		.orderBy(sql`${b.createdAt} DESC NULLS LAST`).limit(20);
}

function incidentBatchSummaries(db: Db) {
	const b = schema.syncIngestionBatches;
	return db.select({ id: b.id, requestId: b.requestId, status: sql<IncidentActiveBatchSummary['status']>`${b.status}`,
		totalItems: b.totalItems, completedItems: b.completedItems, createdAt: b.createdAt }).from(b);
}

/** Queue-level counts expose no incident IDs and include every active batch. */
export async function getIncidentQueueSummary(db: Db): Promise<IncidentQueueSummary> {
	const [summary] = await db.select({
		activeBatches: sql<number>`count(DISTINCT ${schema.syncIngestionBatches.id})::int`,
		totalItems: sql<number>`count(${schema.syncIngestionBatchItems.id})::int`,
		completedItems: sql<number>`count(${schema.syncIngestionBatchItems.id}) FILTER (WHERE ${schema.syncIngestionBatchItems.status} IN ('succeeded','not_found','failed','expired','cancelled'))::int`,
		queuedItems: sql<number>`count(${schema.syncIngestionBatchItems.id}) FILTER (WHERE ${schema.syncIngestionBatchItems.status}='queued')::int`,
		processingItems: sql<number>`count(${schema.syncIngestionBatchItems.id}) FILTER (WHERE ${schema.syncIngestionBatchItems.status}='processing')::int`
	}).from(schema.syncIngestionBatches).leftJoin(schema.syncIngestionBatchItems,
		eq(schema.syncIngestionBatchItems.batchId, schema.syncIngestionBatches.id))
		.where(and(inArray(schema.syncIngestionBatches.status, activeBatchStatuses), eq(schema.syncIngestionBatches.csvImport, false)));
	return { activeBatches: summary?.activeBatches ?? 0, totalItems: summary?.totalItems ?? 0,
		completedItems: summary?.completedItems ?? 0, queuedItems: summary?.queuedItems ?? 0,
		processingItems: summary?.processingItems ?? 0 };
}

export class IncidentBatchNotCancellableError extends Error {
	constructor() { super('incident_batch_not_cancellable'); }
}

/** Cancel queued items; an already claimed provider request may finish before the batch closes. */
export async function cancelIncidentBatchForCreator(db: Db, input: {
	readonly creatorId: string;
	readonly requestId: string;
	readonly auditRequestId: string;
}): Promise<IncidentBatchView> {
	return db.transaction(async (tx) => {
		const [batch] = await tx.select().from(schema.syncIngestionBatches).where(and(
			eq(schema.syncIngestionBatches.createdBy, input.creatorId),
			eq(schema.syncIngestionBatches.requestId, input.requestId), eq(schema.syncIngestionBatches.csvImport, false)
		)).for('update').limit(1);
		if (!batch) throw new IncidentBatchNotCancellableError();
		if (batch.status === 'cancelled' || batch.status === 'cancelling') {
			const current = await readBatch(tx, input.creatorId, input.requestId, 0);
			if (!current) throw new IncidentBatchNotCancellableError();
			return current;
		}
		if (batch.status !== 'queued' && batch.status !== 'processing') throw new IncidentBatchNotCancellableError();

		const cancelledAt = new Date();
		const [processing] = await tx.select({ id: schema.syncIngestionBatchItems.id }).from(schema.syncIngestionBatchItems)
			.where(and(eq(schema.syncIngestionBatchItems.batchId, batch.id), eq(schema.syncIngestionBatchItems.status, 'processing')))
			.limit(1);
		await tx.update(schema.syncIngestionBatches).set({
			status: 'cancelling', cancelRequestedAt: batch.cancelRequestedAt ?? cancelledAt,
			finishedAt: null
		}).where(eq(schema.syncIngestionBatches.id, batch.id));
		await appendAuditEvent(tx, { actorId: input.creatorId, action: 'sync.incident_batch_cancelled',
			targetId: batch.id, requestId: input.auditRequestId,
			metadata: { inFlightItem: Boolean(processing) } });
		const current = await readBatch(tx, input.creatorId, input.requestId, 0);
		if (!current) throw new IncidentBatchNotCancellableError();
		return current;
	});
}
