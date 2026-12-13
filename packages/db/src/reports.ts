import { and, asc, eq, gt, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { joinedTicketAccessPredicate, type AuthorizationContext, type TicketAuthorizationContext } from './authorization';
import { buildJoinedTicketPredicates, buildPreselectedTicketPredicates, selectCurrentTicketCounts, workorderDetailTypeExpression, type TicketListFilters } from './tickets';
import * as schema from './schema';

type ReportReader = Pick<BunSQLDatabase<typeof schema>, 'select' | 'selectDistinct'>;

export type SemestaOrganizationLevel = 'area' | 'region' | 'branch' | 'service_area' | 'workzone';

export async function listSemestaExportRows(database: ReportReader, context: TicketAuthorizationContext, filters: TicketListFilters,
	position: { reportedAt: string | null; incident: string } | undefined, limit: number) {
	const predicates = buildJoinedTicketPredicates(context, filters);
	const after = position ? (position.reportedAt
		? or(gt(schema.tickets.reportedAt, sql`${position.reportedAt}::timestamptz`), and(eq(schema.tickets.reportedAt, sql`${position.reportedAt}::timestamptz`), gt(schema.tickets.incident, position.incident)), isNull(schema.tickets.reportedAt))
		: and(isNull(schema.tickets.reportedAt), gt(schema.tickets.incident, position.incident))) : undefined;
	return database.select({
		incident: schema.tickets.incident, status: schema.tickets.status, lifecycle: schema.tickets.lifecycle,
		bucket: schema.tickets.operationalBucket, jenisTiket1: schema.tickets.jenisTiket1,
		jenisTiket2: schema.tickets.jenisTiket2, reportedAt: schema.tickets.reportedAt,
		bookingAt: schema.tickets.bookingAt, resolvedAt: schema.tickets.resolvedAt, closedAt: schema.tickets.closedAt,
		sourcePayload: schema.tickets.sourcePayload, summary: schema.tickets.summary, ownerGroup: schema.tickets.ownerGroup,
		customerSegment: schema.tickets.customerSegment, serviceType: schema.tickets.serviceType, sourceWitel: schema.tickets.sourceWitel,
		sourceWorkzone: schema.tickets.sourceWorkzone, statusAt: schema.tickets.statusAt, gamasIncident: schema.tickets.gamasIncident,
		sourceTicket: schema.tickets.sourceTicket, channel: schema.tickets.channel, customerType: schema.tickets.customerType,
		serviceNo: schema.tickets.serviceNo, symptom: schema.tickets.symptom, actualSolution: schema.tickets.actualSolution,
		classificationFlag: schema.tickets.classificationFlag, realm: schema.tickets.realm, pendingReason: schema.tickets.pendingReason,
		guaranteeStatus: schema.tickets.guaranteeStatus, flaggingManja: schema.tickets.flaggingManja,
		sqmUpdateReason: schema.tickets.sqmUpdateReason,
		reportedAtCursor: sql<string | null>`CASE WHEN ${schema.tickets.reportedAt} IS NULL THEN NULL ELSE to_char(${schema.tickets.reportedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
		bookingAtTtr: sql<string | null>`CASE WHEN ${schema.tickets.bookingAt} IS NULL THEN NULL ELSE to_char(${schema.tickets.bookingAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
		resolvedAtTtr: sql<string | null>`CASE WHEN ${schema.tickets.resolvedAt} IS NULL THEN NULL ELSE to_char(${schema.tickets.resolvedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
		workzoneCode: schema.workzones.code,
		workzoneName: schema.workzones.name, serviceAreaName: schema.serviceAreas.name,
		branchName: schema.branches.name
	}).from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(and(...predicates, after))
		.orderBy(sql`${schema.tickets.reportedAt} ASC NULLS LAST`, asc(schema.tickets.incident)).limit(limit);
}

/** Complete accepted NOSSA data item; this is only used by the separately authorized source-payload export. */
export async function listSemestaSourceExportRows(database: ReportReader, context: TicketAuthorizationContext, filters: TicketListFilters,
	afterId: string | undefined, limit: number) {
	const predicates = buildJoinedTicketPredicates(context, filters);
	return database.select({ id: schema.tickets.id, incident: schema.tickets.incident, sourceEndpoint: schema.tickets.sourceEndpoint,
		sourcePayload: schema.tickets.sourcePayload })
		.from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(and(...predicates, isNotNull(schema.tickets.sourcePayload), afterId ? gt(schema.tickets.id, afterId) : undefined))
		.orderBy(asc(schema.tickets.id)).limit(limit);
}

export async function listScopedSemestaOrganizationOptions(
	database: ReportReader,
	context: AuthorizationContext,
	level: SemestaOrganizationLevel,
	parentId: string | undefined,
	after: string | undefined,
	limit: number
) {
	const activePath = and(eq(schema.workzones.active, true), eq(schema.serviceAreas.active, true),
		eq(schema.branches.active, true), eq(schema.regions.active, true), eq(schema.areas.active, true),
		joinedTicketAccessPredicate(context, 'tickets.read'));
	const take = limit + 1;
	let rows: Array<{ id: string; code: string; name: string }>;
	if (level === 'area') {
		rows = await database.selectDistinct({ id: schema.areas.id, code: schema.areas.code, name: schema.areas.name }).from(schema.workzones)
			.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
			.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
			.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
			.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
			.where(and(activePath, after ? gt(schema.areas.id, after) : undefined)).orderBy(asc(schema.areas.id)).limit(take);
	} else if (level === 'region') {
		rows = await database.selectDistinct({ id: schema.regions.id, code: schema.regions.code, name: schema.regions.name }).from(schema.workzones)
			.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
			.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
			.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
			.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
			.where(and(activePath, parentId ? eq(schema.regions.areaId, parentId) : undefined, after ? gt(schema.regions.id, after) : undefined)).orderBy(asc(schema.regions.id)).limit(take);
	} else if (level === 'branch') {
		rows = await database.selectDistinct({ id: schema.branches.id, code: schema.branches.code, name: schema.branches.name }).from(schema.workzones)
			.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
			.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
			.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
			.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
			.where(and(activePath, parentId ? eq(schema.branches.regionId, parentId) : undefined, after ? gt(schema.branches.id, after) : undefined)).orderBy(asc(schema.branches.id)).limit(take);
	} else if (level === 'service_area') {
		rows = await database.selectDistinct({ id: schema.serviceAreas.id, code: schema.serviceAreas.code, name: schema.serviceAreas.name }).from(schema.workzones)
			.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
			.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
			.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
			.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
			.where(and(activePath, parentId ? eq(schema.serviceAreas.branchId, parentId) : undefined, after ? gt(schema.serviceAreas.id, after) : undefined)).orderBy(asc(schema.serviceAreas.id)).limit(take);
	} else {
		rows = await database.selectDistinct({ id: schema.workzones.id, code: schema.workzones.code, name: schema.workzones.name }).from(schema.workzones)
			.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
			.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
			.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
			.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
			.where(and(activePath, parentId ? eq(schema.workzones.serviceAreaId, parentId) : undefined, after ? gt(schema.workzones.id, after) : undefined)).orderBy(asc(schema.workzones.id)).limit(take);
	}
	const hasMore = rows.length > limit;
	const options = hasMore ? rows.slice(0, limit) : rows;
	return { options, nextCursor: hasMore ? options.at(-1)?.id ?? null : null };
}

export async function getSemestaFilterValues(database: ReportReader, context: AuthorizationContext) {
	const listValues = (column: AnyPgColumn) => database.selectDistinct({ value: sql<string | null>`${column}` })
		.from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(joinedTicketAccessPredicate(context, 'tickets.read'))
		.orderBy(asc(column)).limit(100)
		.then((rows) => rows.map((row) => row.value).filter((value): value is string => value !== null));
	const [statuses, jenisTiket1, jenisTiket2, classificationFlags] = await Promise.all([
		listValues(schema.tickets.status), listValues(schema.tickets.jenisTiket1),
		listValues(schema.tickets.jenisTiket2), listValues(schema.tickets.classificationFlag)
	]);
	return { statuses, jenisTiket1, jenisTiket2, classificationFlags };
}

/** Semesta trend cells use the exact same scoped and reported-date predicates as its headline and list. */
export async function getSemestaTrends(
	database: ReportReader,
	context: AuthorizationContext,
	filters: TicketListFilters,
	granularity: 'day' | 'month' = 'day'
) {
	const predicates = and(...buildPreselectedTicketPredicates(context, filters));
	const reportedDay = sql`date_trunc(${granularity === 'month' ? sql.raw("'month'") : sql.raw("'day'")}, ${schema.tickets.reportedAt} AT TIME ZONE 'Asia/Jakarta')`;
	const byType = await database.select({
		date: granularity === 'month'
			? sql<string>`to_char(${reportedDay}, 'YYYY-MM')`
			: sql<string>`to_char(${reportedDay}, 'YYYY-MM-DD')`,
		type: schema.tickets.jenisTiket2,
		count: sql<number>`count(*)::int`
	}).from(schema.tickets)
		.where(predicates)
		.groupBy(reportedDay, schema.tickets.jenisTiket2)
		.orderBy(asc(reportedDay), asc(schema.tickets.jenisTiket2));
	const byKpiSegment = await database.select({
		date: granularity === 'month'
			? sql<string>`to_char(${reportedDay}, 'YYYY-MM')`
			: sql<string>`to_char(${reportedDay}, 'YYYY-MM-DD')`,
		segment: schema.tickets.kpiSeg,
		count: sql<number>`count(*)::int`
	}).from(schema.tickets)
		.where(predicates)
		.groupBy(reportedDay, schema.tickets.kpiSeg)
		.orderBy(asc(reportedDay), asc(schema.tickets.kpiSeg));
	const byWorkzone = await database.select({
		workzoneId: schema.workzones.id,
		workzoneCode: schema.workzones.code,
		workzoneName: schema.workzones.name,
		count: sql<number>`count(*)::int`
	}).from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.where(predicates)
		.groupBy(schema.workzones.id, schema.workzones.code, schema.workzones.name)
		.orderBy(asc(schema.workzones.code));
	return { byType, byKpiSegment, byWorkzone };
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
		workzoneName: schema.workzones.name,
		regionId: schema.regions.id,
		region: schema.regions.name,
		branchId: schema.branches.id,
		branch: schema.branches.name,
		serviceAreaId: schema.serviceAreas.id,
		serviceArea: schema.serviceAreas.name,
		bucket: counts.operationalBucket,
		lifecycle: counts.lifecycle,
		kpiSeg: counts.kpiSeg,
		count: sql<number>`sum(${counts.weight})::int`
	}).from(counts)
		.innerJoin(schema.workzones, eq(schema.workzones.id, counts.workzoneId))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.groupBy(schema.workzones.id, schema.workzones.name,
			schema.regions.id, schema.regions.name, schema.branches.id, schema.branches.name,
			schema.serviceAreas.id, schema.serviceAreas.name, counts.operationalBucket, counts.lifecycle, counts.kpiSeg)
		.orderBy(asc(schema.regions.name), asc(schema.branches.name), asc(schema.serviceAreas.name), asc(schema.workzones.name),
			asc(counts.operationalBucket), asc(counts.lifecycle));
}

/** Current operational matrix. Unknown lifecycle remains a separate count; no ticket is inferred open from an unfamiliar status. */
export async function getWorkorderMatrix(
	database: ReportReader,
	context: AuthorizationContext,
	filters: TicketListFilters
) {
	const rolledUp = Bun.env.TICKET_CURRENT_ROLLUPS === 'true'
		? await getCurrentWorkorderMatrixRows(database, context, filters)
		: undefined;
	const rows = rolledUp ?? await database.select({
		workzoneId: schema.workzones.id,
		workzoneName: schema.workzones.name,
		regionId: schema.regions.id,
		region: schema.regions.name,
		branchId: schema.branches.id,
		branch: schema.branches.name,
		serviceAreaId: schema.serviceAreas.id,
		serviceArea: schema.serviceAreas.name,
		bucket: schema.tickets.operationalBucket,
		lifecycle: schema.tickets.lifecycle,
		kpiSeg: schema.tickets.kpiSeg,
		count: sql<number>`count(*)::int`
	}).from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(and(...buildJoinedTicketPredicates(context, filters)))
		.groupBy(schema.workzones.id, schema.workzones.name,
			schema.regions.id, schema.regions.name, schema.branches.id, schema.branches.name,
			schema.serviceAreas.id, schema.serviceAreas.name, schema.tickets.operationalBucket, schema.tickets.lifecycle, schema.tickets.kpiSeg)
		.orderBy(asc(schema.regions.name), asc(schema.branches.name), asc(schema.serviceAreas.name), asc(schema.workzones.name),
			asc(schema.tickets.operationalBucket), asc(schema.tickets.lifecycle));
	const detailType = workorderDetailTypeExpression();
	const details = await database.select({
		workzoneId: schema.workzones.id,
		bucket: schema.tickets.operationalBucket,
		lifecycle: schema.tickets.lifecycle,
		kpiSeg: schema.tickets.kpiSeg,
		detailType,
		count: sql<number>`count(*)::int`
	}).from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(and(...buildJoinedTicketPredicates(context, filters)))
		.groupBy(schema.workzones.id, schema.tickets.operationalBucket, schema.tickets.lifecycle,
			schema.tickets.kpiSeg, detailType)
		.orderBy(asc(schema.tickets.operationalBucket), asc(schema.tickets.kpiSeg), asc(detailType));
	return { rows, details };
}

/** Small daily close histogram, fetched independently so the matrix can render first. */
export async function getWorkorderHourlyClose(
	database: ReportReader,
	context: AuthorizationContext,
	filters: TicketListFilters
) {
	return database.select({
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
}
