import { randomUUID } from 'node:crypto';
import type { SQL, TransactionSQL } from 'bun';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import type { ReviewRequest } from './nossa-review';
import type { NossaSyncRunResult } from './nossa-sync-run';
import { enqueueNossaRecoveryRetry, hasUnresolvedRecoveryRetries, needsRecoveryWindowSplit, reviewNossaRecoveryRetry } from './nossa-recovery-retries';

type Run = (request: ReviewRequest, origin: 'incident_review' | 'weekly_review' | 'reconciliation') => Promise<NossaSyncRunResult | undefined>;

export async function readNossaBackgroundState(database: SQL) {
	const [state] = await database`SELECT r.enabled,r.seed_complete,
		COALESCE(NOT g.auth_paused AND COALESCE(g.circuit_until, '-infinity') <= now()
		AND g.next_allowed_at <= now() AND COALESCE(g.lease_until, '-infinity') <= now(), false) AS admitted
		,g.next_allowed_at
		FROM public.nossa_reconciliation r LEFT JOIN public.sync_request_gate g ON g.gate_key='nossa'
		WHERE r.singleton=true`;
	return { enabled: state?.enabled === true, seedComplete: state?.seed_complete === true, admitted: state?.admitted === true,
		nextAllowedAt: state?.next_allowed_at instanceof Date ? state.next_allowed_at.getTime() : Date.now() };
}

