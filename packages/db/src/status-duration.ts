import { sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import type { DurationBucket } from '../../contracts/src/monitoring-duration';
import type { StatusDurationItem, StatusDurationIssue, StatusDurationMode, StatusDurationSummary } from '../../contracts/src/ticket-analytics';
import type * as schema from './schema';

type Reader = Pick<BunSQLDatabase<typeof schema>, 'execute'>;
export const statusDurationCandidateCap = 5000;
const historyLimit = 64;
export const analyticsPageSize = 30;
type Filter = { workzoneId: string; bucket?: DurationBucket; from: Date; before: Date; asOf: Date; mode: StatusDurationMode };
type Detail = { status?: string; reason?: StatusDurationIssue; after?: string };

export function statusDurationQuery(filter: Filter, detail?: Detail) {
	const from = sql`${filter.from.toISOString()}::timestamptz`;
	const before = sql`${filter.before.toISOString()}::timestamptz`;
	const asOf = sql`${filter.asOf.toISOString()}::timestamptz`;
	// The canonical writer updates tickets.updated_at and inserts status events in the same transaction.
	// No qualifying, non-future end event can predate the local update watermark of its ticket.
	const scoped = (predicate: ReturnType<typeof sql>) => sql`
		SELECT id, incident, status, status_at, reported_at, lifecycle
		FROM public.tickets WHERE workzone_id=${filter.workzoneId}::uuid
		${filter.bucket ? sql`AND operational_bucket=${filter.bucket}` : sql.empty()}
		AND ${predicate} ${filter.mode === 'completed' ? sql`AND updated_at >= ${from}` : sql.empty()}`;
	const open = scoped(sql`lifecycle='open'`);
	// The branches match disjoint populations backed by the existing Workzone indexes.
	const candidates = sql`WITH candidates AS MATERIALIZED (
		${open}
		${filter.mode === 'completed' ? sql`
			UNION ALL ${scoped(sql`lifecycle<>'open' AND reported_at IS NOT NULL`)}
			UNION ALL ${scoped(sql`lifecycle='closed' AND reported_at IS NULL AND closed_at IS NOT NULL`)}
		` : sql.empty()}
		LIMIT ${statusDurationCandidateCap + 1}
	), bounded AS MATERIALIZED (
		SELECT * FROM candidates WHERE (SELECT count(*) FROM candidates) <= ${statusDurationCandidateCap}
	),`;
	const events = filter.mode === 'completed' ? sql`
		events AS (
			SELECT t.incident, e.*, lag(e.id) OVER ordered AS previous_id,
				lag(e.to_status) OVER ordered AS previous_status, lag(e.to_lifecycle) OVER ordered AS previous_lifecycle,
				lag(e.effective_at) OVER ordered AS previous_time,
				count(*) OVER (PARTITION BY e.ticket_id) AS event_count
			FROM bounded t CROSS JOIN LATERAL (
				SELECT id, ticket_id, ticket_version, from_status, to_status, from_lifecycle, to_lifecycle, effective_at, observed_at
				FROM public.ticket_status_events WHERE ticket_id=t.id AND observed_at <= ${asOf}
				ORDER BY ticket_version DESC LIMIT ${historyLimit + 1}
			) e WINDOW ordered AS (PARTITION BY e.ticket_id ORDER BY e.ticket_version)
		), phases AS (
			SELECT id, ticket_id, incident, coalesce(previous_status, from_status, to_status) AS status,
				previous_time AS start_at, effective_at AS end_at,
				CASE WHEN previous_id IS NULL THEN 'missing_start'
					WHEN effective_at IS NULL OR previous_time IS NULL OR NOT isfinite(effective_at) OR NOT isfinite(previous_time) THEN 'missing_timestamp'
					WHEN effective_at = previous_time THEN 'same_time'
					WHEN effective_at < previous_time OR effective_at > observed_at THEN 'reversed_time'
					WHEN previous_status IS DISTINCT FROM from_status OR previous_lifecycle IS DISTINCT FROM from_lifecycle THEN 'broken_chain'
				END AS reason
			FROM events WHERE event_count <= ${historyLimit}
				AND (from_status IS NOT NULL OR previous_id IS NOT NULL)
				AND CASE WHEN isfinite(effective_at) THEN effective_at ELSE observed_at END >= ${from}
				AND CASE WHEN isfinite(effective_at) THEN effective_at ELSE observed_at END < ${before}
			UNION ALL
			SELECT DISTINCT ticket_id, ticket_id, incident, '—', NULL::timestamptz, NULL::timestamptz, 'history_limit'
			FROM events WHERE event_count > ${historyLimit}
		),` : sql`
		phases AS (
			SELECT coalesce(e.id,t.id) AS id, t.id AS ticket_id, t.incident, t.status, e.effective_at AS start_at, ${asOf} AS end_at,
				CASE WHEN e.id IS NULL THEN 'missing_start'
					WHEN e.effective_at IS NULL OR NOT isfinite(e.effective_at) THEN 'missing_timestamp'
					WHEN e.effective_at >= ${asOf} OR e.effective_at > e.observed_at THEN 'reversed_time'
					WHEN e.to_status IS DISTINCT FROM t.status OR e.to_lifecycle IS DISTINCT FROM t.lifecycle
						OR e.effective_at IS DISTINCT FROM t.status_at THEN 'status_mismatch'
				END AS reason
			FROM bounded t LEFT JOIN LATERAL (
				SELECT id, to_status, to_lifecycle, effective_at, observed_at FROM public.ticket_status_events
				WHERE ticket_id=t.id AND observed_at <= ${asOf} ORDER BY ticket_version DESC LIMIT 1
			) e ON true
			CROSS JOIN LATERAL (
				SELECT coalesce(CASE WHEN isfinite(e.effective_at) THEN e.effective_at END,
					CASE WHEN isfinite(t.status_at) THEN t.status_at END, CASE WHEN isfinite(t.reported_at) THEN t.reported_at END) AS filter_time
			) q
			WHERE q.filter_time IS NULL OR (q.filter_time >= ${from} AND q.filter_time < ${before})
		),`;
	const duration = sql`valid AS (
		SELECT *, extract(epoch FROM (end_at-start_at))::double precision AS duration FROM phases WHERE reason IS NULL
	), quality AS (
		SELECT DISTINCT ON (ticket_id,reason) *, NULL::double precision AS duration FROM phases WHERE reason IS NOT NULL
		ORDER BY ticket_id,reason,end_at DESC NULLS LAST,id DESC
	)`;
	if (detail) return sql`${candidates} ${events} ${duration}, selected AS (
		SELECT *, coalesce(duration,-1) AS sort_duration FROM ${detail.reason ? sql`quality WHERE reason=${detail.reason}` : sql`valid WHERE status=${detail.status}`}
	), page AS (
		SELECT * FROM selected ${detail.after ? sql`WHERE (sort_duration,id) < (SELECT sort_duration,id FROM selected WHERE id=${detail.after}::uuid)` : sql.empty()}
		ORDER BY sort_duration DESC,id DESC LIMIT ${analyticsPageSize + 1}
	) SELECT (SELECT count(*)::int FROM candidates) AS candidates,
		${detail.after ? sql`EXISTS(SELECT 1 FROM selected WHERE id=${detail.after}::uuid)` : sql`true`} AS "cursorAvailable",
		coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'incident',incident,'status',status,
			'from',CASE WHEN isfinite(start_at) THEN start_at END,'before',CASE WHEN isfinite(end_at) THEN end_at END,
			'durationSeconds',duration,'reason',reason) ORDER BY sort_duration DESC,id DESC) FROM page),'[]'::jsonb) AS items`;
	return sql`${candidates} ${events} ${duration}, metrics AS (
		SELECT status, count(*)::int AS intervals, count(DISTINCT ticket_id)::int AS tickets,
			percentile_cont(0.5) WITHIN GROUP (ORDER BY duration) AS "medianSeconds",
			CASE WHEN count(*) >= 20 THEN percentile_cont(0.9) WITHIN GROUP (ORDER BY duration) END AS "p90Seconds",
			max(duration) AS "longestSeconds"
		FROM valid GROUP BY status
	), issues AS (SELECT reason,count(*)::int AS tickets FROM quality GROUP BY reason)
	SELECT (SELECT count(*)::int FROM candidates) AS candidates,
		coalesce((SELECT jsonb_agg(metrics ORDER BY "medianSeconds" DESC,status) FROM metrics),'[]'::jsonb) AS rows,
		coalesce((SELECT jsonb_agg(issues ORDER BY tickets DESC,reason) FROM issues),'[]'::jsonb) AS quality`;
}

export async function readStatusDuration(db: Reader, filter: Filter): Promise<Pick<StatusDurationSummary, 'rows' | 'quality'> & { candidates: number }> {
	const [row] = await db.execute(statusDurationQuery(filter));
	if (!row) throw new Error('status_duration_result_missing');
	return row as Pick<StatusDurationSummary, 'rows' | 'quality'> & { candidates: number };
}

export async function readStatusDurationTickets(db: Reader, filter: Filter, detail: Detail): Promise<{
	candidates: number; cursorAvailable: boolean; items: (StatusDurationItem & { id: string })[];
}> {
	const [row] = await db.execute(statusDurationQuery(filter, detail));
	if (!row) throw new Error('status_duration_result_missing');
	return row as { candidates: number; cursorAvailable: boolean; items: (StatusDurationItem & { id: string })[] };
}
