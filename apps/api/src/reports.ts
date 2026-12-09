import { randomBytes } from 'node:crypto';
import { Elysia, t } from 'elysia';
import { database, getSemestaTrends, getTicketOverview, getWorkorderMatrix, listTickets, type TicketListFilters } from '@dompis/db';
import { createPermissionGuard } from './permission-guard';
import { createSemestaWindow } from './report-time';
import { getJakartaDayBounds } from './ticket-time';
import { createTicketCursorCodec } from './ticket-cursor';
import { createTicketReportCsvResponse } from './report-csv';
import { calculateTicketTtrView } from './ticket-ttr-view';

type ReportDatabase = NonNullable<typeof database>;
const date = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
const authorizationDeniedResponse = t.Union([
	t.Object({ error: t.Literal('forbidden') }),
	t.Object({ error: t.Literal('password_change_required') })
]);
const semestaQuery = t.Object({ dateFrom: t.Optional(date), dateTo: t.Optional(date) });
const pageQuery = t.Object({ limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })), cursor: t.Optional(t.String({ minLength: 1, maxLength: 2048 })) });
const semestaPageQuery = t.Object({ ...semestaQuery.properties, ...pageQuery.properties });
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

export function createReportRoutes(database: ReportDatabase | undefined) {
	const cursorCodec = createTicketCursorCodec(randomBytes(32));
	return new Elysia({ name: 'dompis-report-routes' })
		.use(createPermissionGuard(database))
		.get('/reports/semesta', async ({ authorization, query, set }) => {
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			let window;
			try {
				window = createSemestaWindow(query.dateFrom, query.dateTo);
			} catch {
				set.status = 400;
				return { error: 'invalid_date_range' as const };
			}
			const asOf = new Date().toISOString();
			const filters: TicketListFilters = {
				population: 'all', reportedAtFrom: window.from, reportedAtBefore: window.before
			};
			const [summary, trends] = await Promise.all([
				getTicketOverview(database, authorization, filters),
				getSemestaTrends(database, authorization, filters)
			]);
			set.headers['cache-control'] = 'private, no-store';
			return {
				dateFrom: window.fromDate,
				dateTo: window.toDate,
				asOf,
				total: summary.total,
				lifecycle: summary.lifecycle,
				kpiSeg: summary.kpiSeg,
				byType: trends.byType,
				byWorkzone: trends.byWorkzone
			};
		}, {
			requirePermission: 'tickets.read',
			query: semestaQuery,
			response: {
				200: t.Object({
					dateFrom: t.String(), dateTo: t.String(), asOf: t.String(), total: t.Number(),
					lifecycle: t.Object({ open: t.Number(), closed: t.Number(), unknown: t.Number() }),
					kpiSeg: t.Object({ b2c: t.Number(), b2b: t.Number(), netral: t.Number(), unknown: t.Number() }),
					byType: t.Array(t.Object({ date: t.String(), type: t.Nullable(t.String()), count: t.Number() })),
					byWorkzone: t.Array(t.Object({ date: t.String(), workzoneId: t.String(), workzoneCode: t.String(), workzoneName: t.String(), count: t.Number() }))
				}),
				400: t.Object({ error: t.Literal('invalid_date_range') }),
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
			let window;
			try { window = createSemestaWindow(query.dateFrom, query.dateTo); }
			catch { set.status = 400; return { error: 'invalid_date_range' as const }; }
			const filters: TicketListFilters = { population: 'all', reportedAtFrom: window.from, reportedAtBefore: window.before };
			const filterKey = JSON.stringify({ from: window.from.toISOString(), before: window.before.toISOString(), limit: query.limit ?? 50 });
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
			return { asOf: asOf.toISOString(), dateFrom: window.fromDate, dateTo: window.toDate, items: page.map((row) => ticketReportItem(row, asOf)), nextCursor };
		}, { requirePermission: 'tickets.read', query: semestaPageQuery })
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
				const window = createSemestaWindow(query.dateFrom, query.dateTo);
				return await createTicketReportCsvResponse(database, authorization, {
					population: 'all', reportedAtFrom: window.from, reportedAtBefore: window.before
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
