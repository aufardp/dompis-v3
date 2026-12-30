import { and, asc, count, desc, eq, gte, gt, inArray, isNotNull, isNull, lt, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { joinedTicketAccessPredicate, preselectedTicketAccessPredicate, selectAuthorizedWorkzoneIds, ticketAccessPredicate, type AuthorizationContext, type TicketAuthorizationContext } from './authorization';
import type { OperationalBucket } from '../../contracts/src/operational-bucket';
import type { TicketComplianceLabel } from '../../contracts/src/ticket-compliance-label';
import { ticketComplianceLabelSql } from './ticket-compliance';
import { operationalStatusDayPredicate, type OperationalStatusDay } from './operational-status-day';
import * as schema from './schema';
import { cnopExclusionReasonsSql, cnopIsTselSql } from './tsel-cnop-eligibility';
import type { TselCnopExclusionReason } from '../../contracts/src/tsel-cnop-eligibility';

type TicketReader = Pick<BunSQLDatabase<typeof schema>, 'select'>;

export interface TicketListFilters {
	readonly population?: 'current' | 'open' | 'closed_today' | 'unknown' | 'anomaly' | 'all';
	readonly lifecycle?: 'open' | 'closed' | 'unknown';
	readonly bucket?: OperationalBucket;
	readonly kpiSeg?: 'b2c' | 'b2b' | 'netral' | 'unknown';
	readonly detailType?: string;
	readonly needsValidation?: boolean;
	readonly hasBookingDate?: boolean;
	readonly compliance?: TicketComplianceLabel;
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
	readonly resolvedAtFrom?: Date;
	readonly resolvedAtBefore?: Date;
	readonly reportedAtFrom?: Date;
	readonly reportedAtBefore?: Date;
	readonly operationalStatusDay?: OperationalStatusDay;
	readonly statusAtFrom?: Date;
	readonly statusAtBefore?: Date;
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

function ticketHierarchyPredicates(filters: TicketListFilters): SQL[] {
	const predicates: SQL[] = [];
	if (filters.areaId) predicates.push(eq(schema.areas.id, filters.areaId));
	if (filters.regionId) predicates.push(eq(schema.regions.id, filters.regionId));
	if (filters.branchId) predicates.push(eq(schema.branches.id, filters.branchId));
	if (filters.serviceAreaId) predicates.push(eq(schema.serviceAreas.id, filters.serviceAreaId));
	if (filters.workzoneId) predicates.push(eq(schema.workzones.id, filters.workzoneId));
	return predicates;
}

export function buildTicketPredicates(context: AuthorizationContext, filters: TicketListFilters): SQL[] {
	return buildTicketPredicatesWithScope(filters, ticketAccessPredicate(context, 'tickets.read'));
}

/** For readers that already inner join each level from ticket through Area. */
export function buildJoinedTicketPredicates(context: TicketAuthorizationContext, filters: TicketListFilters): SQL[] {
	return buildTicketPredicatesWithScope(filters, joinedTicketAccessPredicate(context, 'tickets.read'));
}

export function buildPreselectedTicketPredicates(context: AuthorizationContext, filters: TicketListFilters): SQL[] {
	return buildTicketPredicatesWithScope(filters,
		preselectedTicketAccessPredicate(context, 'tickets.read', ticketHierarchyPredicates(filters)), []);
}

function buildTicketPredicatesWithScope(
	filters: TicketListFilters,
	scope: SQL,
	hierarchy = ticketHierarchyPredicates(filters)
): SQL[] {
	const predicates: SQL[] = [scope];
	if (filters.population === 'open') predicates.push(eq(schema.tickets.lifecycle, 'open'));
	if (filters.population === 'unknown') predicates.push(eq(schema.tickets.lifecycle, 'unknown'));
	if (filters.population === 'anomaly') predicates.push(or(
		eq(schema.tickets.lifecycle, 'unknown'), eq(schema.tickets.operationalBucket, 'unknown'),
		and(eq(schema.tickets.lifecycle, 'closed'), isNull(schema.tickets.closedAt))
	)!);
	if (filters.population === 'closed_today' || filters.population === 'current') {
		if (!filters.resolvedAtFrom || !filters.resolvedAtBefore) throw new Error('ticket_population_bounds_required');
		const closedToday = and(
			eq(schema.tickets.lifecycle, 'closed'),
			gte(schema.tickets.resolvedAt, filters.resolvedAtFrom),
			lt(schema.tickets.resolvedAt, filters.resolvedAtBefore)
		)!;
		predicates.push(filters.population === 'closed_today' ? closedToday : or(
			eq(schema.tickets.lifecycle, 'open'), closedToday
		)!);
	}
	if (filters.lifecycle) predicates.push(eq(schema.tickets.lifecycle, filters.lifecycle));
	if (filters.bucket) predicates.push(eq(schema.tickets.operationalBucket, filters.bucket));
	if (filters.kpiSeg) predicates.push(eq(schema.tickets.kpiSeg, filters.kpiSeg));
	if (filters.detailType) predicates.push(eq(workorderDetailTypeExpression(), filters.detailType));
	if (filters.needsValidation !== undefined) predicates.push(eq(schema.tickets.needsValidation, filters.needsValidation));
	if (filters.compliance) predicates.push(eq(ticketComplianceLabelSql(), filters.compliance));
	if (filters.hasBookingDate) predicates.push(isNotNull(schema.tickets.bookingAt));
	if (filters.status) predicates.push(eq(schema.tickets.status, filters.status));
	if (filters.jenisTiket1) predicates.push(eq(schema.tickets.jenisTiket1, filters.jenisTiket1));
	if (filters.jenisTiket2) predicates.push(filters.bucket === 'gamas'
		? sql`upper(btrim(${schema.tickets.jenisTiket2})) = ${filters.jenisTiket2.trim().toUpperCase()}`
		: eq(schema.tickets.jenisTiket2, filters.jenisTiket2));
	if (filters.classificationFlag) predicates.push(eq(schema.tickets.classificationFlag, filters.classificationFlag));
	if (filters.ownerGroup) predicates.push(eq(schema.tickets.ownerGroup, filters.ownerGroup));
	if (filters.flaggingManja) predicates.push(eq(schema.tickets.flaggingManja, filters.flaggingManja));
	if (filters.flaggingDatin) predicates.push(eq(schema.tickets.flaggingDatin, filters.flaggingDatin));
	if (filters.sourceWorkzone) predicates.push(eq(schema.tickets.sourceWorkzone, filters.sourceWorkzone));
	if (filters.reportedAtFrom) predicates.push(gte(schema.tickets.reportedAt, filters.reportedAtFrom));
	if (filters.reportedAtBefore) predicates.push(lt(schema.tickets.reportedAt, filters.reportedAtBefore));
	if (filters.operationalStatusDay) {
		predicates.push(operationalStatusDayPredicate(schema.tickets.operationalBucket, schema.tickets.statusAt, filters.operationalStatusDay));
	}
	if (filters.statusAtFrom) predicates.push(gte(schema.tickets.statusAt, filters.statusAtFrom));
	if (filters.statusAtBefore) predicates.push(lt(schema.tickets.statusAt, filters.statusAtBefore));
	predicates.push(...hierarchy);
	if (filters.incident && filters.serviceNo) predicates.push(or(
		eq(schema.tickets.incident, filters.incident), eq(schema.tickets.serviceNo, filters.serviceNo)
	)!);
	else if (filters.incident) predicates.push(eq(schema.tickets.incident, filters.incident));
	else if (filters.serviceNo) predicates.push(eq(schema.tickets.serviceNo, filters.serviceNo));
	return predicates;
}

/** Display grouping for the Rekap Workorder breakdown; this does not alter stored bucket or segment classification. */
export function workorderDetailTypeExpression() {
	const customerType = sql<string>`CASE
		WHEN upper(${schema.tickets.customerType}) LIKE '%DIAMOND%' THEN 'DIAMOND'
		WHEN upper(${schema.tickets.customerType}) LIKE '%PLATINUM%' THEN 'PLATINUM'
		WHEN upper(${schema.tickets.customerType}) LIKE '%GOLD%' THEN 'GOLD'
		WHEN upper(${schema.tickets.customerType}) LIKE '%REGULER%' OR upper(${schema.tickets.customerType}) LIKE '%REGULAR%' THEN 'REGULER'
		ELSE COALESCE(NULLIF(upper(btrim(${schema.tickets.customerType})), ''), 'BELUM DIPETAKAN') END`;
	const normalizedJenisTiket1 = sql<string>`regexp_replace(lower(btrim(${schema.tickets.jenisTiket1})), '[^a-z0-9]+', '', 'g')`;
	return sql<string>`CASE
		WHEN ${schema.tickets.operationalBucket} = 'obsolete' THEN 'OBSOLETE'
		WHEN ${schema.tickets.operationalBucket} = 'non_kpi_unspec' AND ${schema.tickets.kpiSeg} = 'b2c' THEN 'UNSPEC'
		WHEN ${schema.tickets.operationalBucket} = 'non_kpi_unspec' AND ${schema.tickets.kpiSeg} = 'b2b' THEN 'UNSPEC B2B'
		WHEN ${schema.tickets.operationalBucket} = 'kpi_customer' AND ${schema.tickets.kpiSeg} = 'b2c' THEN ${customerType}
		WHEN ${schema.tickets.operationalBucket} = 'kpi_customer' AND ${schema.tickets.kpiSeg} = 'b2b'
			AND ${normalizedJenisTiket1} IN ('vpnip', 'datin') THEN 'DATIN'
		WHEN ${schema.tickets.operationalBucket} = 'kpi_customer' AND ${schema.tickets.kpiSeg} = 'b2b'
			AND ${normalizedJenisTiket1} = 'nondatin' THEN 'NON DATIN'
		WHEN ${schema.tickets.operationalBucket} = 'kpi_customer' AND ${schema.tickets.kpiSeg} = 'b2b'
			AND ${normalizedJenisTiket1} = 'tsel' THEN 'TSEL'
		WHEN ${schema.tickets.operationalBucket} = 'kpi_customer' AND ${schema.tickets.kpiSeg} = 'b2b'
			AND ${normalizedJenisTiket1} = 'topolo' THEN 'TOP OLO'
		ELSE COALESCE(NULLIF(upper(btrim(${schema.tickets.jenisTiket1})), ''), 'BELUM DIPETAKAN') END`;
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
			lastUpdatedWorkLog: schema.tickets.lastUpdatedWorkLog,
			displayDetails: sql<Omit<NonNullable<typeof schema.tickets.$inferSelect.displayDetails>, 'gamas' | 'tselTopPriority'> | null>`CASE WHEN jsonb_typeof(${schema.tickets.displayDetails}) = 'object'
				THEN ${schema.tickets.displayDetails} - 'gamas' - 'tselTopPriority'
				ELSE NULL END`,
			summary: schema.tickets.summary,
			sourceTicket: schema.tickets.sourceTicket,
			serviceNo: schema.tickets.serviceNo,
			serviceId: schema.tickets.serviceId,
			serviceType: schema.tickets.serviceType,
			ownerGroup: schema.tickets.ownerGroup,
			realm: schema.tickets.realm,
			actualSolution: schema.tickets.actualSolution,
			cnopExclusionReasons: sql<readonly TselCnopExclusionReason[] | null>`CASE WHEN ${cnopIsTselSql}
				THEN ${cnopExclusionReasonsSql(schema.tickets.actualSolution)} END`,
			symptom: schema.tickets.symptom,
			classificationId: schema.tickets.classificationId,
			assignTo: schema.tickets.assignTo,
			technicianName: sql<string | null>`(SELECT u.display_name FROM public.users u WHERE lower(u.username) = lower(btrim(${schema.tickets.assignTo})) LIMIT 1)`,
			lastWorkLogAt: schema.tickets.lastWorkLogAt,
			sourceInsertedAt: schema.tickets.sourceInsertedAt,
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

function supportsCurrentTicketOptimization(filters: TicketListFilters): boolean {
	return filters.population === 'current' && Object.entries(filters).every(([key, value]) =>
		value === undefined || ['population', 'resolvedAtFrom', 'resolvedAtBefore', 'areaId', 'regionId',
			'branchId', 'serviceAreaId', 'workzoneId'].includes(key));
}

const ticketPriority = sql<0 | 1>`CASE WHEN ${schema.tickets.bookingAt} IS NOT NULL
	OR upper(btrim(${schema.tickets.customerType})) IN
		('HVC_DIAMOND', 'HVC DIAMOND', 'DIAMOND', 'HVC_PLATINUM', 'HVC PLATINUM', 'PLATINUM')
	THEN 0 ELSE 1 END`;

export function selectCurrentTicketFirstPageKeys(
	context: AuthorizationContext, filters: TicketListFilters, limit: number
): SQL | undefined {
	if (!supportsCurrentTicketOptimization(filters) || !Number.isInteger(limit) || limit < 1 || limit > 100) {
		return undefined;
	}
	const { id, reportedAt, workzoneId, lifecycle } = schema.tickets;
	const { resolvedAtFrom, resolvedAtBefore } = filters;
	if (!resolvedAtFrom || !resolvedAtBefore) throw new Error('ticket_population_bounds_required');
	const prefixSize = 1024;
	const size = limit + 1;
	const hierarchy = ticketHierarchyPredicates(filters);
	const scope = ticketAccessPredicate(context, 'tickets.read', workzoneId, hierarchy);
	const closed = and(...buildTicketPredicatesWithScope({ population: 'closed_today', resolvedAtFrom, resolvedAtBefore }, scope));
	const openKeys = (restriction: SQL) => sql`(
			SELECT ${id}, ${reportedAt}, ${ticketPriority} AS priority
			FROM ${schema.tickets}
			WHERE ${lifecycle} = 'open' AND ${restriction}
			ORDER BY priority, ${reportedAt} DESC NULLS LAST, ${id} DESC
			LIMIT ${prefixSize}
	)`;
	return sql`
		WITH first_workzones AS MATERIALIZED (
			${selectAuthorizedWorkzoneIds(context, 'tickets.read', hierarchy)} LIMIT 2
		), open_prefix AS MATERIALIZED (
			${openKeys(sql`(SELECT count(*) FROM first_workzones) = 1
				AND ${workzoneId} = (SELECT id FROM first_workzones LIMIT 1)`)}
			UNION ALL
			${openKeys(sql`(SELECT count(*) FROM first_workzones) = 2`)}
		), scoped_open AS MATERIALIZED (
			SELECT p.id, p.reported_at, p.priority
			FROM open_prefix p JOIN ${schema.tickets} ON ${id} = p.id
			WHERE ${scope}
			ORDER BY p.priority, p.reported_at DESC NULLS LAST, p.id DESC
			LIMIT ${size}
		), accepted AS (
			SELECT (SELECT count(*) FROM scoped_open) = ${size}
				OR (SELECT count(*) FROM open_prefix) < ${prefixSize} AS complete
		)
		SELECT id FROM (
			SELECT id, reported_at, priority FROM scoped_open WHERE (SELECT complete FROM accepted)
			UNION ALL
			(SELECT ${id}, ${reportedAt}, ${ticketPriority} AS priority
			 FROM ${schema.tickets}
			 WHERE (SELECT complete FROM accepted) AND ${closed}
			 ORDER BY priority, ${reportedAt} DESC NULLS LAST, ${id} DESC
			 LIMIT ${size})
		) candidates
		ORDER BY priority, reported_at DESC NULLS LAST, id DESC
		LIMIT ${size}`;
}

/** Scoped list projection. The raw timestamp string preserves PostgreSQL microseconds for keyset cursors. */
export async function listTickets(
	database: TicketReader,
	context: AuthorizationContext,
	filters: TicketListFilters,
	limit: number,
	position?: TicketListPosition,
	options: { includeWorklog?: boolean; includeTechnician?: boolean } = {}
) {
	const priority = ticketPriority;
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

	const selectPage = (keys?: SQL) => {
		const fromTickets = database.select({
				priority,
				id: schema.tickets.id,
				incident: schema.tickets.incident,
				serviceNo: schema.tickets.serviceNo,
				status: schema.tickets.status,
				lifecycle: schema.tickets.lifecycle,
				actualSolution: schema.tickets.actualSolution,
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
				...((options.includeTechnician) ? {
					assignTo: schema.tickets.assignTo,
					technicianName: sql<string | null>`(SELECT ${schema.users.displayName} FROM ${schema.users} WHERE ${schema.users.username} = lower(btrim(${schema.tickets.assignTo})) LIMIT 1)`
				} : {}),
				...((filters.needsValidation || options.includeWorklog) ? { lastUpdatedWorkLog: schema.tickets.lastUpdatedWorkLog } : {}),
				qualityFlags: schema.tickets.qualityFlags,
				workzoneId: schema.workzones.id,
				workzoneCode: schema.workzones.code,
				workzoneName: schema.workzones.name,
				serviceAreaName: schema.serviceAreas.name,
				branchName: schema.branches.name,
				regionName: schema.regions.name,
				areaName: schema.areas.name
			})
		.from(schema.tickets);
		const source = keys ? fromTickets.innerJoin(sql`(${keys}) AS page_keys`,
			sql`page_keys.id = ${schema.tickets.id}`) : fromTickets;
		return source.innerJoin(schema.workzones, eq(schema.tickets.workzoneId, schema.workzones.id))
			.innerJoin(schema.serviceAreas, eq(schema.workzones.serviceAreaId, schema.serviceAreas.id))
			.innerJoin(schema.branches, eq(schema.serviceAreas.branchId, schema.branches.id))
			.innerJoin(schema.regions, eq(schema.branches.regionId, schema.regions.id))
			.innerJoin(schema.areas, eq(schema.regions.areaId, schema.areas.id))
			.where(and(...predicates))
			.orderBy(asc(priority), sql`${schema.tickets.reportedAt} DESC NULLS LAST`, desc(schema.tickets.id))
			.limit(limit + 1);
	};
	if (!position && Bun.env.TICKET_CURRENT_PREFIX === 'true') {
		const keys = selectCurrentTicketFirstPageKeys(context, filters, limit);
		if (keys) {
			const rows = await selectPage(keys);
			// A short result can mean the bounded prefix could not prove a full page.
			if (rows.length === limit + 1) return rows;
		}
	}
	return selectPage();
}

function overviewSelection(fields: {
	lifecycle: SQLWrapper;
	operationalBucket: SQLWrapper;
	kpiSeg: SQLWrapper;
	manja: SQL;
	datin: SQL;
}, weight?: SQLWrapper) {
	const aggregate = weight ? sql`sum(${weight})` : sql`count(*)`;
	const count = (condition?: SQL) => condition
		? sql<number>`coalesce(${aggregate} FILTER (WHERE ${condition}), 0)::int`
		: sql<number>`coalesce(${aggregate}, 0)::int`;
	return {
		total: count(),
		open: count(sql`${fields.lifecycle} = 'open'`),
		closed: count(sql`${fields.lifecycle} = 'closed'`),
		unknownLifecycle: count(sql`${fields.lifecycle} = 'unknown'`),
		kpiCustomer: count(sql`${fields.operationalBucket} = 'kpi_customer'`),
		kpiProactive: count(sql`${fields.operationalBucket} = 'kpi_proactive'`),
		gamas: count(sql`${fields.operationalBucket} = 'gamas'`),
		nonKpiUnspec: count(sql`${fields.operationalBucket} = 'non_kpi_unspec'`),
		nonTechnical: count(sql`${fields.operationalBucket} = 'non_technical'`),
		sqmUpdate: count(sql`${fields.operationalBucket} = 'sqm_update'`),
		obsolete: count(sql`${fields.operationalBucket} = 'obsolete'`),
		unknownBucket: count(sql`${fields.operationalBucket} = 'unknown'`),
		b2c: count(sql`${fields.kpiSeg} = 'b2c'`),
		b2b: count(sql`${fields.kpiSeg} = 'b2b'`),
		netral: count(sql`${fields.kpiSeg} = 'netral'`),
		unknownKpi: count(sql`${fields.kpiSeg} = 'unknown'`),
		manja: count(fields.manja),
		datin: count(fields.datin)
	};
}

function formatOverview(row: { [K in keyof ReturnType<typeof overviewSelection>]: number }) {
	return {
		total: row.total,
		lifecycle: { open: row.open, closed: row.closed, unknown: row.unknownLifecycle },
		buckets: {
			kpi_customer: row.kpiCustomer, kpi_proactive: row.kpiProactive, gamas: row.gamas,
			non_kpi_unspec: row.nonKpiUnspec, non_technical: row.nonTechnical,
			sqm_update: row.sqmUpdate, obsolete: row.obsolete, unknown: row.unknownBucket
		},
		kpiSeg: { b2c: row.b2c, b2b: row.b2b, netral: row.netral, unknown: row.unknownKpi },
		flagOverlays: { manja: row.manja, datin: row.datin }
	};
}

async function countTicketsNeedingValidation(
	database: TicketReader,
	context: AuthorizationContext,
	filters: TicketListFilters
): Promise<number> {
	const [row] = await database.select({ total: sql<number>`count(*)::int` })
		.from(schema.tickets)
		.where(and(...buildPreselectedTicketPredicates(context, { ...filters, needsValidation: true })))
		.limit(1);
	if (!row) throw new Error('ticket_validation_count_unavailable');
	return row.total;
}

/** Current counts can use only dimensions retained by the existing transactional rollup. */
export function selectCurrentTicketCounts(
	database: TicketReader,
	context: AuthorizationContext,
	filters: TicketListFilters
) {
	if (!supportsCurrentTicketOptimization(filters)) return undefined;
	const { resolvedAtFrom, resolvedAtBefore } = filters;
	if (!resolvedAtFrom || !resolvedAtBefore) throw new Error('ticket_population_bounds_required');

	const hierarchy = ticketHierarchyPredicates(filters);
	const rollups = schema.ticketWorkzoneRollups;
	const state = schema.ticketWorkzoneRollupState;
	const ready = sql`EXISTS (SELECT 1 FROM ${state} WHERE ${state.singleton} = 1 AND ${state.ready})`;
	const open = database.select({
		workzoneId: rollups.workzoneId,
		lifecycle: rollups.lifecycle,
		operationalBucket: rollups.operationalBucket,
		kpiSeg: rollups.kpiSeg,
		manja: rollups.flaggingManja,
		datin: rollups.flaggingDatin,
		weight: sql<number>`${rollups.ticketCount}`.as('weight')
	}).from(rollups).where(and(ready, eq(rollups.lifecycle, 'open'),
		ticketAccessPredicate(context, 'tickets.read', rollups.workzoneId, hierarchy)));
	const raw = (population: 'current' | 'closed_today', readiness: SQL) =>
		database.select({
			workzoneId: sql<string>`${schema.tickets.workzoneId}`.as('workzone_id'),
			lifecycle: schema.tickets.lifecycle,
			operationalBucket: schema.tickets.operationalBucket,
			kpiSeg: schema.tickets.kpiSeg,
			manja: sql<boolean>`${schema.tickets.flaggingManja} IS NOT NULL`.as('flagging_manja'),
			datin: sql<boolean>`${schema.tickets.flaggingDatin} IS NOT NULL`.as('flagging_datin'),
			weight: sql<number>`1::bigint`.as('weight')
		}).from(schema.tickets).where(and(readiness, ...buildTicketPredicatesWithScope({
			population, resolvedAtFrom, resolvedAtBefore
		}, ticketAccessPredicate(context, 'tickets.read', schema.tickets.workzoneId, hierarchy))));
	return open.unionAll(raw('closed_today', ready)).unionAll(raw('current', sql`NOT ${ready}`)).as('current_counts');
}

export async function getCurrentTicketRollupOverview(
	database: TicketReader,
	context: AuthorizationContext,
	filters: TicketListFilters
) {
	const counts = selectCurrentTicketCounts(database, context, filters);
	if (!counts) return undefined;
	const [row] = await database.select(overviewSelection({
		lifecycle: counts.lifecycle, operationalBucket: counts.operationalBucket, kpiSeg: counts.kpiSeg,
		manja: sql`${counts.manja}`, datin: sql`${counts.datin}`
	}, counts.weight)).from(counts);
	if (!row) throw new Error('ticket_overview_query_returned_no_row');
	return formatOverview(row);
}

/** Scoped overview for the selected population, with a separate cross-lifecycle validation count. */
export async function getTicketOverview(
	database: TicketReader,
	context: AuthorizationContext,
	filters: TicketListFilters
) {
	const overviewFilters = { ...filters };
	delete overviewFilters.needsValidation;
	let overview: ReturnType<typeof formatOverview> | undefined;
	if (Bun.env.TICKET_CURRENT_ROLLUPS === 'true') {
		const rollupOverview = await getCurrentTicketRollupOverview(database, context, overviewFilters);
		if (rollupOverview !== undefined) overview = rollupOverview;
	}
	if (!overview) {
		const [row] = await database.select(overviewSelection({
			lifecycle: schema.tickets.lifecycle, operationalBucket: schema.tickets.operationalBucket, kpiSeg: schema.tickets.kpiSeg,
			manja: sql`${schema.tickets.flaggingManja} IS NOT NULL`,
			datin: sql`${schema.tickets.flaggingDatin} IS NOT NULL`
		}))
			.from(schema.tickets)
			.where(and(...buildPreselectedTicketPredicates(context, overviewFilters)))
			.limit(1);
		if (!row) throw new Error('ticket_overview_query_returned_no_row');
		overview = formatOverview(row);
	}
	const validationFilters = {
		...overviewFilters,
		population: 'all' as const,
		needsValidation: true
	};
	delete validationFilters.resolvedAtFrom;
	delete validationFilters.resolvedAtBefore;
	const needsValidation = await countTicketsNeedingValidation(database, context, validationFilters);
	return { ...overview, needsValidation };
}

/** Exact base-table count using the same authorization and population predicates as the ticket list/export. */
export async function countTicketsForFilters(
	database: TicketReader,
	context: AuthorizationContext,
	filters: TicketListFilters
): Promise<number> {
	const [row] = await database.select({ total: count() }).from(schema.tickets)
		.where(and(...buildPreselectedTicketPredicates(context, filters)));
	if (!row) throw new Error('ticket_count_query_returned_no_row');
	return row.total;
}

/** Read only operational sync state; this projection never includes ticket identity or payload data. */
export async function getTicketSyncHealth(database: TicketReader, includeGlobalCounts: boolean) {
	const rankedRuns = database.select({
		stream: schema.syncRuns.stream,
		status: schema.syncRuns.status,
		startedAt: schema.syncRuns.startedAt,
		finishedAt: schema.syncRuns.finishedAt,
		rejected: sql<number>`${schema.syncRuns.rejected}::int`.as('rejected'),
		lastSuccessfulAt: sql<Date>`MAX(${schema.syncRuns.finishedAt}) FILTER (WHERE ${schema.syncRuns.status} = 'succeeded' OR
			(${schema.syncRuns.origin}='scheduled_poll' AND ${schema.syncRuns.httpSuccesses}>0
				AND ${schema.syncRuns.rejected}=0 AND ${schema.syncRuns.errorCode}='coverage_unproven'))
			OVER (PARTITION BY ${schema.syncRuns.stream})`.as('last_successful_at'),
		runRank: sql<number>`ROW_NUMBER() OVER (PARTITION BY ${schema.syncRuns.stream}
			ORDER BY ${schema.syncRuns.startedAt} DESC, ${schema.syncRuns.id} DESC)`.as('run_rank')
	})
		.from(schema.syncRuns)
		.where(and(inArray(schema.syncRuns.stream, ['open', 'closed']),
			or(eq(schema.syncRuns.origin, 'scheduled_poll'), isNull(schema.syncRuns.origin))))
		.as('ranked_sync_runs');
	const latestRuns = await database.select({
		stream: rankedRuns.stream,
		status: rankedRuns.status,
		startedAt: rankedRuns.startedAt,
		finishedAt: rankedRuns.finishedAt,
		rejected: rankedRuns.rejected,
		lastSuccessfulAt: rankedRuns.lastSuccessfulAt
	})
		.from(rankedRuns)
		.where(eq(rankedRuns.runRank, 1));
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
		const lastSuccessfulAt = row?.lastSuccessfulAt as Date | null | undefined;
		return row ? {
			status: normalizeSyncRunStatus(row.status),
			startedAt: row.startedAt.toISOString(),
			finishedAt: row.finishedAt?.toISOString() ?? null,
			rejected: includeGlobalCounts ? row.rejected : null,
			lastSuccessfulAt: lastSuccessfulAt?.toISOString() ?? null
		} : { status: 'never' as const, startedAt: null, finishedAt: null, rejected: includeGlobalCounts ? 0 : null, lastSuccessfulAt: null };
	};
	return {
		resources: { nossa: resource('open'), nossa_closed: resource('closed') },
		quarantinePending
	};
}
