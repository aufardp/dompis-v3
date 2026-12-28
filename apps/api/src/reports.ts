import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { durationBands, durationBuckets } from '@dompis/contracts';
import { appendAuditEvent, createSemestaExportJob, getSemestaExportJobForCreator, listSemestaExportJobsForCreator, SemestaExportLimitError, database, countTicketsForFilters, getSemestaFilterValues, getSemestaTrends, getTicketOverview, getWorkorderHourlyClose, getWorkorderMatrix, listScopedSemestaOrganizationOptions, listTickets, schema, type SemestaExportFilters, type SemestaOrganizationLevel, type TicketListFilters } from '@dompis/db';
import { createPermissionGuard } from './permission-guard';
import { validateMutationSecurity } from './auth';
import { getJakartaDayBounds } from './ticket-time';
import { createTicketCursorCodec } from './ticket-cursor';
import { createTicketReportCsvResponse } from './report-csv';
import { calculateTicketTtrView } from './ticket-ttr-view';
import { resolveSemestaDateRange } from './report-time';
import { resolveSemestaFilters, semestaFilterFingerprint, semestaQuerySchema, type SemestaQuery } from './semesta-filters';
import { readDurationMatrix, readDurationTickets } from '@dompis/db';

type ReportDatabase = NonNullable<typeof database>;
const CSRF_COOKIE = '__Host-dompis_csrf';
const authorizationDeniedResponse = t.Union([
	t.Object({ error: t.Literal('forbidden') }),
	t.Object({ error: t.Literal('password_change_required') })
]);
const semestaQuery = semestaQuerySchema;
const pageQuery = t.Object({ limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })), cursor: t.Optional(t.String({ minLength: 1, maxLength: 2048 })) });
const monitoringDurationBucket = t.Union([
	t.Literal(durationBuckets[0]), t.Literal(durationBuckets[1]), t.Literal(durationBuckets[2]), t.Literal(durationBuckets[3])
]);
const semestaPageQuery = t.Object({ ...semestaQuery.properties, ...pageQuery.properties });
const semestaScopeOptionsQuery = t.Object({
	level: t.Union([t.Literal('area'), t.Literal('region'), t.Literal('branch'), t.Literal('service_area'), t.Literal('workzone')]),
	parentId: t.Optional(t.String({ format: 'uuid' })),
	after: t.Optional(t.String({ format: 'uuid' })),
	limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 }))
});
const drilldownQuery = t.Object({
	workzoneId: t.Optional(t.String({ format: 'uuid' })),
	scopeLevel: t.Optional(t.Union([t.Literal('region'), t.Literal('branch'), t.Literal('service_area'), t.Literal('workzone')])),
	scopeId: t.Optional(t.String({ format: 'uuid' })),
	bucket: t.Optional(t.Union([t.Literal('kpi_customer'), t.Literal('kpi_proactive'), t.Literal('non_kpi_unspec'), t.Literal('gamas'), t.Literal('non_technical'), t.Literal('sqm_update'), t.Literal('obsolete'), t.Literal('unknown')])),
	lifecycle: t.Optional(t.Union([t.Literal('open'), t.Literal('closed'), t.Literal('unknown')])),
	kpiSeg: t.Optional(t.Union([t.Literal('b2c'), t.Literal('b2b'), t.Literal('netral'), t.Literal('unknown')])),
	detailType: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
	...pageQuery.properties
});

function applyReportedDateRange(filters: TicketListFilters, query: SemestaQuery): { filters: TicketListFilters; fromDate: string | null; toDate: string | null } {
	if (Boolean(query.reportedDateFrom) !== Boolean(query.reportedDateTo)) throw new Error('reported_date_range_incomplete');
	if (!query.reportedDateFrom || !query.reportedDateTo) return { filters, fromDate: null, toDate: null };
	const window = resolveSemestaDateRange(query.reportedDateFrom, query.reportedDateTo);
	return { filters: { ...filters, reportedAtFrom: window.from, reportedAtBefore: window.before }, fromDate: window.fromDate, toDate: window.toDate };
}


function ticketReportItem(row: Awaited<ReturnType<typeof listTickets>>[number], asOf: Date) {
	const ttr = calculateTicketTtrView({
		status: row.status,
		customerSegment: row.customerSegment,
		customerType: row.customerType,
		ticketTypeOne: row.jenisTiket1,
		ticketTypeTwo: row.jenisTiket2,
		ticketIdGamas: row.gamasIncident,
		bookingDateUtc: row.bookingAtTtr,
		reportedDateUtc: row.reportedAtCursor,
		resolveDateUtc: row.resolvedAtTtr,
		guaranteeStatus: row.guaranteeStatus,
		flaggingManja: row.flaggingManja
	}, asOf);
	return {
		incident: row.incident,
		status: row.status,
		lifecycle: row.lifecycle,
		operationalBucket: row.operationalBucket,
		reportedAt: row.reportedAt,
		bookingAt: row.bookingAt,
		resolvedAt: row.resolvedAt,
		closedAt: row.closedAt,
		jenisTiket1: row.jenisTiket1,
		jenisTiket2: row.jenisTiket2,
		displayedMaxTtrAt: ttr.displayedMaxTtrAt,
		compliance: ttr.compliance,
		workzone: { id: row.workzoneId, code: row.workzoneCode, name: row.workzoneName, serviceArea: row.serviceAreaName, branch: row.branchName }
	};
}

