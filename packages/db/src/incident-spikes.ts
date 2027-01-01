import { sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import type { IncidentSpikeItem, IncidentSpikeSlot } from '../../contracts/src/ticket-analytics';
import { gamasParentReferenceSql, validGamasParentReferenceSql } from './gamas-relation-sql';
import { analyticsPageSize } from './status-duration';
import { technicalTicketSql } from './technical-ticket-sql';
import type * as schema from './schema';

type Reader = Pick<BunSQLDatabase<typeof schema>, 'execute'>;
const slotLimit = 2000;
type Filter = { workzoneId: string; hour: Date; asOf: Date };
type Page = { after?: string };
type Summary = { overLimit: boolean; slots: IncidentSpikeSlot[]; gamasGroups: number; topTypes: { type: string; count: number }[] };
type Detail = { overLimit: boolean; cursorAvailable: boolean; items: (IncidentSpikeItem & { id: string })[] };

export function incidentSpikeQuery(filter: Filter, page?: Page) {
	const hour = sql`${filter.hour.toISOString()}::timestamptz`;
	const asOf = sql`${filter.asOf.toISOString()}::timestamptz`;
	const isChild = validGamasParentReferenceSql(sql`t.incident`, sql`t.gamas_incident`);
	const base = sql`WITH slots AS (
		SELECT n AS slot, ${hour}-n*interval '168 hours' AS start_at FROM generate_series(0,${page ? 0 : 6}) n
	), matched AS MATERIALIZED (
		SELECT s.slot,t.id,t.incident,t.status,t.reported_at AS reported_at,
			coalesce(nullif(btrim(t.jenis_tiket_2),''),nullif(btrim(t.jenis_tiket_1),''),'Belum terklasifikasi') AS kind,
			CASE WHEN ${isChild} THEN ${gamasParentReferenceSql(sql`t.gamas_incident`)} END AS gamas_group,
			(t.first_source_seen_at IS NOT NULL AND t.first_source_seen_at > s.start_at+interval '75 minutes') AS late
		FROM slots s CROSS JOIN LATERAL (
			SELECT id,incident,status,reported_at,jenis_tiket_1,jenis_tiket_2,gamas_incident,first_source_seen_at FROM public.tickets t
			WHERE t.workzone_id=${filter.workzoneId}::uuid AND t.reported_at >= s.start_at AND t.reported_at < s.start_at+interval '1 hour'
				AND ${technicalTicketSql(sql`t.classification_flag`, sql`t.operational_bucket`)}
				AND (t.first_source_seen_at IS NULL OR t.first_source_seen_at <= ${asOf})
			ORDER BY t.reported_at DESC,t.id DESC LIMIT ${slotLimit + 1}
		) t
	), totals AS (
		SELECT s.slot,s.start_at,count(m.id)::int AS count,count(m.id) FILTER (WHERE m.late)::int AS late
		FROM slots s LEFT JOIN matched m USING (slot) GROUP BY s.slot,s.start_at
	)`;
	if (page) return sql`${base}, results AS (
		SELECT id,incident,status,reported_at,kind,gamas_group,late FROM matched
		WHERE (SELECT count FROM totals) <= ${slotLimit}
		${page.after ? sql`AND (reported_at,id) < (SELECT reported_at,id FROM matched WHERE id=${page.after}::uuid)` : sql.empty()}
		ORDER BY reported_at DESC,id DESC LIMIT ${analyticsPageSize + 1}
	) SELECT (SELECT count > ${slotLimit} FROM totals) AS "overLimit",
		${page.after ? sql`EXISTS(SELECT 1 FROM matched WHERE id=${page.after}::uuid)` : sql`true`} AS "cursorAvailable",
		coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'incident',incident,'status',status,
			'reportedAt',reported_at,'ticketType',kind,'hasGamasRelation',gamas_group IS NOT NULL,'late',late)
			ORDER BY reported_at DESC,id DESC) FROM results),'[]'::jsonb) AS items`;
	return sql`${base}, quality AS (
		SELECT s.*, s.count <= ${slotLimit} AND NOT EXISTS (
			SELECT 1 FROM (VALUES ('open',0),('open',30),('closed',0),('closed',30)) AS expected(stream,minute)
			WHERE NOT EXISTS (
				SELECT 1 FROM public.sync_runs r WHERE r.stream=expected.stream AND r.origin='scheduled_poll'
					AND r.started_at >= s.start_at+expected.minute*interval '1 minute'
					AND r.started_at < s.start_at+(expected.minute+30)*interval '1 minute'
					AND r.finished_at <= least(${asOf},s.start_at+interval '75 minutes')
					AND r.http_successes>0 AND r.rejected=0
					AND (r.status='succeeded' OR (r.status='partial' AND r.error_code='coverage_unproven'))
			)
		) AS usable FROM totals s
	), top_types AS (
		SELECT kind AS type,count(*)::int AS count FROM matched WHERE slot=0 GROUP BY kind ORDER BY count DESC,kind LIMIT 3
	) SELECT (SELECT count > ${slotLimit} FROM totals WHERE slot=0) AS "overLimit",
		(SELECT count(DISTINCT gamas_group)::int FROM matched WHERE slot=0) AS "gamasGroups",
		coalesce((SELECT jsonb_agg(top_types ORDER BY count DESC,type) FROM top_types),'[]'::jsonb) AS "topTypes",
		coalesce((SELECT jsonb_agg(jsonb_build_object('hour',start_at,'count',count,'late',late,'usable',usable) ORDER BY slot) FROM quality),'[]'::jsonb) AS slots`;
}

export async function readIncidentSpike(db: Reader, filter: Filter): Promise<Summary> {
	const [row] = await db.execute(incidentSpikeQuery(filter));
	if (!row) throw new Error('incident_spike_result_missing');
	return row as Summary;
}

export async function readIncidentSpikeTickets(db: Reader, filter: Filter, page: Page): Promise<Detail> {
	const [row] = await db.execute(incidentSpikeQuery(filter, page));
	if (!row) throw new Error('incident_spike_result_missing');
	return row as Detail;
}
