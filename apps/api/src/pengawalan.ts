import { Elysia, status, t } from 'elysia';
import { allowedPengawalanUrl, cnopIndicators, cnopMonth, jakartaDate, topicPhase, validPengawalanPath, validTopicDate, type TopicInput } from '@dompis/contracts';
import { database, isPengawalanManager, listPengawalanAreas, listPengawalanTopics, readPengawalanCnop, savePengawalanTopic } from '@dompis/db';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';

const uuid = t.String({ format: 'uuid' });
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
		.get('/admin/pengawalan/topics', async ({ authorization, query }) => {
			if (!db) return status(503, { error: 'unavailable' });
			if (!(await isPengawalanManager(db, authorization.userId))) return status(403, { error: 'forbidden' });
			return { ...await list(db, authorization, true, query.after), areas: await listPengawalanAreas(db) };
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
