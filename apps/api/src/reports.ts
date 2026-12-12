import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { appendAuditEvent, createSemestaExportJob, getSemestaExportJobForCreator, listSemestaExportJobsForCreator, SemestaExportLimitError, database, getSemestaFilterValues, getSemestaTrends, getTicketOverview, getWorkorderMatrix, listScopedSemestaOrganizationOptions, listTickets, schema, type SemestaOrganizationLevel, type TicketListFilters } from '@dompis/db';
import { createPermissionGuard } from './permission-guard';
import { validateMutationSecurity } from './auth';
import { getJakartaDayBounds } from './ticket-time';
import { createTicketCursorCodec } from './ticket-cursor';
import { createTicketReportCsvResponse } from './report-csv';
import { calculateTicketTtrView } from './ticket-ttr-view';
import { resolveSemestaFilters, semestaFilterFingerprint, semestaQuerySchema, type SemestaQuery } from './semesta-filters';

type ReportDatabase = NonNullable<typeof database>;
const CSRF_COOKIE = '__Host-dompis_csrf';
const authorizationDeniedResponse = t.Union([
	t.Object({ error: t.Literal('forbidden') }),
	t.Object({ error: t.Literal('password_change_required') })
]);
const semestaQuery = semestaQuerySchema;
const pageQuery = t.Object({ limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })), cursor: t.Optional(t.String({ minLength: 1, maxLength: 2048 })) });
const semestaPageQuery = t.Object({ ...semestaQuery.properties, ...pageQuery.properties });
const semestaScopeOptionsQuery = t.Object({
	level: t.Union([t.Literal('area'), t.Literal('region'), t.Literal('branch'), t.Literal('service_area'), t.Literal('workzone')]),
	parentId: t.Optional(t.String({ format: 'uuid' })),
	after: t.Optional(t.String({ format: 'uuid' })),
	limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 }))
});
const drilldownQuery = t.Object({
	workzoneId: t.String({ format: 'uuid' }),
	bucket: t.Union([t.Literal('kpi_customer'), t.Literal('kpi_proactive'), t.Literal('non_kpi_unspec'), t.Literal('non_technical'), t.Literal('sqm_update'), t.Literal('obsolete'), t.Literal('unknown')]),
	lifecycle: t.Union([t.Literal('open'), t.Literal('closed')]),
	...pageQuery.properties
});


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
		workzone: { id: row.workzoneId, code: row.workzoneCode, name: row.workzoneName, serviceArea: row.serviceAreaName, branch: row.branchName }
	};
}

function exportJobView(job: Awaited<ReturnType<typeof getSemestaExportJobForCreator>>) {
	if (!job) return null;
	return { id: job.id, format: job.format, status: job.status, rowsWritten: job.rowsWritten, fileSize: job.fileSize,
		createdAt: job.createdAt, startedAt: job.startedAt, finishedAt: job.finishedAt, expiresAt: job.expiresAt,
		failureCode: job.failureCode };
}

