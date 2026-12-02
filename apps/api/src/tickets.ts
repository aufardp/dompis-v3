import { randomBytes, randomUUID } from 'node:crypto';
import { Elysia, t } from 'elysia';
import { findTicketDetail, getTicketOverview, getTicketSyncHealth, listTickets, type TicketListFilters } from '@dompis/db';
import { normalizeIncident } from '@dompis/contracts';
import { database } from '@dompis/db';
import { createPermissionGuard } from './permission-guard';
import { createTicketCursorCodec } from './ticket-cursor';
import { getJakartaDayBounds } from './ticket-time';
import { calculateTicketTtrView } from './ticket-ttr-view';

export const TICKET_READ_PERMISSION = 'tickets.read';
const invalidRequestResponse = t.Object({ error: t.Literal('invalid_request'), requestId: t.String() });
const internalErrorResponse = t.Object({ error: t.Literal('internal_error'), requestId: t.String() });
const syncResourceResponse = t.Object({
	status: t.Union([t.Literal('running'), t.Literal('succeeded'), t.Literal('partial'), t.Literal('failed'), t.Literal('unknown'), t.Literal('never')]),
	startedAt: t.Nullable(t.String()),
	finishedAt: t.Nullable(t.String()),
	rejected: t.Nullable(t.Number()),
	lastSuccessfulAt: t.Nullable(t.String())
});
type TicketDatabase = NonNullable<typeof database>;
const lifecycleQuery = t.Union([t.Literal('open'), t.Literal('closed'), t.Literal('unknown')]);
const bucketQuery = t.Union([
	t.Literal('kpi_customer'), t.Literal('kpi_proactive'), t.Literal('non_kpi_unspec'),
	t.Literal('non_technical'), t.Literal('sqm_update'), t.Literal('obsolete'), t.Literal('unknown')
]);
const populationQuery = t.Union([
	t.Literal('current'), t.Literal('open'), t.Literal('closed_today'), t.Literal('unknown'), t.Literal('anomaly'), t.Literal('all')
]);
const listQuery = t.Object({
	population: t.Optional(populationQuery),
	lifecycle: t.Optional(lifecycleQuery),
	bucket: t.Optional(bucketQuery),
	status: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
	jenisTiket1: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
	jenisTiket2: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
	classificationFlag: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
	ownerGroup: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
	flaggingManja: t.Optional(t.String({ minLength: 1, maxLength: 20 })),
	flaggingDatin: t.Optional(t.String({ minLength: 1, maxLength: 20 })),
	workzone: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
	search: t.Optional(t.String({ minLength: 1, maxLength: 160 })),
	areaId: t.Optional(t.String({ format: 'uuid' })),
	regionId: t.Optional(t.String({ format: 'uuid' })),
	branchId: t.Optional(t.String({ format: 'uuid' })),
	serviceAreaId: t.Optional(t.String({ format: 'uuid' })),
	workzoneId: t.Optional(t.String({ format: 'uuid' })),
	limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })),
	cursor: t.Optional(t.String({ minLength: 1, maxLength: 2048 }))
});

const ticketListItem = t.Object({
	id: t.String(),
	incident: t.String(),
	status: t.String(),
	lifecycle: t.String(),
	sourceWorkzone: t.Nullable(t.String()),
	reportedAt: t.Nullable(t.Date()),
	statusAt: t.Nullable(t.Date()),
	bookingAt: t.Nullable(t.Date()),
	operationalBucket: t.String(),
	kpiSeg: t.String(),
	jenisTiket1: t.Nullable(t.String()),
	jenisTiket2: t.Nullable(t.String()),
	customerType: t.Nullable(t.String()),
	classificationFlag: t.Nullable(t.String()),
	displayedMaxTtrAt: t.Nullable(t.String()),
	displayedMaxTtrSource: t.Nullable(t.String()),
	priorityCountdownBucket: t.Nullable(t.String()),
	priorityCountdownAt: t.Nullable(t.String()),
	priorityCountdownState: t.Nullable(t.Union([t.Literal('safe'), t.Literal('near'), t.Literal('over')])),
	priorityCountdownRemainingMilliseconds: t.Nullable(t.Number()),
	priorityCountdownNearThresholdMilliseconds: t.Nullable(t.Number()),
	ttrComplianceStatus: t.Nullable(t.Union([t.Literal('comply'), t.Literal('not_comply')])),
	manjaTtrComplianceStatus: t.Nullable(t.Union([t.Literal('comply'), t.Literal('not_comply')])),
	qualityFlags: t.Array(t.String()),
	workzone: t.Object({
		id: t.String(), code: t.String(), name: t.String(), serviceArea: t.String(),
		branch: t.String(), region: t.String(), area: t.String()
	})
});

