import type { SQL } from 'bun';

export interface NossaSyncControlState {
	readonly pollingEnabled: boolean;
	readonly requestsPerMinute: number;
	readonly revision: number;
}

export async function readNossaSyncControl(database: SQL): Promise<NossaSyncControlState> {
	const [control] = await database<NossaSyncControlState[]>`SELECT polling_enabled AS "pollingEnabled",
		requests_per_minute AS "requestsPerMinute", revision::integer AS revision
		FROM public.sync_control WHERE singleton=true`;
	if (!control || !Number.isSafeInteger(control.requestsPerMinute) || control.requestsPerMinute < 1 || control.requestsPerMinute > 50 ||
		!Number.isSafeInteger(control.revision) || control.revision < 1) throw new Error('sync_control_unavailable');
	return control;
}

export async function writeNossaSyncHeartbeat(database: SQL, workerId: string, controlRevision: number): Promise<void> {
	if (!Number.isSafeInteger(controlRevision) || controlRevision < 1) throw new Error('sync_control_revision_invalid');
	await database`INSERT INTO public.sync_worker_heartbeats(singleton,worker_id,heartbeat_at,applied_control_revision)
		VALUES(true,${workerId}::uuid,clock_timestamp(),${controlRevision}::bigint)
		ON CONFLICT(singleton) DO UPDATE SET worker_id=EXCLUDED.worker_id, heartbeat_at=clock_timestamp(),
		applied_control_revision=EXCLUDED.applied_control_revision`;
}