export function createReportRoutes(database: ReportDatabase | undefined) {
	const cursorCodec = createTicketCursorCodec(randomBytes(32));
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
			const filters = resolved.filters;
			const limit = query.limit ?? 50;
			const filterKey = `${semestaFilterFingerprint(resolved.window, filters)}:${limit}`;
			const position = query.cursor ? cursorCodec.decode(query.cursor, authorization, filterKey) : undefined;
			if (query.cursor && !position) { set.status = 400; return { error: 'invalid_cursor' as const }; }
			const asOf = new Date();
			const rows = await listTickets(database, authorization, filters, limit, position ?? undefined);
			const page = rows.slice(0, limit);
			const last = page.at(-1);
			const nextCursor = rows.length > limit && last ? cursorCodec.encode(authorization, filterKey, {
				priority: last.priority, reportedAt: last.reportedAtCursor, id: last.id
			}) : null;
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOf.toISOString(), period: resolved.window.period, dateFrom: resolved.window.fromDate, dateTo: resolved.window.toDate, items: page.map((row) => ticketReportItem(row, asOf)), nextCursor };
		}, { requirePermission: 'tickets.read', query: semestaPageQuery })
		.post('/reports/semesta/exports', async ({ authorization, body, cookie, request, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			if (!Bun.env.SEMESTA_EXPORT_DIR?.trim()) { set.status = 503; return { error: 'export_storage_unavailable' as const }; }
			const security = validateMutationSecurity(request, cookie[CSRF_COOKIE]?.value, Bun.env.APP_ORIGIN);
			if (security !== 'allowed') { set.status = 403; return { error: security } as const; }
			let resolved;
			try { resolved = resolveSemestaFilters(body as SemestaQuery); }
			catch { set.status = 400; return { error: 'invalid_date_range' as const }; }
			const filters = resolved.filters;
			const storedFilters = {
				period: resolved.window.period, dateFrom: resolved.window.fromDate, dateTo: resolved.window.toDate,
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
					filters: storedFilters, format: body.format });
				await appendAuditEvent(database, { actorId: authorization.userId, action: 'semesta.export.queued', targetId: job.id,
					requestId: randomUUID(), metadata: { format: body.format, period: storedFilters.period } });
				set.status = 202;
				return { job };
			} catch (error) {
				if (error instanceof SemestaExportLimitError) { set.status = 429; return { error: 'active_export_limit' as const }; }
				throw error;
			}
		}, {
			cookie: t.Cookie({ [CSRF_COOKIE]: t.Optional(t.String()) }), body: t.Intersect([semestaQuery, t.Object({ format: t.Union([t.Literal('csv_zip'), t.Literal('xlsx')]) })]),
			requirePermission: 'tickets.read', response: { 202: t.Object({ job: t.Any() }), 400: t.Object({ error: t.String() }), 403: t.Object({ error: t.String() }), 429: t.Object({ error: t.Literal('active_export_limit') }), 503: t.Object({ error: t.Union([t.Literal('ticket_data_unavailable'), t.Literal('export_storage_unavailable')]) }) }
		})
		.get('/reports/semesta/exports', async ({ authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const jobs = await listSemestaExportJobsForCreator(database, authorization.userId, 5);
			return { jobs: jobs.filter((job) => job.scopeVersion === authorization.scopeVersion).map((job) => exportJobView(job)) };
		}, { requirePermission: 'tickets.read' })
		.get('/reports/semesta/exports/:id', async ({ authorization, params, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const job = await getSemestaExportJobForCreator(database, params.id, authorization.userId);
			if (!job) { set.status = 404; return { error: 'export_not_found' as const }; }
			const [user] = await database.select({ scopeVersion: schema.users.scopeVersion }).from(schema.users).where(eq(schema.users.id, authorization.userId)).limit(1);
			if (!user || user.scopeVersion !== job.scopeVersion) { set.status = 403; return { error: 'scope_changed' as const }; }
			return { job: exportJobView(job) };
		}, { params: t.Object({ id: t.String({ format: 'uuid' }) }), requirePermission: 'tickets.read' })
		.get('/reports/semesta/exports/:id/download', async ({ authorization, params, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const job = await getSemestaExportJobForCreator(database, params.id, authorization.userId);
			if (!job || job.status !== 'succeeded' || !job.artifactKey || job.expiresAt <= new Date() || !/^[0-9a-f-]{36}\.[0-9a-f-]{36}\.(xlsx|csv\.zip)$/.test(job.artifactKey)) { set.status = 404; return { error: 'export_not_ready' as const }; }
			const [user] = await database.select({ scopeVersion: schema.users.scopeVersion, active: schema.users.active }).from(schema.users).where(eq(schema.users.id, authorization.userId)).limit(1);
			if (!user?.active || user.scopeVersion !== job.scopeVersion) { set.status = 403; return { error: 'scope_changed' as const }; }
			const root = Bun.env.SEMESTA_EXPORT_DIR;
			if (!root) { set.status = 503; return { error: 'export_storage_unavailable' as const }; }
			const file = Bun.file(`${root}/${job.artifactKey}`);
			if (!(await file.exists())) { set.status = 404; return { error: 'export_not_ready' as const }; }
			set.headers['content-type'] = job.format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/zip';
			set.headers['content-disposition'] = `attachment; filename="semesta-${job.id}.${job.format === 'xlsx' ? 'xlsx' : 'csv.zip'}"`;
			return file;
		}, { params: t.Object({ id: t.String({ format: 'uuid' }) }), requirePermission: 'tickets.read' })
		.get('/reports/rekap-workorder', async ({ authorization, set }) => {
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			const asOfDate = new Date();
			const bounds = getJakartaDayBounds(asOfDate);
			const filters: TicketListFilters = {
				population: 'current', resolvedAtFrom: bounds.from, resolvedAtBefore: bounds.before
			};
			const [summary, matrix] = await Promise.all([
				getTicketOverview(database, authorization, filters),
				getWorkorderMatrix(database, authorization, filters)
			]);
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOfDate.toISOString(), population: 'active_plus_closed_today', summary, rows: matrix.rows, hourlyClosed: matrix.hourlyClosed };
		}, { requirePermission: 'tickets.read' })
		.get('/reports/rekap-workorder/drilldown', async ({ authorization, query, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const bounds = getJakartaDayBounds(new Date());
			const population = query.lifecycle === 'closed' ? 'closed_today' as const : 'open' as const;
			const filters: TicketListFilters = {
				population, bucket: query.bucket, workzoneId: query.workzoneId,
				...(population === 'closed_today' ? { resolvedAtFrom: bounds.from, resolvedAtBefore: bounds.before } : {})
			};
			const filterKey = JSON.stringify({ ...filters, resolvedAtFrom: filters.resolvedAtFrom?.toISOString(), resolvedAtBefore: filters.resolvedAtBefore?.toISOString(), limit: query.limit ?? 50 });
			const position = query.cursor ? cursorCodec.decode(query.cursor, authorization, filterKey) : undefined;
			if (query.cursor && !position) { set.status = 400; return { error: 'invalid_cursor' as const }; }
			const limit = query.limit ?? 50;
			const asOf = new Date();
			const rows = await listTickets(database, authorization, filters, limit, position ?? undefined);
			const page = rows.slice(0, limit);
			const last = page.at(-1);
			const nextCursor = rows.length > limit && last ? cursorCodec.encode(authorization, filterKey, {
				priority: last.priority, reportedAt: last.reportedAtCursor, id: last.id
			}) : null;
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOf.toISOString(), total: (await getTicketOverview(database, authorization, filters)).total, items: page.map((row) => ticketReportItem(row, asOf)), nextCursor };
		}, { requirePermission: 'tickets.read', query: drilldownQuery })
		.get('/reports/detail-wo-hi', async ({ authorization, query, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const bounds = getJakartaDayBounds(new Date());
			const filters: TicketListFilters = { population: 'current', resolvedAtFrom: bounds.from, resolvedAtBefore: bounds.before };
			const filterKey = JSON.stringify({ population: 'current', resolvedAtFrom: bounds.from.toISOString(), resolvedAtBefore: bounds.before.toISOString(), limit: query.limit ?? 50 });
			const position = query.cursor ? cursorCodec.decode(query.cursor, authorization, filterKey) : undefined;
			if (query.cursor && !position) { set.status = 400; return { error: 'invalid_cursor' as const }; }
			const limit = query.limit ?? 50;
			const asOf = new Date();
			const rows = await listTickets(database, authorization, filters, limit, position ?? undefined);
			const page = rows.slice(0, limit);
			const last = page.at(-1);
			const nextCursor = rows.length > limit && last ? cursorCodec.encode(authorization, filterKey, {
				priority: last.priority, reportedAt: last.reportedAtCursor, id: last.id
			}) : null;
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOf.toISOString(), population: 'active_plus_closed_today', total: (await getTicketOverview(database, authorization, filters)).total, items: page.map((row) => ticketReportItem(row, asOf)), nextCursor };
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
		}, { requirePermission: 'tickets.read', query: semestaQuery })
		.get('/reports/detail-wo-hi.csv', async ({ authorization, set }) => {
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' as const }; }
			const bounds = getJakartaDayBounds(new Date());
			return await createTicketReportCsvResponse(database, authorization, {
				population: 'current', resolvedAtFrom: bounds.from, resolvedAtBefore: bounds.before
			}, 'detail-wo-hi.csv');
		}, { requirePermission: 'tickets.read' });
}
