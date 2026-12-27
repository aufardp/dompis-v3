import type { SQL, TransactionSQL } from 'bun';
import type { NossaIncidentCsvBatch } from './nossa-incident-csv';
import { NossaIncidentCsvDatabaseBusy, type PersistNossaIncidentDecision } from './nossa-sync-cycle';
import type { NossaSyncRunResult } from './nossa-sync-run';

const leaseMilliseconds = 5 * 60_000;
const terminalRetentionMilliseconds = 24 * 60 * 60_000;
type ExactRun = NossaSyncRunResult;
type ExactLookup = (input: { readonly resource: 'nossa' | 'nossa_closed'; readonly incident: string; readonly persistDecision?: PersistNossaIncidentDecision }) => Promise<ExactRun | null | undefined>;
/** Only a validated, empty, completed physical lookup may serve as deletion evidence. */
export function isConfirmedIncidentAbsence(result: ExactRun): boolean {
	return result.scanState === 'observed_end' && result.confirmsIncidentAbsence === true && !result.failureReason && result.pagesFetched === 1 &&
		result.rejected === 0 && result.projected === 0 && result.observations.length === 0 &&
		result.telemetry.upstreamAttempts === 1 && result.telemetry.httpSuccesses === 1;
}

type ItemStatus = 'succeeded' | 'not_found' | 'failed' | 'cancelled';

interface ClaimedItem {
	readonly id: string;
	readonly batchId: string;
	readonly incident: string;
	readonly attempts: number;
	readonly lookupEndpoint: 'nossa' | 'nossa_closed' | null;
	readonly relatedOpen: boolean;
}

