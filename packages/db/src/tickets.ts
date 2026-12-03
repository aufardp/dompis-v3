import { and, asc, desc, eq, gte, gt, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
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
	readonly reportedAtFrom?: Date;
	readonly reportedAtBefore?: Date;
}

export interface TicketListPosition {
	readonly priority: 0 | 1;
	readonly reportedAt: string | null;
	readonly id: string;
}

type SyncRunStatus = 'running' | 'succeeded' | 'partial' | 'failed' | 'unknown';

function normalizeSyncRunStatus(value: string): SyncRunStatus {
	if (value === 'running' || value === 'succeeded' || value === 'partial' || value === 'failed') return value;
	return 'unknown';
}

export function buildTicketPredicates(context: AuthorizationContext, filters: TicketListFilters): SQL[] {
	const predicates: SQL[] = [ticketAccessPredicate(context, 'tickets.read')];
	if (filters.population === 'open') predicates.push(eq(schema.tickets.lifecycle, 'open'));
	if (filters.population === 'unknown') predicates.push(eq(schema.tickets.lifecycle, 'unknown'));
	if (filters.population === 'anomaly') predicates.push(or(
		eq(schema.tickets.lifecycle, 'unknown'), eq(schema.tickets.operationalBucket, 'unknown'),
		and(eq(schema.tickets.lifecycle, 'closed'), isNull(schema.tickets.closedAt))
	)!);
	if (filters.population === 'closed_today' || filters.population === 'current') {
		if (!filters.closedAtFrom || !filters.closedAtBefore) throw new Error('ticket_population_bounds_required');
		const closedToday = and(
			eq(schema.tickets.lifecycle, 'closed'),
			gte(schema.tickets.closedAt, filters.closedAtFrom),
			lt(schema.tickets.closedAt, filters.closedAtBefore)
		)!;
		predicates.push(filters.population === 'closed_today' ? closedToday : or(
			eq(schema.tickets.lifecycle, 'open'), closedToday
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
	if (filters.reportedAtFrom) predicates.push(gte(schema.tickets.reportedAt, filters.reportedAtFrom));
	if (filters.reportedAtBefore) predicates.push(lt(schema.tickets.reportedAt, filters.reportedAtBefore));
	if (filters.areaId) predicates.push(eq(schema.areas.id, filters.areaId));
	if (filters.regionId) predicates.push(eq(schema.regions.id, filters.regionId));
	if (filters.branchId) predicates.push(eq(schema.branches.id, filters.branchId));
	if (filters.serviceAreaId) predicates.push(eq(schema.serviceAreas.id, filters.serviceAreaId));
	if (filters.workzoneId) predicates.push(eq(schema.workzones.id, filters.workzoneId));
	if (filters.incident && filters.serviceNo) predicates.push(or(
		eq(schema.tickets.incident, filters.incident), eq(schema.tickets.serviceNo, filters.serviceNo)
	)!);
	else if (filters.incident) predicates.push(eq(schema.tickets.incident, filters.incident));
	else if (filters.serviceNo) predicates.push(eq(schema.tickets.serviceNo, filters.serviceNo));
	return predicates;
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
	const predicates = buildTicketPredicates(context, filters);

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
			closedAt: schema.tickets.closedAt,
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

/** Single-query scoped overview; its population and filters are identical to listTickets. */
export async function getTicketOverview(
	database: TicketReader,
	context: AuthorizationContext,
	filters: TicketListFilters
) {
	const count = (condition?: SQL) => condition
		? sql<number>`count(*) FILTER (WHERE ${condition})::int`
		: sql<number>`count(*)::int`;
	const [row] = await database.select({
		total: count(),
		open: count(eq(schema.tickets.lifecycle, 'open')),
		closed: count(eq(schema.tickets.lifecycle, 'closed')),
		unknownLifecycle: count(eq(schema.tickets.lifecycle, 'unknown')),
		kpiCustomer: count(eq(schema.tickets.operationalBucket, 'kpi_customer')),
		kpiProactive: count(eq(schema.tickets.operationalBucket, 'kpi_proactive')),
		nonKpiUnspec: count(eq(schema.tickets.operationalBucket, 'non_kpi_unspec')),
		nonTechnical: count(eq(schema.tickets.operationalBucket, 'non_technical')),
		sqmUpdate: count(eq(schema.tickets.operationalBucket, 'sqm_update')),
		obsolete: count(eq(schema.tickets.operationalBucket, 'obsolete')),
		unknownBucket: count(eq(schema.tickets.operationalBucket, 'unknown')),
		b2c: count(eq(schema.tickets.kpiSeg, 'b2c')),
		b2b: count(eq(schema.tickets.kpiSeg, 'b2b')),
		netral: count(eq(schema.tickets.kpiSeg, 'netral')),
		unknownKpi: count(eq(schema.tickets.kpiSeg, 'unknown')),
		manja: count(isNotNull(schema.tickets.flaggingManja)),
		datin: count(isNotNull(schema.tickets.flaggingDatin))
	})
		.from(schema.tickets)
		.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
		.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
		.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
		.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
		.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
		.where(and(...buildTicketPredicates(context, filters)))
		.limit(1);
	if (!row) throw new Error('ticket_overview_query_returned_no_row');
	return {
		total: row.total,
		lifecycle: { open: row.open, closed: row.closed, unknown: row.unknownLifecycle },
		buckets: {
			kpi_customer: row.kpiCustomer, kpi_proactive: row.kpiProactive,
			non_kpi_unspec: row.nonKpiUnspec, non_technical: row.nonTechnical,
			sqm_update: row.sqmUpdate, obsolete: row.obsolete, unknown: row.unknownBucket
		},
		kpiSeg: { b2c: row.b2c, b2b: row.b2b, netral: row.netral, unknown: row.unknownKpi },
		flagOverlays: { manja: row.manja, datin: row.datin }
	};
}

/** Read only operational sync state; this projection never includes ticket identity or payload data. */
export async function getTicketSyncHealth(database: TicketReader, includeGlobalCounts: boolean) {
	const latestRuns = await database.select({
		stream: schema.syncRuns.stream,
		status: schema.syncRuns.status,
		startedAt: schema.syncRuns.startedAt,
		finishedAt: schema.syncRuns.finishedAt,
		rejected: sql<number>`${schema.syncRuns.rejected}::int`,
		lastSuccessfulAt: sql<Date | null>`(
			SELECT MAX(success.finished_at) FROM public.sync_runs AS success
			WHERE success.stream = ${schema.syncRuns.stream} AND success.status = 'succeeded'
		)`
	})
		.from(schema.syncRuns)
		.where(sql`${schema.syncRuns.id} = (
			SELECT latest.id FROM public.sync_runs AS latest
			WHERE latest.stream = ${schema.syncRuns.stream}
				AND latest.stream IN ('open', 'closed')
			ORDER BY latest.started_at DESC, latest.id DESC
			LIMIT 1
		)`);
	let quarantinePending: number | null = null;
	if (includeGlobalCounts) {
		const [quarantine] = await database.select({
			pending: sql<number>`count(${schema.syncQuarantine.runId})::int`
		})
			.from(schema.syncQuarantine)
			.where(isNull(schema.syncQuarantine.resolvedAt));
		quarantinePending = quarantine?.pending ?? 0;
	}
	const resource = (stream: 'open' | 'closed') => {
		const row = latestRuns.find((candidate) => candidate.stream === stream);
		return row ? {
			status: normalizeSyncRunStatus(row.status),
			startedAt: row.startedAt.toISOString(),
			finishedAt: row.finishedAt?.toISOString() ?? null,
			rejected: includeGlobalCounts ? row.rejected : null,
			lastSuccessfulAt: row.lastSuccessfulAt?.toISOString() ?? null
		} : { status: 'never' as const, startedAt: null, finishedAt: null, rejected: includeGlobalCounts ? 0 : null, lastSuccessfulAt: null };
	};
	return {
		resources: { nossa: resource('open'), nossa_closed: resource('closed') },
		quarantinePending
	};
}
