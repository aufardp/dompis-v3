import type { SQL } from 'bun';
import type { NossaSyncRunResult } from './nossa-sync-run';

const leaseMilliseconds = 5 * 60_000;
const terminalRetentionMilliseconds = 24 * 60 * 60_000;
type ExactRun = NossaSyncRunResult;
type ExactLookup = (input: { readonly resource: 'nossa' | 'nossa_closed'; readonly incident: string }) => Promise<ExactRun | null | undefined>;
type ItemStatus = 'succeeded' | 'not_found' | 'failed' | 'cancelled';

interface ClaimedItem {
	readonly id: string;
	readonly batchId: string;
	readonly incident: string;
	readonly attempts: number;
	readonly lookupEndpoint: 'nossa' | 'nossa_closed' | null;
}

/** Expire stale work, claim at most one incident, and execute it outside all database transactions. */
export async function processOneNossaIncidentBatchItem(database: SQL, workerId: string, now: number, lookup: ExactLookup): Promise<boolean> {
	await expireStaleNossaIncidentBatches(database);
	const item = await database.begin(async (tx) => {
		const [claim] = await tx<ClaimedItem[]>`WITH candidate AS (
			SELECT i.id FROM public.sync_ingestion_batch_items i JOIN public.sync_ingestion_batches b ON b.id=i.batch_id
			WHERE b.expires_at>clock_timestamp() AND b.cancel_requested_at IS NULL AND b.status IN ('queued','processing')
				AND (i.status='queued' OR (i.status='processing' AND i.lease_until<=clock_timestamp()))
			ORDER BY i.created_at,i.position FOR UPDATE OF b,i SKIP LOCKED LIMIT 1
		) UPDATE public.sync_ingestion_batch_items i SET status='processing',
			lease_worker_id=${workerId}::uuid,lease_until=clock_timestamp()+(${leaseMilliseconds}::integer*interval '1 millisecond'),
			error_code=NULL,
			started_at=COALESCE(i.started_at,clock_timestamp()) FROM candidate c WHERE i.id=c.id
			RETURNING i.id,i.batch_id AS "batchId",i.incident,i.attempts,i.lookup_endpoint AS "lookupEndpoint"`;
		if (!claim) return null;
		await tx`UPDATE public.sync_ingestion_batches SET status='processing',started_at=COALESCE(started_at,clock_timestamp()) WHERE id=${claim.batchId}::uuid AND status='queued'`;
		return claim;
	});
	if (!item) {
		await purgeTerminalBatchItems(database, now);
		return false;
	}

	let selected: { result: ExactRun; endpoint: 'nossa' | 'nossa_closed' } | null = null;
	let failureCode = 'exact_lookup_failed';
	let bothEndpointsConfirmedMiss = true;
	let cancellationRequested = false;
	let finalStatus: ItemStatus = 'failed';
	let attempts = 0;
	const endpoints = item.lookupEndpoint === 'nossa_closed' ? ['nossa_closed'] as const : ['nossa', 'nossa_closed'] as const;
	for (const endpoint of endpoints) {
		const [batch] = await database`SELECT cancel_requested_at FROM public.sync_ingestion_batches
			WHERE id=${item.batchId}::uuid`;
		if (batch?.cancel_requested_at) { cancellationRequested = true; break; }
		try {
			const result = await lookup({ resource: endpoint, incident: item.incident });
			if (result === null) {
				bothEndpointsConfirmedMiss = false;
				failureCode = 'waiting_for_poll_slot';
				break;
			}
			attempts += result?.telemetry.upstreamAttempts ?? 0;
			if (!result || result.scanState !== 'observed_end' || result.rejected > 0) {
				bothEndpointsConfirmedMiss = false;
				failureCode = safeErrorCode(result?.failureReason);
				break;
			}
			if (result.observations.length > 0) {
				if (result.projected < 1) { bothEndpointsConfirmedMiss = false; failureCode = 'incident_projection_rejected'; break; }
				selected = { result, endpoint };
				break;
			}
			if (endpoint === 'nossa') {
				// Persist a confirmed empty Open lookup so a Closed timeout does not
				// make the next attempt spend another provider request on Open.
				await database`UPDATE public.sync_ingestion_batch_items SET lookup_endpoint='nossa_closed'
					WHERE id=${item.id}::uuid AND status='processing' AND lease_worker_id=${workerId}::uuid`;
			}
		} catch {
			bothEndpointsConfirmedMiss = false;
			failureCode = 'exact_lookup_failed';
			break;
		}
	}

	if (selected) {
		finalStatus = 'succeeded';
		const outcome = selected.result.inserted > 0 ? 'inserted' : selected.result.updated > 0 ? 'updated' : 'unchanged';
		await finishItem(database, workerId, item, attempts, { status: 'succeeded', endpoint: selected.endpoint, runId: selected.result.runId, outcome, errorCode: null });
	} else if (cancellationRequested || await isIncidentBatchCancellationRequested(database, item.batchId)) {
		finalStatus = 'cancelled';
		await finishItem(database, workerId, item, attempts, { status: 'cancelled', endpoint: null, runId: null, outcome: null, errorCode: 'cancelled_by_user' });
	} else if (!bothEndpointsConfirmedMiss) {
		const gated = ['waiting_for_poll_slot', 'circuit_open', 'unauthorized', 'http_429', 'rate_limited', 'request_gate_unavailable'].includes(failureCode);
		const retryable = ['transport_timeout', 'transport_exhausted', 'transport_dns', 'transport_connection', 'transport_tls'].includes(failureCode);
		if (gated || (retryable && attempts > 0 && item.attempts + attempts < 3) || !(await isPollingEnabled(database))) {
			await database`UPDATE public.sync_ingestion_batch_items
				SET attempts=attempts+${attempts},lease_until=clock_timestamp()+CASE WHEN ${failureCode === 'waiting_for_poll_slot'} THEN interval '8 seconds' ELSE interval '1 minute' END,error_code=${failureCode}
				WHERE id=${item.id}::uuid AND status='processing' AND lease_worker_id=${workerId}::uuid`;
			return true;
		}
		finalStatus = 'failed';
		await finishItem(database, workerId, item, attempts, { status: 'failed', endpoint: null, runId: null, outcome: null, errorCode: failureCode });
	} else if (bothEndpointsConfirmedMiss) {
		finalStatus = 'not_found';
		await finishItem(database, workerId, item, attempts, { status: 'not_found', endpoint: null, runId: null, outcome: null, errorCode: null });
	} else {
		finalStatus = 'failed';
		await finishItem(database, workerId, item, attempts, { status: 'failed', endpoint: null, runId: null, outcome: null, errorCode: failureCode });
	}
	console.info({ event: 'nossa_incident_batch_item_finished', batchId: item.batchId, status: finalStatus });
	await purgeTerminalBatchItems(database, now);
	return true;
}

