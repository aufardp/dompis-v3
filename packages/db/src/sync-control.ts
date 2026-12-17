import { eq, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import * as schema from './schema';

type SyncControlDatabase = BunSQLDatabase<typeof schema>;
type SyncControlReader = Pick<SyncControlDatabase, 'select'>;
type SyncControlWriter = Pick<SyncControlDatabase, 'select' | 'update'>;
type SyncHeartbeatWriter = Pick<SyncControlDatabase, 'insert'>;

export interface SyncControlState {
	readonly pollingEnabled: boolean;
	readonly requestsPerMinute: number;
	readonly updatedAt: Date;
	readonly revision: number;
	readonly updatedBy: string | null;
}

export interface SyncWorkerHeartbeat {
	readonly workerId: string;
	readonly heartbeatAt: Date;
	readonly appliedControlRevision: number;
	readonly workerRssMb: number;
	readonly workerHeapUsedMb: number;
	readonly workerExternalMb: number;
	readonly workerUptimeSeconds: number;
}

export interface SyncControlPatch {
	readonly pollingEnabled?: boolean;
	readonly requestsPerMinute?: number;
	readonly updatedBy: string;
}

/** Read the singleton control record; a missing/malformed row is an operational error. */
export async function readSyncControl(database: SyncControlReader): Promise<SyncControlState> {
	const [control] = await database.select({
		pollingEnabled: schema.syncControl.pollingEnabled,
		requestsPerMinute: schema.syncControl.requestsPerMinute,
		updatedAt: schema.syncControl.updatedAt,
		revision: schema.syncControl.revision,
		updatedBy: schema.syncControl.updatedBy
	}).from(schema.syncControl).where(eq(schema.syncControl.singleton, true)).limit(1);
	if (!control || !Number.isSafeInteger(control.requestsPerMinute) || control.requestsPerMinute < 1 || control.requestsPerMinute > 50 ||
		!Number.isSafeInteger(control.revision) || control.revision < 1) {
		throw new Error('sync_control_unavailable');
	}
	return control;
}

/** Lock the singleton and apply a validated patch within the caller's transaction. */
export async function updateSyncControlRow(
	transaction: SyncControlWriter,
	patch: SyncControlPatch
): Promise<{ readonly before: SyncControlState; readonly after: SyncControlState }> {
	const [current] = await transaction.select({
		pollingEnabled: schema.syncControl.pollingEnabled,
		requestsPerMinute: schema.syncControl.requestsPerMinute,
		updatedAt: schema.syncControl.updatedAt,
		revision: schema.syncControl.revision,
		updatedBy: schema.syncControl.updatedBy
	}).from(schema.syncControl).where(eq(schema.syncControl.singleton, true)).for('update').limit(1);
	if (!current) throw new Error('sync_control_unavailable');
	if (patch.requestsPerMinute !== undefined && (!Number.isSafeInteger(patch.requestsPerMinute) || patch.requestsPerMinute < 1 || patch.requestsPerMinute > 50)) {
		throw new Error('sync_control_rate_invalid');
	}
	const pollingEnabled = patch.pollingEnabled ?? current.pollingEnabled;
	const requestsPerMinute = patch.requestsPerMinute ?? current.requestsPerMinute;
	if (pollingEnabled === current.pollingEnabled && requestsPerMinute === current.requestsPerMinute) {
		return { before: current, after: current };
	}
	const [updated] = await transaction.update(schema.syncControl).set({
		pollingEnabled,
		requestsPerMinute,
		updatedBy: patch.updatedBy,
		updatedAt: new Date(),
		revision: sql`${schema.syncControl.revision} + 1`
	}).where(eq(schema.syncControl.singleton, true)).returning({
		pollingEnabled: schema.syncControl.pollingEnabled,
		requestsPerMinute: schema.syncControl.requestsPerMinute,
		updatedAt: schema.syncControl.updatedAt,
		revision: schema.syncControl.revision,
		updatedBy: schema.syncControl.updatedBy
	});
	if (!updated) throw new Error('sync_control_update_failed');
	return { before: current, after: updated };
}

export async function readSyncWorkerHeartbeat(database: SyncControlReader): Promise<SyncWorkerHeartbeat | null> {
	const [heartbeat] = await database.select({
		workerId: schema.syncWorkerHeartbeats.workerId,
		heartbeatAt: schema.syncWorkerHeartbeats.heartbeatAt,
		appliedControlRevision: schema.syncWorkerHeartbeats.appliedControlRevision,
		workerRssMb: schema.syncWorkerHeartbeats.workerRssMb,
		workerHeapUsedMb: schema.syncWorkerHeartbeats.workerHeapUsedMb,
		workerExternalMb: schema.syncWorkerHeartbeats.workerExternalMb,
		workerUptimeSeconds: schema.syncWorkerHeartbeats.workerUptimeSeconds
	}).from(schema.syncWorkerHeartbeats).where(eq(schema.syncWorkerHeartbeats.singleton, true)).limit(1);
	return heartbeat ?? null;
}

export async function writeSyncWorkerHeartbeat(
	database: SyncHeartbeatWriter,
	workerId: string,
	appliedControlRevision: number
): Promise<void> {
	if (!Number.isSafeInteger(appliedControlRevision) || appliedControlRevision < 1) throw new Error('sync_control_revision_invalid');
	await database.insert(schema.syncWorkerHeartbeats).values({
		singleton: true,
		workerId,
		appliedControlRevision,
		heartbeatAt: new Date()
	}).onConflictDoUpdate({
		target: schema.syncWorkerHeartbeats.singleton,
		set: { workerId, appliedControlRevision, heartbeatAt: new Date() }
	});
}
