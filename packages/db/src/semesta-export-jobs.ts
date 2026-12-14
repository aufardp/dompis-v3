import { and, count, desc, eq, gt, inArray, lt, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import type { SemestaExportFilters } from './schema';
import { appendAuditEvent } from './audit';
import * as schema from './schema';

type Db = BunSQLDatabase<typeof schema>;
export type SemestaExportFormat = 'csv_zip' | 'xlsx' | 'source_zip';
export type SemestaExportStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'expired';
const JOB_TTL_MS = 24 * 60 * 60 * 1000;
const LEASE_MS = 5 * 60 * 1000;
const MAX_ACTIVE_PER_USER = 2;

export interface SemestaExportJobView {
	readonly id: string;
	readonly format: SemestaExportFormat;
	readonly status: SemestaExportStatus;
	readonly rowsWritten: number;
	readonly fileSize: number | null;
	readonly createdAt: Date;
	readonly finishedAt: Date | null;
	readonly expiresAt: Date;
	readonly failureCode: string | null;
}

function toView(row: typeof schema.semestaExportJobs.$inferSelect): SemestaExportJobView {
	return {
		id: row.id, format: row.format as SemestaExportFormat, status: row.status as SemestaExportStatus,
		rowsWritten: row.rowsWritten, fileSize: row.fileSize, createdAt: row.createdAt,
		finishedAt: row.finishedAt, expiresAt: row.expiresAt, failureCode: row.failureCode
	};
}

export class SemestaExportLimitError extends Error {
	constructor() { super('semesta_export_active_limit'); }
}

export async function createSemestaExportJob(db: Db, input: {
	readonly createdBy: string;
	readonly scopeVersion: number;
	readonly filters: SemestaExportFilters;
	readonly format: SemestaExportFormat;
	readonly report?: 'detail_wo_hi';
	readonly auditRequestId: string;
	now?: Date;
}): Promise<SemestaExportJobView> {
	const now = input.now ?? new Date();
	return db.transaction(async (tx) => {
		await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.createdBy}, 0))`);
		const [active] = await tx.select({ total: count() }).from(schema.semestaExportJobs).where(and(
			eq(schema.semestaExportJobs.createdBy, input.createdBy),
			inArray(schema.semestaExportJobs.status, ['queued', 'running'])
		));
		if ((active?.total ?? 0) >= MAX_ACTIVE_PER_USER) throw new SemestaExportLimitError();
		const [row] = await tx.insert(schema.semestaExportJobs).values({
			createdBy: input.createdBy, scopeVersion: input.scopeVersion,
			filters: sql`${JSON.stringify(input.filters)}::jsonb`,
			format: input.format, expiresAt: new Date(now.getTime() + JOB_TTL_MS)
		}).returning();
		if (!row) throw new Error('semesta_export_create_failed');
		await appendAuditEvent(tx, { actorId: input.createdBy,
			action: input.report === 'detail_wo_hi' ? 'detail_wo_hi.export.queued' : input.format === 'source_zip' ? 'semesta.export.source_payload_queued' : 'semesta.export.queued',
			targetId: row.id, requestId: input.auditRequestId, metadata: { format: input.format, report: input.report ?? 'semesta' } });
		return toView(row);
	});
}

export async function getSemestaExportJobForCreator(db: Db, id: string, creatorId: string) {
	const [row] = await db.select().from(schema.semestaExportJobs).where(and(
		eq(schema.semestaExportJobs.id, id), eq(schema.semestaExportJobs.createdBy, creatorId)
	)).limit(1);
	return row ?? null;
}

export function listSemestaExportJobsForCreator(db: Db, creatorId: string, limit = 5) {
	return db.select().from(schema.semestaExportJobs)
		.where(and(
			eq(schema.semestaExportJobs.createdBy, creatorId),
			gt(schema.semestaExportJobs.expiresAt, new Date()),
			inArray(schema.semestaExportJobs.status, ['queued', 'running', 'succeeded', 'failed'])
		))
		.orderBy(desc(schema.semestaExportJobs.createdAt)).limit(limit);
}

export async function listUnexpiredSemestaExportArtifactKeys(db: Db, now = new Date()): Promise<string[]> {
	const rows = await db.select({ artifactKey: schema.semestaExportJobs.artifactKey }).from(schema.semestaExportJobs)
		.where(and(eq(schema.semestaExportJobs.status, 'succeeded'), gt(schema.semestaExportJobs.expiresAt, now)));
	return rows.flatMap((row) => row.artifactKey ? [row.artifactKey] : []);
}

export async function claimSemestaExportJob(db: Db, workerId: string, now = new Date()) {
	return db.transaction(async (tx) => {
		const [row] = await tx.select().from(schema.semestaExportJobs).where(and(
			or(eq(schema.semestaExportJobs.status, 'queued'), and(
				eq(schema.semestaExportJobs.status, 'running'), lt(schema.semestaExportJobs.leaseUntil, now)
			)),
				gt(schema.semestaExportJobs.expiresAt, now)
		)).orderBy(schema.semestaExportJobs.createdAt).for('update', { skipLocked: true }).limit(1);
		if (!row) return null;
		const [claimed] = await tx.update(schema.semestaExportJobs).set({
			status: 'running', leaseWorkerId: workerId, leaseUntil: new Date(now.getTime() + LEASE_MS),
			startedAt: row.startedAt ?? now, finishedAt: null, updatedAt: now
		}).where(eq(schema.semestaExportJobs.id, row.id)).returning();
		return claimed ?? null;
	});
}

export async function reportSemestaExportProgress(db: Db, id: string, workerId: string, rowsWritten: number, now = new Date()): Promise<boolean> {
	const [row] = await db.update(schema.semestaExportJobs).set({
		rowsWritten, leaseUntil: new Date(now.getTime() + LEASE_MS), updatedAt: now
	}).where(and(eq(schema.semestaExportJobs.id, id), eq(schema.semestaExportJobs.status, 'running'),
			eq(schema.semestaExportJobs.leaseWorkerId, workerId), gt(schema.semestaExportJobs.expiresAt, now))).returning({ id: schema.semestaExportJobs.id });
	return Boolean(row);
}

export async function completeSemestaExportJob(db: Db, input: {
	readonly id: string; readonly workerId: string; readonly artifactKey: string; readonly fileSize: number; readonly rowsWritten: number; readonly now?: Date;
}): Promise<boolean> {
	const now = input.now ?? new Date();
	const [row] = await db.update(schema.semestaExportJobs).set({
		status: 'succeeded', artifactKey: input.artifactKey, fileSize: input.fileSize,
		rowsWritten: input.rowsWritten, finishedAt: now, leaseWorkerId: null, leaseUntil: null, updatedAt: now
	}).where(and(eq(schema.semestaExportJobs.id, input.id), eq(schema.semestaExportJobs.status, 'running'),
		eq(schema.semestaExportJobs.leaseWorkerId, input.workerId), gt(schema.semestaExportJobs.expiresAt, now))).returning({ id: schema.semestaExportJobs.id });
	return Boolean(row);
}

export async function failSemestaExportJob(db: Db, id: string, workerId: string, failureCode: string, now = new Date()): Promise<boolean> {
	const [row] = await db.update(schema.semestaExportJobs).set({
		status: 'failed', failureCode, artifactKey: null, fileSize: null, finishedAt: now,
		leaseWorkerId: null, leaseUntil: null, updatedAt: now
	}).where(and(eq(schema.semestaExportJobs.id, id), eq(schema.semestaExportJobs.status, 'running'),
		eq(schema.semestaExportJobs.leaseWorkerId, workerId))).returning({ id: schema.semestaExportJobs.id });
	return Boolean(row);
}

export async function expireSemestaExportJobs(db: Db, now = new Date(), limit = 100): Promise<string[]> {
	return db.transaction(async (tx) => {
		const rows = await tx.select({ id: schema.semestaExportJobs.id, artifactKey: schema.semestaExportJobs.artifactKey })
			.from(schema.semestaExportJobs).where(and(lt(schema.semestaExportJobs.expiresAt, now),
				inArray(schema.semestaExportJobs.status, ['queued', 'running', 'succeeded', 'failed'])))
			.orderBy(schema.semestaExportJobs.expiresAt).for('update', { skipLocked: true }).limit(limit);
		if (!rows.length) return [];
		await tx.update(schema.semestaExportJobs).set({
			status: 'expired', artifactKey: null, fileSize: null, finishedAt: now,
			leaseWorkerId: null, leaseUntil: null, updatedAt: now
		}).where(inArray(schema.semestaExportJobs.id, rows.map((row) => row.id)));
		return rows.flatMap((row) => row.artifactKey ? [row.artifactKey] : []);
	});
}
