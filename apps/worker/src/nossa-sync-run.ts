import type { SQL } from 'bun';
import type { NossaWindowResource } from '@dompis/contracts';
import type { NossaPageFetchInput } from './nossa-client';
import type { NossaPageFetcher, NossaWindowDriverResult } from './nossa-window-driver';
import type { NossaSyncCycleResult } from './nossa-sync-cycle';
import { runNossaSyncCycleWithDatabase } from './nossa-sync-cycle';
import { loadNossaCatalogSnapshot } from './nossa-catalog';

export interface NossaSyncRunCompletion {
	readonly status: 'partial' | 'succeeded';
	readonly errorCode: string | null;
}

/** A short scan is only an observed end. No current driver result proves full upstream coverage. */
export function getNossaSyncRunCompletion(scan: NossaWindowDriverResult): NossaSyncRunCompletion {
	if (scan.coverageProven && scan.checkpointEligible) return { status: 'succeeded', errorCode: null };
	return {
		status: 'partial',
		errorCode: scan.failureReason ?? (scan.scanState === 'observed_end' ? 'coverage_unproven' : scan.scanState)
	};
}

export interface RunNossaSyncStreamInput {
	readonly database: SQL;
	readonly resource: NossaWindowResource;
	readonly request: Omit<NossaPageFetchInput, 'offset'>;
	readonly fetchPage: NossaPageFetcher;
}

/** Create a durable sync run, apply one provisional scan through the ticket writer, and finish it partial. */
export async function runNossaSyncStream(input: RunNossaSyncStreamInput): Promise<NossaSyncCycleResult> {
	const stream = input.resource === 'nossa' ? 'open' : 'closed';
	if (input.request.resource !== input.resource) throw new Error('nossa_sync_stream_resource_mismatch');
	const catalog = await loadNossaCatalogSnapshot(input.database);
	const [run] = await input.database`INSERT INTO public.sync_runs(stream,status) VALUES(${stream},'running') RETURNING id`;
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
		const updated = await input.database`UPDATE public.sync_runs SET pages=pages+${result.pagesFetched},status=${completion.status},finished_at=transaction_timestamp(),error_code=${completion.errorCode} WHERE id=${run.id}::uuid AND status='running' RETURNING id`;
		if (updated.length !== 1) throw new Error('nossa_sync_run_finalize_failed');
		return result;
	} catch {
		await input.database`UPDATE public.sync_runs SET status='failed',finished_at=transaction_timestamp(),error_code='sync_cycle_failed' WHERE id=${run.id}::uuid AND status='running'`;
		throw new Error('nossa_sync_cycle_failed');
	}
}
