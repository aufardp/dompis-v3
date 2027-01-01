import { mttrCnopMonthBounds, mttrCnopVersion, normalizeTselCnopRules, tselCnopRuleLimit, tselCnopTermLimit } from '@dompis/contracts';
import { listCnopExclusionRevisions, matchCnopExclusionTerms, previewMttrCnopExclusions, publishCnopExclusionRules,
	readCnopExclusionRules, readCnopReportRevisions, readMttrCnopGroups, readMttrCnopTickets } from '@dompis/db';
import { Elysia, status, t } from 'elysia';
import { allowedPengawalanUrl, cnopIndicators, cnopMonth, jakartaDate, topicPhase, validPengawalanPath, validTopicDate, type TopicInput } from '@dompis/contracts';
import { canReadPemenangan, readPemenanganGeography, readPemenanganGroups, readPemenanganTickets, database, isPengawalanManager, listPengawalanAreas, listPengawalanTopics, readPengawalanCnop, savePengawalanTopic, type PemenanganGeographyFilter, type PemenanganReason } from '@dompis/db';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';

const uuid = t.String({ format: 'uuid' });
const pemenanganLevel = t.Union([t.Literal('area'), t.Literal('region'), t.Literal('branch'), t.Literal('service_area')]);
const pemenanganGeographyQuery = {
	regionIds: t.Optional(t.String({ maxLength: 5550 })),
	branchIds: t.Optional(t.String({ maxLength: 5550 })),
	serviceAreaIds: t.Optional(t.String({ maxLength: 5550 }))
};
const geographyId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function parsePemenanganGeography(query: { regionIds?: string; branchIds?: string; serviceAreaIds?: string }): PemenanganGeographyFilter | null {
	const filters: PemenanganGeographyFilter = {};
	let count = 0;
	for (const key of ['regionIds', 'branchIds', 'serviceAreaIds'] as const) {
		const raw = query[key];
		if (raw === undefined) continue;
		const ids = raw.split(',');
		count += ids.length;
		if (count > 150 || ids.some((id) => !geographyId.test(id))) return null;
		filters[key] = [...new Set(ids.map((id) => id.toLowerCase()))];
	}
	return filters;
}

const mttrCnopQuery = {
	month: t.String({ minLength: 7, maxLength: 7 }),
	level: t.Union([t.Literal('area'), t.Literal('region'), t.Literal('branch')]),
	regionIds: pemenanganGeographyQuery.regionIds,
	branchIds: pemenanganGeographyQuery.branchIds
};

function mttrCnopFilters(query: { month: string; regionIds?: string; branchIds?: string }, now: Date) {
	const bounds = mttrCnopMonthBounds(query.month);
	const geography = parsePemenanganGeography(query);
	if (!bounds || !geography || bounds.from > now) return null;
	return { ...bounds, ...geography };
}

const cursor = t.Object({ after: t.Optional(uuid) });
const csrfName = '__Host-dompis_csrf';
const csrfCookie = t.Cookie({ [csrfName]: t.Optional(t.String()) });
const fields = {
	title: t.String({ minLength: 1, maxLength: 120 }),
	summary: t.String({ maxLength: 500 }),
	areaId: uuid,
	startDate: t.String({ minLength: 10, maxLength: 10 }),
	endDate: t.String({ minLength: 10, maxLength: 10 }),
	destination: t.Union([t.Literal('cnop'), t.Literal('external')]),
	externalUrl: t.String({ maxLength: 500 }),
	internalPath: t.Optional(t.String({ maxLength: 500 }))
};
const version = t.Integer({ minimum: 1, maximum: 2147483647 });
const cnopRulesRoute = '/admin/pengawalan/cnop-exclusion-rules';
const cnopRulesInput = t.Array(t.Object({
	term: t.String({ minLength: 1, maxLength: tselCnopTermLimit }), enabled: t.Boolean()
}), { maxItems: tselCnopRuleLimit });
type Db = NonNullable<typeof database>;

