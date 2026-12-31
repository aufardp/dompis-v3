import type { SQL } from 'bun';
import { parseSourceTimestamp, type NossaWindowResource } from '@dompis/contracts';
import type { NossaPageFetchInput } from './nossa-client';
import type { NossaPageFetcher, NossaWindowDriverResult } from './nossa-window-driver';
import type { NossaSyncCycleInput, NossaSyncCycleResult } from './nossa-sync-cycle';
import { NossaIncidentCsvDatabaseBusy, runNossaSyncCycleWithDatabase, type PersistNossaIncidentDecision } from './nossa-sync-cycle';
import { loadNossaCatalogSnapshot } from './nossa-catalog';
import type { NossaRunTelemetrySnapshot } from './nossa-run-telemetry';

export interface NossaSyncRunCompletion {
	readonly status: 'partial' | 'succeeded';
	readonly errorCode: string | null;
}

export interface NossaSyncRunResult extends NossaSyncCycleResult {
	readonly runId: string;
	readonly inserted: number;
	readonly updated: number;
	readonly unchanged: number;
	readonly telemetry: NossaRunTelemetrySnapshot;
}

export type NossaSyncRunOrigin = 'scheduled_poll' | 'weekly_review' | 'incident_review' | 'open_inventory' | 'reconciliation';

class NossaRecordedRunError extends Error {
	constructor(readonly code: string) { super(code); }
}

export function classifyNossaSyncFailure(error: unknown, phase: 'cycle' | 'finalize'): string {
	if (error instanceof NossaIncidentCsvDatabaseBusy) return 'csv_database_busy';
	if (error instanceof NossaRecordedRunError) return error.code;
	let cause = error;
	for (let depth = 0; depth < 5 && cause && typeof cause === 'object'; depth++) {
		const failure = cause as Record<string, unknown>;
		if (failure.message === 'ticket_writer_busy') return 'ticket_writer_busy';
		for (const code of [failure.errno, failure.code]) {
			if (typeof code !== 'string') continue;
			if (/^08[A-Z0-9]{3}$/.test(code) || code === '57P01' ||
				['ERR_POSTGRES_CONNECTION_CLOSED', 'ERR_POSTGRES_CONNECTION_REFUSED', 'ERR_POSTGRES_CONNECTION_TIMEOUT'].includes(code)) return 'database_connection';
			if (code === '57014' || code === '25P04') return 'database_timeout';
			if (code === '55P03') return 'database_lock_timeout';
			if (code === '40P01') return 'database_deadlock';
			if (/^23[A-Z0-9]{3}$/.test(code)) return 'database_constraint';
		}
		cause = failure.cause;
	}
	return phase === 'finalize' ? 'sync_run_finalize_failed' : 'sync_cycle_failed';
}

/** A short scan is only an observed end. No current driver result proves full upstream coverage. */
export function getNossaSyncRunCompletion(scan: NossaWindowDriverResult): NossaSyncRunCompletion {
	if (scan.coverageProven && scan.checkpointEligible) return { status: 'succeeded', errorCode: null };
	return {
		status: 'partial',
		errorCode: scan.failureReason ?? (scan.scanState === 'observed_end' ? 'coverage_unproven' : scan.scanState)
	};
}

export function resolveNossaSyncRunWindowBounds(request: Pick<NossaPageFetchInput, 'dateFrom' | 'dateTo' | 'incident'>) {
	const noWindow = { windowFrom: null, windowTo: null };
	if (request.incident !== undefined) return noWindow;
	const fromIsDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(request.dateFrom);
	const toIsDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(request.dateTo);
	const from = parseSourceTimestamp(fromIsDateOnly ? `${request.dateFrom}T00:00:00` : request.dateFrom);
	const to = parseSourceTimestamp(toIsDateOnly ? `${request.dateTo}T00:00:00` : request.dateTo);
	if (!from.ok || !to.ok) return noWindow;
	const fromMilliseconds = Date.parse(from.utcTimestamp);
	const toMilliseconds = Date.parse(to.utcTimestamp) + (toIsDateOnly ? 86_399_000 : 0);
	if (!Number.isFinite(fromMilliseconds) || !Number.isFinite(toMilliseconds) || toMilliseconds <= fromMilliseconds)
		return noWindow;
	return { windowFrom: new Date(fromMilliseconds), windowTo: new Date(toMilliseconds) };
}

export interface RunNossaSyncStreamInput {
	readonly database: SQL;
	readonly resource: NossaWindowResource;
	readonly origin: NossaSyncRunOrigin;
	readonly request: Omit<NossaPageFetchInput, 'offset'>;
	readonly fetchPage: NossaPageFetcher;
	readonly exactIncidentOnly?: boolean;
	readonly discovery?: NonNullable<NossaSyncCycleInput['discovery']>;
	readonly telemetry?: () => NossaRunTelemetrySnapshot;
	readonly persistIncidentDecision?: PersistNossaIncidentDecision;
}

