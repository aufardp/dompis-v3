import { createHash } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { appendAuditEvent } from './audit';
import * as schema from './schema';

type Db = BunSQLDatabase<typeof schema>;
type BatchStatus = 'queued' | 'processing' | 'succeeded' | 'partial' | 'failed' | 'expired';
type ItemStatus = 'queued' | 'processing' | 'succeeded' | 'not_found' | 'failed' | 'expired';

export interface IncidentBatchItemView {
	readonly incident: string;
	readonly status: ItemStatus;
	readonly attempts: number;
	readonly lookupEndpoint: string | null;
	readonly sourceEndpoint: string | null;
	readonly outcome: string | null;
	readonly errorCode: string | null;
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
	readonly createdAt: Date;
	readonly startedAt: Date | null;
	readonly finishedAt: Date | null;
	readonly expiresAt: Date;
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
		createdAt: batch.createdAt, startedAt: batch.startedAt, finishedAt: batch.finishedAt,
		expiresAt: batch.expiresAt, duplicateCount,
		items: items.map((item) => ({ incident: item.incident, status: item.status as ItemStatus,
			attempts: item.attempts, lookupEndpoint: item.status === 'processing' ? item.lookupEndpoint : null,
			sourceEndpoint: item.sourceEndpoint, outcome: item.outcome,
			errorCode: item.errorCode, startedAt: item.startedAt, finishedAt: item.finishedAt }))
	};
}

async function readBatch(db: Db, creatorId: string, requestId: string, duplicateCount: number) {
	const [batch] = await db.select().from(schema.syncIngestionBatches).where(and(
		eq(schema.syncIngestionBatches.createdBy, creatorId), eq(schema.syncIngestionBatches.requestId, requestId)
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
			eq(schema.syncIngestionBatches.createdBy, input.creatorId), eq(schema.syncIngestionBatches.requestId, input.requestId)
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