function exportJobView(job: Awaited<ReturnType<typeof getSemestaExportJobForCreator>>) {
	if (!job) return null;
	const storedFilters = typeof job.filters === 'object' && job.filters !== null ? job.filters : null;
	return { id: job.id, format: job.format, status: job.status, rowsWritten: job.rowsWritten, fileSize: job.fileSize,
		createdAt: job.createdAt, startedAt: job.startedAt, finishedAt: job.finishedAt, expiresAt: job.expiresAt,
		failureCode: job.failureCode, report: storedFilters?.report === 'detail_wo_hi' ? 'detail_wo_hi' : 'semesta',
		expectedRows: storedFilters?.report === 'detail_wo_hi' && Number.isSafeInteger(storedFilters.expectedRows) ? storedFilters.expectedRows : null };
}

function decodeStoredExportFilters(value: unknown): SemestaExportFilters | null {
	let parsed = value;
	if (typeof parsed === 'string') {
		try { parsed = JSON.parse(parsed) as unknown; }
		catch { return null; }
	}
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
	const input = parsed as Record<string, unknown>;
	const report = input.report;
	if (report !== undefined && report !== 'detail_wo_hi') return null;
	const period = input.period;
	if (period !== '30d' && period !== '90d' && period !== 'ytd' && period !== 'all' && period !== 'custom') return null;
	const dateKeys = ['dateFrom', 'dateTo', 'reportedDateFrom', 'reportedDateTo', 'statusDateFrom', 'statusDateTo'] as const;
	const dates: Record<(typeof dateKeys)[number], string | null> = { dateFrom: null, dateTo: null, reportedDateFrom: null, reportedDateTo: null, statusDateFrom: null, statusDateTo: null };
	for (const key of dateKeys) {
		const entry = input[key];
		if (entry !== null && entry !== undefined && typeof entry !== 'string') return null;
		if (typeof entry === 'string') dates[key] = entry;
	}
	if (Boolean(dates.dateFrom) !== Boolean(dates.dateTo) || Boolean(dates.reportedDateFrom) !== Boolean(dates.reportedDateTo) || Boolean(dates.statusDateFrom) !== Boolean(dates.statusDateTo) ||
		(period === 'custom' && !dates.dateFrom)) return null;
	const filters: SemestaExportFilters = { period, ...dates, ...(report === 'detail_wo_hi' ? { report } : {}) };
	if (report === 'detail_wo_hi') {
		const resolvedAtFrom = input.resolvedAtFrom;
		const resolvedAtBefore = input.resolvedAtBefore;
		const expectedRows = input.expectedRows;
		if (typeof resolvedAtFrom !== 'string' || typeof resolvedAtBefore !== 'string' || !Number.isSafeInteger(expectedRows) || (expectedRows as number) < 0 ||
			!Number.isFinite(Date.parse(resolvedAtFrom)) || !Number.isFinite(Date.parse(resolvedAtBefore)) || Date.parse(resolvedAtBefore) - Date.parse(resolvedAtFrom) !== 86_400_000) return null;
		const from = new Date(resolvedAtFrom); const before = new Date(resolvedAtBefore);
		if (from.toISOString() !== resolvedAtFrom || before.toISOString() !== resolvedAtBefore) return null;
		const bounds = getJakartaDayBounds(from);
		if (bounds.from.getTime() !== from.getTime() || bounds.before.getTime() !== before.getTime()) return null;
		Object.assign(filters, { resolvedAtFrom, resolvedAtBefore, expectedRows: expectedRows as number });
	}
	const optionalKeys = ['lifecycle', 'status', 'bucket', 'kpiSeg', 'jenisTiket1', 'jenisTiket2', 'classificationFlag', 'incident', 'areaId', 'regionId', 'branchId', 'serviceAreaId', 'workzoneId'] as const;
	const optional: Record<string, string> = {};
	for (const key of optionalKeys) {
		const entry = input[key];
		if (entry === undefined || entry === null) continue;
		if (typeof entry !== 'string') return null;
		optional[key] = entry;
	}
	if (optional.lifecycle && !['open', 'closed', 'unknown'].includes(optional.lifecycle)) return null;
	if (optional.bucket && !['kpi_customer', 'kpi_proactive', 'non_kpi_unspec', 'non_technical', 'sqm_update', 'obsolete', 'unknown', 'gamas'].includes(optional.bucket)) return null;
	if (optional.kpiSeg && !['b2c', 'b2b', 'netral', 'unknown'].includes(optional.kpiSeg)) return null;
	if (optional.incident && !/^[A-Za-z0-9_-]{1,100}$/.test(optional.incident)) return null;
	for (const key of ['areaId', 'regionId', 'branchId', 'serviceAreaId', 'workzoneId']) {
		if (optional[key] && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(optional[key]!)) return null;
	}
	Object.assign(filters, optional);
	try {
		resolveSemestaFilters({
			period: period as NonNullable<SemestaQuery['period']>, ...(period === 'custom' && dates.dateFrom && dates.dateTo ? { dateFrom: dates.dateFrom, dateTo: dates.dateTo } : {}),
			...(dates.statusDateFrom && dates.statusDateTo ? { statusDateFrom: dates.statusDateFrom, statusDateTo: dates.statusDateTo } : {}),
			...(optional.lifecycle ? { lifecycle: optional.lifecycle as NonNullable<SemestaQuery['lifecycle']> } : {}), ...(optional.status ? { status: optional.status } : {}),
			...(optional.bucket ? { bucket: optional.bucket as TicketListFilters['bucket'] } : {}),
			...(optional.kpiSeg ? { kpiSeg: optional.kpiSeg as NonNullable<SemestaQuery['kpiSeg']> } : {}),
			...(optional.jenisTiket1 ? { jenisTiket1: optional.jenisTiket1 } : {}), ...(optional.jenisTiket2 ? { jenisTiket2: optional.jenisTiket2 } : {}),
			...(optional.classificationFlag ? { classificationFlag: optional.classificationFlag } : {}), ...(optional.incident ? { incident: optional.incident } : {}),
			...(optional.areaId ? { areaId: optional.areaId } : {}), ...(optional.regionId ? { regionId: optional.regionId } : {}),
			...(optional.branchId ? { branchId: optional.branchId } : {}), ...(optional.serviceAreaId ? { serviceAreaId: optional.serviceAreaId } : {}),
			...(optional.workzoneId ? { workzoneId: optional.workzoneId } : {})
		});
		if (dates.dateFrom && dates.dateTo) resolveSemestaDateRange(dates.dateFrom, dates.dateTo);
		if (dates.reportedDateFrom && dates.reportedDateTo) resolveSemestaDateRange(dates.reportedDateFrom, dates.reportedDateTo);
	} catch { return null; }
	return filters;
}

