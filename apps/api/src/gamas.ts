import { createHash } from 'node:crypto';
import { Elysia, status, t } from 'elysia';
import { database, listScopedSemestaOrganizationOptions, readGamasChildren, readGamasDashboard, readGamasGroupDetail, type GamasFilters } from '@dompis/db';
import { createPermissionGuard } from './permission-guard';
import { resolveSemestaDateRange, resolveSemestaWindow } from './report-time';

const uuid = t.String({ format: 'uuid' });
const geographyLevel = t.Union([t.Literal('region'), t.Literal('branch'), t.Literal('service_area'), t.Literal('workzone')]);
const filterFields = {
	view: t.Optional(t.Union([t.Literal('active'), t.Literal('history'), t.Literal('review')])),
	from: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
	to: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
	incident: t.Optional(t.String({ pattern: '^[A-Z0-9_-]{1,100}$' })),
	kind: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
	lifecycle: t.Optional(t.Union([t.Literal('open'), t.Literal('closed'), t.Literal('unknown')])),
	reviewReason: t.Optional(t.Union([t.Literal('parent_unavailable'), t.Literal('parent_status_unknown'),
		t.Literal('closed_with_active_children')])),
	level: t.Optional(geographyLevel),
	granularity: t.Optional(t.Union([t.Literal('day'), t.Literal('week')])),
	region: t.Optional(uuid),
	branch: t.Optional(uuid),
	service_area: t.Optional(uuid),
	workzone: t.Optional(uuid),
	sort: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest')]))
};
const querySchema = t.Object({ ...filterFields, after: t.Optional(uuid) });
const dashboardQuery = t.Object({ ...filterFields, after: t.Optional(t.String({ pattern: '^[0-9a-f-]{36}\\.[0-9a-f]{24}$' })) });

function resolveFilters(query: typeof querySchema.static): GamasFilters | null {
	try {
		if (Boolean(query.from) !== Boolean(query.to)) return null;
		const bounds = query.from && query.to
			? resolveSemestaDateRange(query.from, query.to)
			: resolveSemestaWindow('30d', undefined, undefined);
		if (!bounds.from || !bounds.before || bounds.before.getTime() - bounds.from.getTime() > 90 * 86_400_000) return null;
		return { ...query, view: query.view ?? 'active', level: query.level ?? 'region',
			granularity: query.granularity ?? 'day', from: bounds.from, before: bounds.before };
	} catch {
		return null;
	}
}

export function createGamasRoutes(db: typeof database) {
	return new Elysia({ name: 'dompis-gamas', prefix: '/api/gamas' })
		.use(createPermissionGuard(db))
		.get('/dashboard', async ({ query, authorization, set }) => {
			if (!db) return status(503, { error: 'gamas_unavailable' });
			const filters = resolveFilters(query);
			if (!filters) return status(400, { error: 'invalid_gamas_period' });
			set.headers['cache-control'] = 'private, no-store';
			const { after, ...selection } = query;
			const fingerprint = createHash('sha256').update(JSON.stringify(
				Object.entries(selection).filter(([, value]) => value !== undefined).sort(([left], [right]) => left.localeCompare(right))
			)).digest('hex').slice(0, 24);
			const [anchor, bound] = after?.split('.') ?? [];
			if (anchor && (bound !== fingerprint || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(anchor))) {
				return status(409, { error: 'gamas_cursor_expired' });
			}
			const result = await readGamasDashboard(db, authorization, filters, anchor);
			if (result.cursorExpired) return status(409, { error: 'gamas_cursor_expired' });
			return { ...result, next: result.next ? `${result.next}.${fingerprint}` : null };
		}, { query: dashboardQuery, requirePermission: 'tickets.read' })
		.get('/organization', async ({ query, authorization }) => {
			if (!db) return status(503, { error: 'gamas_unavailable' });
			const result = await listScopedSemestaOrganizationOptions(db, authorization, query.level, undefined, query.after, 50);
			return { options: result.options.map(({ id, name }) => ({ id, name })), next: result.nextCursor };
		}, { query: t.Object({ level: geographyLevel, after: t.Optional(uuid) }), requirePermission: 'tickets.read' })
		.get('/groups/:anchorId', async ({ query, params, authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!db) return status(503, { error: 'gamas_unavailable' });
			const filters = resolveFilters(query);
			if (!filters) return status(400, { error: 'invalid_gamas_period' });
			return await readGamasGroupDetail(db, authorization, filters, params.anchorId)
				?? status(404, { error: 'not_found' });
		}, { query: t.Object(filterFields), params: t.Object({ anchorId: uuid }), requirePermission: 'tickets.read' })
		.get('/groups/:anchorId/children', async ({ query, params, authorization }) => {
			if (!db) return status(503, { error: 'gamas_unavailable' });
			const filters = resolveFilters(query);
			if (!filters) return status(400, { error: 'invalid_gamas_period' });
			return await readGamasChildren(db, authorization, filters, params.anchorId, query.after)
				?? status(404, { error: 'not_found' });
		}, { query: querySchema, params: t.Object({ anchorId: uuid }), requirePermission: 'tickets.read' });
}
