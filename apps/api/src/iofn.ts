import { iofnCatalog, iofnGroups, iofnLevels, iofnWhfVersion, iofnWhfViews, jakartaDate, mttrCnopMonthBounds, mttrCnopVersion, normalizeIofnTargets, whfSegments,
	type IofnGroup, type IofnLevel, type IofnLocation, type IofnReport, type IofnWhfView } from '@dompis/contracts';
import { database, iofnMeasures, isPengawalanManager, limitedWhfCounts, listIofnTargetRevisions, publishIofnTargets, readCnopExclusionRules,
	readCnopReportRevisions, readIofnCnopCounts, readIofnCnopTickets, readIofnLocation, readIofnTargets, readIofnUnits, readIofnWhfCounts, readIofnEntCounts, readIofnFixedTickets,
	readPreviousIofnReal, compareIofnReal,
	type AuthorizationContext } from '@dompis/db';
import { sql } from 'drizzle-orm';
import { Elysia, status, t } from 'elysia';
import { validateMutationSecurity } from './auth';
import { safePostgresCode } from './nossa-full-open-recovery';
import { createPermissionGuard } from './permission-guard';

type Db = NonNullable<typeof database>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
const base = '/pengawalan/iofn';
const admin = '/admin/pengawalan/iofn-targets';
const uuid = t.String({ format: 'uuid' });
const level = t.Union(iofnLevels.map((value) => t.Literal(value)));
const groupLiterals = (Object.keys(iofnGroups) as IofnGroup[]).map((value) => t.Literal(value));
const group = t.Union(groupLiterals);
const breakdownGroup = t.Union([...groupLiterals, t.Literal('all')]);
const whfView = t.Optional(t.Union([t.Literal('ttr'), t.Literal('assurance'), t.Literal('availability')]));
const locationQuery = { level: t.Optional(level), unitId: t.Optional(uuid) };
const monthInput = t.String({ pattern: '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$' });
const reportQuery = { ...locationQuery, month: monthInput };
const revision = t.Numeric({ minimum: 1, maximum: 2147483647, multipleOf: 1 });
const targets = t.Array(t.Object({ pi: t.Integer({ minimum: 1, maximum: 24 }),
	lower: t.Integer({ minimum: 0, maximum: 10000 }), upper: t.Nullable(t.Integer({ minimum: 0, maximum: 10000 })) }),
	{ minItems: 24, maxItems: 24 });
const csrfName = '__Host-dompis_csrf';
const cookies = t.Cookie({ [csrfName]: t.Optional(t.String()) });
const readPermission = { requirePermission: 'pengawalan.read' } as const;
const managePermission = { requirePermission: 'pengawalan.manage' } as const;
const noCache = { 'cache-control': 'no-store' };
const unavailable = () => status(503, { error: 'iofn_unavailable' });
const invalid = () => status(400, { error: 'invalid_iofn_filters' });
const missing = () => status(404, { error: 'not_found' });
const forbidden = () => status(403, { error: 'forbidden' });
const fixedQueryConcurrency = 2;
let activeFixedQueries = 0;

function locationOf(query: { level?: IofnLevel; unitId?: string }): IofnLocation | undefined | null {
	if (!query.level && !query.unitId) return undefined;
	return query.level && query.unitId ? { level: query.level, id: query.unitId } : null;
}

function reportFilters(query: { month: string; level?: IofnLevel; unitId?: string }, asOf: Date) {
	const bounds = mttrCnopMonthBounds(query.month);
	const location = locationOf(query);
	return !bounds || bounds.from > asOf || location === null ? null : { ...bounds, location, asOf };
}

