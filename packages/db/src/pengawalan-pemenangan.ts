import { and, asc, eq, gte, gt, inArray, lt, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { joinedTicketAccessPredicate, type AuthorizationContext } from './authorization';
import { b2cComplianceHours, classCompliance, isB2cCompliance, manjaApplies, manjaCompliance } from './ticket-compliance';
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
const hours = { diamond: 3, platinum: 6, gold: 12, reguler: 24 };
const geography = { area: areas, region: regions, branch: branches, service_area: serviceAreas };
const closeDay = sql<string | null>`CASE WHEN ${tickets.closedAt} >= ${from} AND ${tickets.closedAt} < ${before}
	THEN to_char(${tickets.closedAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') END`;
const resolvedDay = sql<string | null>`CASE WHEN ${tickets.resolvedAt} >= ${from} AND ${tickets.resolvedAt} < ${before}
	THEN to_char(${tickets.resolvedAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') END`;

function publishedScope(auth: AuthorizationContext) {
	return and(joinedTicketAccessPredicate(auth, 'tickets.read'),
		sql`EXISTS (SELECT 1 FROM ${pengawalanTopics} WHERE ${pengawalanTopics.areaId} = ${areas.id}
			AND ${pengawalanTopics.destination} = 'cnop' AND ${pengawalanTopics.publication} = 'published'
			AND rtrim(${pengawalanTopics.internalPath}, '/') = ${path})`);
}

function scope(auth: AuthorizationContext, filters: PemenanganGeographyFilter) {
	return and(publishedScope(auth), eq(tickets.operationalBucket, 'kpi_customer'),
		gte(tickets.reportedAt, from), lt(tickets.reportedAt, before),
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
		.where(publishedScope(auth));
}

export async function canReadPemenangan(db: Db, auth: AuthorizationContext) {
	const [match] = await pemenanganGeography(db, auth).limit(1);
	return Boolean(match);
}

export function readPemenanganGeography(db: Db, auth: AuthorizationContext) {
	return pemenanganGeography(db, auth)
		.orderBy(asc(regions.name), asc(branches.name), asc(serviceAreas.name), asc(serviceAreas.id));
}

export function readPemenanganGroups(db: Db, auth: AuthorizationContext, level: PemenanganLevel, filters: PemenanganGeographyFilter = {}) {
	const unit = geography[level];
	return db.select({
		unitId: unit.id, name: unit.name, day: closeDay, resolvedDay,
		hours: sql<number | null>`CASE WHEN ${isB2cCompliance} THEN (${b2cComplianceHours})::int END`,
		classResult: classCompliance, manjaResult: manjaCompliance, manja: manjaApplies.mapWith(Boolean),
		total: sql<number>`count(*)::int`
	}).from(tickets).innerJoin(workzones, eq(workzones.id, tickets.workzoneId))
		.innerJoin(serviceAreas, eq(serviceAreas.id, workzones.serviceAreaId))
		.innerJoin(branches, eq(branches.id, serviceAreas.branchId))
		.innerJoin(regions, eq(regions.id, branches.regionId)).innerJoin(areas, eq(areas.id, regions.areaId))
		.where(and(scope(auth, filters), or(metricPredicate('all'), manjaApplies))).groupBy(sql`1, 2, 3, 4, 5, 6, 7, 8`)
		.orderBy(asc(unit.name), asc(unit.id));
}

export function readPemenanganTickets(db: Db, auth: AuthorizationContext, level: PemenanganLevel, filters: PemenanganGeographyFilter & {
	unitId: string; metric: PemenanganMetric; result: 'comply' | 'not_comply' | 'pending'; day?: string; after?: string;
}) {
	const unit = geography[level];
	const result = filters.metric === 'manja' ? manjaCompliance : classCompliance;
	return db.select({ id: tickets.id, incident: tickets.incident, status: tickets.status, reportedAt: tickets.reportedAt,
		bookingAt: tickets.bookingAt, resolvedAt: tickets.resolvedAt, closedAt: tickets.closedAt, officialResult: result }).from(tickets).innerJoin(workzones, eq(workzones.id, tickets.workzoneId))
		.innerJoin(serviceAreas, eq(serviceAreas.id, workzones.serviceAreaId))
		.innerJoin(branches, eq(branches.id, serviceAreas.branchId))
		.innerJoin(regions, eq(regions.id, branches.regionId)).innerJoin(areas, eq(areas.id, regions.areaId))
		.where(and(scope(auth, filters), eq(unit.id, filters.unitId), metricPredicate(filters.metric),
			filters.result === 'pending' ? sql`(${result}) IS NULL` : eq(result, filters.result),
			filters.day ? eq(closeDay, filters.day) : undefined, filters.after ? gt(tickets.id, filters.after) : undefined))
		.orderBy(asc(tickets.id)).limit(51);
}
