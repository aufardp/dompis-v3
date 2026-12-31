import { randomUUID } from 'node:crypto';
import type { SQL, TransactionSQL } from 'bun';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import type { ReviewRequest } from './nossa-review';
import type { NossaSyncRunResult } from './nossa-sync-run';

const retryDelaySeconds = [60, 300, 900] as const;
const deferredReasons = new Set(['waiting_for_poll_slot', 'rate_limited', 'http_429', 'unauthorized', 'circuit_open', 'request_gate_unavailable']);

type RetryRange = {
	id: string;
	window_id: string;
	stream: 'open' | 'closed';
	start_at: Date;
	end_at: Date;
	reason: string;
	attempts: number;
	reclaimed: boolean;
};

export function needsRecoveryWindowSplit(result: NossaSyncRunResult | undefined): boolean {
	return result?.failureReason === 'review_page_budget' || result?.scanState === 'invalid_sequence' ||
		result?.scanState === 'split_required';
}

export async function enqueueNossaRecoveryRetry(tx: TransactionSQL, windowId: string, from: number, to: number,
	reason: string, runId: string | null, state: 'queued' | 'needs_review' = 'queued', delaySeconds = 0) {
	await tx`INSERT INTO public.nossa_recovery_retries(window_id,start_at,end_at,state,reason,last_run_id,retry_at)
		VALUES (${windowId}::uuid,to_timestamp(${from}),to_timestamp(${to}),${state},${reason},${runId}::uuid,
			clock_timestamp()+${delaySeconds}::int*interval '1 second')
		ON CONFLICT (window_id,start_at,end_at) DO NOTHING`;
}

// Move a bounded portion of the old ledger. An invalid entry stays in the parent for operator review.
async function importLegacyRetries(database: SQL): Promise<void> {
	await database.begin(async tx => {
		await tx`SET LOCAL statement_timeout = '1200ms'`;
		await tx`SET LOCAL lock_timeout = '250ms'`;
		const [window] = await tx<{ id: string; start_at: Date; end_at: Date; unresolved: unknown[]; last_run_id: string | null }[]>`
			SELECT w.id,w.start_at,w.end_at,w.unresolved,w.last_run_id FROM public.nossa_recovery_windows w
			WHERE jsonb_array_length(w.unresolved)>0
				AND EXISTS (SELECT 1 FROM jsonb_array_elements(w.unresolved) AS item
					WHERE item->>'legacyReview' IS DISTINCT FROM 'true')
			ORDER BY w.end_at,w.id LIMIT 1 FOR UPDATE SKIP LOCKED`;
		if (!window) return;
		const remaining: unknown[] = [];
		const initial: { start_second: number; end_second: number; state: string; reason: string }[] = [];
		let imported = 0;
		for (const raw of window.unresolved) {
			const record = raw as { from?: unknown; toExclusive?: unknown; reason?: unknown; legacyReview?: unknown } | null;
			if (record?.legacyReview === true || imported >= 50) {
				remaining.push(raw);
				continue;
			}
			imported++;
			const { from, toExclusive } = record ?? {};
			if (typeof from !== 'number' || typeof toExclusive !== 'number' ||
				!Number.isSafeInteger(from) || !Number.isSafeInteger(toExclusive) ||
				from < window.start_at.getTime() / 1000 || toExclusive > window.end_at.getTime() / 1000 || from >= toExclusive) {
				remaining.push({ legacyReview: true, reason: 'invalid_legacy_bounds', entry: raw });
				continue;
			}
			const dense = ['review_page_budget', 'split_required', 'invalid_sequence', 'repeated_incident',
				'invalid_page_sequence', 'status_date_order_regression', 'lookup_mode_changed'].includes(String(record?.reason));
			initial.push({ start_second: from, end_second: toExclusive,
				reason: dense ? 'window_split_required' : 'rejected_observations',
				state: dense && toExclusive - from === 1 ? 'needs_review' : 'queued' });
		}
		if (initial.length > 0) {
			await tx`INSERT INTO public.nossa_recovery_retries(window_id,start_at,end_at,state,reason,last_run_id)
				SELECT ${window.id}::uuid,to_timestamp(start_second),to_timestamp(end_second),state,reason,${window.last_run_id}::uuid
				FROM jsonb_to_recordset(${JSON.stringify(initial)}::text::jsonb)
					AS x(start_second bigint,end_second bigint,state text,reason text)
				ON CONFLICT (window_id,start_at,end_at) DO NOTHING`;
		}
		// Keep the current claim marker intact while a main scan is in flight.
		await tx`UPDATE public.nossa_recovery_windows SET unresolved=${JSON.stringify(remaining)}::text::jsonb
			WHERE id=${window.id}::uuid`;
	});
}