function readSnapshot<T>(db: Db, run: (tx: Tx) => Promise<T>) {
	return db.transaction(async (tx) => {
		await tx.execute(sql`SET LOCAL statement_timeout = '6s'`);
		return run(tx);
	}, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

async function readFixedWithinBudget<T>(tx: Tx, auth: AuthorizationContext, filters: Parameters<typeof readIofnWhfCounts>[2],
	read: (tx: Tx, auth: AuthorizationContext, filters: Parameters<typeof readIofnWhfCounts>[2]) => Promise<(id: string | null) => T>) {
	if (activeFixedQueries >= fixedQueryConcurrency) return () => limitedWhfCounts;
	activeFixedQueries++;
	try {
		return await tx.transaction(async (savepoint) => {
			await savepoint.execute(sql`SET LOCAL statement_timeout = '4s'`);
			return read(savepoint, auth, filters);
		});
	} catch (error) {
		if (safePostgresCode(error) === '57014') return () => limitedWhfCounts;
		throw error;
	} finally {
		activeFixedQueries--;
	}
}

async function readWhfWithinBudget(tx: Tx, auth: AuthorizationContext, filters: Parameters<typeof readIofnWhfCounts>[2]) {
	if (filters.pis) return readFixedWithinBudget(tx, auth, filters, readIofnWhfCounts);
	const ttr = await readFixedWithinBudget(tx, auth, { ...filters, pis: iofnWhfViews.ttr.pis }, readIofnWhfCounts);
	const assurance = await readFixedWithinBudget(tx, auth, { ...filters, pis: iofnWhfViews.assurance.pis }, readIofnWhfCounts);
	return (id: string | null) => {
		const ttrCounts = ttr(id);
		const repeatCounts = assurance(id);
		return { limited: false, ttrLimited: ttrCounts.limited,
			repeatLimited: repeatCounts.limited || repeatCounts.repeatLimited,
			repeat: repeatCounts.repeat, segments: ttrCounts.segments };
	};
}

async function readInputs(db: Pick<Db, 'select'>, month: string) {
	const rules = await readCnopExclusionRules(db);
	const stats = await readCnopReportRevisions(db);
	const target = await readIofnTargets(db, { month });
	return rules && stats && target ? { rules, stats, target } : null;
}

export function createIofnRoutes(db: typeof database, origin: string | undefined, enabled = Bun.env.PENGAWALAN_IOFN_ENABLED === 'true') {
	let previewBusy = false;
	let windowEnds = 0;
	let adminRequests = 0;
	function takeAdminSlot() {
		const now = Date.now();
		if (now >= windowEnds) { windowEnds = now + 60_000; adminRequests = 0; }
		if (adminRequests >= 20) return false;
		adminRequests++;
		return true;
	}
	const busy = () => status(429, { error: 'iofn_busy' });
	const conflict = () => status(409, { error: 'iofn_revision_changed' });

	async function readReport(db: Db, auth: AuthorizationContext & { roleCode: string }, month: string,
		filters: NonNullable<ReturnType<typeof reportFilters>>, selectedGroup?: IofnGroup, selectedWhfView?: IofnWhfView) {
		return readSnapshot(db, async (tx) => {
			const location = filters.location ? await readIofnLocation(tx, auth, filters.location) : null;
			if (filters.location && !location) return missing();
			const input = await readInputs(tx, month);
			if (!input) return unavailable();
			const pis: readonly number[] | undefined = selectedWhfView ? iofnWhfViews[selectedWhfView].pis : undefined;
			const rows = selectedWhfView || selectedGroup === 'ENT' ? [] : await readIofnCnopCounts(tx, auth, filters, input.rules.rules);
			const whf = (!selectedGroup || selectedGroup === 'WHF') && selectedWhfView !== 'availability'
				? (await readWhfWithinBudget(tx, auth, { ...filters, pis }))(null) : undefined;
			const ent = !selectedGroup || selectedGroup === 'ENT'
				? (await readFixedWithinBudget(tx, auth, filters, readIofnEntCounts))(null) : undefined;
			const indicators = iofnMeasures(input.target.targets, rows, auth.roleCode === 'superadmin', undefined, whf, ent)
				.filter(({ pi }) => !pis || pis.includes(pi));
			const prior = !selectedGroup && location
				? (await readPreviousIofnReal(tx, auth, month, location.level, [location.id], filters.asOf)).get(location.id) : undefined;
			return {
				month, asOf: filters.asOf.toISOString(), ticketRevision: input.stats.ticketRevision, policyVersion: mttrCnopVersion,
				ruleRevision: input.rules.revision, targetRevision: input.target.revision, targets: input.target.targets, location,
				...(whf ? { whfPolicyVersion: iofnWhfVersion } : {}),
				indicators, ...(prior ? { trends: compareIofnReal(indicators, prior.values, prior.ruleRevision === input.rules.revision, auth.globalScope) } : {})
			} satisfies IofnReport;
		});
	}

	return new Elysia({ name: 'dompis-iofn', prefix: '/api' })
		.use(createPermissionGuard(db))
		.onBeforeHandle(({ set }) => { Object.assign(set.headers, noCache); })
		.get(`${base}/availability`, ({ authorization }) => ({
			enabled: enabled && authorization.permissions.has('tickets.read')
		}), readPermission)
		.get(`${base}/summary`, ({ authorization, query }) => {
			if (!enabled) return missing();
			if (!authorization.permissions.has('tickets.read')) return forbidden();
			if (!db) return unavailable();
			const filters = reportFilters(query, new Date());
			if (!filters || (query.whfView && query.group !== 'WHF')) return invalid();
			return readReport(db, authorization, query.month, filters, query.group, query.whfView);
		}, { ...readPermission, query: t.Object({ ...reportQuery, group: t.Optional(group), whfView }) })
		.get(`${base}/organization`, async ({ authorization, query }) => {
			if (!enabled) return missing();
			if (!authorization.permissions.has('tickets.read')) return forbidden();
			if (!db) return unavailable();
			const location = locationOf(query);
			if (location === null) return invalid();
			return readSnapshot(db, async (tx) => {
				if (location && !await readIofnLocation(tx, authorization, location)) return missing();
				return readIofnUnits(tx, authorization, location, query.after);
			});
		}, { ...readPermission, query: t.Object({ ...locationQuery, after: t.Optional(uuid) }) })
		.get(`${base}/groups/:group`, ({ authorization, query, params }) => {
			if (!enabled) return missing();
			if (!authorization.permissions.has('tickets.read')) return forbidden();
			if (!db) return unavailable();
			const filters = reportFilters(query, new Date());
			const all = params.group === 'all';
			const metric = query.pi === undefined ? undefined : iofnCatalog.find(({ pi, group }) => pi === query.pi && group === params.group);
			if (!filters || (query.pi !== undefined && !metric)) return invalid();
			if (query.whfView && (params.group !== 'WHF' || metric)) return invalid();
			const pis: readonly number[] | undefined = query.whfView ? iofnWhfViews[query.whfView].pis : metric ? [metric.pi] : undefined;
			if (query.groupBy && filters.location && iofnLevels.indexOf(query.groupBy) <= iofnLevels.indexOf(filters.location.level)) return invalid();
			return readSnapshot(db, async (tx) => {
				const location = filters.location ? await readIofnLocation(tx, authorization, filters.location) : null;
				if (filters.location && !location) return missing();
				const config = await readIofnTargets(tx, { month: query.month });
				if (!config) return unavailable();
				const groupBy = query.groupBy ?? (all && !filters.location ? 'branch' : undefined);
				const units = await readIofnUnits(tx, authorization, filters.location, query.after, groupBy);
				const unitLevel = units.items[0]?.level;
				const needsCounts = unitLevel && (all || params.group === 'WHM') && (!metric || metric.metric);
				const needsWhf = unitLevel && (all || params.group === 'WHF') && metric?.pi !== 2 && query.whfView !== 'availability';
				const needsEnt = unitLevel && (all || params.group === 'ENT');
				const rules = needsCounts ? await readCnopExclusionRules(tx) : null;
				const needsSnapshot = needsCounts || needsWhf || needsEnt || all;
				const versions = needsSnapshot ? await readCnopReportRevisions(tx) : null;
				if ((needsCounts && !rules) || (needsSnapshot && !versions)) return unavailable();
				const counts = unitLevel && rules ? await readIofnCnopCounts(tx, authorization, {
					...filters, level: unitLevel, unitIds: units.items.map(({ id }) => id), reportMetric: metric?.metric
				}, rules.rules) : [];
				const whf = needsWhf
					? await readWhfWithinBudget(tx, authorization, { ...filters, level: unitLevel,
						unitIds: units.items.map(({ id }) => id), pis }) : undefined;
				const ent = needsEnt
					? await readFixedWithinBudget(tx, authorization, { ...filters, level: unitLevel,
						unitIds: units.items.map(({ id }) => id), pis }, readIofnEntCounts) : undefined;
				const byUnit = new Map<string, (typeof counts)[number][]>();
				for (const row of counts) {
					if (!row.unitId) continue;
					const unitCounts = byUnit.get(row.unitId);
					if (unitCounts) unitCounts.push(row);
					else byUnit.set(row.unitId, [row]);
				}
				const ids = new Set(iofnCatalog.filter(({ group, pi }) => (all || group === params.group) && (!pis || pis.includes(pi))).map(({ pi }) => pi));
				const asOf = filters.asOf.toISOString();
				const prior = all && unitLevel
					? await readPreviousIofnReal(tx, authorization, query.month, unitLevel, units.items.map(({ id }) => id), filters.asOf) : undefined;
				return { nextCursor: units.nextCursor, targetRevision: config.revision,
					...(all ? { overview: { month: query.month, location, targets: config.targets,
						policyVersion: mttrCnopVersion, whfPolicyVersion: iofnWhfVersion } } : {}),
					...(versions ? { snapshot: { ...versions, asOf } } : {}), items: units.items.map((unit) => {
						const indicators = iofnMeasures(config.targets, byUnit.get(unit.id) ?? [], authorization.roleCode === 'superadmin', metric?.metric, whf?.(unit.id), ent?.(unit.id))
							.filter(({ pi }) => ids.has(pi));
						const baseline = prior?.get(unit.id);
						return { ...unit, indicators, ...(baseline ? {
							trends: compareIofnReal(indicators, baseline.values, baseline.ruleRevision === versions?.ruleRevision, authorization.globalScope)
						} : {}) };
					}) };
			});
		}, { ...readPermission, params: t.Object({ group: breakdownGroup }), query: t.Object({ ...reportQuery, after: t.Optional(uuid), groupBy: t.Optional(level), whfView,
			pi: t.Optional(t.Numeric({ minimum: 1, maximum: 24, multipleOf: 1 })) }) })
		.get(`${base}/metrics/:pi/details`, async ({ authorization, params, query, set }) => {
			if (!enabled) return missing();
			if (!authorization.permissions.has('tickets.read') || (query.result === 'excluded' && authorization.roleCode !== 'superadmin')) return forbidden();
			if (!db) return unavailable();
			// Bun route params can be non-configurable; coerce only after string validation.
			const pi = Number(params.pi);
			const metric = iofnCatalog.find((indicator) => indicator.pi === pi)?.metric;
			const fixedGroup = [3, 4, 5].includes(pi) ? 'WHF' : [7, 9, 10, 11].includes(pi) ? 'ENT' : null;
			if (!metric && !fixedGroup) return missing();
			const result = query.result;
			const segment = query.segment;
			const fixedResult = result === 'comply' || result === 'not_comply' ? result : null;
			if (fixedGroup === 'WHF') {
				if (!segment || !Object.hasOwn(whfSegments, segment) || whfSegments[segment as keyof typeof whfSegments].pi !== pi) return invalid();
			} else if (segment) return invalid();
			if (fixedGroup && !fixedResult) return invalid();
			const asOf = new Date(query.asOf);
			const filters = reportFilters(query, asOf);
			if (!filters || !Number.isFinite(asOf.getTime()) || asOf > new Date()) return invalid();
			let stage: 'snapshot' | 'scope' | 'revisions' | 'tickets' = 'snapshot';
			try {
				return await readSnapshot(db, async (tx) => {
					stage = 'scope';
					if (filters.location && !await readIofnLocation(tx, authorization, filters.location)) return missing();
					stage = 'revisions';
					const input = await readInputs(tx, query.month);
					if (!input) return unavailable();
					if (query.ruleRevision !== input.rules.revision || query.ticketRevision !== input.stats.ticketRevision ||
						query.targetRevision !== input.target.revision) return conflict();
					stage = 'tickets';
					let rows;
					if (fixedGroup && fixedResult) {
						const detail = await readIofnFixedTickets(tx, authorization, filters, fixedGroup, {
							pi, result: fixedResult, segment, after: query.after
						});
						if (detail.limited) return unavailable();
						rows = detail.items;
					} else if (metric) {
						rows = await readIofnCnopTickets(tx, authorization, {
							...filters, metric, result, ...(query.after ? { after: query.after } : {})
						}, input.rules.rules);
					} else return invalid();
					return { items: rows.slice(0, 50), nextCursor: rows.length > 50 ? rows[49]?.id ?? null : null };
				});
			} catch (error) {
				const postgresCode = safePostgresCode(error);
				console.error({
					event: 'iofn_details_failed',
					requestId: set.headers['x-request-id'],
					pi,
					stage,
					postgresCode
				});
				if (postgresCode === '57014') return unavailable();
				throw error;
			}
		}, { ...readPermission, params: t.Object({ pi: t.String({ pattern: '^(?:[1-9]|1[0-9]|2[0-4])$' }) }),
			query: t.Object({ ...reportQuery, asOf: t.String({ maxLength: 40 }), after: t.Optional(uuid), ruleRevision: revision,
				segment: t.Optional(t.String({ pattern: '^[a-z]+$', maxLength: 16 })),
				targetRevision: revision, ticketRevision: t.Numeric({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1 }),
				result: t.Union([t.Literal('comply'), t.Literal('not_comply'), t.Literal('unassessable'), t.Literal('excluded')]) }) })
		.get(admin, async ({ authorization, query }) => {
			if (!enabled) return missing();
			if (!db) return unavailable();
			if (!(await isPengawalanManager(db, authorization.userId))) return forbidden();
			const config = await readIofnTargets(db, query);
			return config ? { config } : query.revision ? missing() : unavailable();
		}, { ...managePermission, query: t.Object({ month: t.Optional(monthInput), revision: t.Optional(revision) }) })
		.get(`${admin}/history`, async ({ authorization, query }) => {
			if (!enabled) return missing();
			if (!db) return unavailable();
			if (!(await isPengawalanManager(db, authorization.userId))) return forbidden();
			return listIofnTargetRevisions(db, query.before);
		}, { ...managePermission, query: t.Object({ before: t.Optional(revision) }) })
		.post(`${admin}/preview`, async ({ authorization, request, cookie, body }) => {
			if (!enabled) return missing();
			if (!db) return unavailable();
			if (validateMutationSecurity(request, cookie[csrfName]?.value, origin) !== 'allowed' ||
				!authorization.permissions.has('tickets.read') || !(await isPengawalanManager(db, authorization.userId))) return forbidden();
			const draft = normalizeIofnTargets(body.targets);
			const currentMonth = jakartaDate().slice(0, 7);
			const filters = reportFilters(body, new Date());
			if (!draft || !filters || body.effectiveMonth < currentMonth || !mttrCnopMonthBounds(body.effectiveMonth)) return invalid();
			if (previewBusy || !takeAdminSlot()) return busy();
			previewBusy = true;
			try {
				return await readSnapshot(db, async (tx) => {
					const latest = await readIofnTargets(tx);
					const previous = await readIofnTargets(tx, { month: body.effectiveMonth });
					const rules = await readCnopExclusionRules(tx);
					if (!latest || !previous || !rules) return unavailable();
					if (latest.revision !== body.expectedRevision) return conflict();
					if (filters.location && !await readIofnLocation(tx, authorization, filters.location)) return missing();
					const counts = await readIofnCnopCounts(tx, authorization, filters, rules.rules);
					const whf = (await readWhfWithinBudget(tx, authorization, filters))(null);
					const ent = (await readFixedWithinBudget(tx, authorization, filters, readIofnEntCounts))(null);
					return { previous: previous.targets, before: iofnMeasures(previous.targets, counts, true, undefined, whf, ent),
						after: iofnMeasures(draft, counts, true, undefined, whf, ent), month: body.month };
				});
			} finally { previewBusy = false; }
		}, { ...managePermission, cookie: cookies, body: t.Object({ ...reportQuery, effectiveMonth: monthInput, expectedRevision: revision, targets }) })
		.post(admin, async ({ authorization, request, cookie, body, set }) => {
			if (!enabled) return missing();
			if (!db) return unavailable();
			if (validateMutationSecurity(request, cookie[csrfName]?.value, origin) !== 'allowed' ||
				!(await isPengawalanManager(db, authorization.userId))) return forbidden();
			if (!takeAdminSlot()) return busy();
			const requestId = set.headers['x-request-id'];
			const saved = await publishIofnTargets(db, { ...body, actorId: authorization.userId,
				requestId: typeof requestId === 'string' ? requestId : 'unknown' });
			if (typeof saved !== 'string') return { config: saved };
			if (saved === 'invalid') return status(400, { error: 'invalid_iofn_targets' });
			if (saved === 'conflict') return conflict();
			if (saved === 'unavailable') return unavailable();
			return status(403, { error: saved });
		}, { ...managePermission, cookie: cookies, body: t.Object({ effectiveMonth: monthInput,
			expectedRevision: revision, targets, currentPassword: t.String({ minLength: 1, maxLength: 1024 }) }) });
}