/** Claim at most one eligible incident and execute it outside database transactions. */
export async function processOneNossaIncidentBatchItem(
	database: SQL, workerId: string, _now: number, lookup: ExactLookup, focusBatchId: string | null = null,
	recordAbsence = false, slotRetryDelayMs: () => number = () => 8000, csv?: NossaIncidentCsvBatch
): Promise<boolean> {
	const item = await database.begin(async (tx) => {
		if (csv) {
			await tx`SET LOCAL lock_timeout='250ms'`;
			await tx`SET LOCAL statement_timeout='1000ms'`;
			const [job] = await tx`SELECT j.id FROM public.nossa_incident_csv_jobs j
				JOIN public.users u ON u.id=j.created_by JOIN public.roles r ON r.id=u.role_id
				WHERE j.id=${csv.jobId}::uuid AND j.active_batch_id=${csv.batchId}::uuid
					AND j.status IN ('queued','running') AND u.active AND u.global_scope AND r.active AND r.code='superadmin'
				FOR UPDATE OF j SKIP LOCKED`;
			if (!job) return null;
		}
		const [claim] = await tx<ClaimedItem[]>`WITH candidate AS (
			SELECT i.id FROM public.sync_ingestion_batch_items i JOIN public.sync_ingestion_batches b ON b.id=i.batch_id
			WHERE b.cancel_requested_at IS NULL AND b.status IN ('queued','processing')
				AND ${csv ? tx`b.csv_import AND b.id=${csv.batchId}::uuid` : tx`NOT b.csv_import AND b.expires_at>clock_timestamp()`}
				AND (i.status='queued' OR (i.status='processing' AND i.lease_until<=clock_timestamp()))
			AND (${focusBatchId}::uuid IS NULL OR b.id=${focusBatchId}::uuid)
			ORDER BY i.created_at,i.position FOR UPDATE OF b,i SKIP LOCKED LIMIT 1
		) UPDATE public.sync_ingestion_batch_items i SET status='processing',
			lease_worker_id=${workerId}::uuid,lease_until=clock_timestamp()+(${leaseMilliseconds}::integer*interval '1 millisecond'),
			error_code=NULL,
			started_at=COALESCE(i.started_at,clock_timestamp()) FROM candidate c WHERE i.id=c.id
			RETURNING i.id,i.batch_id AS "batchId",i.incident,i.attempts,i.lookup_endpoint AS "lookupEndpoint", (i.source_endpoint IS NOT DISTINCT FROM 'nossa') AS "relatedOpen"`;
		if (!claim) return null;
		await tx`UPDATE public.sync_ingestion_batches SET status='processing',started_at=COALESCE(started_at,clock_timestamp()) WHERE id=${claim.batchId}::uuid AND status='queued'`;
		return claim;
	});
	if (!item) return false;

	let selected: { result: ExactRun; endpoint: 'nossa' | 'nossa_closed' } | null = null;
	let failureCode = 'exact_lookup_failed';
	let bothEndpointsConfirmedMiss = true;
	let cancellationRequested = false;
	let relatedOnly = item.lookupEndpoint === 'nossa_closed' && item.relatedOpen;
	let finalStatus: ItemStatus = 'failed';
	let attempts = 0;
	let persistedAttempts = 0;
	let checkpointAttempted = false;
	let closedAbsenceRunId: string | null = null;
	const endpoints = item.lookupEndpoint === 'nossa_closed' ? ['nossa_closed'] as const : ['nossa', 'nossa_closed'] as const;
	for (const endpoint of endpoints) {
		const [batch] = await database`SELECT cancel_requested_at FROM public.sync_ingestion_batches
			WHERE id=${item.batchId}::uuid`;
		if (batch?.cancel_requested_at) { cancellationRequested = true; break; }
		try {
			const [snapshot] = recordAbsence && endpoint === 'nossa' ?
				await database<{ id: string; version: string; checked_from: string }[]>`SELECT id,version::text,statement_timestamp()::text AS checked_from
					FROM public.tickets WHERE incident=${item.incident}` : [];
			const persistDecision: PersistNossaIncidentDecision = async (tx, runId, decision, upstreamAttempts) => {
				if (decision.kind === 'rejected') return;
				await finishItemInTransaction(tx, workerId, item, attempts + upstreamAttempts, {
					status: 'succeeded', endpoint, runId, outcome: decision.kind, errorCode: null
				});
				checkpointAttempted = true;
			};
			const result = await lookup({ resource: endpoint, incident: item.incident, ...(csv ? { persistDecision } : {}) });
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
				if (result.incidentDecision) {
					selected = { result, endpoint };
					break;
				}
				if (result.observations.some(row => row.incident === item.incident)) {
					bothEndpointsConfirmedMiss = false;
					failureCode = 'incident_decision_unavailable';
					break;
				}
				relatedOnly = true;
			}
			const confirmedEmpty = !relatedOnly && (recordAbsence || csv) && isConfirmedIncidentAbsence(result);
			if (csv && !relatedOnly && !confirmedEmpty) {
				bothEndpointsConfirmedMiss = false;
				failureCode = 'exact_absence_unconfirmed';
				break;
			}
			if (endpoint === 'nossa') {
				const updateStage = (tx: SQL | TransactionSQL) => tx`UPDATE public.sync_ingestion_batch_items SET lookup_endpoint='nossa_closed',
						source_endpoint=CASE WHEN ${relatedOnly} THEN 'nossa' ELSE NULL END,
						attempts=attempts+${csv ? attempts : 0}
					WHERE id=${item.id}::uuid AND status='processing' AND lease_worker_id=${workerId}::uuid RETURNING id`;
				if (recordAbsence && confirmedEmpty && snapshot) {
					await database.begin(async tx => {
						if (!(await updateStage(tx)).length) throw new Error('incident_batch_item_lease_lost');
						await tx`INSERT INTO public.nossa_incident_absence_evidence(item_id,ticket_id,ticket_version,checked_from,open_run_id)
							VALUES(${item.id}::uuid,${snapshot.id}::uuid,${snapshot.version}::bigint,${snapshot.checked_from}::timestamptz,${result.runId}::uuid)
							ON CONFLICT(item_id) DO NOTHING`;
					});
				} else if (csv) {
					if (!(await updateStage(database)).length) throw new Error('incident_batch_item_lease_lost');
					persistedAttempts += attempts;
					attempts = 0;
				} else {
					await updateStage(database);
				}
			} else if (recordAbsence && confirmedEmpty) {
				closedAbsenceRunId = result.runId;
			}
		} catch (error) {
			bothEndpointsConfirmedMiss = false;
			failureCode = 'exact_lookup_failed';
			if (csv && error instanceof NossaIncidentCsvDatabaseBusy) {
				attempts += error.upstreamAttempts;
				failureCode = 'csv_database_busy';
			}
			break;
		}
	}

	if (checkpointAttempted) {
		// The writer transaction may have committed even if finishing sync-run telemetry failed afterwards.
		const [saved] = selected ? [true] : await database`SELECT 1 FROM public.sync_ingestion_batch_items
			WHERE id=${item.id}::uuid AND status='succeeded' AND run_id IS NOT NULL`;
		if (saved) {
			console.info({ event: 'nossa_incident_batch_item_finished', batchId: item.batchId, status: 'succeeded' });
			return true;
		}
	}
	if (bothEndpointsConfirmedMiss && relatedOnly) {
		bothEndpointsConfirmedMiss = false;
		failureCode = 'gamas_children_only';
	}
	const decision = selected?.result.incidentDecision;
	if (selected && decision) {
		finalStatus = decision.kind === 'rejected' ? 'failed' : 'succeeded';
		await finishItem(database, workerId, item, attempts, {
			status: finalStatus, endpoint: selected.endpoint, runId: selected.result.runId,
			outcome: decision.kind === 'rejected' ? null : decision.kind,
			errorCode: decision.kind === 'rejected' ? decision.reason : null
		});
	} else if (cancellationRequested || await isIncidentBatchCancellationRequested(database, item.batchId)) {
		finalStatus = 'cancelled';
		await finishItem(database, workerId, item, attempts, { status: 'cancelled', endpoint: null, runId: null, outcome: null, errorCode: 'cancelled_by_user' });
	} else if (!bothEndpointsConfirmedMiss) {
		const gated = ['waiting_for_poll_slot', 'circuit_open', 'unauthorized', 'http_429', 'rate_limited', 'request_gate_unavailable', 'csv_database_busy'].includes(failureCode);
		const retryable = ['transport_timeout', 'transport_exhausted', 'transport_dns', 'transport_connection', 'transport_tls'].includes(failureCode);
		if (gated || (retryable && attempts > 0 && item.attempts + persistedAttempts + attempts < 3) || (failureCode === 'exact_lookup_failed' && !(await isPollingEnabled(database)))) {
			const retryDelay = failureCode === 'waiting_for_poll_slot' ? slotRetryDelayMs() : 60_000;
			await database`UPDATE public.sync_ingestion_batch_items
				SET attempts=attempts+${attempts},lease_until=clock_timestamp()+(${retryDelay}::int * interval '1 millisecond'),error_code=${failureCode}
				WHERE id=${item.id}::uuid AND status='processing' AND lease_worker_id=${workerId}::uuid`;
			if (failureCode === 'csv_database_busy') throw new NossaIncidentCsvDatabaseBusy(attempts);
			return true;
		}
		finalStatus = 'failed';
		await finishItem(database, workerId, item, attempts, { status: 'failed', endpoint: null, runId: null, outcome: null, errorCode: failureCode });
	} else if (bothEndpointsConfirmedMiss) {
		finalStatus = 'not_found';
		await finishItem(database, workerId, item, attempts, { status: 'not_found', endpoint: null, runId: null, outcome: null, errorCode: null, closedAbsenceRunId });
	} else {
		finalStatus = 'failed';
		await finishItem(database, workerId, item, attempts, { status: 'failed', endpoint: null, runId: null, outcome: null, errorCode: failureCode });
	}
	console.info({ event: 'nossa_incident_batch_item_finished', batchId: item.batchId, status: finalStatus });
	return true;
}