export async function hasUnresolvedRecoveryRetries(tx: TransactionSQL, windowId: string): Promise<boolean> {
	const [row] = await tx`SELECT EXISTS (SELECT 1 FROM public.nossa_recovery_retries
		WHERE window_id=${windowId}::uuid AND state IN ('queued','running','needs_review')) AS pending`;
	return row?.pending === true;
}

export async function reviewNossaRecoveryRetry(database: SQL,
	run: (request: ReviewRequest, origin: 'weekly_review') => Promise<NossaSyncRunResult | undefined>): Promise<boolean> {
	await importLegacyRetries(database);
	const token = randomUUID();
	const [work] = await database.begin(async tx => {
		await tx`SET LOCAL statement_timeout = '1200ms'`;
		return tx<RetryRange[]>`WITH candidate AS (
		SELECT r.id,w.stream,(r.state='running') AS reclaimed FROM public.nossa_recovery_retries r
		JOIN public.nossa_recovery_windows w ON w.id=r.window_id
		WHERE r.state IN ('queued','running') AND r.retry_at<=clock_timestamp()
			AND (r.lease_until IS NULL OR r.lease_until<=clock_timestamp())
		ORDER BY r.retry_at,r.id LIMIT 1 FOR UPDATE OF r SKIP LOCKED
	) UPDATE public.nossa_recovery_retries r SET state='running',lease_token=${token}::uuid,
		lease_until=clock_timestamp()+interval '5 minutes',updated_at=clock_timestamp()
		FROM candidate c WHERE r.id=c.id
		RETURNING r.id,r.window_id,c.stream,r.start_at,r.end_at,r.reason,r.attempts,c.reclaimed`;
	});
	if (!work) return false;
	if (work.reclaimed) console.info({ event: 'nossa_recovery_retry_lease_reclaimed', retry_id: work.id, stream: work.stream });

	const from = work.start_at.getTime() / 1000;
	const to = work.end_at.getTime() / 1000;
	const result = await run({ resource: work.stream === 'open' ? 'nossa' : 'nossa_closed',
		dateFrom: formatNossaWibSecond(from), dateTo: formatNossaWibSecond(to - 1), limit: 1000, onePage: true }, 'weekly_review');
	const split = needsRecoveryWindowSplit(result);
	const deferred = !result || result.telemetry.upstreamAttempts === 0 || deferredReasons.has(result.failureReason ?? '');
	const resolved = !deferred && result?.scanState === 'observed_end' && !split && result.rejected === 0 && !result.failureReason;
	const attempts = work.attempts + (deferred ? 0 : 1);
	const state = resolved ? 'resolved' : split && to - from > 1 ? 'split'
		: !deferred && (split || attempts >= retryDelaySeconds.length) ? 'needs_review' : 'queued';
	const delay = deferred ? retryDelaySeconds[0] : retryDelaySeconds[Math.min(attempts, retryDelaySeconds.length - 1)]!;
	const reason = split ? 'window_split_required' : resolved || deferred ? work.reason
		: result?.rejected ? 'rejected_observations' : 'recovery_request_failed';
	await database.begin(async tx => {
		await tx`SET LOCAL statement_timeout = '1200ms'`;
		await tx`SET LOCAL lock_timeout = '250ms'`;
		// Finalizers use the parent first, so the status projection cannot miss another retry's commit.
		await tx`SELECT id FROM public.nossa_recovery_windows WHERE id=${work.window_id}::uuid FOR UPDATE`;
		const [claim] = await tx`UPDATE public.nossa_recovery_retries SET state=${state},attempts=${attempts},reason=${reason},
			retry_at=clock_timestamp()+${delay}::int*interval '1 second',lease_token=NULL,lease_until=NULL,
			last_run_id=COALESCE(${result?.runId || null}::uuid,last_run_id),updated_at=clock_timestamp()
			WHERE id=${work.id}::uuid AND state='running' AND lease_token=${token}::uuid AND lease_until>clock_timestamp()
			RETURNING id`;
		if (!claim) console.info({ event: 'nossa_recovery_retry_lease_lost', retry_id: work.id, stream: work.stream });
		if (!claim) return;
		if (state === 'split') {
			const midpoint = from + Math.floor((to - from) / 2);
			await enqueueNossaRecoveryRetry(tx, work.window_id, from, midpoint, reason, result?.runId || null);
			await enqueueNossaRecoveryRetry(tx, work.window_id, midpoint, to, reason, result?.runId || null);
		}
		const pending = await hasUnresolvedRecoveryRetries(tx, work.window_id);
		await tx`UPDATE public.nossa_recovery_windows SET
			state=CASE WHEN ${pending} OR jsonb_array_length(unresolved)>0 THEN 'incomplete' ELSE 'observed' END,
			last_run_id=COALESCE(${result?.runId || null}::uuid,last_run_id),updated_at=clock_timestamp()
			WHERE id=${work.window_id}::uuid AND cursor_at=end_at AND state<>'running'`;
	});
	return true;
}
