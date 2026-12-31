import { and, eq, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import type { TicketServiceHistoryDays, TicketServiceHistoryItem } from '../../contracts/src/ticket-service-history';
import { preselectedTicketAccessPredicate, ticketAccessPredicate, type AuthorizationContext } from './authorization';
import { gamasParentReferenceSql, validGamasParentReferenceSql } from './gamas-relation-sql';
import * as schema from './schema';

type HistoryReader = Pick<BunSQLDatabase<typeof schema>, 'select' | 'execute'>;
type HistoryPagePosition = { id: string; reportedAt: string };
type HistoryPage = { incidents: number; episodes: number; items: (TicketServiceHistoryItem & { id: string })[] };
const tickets = schema.tickets;
const workzones = schema.workzones;
export const ticketServiceHistoryLimit = 500;
export const ticketServiceHistoryPageSize = 20;

export async function findTicketServiceHistoryAnchor(db: HistoryReader, auth: AuthorizationContext, incident: string, days: TicketServiceHistoryDays) {
	const reported = tickets.reportedAt;
	const validReported = sql`isfinite(${reported}) AND ${reported} <= statement_timestamp()`;
	const [anchor] = await db.select({
		id: tickets.id, version: tickets.version, serviceNo: tickets.serviceNo,
		serviceType: sql<string | null>`upper(btrim(${tickets.serviceType}))`,
		before: sql<string | null>`CASE WHEN ${validReported}
			THEN to_char(${reported} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
		from: sql<string | null>`CASE WHEN ${validReported}
			THEN to_char((${reported} - ${days}::int * interval '24 hours') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`
	}).from(tickets).where(and(eq(tickets.incident, incident), ticketAccessPredicate(auth, 'tickets.read'))).limit(1);
	return anchor;
}

export function ticketServiceHistoryQuery(auth: AuthorizationContext, filters: {
	serviceNo: string; serviceType: string; from: string; before: string;
}, position?: HistoryPagePosition) {
	const validParent = validGamasParentReferenceSql(tickets.incident, tickets.gamasIncident);
	const parent = gamasParentReferenceSql(tickets.gamasIncident);
	return sql`
		WITH candidates AS MATERIALIZED (
			SELECT ${tickets.id} AS id, ${tickets.reportedAt} AS reported_at,
				CASE WHEN ${validParent} THEN 'gamas:' || ${parent} ELSE 'ticket:' || ${tickets.id}::text END AS episode,
				${validParent} AS gamas_child
			FROM ${tickets}
			WHERE ${tickets.serviceNo} = ${filters.serviceNo}
				AND ${tickets.reportedAt} >= ${filters.from}::timestamptz AND ${tickets.reportedAt} < ${filters.before}::timestamptz
				AND upper(btrim(${tickets.serviceType})) = ${filters.serviceType}
				AND upper(btrim(${tickets.classificationFlag})) = 'TECHNICAL'
				AND ${tickets.operationalBucket} IN ('kpi_customer', 'kpi_proactive', 'non_kpi_unspec', 'gamas')
				AND ${tickets.lifecycle} IN ('open', 'closed')
				AND ${preselectedTicketAccessPredicate(auth, 'tickets.read')}
			ORDER BY ${tickets.reportedAt} DESC, ${tickets.id} DESC
			LIMIT ${ticketServiceHistoryLimit + 1}
		), counts AS (
			SELECT count(*)::int AS incidents, count(DISTINCT episode)::int AS episodes FROM candidates
		), page AS (
			SELECT * FROM candidates
			WHERE (SELECT incidents FROM counts) <= ${ticketServiceHistoryLimit}
				${position ? sql`AND (reported_at, id) < (${position.reportedAt}::timestamptz, ${position.id}::uuid)` : sql``}
			ORDER BY reported_at DESC, id DESC
			LIMIT ${ticketServiceHistoryPageSize + 1}
		)
		SELECT incidents, episodes, coalesce((
			SELECT jsonb_agg(jsonb_build_object(
				'id', page.id, 'incident', ${tickets.incident},
				'reportedAt', to_char(page.reported_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
				'lifecycle', ${tickets.lifecycle}, 'workzone', ${workzones.code},
				'ticketType', coalesce(nullif(btrim(${tickets.jenisTiket2}), ''), ${tickets.jenisTiket1}),
				'hasGamasRelation', page.gamas_child
			) ORDER BY page.reported_at DESC, page.id DESC)
			FROM page JOIN ${tickets} ON ${tickets.id} = page.id
			JOIN ${workzones} ON ${workzones.id} = ${tickets.workzoneId}
		), '[]'::jsonb) AS items FROM counts`;
}

export async function readTicketServiceHistory(db: HistoryReader, auth: AuthorizationContext,
	filters: Parameters<typeof ticketServiceHistoryQuery>[1], position?: HistoryPagePosition): Promise<HistoryPage> {
	const [result] = await db.execute<HistoryPage>(
		ticketServiceHistoryQuery(auth, filters, position)
	);
	if (!result) throw new Error('ticket_service_history_missing_counts');
	return result as HistoryPage;
}