/** Create a durable sync run, apply one provisional scan through the ticket writer, and finish it partial. */
export async function runNossaSyncStream(input: RunNossaSyncStreamInput): Promise<NossaSyncRunResult> {
	const stream = input.resource === 'nossa' ? 'open' : 'closed';
	if (input.request.resource !== input.resource) throw new Error('nossa_sync_stream_resource_mismatch');
	const catalog = await loadNossaCatalogSnapshot(input.database);
	const window = resolveNossaSyncRunWindowBounds(input.request);
	const [run] = await input.database`INSERT INTO public.sync_runs(stream,origin,status,window_from,window_to)
		VALUES(${stream},${input.origin},'running',${window.windowFrom},${window.windowTo}) RETURNING id`;
	if (!run || typeof run.id !== 'string') throw new Error('nossa_sync_run_create_failed');
	const telemetrySnapshot = () => input.telemetry?.() ?? { upstreamAttempts: 0, httpSuccesses: 0, httpRedirects: 0,
		httpClientErrors: 0, httpServerErrors: 0, httpNetworkErrors: 0, http429: 0, gateWaitMs: 0,
		gateWaitMaxMs: 0, gateDatabaseMs: 0, gateDatabaseMaxMs: 0, httpResponseMs: 0,
		httpResponseMaxMs: 0, retryAfterCount: 0, circuitOpenCount: 0, authPauseCount: 0 };

	let phase: 'cycle' | 'finalize' = 'cycle';
	try {
		const result = await runNossaSyncCycleWithDatabase({
			database: input.database,
			runId: run.id,
			stream,
			sourceEndpoint: input.resource,
			request: input.request,
			fetchPage: input.fetchPage,
			...(input.exactIncidentOnly ? { exactIncidentOnly: true } : {}),
			...(input.discovery ? { discovery: input.discovery } : {}),
			...(input.persistIncidentDecision ? { persistIncidentDecision: input.persistIncidentDecision,
				exactAttemptCount: () => telemetrySnapshot().upstreamAttempts } : {}),
			derive: catalog.derive
		});
		const completion = getNossaSyncRunCompletion(result);
		const telemetry = telemetrySnapshot();
		phase = 'finalize';
		const finalized = await input.database`UPDATE public.sync_runs SET pages=pages+${result.pagesFetched},status=${completion.status},finished_at=transaction_timestamp(),error_code=${completion.errorCode},discovery_summary=${result.discovery ? JSON.stringify(result.discovery) : null}::jsonb,
			upstream_attempts=${telemetry.upstreamAttempts},http_successes=${telemetry.httpSuccesses},http_redirects=${telemetry.httpRedirects},
			http_client_errors=${telemetry.httpClientErrors},http_server_errors=${telemetry.httpServerErrors},http_network_errors=${telemetry.httpNetworkErrors},http_429=${telemetry.http429},
			gate_wait_ms=${telemetry.gateWaitMs},gate_wait_max_ms=${telemetry.gateWaitMaxMs},gate_database_ms=${telemetry.gateDatabaseMs},gate_database_max_ms=${telemetry.gateDatabaseMaxMs},
			http_response_ms=${telemetry.httpResponseMs},http_response_max_ms=${telemetry.httpResponseMaxMs},retry_after_count=${telemetry.retryAfterCount},
			circuit_open_count=${telemetry.circuitOpenCount},auth_pause_count=${telemetry.authPauseCount}
			WHERE id=${run.id}::uuid AND status='running' RETURNING id,inserted,updated,unchanged`;
		if (finalized.length !== 1) throw new Error('nossa_sync_run_finalize_failed');
		return {
			...result,
			runId: String(run.id),
			inserted: Number(finalized[0]!.inserted),
			updated: Number(finalized[0]!.updated),
			unchanged: Number(finalized[0]!.unchanged),
			telemetry
		};
	} catch (error) {
		const telemetry = telemetrySnapshot();
		const code = classifyNossaSyncFailure(error, phase);
		try {
			await input.database`UPDATE public.sync_runs SET status='failed',finished_at=transaction_timestamp(),error_code=${code},
			upstream_attempts=${telemetry.upstreamAttempts},http_successes=${telemetry.httpSuccesses},http_redirects=${telemetry.httpRedirects},
			http_client_errors=${telemetry.httpClientErrors},http_server_errors=${telemetry.httpServerErrors},http_network_errors=${telemetry.httpNetworkErrors},http_429=${telemetry.http429},
			gate_wait_ms=${telemetry.gateWaitMs},gate_wait_max_ms=${telemetry.gateWaitMaxMs},gate_database_ms=${telemetry.gateDatabaseMs},gate_database_max_ms=${telemetry.gateDatabaseMaxMs},
			http_response_ms=${telemetry.httpResponseMs},http_response_max_ms=${telemetry.httpResponseMaxMs},retry_after_count=${telemetry.retryAfterCount},
			circuit_open_count=${telemetry.circuitOpenCount},auth_pause_count=${telemetry.authPauseCount}
				WHERE id=${run.id}::uuid AND status='running'`;
		} catch (recordingError) {
			console.error({ event: 'nossa_sync_failure_recording_failed', run_id: run.id, phase,
				error_code: code, recording_error_code: classifyNossaSyncFailure(recordingError, 'finalize') });
		}
		if (error instanceof NossaIncidentCsvDatabaseBusy) throw error;
		throw new NossaRecordedRunError(code);
	}
}