export async function seedNossaTicketWatch(database: SQL) {
	await database.begin(async tx => {
		const [control] = await tx`SELECT seed_after FROM public.nossa_reconciliation
			WHERE singleton AND enabled AND NOT seed_complete FOR UPDATE`;
		if (!control) return;
		const [lock] = await tx`SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
		if (!lock?.acquired) return;
		const [page] = await tx`WITH page AS MATERIALIZED (
			SELECT id, incident, status FROM public.tickets
			WHERE id > COALESCE(${control.seed_after ?? null}::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
			ORDER BY id LIMIT 10000
		), enrolled AS (
			INSERT INTO public.nossa_ticket_watch (ticket_id)
			SELECT id FROM page WHERE incident ~ '^[A-Z0-9_-]{1,32}$'
				AND upper(btrim(coalesce(status, ''))) <> 'CLOSED'
			ON CONFLICT DO NOTHING
		)
		SELECT (SELECT id FROM page ORDER BY id DESC LIMIT 1) AS after, count(*) < 10000 AS complete FROM page`;
		await tx`UPDATE public.nossa_reconciliation SET seed_after=${page?.after ?? control.seed_after}::uuid,
			seed_complete=${page?.complete === true} WHERE singleton`;
	});
}

const closedPending = 'closed_lookup_pending';
const closedTimeout = 'closed_lookup_timeout';

export async function reviewNossaWatchedTicket(
	database: SQL, now: number, run: Run,
	{ allowClosed = true, preferUnverified = false }: { allowClosed?: boolean; preferUnverified?: boolean } = {}
): Promise<boolean> {
	const token = randomUUID();
	const [item] = await database<{ ticket_id: string; incident: string; failures: number; reason: string | null }[]>`WITH ready AS MATERIALIZED (
		SELECT w.ticket_id, w.due_at, w.verified_at
		FROM public.nossa_ticket_watch w JOIN public.tickets t ON t.id=w.ticket_id
		WHERE w.completed_at IS NULL AND w.due_at <= statement_timestamp()
		AND (w.lease_until IS NULL OR w.lease_until <= statement_timestamp())
		AND (${allowClosed} OR COALESCE(w.reason, '') NOT IN (${closedPending}, ${closedTimeout}))
		AND t.incident ~ '^[A-Z0-9_-]{1,32}$'
		ORDER BY w.due_at, w.ticket_id FOR UPDATE OF w SKIP LOCKED LIMIT 64
	), candidate AS (
		SELECT ticket_id FROM ready
		ORDER BY (${preferUnverified} AND verified_at IS NULL) DESC, due_at, ticket_id LIMIT 1
	)
	UPDATE public.nossa_ticket_watch w SET lease_token=${token}::uuid, lease_until=clock_timestamp()+interval '5 minutes'
	FROM candidate c, public.tickets t WHERE w.ticket_id=c.ticket_id AND t.id=c.ticket_id
	RETURNING w.ticket_id,t.incident,w.failures,w.reason`;
	if (!item) return false;
	const resource = item.reason === closedPending || item.reason === closedTimeout ? 'nossa_closed' : 'nossa';
	const bound = formatNossaWibSecond(Math.floor(now / 1000));
	const result = await run({ resource, incident: item.incident, limit: 1000, dateFrom: bound, dateTo: bound, onePage: true }, 'reconciliation');
	const attempts = result?.telemetry.upstreamAttempts ?? 0;
	const observed = result?.scanState === 'observed_end' && result.rejected === 0;
	const matched = observed && result.observations.some(row => row.incident === item.incident);
	const reason = observed
		? resource === 'nossa' ? closedPending : matched ? 'unconfirmed_observation' : 'closed_no_confirmation'
		: resource === 'nossa_closed' && result?.failureReason === 'transport_timeout' && attempts > 0
			? closedTimeout
			: result?.failureReason ?? (attempts === 0 && !result ? 'waiting_for_poll_slot' : 'sync_run_failed');
	// A zero-request deferral keeps the Closed stage across restarts and gate contention.
	const nextReason = resource === 'nossa_closed' && attempts === 0 ? item.reason : reason;
	const retryDelay = Math.min(900, Math.round(60 * 2 ** Math.min(item.failures, 4) * (0.8 + Math.random() * 0.4)));
	const delay = observed && resource === 'nossa' ? 0
		: observed ? (matched ? 900 : 3600)
			: attempts === 0 ? 30 : retryDelay;
	// A writer-confirmed observation has already moved due_at. Preserve its state.
	await database`UPDATE public.nossa_ticket_watch SET lease_token=NULL,lease_until=NULL,attempts=attempts+${attempts},
		reason=CASE WHEN due_at <= clock_timestamp() THEN
			CASE WHEN ${matched} AND ${resource} = 'nossa_closed' THEN COALESCE(NULLIF(reason, ${item.reason}), ${nextReason}) ELSE ${nextReason} END
			ELSE reason END,
		failures=CASE WHEN due_at <= clock_timestamp() AND ${attempts} > 0 AND NOT ${observed}
			THEN failures+1 ELSE failures END,
		due_at=CASE WHEN due_at <= clock_timestamp() AND ${delay} > 0
			THEN clock_timestamp()+${delay}::integer*interval '1 second' ELSE due_at END
		WHERE ticket_id=${item.ticket_id}::uuid AND lease_token=${token}::uuid`;
	return true;
}

// The reconciliation control row serializes discovery. Each existing window owns its interval,
// including incomplete windows whose outstanding portions are handled by the retry queue.
function insertUnownedRecoveryRanges(tx: TransactionSQL) {
	return tx`, merged AS (
		SELECT stream, range_agg(tstzrange(start_at,end_at,'[)')) AS ranges
		FROM candidates WHERE end_at>start_at GROUP BY stream
	), uncovered AS (
		SELECT m.stream, segment
		FROM merged m CROSS JOIN LATERAL unnest(m.ranges) AS source_range
		CROSS JOIN LATERAL unnest(tstzmultirange(source_range) - COALESCE((
			SELECT range_agg(tstzrange(w.start_at,w.end_at,'[)')) FROM public.nossa_recovery_windows w
			WHERE w.stream=m.stream AND w.start_at<upper(source_range) AND w.end_at>lower(source_range)
		),'{}'::tstzmultirange)) AS segment
	)
	INSERT INTO public.nossa_recovery_windows(stream,start_at,end_at,cursor_at)
	SELECT stream,lower(segment),upper(segment),lower(segment) FROM uncovered
	ON CONFLICT (stream,end_at) DO NOTHING`;
}

export async function discoverLegacyNossaRecoveryWindows(database: SQL, retryEnabled = false): Promise<void> {
	await database.begin(async tx => {
		const [control] = await tx`SELECT gap_checked_at FROM public.nossa_reconciliation WHERE singleton AND enabled FOR UPDATE`;
		if (!control) return;
		// Seed recent historical outages on first enable, then continue incrementally.
		await tx`WITH source_runs AS (
			SELECT id,stream,started_at,finished_at FROM public.sync_runs
			WHERE origin='scheduled_poll' AND stream IN ('open','closed') AND finished_at IS NOT NULL AND http_successes>0
				AND started_at >= clock_timestamp()-interval '7 days'
			UNION ALL
			SELECT p.* FROM (VALUES ('open'),('closed')) r(stream) CROSS JOIN LATERAL (
				SELECT id,stream,started_at,finished_at FROM public.sync_runs
				WHERE origin='scheduled_poll' AND stream=r.stream AND finished_at IS NOT NULL AND http_successes>0
					AND started_at < clock_timestamp()-interval '7 days'
				ORDER BY started_at DESC,id DESC LIMIT 1
			) p
		), recent AS (
			SELECT stream, started_at, lag(finished_at) OVER (PARTITION BY stream ORDER BY started_at,id) AS preceding
			FROM source_runs
		), candidates AS (
			SELECT stream,date_trunc('second',preceding)-interval '15 minutes' AS start_at,
				date_trunc('second',started_at)+interval '1 second' AS end_at
			FROM recent WHERE started_at-preceding >= interval '1 hour'
				AND started_at >= COALESCE(${control.gap_checked_at ?? null}::timestamptz,'-infinity')
		)
		${retryEnabled ? insertUnownedRecoveryRanges(tx) : tx`
			INSERT INTO public.nossa_recovery_windows(stream,start_at,end_at,cursor_at)
			SELECT stream,start_at,end_at,start_at FROM candidates ON CONFLICT DO NOTHING`}`;
		// Finished runs may be written later than their start. Leave overlap and deduplicate.
		await tx`UPDATE public.nossa_reconciliation SET gap_checked_at=clock_timestamp()-interval '1 hour' WHERE singleton`;
	});
}

export async function discoverNossaRecoveryWindows(database: SQL, retryEnabled = false): Promise<void> {
	await database.begin(async tx => {
		const [control] = await tx`SELECT gap_checked_at FROM public.nossa_reconciliation WHERE singleton AND enabled FOR UPDATE`;
		if (!control) return;
		// Catch up in bounded time slices. Only finalized runs with dated bounds are evidence.
		const [range] = await tx`SELECT
			GREATEST(COALESCE(${control.gap_checked_at ?? null}::timestamptz, '-infinity'), statement_timestamp()-interval '7 days') AS lower_at,
			LEAST(statement_timestamp(), GREATEST(COALESCE(${control.gap_checked_at ?? null}::timestamptz, '-infinity'),
				statement_timestamp()-interval '7 days')+interval '6 hours') AS upper_at`;
		if (!range || range.upper_at <= range.lower_at) return;
		await tx`WITH source_runs AS MATERIALIZED (
			SELECT stream, started_at, window_from, date_trunc('second', window_to)+interval '1 second' AS end_at,
				(http_successes > 0 AND rejected=0 AND (error_code IS NULL OR error_code='coverage_unproven')
					AND status IN ('partial','succeeded')) AS observed
			FROM public.sync_runs
			WHERE origin='scheduled_poll' AND stream IN ('open','closed') AND window_from IS NOT NULL AND window_to IS NOT NULL
				AND started_at >= ${range.lower_at}::timestamptz-interval '24 hours' AND started_at <= ${range.upper_at}
				AND finished_at > ${range.lower_at} AND finished_at <= ${range.upper_at}
		), gaps AS (
			SELECT stream,window_from AS start_at,end_at FROM source_runs WHERE NOT observed
			UNION ALL
			SELECT r.stream,prior.end_at,r.window_from
			FROM source_runs r CROSS JOIN LATERAL (
				SELECT date_trunc('second',window_to)+interval '1 second' AS end_at
				FROM public.sync_runs p WHERE p.origin='scheduled_poll' AND p.stream=r.stream
					AND p.started_at < r.started_at AND p.started_at >= r.started_at-interval '7 days'
					AND p.finished_at IS NOT NULL AND p.window_from IS NOT NULL AND p.window_to IS NOT NULL
					AND p.http_successes>0 AND p.rejected=0 AND (p.error_code IS NULL OR p.error_code='coverage_unproven')
					AND p.status IN ('partial','succeeded')
				ORDER BY p.started_at DESC,p.id DESC LIMIT 1
			) prior WHERE r.observed AND prior.end_at < r.window_from
		), candidates AS (
			SELECT g.stream, g.end_at, GREATEST(min(g.start_at), '2026-01-01 00:00:00+07'::timestamptz) AS start_at
			FROM gaps g WHERE NOT EXISTS (
				SELECT 1 FROM source_runs r WHERE r.stream=g.stream AND r.observed
					AND r.window_from<=g.start_at AND r.end_at>=g.end_at
			)
			GROUP BY g.stream,g.end_at
		)
		${retryEnabled ? insertUnownedRecoveryRanges(tx) : tx`INSERT INTO public.nossa_recovery_windows(stream,start_at,end_at,cursor_at)
		SELECT c.stream,c.start_at,c.end_at,c.start_at FROM candidates c
		WHERE c.end_at>c.start_at AND NOT EXISTS (
			SELECT 1 FROM public.nossa_recovery_windows w WHERE w.stream=c.stream
				AND w.start_at<=c.start_at AND w.end_at>=c.end_at
		)
		ON CONFLICT (stream,end_at) DO NOTHING`}`;
		await tx`UPDATE public.nossa_reconciliation SET gap_checked_at=${range.upper_at} WHERE singleton`;

	});
}

export async function reviewNossaRecoveryWindow(database: SQL, now: number, run: Run,
	options?: { readonly retryEnabled: boolean; readonly onRetry?: () => void }): Promise<boolean> {
	if (options?.retryEnabled && await reviewNossaRecoveryRetry(database, (request, origin) => {
		options.onRetry?.();
		return run(request, origin);
	})) return true;
	const [gap] = await database<{ id: string; stream: string; cursor_at: Date; end_at: Date; width_seconds: number; claim_marker: string }[]>`
		WITH candidate AS (
			SELECT id FROM public.nossa_recovery_windows
			WHERE cursor_at < end_at AND (retry_at IS NULL OR retry_at <= clock_timestamp())
			AND (state <> 'running' OR updated_at < clock_timestamp()-interval '5 minutes')
			ORDER BY end_at DESC, cursor_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
		)
		UPDATE public.nossa_recovery_windows w SET state='running',updated_at=clock_timestamp()
		FROM candidate c WHERE w.id=c.id
		RETURNING w.id,w.stream,w.cursor_at,w.end_at,w.width_seconds,w.updated_at::text AS claim_marker`;
	if (!gap) return false;
	const from = gap.cursor_at.getTime() / 1000;
	const stop = Math.min(gap.end_at.getTime() / 1000, from + gap.width_seconds);
	const resource = gap.stream === 'open' ? 'nossa' : 'nossa_closed';
	const result = await run({ resource, dateFrom: formatNossaWibSecond(from), dateTo: formatNossaWibSecond(stop - 1),
		limit: 1000, onePage: true }, 'weekly_review');
	const needsSplit = needsRecoveryWindowSplit(result);
	if (needsSplit && stop - from > 1) {
		await database`UPDATE public.nossa_recovery_windows SET width_seconds=${Math.floor((stop-from)/2)},state='pending',
			last_run_id=${result?.runId || null}::uuid,updated_at=clock_timestamp()
			WHERE id=${gap.id}::uuid AND state='running' AND updated_at=${gap.claim_marker}::timestamptz`;
	} else if (result && (result.scanState === 'observed_end' || needsSplit)) {
		const unresolved = result.rejected > 0 || needsSplit;
		const unresolvedItem = unresolved ? [{ from, toExclusive: stop, runId: result.runId,
			reason: needsSplit ? result.failureReason ?? result.scanState : 'rejected_observations' }] : [];
		if (options) {
			await database.begin(async tx => {
				const [locked] = await tx`SELECT id FROM public.nossa_recovery_windows
					WHERE id=${gap.id}::uuid AND state='running' AND updated_at=${gap.claim_marker}::timestamptz FOR UPDATE`;
				if (!locked) return;
				if (unresolved) await enqueueNossaRecoveryRetry(tx, gap.id, from, stop,
					needsSplit ? 'window_split_required' : 'rejected_observations', result.runId || null,
					needsSplit ? 'needs_review' : 'queued', 60);
				const pending = await hasUnresolvedRecoveryRetries(tx, gap.id);
				await tx`UPDATE public.nossa_recovery_windows SET cursor_at=${new Date(stop*1000)},retry_at=NULL,
					width_seconds=${Math.min(3600, gap.width_seconds * (unresolved ? 1 : 2))},
					state=CASE WHEN ${stop >= gap.end_at.getTime()/1000}
						THEN CASE WHEN jsonb_array_length(unresolved)>0 OR ${pending} THEN 'incomplete' ELSE 'observed' END
						ELSE 'pending' END,
					last_run_id=${result.runId || null}::uuid,updated_at=clock_timestamp()
					WHERE id=${gap.id}::uuid`;
			});
			return true;
		}
		await database`UPDATE public.nossa_recovery_windows SET cursor_at=${new Date(stop*1000)},retry_at=NULL,
			width_seconds=${Math.min(3600, gap.width_seconds * (unresolved ? 1 : 2))},
			unresolved=unresolved || ${JSON.stringify(unresolvedItem)}::text::jsonb,
			state=CASE WHEN ${stop >= gap.end_at.getTime()/1000} THEN CASE WHEN jsonb_array_length(unresolved)>0 OR ${unresolved} THEN 'incomplete' ELSE 'observed' END ELSE 'pending' END,
			last_run_id=${result.runId || null}::uuid,updated_at=clock_timestamp()
			WHERE id=${gap.id}::uuid AND state='running' AND updated_at=${gap.claim_marker}::timestamptz`;
	} else {
		await database`UPDATE public.nossa_recovery_windows SET retry_at=${new Date(now+60_000)},state='retryable',
			last_run_id=${result?.runId || null}::uuid,updated_at=clock_timestamp()
			WHERE id=${gap.id}::uuid AND state='running' AND updated_at=${gap.claim_marker}::timestamptz`;
	}
	return true;
}
