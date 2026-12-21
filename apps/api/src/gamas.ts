import { Elysia, status, t } from 'elysia';
import { database, listScopedSemestaOrganizationOptions, readGamasChildren, readGamasDashboard, type GamasFilters } from '@dompis/db';
import { createPermissionGuard } from './permission-guard';
import { resolveSemestaDateRange, resolveSemestaWindow } from './report-time';

const uuid = t.String({ format: 'uuid' });
const geographyLevel = t.Union([t.Literal('region'), t.Literal('branch'), t.Literal('service_area'), t.Literal('workzone')]);
const querySchema = t.Object({
	view: t.Optional(t.Union([t.Literal('active'), t.Literal('history'), t.Literal('review')])),
	from: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
	to: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
	incident: t.Optional(t.String({ pattern: '^[A-Z0-9_-]{1,100}$' })),
	kind: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
	lifecycle: t.Optional(t.Union([t.Literal('open'), t.Literal('closed'), t.Literal('unknown')])),
	level: t.Optional(geographyLevel),
	granularity: t.Optional(t.Union([t.Literal('day'), t.Literal('week')])),
	region: t.Optional(uuid),
	branch: t.Optional(uuid),
	service_area: t.Optional(uuid),
	workzone: t.Optional(uuid),
	after: t.Optional(uuid)
});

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
		.get('/dashboard', async ({ query, authorization }) => {
			if (!db) return status(503, { error: 'gamas_unavailable' });
			const filters = resolveFilters(query);
			if (!filters) return status(400, { error: 'invalid_gamas_period' });
			return readGamasDashboard(db, authorization, filters, query.after);
		}, { query: querySchema, requirePermission: 'tickets.read' })
		.get('/organization', async ({ query, authorization }) => {
			if (!db) return status(503, { error: 'gamas_unavailable' });
			const result = await listScopedSemestaOrganizationOptions(db, authorization, query.level, undefined, query.after, 50);
			return { options: result.options.map(({ id, name }) => ({ id, name })), next: result.nextCursor };
		}, { query: t.Object({ level: geographyLevel, after: t.Optional(uuid) }), requirePermission: 'tickets.read' })
		.get('/groups/:anchorId/children', async ({ query, params, authorization }) => {
			if (!db) return status(503, { error: 'gamas_unavailable' });
			const filters = resolveFilters(query);
			if (!filters) return status(400, { error: 'invalid_gamas_period' });
			return await readGamasChildren(db, authorization, filters, params.anchorId, query.after)
				?? status(404, { error: 'not_found' });
		}, { query: querySchema, params: t.Object({ anchorId: uuid }), requirePermission: 'tickets.read' });
}