export function createTicketRoutes(database: TicketDatabase | undefined, cursorSecret: Uint8Array = randomBytes(32)) {
	const cursorCodec = createTicketCursorCodec(cursorSecret);
	return new Elysia({ name: 'dompis-ticket-routes' })
		.use(createPermissionGuard(database))
		.get('/tickets/sync-health', async ({ authorization, set }) => {
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			const health = await getTicketSyncHealth(database, authorization.globalScope);
			return { ...health, asOf: new Date().toISOString() };
		}, {
			requirePermission: TICKET_READ_PERMISSION,
			response: {
				200: t.Object({
					resources: t.Object({
						nossa: syncResourceResponse,
						nossa_closed: syncResourceResponse
					}),
					quarantinePending: t.Nullable(t.Number()),
					asOf: t.String()
				}),
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: t.Object({ error: t.Literal('forbidden') }),
				503: t.Union([t.Object({ error: t.Literal('authorization_unavailable') }), t.Object({ error: t.Literal('ticket_data_unavailable') })]),
				500: internalErrorResponse
			}
		})
		.get('/tickets/overview', async ({ authorization, query, set }) => {
			const search = query.search?.trim();
			const inputValues = [search, query.status, query.jenisTiket1, query.jenisTiket2,
				query.classificationFlag, query.ownerGroup, query.flaggingManja, query.flaggingDatin,
				query.workzone];
			if (inputValues.some((value) => value !== undefined && (!value || /[\u0000-\u001f\u007f]/.test(value)))) {
				set.status = 400;
				return { error: 'invalid_request' as const, requestId: String(set.headers['x-request-id'] ?? randomUUID()) };
			}
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			const population = query.population ?? 'current';
			const dayBounds = population === 'current' || population === 'closed_today'
				? getJakartaDayBounds(new Date()) : undefined;
			const normalizedSearch = search ? normalizeIncident(search) : undefined;
			const ticketFilters: TicketListFilters = {
				population,
				...(dayBounds ? { closedAtFrom: dayBounds.from, closedAtBefore: dayBounds.before } : {}),
				...(query.lifecycle ? { lifecycle: query.lifecycle } : {}), ...(query.bucket ? { bucket: query.bucket } : {}),
				...(query.status ? { status: query.status.trim() } : {}),
				...(query.jenisTiket1 ? { jenisTiket1: query.jenisTiket1.trim() } : {}),
				...(query.jenisTiket2 ? { jenisTiket2: query.jenisTiket2.trim() } : {}),
				...(query.classificationFlag ? { classificationFlag: query.classificationFlag.trim() } : {}),
				...(query.ownerGroup ? { ownerGroup: query.ownerGroup.trim() } : {}),
				...(query.flaggingManja ? { flaggingManja: query.flaggingManja.trim() } : {}),
				...(query.flaggingDatin ? { flaggingDatin: query.flaggingDatin.trim() } : {}),
				...(query.workzone ? { sourceWorkzone: query.workzone.trim() } : {}),
				...(normalizedSearch?.ok ? { incident: normalizedSearch.incident } : {}),
				...(search && !normalizedSearch?.ok ? { serviceNo: search } : {}),
				...(query.areaId ? { areaId: query.areaId } : {}), ...(query.regionId ? { regionId: query.regionId } : {}),
				...(query.branchId ? { branchId: query.branchId } : {}),
				...(query.serviceAreaId ? { serviceAreaId: query.serviceAreaId } : {}),
				...(query.workzoneId ? { workzoneId: query.workzoneId } : {})
			};
			const data = await getTicketOverview(database, authorization, ticketFilters);
			return { ...data, asOf: new Date().toISOString() };
		}, {
			query: listQuery,
			requirePermission: TICKET_READ_PERMISSION,
			response: {
				200: t.Object({
					total: t.Number(),
					lifecycle: t.Object({ open: t.Number(), closed: t.Number(), unknown: t.Number() }),
					buckets: t.Object({
						kpi_customer: t.Number(), kpi_proactive: t.Number(), non_kpi_unspec: t.Number(),
						non_technical: t.Number(), sqm_update: t.Number(), obsolete: t.Number(), unknown: t.Number()
					}),
					kpiSeg: t.Object({ b2c: t.Number(), b2b: t.Number(), netral: t.Number(), unknown: t.Number() }),
					flagOverlays: t.Object({ manja: t.Number(), datin: t.Number() }),
					asOf: t.String()
				}),
				400: invalidRequestResponse,
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: t.Object({ error: t.Literal('forbidden') }),
				503: t.Union([t.Object({ error: t.Literal('authorization_unavailable') }), t.Object({ error: t.Literal('ticket_data_unavailable') })]),
				422: invalidRequestResponse,
				500: internalErrorResponse
			}
		})
		.get('/tickets', async ({ authorization, query, set }) => {
			const search = query.search?.trim();
			const filtersContainControlCharacter = [search, query.status, query.jenisTiket1, query.jenisTiket2,
				query.classificationFlag, query.ownerGroup, query.flaggingManja, query.flaggingDatin,
				query.workzone].some((value) => value !== undefined && /[\u0000-\u001f\u007f]/.test(value));
			if ((query.search !== undefined && !search) || filtersContainControlCharacter) {
				set.status = 400;
				return { error: 'invalid_request' as const, requestId: String(set.headers['x-request-id'] ?? randomUUID()) };
			}
			const population = query.population ?? 'current';
			const dayBounds = population === 'current' || population === 'closed_today'
				? getJakartaDayBounds(new Date())
				: undefined;

			const normalizedSearch = search ? normalizeIncident(search) : undefined;
			const canonicalSearch = normalizedSearch?.ok ? normalizedSearch.incident : search ?? null;
			const filters = {
				population,
				lifecycle: query.lifecycle ?? null,
				bucket: query.bucket ?? null,
				status: query.status ?? null,
				jenisTiket1: query.jenisTiket1 ?? null,
				jenisTiket2: query.jenisTiket2 ?? null,
				classificationFlag: query.classificationFlag ?? null,
				ownerGroup: query.ownerGroup ?? null,
				flaggingManja: query.flaggingManja ?? null,
				flaggingDatin: query.flaggingDatin ?? null,
				workzone: query.workzone ?? null,
				closedAtFrom: dayBounds?.from.toISOString() ?? null,
				closedAtBefore: dayBounds?.before.toISOString() ?? null,
				search: search ?? null,
				normalizedIncident: canonicalSearch,
				areaId: query.areaId ?? null,
				regionId: query.regionId ?? null,
				branchId: query.branchId ?? null,
				serviceAreaId: query.serviceAreaId ?? null,
				workzoneId: query.workzoneId ?? null,
				limit: query.limit ?? 50
			};
			const filterKey = JSON.stringify(filters);
			const decodedPosition = query.cursor
				? cursorCodec.decode(query.cursor, authorization, filterKey)
				: undefined;
			if (query.cursor && !decodedPosition) {
				set.status = 400;
				return { error: 'invalid_request' as const, requestId: String(set.headers['x-request-id'] ?? randomUUID()) };
			}
			const position = decodedPosition ?? undefined;
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}

			const ticketFilters: TicketListFilters = {
				population,
				...(dayBounds ? { closedAtFrom: dayBounds.from, closedAtBefore: dayBounds.before } : {}),
				...(query.lifecycle ? { lifecycle: query.lifecycle } : {}),
				...(query.bucket ? { bucket: query.bucket } : {}),
				...(query.status ? { status: query.status } : {}),
				...(query.jenisTiket1 ? { jenisTiket1: query.jenisTiket1.trim() } : {}),
				...(query.jenisTiket2 ? { jenisTiket2: query.jenisTiket2.trim() } : {}),
				...(query.classificationFlag ? { classificationFlag: query.classificationFlag.trim() } : {}),
				...(query.ownerGroup ? { ownerGroup: query.ownerGroup.trim() } : {}),
				...(query.flaggingManja ? { flaggingManja: query.flaggingManja.trim() } : {}),
				...(query.flaggingDatin ? { flaggingDatin: query.flaggingDatin.trim() } : {}),
				...(query.workzone ? { sourceWorkzone: query.workzone.trim() } : {}),
				...(normalizedSearch?.ok ? { incident: normalizedSearch.incident } : {}),
				...(search ? { serviceNo: search } : {}),
				...(query.areaId ? { areaId: query.areaId } : {}),
				...(query.regionId ? { regionId: query.regionId } : {}),
				...(query.branchId ? { branchId: query.branchId } : {}),
				...(query.serviceAreaId ? { serviceAreaId: query.serviceAreaId } : {}),
				...(query.workzoneId ? { workzoneId: query.workzoneId } : {})
			};
			const limit = query.limit ?? 50;
			const rows = await listTickets(database, authorization, ticketFilters, limit, position);
			const hasMore = rows.length > limit;
			const page = hasMore ? rows.slice(0, limit) : rows;
			const last = page.at(-1);
			const nextCursor = hasMore && last
				? cursorCodec.encode(authorization, filterKey, {
					priority: last.priority, reportedAt: last.reportedAtCursor, id: last.id
				})
				: null;
			const currentTime = new Date();
			return {
				items: page.map((ticket) => ({
					id: ticket.id,
					incident: ticket.incident,
					status: ticket.status,
					lifecycle: ticket.lifecycle,
					sourceWorkzone: ticket.sourceWorkzone,
					reportedAt: ticket.reportedAt,
					statusAt: ticket.statusAt,
					bookingAt: ticket.bookingAt,
					operationalBucket: ticket.operationalBucket,
					kpiSeg: ticket.kpiSeg,
					jenisTiket1: ticket.jenisTiket1,
					jenisTiket2: ticket.jenisTiket2,
					customerType: ticket.customerType,
					classificationFlag: ticket.classificationFlag,
					...calculateTicketTtrView({
						status: ticket.status,
						customerSegment: ticket.customerSegment,
						customerType: ticket.customerType,
						ticketTypeOne: ticket.jenisTiket1,
						ticketTypeTwo: ticket.jenisTiket2,
						ticketIdGamas: ticket.gamasIncident,
						bookingDateUtc: ticket.bookingAtTtr,
						reportedDateUtc: ticket.reportedAtCursor,
						resolveDateUtc: ticket.resolvedAtTtr,
						guaranteeStatus: ticket.guaranteeStatus,
						flaggingManja: ticket.flaggingManja
					}, currentTime),
					qualityFlags: ticket.qualityFlags,
					workzone: {
						id: ticket.workzoneId,
						code: ticket.workzoneCode,
						name: ticket.workzoneName,
						serviceArea: ticket.serviceAreaName,
						branch: ticket.branchName,
						region: ticket.regionName,
						area: ticket.areaName
					}
				})),
				nextCursor
			};
		}, {
			query: listQuery,
			requirePermission: TICKET_READ_PERMISSION,
			response: {
				200: t.Object({ items: t.Array(ticketListItem), nextCursor: t.Nullable(t.String()) }),
				400: invalidRequestResponse,
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: t.Object({ error: t.Literal('forbidden') }),
				503: t.Union([
					t.Object({ error: t.Literal('authorization_unavailable') }),
					t.Object({ error: t.Literal('ticket_data_unavailable') })
				]),
				422: invalidRequestResponse,
				500: internalErrorResponse
			}
		})
		.get('/tickets/:incident', async ({ authorization, params, set }) => {
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			const normalized = normalizeIncident(params.incident);
			if (!normalized.ok) {
				set.status = 404;
				return { error: 'ticket_not_found' as const };
			}
			const ticket = await findTicketDetail(database, authorization, normalized.incident);
			if (!ticket) {
				set.status = 404;
				return { error: 'ticket_not_found' as const };
			}
			const ticketTtrView = calculateTicketTtrView({
				status: ticket.status,
				customerSegment: ticket.customerSegment,
				customerType: ticket.customerType,
				ticketTypeOne: ticket.jenisTiket1,
				ticketTypeTwo: ticket.jenisTiket2,
				ticketIdGamas: ticket.gamasIncident,
				bookingDateUtc: ticket.bookingAtTtr,
				reportedDateUtc: ticket.reportedAtTtr,
				resolveDateUtc: ticket.resolvedAtTtr,
				guaranteeStatus: ticket.guaranteeStatus,
				flaggingManja: ticket.flaggingManja
			}, new Date());
			return {
				id: ticket.id,
				incident: ticket.incident,
				status: ticket.status,
				lifecycle: ticket.lifecycle,
				sourceWorkzone: ticket.sourceWorkzone,
				statusAt: ticket.statusAt,
				sourceUpdatedAt: ticket.sourceUpdatedAt,
				reportedAt: ticket.reportedAt,
				bookingAt: ticket.bookingAt,
				resolvedAt: ticket.resolvedAt,
				closedAt: ticket.closedAt,
				operationalBucket: ticket.operationalBucket,
				kpiSeg: ticket.kpiSeg,
				jenisTiket1: ticket.jenisTiket1,
				jenisTiket2: ticket.jenisTiket2,
				customerType: ticket.customerType,
				classificationFlag: ticket.classificationFlag,
				...ticketTtrView,
				qualityFlags: ticket.qualityFlags,
				version: ticket.version,
				workzone: {
					id: ticket.workzoneId,
					code: ticket.workzoneCode,
					name: ticket.workzoneName,
					serviceArea: ticket.serviceAreaName,
					branch: ticket.branchName,
					region: ticket.regionName,
					area: ticket.areaName
				}
			};
		}, {
			params: t.Object({ incident: t.String({ minLength: 1, maxLength: 100, pattern: '^[A-Za-z0-9_-]+$' }) }),
			requirePermission: TICKET_READ_PERMISSION,
			response: {
				200: t.Object({
					id: t.String(),
					incident: t.String(),
					status: t.String(),
					lifecycle: t.String(),
					sourceWorkzone: t.Nullable(t.String()),
					statusAt: t.Nullable(t.Date()),
					sourceUpdatedAt: t.Nullable(t.Date()),
					reportedAt: t.Nullable(t.Date()),
					bookingAt: t.Nullable(t.Date()),
					resolvedAt: t.Nullable(t.Date()),
					closedAt: t.Nullable(t.Date()),
					operationalBucket: t.String(),
					kpiSeg: t.String(),
					jenisTiket1: t.Nullable(t.String()),
					jenisTiket2: t.Nullable(t.String()),
					customerType: t.Nullable(t.String()),
					classificationFlag: t.Nullable(t.String()),
					displayedMaxTtrAt: t.Nullable(t.String()),
					displayedMaxTtrSource: t.Nullable(t.String()),
					priorityCountdownBucket: t.Nullable(t.String()),
					priorityCountdownAt: t.Nullable(t.String()),
					priorityCountdownState: t.Nullable(t.Union([t.Literal('safe'), t.Literal('near'), t.Literal('over')])),
					priorityCountdownRemainingMilliseconds: t.Nullable(t.Number()),
					priorityCountdownNearThresholdMilliseconds: t.Nullable(t.Number()),
					ttrComplianceStatus: t.Nullable(t.Union([t.Literal('comply'), t.Literal('not_comply')])),
					manjaTtrComplianceStatus: t.Nullable(t.Union([t.Literal('comply'), t.Literal('not_comply')])),
					qualityFlags: t.Array(t.String()),
					version: t.Number(),
					workzone: t.Object({
						id: t.String(), code: t.String(), name: t.String(), serviceArea: t.String(),
						branch: t.String(), region: t.String(), area: t.String()
					})
				}),
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: t.Object({ error: t.Literal('forbidden') }),
				404: t.Object({ error: t.Literal('ticket_not_found') }),
				503: t.Union([
					t.Object({ error: t.Literal('authorization_unavailable') }),
					t.Object({ error: t.Literal('ticket_data_unavailable') })
				]),
				422: invalidRequestResponse,
				500: internalErrorResponse
			}
		});
}
