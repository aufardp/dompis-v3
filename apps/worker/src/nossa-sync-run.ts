import type { SQL } from 'bun';
import { parseSourceTimestamp, type NossaWindowResource } from '@dompis/contracts';
import type { NossaPageFetchInput } from './nossa-client';
import type { NossaPageFetcher, NossaWindowDriverResult } from './nossa-window-driver';
import type { NossaSyncCycleResult } from './nossa-sync-cycle';
import { runNossaSyncCycleWithDatabase } from './nossa-sync-cycle';
import { loadNossaCatalogSnapshot } from './nossa-catalog';

export interface NossaSyncRunCompletion {
	readonly status: 'partial' | 'succeeded';
	readonly errorCode: string | null;
}

export interface NossaSyncRunResult extends NossaSyncCycleResult {
	readonly runId: string;
	readonly inserted: number;
	readonly updated: number;
	readonly unchanged: number;
}

export type NossaSyncRunOrigin = 'scheduled_poll' | 'weekly_review' | 'incident_review';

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

	try {
		const result = await runNossaSyncCycleWithDatabase({
			database: input.database,
			runId: run.id,
			stream,
			sourceEndpoint: input.resource,
			request: input.request,
			fetchPage: input.fetchPage,
			derive: catalog.derive
		});
		const completion = getNossaSyncRunCompletion(result);
		const finalized = await input.database`UPDATE public.sync_runs SET pages=pages+${result.pagesFetched},status=${completion.status},finished_at=transaction_timestamp(),error_code=${completion.errorCode} WHERE id=${run.id}::uuid AND status='running' RETURNING id,inserted,updated,unchanged`;
		if (finalized.length !== 1) throw new Error('nossa_sync_run_finalize_failed');
		return {
			...result,
			runId: String(run.id),
			inserted: Number(finalized[0]!.inserted),
			updated: Number(finalized[0]!.updated),
			unchanged: Number(finalized[0]!.unchanged)
		};
	} catch {
		await input.database`UPDATE public.sync_runs SET status='failed',finished_at=transaction_timestamp(),error_code='sync_cycle_failed' WHERE id=${run.id}::uuid AND status='running'`;
		throw new Error('nossa_sync_cycle_failed');
	}
}