export async function expireStaleNossaIncidentBatches(database: SQL): Promise<void> {
	await database.begin(async (tx) => {
		await tx`UPDATE public.sync_ingestion_batch_items i SET status='cancelled',lease_worker_id=NULL,lease_until=NULL,
			finished_at=clock_timestamp(),error_code='cancelled_by_user'
			FROM public.sync_ingestion_batches b WHERE i.batch_id=b.id AND b.cancel_requested_at IS NOT NULL
			AND (i.status='queued' OR (i.status='processing' AND i.lease_until<=clock_timestamp()))`;
		await tx`UPDATE public.sync_ingestion_batches b SET
			completed_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status IN ('succeeded','not_found','failed','expired','cancelled')),
			succeeded_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='succeeded'),
			not_found_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='not_found'),
			failed_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='failed'),
			expired_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='expired'),
			cancelled_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='cancelled'),
			status=CASE WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status IN ('queued','processing'))=0 THEN 'cancelled' ELSE 'cancelling' END,
			finished_at=CASE WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status IN ('queued','processing'))=0 THEN COALESCE(b.finished_at,clock_timestamp()) ELSE NULL END
			WHERE b.cancel_requested_at IS NOT NULL AND b.status IN ('cancelling','cancelled') AND b.items_purged_at IS NULL`;
		await tx`UPDATE public.sync_ingestion_batch_items i SET status='expired',lease_worker_id=NULL,lease_until=NULL,
			finished_at=clock_timestamp(),error_code='batch_expired'
			FROM public.sync_ingestion_batches b WHERE i.batch_id=b.id AND b.cancel_requested_at IS NULL AND b.expires_at<=clock_timestamp()
			AND (i.status='queued' OR (i.status='processing' AND i.lease_until<=clock_timestamp()))`;
		await tx`UPDATE public.sync_ingestion_batches b SET
			completed_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status IN ('succeeded','not_found','failed','expired','cancelled')),
			succeeded_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='succeeded'),
			not_found_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='not_found'),
			failed_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='failed'),
			expired_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='expired'),
			cancelled_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='cancelled'),
			status=CASE WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status IN ('queued','processing'))=0
				THEN CASE WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='expired')=b.total_items THEN 'expired'
				WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='succeeded')=b.total_items THEN 'succeeded' ELSE 'partial' END
				ELSE 'processing' END,
			finished_at=CASE WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status IN ('queued','processing'))=0 THEN COALESCE(b.finished_at,clock_timestamp()) ELSE NULL END
			WHERE b.cancel_requested_at IS NULL AND b.items_purged_at IS NULL AND b.expires_at<=clock_timestamp()`;
	});
}

