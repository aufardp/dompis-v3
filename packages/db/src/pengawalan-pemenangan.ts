import { and, asc, eq, gte, gt, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { joinedTicketAccessPredicate, type AuthorizationContext } from './authorization';
import { b2cComplianceHours, isB2cCompliance, manjaApplies } from './ticket-compliance';
import * as schema from './schema';

const { tickets, areas, regions, branches, serviceAreas, workzones, pengawalanTopics } = schema;
type Db = BunSQLDatabase<typeof schema>;
const from = new Date('2026-12-01T00:00:00+07:00');
const before = new Date('2027-01-01T00:00:00+07:00');
const path = '/pengawalan/pemenangan-balnus';

export type PemenanganLevel = 'area' | 'region' | 'branch' | 'service_area';
export type PemenanganMetric = 'all' | 'diamond' | 'platinum' | 'gold' | 'reguler' | 'manja';
export interface PemenanganGeographyFilter {
	regionIds?: readonly string[];
	branchIds?: readonly string[];
	serviceAreaIds?: readonly string[];
}
export type PemenanganResult = 'comply_manja' | 'comply' | 'not_comply';
export type PemenanganReason = 'osla' | 'gamas' | 'open_nwh' | 'open_wh' | 'unclassified';
export interface PemenanganAssessmentAt {
	result: SQL<PemenanganResult | null>;
	reason: SQL<PemenanganReason | null>;
}
const hours = { diamond: 3, platinum: 6, gold: 12, reguler: 24 };
const geography = { area: areas, region: regions, branch: branches, service_area: serviceAreas };
const workingHour = sql<string | null>`upper(btrim(coalesce(${tickets.displayDetails}->>'workingHour', '')))`;

function resolvedDay(asOf: Date) {
	return sql<string | null>`CASE WHEN ${tickets.resolvedAt} >= ${from} AND ${tickets.resolvedAt} < ${before} AND ${tickets.resolvedAt} <= ${asOf}
		THEN to_char(${tickets.resolvedAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') END`;
}

function assessAt(asOf: Date): PemenanganAssessmentAt {
	const at = sql`${asOf}`;
	const deadline = sql`${tickets.reportedAt} + (${b2cComplianceHours}) * interval '1 hour'`;
	const closedByAt = sql`${tickets.lifecycle} = 'closed' AND ${tickets.resolvedAt} IS NOT NULL AND ${tickets.resolvedAt} >= ${tickets.reportedAt} AND ${tickets.resolvedAt} <= ${at}`;
	const openAt = sql`${tickets.lifecycle} = 'open' OR (${tickets.lifecycle} = 'closed' AND ${tickets.resolvedAt} > ${at})`;
	const eligible = sql`${isB2cCompliance} AND ${b2cComplianceHours} IS NOT NULL AND ${tickets.reportedAt} IS NOT NULL AND ${tickets.reportedAt} <= ${at}`;
	const result = sql<PemenanganResult | null>`CASE WHEN ${eligible} AND ${closedByAt} THEN
		CASE WHEN ${tickets.resolvedAt} <= ${deadline} THEN
			CASE WHEN ${manjaApplies} AND ${tickets.bookingAt} IS NOT NULL AND ${tickets.resolvedAt} <= ${tickets.bookingAt} + interval '3 hours'
				THEN 'comply_manja' ELSE 'comply' END
		ELSE 'not_comply' END
		WHEN ${eligible} AND ${openAt} THEN CASE WHEN ${deadline} >= ${at} THEN 'comply' ELSE 'not_comply' END END`;
	const reason = sql<PemenanganReason | null>`CASE WHEN (${result}) <> 'not_comply' THEN NULL
		WHEN ${openAt} AND ${tickets.reportedAt} < ${from} THEN 'osla'
		WHEN nullif(btrim(${tickets.gamasIncident}), '') IS NOT NULL THEN 'gamas'
		WHEN ${workingHour} = 'NO' THEN 'open_nwh'
		WHEN ${workingHour} = 'YES' THEN 'open_wh'
		ELSE 'unclassified' END`;
	return { result, reason };
}

export function pemenanganPublishedScope(auth: AuthorizationContext) {
	return and(joinedTicketAccessPredicate(auth, 'tickets.read'),
		sql`EXISTS (SELECT 1 FROM ${pengawalanTopics} WHERE ${pengawalanTopics.areaId} = ${areas.id}
			AND ${pengawalanTopics.destination} = 'cnop' AND ${pengawalanTopics.publication} = 'published'
			AND rtrim(${pengawalanTopics.internalPath}, '/') = ${path})`);
}

function scope(auth: AuthorizationContext, filters: PemenanganGeographyFilter, h1AsOf: Date) {
	return and(pemenanganPublishedScope(auth), eq(tickets.operationalBucket, 'kpi_customer'),
		or(and(gte(tickets.reportedAt, from), lt(tickets.reportedAt, before)),
			and(lt(tickets.reportedAt, from), or(eq(tickets.lifecycle, 'open'), gt(tickets.resolvedAt, h1AsOf)))),
		filters.regionIds?.length ? inArray(regions.id, filters.regionIds) : undefined,
		filters.branchIds?.length ? inArray(branches.id, filters.branchIds) : undefined,
		filters.serviceAreaIds?.length ? inArray(serviceAreas.id, filters.serviceAreaIds) : undefined);
}

function metricPredicate(metric: PemenanganMetric) {
	if (metric === 'manja') return manjaApplies;
	return and(isB2cCompliance, metric === 'all' ? sql`${b2cComplianceHours} IS NOT NULL` : eq(b2cComplianceHours, hours[metric]));
}

function pemenanganGeography(db: Db, auth: AuthorizationContext) {
	return db.selectDistinct({
		regionId: regions.id, regionName: regions.name,
		branchId: branches.id, branchName: branches.name,
		serviceAreaId: serviceAreas.id, serviceAreaName: serviceAreas.name
	}).from(areas)
		.innerJoin(regions, eq(regions.areaId, areas.id)).innerJoin(branches, eq(branches.regionId, regions.id))
		.innerJoin(serviceAreas, eq(serviceAreas.branchId, branches.id)).innerJoin(workzones, eq(workzones.serviceAreaId, serviceAreas.id))
		.where(pemenanganPublishedScope(auth));
}

export async function canReadPemenangan(db: Db, auth: AuthorizationContext) {
	const [match] = await pemenanganGeography(db, auth).limit(1);
	return Boolean(match);
}

export function readPemenanganGeography(db: Db, auth: AuthorizationContext) {
	return pemenanganGeography(db, auth)
		.orderBy(asc(regions.name), asc(branches.name), asc(serviceAreas.name), asc(serviceAreas.id));
}

export function readPemenanganGroups(db: Db, auth: AuthorizationContext, level: PemenanganLevel, filters: PemenanganGeographyFilter = {},
		snapshots: { asOf: Date; h1AsOf: Date }) {
	const unit = geography[level];
	const current = assessAt(snapshots.asOf);
	const h1 = assessAt(snapshots.h1AsOf);
	return db.select({
		unitId: unit.id, name: unit.name, day: resolvedDay(snapshots.asOf),
		hours: sql<number | null>`CASE WHEN ${isB2cCompliance} THEN (${b2cComplianceHours})::int END`,
		classResult: current.result, h1ClassResult: h1.result,
		manjaResult: current.result, h1ManjaResult: h1.result, manja: manjaApplies.mapWith(Boolean),
		classReason: current.reason, h1Population: sql<boolean>`${tickets.reportedAt} <= ${snapshots.h1AsOf}`,
		total: sql<number>`count(*)::int`
	}).from(tickets).innerJoin(workzones, eq(workzones.id, tickets.workzoneId))
		.innerJoin(serviceAreas, eq(serviceAreas.id, workzones.serviceAreaId))
		.innerJoin(branches, eq(branches.id, serviceAreas.branchId))
		.innerJoin(regions, eq(regions.id, branches.regionId)).innerJoin(areas, eq(areas.id, regions.areaId))
		.where(and(scope(auth, filters, snapshots.h1AsOf), or(metricPredicate('all'), manjaApplies))).groupBy(sql`1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11`)
		.orderBy(asc(unit.name), asc(unit.id));
}

export function readPemenanganTickets(db: Db, auth: AuthorizationContext, level: PemenanganLevel, filters: PemenanganGeographyFilter & {
	unitId: string; metric: PemenanganMetric; result: PemenanganResult; day?: string; after?: string; reason?: PemenanganReason;
	asOf: Date; h1AsOf: Date;
}) {
	const unit = geography[level];
	const now = filters.asOf;
	const h1AsOf = filters.h1AsOf;
	const result = assessAt(now).result;
	return db.select({ id: tickets.id, incident: tickets.incident, status: tickets.status, reportedAt: tickets.reportedAt,
		bookingAt: tickets.bookingAt, resolvedAt: tickets.resolvedAt, closedAt: tickets.closedAt, officialResult: result }).from(tickets).innerJoin(workzones, eq(workzones.id, tickets.workzoneId))
		.innerJoin(serviceAreas, eq(serviceAreas.id, workzones.serviceAreaId))
		.innerJoin(branches, eq(branches.id, serviceAreas.branchId))
		.innerJoin(regions, eq(regions.id, branches.regionId)).innerJoin(areas, eq(areas.id, regions.areaId))
		.where(and(scope(auth, filters, h1AsOf), eq(unit.id, filters.unitId), metricPredicate(filters.metric),
			filters.result === 'comply' ? inArray(result, ['comply', 'comply_manja']) : eq(result, filters.result),
		filters.reason ? eq(assessAt(now).reason, filters.reason) : undefined,
		filters.day ? eq(resolvedDay(now), filters.day) : undefined, filters.after ? gt(tickets.id, filters.after) : undefined))
		.orderBy(asc(tickets.id)).limit(51);
}
