import { and, asc, eq, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import type { AuthorizationContext } from './authorization';
import { buildJoinedTicketPredicates, buildPreselectedTicketPredicates, selectCurrentTicketCounts, type TicketListFilters } from './tickets';
import * as schema from './schema';

type ReportReader = Pick<BunSQLDatabase<typeof schema>, 'select'>;

/** Semesta trend cells use the exact same scoped and reported-date predicates as its headline and list. */
export async function getSemestaTrends(
	database: ReportReader,
	context: AuthorizationContext,
	filters: TicketListFilters
) {
	const predicates = and(...buildPreselectedTicketPredicates(context, filters));
	const byType = await database.select({
		date: sql<string>`to_char(date_trunc('day', ${schema.tickets.reportedAt} AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM-DD')`,
		type: schema.tickets.jenisTiket2,
		count: sql<number>`count(*)::int`
	}).from(schema.tickets)
		.where(predicates)
		.groupBy(sql`date_trunc('day', ${schema.tickets.reportedAt} AT TIME ZONE 'Asia/Jakarta')`, schema.tickets.jenisTiket2)
		.orderBy(asc(sql`date_trunc('day', ${schema.tickets.reportedAt} AT TIME ZONE 'Asia/Jakarta')`), asc(schema.tickets.jenisTiket2));
	const byWorkzone = await database.select({
		date: sql<string>`to_char(date_trunc('day', ${schema.tickets.reportedAt} AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM-DD')`,
		workzoneId: schema.workzones.id,
		workzoneCode: schema.workzones.code,
		workzoneName: schema.workzones.name,
		count: sql<number>`count(*)::int`
	}).from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.where(predicates)
		.groupBy(sql`date_trunc('day', ${schema.tickets.reportedAt} AT TIME ZONE 'Asia/Jakarta')`, schema.workzones.id, schema.workzones.code, schema.workzones.name)
		.orderBy(asc(sql`date_trunc('day', ${schema.tickets.reportedAt} AT TIME ZONE 'Asia/Jakarta')`), asc(schema.workzones.code));
	return { byType, byWorkzone };
}

export async function getCurrentWorkorderMatrixRows(
	database: ReportReader,
	context: AuthorizationContext,
	filters: TicketListFilters
) {
	const counts = selectCurrentTicketCounts(database, context, filters);
	if (!counts) return undefined;
	return database.select({
		workzoneId: schema.workzones.id,
		workzoneCode: schema.workzones.code,
		workzoneName: schema.workzones.name,
		serviceArea: schema.serviceAreas.name,
		branch: schema.branches.name,
		bucket: counts.operationalBucket,
		lifecycle: counts.lifecycle,
		count: sql<number>`sum(${counts.weight})::int`
	}).from(counts)
		.innerJoin(schema.workzones, eq(schema.workzones.id, counts.workzoneId))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.groupBy(schema.workzones.id, schema.workzones.code, schema.workzones.name,
			schema.serviceAreas.name, schema.branches.name, counts.operationalBucket, counts.lifecycle)
		.orderBy(asc(schema.workzones.code), asc(counts.operationalBucket), asc(counts.lifecycle));
}

/** Current operational matrix. Unknown lifecycle remains a separate count; no ticket is inferred open from an unfamiliar status. */
export async function getWorkorderMatrix(
	database: ReportReader,
	context: AuthorizationContext,
	filters: TicketListFilters
) {
	const predicates = and(...buildJoinedTicketPredicates(context, filters));
	const rolledUp = Bun.env.TICKET_CURRENT_ROLLUPS === 'true'
		? await getCurrentWorkorderMatrixRows(database, context, filters)
		: undefined;
	const rows = rolledUp ?? await database.select({
		workzoneId: schema.workzones.id,
		workzoneCode: schema.workzones.code,
		workzoneName: schema.workzones.name,
		serviceArea: schema.serviceAreas.name,
		branch: schema.branches.name,
		bucket: schema.tickets.operationalBucket,
		lifecycle: schema.tickets.lifecycle,
		count: sql<number>`count(*)::int`
	}).from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(predicates)
		.groupBy(schema.workzones.id, schema.workzones.code, schema.workzones.name,
			schema.serviceAreas.name, schema.branches.name, schema.tickets.operationalBucket, schema.tickets.lifecycle)
		.orderBy(asc(schema.workzones.code), asc(schema.tickets.operationalBucket), asc(schema.tickets.lifecycle));
	const hourlyClosed = await database.select({
		hour: sql<number>`extract(hour from ${schema.tickets.resolvedAt} AT TIME ZONE 'Asia/Jakarta')::int`,
		count: sql<number>`count(*)::int`
	}).from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(and(...buildJoinedTicketPredicates(context, { ...filters, population: 'closed_today' })))
		.groupBy(sql`extract(hour from ${schema.tickets.resolvedAt} AT TIME ZONE 'Asia/Jakarta')`)
		.orderBy(asc(sql`extract(hour from ${schema.tickets.resolvedAt} AT TIME ZONE 'Asia/Jakarta')`));
	return { rows, hourlyClosed };
}
