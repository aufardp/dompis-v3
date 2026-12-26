import type { SQL } from 'bun';

export interface NossaSyncControlState {
	readonly pollingEnabled: boolean;
	readonly requestsPerMinute: number;
	readonly revision: number;
	readonly incidentFocusUntil: Date | null;
	readonly incidentFocusBatchId: string | null;
}

export async function readNossaSyncControl(database: SQL): Promise<NossaSyncControlState> {
	const [control] = await database<NossaSyncControlState[]>`SELECT polling_enabled AS "pollingEnabled",
		requests_per_minute AS "requestsPerMinute", revision::integer AS revision,
		incident_focus_until AS "incidentFocusUntil", incident_focus_batch_id AS "incidentFocusBatchId"
		FROM public.sync_control WHERE singleton=true`;
	if (!control || !Number.isSafeInteger(control.requestsPerMinute) || control.requestsPerMinute < 1 || control.requestsPerMinute > 50 ||
		!Number.isSafeInteger(control.revision) || control.revision < 1 ||
		(control.incidentFocusUntil !== null && (!(control.incidentFocusUntil instanceof Date) || !Number.isFinite(control.incidentFocusUntil.getTime())))) {
		throw new Error('sync_control_unavailable');
	}
	return control;
}

export async function writeNossaSyncHeartbeat(database: SQL, workerId: string, controlRevision: number): Promise<void> {
	if (!Number.isSafeInteger(controlRevision) || controlRevision < 1) throw new Error('sync_control_revision_invalid');
	const memory = process.memoryUsage();
	const megabytes = (bytes: number) => Math.max(0, Math.round(bytes / (1024 * 1024)));
	const rssMb = megabytes(memory.rss);
	const heapUsedMb = megabytes(memory.heapUsed);
	const externalMb = megabytes(memory.external);
	const uptimeSeconds = Math.max(0, Math.floor(process.uptime()));
	await database`INSERT INTO public.sync_worker_heartbeats(singleton,worker_id,heartbeat_at,applied_control_revision,
		worker_rss_mb,worker_heap_used_mb,worker_external_mb,worker_uptime_seconds)
		VALUES(true,${workerId}::uuid,clock_timestamp(),${controlRevision}::bigint,${rssMb},${heapUsedMb},${externalMb},${uptimeSeconds})
		ON CONFLICT(singleton) DO UPDATE SET worker_id=EXCLUDED.worker_id, heartbeat_at=clock_timestamp(),
		applied_control_revision=EXCLUDED.applied_control_revision,worker_rss_mb=EXCLUDED.worker_rss_mb,
		worker_heap_used_mb=EXCLUDED.worker_heap_used_mb,worker_external_mb=EXCLUDED.worker_external_mb,
		worker_uptime_seconds=EXCLUDED.worker_uptime_seconds`;
}
