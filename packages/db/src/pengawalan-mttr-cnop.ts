import { mttrCnopMetrics, mttrCnopReportMetrics, type MttrCnopDetailMetric, type MttrCnopDetailResult, type MttrCnopExclusionSummary, type MttrCnopLevel, type MttrCnopMetric, type MttrCnopReportMetric, type MttrCnopRow } from '../../contracts/src/mttr-cnop';
import type { IofnLevel, IofnLocation } from '../../contracts/src/iofn';
import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { joinedTicketAccessPredicate, type AuthorizationContext } from './authorization';
import { pemenanganPublishedScope } from './pengawalan-pemenangan';
import * as schema from './schema';
import { cnopExcludedSql, cnopExclusionReasonsSql } from './tsel-cnop-eligibility';
import type { TselCnopImpact, TselCnopRule } from '../../contracts/src/tsel-cnop-eligibility';

const { nossaCnopTicketFacts: tickets, workzones, serviceAreas, branches, regions, areas } = schema;
type Db = BunSQLDatabase<typeof schema>;
type Query = {
	level: MttrCnopLevel; from: Date; until: Date; asOf: Date;
	regionIds?: readonly string[]; branchIds?: readonly string[];
};
export const cnopGeography = { area: areas, region: regions, branch: branches, service_area: serviceAreas, workzone: workzones };
type IofnQuery = Omit<Query, 'level'> & { level?: IofnLevel; location?: IofnLocation | undefined; unitIds?: readonly string[]; reportMetric?: MttrCnopReportMetric | undefined };
const normalizedType = sql<string>`upper(btrim(${tickets.jenisTiket2}))`;
const reportTypes = [
	...mttrCnopReportMetrics.map((key) => [key, mttrCnopMetrics[key].type] as const),
	['premium', 'TSEL PREMIUM'] as const
];
const metric = sql<MttrCnopMetric | null>`CASE ${normalizedType} ${sql.join(reportTypes.map(([key, type]) =>
	sql`WHEN ${type} THEN ${key}::text`), sql` `)} END`;
const target = sql<number | null>`CASE ${normalizedType} ${sql.join(reportTypes.map(([key, type]) =>
	sql`WHEN ${type} THEN ${mttrCnopMetrics[key].hours}::int`), sql` `)} END`;

function candidate(db: Pick<Db, 'select'>, auth: AuthorizationContext, query: IofnQuery, rules: readonly TselCnopRule[], iofn = false) {
	const unit = cnopGeography[query.level ?? 'area'];
	const location = query.location;
	const validResolution = sql`${tickets.resolvedAt} >= ${tickets.reportedAt} AND ${tickets.resolvedAt} <= ${query.asOf}`;
	const duration = sql<number | null>`CASE WHEN ${validResolution}
		THEN (extract(epoch from (${tickets.resolvedAt} - ${tickets.reportedAt})) / 3600)::double precision END`;
	const result = sql<MttrCnopDetailResult>`CASE
		WHEN ${cnopExcludedSql(tickets.incidentDomain, rules)} THEN 'excluded'
		WHEN ${target} IS NULL OR ${tickets.resolvedAt} IS NULL OR NOT (${validResolution}) THEN 'unassessable'
		WHEN ${tickets.resolvedAt} <= ${tickets.reportedAt} + (${target}) * interval '1 hour' THEN 'comply'
		ELSE 'not_comply' END`;
	return db.select({
		unitId: sql<string>`${unit.id}`.as('unit_id'), name: unit.name, id: tickets.id, incident: tickets.incident, ticketType: tickets.jenisTiket2,
		branch: sql<string>`${branches.name}`.as('branch_name'), reportedAt: tickets.reportedAt, resolvedAt: tickets.resolvedAt,
		incidentDomain: tickets.incidentDomain,
		metric: metric.as('metric'), result: result.as('result'), duration: duration.as('duration'), target: target.as('target')
	}).from(tickets)
		.innerJoin(workzones, eq(workzones.id, tickets.workzoneId))
		.innerJoin(serviceAreas, eq(serviceAreas.id, workzones.serviceAreaId))
		.innerJoin(branches, eq(branches.id, serviceAreas.branchId))
		.innerJoin(regions, eq(regions.id, branches.regionId))
		.innerJoin(areas, eq(areas.id, regions.areaId))
		.where(and(iofn ? joinedTicketAccessPredicate(auth, 'tickets.read') : pemenanganPublishedScope(auth),
			inArray(normalizedType, reportTypes.filter(([key]) => !query.reportMetric || query.reportMetric === key).map(([, type]) => type)),
			gte(tickets.reportedAt, query.from), lt(tickets.reportedAt, query.until), lte(tickets.reportedAt, query.asOf),
			location ? eq(cnopGeography[location.level].id, location.id) : undefined,
			query.unitIds ? inArray(unit.id, query.unitIds) : undefined,
			query.regionIds?.length ? inArray(regions.id, query.regionIds) : undefined,
			query.branchIds?.length ? inArray(branches.id, query.branchIds) : undefined)).as('cnop_candidate');
}

