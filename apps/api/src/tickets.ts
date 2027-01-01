import { randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { findTicketDetail, getTicketOverview, getTicketSyncHealth, listTickets, setTicketSqmUpdateReason, type TicketListFilters } from '@dompis/db';
import { formatSqmUpdateReason, hasGamasParentReference, normalizeIncident } from '@dompis/contracts';
import type { TicketServiceHistory } from '@dompis/contracts';
import { database, listTicketPriorityWorkzones, matchCnopExclusionTerms, readCnopExclusionRules, readTicketPriorityQueue, ticketPriorityQueueCandidateCap } from '@dompis/db';
import { findTicketServiceHistoryAnchor, readTicketServiceHistory, ticketServiceHistoryLimit, ticketServiceHistoryPageSize } from '@dompis/db';
import { hashSessionToken, validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';
import { createTicketCursorCodec } from './ticket-cursor';
import { getJakartaDayBounds } from './ticket-time';
import { resolveSemestaDateRange } from './report-time';
import { calculateTicketTtrView } from './ticket-ttr-view';
import { getTicketSyncFreshness, type TicketSyncResource } from './ticket-sync-freshness';
import { rankTicketPriorityQueue } from './ticket-priority-queue';

export const TICKET_READ_PERMISSION = 'tickets.read';
const invalidRequestResponse = t.Object({ error: t.Literal('invalid_request'), requestId: t.String() });
const invalidCursorResponse = t.Object({ error: t.Literal('invalid_cursor'), requestId: t.String() });
const internalErrorResponse = t.Object({ error: t.Literal('internal_error'), requestId: t.String() });
const authorizationDeniedResponse = t.Union([
	t.Object({ error: t.Literal('forbidden') }),
	t.Object({ error: t.Literal('password_change_required') })
]);
const syncResourceResponse = t.Object({
	status: t.Union([t.Literal('running'), t.Literal('succeeded'), t.Literal('partial'), t.Literal('failed'), t.Literal('unknown'), t.Literal('never')]),
	freshness: t.Union([t.Literal('fresh'), t.Literal('stale'), t.Literal('unknown')]),
	startedAt: t.Nullable(t.String()),
	finishedAt: t.Nullable(t.String()),
	rejected: t.Nullable(t.Number()),
	lastSuccessfulAt: t.Nullable(t.String())
});
type TicketDatabase = NonNullable<typeof database>;
function configuredAppOrigin(): string | undefined {
	const value = Bun.env.APP_ORIGIN;
	if (!value) return undefined;
	try {
		const parsed = new URL(value);
		return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === value ? value : undefined;
	} catch {
		return undefined;
	}
}
const countdownStateSchema = t.Nullable(t.Union([t.Literal('safe'), t.Literal('near'), t.Literal('over')]));
const lifecycleQuery = t.Union([t.Literal('open'), t.Literal('closed'), t.Literal('unknown')]);
const bucketQuery = t.Union([
	t.Literal('kpi_customer'), t.Literal('kpi_proactive'), t.Literal('non_kpi_unspec'), t.Literal('gamas'),
	t.Literal('non_technical'), t.Literal('sqm_update'), t.Literal('obsolete'), t.Literal('unknown')
]);
const queueRiskQuery = t.Union([t.Literal('overdue'), t.Literal('near'), t.Literal('inactive')]);
const queueSnapshotMs = 5 * 60_000;
const unsupportedServiceTypes = new Set(['UNKNOWN', 'UNDEFINED', 'NULL', 'NONE', 'N/A', 'NA', '-', '--']);
const populationQuery = t.Union([
	t.Literal('current'), t.Literal('open'), t.Literal('closed_today'), t.Literal('unknown'), t.Literal('anomaly'), t.Literal('all')
]);
const complianceQuery = t.Union([t.Literal('comply_manja'), t.Literal('comply_ttr'), t.Literal('not_comply'), t.Literal('pending')]);
const kpiSegQuery = t.Union([t.Literal('b2c'), t.Literal('b2b')]);
const csrfCookieName = '__Host-dompis_csrf';
const sessionCookieName = '__Host-dompis_session';
const listQuery = t.Object({
	population: t.Optional(populationQuery),
	lifecycle: t.Optional(lifecycleQuery),
	bucket: t.Optional(bucketQuery),
	kpiSeg: t.Optional(kpiSegQuery),
	needsValidation: t.Optional(t.Literal('true')),
	hasBookingDate: t.Optional(t.Literal('true')),
	compliance: t.Optional(complianceQuery),
	reportedDateFrom: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
	reportedDateTo: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
	statusDateFrom: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
	statusDateTo: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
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
	incident: t.String(),
	serviceNo: t.Nullable(t.String()),
	status: t.String(),
	lifecycle: t.String(),
	reportedAt: t.Nullable(t.Date()),
	resolvedAt: t.Nullable(t.Date()),
	statusAt: t.Nullable(t.Date()),
	bookingAt: t.Nullable(t.Date()),
	operationalBucket: t.String(),
	jenisTiket1: t.Nullable(t.String()),
	jenisTiket2: t.Nullable(t.String()),
	hasGamasRelation: t.Boolean(),
	customerType: t.Nullable(t.String()),
	classificationFlag: t.Nullable(t.String()),
	assignTo: t.Nullable(t.String()),
	technicianName: t.Nullable(t.String()),
	lastUpdatedWorkLog: t.Optional(t.Nullable(t.String())),
	displayedMaxTtrAt: t.Nullable(t.String()),
	displayedMaxTtrSource: t.Nullable(t.String()),
	priorityCountdownAt: t.Nullable(t.String()),
	priorityCountdownState: countdownStateSchema,
	priorityCountdownNearThresholdMilliseconds: t.Nullable(t.Number()),
	compliance: complianceQuery,
	ttrComplianceStatus: t.Nullable(t.Union([t.Literal('comply'), t.Literal('not_comply')])),
	manjaTtrComplianceStatus: t.Nullable(t.Union([t.Literal('comply'), t.Literal('not_comply')])),
	qualityFlags: t.Array(t.String()),
	workzone: t.Object({
		code: t.String(), name: t.String(), serviceArea: t.String(),
		branch: t.String(), region: t.String(), area: t.String()
	})
});

type TicketDateFilters = Pick<TicketListFilters, 'reportedAtFrom' | 'reportedAtBefore' | 'statusAtFrom' | 'statusAtBefore'>;

function resolveTicketDateFilters(query: {
	reportedDateFrom?: string;
	reportedDateTo?: string;
	statusDateFrom?: string;
	statusDateTo?: string;
}): TicketDateFilters {
	const { reportedDateFrom, reportedDateTo, statusDateFrom, statusDateTo } = query;
	if (Boolean(reportedDateFrom) !== Boolean(reportedDateTo) || Boolean(statusDateFrom) !== Boolean(statusDateTo))
		throw new Error('ticket_date_range_incomplete');
	const reported = reportedDateFrom && reportedDateTo ? resolveSemestaDateRange(reportedDateFrom, reportedDateTo) : undefined;
	const status = statusDateFrom && statusDateTo ? resolveSemestaDateRange(statusDateFrom, statusDateTo) : undefined;
	return {
		...(reported ? { reportedAtFrom: reported.from, reportedAtBefore: reported.before } : {}),
		...(status ? { statusAtFrom: status.from, statusAtBefore: status.before } : {})
	};
}

export function createTicketRoutes(database: TicketDatabase | undefined, cursorSecret: Uint8Array = randomBytes(32), env = Bun.env) {
	const cursorCodec = createTicketCursorCodec(cursorSecret);
	const priorityQueueEnabled = env.TICKET_PRIORITY_QUEUE_ENABLED === 'true';
	const serviceHistoryEnabled = env.TICKET_SERVICE_HISTORY_ENABLED === 'true';
	return new Elysia({ name: 'dompis-ticket-routes' })
		.use(createPermissionGuard(database))
		.get('/tickets/sync-health', async ({ authorization, set }) => {
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			const health = await getTicketSyncHealth(database, authorization.globalScope);
			const asOf = new Date();
			const addFreshness = (resource: TicketSyncResource) => ({
				...health.resources[resource],
				freshness: getTicketSyncFreshness(resource, health.resources[resource].lastSuccessfulAt, asOf)
			});
			return {
				...health,
				...(priorityQueueEnabled ? { priorityQueueEnabled: true } : {}),
				...(env.TICKET_INCIDENT_SPIKES_ENABLED === 'true' ? { incidentSpikesEnabled: true } : {}),
				resources: { nossa: addFreshness('nossa'), nossa_closed: addFreshness('nossa_closed') },
				asOf: asOf.toISOString()
			};
		}, {
			requirePermission: TICKET_READ_PERMISSION,
			response: {
				200: t.Object({
					resources: t.Object({
							nossa: syncResourceResponse,
							nossa_closed: syncResourceResponse
					}),
					quarantinePending: t.Nullable(t.Number()),
					priorityQueueEnabled: t.Optional(t.Boolean()),
					incidentSpikesEnabled: t.Optional(t.Boolean()),
					asOf: t.String()
				}),
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: authorizationDeniedResponse,
				503: t.Union([t.Object({ error: t.Literal('authorization_unavailable') }), t.Object({ error: t.Literal('ticket_data_unavailable') })]),
				500: internalErrorResponse
			}
		})
		.get('/tickets/overview', async ({ authorization, query, set }) => {
			const search = query.search?.trim();
			const status = query.status?.trim();
			let dateFilters: TicketDateFilters;
			try {
				dateFilters = resolveTicketDateFilters(query);
			} catch {
				set.status = 400;
				return { error: 'invalid_request' as const, requestId: String(set.headers['x-request-id'] ?? randomUUID()) };
			}
			const inputValues = [search, status, query.jenisTiket1, query.jenisTiket2,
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
			const operationalStatusDay = getJakartaDayBounds(new Date());
			const dayBounds = population === 'current' || population === 'closed_today'
				? operationalStatusDay : undefined;
			const normalizedSearch = search ? normalizeIncident(search) : undefined;
			const ticketFilters: TicketListFilters = {
				population,
				...(dayBounds ? { resolvedAtFrom: dayBounds.from, resolvedAtBefore: dayBounds.before } : {}),
				...(query.lifecycle ? { lifecycle: query.lifecycle } : {}), ...(query.bucket ? { bucket: query.bucket } : {}),
				...(query.kpiSeg ? { kpiSeg: query.kpiSeg } : {}),
				...(query.needsValidation === 'true' ? { needsValidation: true } : {}),
				...(query.hasBookingDate === 'true' ? { hasBookingDate: true } : {}),
				...(query.compliance ? { compliance: query.compliance } : {}),
				...dateFilters, operationalStatusDay,
				...(status ? { status } : {}),
				...(query.jenisTiket1 ? { jenisTiket1: query.jenisTiket1.trim() } : {}),
				...(query.jenisTiket2 ? { jenisTiket2: query.jenisTiket2.trim() } : {}),
				...(query.classificationFlag ? { classificationFlag: query.classificationFlag.trim() } : {}),
				...(query.ownerGroup ? { ownerGroup: query.ownerGroup.trim() } : {}),
				...(query.flaggingManja ? { flaggingManja: query.flaggingManja.trim() } : {}),
				...(query.flaggingDatin ? { flaggingDatin: query.flaggingDatin.trim() } : {}),
				...(query.workzone ? { sourceWorkzone: query.workzone.trim() } : {}),
				...(normalizedSearch?.ok ? { incident: normalizedSearch.incident } : {}),
				...(search ? { serviceNo: search } : {}),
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
						kpi_customer: t.Number(), kpi_proactive: t.Number(), gamas: t.Number(), non_kpi_unspec: t.Number(),
						non_technical: t.Number(), sqm_update: t.Number(), obsolete: t.Number(), unknown: t.Number()
					}),
					kpiSeg: t.Object({ b2c: t.Number(), b2b: t.Number(), netral: t.Number(), unknown: t.Number() }),
					needsValidation: t.Number(),
					flagOverlays: t.Object({ manja: t.Number(), datin: t.Number() }),
					asOf: t.String()
				}),
				400: invalidRequestResponse,
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: authorizationDeniedResponse,
				503: t.Union([t.Object({ error: t.Literal('authorization_unavailable') }), t.Object({ error: t.Literal('ticket_data_unavailable') })]),
				422: invalidRequestResponse,
				500: internalErrorResponse
			}
		})
		.get('/tickets', async ({ authorization, query, set }) => {
			const search = query.search?.trim();
			const status = query.status?.trim();
			let dateFilters: TicketDateFilters;
			try {
				dateFilters = resolveTicketDateFilters(query);
			} catch {
				set.status = 400;
				return { error: 'invalid_request' as const, requestId: String(set.headers['x-request-id'] ?? randomUUID()) };
			}
			const filtersContainControlCharacter = [search, status, query.jenisTiket1, query.jenisTiket2,
				query.classificationFlag, query.ownerGroup, query.flaggingManja, query.flaggingDatin,
				query.workzone].some((value) => value !== undefined && /[\u0000-\u001f\u007f]/.test(value));
			if ((query.search !== undefined && !search) || (query.status !== undefined && !status) || filtersContainControlCharacter) {
				set.status = 400;
				return { error: 'invalid_request' as const, requestId: String(set.headers['x-request-id'] ?? randomUUID()) };
			}
			const population = query.population ?? 'current';
			const operationalStatusDay = getJakartaDayBounds(new Date());
			const dayBounds = population === 'current' || population === 'closed_today'
				? operationalStatusDay
				: undefined;

			const normalizedSearch = search ? normalizeIncident(search) : undefined;
			const canonicalSearch = normalizedSearch?.ok ? normalizedSearch.incident : search ?? null;
			const filters = {
				population,
				lifecycle: query.lifecycle ?? null,
				bucket: query.bucket ?? null,
				kpiSeg: query.kpiSeg ?? null,
				needsValidation: query.needsValidation ?? null,
				hasBookingDate: query.hasBookingDate ?? null,
				compliance: query.compliance ?? null,
				reportedDateFrom: query.reportedDateFrom ?? null,
				reportedDateTo: query.reportedDateTo ?? null,
				...(dateFilters.statusAtFrom ? { statusDateFrom: query.statusDateFrom, statusDateTo: query.statusDateTo } : {}),
				status: status ?? null,
				jenisTiket1: query.jenisTiket1 ?? null,
				jenisTiket2: query.jenisTiket2 ?? null,
				classificationFlag: query.classificationFlag ?? null,
				ownerGroup: query.ownerGroup ?? null,
				flaggingManja: query.flaggingManja ?? null,
				flaggingDatin: query.flaggingDatin ?? null,
				workzone: query.workzone ?? null,
				operationalStatusDay,
				resolvedAtFrom: dayBounds?.from.toISOString() ?? null,
				resolvedAtBefore: dayBounds?.before.toISOString() ?? null,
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
				return { error: 'invalid_cursor' as const, requestId: String(set.headers['x-request-id'] ?? randomUUID()) };
			}
			const position = decodedPosition ?? undefined;
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}

			const ticketFilters: TicketListFilters = {
				population: query.needsValidation === 'true' ? 'all' : population,
				...(dayBounds ? { resolvedAtFrom: dayBounds.from, resolvedAtBefore: dayBounds.before } : {}),
				...(query.lifecycle ? { lifecycle: query.lifecycle } : {}),
				...(query.bucket ? { bucket: query.bucket } : {}),
				...(query.kpiSeg ? { kpiSeg: query.kpiSeg } : {}),
				...(query.needsValidation === 'true' ? { needsValidation: true } : {}),
				...(query.hasBookingDate === 'true' ? { hasBookingDate: true } : {}),
				...(query.compliance ? { compliance: query.compliance } : {}),
				...dateFilters, operationalStatusDay,
				...(status ? { status } : {}),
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
			const rows = await listTickets(database, authorization, ticketFilters, limit, position, { includeTechnician: true });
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
				items: page.map((ticket) => {
					const ttrView = calculateTicketTtrView({
						status: ticket.status,
						lifecycle: ticket.lifecycle,
						customerSegment: ticket.customerSegment,
						customerType: ticket.customerType,
						kpiSeg: ticket.kpiSeg,
						operationalBucket: ticket.operationalBucket,
						ticketTypeOne: ticket.jenisTiket1,
						ticketTypeTwo: ticket.jenisTiket2,
						ticketIdGamas: ticket.gamasIncident,
						bookingDateUtc: ticket.bookingAtTtr,
						reportedDateUtc: ticket.reportedAtCursor,
						resolveDateUtc: ticket.resolvedAtTtr,
						guaranteeStatus: ticket.guaranteeStatus,
						flaggingManja: ticket.flaggingManja
					}, currentTime);
					return {
						incident: ticket.incident,
						serviceNo: ticket.serviceNo,
						status: ticket.status,
						lifecycle: ticket.lifecycle,
						reportedAt: ticket.reportedAt,
						resolvedAt: ticket.resolvedAt,
						statusAt: ticket.statusAt,
						bookingAt: ticket.bookingAt,
						operationalBucket: ticket.operationalBucket,
						jenisTiket1: ticket.jenisTiket1,
						jenisTiket2: ticket.jenisTiket2,
						hasGamasRelation: hasGamasParentReference(ticket.incident, ticket.gamasIncident),
						customerType: ticket.customerType,
						classificationFlag: ticket.classificationFlag,
						assignTo: ticket.assignTo ?? null,
						technicianName: ticket.technicianName ?? null,
						...(query.needsValidation ? { lastUpdatedWorkLog: ticket.lastUpdatedWorkLog ?? null } : {}),
						displayedMaxTtrAt: ttrView.displayedMaxTtrAt,
						displayedMaxTtrSource: ttrView.displayedMaxTtrSource,
						priorityCountdownAt: ttrView.priorityCountdownAt,
						priorityCountdownState: ticket.lifecycle === 'closed' ? ttrView.priorityCountdownState : null,
						priorityCountdownNearThresholdMilliseconds: ttrView.priorityCountdownNearThresholdMilliseconds,
						compliance: ttrView.compliance,
						ttrComplianceStatus: ttrView.ttrComplianceStatus,
						manjaTtrComplianceStatus: ttrView.manjaTtrComplianceStatus,
						qualityFlags: ticket.qualityFlags,
						workzone: {
							code: ticket.workzoneCode,
							name: ticket.workzoneName,
							serviceArea: ticket.serviceAreaName,
							branch: ticket.branchName,
							region: ticket.regionName,
							area: ticket.areaName
						}
					};
				}),
				nextCursor
			};
		}, {
			query: listQuery,
			requirePermission: TICKET_READ_PERMISSION,
			response: {
				200: t.Object({ items: t.Array(ticketListItem), nextCursor: t.Nullable(t.String()) }),
				400: t.Union([invalidRequestResponse, invalidCursorResponse]),
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: authorizationDeniedResponse,
				503: t.Union([
					t.Object({ error: t.Literal('authorization_unavailable') }),
					t.Object({ error: t.Literal('ticket_data_unavailable') })
				]),
				422: invalidRequestResponse,
				500: internalErrorResponse
			}
		})
		.get('/tickets/priority-queue/options', async ({ authorization, query, set }) => {
			if (!priorityQueueEnabled) { set.status = 404; return { error: 'priority_queue_disabled' }; }
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' }; }
			const rows = await listTicketPriorityWorkzones(database, authorization, query.search?.trim() ?? '', query.selected);
			return { options: rows.slice(0, 50), hasMore: rows.length > 50 };
		}, {
			requirePermission: TICKET_READ_PERMISSION, query: t.Object({
				search: t.Optional(t.String({ maxLength: 64, pattern: '^[^\\x00-\\x1f\\x7f]*$' })),
				selected: t.Optional(t.String({ format: 'uuid' }))
			})
		})
		.get('/tickets/priority-queue', async ({ authorization, query, set }) => {
			if (!priorityQueueEnabled) { set.status = 404; return { error: 'priority_queue_disabled' }; }
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' }; }
			if (Boolean(query.cursor) !== Boolean(query.asOf) || Boolean(query.cursor) !== (query.revision !== undefined)) {
				set.status = 400; return { error: 'invalid_cursor' };
			}
			const now = Date.now();
			const asOf = new Date(query.asOf ?? now);
			if (!Number.isFinite(asOf.getTime()) || asOf.getTime() > now) {
				set.status = 400; return { error: 'invalid_cursor' };
			}
			if (now - asOf.getTime() > queueSnapshotMs) {
				set.status = 409; return { error: 'priority_queue_changed' };
			}
			const ownerGroup = query.ownerGroup?.trim();
			const filters = { workzoneId: query.workzoneId, ...(ownerGroup ? { ownerGroup } : {}),
				...(query.bucket ? { bucket: query.bucket } : {}) };
			const filterKey = (revision: number) => JSON.stringify(['priority-queue', filters, query.risk ?? null, asOf.toISOString(), revision]);
			const position = query.cursor && query.revision !== undefined
				? cursorCodec.decode(query.cursor, authorization, filterKey(query.revision)) : undefined;
			if (query.cursor && !position) { set.status = 400; return { error: 'invalid_cursor' }; }
			const snapshot = await database.transaction(async tx => {
				await tx.execute(sql`SET LOCAL statement_timeout = '1500ms'`);
				return readTicketPriorityQueue(tx, authorization, filters);
			}, { isolationLevel: 'repeatable read', accessMode: 'read only' });
			if (!snapshot) { set.status = 404; return { error: 'workzone_not_found' }; }
			if (query.revision !== undefined && query.revision !== snapshot.revision) {
				set.status = 409; return { error: 'priority_queue_changed' };
			}
			if (snapshot.rows.length > ticketPriorityQueueCandidateCap) {
				set.status = 422; return { error: 'priority_queue_scope_too_large' };
			}
			const { counts, ranked } = rankTicketPriorityQueue(snapshot, asOf);
			const filtered = query.risk ? ranked.filter(({ item }) => item.risk === query.risk) : ranked;
			const anchor = position ? filtered.findIndex(({ id }) => id === position.id) : -1;
			if (position && anchor < 0) { set.status = 409; return { error: 'priority_queue_changed' }; }
			const start = anchor + 1;
			const page = filtered.slice(start, start + 50);
			const last = page.at(-1);
			return {
				asOf: asOf.toISOString(), revision: snapshot.revision, counts, items: page.map(({ item }) => item),
				nextCursor: last && start + page.length < filtered.length
					? cursorCodec.encode(authorization, filterKey(snapshot.revision), { id: last.id, priority: 0, reportedAt: null }) : null
			};
		}, {
			requirePermission: TICKET_READ_PERMISSION, query: t.Object({
				workzoneId: t.String({ format: 'uuid' }), bucket: t.Optional(bucketQuery), risk: t.Optional(queueRiskQuery),
				ownerGroup: t.Optional(t.String({ minLength: 1, maxLength: 100, pattern: '^[^\\x00-\\x1f\\x7f]+$' })),
				cursor: t.Optional(t.String({ minLength: 1, maxLength: 2048 })),
				asOf: t.Optional(t.String({ format: 'date-time', maxLength: 32 })),
				revision: t.Optional(t.Numeric({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1 }))
			})
		})
		.get('/tickets/:incident/related-incidents', async ({ authorization, params, query, set }): Promise<
			TicketServiceHistory | { error: 'ticket_not_found' | 'ticket_data_unavailable' | 'service_history_disabled' | 'invalid_cursor' }
		> => {
			if (!serviceHistoryEnabled) { set.status = 404; return { error: 'service_history_disabled' }; }
			if (!database) { set.status = 503; return { error: 'ticket_data_unavailable' }; }
			const normalized = normalizeIncident(params.incident);
			if (!normalized.ok) { set.status = 404; return { error: 'ticket_not_found' }; }
			const days = query.days === '7' ? 7 : 30;
			return database.transaction(async tx => {
				await tx.execute(sql`SET LOCAL statement_timeout = '1500ms'`);
				const anchor = await findTicketServiceHistoryAnchor(tx, authorization, normalized.incident, days);
				if (!anchor) { set.status = 404; return { error: 'ticket_not_found' }; }
				const { before, from, serviceNo, serviceType } = anchor;
				if (!before || !from || !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(before))) {
					return { status: 'unavailable', reason: 'reported_at' };
				}
				if (!serviceNo || !/^[0-9]{5,64}$/.test(serviceNo) || /^0+$/.test(serviceNo) ||
					!serviceType || serviceType.length > 64 || unsupportedServiceTypes.has(serviceType)) {
					return { status: 'unavailable', reason: 'service_identity' };
				}
				const filterKey = JSON.stringify(['ticket-service-history-v1', anchor.id, anchor.version, days, before]);
				const cursor = query.after ? cursorCodec.decode(query.after, authorization, filterKey) : null;
				if (query.after && !cursor?.reportedAt) { set.status = 400; return { error: 'invalid_cursor' }; }
				const result = await readTicketServiceHistory(tx, authorization, { serviceNo, serviceType, from, before },
					cursor?.reportedAt ? { id: cursor.id, reportedAt: cursor.reportedAt } : undefined);
				if (result.incidents > ticketServiceHistoryLimit) return { status: 'too_many', from, before };
				const items = result.items.slice(0, ticketServiceHistoryPageSize);
				const last = items.at(-1);
				return {
					status: 'available', from, before, incidentCount: result.incidents, episodeCount: result.episodes,
					items: items.map(({ incident, reportedAt, lifecycle, workzone, ticketType, hasGamasRelation }) =>
						({ incident, reportedAt, lifecycle, workzone, ticketType, hasGamasRelation })),
					nextCursor: last && result.items.length > ticketServiceHistoryPageSize
						? cursorCodec.encode(authorization, filterKey, { id: last.id, reportedAt: last.reportedAt, priority: 0 }) : null
				};
			}, { isolationLevel: 'repeatable read', accessMode: 'read only' });
		}, {
			requirePermission: TICKET_READ_PERMISSION,
			params: t.Object({ incident: t.String({ minLength: 1, maxLength: 100, pattern: '^[A-Za-z0-9_-]+$' }) }),
			query: t.Object({ days: t.Union([t.Literal('7'), t.Literal('30')]), after: t.Optional(t.String({ minLength: 1, maxLength: 2048 })) })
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
			const cnopRules = ticket.jenisTiket1?.trim().toUpperCase() === 'TSEL' ? await readCnopExclusionRules(database) : null;
			const cnopReasons = cnopRules ? await matchCnopExclusionTerms(database, ticket.cnopIncidentDomain, cnopRules.rules) : null;
			const ticketTtrView = calculateTicketTtrView({
				status: ticket.status,
				lifecycle: ticket.lifecycle,
				customerSegment: ticket.customerSegment,
				customerType: ticket.customerType,
				kpiSeg: ticket.kpiSeg,
				operationalBucket: ticket.operationalBucket,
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
				incident: ticket.incident,
				...(serviceHistoryEnabled ? { serviceHistoryEnabled: true } : {}),
				status: ticket.status,
				lifecycle: ticket.lifecycle,
				statusAt: ticket.statusAt,
				sourceUpdatedAt: ticket.sourceUpdatedAt,
				reportedAt: ticket.reportedAt,
				bookingAt: ticket.bookingAt,
				resolvedAt: ticket.resolvedAt,
				closedAt: ticket.closedAt,
				lastUpdatedWorkLog: ticket.lastUpdatedWorkLog,
				summary: ticket.summary,
				sourceTicket: ticket.sourceTicket,
				serviceNo: ticket.serviceNo,
				serviceId: ticket.serviceId,
				serviceType: ticket.serviceType,
				customerSegment: ticket.customerSegment,
				ownerGroup: ticket.ownerGroup,
				realm: ticket.realm,
				gamasIncident: ticket.gamasIncident,
				actualSolution: ticket.actualSolution,
				incidentDomain: ticket.cnopIncidentDomain ?? ticket.displayDetails?.incidentDomain ?? null,
				cnopEligibility: cnopReasons === null ? null : {
					flag: cnopReasons.length ? 'exclude' as const : 'include' as const,
					reasons: cnopReasons
				},
				symptom: ticket.symptom,
				classificationId: ticket.classificationId,
				assignTo: ticket.assignTo,
				technicianName: ticket.technicianName,
				lastWorkLogAt: ticket.lastWorkLogAt,
				sourceInsertedAt: ticket.sourceInsertedAt,
				displayDetails: ticket.displayDetails,
				hasGamasRelation: hasGamasParentReference(ticket.incident, ticket.gamasIncident),
				operationalBucket: ticket.operationalBucket,
				jenisTiket1: ticket.jenisTiket1,
				jenisTiket2: ticket.jenisTiket2,
				customerType: ticket.customerType,
				classificationFlag: ticket.classificationFlag,
				displayedMaxTtrAt: ticketTtrView.displayedMaxTtrAt,
				displayedMaxTtrSource: ticketTtrView.displayedMaxTtrSource,
				priorityCountdownAt: ticketTtrView.priorityCountdownAt,
				priorityCountdownState: ticket.lifecycle === 'closed' ? ticketTtrView.priorityCountdownState : null,
				priorityCountdownNearThresholdMilliseconds: ticketTtrView.priorityCountdownNearThresholdMilliseconds,
				compliance: ticketTtrView.compliance,
				ttrComplianceStatus: ticketTtrView.ttrComplianceStatus,
				manjaTtrComplianceStatus: ticketTtrView.manjaTtrComplianceStatus,
				qualityFlags: ticket.qualityFlags,
				workzone: {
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
					incident: t.String(),
					serviceHistoryEnabled: t.Optional(t.Boolean()),
					status: t.String(),
					lifecycle: t.String(),
					statusAt: t.Nullable(t.Date()),
					sourceUpdatedAt: t.Nullable(t.Date()),
					reportedAt: t.Nullable(t.Date()),
					bookingAt: t.Nullable(t.Date()),
					resolvedAt: t.Nullable(t.Date()),
					closedAt: t.Nullable(t.Date()),
					lastUpdatedWorkLog: t.Nullable(t.String()),
					summary: t.Nullable(t.String()),
					sourceTicket: t.Nullable(t.String()),
					serviceNo: t.Nullable(t.String()),
					serviceId: t.Nullable(t.String()),
					serviceType: t.Nullable(t.String()),
					customerSegment: t.Nullable(t.String()),
					ownerGroup: t.Nullable(t.String()),
					realm: t.Nullable(t.String()),
					gamasIncident: t.Nullable(t.String()),
					actualSolution: t.Nullable(t.String()),
					incidentDomain: t.Nullable(t.String()),
					cnopEligibility: t.Nullable(t.Object({
						flag: t.Union([t.Literal('include'), t.Literal('exclude')]), reasons: t.Array(t.String())
					})),
					symptom: t.Nullable(t.String()),
					classificationId: t.Nullable(t.String()),
					assignTo: t.Nullable(t.String()),
					technicianName: t.Nullable(t.String()),
					lastWorkLogAt: t.Nullable(t.Date()),
					sourceInsertedAt: t.Nullable(t.Date()),
					displayDetails: t.Nullable(t.Object({
						incidentDomain: t.Nullable(t.String()), deviceName: t.Nullable(t.String()), rkInformation: t.Nullable(t.String()),
						tknode: t.Nullable(t.String()), impactedSite: t.Nullable(t.String()), tscResult: t.Nullable(t.String()),
						tscResultCategory: t.Nullable(t.String()), sccResult: t.Nullable(t.String()), rca: t.Nullable(t.String()),
						rootCause: t.Nullable(t.String()), ctsCause: t.Nullable(t.String()), ctsResolution: t.Nullable(t.String()),
						solutionDescription: t.Nullable(t.String()), mycxResult: t.Nullable(t.String()), serviceCategory: t.Nullable(t.String()),
						serviceImpactGamas: t.Nullable(t.String()), workingHour: t.Nullable(t.String()), slgNcx: t.Nullable(t.String()),
						datek: t.Nullable(t.String()), dcType: t.Nullable(t.String()), oltHostname: t.Nullable(t.String()), gaul: t.Nullable(t.String())
					})),
					hasGamasRelation: t.Boolean(),
					operationalBucket: t.String(),
					jenisTiket1: t.Nullable(t.String()),
					jenisTiket2: t.Nullable(t.String()),
					customerType: t.Nullable(t.String()),
					classificationFlag: t.Nullable(t.String()),
					displayedMaxTtrAt: t.Nullable(t.String()),
					displayedMaxTtrSource: t.Nullable(t.String()),
					priorityCountdownAt: t.Nullable(t.String()),
						priorityCountdownState: countdownStateSchema,
					priorityCountdownNearThresholdMilliseconds: t.Nullable(t.Number()),
					compliance: complianceQuery,
					ttrComplianceStatus: t.Nullable(t.Union([t.Literal('comply'), t.Literal('not_comply')])),
					manjaTtrComplianceStatus: t.Nullable(t.Union([t.Literal('comply'), t.Literal('not_comply')])),
					qualityFlags: t.Array(t.String()),
					workzone: t.Object({
						code: t.String(), name: t.String(), serviceArea: t.String(),
						branch: t.String(), region: t.String(), area: t.String()
					})
				}),
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: authorizationDeniedResponse,
				404: t.Object({ error: t.Literal('ticket_not_found') }),
				503: t.Union([
					t.Object({ error: t.Literal('authorization_unavailable') }),
					t.Object({ error: t.Literal('ticket_data_unavailable') })
				]),
				422: invalidRequestResponse,
				500: internalErrorResponse
			}
		})
		.patch('/api/tickets/:incident/sqm-update', async ({ authorization, body, cookie, params, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			const csrfCookie = cookie[csrfCookieName]?.value;
			const security = validateMutationSecurity(request, typeof csrfCookie === 'string' ? csrfCookie : undefined, configuredAppOrigin());
			if (security !== 'allowed') {
				set.status = 403;
				return { error: security === 'origin_rejected' ? 'request_origin_rejected' as const : 'csrf_rejected' as const };
			}
			if (!authorization.permissions.has(TICKET_READ_PERMISSION)) {
				set.status = 403;
				return { error: 'forbidden' as const };
			}
			if (!database) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			const normalized = normalizeIncident(params.incident);
			const clearing = body.reasonCode === null && body.note === null;
			const reason = clearing ? null : formatSqmUpdateReason(body.reasonCode, body.note);
			if (!normalized.ok || (!clearing && reason === null)) {
				set.status = 400;
				return { error: 'invalid_request' as const, requestId: String(set.headers['x-request-id'] ?? randomUUID()) };
			}
			const requestId = set.headers['x-request-id'];
			const sessionToken = cookie[sessionCookieName]?.value;
			if (typeof sessionToken !== 'string') {
				set.status = 403;
				return { error: 'forbidden' as const };
			}
			const result = await setTicketSqmUpdateReason(database, authorization, normalized.incident, reason,
				typeof requestId === 'string' ? requestId : randomUUID(), hashSessionToken(sessionToken));
			if (result.kind === 'authorization_changed') {
				set.status = 403;
				return { error: 'forbidden' as const };
			}
			if (result.kind === 'not_found') {
				set.status = 404;
				return { error: 'ticket_not_found' as const };
			}
			if (result.kind === 'not_open') {
				set.status = 409;
				return { error: 'ticket_not_open' as const };
			}
			if (result.kind === 'not_eligible') {
				set.status = 409;
				return { error: 'ticket_not_sqm_update_eligible' as const };
			}
			return { operationalBucket: result.bucket, changed: result.kind === 'updated' };
		}, {
			params: t.Object({ incident: t.String({ minLength: 1, maxLength: 100, pattern: '^[A-Za-z0-9_-]+$' }) }),
			body: t.Object({
				reasonCode: t.Union([
					t.Literal('CABUT'), t.Literal('ISOLIR'), t.Literal('ALAMAT_TIDAK_DITEMUKAN'),
					t.Literal('PELANGGAN_TIDAK_MAU_DIKUNJUNGI'), t.Literal('LOKASI_KOSONG'), t.Literal('ONT_DIMATIKAN'), t.Null()
				]),
				note: t.Union([t.String({ minLength: 10, maxLength: 255 }), t.Null()])
			}),
			requirePermission: 'tickets.sqm_update',
			response: {
				200: t.Object({ operationalBucket: t.String(), changed: t.Boolean() }),
				400: invalidRequestResponse,
				401: t.Object({ error: t.Literal('unauthenticated') }),
				403: t.Union([authorizationDeniedResponse, t.Object({ error: t.Literal('request_origin_rejected') }), t.Object({ error: t.Literal('csrf_rejected') })]),
				404: t.Object({ error: t.Literal('ticket_not_found') }),
				409: t.Union([t.Object({ error: t.Literal('ticket_not_open') }), t.Object({ error: t.Literal('ticket_not_sqm_update_eligible') })]),
				503: t.Object({ error: t.Literal('ticket_data_unavailable') }),
				500: internalErrorResponse
			}
		});
}
