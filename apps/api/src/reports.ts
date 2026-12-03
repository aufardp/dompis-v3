import { Elysia, t } from 'elysia';
import { database, getSemestaTrends, getTicketOverview, getWorkorderMatrix, type TicketListFilters } from '@dompis/db';
import { createPermissionGuard } from './permission-guard';
import { createSemestaWindow } from './report-time';
import { getJakartaDayBounds } from './ticket-time';

type ReportDatabase = NonNullable<typeof database>;
const date = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
const semestaQuery = t.Object({ dateFrom: t.Optional(date), dateTo: t.Optional(date) });

export function createReportRoutes(database: ReportDatabase | undefined) {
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
				403: t.Object({ error: t.Literal('forbidden') }),
				503: t.Object({ error: t.Literal('ticket_data_unavailable') })
			}
		})
		.get('/reports/rekap-workorder', async ({ authorization, set }) => {
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			const asOfDate = new Date();
			const bounds = getJakartaDayBounds(asOfDate);
			const filters: TicketListFilters = {
				population: 'current', closedAtFrom: bounds.from, closedAtBefore: bounds.before
			};
			const [summary, matrix] = await Promise.all([
				getTicketOverview(database, authorization, filters),
				getWorkorderMatrix(database, authorization, filters)
			]);
			set.headers['cache-control'] = 'private, no-store';
			return { asOf: asOfDate.toISOString(), population: 'active_plus_closed_today', summary, rows: matrix.rows, hourlyClosed: matrix.hourlyClosed };
		}, { requirePermission: 'tickets.read' });
}