export async function maintainNossaIncidentBatchQueue(database: SQL, now: number): Promise<void> {
	await expireStaleNossaIncidentBatches(database);
	await purgeTerminalBatchItems(database, now);
}

async function isPollingEnabled(database: SQL): Promise<boolean> {
	const [control] = await database`SELECT polling_enabled AS enabled FROM public.sync_control WHERE singleton=true`;
	return control?.enabled === true;
}

async function isIncidentBatchCancellationRequested(database: SQL, batchId: string): Promise<boolean> {
	const [batch] = await database`SELECT cancel_requested_at FROM public.sync_ingestion_batches WHERE id=${batchId}::uuid`;
	return Boolean(batch?.cancel_requested_at);
}

function safeErrorCode(reason: string | undefined): string {
	if (!reason) return 'exact_lookup_failed';
	if (reason === 'row_rejected') return 'exact_response_rejected';
	if (reason === 'incident_not_found') return 'not_found';
	return /^[a-z][a-z0-9_]{0,63}$/.test(reason) ? reason : 'exact_lookup_failed';
}

async function finishItem(database: SQL, workerId: string, item: ClaimedItem, attempts: number, result: {
	readonly status: ItemStatus; readonly endpoint: 'nossa' | 'nossa_closed' | null;
	readonly runId: string | null; readonly outcome: 'inserted' | 'updated' | 'unchanged' | null; readonly errorCode: string | null;
}): Promise<void> {
	await database.begin(async (tx) => {
		const updated = await tx`UPDATE public.sync_ingestion_batch_items SET status=${result.status},attempts=attempts+${attempts},lookup_endpoint=NULL,lease_worker_id=NULL,lease_until=NULL,
			source_endpoint=${result.endpoint},run_id=${result.runId}::uuid,outcome=${result.outcome},error_code=${result.errorCode},finished_at=clock_timestamp()
			WHERE id=${item.id}::uuid AND status='processing' AND lease_worker_id=${workerId}::uuid RETURNING batch_id`;
		if (updated.length !== 1) throw new Error('incident_batch_item_lease_lost');
		const batchId = String(updated[0]!.batch_id);
		const [batchBeforeCounts] = await tx`SELECT cancel_requested_at FROM public.sync_ingestion_batches WHERE id=${batchId}::uuid`;
		if (batchBeforeCounts?.cancel_requested_at) {
			await tx`UPDATE public.sync_ingestion_batch_items SET status='cancelled',finished_at=clock_timestamp(),error_code='cancelled_by_user'
				WHERE batch_id=${batchId}::uuid AND status='queued'`;
		}
		await tx`UPDATE public.sync_ingestion_batches b SET
			completed_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status IN ('succeeded','not_found','failed','expired','cancelled')),
			succeeded_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='succeeded'),
			not_found_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='not_found'),
			failed_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='failed'),
			expired_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='expired'),
			cancelled_items=(SELECT count(*)::int FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='cancelled'),
			status=CASE WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status IN ('queued','processing'))=0
				THEN CASE WHEN b.cancel_requested_at IS NOT NULL THEN 'cancelled'
				WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='succeeded')=b.total_items THEN 'succeeded'
				WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status='failed')=b.total_items THEN 'failed'
				ELSE 'partial' END WHEN b.cancel_requested_at IS NOT NULL THEN 'cancelling' ELSE 'processing' END,
			finished_at=CASE WHEN (SELECT count(*) FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id AND i.status IN ('queued','processing'))=0 THEN clock_timestamp() ELSE NULL END
			WHERE b.id=${batchId}::uuid`;
	});
}

async function purgeTerminalBatchItems(database: SQL, now: number): Promise<void> {
	await database.begin(async (tx) => {
		await tx`DELETE FROM public.sync_ingestion_batch_items i USING public.sync_ingestion_batches b
			WHERE i.batch_id=b.id AND b.finished_at IS NOT NULL
			AND b.finished_at <= ${new Date(now - terminalRetentionMilliseconds)}
			AND b.items_purged_at IS NULL`;
		await tx`UPDATE public.sync_ingestion_batches SET items_purged_at=clock_timestamp()
			WHERE finished_at IS NOT NULL AND finished_at <= ${new Date(now - terminalRetentionMilliseconds)} AND items_purged_at IS NULL`;
	});
}