async function refreshBatchCounts(tx: TransactionSQL, batchIds: readonly string[]) {
	if (batchIds.length === 0) return;
	await tx`WITH counts AS (
		SELECT batch_id, count(*) FILTER (WHERE status='succeeded')::int AS succeeded,
			count(*) FILTER (WHERE status='not_found')::int AS not_found,
			count(*) FILTER (WHERE status='failed')::int AS failed,
			count(*) FILTER (WHERE status='expired')::int AS expired,
			count(*) FILTER (WHERE status='cancelled')::int AS cancelled,
			count(*) FILTER (WHERE status IN ('queued','processing'))::int AS pending
		FROM public.sync_ingestion_batch_items WHERE batch_id=ANY(${batchIds}::uuid[]) GROUP BY batch_id
	)
	UPDATE public.sync_ingestion_batches b SET completed_items=c.succeeded+c.not_found+c.failed+c.expired+c.cancelled,
		succeeded_items=c.succeeded, not_found_items=c.not_found, failed_items=c.failed,
		expired_items=c.expired, cancelled_items=c.cancelled,
		status=CASE WHEN c.pending>0 THEN CASE WHEN b.cancel_requested_at IS NULL THEN 'processing' ELSE 'cancelling' END
			WHEN b.cancel_requested_at IS NOT NULL THEN 'cancelled' WHEN c.succeeded=b.total_items THEN 'succeeded'
			WHEN c.failed=b.total_items THEN 'failed' WHEN c.expired=b.total_items THEN 'expired' ELSE 'partial' END,
		finished_at=CASE WHEN c.pending=0 THEN COALESCE(b.finished_at,clock_timestamp()) ELSE NULL END
	FROM counts c WHERE b.id=c.batch_id`;
}

