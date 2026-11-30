import { and, asc, desc, eq, gte, gt, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { ticketAccessPredicate, type AuthorizationContext } from './authorization';
import * as schema from './schema';

type TicketReader = Pick<BunSQLDatabase<typeof schema>, 'select'>;

export interface TicketListFilters {
	readonly population?: 'current' | 'open' | 'closed_today' | 'unknown' | 'anomaly' | 'all';
	readonly lifecycle?: 'open' | 'closed' | 'unknown';
	readonly bucket?: 'kpi_customer' | 'kpi_proactive' | 'non_kpi_unspec' | 'non_technical' | 'sqm_update' | 'obsolete' | 'unknown';
	readonly status?: string;
	readonly jenisTiket1?: string;
	readonly jenisTiket2?: string;
	readonly classificationFlag?: string;
	readonly ownerGroup?: string;
	readonly flaggingManja?: string;
	readonly flaggingDatin?: string;
	readonly sourceWorkzone?: string;
	readonly incident?: string;
	readonly serviceNo?: string;
	readonly areaId?: string;
	readonly regionId?: string;
	readonly branchId?: string;
	readonly serviceAreaId?: string;
	readonly workzoneId?: string;
	readonly closedAtFrom?: Date;
	readonly closedAtBefore?: Date;
}

export interface TicketListPosition {
	readonly priority: 0 | 1;
	readonly reportedAt: string | null;
	readonly id: string;
}

/** Exact incident lookup with permission and current hierarchy scope in SQL. */
export async function findTicketDetail(
	database: TicketReader,
	context: AuthorizationContext,
	incident: string
) {
	const [ticket] = await database
		.select({
			id: schema.tickets.id,
			incident: schema.tickets.incident,
			status: schema.tickets.status,
			lifecycle: schema.tickets.lifecycle,
			sourceWorkzone: schema.tickets.sourceWorkzone,
			statusAt: schema.tickets.statusAt,
			sourceUpdatedAt: schema.tickets.sourceUpdatedAt,
			reportedAt: schema.tickets.reportedAt,
			bookingAt: schema.tickets.bookingAt,
			resolvedAt: schema.tickets.resolvedAt,
			reportedAtTtr: sql<string | null>`CASE WHEN ${schema.tickets.reportedAt} IS NULL THEN NULL ELSE to_char(${schema.tickets.reportedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
			bookingAtTtr: sql<string | null>`CASE WHEN ${schema.tickets.bookingAt} IS NULL THEN NULL ELSE to_char(${schema.tickets.bookingAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
			resolvedAtTtr: sql<string | null>`CASE WHEN ${schema.tickets.resolvedAt} IS NULL THEN NULL ELSE to_char(${schema.tickets.resolvedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
			closedAt: schema.tickets.closedAt,
			operationalBucket: schema.tickets.operationalBucket,
			kpiSeg: schema.tickets.kpiSeg,
			jenisTiket1: schema.tickets.jenisTiket1,
			jenisTiket2: schema.tickets.jenisTiket2,
			customerSegment: schema.tickets.customerSegment,
			customerType: schema.tickets.customerType,
			guaranteeStatus: schema.tickets.guaranteeStatus,
			gamasIncident: schema.tickets.gamasIncident,
			flaggingManja: schema.tickets.flaggingManja,
			classificationFlag: schema.tickets.classificationFlag,
			qualityFlags: schema.tickets.qualityFlags,
			version: schema.tickets.version,
			workzoneId: schema.workzones.id,
			workzoneCode: schema.workzones.code,
			workzoneName: schema.workzones.name,
			serviceAreaName: schema.serviceAreas.name,
			branchName: schema.branches.name,
			regionName: schema.regions.name,
			areaName: schema.areas.name
		})
		.from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(and(
			eq(schema.tickets.incident, incident),
			ticketAccessPredicate(context, 'tickets.read')
		))
		.limit(1);
	return ticket;
}

/** Scoped list projection. The raw timestamp string preserves PostgreSQL microseconds for keyset cursors. */
export async function listTickets(
	database: TicketReader,
	context: AuthorizationContext,
	filters: TicketListFilters,
	limit: number,
	position?: TicketListPosition
) {
	const priority = sql<0 | 1>`CASE WHEN ${schema.tickets.bookingAt} IS NOT NULL
		OR upper(btrim(${schema.tickets.customerType})) IN
			('HVC_DIAMOND', 'HVC DIAMOND', 'DIAMOND', 'HVC_PLATINUM', 'HVC PLATINUM', 'PLATINUM')
		THEN 0 ELSE 1 END`;
	const predicates: SQL[] = [ticketAccessPredicate(context, 'tickets.read')];
	if (filters.population === 'open') predicates.push(eq(schema.tickets.lifecycle, 'open'));
	if (filters.population === 'unknown') predicates.push(eq(schema.tickets.lifecycle, 'unknown'));
	if (filters.population === 'anomaly') predicates.push(or(
		eq(schema.tickets.lifecycle, 'unknown'),
		eq(schema.tickets.operationalBucket, 'unknown'),
		and(eq(schema.tickets.lifecycle, 'closed'), isNull(schema.tickets.closedAt))
	)!);
	if (filters.population === 'closed_today') {
		if (!filters.closedAtFrom || !filters.closedAtBefore) throw new Error('closed_today_bounds_required');
		predicates.push(and(
			eq(schema.tickets.lifecycle, 'closed'),
			gte(schema.tickets.closedAt, filters.closedAtFrom),
			lt(schema.tickets.closedAt, filters.closedAtBefore)
		)!);
	}
	if (filters.population === 'current') {
		if (!filters.closedAtFrom || !filters.closedAtBefore) throw new Error('current_population_bounds_required');
		predicates.push(or(
			eq(schema.tickets.lifecycle, 'open'),
			and(
				eq(schema.tickets.lifecycle, 'closed'),
				gte(schema.tickets.closedAt, filters.closedAtFrom),
				lt(schema.tickets.closedAt, filters.closedAtBefore)
			)
		)!);
	}
	if (filters.lifecycle) predicates.push(eq(schema.tickets.lifecycle, filters.lifecycle));
	if (filters.bucket) predicates.push(eq(schema.tickets.operationalBucket, filters.bucket));
	if (filters.status) predicates.push(eq(schema.tickets.status, filters.status));
	if (filters.jenisTiket1) predicates.push(eq(schema.tickets.jenisTiket1, filters.jenisTiket1));
	if (filters.jenisTiket2) predicates.push(eq(schema.tickets.jenisTiket2, filters.jenisTiket2));
	if (filters.classificationFlag) predicates.push(eq(schema.tickets.classificationFlag, filters.classificationFlag));
	if (filters.ownerGroup) predicates.push(eq(schema.tickets.ownerGroup, filters.ownerGroup));
	if (filters.flaggingManja) predicates.push(eq(schema.tickets.flaggingManja, filters.flaggingManja));
	if (filters.flaggingDatin) predicates.push(eq(schema.tickets.flaggingDatin, filters.flaggingDatin));
	if (filters.sourceWorkzone) predicates.push(eq(schema.tickets.sourceWorkzone, filters.sourceWorkzone));
	if (filters.areaId) predicates.push(eq(schema.areas.id, filters.areaId));
	if (filters.regionId) predicates.push(eq(schema.regions.id, filters.regionId));
	if (filters.branchId) predicates.push(eq(schema.branches.id, filters.branchId));
	if (filters.serviceAreaId) predicates.push(eq(schema.serviceAreas.id, filters.serviceAreaId));
	if (filters.workzoneId) predicates.push(eq(schema.workzones.id, filters.workzoneId));
	if (filters.incident && filters.serviceNo) {
		predicates.push(or(
			eq(schema.tickets.incident, filters.incident),
			eq(schema.tickets.serviceNo, filters.serviceNo)
		)!);
	} else if (filters.incident) {
		predicates.push(eq(schema.tickets.incident, filters.incident));
	} else if (filters.serviceNo) {
		predicates.push(eq(schema.tickets.serviceNo, filters.serviceNo));
	}

	if (position) {
		const idBefore = lt(schema.tickets.id, position.id);
		let withinPriority: SQL | undefined;
		if (position.reportedAt === null) {
			withinPriority = and(isNull(schema.tickets.reportedAt), idBefore);
		} else {
			const cursorTimestamp = sql`${position.reportedAt}::timestamptz`;
			withinPriority = or(
				lt(schema.tickets.reportedAt, cursorTimestamp),
				and(eq(schema.tickets.reportedAt, cursorTimestamp), idBefore),
				isNull(schema.tickets.reportedAt)
			);
		}
		predicates.push(or(
			gt(priority, position.priority),
			and(eq(priority, position.priority), withinPriority)
		)!);
	}

	return database
		.select({
			priority,
			id: schema.tickets.id,
			incident: schema.tickets.incident,
			status: schema.tickets.status,
			lifecycle: schema.tickets.lifecycle,
			sourceWorkzone: schema.tickets.sourceWorkzone,
			reportedAt: schema.tickets.reportedAt,
			reportedAtCursor: sql<string | null>`CASE WHEN ${schema.tickets.reportedAt} IS NULL THEN NULL ELSE to_char(${schema.tickets.reportedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
			statusAt: schema.tickets.statusAt,
			bookingAt: schema.tickets.bookingAt,
			resolvedAt: schema.tickets.resolvedAt,
			bookingAtTtr: sql<string | null>`CASE WHEN ${schema.tickets.bookingAt} IS NULL THEN NULL ELSE to_char(${schema.tickets.bookingAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
			resolvedAtTtr: sql<string | null>`CASE WHEN ${schema.tickets.resolvedAt} IS NULL THEN NULL ELSE to_char(${schema.tickets.resolvedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
			operationalBucket: schema.tickets.operationalBucket,
			kpiSeg: schema.tickets.kpiSeg,
			jenisTiket1: schema.tickets.jenisTiket1,
			jenisTiket2: schema.tickets.jenisTiket2,
			customerSegment: schema.tickets.customerSegment,
			customerType: schema.tickets.customerType,
			guaranteeStatus: schema.tickets.guaranteeStatus,
			gamasIncident: schema.tickets.gamasIncident,
			flaggingManja: schema.tickets.flaggingManja,
			classificationFlag: schema.tickets.classificationFlag,
			qualityFlags: schema.tickets.qualityFlags,
			workzoneId: schema.workzones.id,
			workzoneCode: schema.workzones.code,
			workzoneName: schema.workzones.name,
			serviceAreaName: schema.serviceAreas.name,
			branchName: schema.branches.name,
			regionName: schema.regions.name,
			areaName: schema.areas.name
		})
		.from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(and(...predicates))
		.orderBy(asc(priority), sql`${schema.tickets.reportedAt} DESC NULLS LAST`, desc(schema.tickets.id))
		.limit(limit + 1);
}