export async function readMttrCnopGroups(db: Db, auth: AuthorizationContext, query: Query, rules: readonly TselCnopRule[]) {
	const c = candidate(db, auth, query, rules);
	const rows = await db.select({ unitId: c.unitId, name: c.name, metric: c.metric, result: c.result, total: sql<number>`count(*)::int` })
		.from(c).groupBy(c.unitId, c.name, c.metric, c.result).orderBy(asc(c.name), asc(c.unitId));
	const grouped = new Map<string, MttrCnopRow>();
	const excluded = new Map<string, MttrCnopExclusionSummary>();
	for (const row of rows) {
		if (row.result === 'excluded') {
			const entry = excluded.get(row.unitId);
			if (entry) entry.total += row.total;
			else excluded.set(row.unitId, { unitId: row.unitId, name: row.name, total: row.total });
			continue;
		}
		let unit = grouped.get(row.unitId);
		if (!unit) {
			unit = { unitId: row.unitId, name: row.name, unclassified: 0,
				metrics: Object.fromEntries(Object.keys(mttrCnopMetrics).map((key) => [key, { comply: 0, not_comply: 0, unassessable: 0 }])) as MttrCnopRow['metrics'] };
			grouped.set(row.unitId, unit);
		}
		if (row.metric) unit.metrics[row.metric][row.result] = row.total;
	}
	return { rows: [...grouped.values()], exclusions: [...excluded.values()] };
}

export function readMttrCnopTickets(db: Db, auth: AuthorizationContext, query: Query & {
	unitId: string; metric: MttrCnopDetailMetric; result: MttrCnopDetailResult; after?: string;
}, rules: readonly TselCnopRule[]) {
	const c = candidate(db, auth, query, rules);
	return readCnopDetail(db, c, query, rules);
}

function readCnopDetail(db: Pick<Db, 'select'>, c: ReturnType<typeof candidate>, query: {
	unitId?: string; metric: MttrCnopDetailMetric; result: MttrCnopDetailResult; after?: string;
}, rules: readonly TselCnopRule[]) {
	const metricFilter = query.metric === 'unclassified' ? isNull(c.metric)
		: query.metric === 'all_classified' ? isNotNull(c.metric) : eq(c.metric, query.metric);
	return db.select({ id: c.id, incident: c.incident, ticketType: c.ticketType, branch: c.branch,
		reportedAt: c.reportedAt, resolvedAt: c.resolvedAt, duration: c.duration, target: c.target, result: c.result,
		exclusionReasons: query.result === 'excluded' ? cnopExclusionReasonsSql(c.incidentDomain, rules) : sql<null>`NULL` })
		.from(c).where(and(query.unitId ? eq(c.unitId, query.unitId) : undefined, metricFilter, eq(c.result, query.result),
			query.after ? gt(c.id, query.after) : undefined)).orderBy(asc(c.id)).limit(51);
}

export function readIofnCnopCounts(db: Pick<Db, 'select'>, auth: AuthorizationContext, query: IofnQuery, rules: readonly TselCnopRule[]) {
	const c = candidate(db, auth, query, rules, true);
	if (query.level) return db.select({ unitId: c.unitId, metric: c.metric, result: c.result, count: sql<number>`count(*)::int` })
		.from(c).groupBy(c.unitId, c.metric, c.result);
	return db.select({ unitId: sql<null>`NULL`, metric: c.metric, result: c.result, count: sql<number>`count(*)::int` })
		.from(c).groupBy(c.metric, c.result);
}

export function readIofnCnopTickets(db: Pick<Db, 'select'>, auth: AuthorizationContext, query: IofnQuery & {
	metric: MttrCnopReportMetric; result: MttrCnopDetailResult; after?: string;
}, rules: readonly TselCnopRule[]) {
	return readCnopDetail(db, candidate(db, auth, { ...query, reportMetric: query.metric }, rules, true), query, rules);
}

export function previewMttrCnopExclusions(db: Db, auth: AuthorizationContext, query: Query,
	before: readonly TselCnopRule[], after: readonly TselCnopRule[]) {
	return db.transaction(async (tx) => {
		await tx.execute(sql`SET LOCAL statement_timeout = '3s'`);
		const c = candidate(tx, auth, query, []);
		const previous = cnopExcludedSql(c.incidentDomain, before);
		const proposed = cnopExcludedSql(c.incidentDomain, after);
		const [impact] = await tx.select({
			candidates: sql<number>`count(*)::int`,
			blankDomain: sql<number>`(count(*) FILTER (WHERE coalesce(${c.incidentDomain}, '') !~ '[^[:space:]]'))::int`,
			excludedBefore: sql<number>`(count(*) FILTER (WHERE ${previous}))::int`,
			excludedAfter: sql<number>`(count(*) FILTER (WHERE ${proposed}))::int`,
			becameExcluded: sql<number>`(count(*) FILTER (WHERE NOT (${previous}) AND ${proposed}))::int`,
			becameIncluded: sql<number>`(count(*) FILTER (WHERE ${previous} AND NOT (${proposed})))::int`
		} satisfies Record<keyof TselCnopImpact, unknown>).from(c);
		return impact;
	}, { accessMode: 'read only' });
}
