import { randomUUID } from 'node:crypto';
import type { SQL } from 'bun';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import type { ReviewRequest } from './nossa-review';
import type { NossaSyncRunResult } from './nossa-sync-run';

type Run = (request: ReviewRequest, origin: 'incident_review' | 'weekly_review' | 'reconciliation') => Promise<NossaSyncRunResult | undefined>;

export async function readNossaBackgroundState(database: SQL) {
	const [state] = await database`SELECT r.enabled,
		COALESCE(NOT g.auth_paused AND COALESCE(g.circuit_until, '-infinity') <= now()
		AND g.next_allowed_at <= now(), false) AS admitted
		,g.next_allowed_at
		FROM public.nossa_reconciliation r LEFT JOIN public.sync_request_gate g ON g.gate_key='nossa'
		WHERE r.singleton=true`;
	return { enabled: state?.enabled === true, admitted: state?.admitted === true,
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

export async function reviewNossaWatchedTicket(database: SQL, now: number, run: Run): Promise<boolean> {
	const token = randomUUID();
	const [item] = await database<{ ticket_id: string; incident: string; failures: number }[]>`WITH candidate AS (
		SELECT w.ticket_id, t.incident FROM public.nossa_ticket_watch w JOIN public.tickets t ON t.id=w.ticket_id
		WHERE w.completed_at IS NULL AND w.due_at <= statement_timestamp()
		AND (w.lease_until IS NULL OR w.lease_until <= statement_timestamp())
		AND t.incident ~ '^[A-Z0-9_-]{1,32}$'
		ORDER BY w.due_at, w.ticket_id FOR UPDATE OF w SKIP LOCKED LIMIT 1
	)
	UPDATE public.nossa_ticket_watch w SET lease_token=${token}::uuid, lease_until=clock_timestamp()+interval '5 minutes'
	FROM candidate c WHERE w.ticket_id=c.ticket_id RETURNING w.ticket_id,c.incident,w.failures`;
	if (!item) return false;
	const bound = formatNossaWibSecond(Math.floor(now / 1000));
	let reason = 'not_found';
	let attempts = 0;
	for (const resource of ['nossa','nossa_closed'] as const) {
		const result = await run({ resource, incident: item.incident, limit: 1000, dateFrom: bound, dateTo: bound }, 'reconciliation');
		attempts += result?.telemetry.upstreamAttempts ?? 0;
		if (result?.scanState !== 'observed_end' || result.rejected > 0) {
			reason = result?.failureReason ?? 'sync_run_failed';
			break;
		}
		if (result.observations.some(row => row.incident === item.incident)) {
			// A valid but stale or undated observation might not be accepted by the writer.
			const [pending] = await database`SELECT reason FROM public.nossa_ticket_watch
				WHERE ticket_id=${item.ticket_id}::uuid AND lease_token=${token}::uuid AND due_at <= clock_timestamp()`;
			if (!pending) break;
			reason = typeof pending.reason === 'string' ? pending.reason : 'unconfirmed_observation';
		}
	}
	const delays: Readonly<Record<string, number>> = { not_found: 3600, unconfirmed_observation: 900,
		stale_status_date: 900, conflicting_status_date: 900, missing_status_date: 900,
		stale_source_update: 900, observation_conflict: 900, circuit_open: 30, unauthorized: 60 };
	const delay = delays[reason] ??
		Math.min(900, Math.round(60 * 2 ** Math.min(item.failures, 4) * (0.8 + Math.random() * 0.4)));
	// The writer moves due_at into the future in its own commit. An expired lease
	// or a newer observation cannot be overwritten by an older attempt.
	await database`UPDATE public.nossa_ticket_watch SET lease_token=NULL,lease_until=NULL,attempts=attempts+${attempts},
		reason=CASE WHEN due_at <= clock_timestamp() THEN ${reason} ELSE reason END,
		failures=CASE WHEN due_at <= clock_timestamp() AND ${attempts} > 0 THEN failures+1 ELSE failures END,
		due_at=GREATEST(due_at,clock_timestamp()+${delay}::integer*interval '1 second')
		WHERE ticket_id=${item.ticket_id}::uuid AND lease_token=${token}::uuid`;
	return true;
}

export async function discoverNossaRecoveryWindows(database: SQL): Promise<void> {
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
		)
		INSERT INTO public.nossa_recovery_windows(stream,start_at,end_at,cursor_at)
		SELECT stream,date_trunc('second',preceding)-interval '15 minutes',date_trunc('second',started_at)+interval '1 second',
			date_trunc('second',preceding)-interval '15 minutes'
		FROM recent WHERE started_at-preceding >= interval '1 hour'
			AND started_at >= COALESCE(${control.gap_checked_at ?? null}::timestamptz,'-infinity')
		ON CONFLICT DO NOTHING`;
		// Finished runs may be written later than their start. Leave overlap and deduplicate.
		await tx`UPDATE public.nossa_reconciliation SET gap_checked_at=clock_timestamp()-interval '1 hour' WHERE singleton`;
	});
}

export async function reviewNossaRecoveryWindow(database: SQL, now: number, run: Run): Promise<boolean> {
	const [gap] = await database<{ id: string; stream: string; cursor_at: Date; end_at: Date; width_seconds: number }[]>`
		SELECT id,stream,cursor_at,end_at,width_seconds FROM public.nossa_recovery_windows
		WHERE cursor_at < end_at AND (retry_at IS NULL OR retry_at <= clock_timestamp())
		AND (state <> 'running' OR updated_at < clock_timestamp()-interval '5 minutes')
		ORDER BY retry_at NULLS FIRST, cursor_at, id LIMIT 1`;
	if (!gap) return false;
	await database`UPDATE public.nossa_recovery_windows SET state='running',updated_at=clock_timestamp()
		WHERE id=${gap.id}::uuid AND cursor_at=${gap.cursor_at}`;
	const from = gap.cursor_at.getTime() / 1000;
	const stop = Math.min(gap.end_at.getTime() / 1000, from + gap.width_seconds);
	const resource = gap.stream === 'open' ? 'nossa' : 'nossa_closed';
	const result = await run({ resource, dateFrom: formatNossaWibSecond(from), dateTo: formatNossaWibSecond(stop - 1),
		limit: 1000, onePage: true }, 'weekly_review');
	const needsSplit = result?.failureReason === 'review_page_budget' || result?.scanState === 'invalid_sequence' ||
		result?.scanState === 'split_required';
	if (needsSplit && stop - from > 1) {
		await database`UPDATE public.nossa_recovery_windows SET width_seconds=${Math.floor((stop-from)/2)},state='pending',
			last_run_id=${result?.runId || null}::uuid,updated_at=clock_timestamp()
			WHERE id=${gap.id}::uuid AND cursor_at=${gap.cursor_at}`;
	} else if (result && (result.scanState === 'observed_end' || needsSplit)) {
		const unresolved = result.rejected > 0 || needsSplit;
		const unresolvedItem = unresolved ? [{ from, toExclusive: stop, runId: result.runId,
			reason: needsSplit ? result.failureReason ?? result.scanState : 'rejected_observations' }] : [];
		await database`UPDATE public.nossa_recovery_windows SET cursor_at=${new Date(stop*1000)},retry_at=NULL,
			width_seconds=${Math.min(3600, gap.width_seconds * (unresolved ? 1 : 2))},
			unresolved=unresolved || ${JSON.stringify(unresolvedItem)}::text::jsonb,
			state=CASE WHEN ${stop >= gap.end_at.getTime()/1000} THEN CASE WHEN jsonb_array_length(unresolved)>0 OR ${unresolved} THEN 'incomplete' ELSE 'observed' END ELSE 'pending' END,
			last_run_id=${result.runId || null}::uuid,updated_at=clock_timestamp()
			WHERE id=${gap.id}::uuid AND cursor_at=${gap.cursor_at}`;
	} else {
		await database`UPDATE public.nossa_recovery_windows SET retry_at=${new Date(now+60_000)},state='retryable',
			last_run_id=${result?.runId || null}::uuid,updated_at=clock_timestamp()
			WHERE id=${gap.id}::uuid AND cursor_at=${gap.cursor_at}`;
	}
	return true;
}
