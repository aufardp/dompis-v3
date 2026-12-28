import { sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { selectAuthorizedWorkzoneIds, type TicketAuthorizationContext } from './authorization';
import * as schema from './schema';

type Reader = Pick<BunSQLDatabase<typeof schema>, 'execute'>;
import { projectGamasImpactDetails } from '../../contracts/src/gamas-impact';
import type { NossaTicketDisplayDetails } from '../../contracts/src/nossa-ticket-projection';
import type { GamasChild, GamasGroup, GamasGroupDetail, GamasLevel, GamasOverview, GamasReviewReason } from '../../contracts/src/gamas';
import { gamasTicketTypes } from '../../contracts/src/operational-bucket';
import { gamasParentReferenceSql, validGamasParentReferenceSql } from './gamas-relation-sql';

export type { GamasLevel } from '../../contracts/src/gamas';
export interface GamasFilters {
	view: 'active' | 'history' | 'review';
	sort?: 'newest' | 'oldest';
	from: Date;
	before: Date;
	activeStatusDay?: { from: Date; before: Date };
	incident?: string;
	kind?: string;
	lifecycle?: string;
	reviewReason?: GamasReviewReason;
	level: GamasLevel;
	region?: string;
	branch?: string;
	service_area?: string;
	workzone?: string;
	granularity: 'day' | 'week';
}

function gamasSelection(context: TicketAuthorizationContext, filters: GamasFilters, parentAnchor?: string) {
	const levels: GamasLevel[] = ['region', 'branch', 'service_area', 'workzone'];
	const geographic = sql.join(levels.flatMap((level) => {
		const id = filters[level];
		return id ? [sql`AND ${sql.identifier(level + '_id')} = ${id}::uuid`] : [];
	}), sql` `);
	const locationSelected = levels.some((level) => filters[level]);
	const reference = gamasParentReferenceSql(sql`t.gamas_incident`);
	const validParentReference = validGamasParentReferenceSql(sql`t.incident`, sql`t.gamas_incident`);
	const population = filters.incident ? sql`TRUE` : {
		active: sql`lifecycle = 'open'`,
		history: sql`reported_at >= ${filters.from.toISOString()}::timestamptz
			AND reported_at < ${filters.before.toISOString()}::timestamptz`,
		review: sql`review_reason IS NOT NULL`
	}[filters.view];
	const reviewReason = sql`CASE
		WHEN p.id IS NULL THEN 'parent_unavailable'
		WHEN p.lifecycle IS NULL OR p.lifecycle NOT IN ('open', 'closed') THEN 'parent_status_unknown'
		WHEN p.lifecycle = 'closed' AND cg.active_children > 0 THEN 'closed_with_active_children'
	END`;
	// Active and history views require a visible parent. Limit child aggregation to those parents early.
	const parentDriven = Boolean(parentAnchor) || (!filters.incident && filters.view !== 'review');
	const activeStatusDay = filters.activeStatusDay;
	const statusDay = activeStatusDay ? sql`
		AND t.status_at >= ${activeStatusDay.from.toISOString()}::timestamptz
		AND t.status_at < ${activeStatusDay.before.toISOString()}::timestamptz` : sql.empty();
	const parentPopulation = filters.incident || filters.view === 'review' ? sql.empty()
		: filters.view === 'active' ? sql`AND t.lifecycle = 'open' ${statusDay}` : sql`
			AND t.reported_at >= ${filters.from.toISOString()}::timestamptz
			AND t.reported_at < ${filters.before.toISOString()}::timestamptz`;
	return sql`
		WITH allowed AS MATERIALIZED (${selectAuthorizedWorkzoneIds(context, 'tickets.read')}),
		zones AS MATERIALIZED (
			SELECT w.id AS workzone_id, w.name AS workzone_name, sa.id AS service_area_id, sa.name AS service_area_name,
				b.id AS branch_id, b.name AS branch_name, r.id AS region_id, r.name AS region_name
			FROM allowed JOIN public.workzones w USING (id)
			JOIN public.service_areas sa ON sa.id = w.service_area_id
			JOIN public.branches b ON b.id = sa.branch_id
			JOIN public.regions r ON r.id = b.region_id
		), matching_zones AS (SELECT * FROM zones WHERE TRUE ${geographic}),
		parents AS MATERIALIZED (
			SELECT t.id, t.incident, nullif(upper(btrim(t.jenis_tiket_2)), '') AS kind, t.status, t.lifecycle,
				t.workzone_id, zones.workzone_name, t.reported_at, t.status_at,
				CASE WHEN t.lifecycle = 'closed' AND t.resolved_at >= t.reported_at
					THEN extract(epoch FROM t.resolved_at - t.reported_at)::float8 END AS recovery
			FROM public.tickets t JOIN zones USING (workzone_id)
			WHERE (upper(btrim(t.jenis_tiket_1)) = 'GAMAS' OR upper(btrim(t.jenis_tiket_2)) IN
				(${sql.join(gamasTicketTypes.map(kind => sql`${kind}`), sql`, `)}))
				AND NOT (${validParentReference})
				${parentPopulation}
				${parentAnchor ? sql`AND t.id = ${parentAnchor}::uuid` : sql.empty()}
		), children AS MATERIALIZED (
			SELECT t.id, t.incident, t.status, t.lifecycle, ${reference} AS parent_ref, z.*
			FROM public.tickets t JOIN matching_zones z USING (workzone_id)
			${parentDriven ? sql`JOIN parents p ON p.incident = ${reference}` : sql.empty()}
			WHERE ${validParentReference}
		), child_groups AS (
			SELECT parent_ref, min(id::text)::uuid AS anchor, count(*)::int AS children,
				count(*) FILTER (WHERE lifecycle = 'open')::int AS active_children
			FROM children GROUP BY parent_ref
		), classified_groups AS (
			SELECT coalesce(p.incident, cg.parent_ref) AS group_ref, coalesce(p.id, cg.anchor) AS id,
				p.incident, p.kind, p.status, p.lifecycle, p.reported_at, p.status_at, p.recovery, p.workzone_name AS parent_workzone_name,
				coalesce(cg.children, 0) AS children, coalesce(cg.active_children, 0) AS active_children,
				${reviewReason} AS review_reason
			FROM parents p FULL JOIN child_groups cg ON cg.parent_ref = p.incident
			WHERE TRUE
				${filters.kind ? sql`AND p.kind = ${filters.kind}` : sql.empty()}
				${filters.lifecycle ? sql`AND p.lifecycle = ${filters.lifecycle}` : sql.empty()}
				${locationSelected ? sql`AND (cg.anchor IS NOT NULL OR p.workzone_id IN (SELECT workzone_id FROM matching_zones))` : sql.empty()}
				${filters.incident ? sql`AND (p.incident = ${filters.incident} OR EXISTS (
					SELECT 1 FROM children c WHERE c.parent_ref = cg.parent_ref AND c.incident = ${filters.incident}
				))` : sql.empty()}
		), matched AS MATERIALIZED (
			SELECT * FROM classified_groups WHERE (${population})
				${filters.view === 'review' && filters.reviewReason ? sql`AND review_reason = ${filters.reviewReason}` : sql.empty()}
		)`;
}

export async function readGamasDashboard(db: Reader, context: TicketAuthorizationContext, filters: GamasFilters, after?: string) {
	const oldest = filters.sort === 'oldest';
	const direction = oldest ? sql`ASC` : sql`DESC`;
	const comparison = oldest ? sql`>` : sql`<`;
	const orderedDate = oldest
		? sql`coalesce(reported_at, 'infinity'::timestamptz)` : sql`coalesce(reported_at, '-infinity'::timestamptz)`;
	const impactId = sql.identifier(filters.level + '_id');
	const impactName = sql.identifier(filters.level + '_name');
	const [result] = await db.execute<{ payload: GamasOverview & { head: string | null; cursorExpired: boolean } }>(sql`
		${gamasSelection(context, filters)},
		ordered AS (SELECT *, ${orderedDate} AS sort_at FROM matched),
		page AS (
			SELECT id, incident, kind, status, lifecycle, reported_at AS "reportedAt", status_at AS "statusAt",
				recovery AS "recoverySeconds", parent_workzone_name AS workzone, children,
				active_children AS "activeChildren", review_reason AS "reviewReason", sort_at
			FROM ordered
			${after ? sql`WHERE (sort_at, id) ${comparison} (SELECT sort_at, id FROM ordered WHERE id = ${after}::uuid)` : sql.empty()}
			ORDER BY sort_at ${direction}, id ${direction} LIMIT 26
		), trend AS (
			SELECT date_trunc(${filters.granularity}, reported_at AT TIME ZONE 'Asia/Jakarta')::date AS date, count(*)::int AS total
			FROM matched WHERE reported_at IS NOT NULL GROUP BY 1 ORDER BY 1
		), impact AS (
			SELECT ${impactId} AS id, ${impactName} AS name, count(DISTINCT c.parent_ref)::int AS groups, count(*)::int AS children
			FROM children c JOIN matched m ON m.group_ref = c.parent_ref
			GROUP BY 1, 2 ORDER BY children DESC, name, id LIMIT 20
		)
		SELECT jsonb_build_object(
			'asOf', statement_timestamp(), 'total', count(*)::int,
			'head', (SELECT id FROM ordered ORDER BY sort_at ${direction}, id ${direction} LIMIT 1),
			'cursorExpired', ${after ? sql`NOT EXISTS (SELECT 1 FROM ordered WHERE id = ${after}::uuid)` : sql`FALSE`},
			'active', count(*) FILTER (WHERE lifecycle = 'open')::int,
			'children', coalesce(sum(children), 0), 'sample', count(recovery)::int,
			'missingDuration', count(*) FILTER (WHERE lifecycle = 'closed' AND recovery IS NULL)::int,
			'median', percentile_cont(0.5) WITHIN GROUP (ORDER BY recovery),
			'p90', percentile_cont(0.9) WITHIN GROUP (ORDER BY recovery),
			'kinds', coalesce((SELECT jsonb_agg(DISTINCT kind ORDER BY kind) FROM parents WHERE kind IS NOT NULL AND kind <> ''), '[]'),
			'trend', CASE WHEN ${filters.view === 'history' && !filters.incident}
				THEN coalesce((SELECT jsonb_agg(trend ORDER BY date) FROM trend), '[]') ELSE '[]' END,
			'impact', coalesce((SELECT jsonb_agg(impact ORDER BY children DESC, name, id) FROM impact), '[]'),
			'groups', coalesce((SELECT jsonb_agg(to_jsonb(page) - 'sort_at' ORDER BY sort_at ${direction}, id ${direction}) FROM page), '[]')
		) AS payload FROM matched`);
	if (!result) throw new Error('gamas_dashboard_missing');
	const { groups, ...overview } = result.payload as GamasOverview & { head: string | null; cursorExpired: boolean };
	return { ...overview, groups: groups.slice(0, 25), next: groups.length > 25 ? groups[24]?.id ?? null : null };
}

export async function readGamasChildren(db: Reader, context: TicketAuthorizationContext, filters: GamasFilters, anchor: string, after?: string) {
	const rank = sql`(c.incident IS DISTINCT FROM ${filters.incident ?? null}::text)`;
	const [result] = await db.execute<{ children: GamasChild[] }>(sql`
		${gamasSelection(context, filters)}
		SELECT coalesce((
			SELECT jsonb_agg(to_jsonb(child) - 'search_rank' ORDER BY child.search_rank, child.id) FROM (
				SELECT c.id, c.incident, c.status, c.workzone_name AS workzone, ${rank} AS search_rank
				FROM children c WHERE c.parent_ref = m.group_ref
				${after ? sql`AND (${rank}, c.id) > (
					SELECT (position.incident IS DISTINCT FROM ${filters.incident ?? null}::text), position.id
					FROM children position WHERE position.id = ${after}::uuid AND position.parent_ref = m.group_ref
				)` : sql.empty()}
				ORDER BY search_rank, c.id LIMIT 26
			) child
		), '[]') AS children FROM matched m WHERE m.id = ${anchor}::uuid`);
	if (!result) return null;
	return { children: result.children.slice(0, 25), next: result.children.length > 25 ? result.children[24]?.id ?? null : null };
}


export async function readGamasGroupDetail(
	db: Reader, context: TicketAuthorizationContext, filters: GamasFilters, anchor: string
): Promise<GamasGroupDetail | null> {
	const [row] = await db.execute<{ [Key in keyof GamasGroup]: GamasGroup[Key] } & {
		resolvedAt: string | null; closedAt: string | null;
		summary: string | null; details: NossaTicketDisplayDetails | null;
		solution: string | null; worklog: string | null;
	}>(sql`
		${gamasSelection(context, filters, anchor)}
		SELECT m.id, m.incident, m.kind, m.status, m.lifecycle, m.reported_at AS "reportedAt", m.status_at AS "statusAt",
			m.recovery AS "recoverySeconds", m.parent_workzone_name AS workzone, m.children,
			m.active_children AS "activeChildren", m.review_reason AS "reviewReason",
			t.resolved_at AS "resolvedAt", t.closed_at AS "closedAt", t.summary,
			t.display_details AS details, t.actual_solution AS solution, t.last_updated_work_log AS worklog
		FROM matched m JOIN public.tickets t ON t.incident = m.incident
		WHERE m.id = ${anchor}::uuid
	`);
	if (!row) return null;
	const { summary, details, solution, worklog, id, incident, kind, status, lifecycle, reportedAt, statusAt, recoverySeconds,
		workzone, children, activeChildren, reviewReason, resolvedAt, closedAt } = row;
	const includeSourceCounts = context.globalScope && !filters.region && !filters.branch && !filters.service_area && !filters.workzone;
	return {
		id, incident, kind, status, lifecycle, reportedAt, statusAt, recoverySeconds, workzone, children, activeChildren, reviewReason, resolvedAt, closedAt,
		impact: projectGamasImpactDetails({ summary, details, solution, worklog }, includeSourceCounts)
	};
}