function validatedValues(input: Omit<TopicInput, 'internalPath'> & { internalPath?: string }, allowed: readonly string[]) {
	const title = input.title.trim();
	if (!title || !validTopicDate(input.startDate) || !validTopicDate(input.endDate) || input.endDate < input.startDate) return null;
	const externalUrl = input.destination === 'external' ? allowedPengawalanUrl(input.externalUrl.trim(), allowed) : null;
	if (input.destination === 'external' && !externalUrl) return null;
	const internalPath = input.destination === 'cnop' ? input.internalPath?.trim() || null : null;
	if (internalPath && !validPengawalanPath(internalPath)) return null;
	return { ...input, title, summary: input.summary.trim(), externalUrl, internalPath };
}

function resultStatus(result: Awaited<ReturnType<typeof savePengawalanTopic>>) {
	if (result === 'saved') return { saved: true };
	const code = { conflict: 409, forbidden: 403, not_found: 404, invalid_area: 400, invalid_destination: 400 } as const;
	return status(code[result], { error: result });
}

export function createPengawalanRoutes(db: typeof database, origin: string | undefined, allowed: readonly string[]) {
	let previewRunning = false;
	let adminWindow = 0;
	let adminRequests = 0;
	function reserveCnopAdminRequest() {
		const now = Date.now();
		if (now >= adminWindow) {
			adminWindow = now + 60_000;
			adminRequests = 0;
		}
		return ++adminRequests <= 20;
	}
	async function list(db: Db, auth: Parameters<typeof listPengawalanTopics>[1], admin: boolean, after?: string) {
		const rows = await listPengawalanTopics(db, auth, admin, after);
		const today = jakartaDate();
		return {
			items: rows.slice(0, 20).map((topic) => ({
				...topic, phase: topicPhase(topic.startDate, topic.endDate, today),
				externalUrl: admin || !topic.externalUrl ? topic.externalUrl : allowedPengawalanUrl(topic.externalUrl, allowed)
			})),
			nextCursor: rows.length > 20 ? rows[19]?.id ?? null : null
		};
	}

	function mutationAllowed(request: Request, token: string | undefined) {
		return validateMutationSecurity(request, token, origin) === 'allowed';
	}
	function auditId(value: unknown) { return typeof value === 'string' ? value : 'unknown'; }

	return new Elysia({ name: 'dompis-pengawalan', prefix: '/api' })
		.use(createPermissionGuard(db))
		.get('/pengawalan/topics', ({ authorization, query }) => {
			if (!db) return status(503, { error: 'unavailable' });
			return list(db, authorization, false, query.after);
		}, { query: cursor, requirePermission: 'pengawalan.read' })
		.get('/pengawalan/pemenangan-balnus/organization', async ({ authorization }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!authorization.permissions.has('tickets.read')) return status(403, { error: 'forbidden' });
			const rows = await readPemenanganGeography(db, authorization);
			return rows.length ? { rows } : status(404, { error: 'not_found' });
		}, { requirePermission: 'pengawalan.read' })
		.get('/pengawalan/pemenangan-balnus', async ({ authorization, query }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!authorization.permissions.has('tickets.read')) return status(403, { error: 'forbidden' });
			const filters = parsePemenanganGeography(query);
			if (!filters) return status(400, { error: 'invalid_pemenangan_geography' });
			if (!(await canReadPemenangan(db, authorization))) return status(404, { error: 'not_found' });
			const asOf = new Date();
			const h1AsOf = new Date(`${jakartaDate(asOf)}T00:00:00+07:00`);
			return { rows: await readPemenanganGroups(db, authorization, query.level, filters, { asOf, h1AsOf }), asOf: asOf.toISOString(), h1AsOf: h1AsOf.toISOString() };
		}, { query: t.Object({ level: pemenanganLevel, ...pemenanganGeographyQuery }), requirePermission: 'pengawalan.read' })
		.get('/pengawalan/pemenangan-balnus/tickets', async ({ authorization, query }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!authorization.permissions.has('tickets.read')) return status(403, { error: 'forbidden' });
			if (query.day && (!validTopicDate(query.day) || !query.day.startsWith('2026-12-'))) return status(400, { error: 'invalid_day' });
			const geography = parsePemenanganGeography(query);
			if (!geography) return status(400, { error: 'invalid_pemenangan_geography' });
			if (!(await canReadPemenangan(db, authorization))) return status(404, { error: 'not_found' });
			const { level, unitId, metric, result, day, after, reason } = query;
			const asOf = query.asOf ? new Date(query.asOf) : new Date();
			if (!Number.isFinite(asOf.getTime()) || asOf.getTime() > Date.now()) return status(400, { error: 'invalid_snapshot' });
			const h1AsOf = new Date(`${jakartaDate(asOf)}T00:00:00+07:00`);
			const rows = await readPemenanganTickets(db, authorization, level, {
				...geography, unitId, metric, result, ...(day ? { day } : {}), ...(after ? { after } : {}),
				...(reason ? { reason: reason as PemenanganReason } : {}), asOf, h1AsOf
			});
			return { items: rows.slice(0, 50), nextCursor: rows.length > 50 ? rows[49]?.id ?? null : null };
		}, { query: t.Object({ level: pemenanganLevel, unitId: uuid, ...pemenanganGeographyQuery,
			metric: t.Union([t.Literal('all'), t.Literal('diamond'), t.Literal('platinum'), t.Literal('gold'), t.Literal('reguler'), t.Literal('manja')]),
			result: t.Union([t.Literal('comply_manja'), t.Literal('comply'), t.Literal('not_comply')]),
			reason: t.Optional(t.Union([t.Literal('osla'), t.Literal('gamas'), t.Literal('open_nwh'), t.Literal('open_wh'), t.Literal('unclassified')])),
			asOf: t.Optional(t.String({ maxLength: 40 })), day: t.Optional(t.String({ maxLength: 10 })), after: t.Optional(uuid) }), requirePermission: 'pengawalan.read' })
		.get('/pengawalan/pemenangan-balnus/mttr-cnop', async ({ authorization, query }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!authorization.permissions.has('tickets.read')) return status(403, { error: 'forbidden' });
			const filters = mttrCnopFilters(query, new Date());
			if (!filters) return status(400, { error: 'invalid_cnop_filters' });
			if (!(await canReadPemenangan(db, authorization))) return status(404, { error: 'not_found' });
			const isSuperadmin = authorization.roleCode === 'superadmin';
			const [config, revisions] = await Promise.all([readCnopExclusionRules(db), readCnopReportRevisions(db)]);
			if (!config || !revisions) return status(503, { error: 'cnop_rules_unavailable' });
			const asOf = new Date();
			const { rows, exclusions } = await readMttrCnopGroups(db, authorization, { ...filters, asOf, level: query.level }, config.rules);
			return { month: query.month, generatedAt: asOf.toISOString(), policyVersion: mttrCnopVersion,
				ruleRevision: config.revision, ticketRevision: revisions.ticketRevision, showCalculationGuide: isSuperadmin,
				rows, ...(isSuperadmin ? { exclusions } : {}) };
		}, { query: t.Object(mttrCnopQuery), requirePermission: 'pengawalan.read' })
		.get('/pengawalan/pemenangan-balnus/mttr-cnop/revisions', async ({ authorization }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!authorization.permissions.has('tickets.read')) return status(403, { error: 'forbidden' });
			return await readCnopReportRevisions(db) ?? status(503, { error: 'cnop_rules_unavailable' });
		}, { requirePermission: 'pengawalan.read' })
		.get('/pengawalan/pemenangan-balnus/mttr-cnop/tickets', async ({ authorization, query }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!authorization.permissions.has('tickets.read') || (query.result === 'excluded' && authorization.roleCode !== 'superadmin')) {
				return status(403, { error: 'forbidden' });
			}
			const now = new Date();
			const asOf = new Date(query.asOf);
			const filters = mttrCnopFilters(query, now);
			const { level, unitId, metric, result, after } = query;
			const invalidCombination = metric === 'unclassified' ? result !== 'unassessable'
				: metric === 'all_classified' && result !== 'unassessable' && result !== 'excluded';
			if (!filters || !Number.isFinite(asOf.getTime()) || asOf > now || asOf < filters.from ||
				invalidCombination) {
				return status(400, { error: 'invalid_cnop_filters' });
			}
			if (!(await canReadPemenangan(db, authorization))) return status(404, { error: 'not_found' });
			const config = await readCnopExclusionRules(db);
			if (!config) return status(503, { error: 'cnop_rules_unavailable' });
			if (query.ruleRevision !== config.revision) return status(409, { error: 'cnop_rules_changed' });
			const rows = await readMttrCnopTickets(db, authorization, { ...filters, level, unitId, metric, result, asOf,
				...(after ? { after } : {}) }, config.rules);
			return { items: rows.slice(0, 50), nextCursor: rows.length > 50 ? rows[49]?.id ?? null : null };
		}, { query: t.Object({ ...mttrCnopQuery, unitId: uuid, after: t.Optional(uuid), asOf: t.String({ maxLength: 40 }),
			ruleRevision: t.Optional(t.Numeric({ minimum: 1, maximum: 2147483647 })),
			metric: t.Union([t.Literal('low'), t.Literal('minor'), t.Literal('major'), t.Literal('critical'), t.Literal('premium'), t.Literal('cnq'),
				t.Literal('unclassified'), t.Literal('all_classified')]),
			result: t.Union([t.Literal('comply'), t.Literal('not_comply'), t.Literal('unassessable'), t.Literal('excluded')]) }),
			requirePermission: 'pengawalan.read' })
		.get('/pengawalan/topics/:slug/cnop', async ({ authorization, params, query }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!authorization.permissions.has('tickets.read')) return status(403, { error: 'forbidden' });
			const data = await readPengawalanCnop(db, authorization, params.slug);
			if (!data) return status(404, { error: 'not_found' });
			const today = jakartaDate();
			const month = cnopMonth(data.topic.startDate, data.topic.endDate, today, query.month);
			if (!month) return status(400, { error: 'invalid_month' });
			const { id, title, areaName, startDate, endDate } = data.topic;
			return {
				topic: { id, title, areaName, startDate, endDate }, month, currentMonth: today.slice(0, 7),
				hierarchy: data.hierarchy, indicators: cnopIndicators.map((indicator) => ({ ...indicator, status: 'unavailable' as const }))
			};
		}, { params: t.Object({ slug: t.String({ pattern: '^[a-z0-9-]{1,100}$' }) }), query: t.Object({ month: t.Optional(t.String({ maxLength: 7 })) }), requirePermission: 'pengawalan.read' })
		.get(cnopRulesRoute, async ({ authorization, query }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!(await isPengawalanManager(db, authorization.userId))) return status(403, { error: 'forbidden' });
			const active = await readCnopExclusionRules(db);
			if (!active) return status(503, { error: 'cnop_rules_unavailable' });
			const history = await listCnopExclusionRevisions(db, query.before);
			return { active, history: history.slice(0, 20), nextBefore: history.length > 20 ? history[19]?.revision ?? null : null };
		}, { query: t.Object({ before: t.Optional(t.Numeric({ minimum: 1, maximum: 2147483647 })) }), requirePermission: 'pengawalan.manage' })
		.post(`${cnopRulesRoute}/preview`, async ({ authorization, request, cookie, body }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!mutationAllowed(request, cookie[csrfName]?.value) || !(await isPengawalanManager(db, authorization.userId))) {
				return status(403, { error: 'forbidden' });
			}
			const rules = normalizeTselCnopRules(body.rules);
			if (!rules) return status(400, { error: 'invalid_cnop_rules' });
			if (previewRunning || !reserveCnopAdminRequest()) return status(429, { error: 'cnop_rules_busy' });
			const active = await readCnopExclusionRules(db);
			if (!active) return status(503, { error: 'cnop_rules_unavailable' });
			if (active.revision !== body.expectedRevision) return status(409, { error: 'cnop_rules_changed' });
			if (body.kind === 'sample') return { reasons: await matchCnopExclusionTerms(db, body.domain, rules) };
			if (!authorization.permissions.has('tickets.read')) return status(403, { error: 'forbidden' });
			const asOf = new Date();
			const filters = mttrCnopFilters(body, asOf);
			if (!filters) return status(400, { error: 'invalid_cnop_filters' });
			if (previewRunning) return status(429, { error: 'cnop_rules_busy' });
			previewRunning = true;
			try {
				const impact = await previewMttrCnopExclusions(db, authorization, { ...filters, asOf, level: 'branch' },
					active.rules, rules);
				return { impact, ruleRevision: active.revision };
			} finally {
				previewRunning = false;
			}
		}, { body: t.Union([
			t.Object({ kind: t.Literal('sample'), domain: t.String({ maxLength: 512 }), expectedRevision: version, rules: cnopRulesInput }),
			t.Object({ kind: t.Literal('impact'), month: mttrCnopQuery.month, regionIds: mttrCnopQuery.regionIds,
				branchIds: mttrCnopQuery.branchIds, expectedRevision: version, rules: cnopRulesInput })
		]), cookie: csrfCookie, requirePermission: 'pengawalan.manage' })
		.post(cnopRulesRoute, async ({ authorization, request, cookie, body, set }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!mutationAllowed(request, cookie[csrfName]?.value) || !(await isPengawalanManager(db, authorization.userId))) {
				return status(403, { error: 'forbidden' });
			}
			const rules = normalizeTselCnopRules(body.rules);
			if (!rules || (!rules.some(({ enabled }) => enabled) && !body.confirmEmpty)) return status(400, { error: 'invalid_cnop_rules' });
			if (!reserveCnopAdminRequest()) return status(429, { error: 'cnop_rules_busy' });
			const saved = await publishCnopExclusionRules(db, { actorId: authorization.userId,
				expectedRevision: body.expectedRevision, rules, currentPassword: body.currentPassword, requestId: auditId(set.headers['x-request-id']) });
			if (typeof saved !== 'string') return { active: saved };
			if (saved === 'conflict') return status(409, { error: 'cnop_rules_changed' });
			if (saved === 'unavailable') return status(503, { error: 'cnop_rules_unavailable' });
			return status(403, { error: saved });
		}, { body: t.Object({ rules: cnopRulesInput, expectedRevision: version, confirmEmpty: t.Boolean(),
			currentPassword: t.String({ minLength: 1, maxLength: 1024 }) }), cookie: csrfCookie, requirePermission: 'pengawalan.manage' })
		.get('/admin/pengawalan/topics', async ({ authorization, query }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!(await isPengawalanManager(db, authorization.userId))) return status(403, { error: 'forbidden' });
			return { ...await list(db, authorization, true, query.after), areas: await listPengawalanAreas(db),
				...(Bun.env.PENGAWALAN_IOFN_ENABLED === 'true' ? { iofnEnabled: true } : {}) };
		}, { query: cursor, requirePermission: 'pengawalan.manage' })
		.post('/admin/pengawalan/topics', async ({ authorization, request, cookie, body, set }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!mutationAllowed(request, cookie[csrfName]?.value)) return status(403, { error: 'forbidden' });
			const { requestId, ...input } = body;
			const values = validatedValues(input, allowed);
			if (!values) return status(400, { error: 'invalid_topic' });
			return resultStatus(await savePengawalanTopic(db, authorization.userId, auditId(set.headers['x-request-id']), { kind: 'create', id: requestId, values }, allowed));
		}, { body: t.Object({ ...fields, requestId: uuid }), cookie: csrfCookie, requirePermission: 'pengawalan.manage' })
		.patch('/admin/pengawalan/topics/:id', async ({ authorization, request, cookie, params, body, set }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!mutationAllowed(request, cookie[csrfName]?.value)) return status(403, { error: 'forbidden' });
			const { expectedVersion, ...input } = body;
			const values = validatedValues(input, allowed);
			if (!values) return status(400, { error: 'invalid_topic' });
			return resultStatus(await savePengawalanTopic(db, authorization.userId, auditId(set.headers['x-request-id']),
				{ kind: 'edit', id: params.id, version: expectedVersion, values }, allowed));
		}, { params: t.Object({ id: uuid }), body: t.Object({ ...fields, expectedVersion: version }), cookie: csrfCookie, requirePermission: 'pengawalan.manage' })
		.post('/admin/pengawalan/topics/:id/:action', async ({ authorization, request, cookie, params, body, set }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!mutationAllowed(request, cookie[csrfName]?.value)) return status(403, { error: 'forbidden' });
			return resultStatus(await savePengawalanTopic(db, authorization.userId, auditId(set.headers['x-request-id']),
				{ kind: params.action, id: params.id, version: body.expectedVersion }, allowed));
		}, { params: t.Object({ id: uuid, action: t.Union([t.Literal('publish'), t.Literal('archive')]) }),
			body: t.Object({ expectedVersion: version }), cookie: csrfCookie, requirePermission: 'pengawalan.manage' });
}