function exportPage(job: { filters: unknown }): 'semesta' | 'detail-wo-hi' {
	const filters = job.filters;
	return typeof filters === 'object' && filters !== null && 'report' in filters && filters.report === 'detail_wo_hi'
		? 'detail-wo-hi' : 'semesta';
}

export function createReportRoutes(database: ReportDatabase | undefined, cursorSecret: Uint8Array = randomBytes(32)) {
	const cursorCodec = createTicketCursorCodec(cursorSecret);
	return new Elysia({ name: 'dompis-report-routes' })
		.use(createPermissionGuard(database))
		.get('/reports/semesta', async ({ authorization, query, set }) => {
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			let resolved;
			try {
				resolved = resolveSemestaFilters(query as SemestaQuery);
			} catch {
				set.status = 400;
				return { error: 'invalid_date_range' as const };
			}
			const asOf = new Date().toISOString();
			const filters = resolved.filters;
			const [summary, trends] = await Promise.all([
				getTicketOverview(database, authorization, filters),
				getSemestaTrends(database, authorization, filters, resolved.window.granularity)
			]);
			set.headers['cache-control'] = 'private, no-store';
			return {
				period: resolved.window.period,
				dateFrom: resolved.window.fromDate,
				dateTo: resolved.window.toDate,
				granularity: resolved.window.granularity,
				asOf,
				total: summary.total,
				lifecycle: summary.lifecycle,
				kpiSeg: summary.kpiSeg,
				byType: trends.byType,
				byKpiSegment: trends.byKpiSegment,
				byWorkzone: trends.byWorkzone
			};
		}, {
			requirePermission: 'tickets.read',
			query: semestaQuery,
			response: {
				200: t.Object({
					period: t.String(), dateFrom: t.Nullable(t.String()), dateTo: t.Nullable(t.String()), granularity: t.Union([t.Literal('day'), t.Literal('month')]), asOf: t.String(), total: t.Number(),
					lifecycle: t.Object({ open: t.Number(), closed: t.Number(), unknown: t.Number() }),
					kpiSeg: t.Object({ b2c: t.Number(), b2b: t.Number(), netral: t.Number(), unknown: t.Number() }),
					byType: t.Array(t.Object({ date: t.String(), type: t.Nullable(t.String()), count: t.Number() })),
					byKpiSegment: t.Array(t.Object({ date: t.String(), segment: t.String(), count: t.Number() })),
				byWorkzone: t.Array(t.Object({ workzoneId: t.String(), workzoneCode: t.String(), workzoneName: t.String(), count: t.Number() }))
				}),
				400: t.Object({ error: t.Literal('invalid_date_range') }),
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: authorizationDeniedResponse,
				503: t.Object({ error: t.Literal('ticket_data_unavailable') })
			}
		})
		.get('/reports/semesta/filter-options', async ({ authorization, query, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const needsParent = query.level !== 'area';
			if ((needsParent && !query.parentId) || (query.level === 'area' && query.parentId)) {
				set.status = 400;
				return { error: 'invalid_scope_filter' as const };
			}
			const data = await listScopedSemestaOrganizationOptions(
				database, authorization, query.level as SemestaOrganizationLevel, query.parentId, query.after, query.limit ?? 100
			);
			return data;
		}, {
			query: semestaScopeOptionsQuery,
			requirePermission: 'tickets.read',
			response: {
				200: t.Object({ options: t.Array(t.Object({ id: t.String(), code: t.String(), name: t.String() })), nextCursor: t.Nullable(t.String()) }),
				400: t.Object({ error: t.Literal('invalid_scope_filter') }),
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: authorizationDeniedResponse,
				503: t.Object({ error: t.Literal('ticket_data_unavailable') })
			}
		})
		.get('/reports/semesta/filter-values', async ({ authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			return await getSemestaFilterValues(database, authorization);
		}, {
			requirePermission: 'tickets.read',
			response: {
				200: t.Object({
					statuses: t.Array(t.String()), jenisTiket1: t.Array(t.String()),
					jenisTiket2: t.Array(t.String()), classificationFlags: t.Array(t.String())
				}),
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: authorizationDeniedResponse,
				503: t.Object({ error: t.Literal('ticket_data_unavailable') })
			}
		})
		.get('/reports/semesta/tickets', async ({ authorization, query, set }) => {
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			let resolved;
			try { resolved = resolveSemestaFilters(query as SemestaQuery); }
			catch { set.status = 400; return { error: 'invalid_date_range' as const }; }
			let ticketRange;
			try { ticketRange = applyReportedDateRange(resolved.filters, query as SemestaQuery); }
			catch { set.status = 400; return { error: 'invalid_date_range' as const }; }
			const limit = query.limit ?? 50;
			const filterKey = `${semestaFilterFingerprint(resolved.window, ticketRange.filters)}:${limit}`;
			const position = query.cursor ? cursorCodec.decode(query.cursor, authorization, filterKey) : undefined;
			if (query.cursor && !position) { set.status = 400; return { error: 'invalid_cursor' as const }; }
			const asOf = new Date();
			const rows = await listTickets(database, authorization, ticketRange.filters, limit, position ?? undefined, { includeWorklog: true, includeTechnician: true });
			const page = rows.slice(0, limit);
			const last = page.at(-1);
			const nextCursor = rows.length > limit && last ? cursorCodec.encode(authorization, filterKey, {
				priority: last.priority, reportedAt: last.reportedAtCursor, id: last.id
			}) : null;
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOf.toISOString(), period: resolved.window.period,
				dateFrom: ticketRange.fromDate ?? resolved.window.fromDate, dateTo: ticketRange.toDate ?? resolved.window.toDate,
				items: page.map((row) => ({ ...ticketReportItem(row, asOf), assignTo: row.assignTo ?? null,
					technicianName: row.technicianName ?? null, actualSolution: row.actualSolution,
					lastUpdatedWorkLog: row.lastUpdatedWorkLog ?? null })), nextCursor };
		}, { requirePermission: 'tickets.read', query: semestaPageQuery })
		.post('/reports/semesta/exports', async ({ authorization, body, cookie, request, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			if (!Bun.env.SEMESTA_EXPORT_DIR?.trim()) { set.status = 503; return { error: 'export_storage_unavailable' as const }; }
			if (!authorization.globalScope || !authorization.permissions.has('sync.manage')) { set.status = 403; return { error: 'forbidden' as const }; }
			const security = validateMutationSecurity(request, cookie[CSRF_COOKIE]?.value, Bun.env.APP_ORIGIN);
			if (security !== 'allowed') { set.status = 403; return { error: security } as const; }
			let resolved;
			try {
				resolved = resolveSemestaFilters(body as SemestaQuery);
				applyReportedDateRange(resolved.filters, body as SemestaQuery);
			}
			catch { set.status = 400; return { error: 'invalid_date_range' as const }; }
			const filters = resolved.filters;
			const storedFilters = {
				period: resolved.window.period, dateFrom: resolved.window.fromDate, dateTo: resolved.window.toDate,
				reportedDateFrom: body.reportedDateFrom ?? null, reportedDateTo: body.reportedDateTo ?? null,
				statusDateFrom: body.statusDateFrom ?? null, statusDateTo: body.statusDateTo ?? null,
				...(body.lifecycle ? { lifecycle: body.lifecycle } : {}), ...(body.status ? { status: body.status.trim() } : {}),
				...(body.bucket ? { bucket: body.bucket } : {}), ...(body.kpiSeg ? { kpiSeg: body.kpiSeg } : {}),
				...(body.jenisTiket1 ? { jenisTiket1: body.jenisTiket1.trim() } : {}), ...(body.jenisTiket2 ? { jenisTiket2: body.jenisTiket2.trim() } : {}),
				...(body.classificationFlag ? { classificationFlag: body.classificationFlag.trim() } : {}), ...(body.incident ? { incident: body.incident.trim().toUpperCase() } : {}),
				...(body.areaId ? { areaId: body.areaId } : {}), ...(body.regionId ? { regionId: body.regionId } : {}),
				...(body.branchId ? { branchId: body.branchId } : {}), ...(body.serviceAreaId ? { serviceAreaId: body.serviceAreaId } : {}),
				...(body.workzoneId ? { workzoneId: body.workzoneId } : {})
			};
			try {
				const job = await createSemestaExportJob(database, { createdBy: authorization.userId, scopeVersion: authorization.scopeVersion,
					filters: storedFilters, format: body.format, auditRequestId: randomUUID() });
				set.status = 202;
				return { job };
			} catch (error) {
				if (error instanceof SemestaExportLimitError) { set.status = 429; return { error: 'active_export_limit' as const }; }
				throw error;
			}
		}, {
			cookie: t.Cookie({ [CSRF_COOKIE]: t.Optional(t.String()) }), body: t.Intersect([semestaQuery, t.Object({ format: t.Union([t.Literal('csv_zip'), t.Literal('xlsx'), t.Literal('source_zip')]) })]),
			requirePermission: 'tickets.read', response: { 202: t.Object({ job: t.Any() }), 400: t.Object({ error: t.String() }), 403: t.Object({ error: t.String() }), 429: t.Object({ error: t.Literal('active_export_limit') }), 503: t.Object({ error: t.Union([t.Literal('ticket_data_unavailable'), t.Literal('export_storage_unavailable')]) }) }
		})
		.post('/reports/detail-wo-hi/exports', async ({ authorization, body, cookie, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			if (!Bun.env.SEMESTA_EXPORT_DIR?.trim()) { set.status = 503; return { error: 'export_storage_unavailable' as const }; }
			if (!authorization.globalScope || !authorization.permissions.has('sync.manage')) { set.status = 403; return { error: 'forbidden' as const }; }
			const security = validateMutationSecurity(request, cookie[CSRF_COOKIE]?.value, Bun.env.APP_ORIGIN);
			if (security !== 'allowed') { set.status = 403; return { error: security } as const; }
			const from = new Date(body.resolvedAtFrom);
			const before = new Date(body.resolvedAtBefore);
			if (!Number.isFinite(from.getTime()) || !Number.isFinite(before.getTime()) ||
				from.toISOString() !== body.resolvedAtFrom || before.toISOString() !== body.resolvedAtBefore ||
				before.getTime() - from.getTime() !== 86_400_000) {
				set.status = 400;
				return { error: 'invalid_date_range' as const };
			}
			const dayBounds = getJakartaDayBounds(from);
			if (dayBounds.from.getTime() !== from.getTime() || dayBounds.before.getTime() !== before.getTime()) {
				set.status = 400;
				return { error: 'invalid_date_range' as const };
			}
			const filters: SemestaExportFilters = {
				report: 'detail_wo_hi', operationalStatusDayVersion: 1, period: 'all', dateFrom: null, dateTo: null, statusDateFrom: null, statusDateTo: null,
				resolvedAtFrom: from.toISOString(), resolvedAtBefore: before.toISOString(), expectedRows: body.expectedRows
			};
			try {
				const job = await createSemestaExportJob(database, { createdBy: authorization.userId,
					scopeVersion: authorization.scopeVersion, filters, format: 'csv_zip', report: 'detail_wo_hi', auditRequestId: randomUUID() });
				set.status = 202;
				return { job };
			} catch (error) {
				if (error instanceof SemestaExportLimitError) { set.status = 429; return { error: 'active_export_limit' as const }; }
				throw error;
			}
		}, {
			cookie: t.Cookie({ [CSRF_COOKIE]: t.Optional(t.String()) }),
			body: t.Object({ resolvedAtFrom: t.String({ format: 'date-time', maxLength: 40 }), resolvedAtBefore: t.String({ format: 'date-time', maxLength: 40 }), expectedRows: t.Numeric({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1 }) }),
			requirePermission: 'tickets.read', response: { 202: t.Object({ job: t.Any() }), 400: t.Object({ error: t.String() }), 403: t.Object({ error: t.String() }), 429: t.Object({ error: t.Literal('active_export_limit') }), 503: t.Object({ error: t.Union([t.Literal('ticket_data_unavailable'), t.Literal('export_storage_unavailable')]) }) }
		})
		.post('/reports/semesta/exports/:id/retry', async ({ authorization, params, cookie, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			if (!Bun.env.SEMESTA_EXPORT_DIR?.trim()) { set.status = 503; return { error: 'export_storage_unavailable' as const }; }
			const security = validateMutationSecurity(request, cookie[CSRF_COOKIE]?.value, Bun.env.APP_ORIGIN);
			if (security !== 'allowed') { set.status = 403; return { error: security } as const; }
			const previous = await getSemestaExportJobForCreator(database, params.id, authorization.userId);
			if (!previous || previous.status !== 'failed') { set.status = 404; return { error: 'export_not_retryable' as const }; }
			if (authorization.pageDenials.has(exportPage(previous))) { set.status = 403; return { error: 'forbidden' as const }; }
			if (previous.scopeVersion !== authorization.scopeVersion) { set.status = 403; return { error: 'scope_changed' as const }; }
			if (!authorization.globalScope || !authorization.permissions.has('sync.manage')) { set.status = 403; return { error: 'forbidden' as const }; }
			const filters = decodeStoredExportFilters(previous.filters);
			if (!filters) { set.status = 409; return { error: 'export_filters_invalid' as const }; }
			try {
				const job = await createSemestaExportJob(database, { createdBy: authorization.userId, scopeVersion: authorization.scopeVersion,
					filters, format: previous.format as 'csv_zip' | 'xlsx' | 'source_zip', ...(filters.report ? { report: filters.report } : {}), auditRequestId: randomUUID() });
				set.status = 202;
				return { job };
			} catch (error) {
				if (error instanceof SemestaExportLimitError) { set.status = 429; return { error: 'active_export_limit' as const }; }
				throw error;
			}
		}, {
			params: t.Object({ id: t.String({ format: 'uuid' }) }), cookie: t.Cookie({ [CSRF_COOKIE]: t.Optional(t.String()) }),
			requirePermission: 'tickets.read', response: { 202: t.Object({ job: t.Any() }), 403: t.Object({ error: t.String() }), 409: t.Object({ error: t.Literal('export_filters_invalid') }), 429: t.Object({ error: t.Literal('active_export_limit') }), 503: t.Object({ error: t.Union([t.Literal('ticket_data_unavailable'), t.Literal('export_storage_unavailable')]) }) }
		})
		.get('/reports/semesta/exports', async ({ authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const jobs = await listSemestaExportJobsForCreator(database, authorization.userId, 5);
			if (!authorization.globalScope || !authorization.permissions.has('sync.manage')) return { jobs: [] };
			return { jobs: jobs.filter((job) => job.scopeVersion === authorization.scopeVersion && !authorization.pageDenials.has(exportPage(job))).map((job) => exportJobView(job)) };
		}, { requirePermission: 'tickets.read' })
		.get('/reports/semesta/exports/:id', async ({ authorization, params, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const job = await getSemestaExportJobForCreator(database, params.id, authorization.userId);
			if (!job) { set.status = 404; return { error: 'export_not_found' as const }; }
			if (!authorization.globalScope || !authorization.permissions.has('sync.manage') || authorization.pageDenials.has(exportPage(job))) { set.status = 403; return { error: 'forbidden' as const }; }
			const [user] = await database.select({ scopeVersion: schema.users.scopeVersion }).from(schema.users).where(eq(schema.users.id, authorization.userId)).limit(1);
			if (!user || user.scopeVersion !== job.scopeVersion) { set.status = 403; return { error: 'scope_changed' as const }; }
			return { job: exportJobView(job) };
		}, { params: t.Object({ id: t.String({ format: 'uuid' }) }), requirePermission: 'tickets.read' })
		.get('/reports/semesta/exports/:id/download', async ({ authorization, params, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const job = await getSemestaExportJobForCreator(database, params.id, authorization.userId);
			if (!job || job.status !== 'succeeded' || !job.artifactKey || job.expiresAt <= new Date() || !/^[0-9a-f-]{36}\.[0-9a-f-]{36}\.(xlsx|csv\.zip|source\.zip)$/.test(job.artifactKey)) { set.status = 404; return { error: 'export_not_ready' as const }; }
			if (!authorization.globalScope || !authorization.permissions.has('sync.manage') || authorization.pageDenials.has(exportPage(job))) { set.status = 403; return { error: 'forbidden' as const }; }
			const [user] = await database.select({ scopeVersion: schema.users.scopeVersion, active: schema.users.active }).from(schema.users).where(eq(schema.users.id, authorization.userId)).limit(1);
			if (!user?.active || user.scopeVersion !== job.scopeVersion) { set.status = 403; return { error: 'scope_changed' as const }; }
			const root = Bun.env.SEMESTA_EXPORT_DIR;
			if (!root) { set.status = 503; return { error: 'export_storage_unavailable' as const }; }
			const file = Bun.file(`${root}/${job.artifactKey}`);
			if (!(await file.exists())) { set.status = 404; return { error: 'export_not_ready' as const }; }
			const storedFilters = typeof job.filters === 'object' && job.filters !== null ? job.filters : null;
			const isDetailExport = storedFilters?.report === 'detail_wo_hi';
			await appendAuditEvent(database, { actorId: authorization.userId,
				action: isDetailExport ? 'detail_wo_hi.export.downloaded' : 'semesta.export.full_data_downloaded', targetId: job.id,
				requestId: randomUUID(), metadata: { format: job.format, report: isDetailExport ? 'detail_wo_hi' : 'semesta' } });
			set.headers['content-type'] = job.format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/zip';
			const exportName = storedFilters?.report === 'detail_wo_hi' ? 'detail-wo-hi' : 'semesta';
			set.headers['content-disposition'] = `attachment; filename="${exportName}-${job.id}.${job.format === 'xlsx' ? 'xlsx' : job.format === 'source_zip' ? 'source.zip' : 'csv.zip'}"`;
			return file;
		}, { params: t.Object({ id: t.String({ format: 'uuid' }) }), requirePermission: 'tickets.read' })
		.get('/reports/monitoring-durasi', async ({ authorization, query, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const asOf = new Date();
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOf.toISOString(), rows: await readDurationMatrix(database, authorization, query.bucket, asOf, getJakartaDayBounds(asOf)) };
		}, { requirePermission: 'tickets.read', query: t.Object({ bucket: monitoringDurationBucket }) })
		.get('/reports/monitoring-durasi/tickets', async ({ authorization, query, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const asOf = new Date(query.asOf);
			const now = new Date();
			if (!Number.isFinite(asOf.getTime()) || asOf > now || Boolean(query.scopeLevel) !== Boolean(query.scopeId)) {
				set.status = 400; return { error: 'invalid_duration_filter' as const };
			}
			set.headers['cache-control'] = 'private, no-store';
			const operationalStatusDay = getJakartaDayBounds(now);
			if ((query.bucket === 'kpi_customer' || query.bucket === 'gamas') && asOf < operationalStatusDay.from) {
				set.status = 400;
				return { error: 'expired_duration_day' as const };
			}
			return readDurationTickets(database, authorization, query.bucket, asOf, {
				...query, operationalStatusDay, ...(query.relation === undefined ? {} : { gamas: query.relation === 'gamas' })
			});
		}, { requirePermission: 'tickets.read', query: t.Object({
			bucket: monitoringDurationBucket, asOf: t.String({ format: 'date-time' }),
			scopeLevel: t.Optional(t.Union([t.Literal('region'), t.Literal('branch'), t.Literal('service_area'), t.Literal('workzone')])),
			scopeId: t.Optional(t.String({ format: 'uuid' })),
			band: t.Optional(t.Numeric({ minimum: 0, maximum: durationBands.length - 1, multipleOf: 1 })),
			relation: t.Optional(t.Union([t.Literal('gamas'), t.Literal('regular')])),
			after: t.Optional(t.String({ format: 'uuid' }))
		}) })
		.get('/reports/rekap-workorder', async ({ authorization, set }) => {
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			const asOfDate = new Date();
			const bounds = getJakartaDayBounds(asOfDate);
			const filters: TicketListFilters = {
				population: 'current', operationalStatusDay: bounds, resolvedAtFrom: bounds.from, resolvedAtBefore: bounds.before
			};
			const matrix = await getWorkorderMatrix(database, authorization, filters);
			const summary = { total: 0, lifecycle: { open: 0, closed: 0, unknown: 0 } };
			for (const row of matrix.rows) {
				summary.total += row.count;
				if (row.lifecycle === 'open' || row.lifecycle === 'closed' || row.lifecycle === 'unknown') summary.lifecycle[row.lifecycle] += row.count;
			}
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOfDate.toISOString(), population: 'active_plus_closed_today', summary, rows: matrix.rows, details: matrix.details };
		}, { requirePermission: 'tickets.read' })
		.get('/reports/rekap-workorder/hourly-close', async ({ authorization, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const asOf = new Date();
			const bounds = getJakartaDayBounds(asOf);
			const filters: TicketListFilters = { population: 'closed_today', operationalStatusDay: bounds, resolvedAtFrom: bounds.from, resolvedAtBefore: bounds.before };
			const hourlyClosed = await getWorkorderHourlyClose(database, authorization, filters);
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOf.toISOString(), hourlyClosed };
		}, { requirePermission: 'tickets.read' })
		.get('/reports/rekap-workorder/drilldown', async ({ authorization, query, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const legacyWorkzone = Boolean(query.workzoneId) && !query.scopeLevel && !query.scopeId;
			const scopedSelection = Boolean(query.scopeLevel) && Boolean(query.scopeId) && !query.workzoneId;
			const scopeId = query.scopeId ?? query.workzoneId;
			if ((!legacyWorkzone && !scopedSelection) || !scopeId) { set.status = 400; return { error: 'invalid_scope_filter' as const }; }
			const asOf = new Date();
			const bounds = getJakartaDayBounds(asOf);
			const population = query.lifecycle === 'closed' ? 'closed_today' as const
				: query.lifecycle === 'open' ? 'open' as const
					: query.lifecycle === 'unknown' ? 'unknown' as const : 'current' as const;
			const scopeFilter: Pick<TicketListFilters, 'regionId' | 'branchId' | 'serviceAreaId' | 'workzoneId'> = legacyWorkzone
				? { workzoneId: scopeId }
				: query.scopeLevel === 'region' ? { regionId: scopeId }
					: query.scopeLevel === 'branch' ? { branchId: scopeId }
						: query.scopeLevel === 'service_area' ? { serviceAreaId: scopeId }
							: { workzoneId: scopeId };
			const filters: TicketListFilters = {
				population, operationalStatusDay: bounds, ...scopeFilter,
				...(query.bucket ? { bucket: query.bucket } : {}), ...(query.kpiSeg ? { kpiSeg: query.kpiSeg } : {}),
				...(query.detailType ? { detailType: query.detailType } : {}),
				...(population === 'closed_today' || population === 'current' ? { resolvedAtFrom: bounds.from, resolvedAtBefore: bounds.before } : {})
			};
			const filterKey = JSON.stringify({ ...filters, resolvedAtFrom: filters.resolvedAtFrom?.toISOString(), resolvedAtBefore: filters.resolvedAtBefore?.toISOString(), limit: query.limit ?? 50 });
			const position = query.cursor ? cursorCodec.decode(query.cursor, authorization, filterKey) : undefined;
			if (query.cursor && !position) { set.status = 400; return { error: 'invalid_cursor' as const }; }
			const limit = query.limit ?? 50;
			const rows = await listTickets(database, authorization, filters, limit, position ?? undefined);
			const page = rows.slice(0, limit);
			const last = page.at(-1);
			const nextCursor = rows.length > limit && last ? cursorCodec.encode(authorization, filterKey, {
				priority: last.priority, reportedAt: last.reportedAtCursor, id: last.id
			}) : null;
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOf.toISOString(), total: (await getTicketOverview(database, authorization, filters)).total,
				items: page.map((row) => ({ ...ticketReportItem(row, asOf), actualSolution: row.actualSolution })), nextCursor };
		}, { requirePermission: 'tickets.read', query: drilldownQuery })
		.get('/reports/detail-wo-hi', async ({ authorization, query, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const asOf = new Date();
			const bounds = getJakartaDayBounds(asOf);
			const filters: TicketListFilters = { population: 'current', operationalStatusDay: bounds, resolvedAtFrom: bounds.from, resolvedAtBefore: bounds.before };
			const filterKey = JSON.stringify({ population: 'current', operationalStatusDay: bounds, resolvedAtFrom: bounds.from.toISOString(), resolvedAtBefore: bounds.before.toISOString(), limit: query.limit ?? 50 });
			const position = query.cursor ? cursorCodec.decode(query.cursor, authorization, filterKey) : undefined;
			if (query.cursor && !position) { set.status = 400; return { error: 'invalid_cursor' as const }; }
			const limit = query.limit ?? 50;
			const rows = await listTickets(database, authorization, filters, limit, position ?? undefined);
			const page = rows.slice(0, limit);
			const total = await countTicketsForFilters(database, authorization, filters);
			const last = page.at(-1);
			const nextCursor = rows.length > limit && last ? cursorCodec.encode(authorization, filterKey, {
				priority: last.priority, reportedAt: last.reportedAtCursor, id: last.id
			}) : null;
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOf.toISOString(), population: 'active_plus_closed_today', resolvedAtFrom: bounds.from.toISOString(), resolvedAtBefore: bounds.before.toISOString(), total, items: page.map((row) => ticketReportItem(row, asOf)), nextCursor };
		}, { requirePermission: 'tickets.read', query: pageQuery })
		.get('/reports/semesta.csv', async ({ authorization, query, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			try {
				const resolved = resolveSemestaFilters(query as SemestaQuery);
				return await createTicketReportCsvResponse(database, authorization, {
					...resolved.filters
				}, 'semesta.csv');
			} catch {
				set.status = 400;
				return { error: 'invalid_date_range' as const };
			}
		}, { requirePermission: 'tickets.read', query: semestaQuery });
}