export async function expireStaleNossaIncidentBatches(database: SQL): Promise<void> {
	await database.begin(async tx => {
		const batches = await tx<{ id: string }[]>`SELECT b.id FROM public.sync_ingestion_batches b
			WHERE b.status IN ('queued','processing','cancelling') AND (b.cancel_requested_at IS NOT NULL OR (b.expires_at<=now()
				AND (NOT b.csv_import OR NOT EXISTS (SELECT 1 FROM public.nossa_incident_csv_jobs j WHERE j.active_batch_id=b.id AND j.status IN ('queued','running','paused','cancelling')))))
			AND EXISTS (SELECT 1 FROM public.sync_ingestion_batch_items i WHERE i.batch_id=b.id
				AND (i.status='queued' OR (i.status='processing' AND i.lease_until<=now())))
			ORDER BY b.expires_at,b.id LIMIT 16 FOR UPDATE SKIP LOCKED`;
		const ids = batches.map(row => row.id);
		if (!ids.length) return;
		await tx`UPDATE public.sync_ingestion_batch_items i SET
			status=CASE WHEN b.cancel_requested_at IS NULL THEN 'expired' ELSE 'cancelled' END,
			lease_worker_id=NULL,lease_until=NULL,finished_at=clock_timestamp(),
			error_code=CASE WHEN b.cancel_requested_at IS NULL THEN 'batch_expired' ELSE 'cancelled_by_user' END
			FROM public.sync_ingestion_batches b WHERE i.batch_id=b.id AND b.id=ANY(${ids}::uuid[])
				AND (i.status='queued' OR (i.status='processing' AND i.lease_until<=now()))`;
		await refreshBatchCounts(tx, ids);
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

type FinishedItem = {
	readonly status: ItemStatus; readonly endpoint: 'nossa' | 'nossa_closed' | null;
	readonly closedAbsenceRunId?: string | null;
	readonly runId: string | null; readonly outcome: 'inserted' | 'updated' | 'unchanged' | null; readonly errorCode: string | null;
};

function finishItem(database: SQL, workerId: string, item: ClaimedItem, attempts: number, result: FinishedItem): Promise<void> {
	return database.begin(tx => finishItemInTransaction(tx, workerId, item, attempts, result));
}

async function finishItemInTransaction(tx: TransactionSQL, workerId: string, item: ClaimedItem, attempts: number, result: FinishedItem): Promise<void> {
	const [batch] = await tx`SELECT cancel_requested_at FROM public.sync_ingestion_batches WHERE id=${item.batchId}::uuid FOR UPDATE`;
	const updated = await tx`UPDATE public.sync_ingestion_batch_items SET status=${result.status},attempts=attempts+${attempts},
		lookup_endpoint=NULL,lease_worker_id=NULL,lease_until=NULL,source_endpoint=${result.endpoint},run_id=${result.runId}::uuid,
		outcome=${result.outcome},error_code=${result.errorCode},finished_at=clock_timestamp()
		WHERE id=${item.id}::uuid AND status='processing' AND lease_worker_id=${workerId}::uuid RETURNING batch_id`;
	if (updated.length !== 1) throw new Error('incident_batch_item_lease_lost');
	if (result.status === 'not_found' && result.closedAbsenceRunId && !batch?.cancel_requested_at) {
		await tx`UPDATE public.nossa_incident_absence_evidence SET closed_run_id=${result.closedAbsenceRunId}::uuid
			WHERE item_id=${item.id}::uuid AND closed_run_id IS NULL`;
	}
	if (batch?.cancel_requested_at) {
		await tx`UPDATE public.sync_ingestion_batch_items SET status='cancelled',finished_at=clock_timestamp(),error_code='cancelled_by_user'
			WHERE batch_id=${item.batchId}::uuid AND status='queued'`;
	}
	await refreshBatchCounts(tx, [item.batchId]);
}

async function purgeTerminalBatchItems(database: SQL, now: number): Promise<void> {
	await database.begin(async tx => {
		const batches = await tx<{ id: string }[]>`SELECT b.id FROM public.sync_ingestion_batches b
			WHERE finished_at <= ${new Date(now - terminalRetentionMilliseconds)} AND items_purged_at IS NULL
			AND (NOT b.csv_import OR NOT EXISTS (SELECT 1 FROM public.nossa_incident_csv_jobs j WHERE j.active_batch_id=b.id AND j.status IN ('queued','running','paused','cancelling')))
			ORDER BY finished_at,id LIMIT 16 FOR UPDATE SKIP LOCKED`;
		const ids = batches.map(row => row.id);
		if (!ids.length) return;
		await tx`DELETE FROM public.sync_ingestion_batch_items WHERE batch_id=ANY(${ids}::uuid[])`;
		await tx`UPDATE public.sync_ingestion_batches SET items_purged_at=clock_timestamp() WHERE id=ANY(${ids}::uuid[])`;
	});
}
