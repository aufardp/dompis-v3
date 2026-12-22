import { eq } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import {
	cancelIncidentBatchForCreator, createOrResumeIncidentBatch, database, getIncidentBatchForCreator,
	getIncidentQueueSummary, IncidentBatchConflictError, IncidentBatchNotCancellableError,
	listActiveIncidentBatchesForCreator, schema
} from '@dompis/db';
import { parseNossaIncidentBatchInput } from '@dompis/contracts';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';

type BatchDatabase = NonNullable<typeof database>;
const csrfCookieName = '__Host-dompis_csrf';
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const rateWindowMilliseconds = 60_000;
const maximumRateLimitKeys = 10_000;
const rateLimits = new Map<string, { startedAt: number; count: number }>();
let nextRateLimitPruneAt = 0;

function consumeRouteRateLimit(actorId: string, operation: 'submit' | 'status' | 'cancel', limit: number, now: number): number | null {
	if (now >= nextRateLimitPruneAt) {
		for (const [key, entry] of rateLimits) if (now - entry.startedAt >= rateWindowMilliseconds) rateLimits.delete(key);
		nextRateLimitPruneAt = now + rateWindowMilliseconds;
	}
	const key = `${operation}:${actorId}`;
	let entry = rateLimits.get(key);
	if (!entry) {
		if (rateLimits.size >= maximumRateLimitKeys) return 60;
		entry = { startedAt: now, count: 0 };
		rateLimits.set(key, entry);
	}
	if (entry.count >= limit) return Math.max(1, Math.ceil((entry.startedAt + rateWindowMilliseconds - now) / 1000));
	entry.count += 1;
	return null;
}

async function isCurrentGlobalSuperadmin(db: BatchDatabase, actorId: string): Promise<boolean> {
	const [actor] = await db.select({ active: schema.users.active, globalScope: schema.users.globalScope,
		roleCode: schema.roles.code, roleActive: schema.roles.active }).from(schema.users)
		.innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id)).where(eq(schema.users.id, actorId)).limit(1);
	return actor?.active === true && actor.globalScope === true && actor.roleCode === 'superadmin' && actor.roleActive === true;
}

export function createNossaIncidentBatchRoutes(db: BatchDatabase | undefined, appOrigin?: string) {
	return new Elysia({ name: 'dompis-nossa-incident-batches' }).use(createPermissionGuard(db))
		.post('/api/admin/nossa/incident-batches', async ({ authorization, body, cookie, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			const security = validateMutationSecurity(request, cookie[csrfCookieName]?.value, appOrigin);
			if (security !== 'allowed') { set.status = 403; return { error: security === 'origin_rejected' ? 'request_origin_rejected' : 'csrf_rejected' }; }
			if (!db) { set.status = 503; return { error: 'incident_batch_unavailable' }; }
			if (!authorization.globalScope || !(await isCurrentGlobalSuperadmin(db, authorization.userId))) {
				set.status = 403; return { error: 'forbidden' };
			}
			const retryAfter = consumeRouteRateLimit(authorization.userId, 'submit', 10, Date.now());
			if (retryAfter !== null) { set.status = 429; set.headers['retry-after'] = String(retryAfter); return { error: 'rate_limited' }; }
			if (!requestIdPattern.test(body.requestId)) { set.status = 400; return { error: 'invalid_request_id' }; }
			const parsed = parseNossaIncidentBatchInput(body.incidents);
			if (!parsed.ok) { set.status = 400; return { error: parsed.reason, invalid: parsed.invalid, invalidCount: parsed.invalidCount }; }
			try {
				const requestIdHeader = set.headers['x-request-id'];
				const result = await createOrResumeIncidentBatch(db, {
					creatorId: authorization.userId, requestId: body.requestId, incidents: parsed.incidents,
					duplicateCount: parsed.duplicateCount,
					auditRequestId: typeof requestIdHeader === 'string' ? requestIdHeader : 'unknown'
				});
				set.status = 202;
				return { batch: result.batch, replayed: !result.created };
			} catch (error: unknown) {
				if (error instanceof IncidentBatchConflictError) { set.status = 409; return { error: error.message }; }
				console.error({ event: 'nossa_incident_batch_create_failed' });
				set.status = 503;
				return { error: 'incident_batch_unavailable' };
			}
		}, {
			body: t.Object({ requestId: t.String({ minLength: 36, maxLength: 36 }), incidents: t.Union([t.String({ maxLength: 8000 }), t.Array(t.String({ maxLength: 32 }), { maxItems: 400 })]) }),
			cookie: t.Cookie({ [csrfCookieName]: t.Optional(t.String()) }), requirePermission: 'sync.manage'
		})
		.get('/api/admin/nossa/incident-batches/queue-summary', async ({ authorization, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!db) { set.status = 503; return { error: 'incident_batch_unavailable' }; }
			if (!authorization.globalScope || !(await isCurrentGlobalSuperadmin(db, authorization.userId))) {
				set.status = 403; return { error: 'forbidden' };
			}
			const retryAfter = consumeRouteRateLimit(authorization.userId, 'status', 30, Date.now());
			if (retryAfter !== null) { set.status = 429; set.headers['retry-after'] = String(retryAfter); return { error: 'rate_limited' }; }
			const [summary, activeBatches] = await Promise.all([
				getIncidentQueueSummary(db), listActiveIncidentBatchesForCreator(db, authorization.userId)
			]);
			return { summary, activeBatches };
		}, { requirePermission: 'sync.manage' })
		.get('/api/admin/nossa/incident-batches/:requestId', async ({ authorization, params, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!db) { set.status = 503; return { error: 'incident_batch_unavailable' }; }
			if (!authorization.globalScope || !(await isCurrentGlobalSuperadmin(db, authorization.userId))) {
				set.status = 403; return { error: 'forbidden' };
			}
			const retryAfter = consumeRouteRateLimit(authorization.userId, 'status', 30, Date.now());
			if (retryAfter !== null) { set.status = 429; set.headers['retry-after'] = String(retryAfter); return { error: 'rate_limited' }; }
			if (!requestIdPattern.test(params.requestId)) { set.status = 400; return { error: 'invalid_request_id' }; }
			const batch = await getIncidentBatchForCreator(db, authorization.userId, params.requestId);
			if (!batch) { set.status = 404; return { error: 'incident_batch_not_found' }; }
			return { batch };
		}, { params: t.Object({ requestId: t.String({ minLength: 36, maxLength: 36 }) }), requirePermission: 'sync.manage' })
		.post('/api/admin/nossa/incident-batches/:requestId/cancel', async ({ authorization, params, cookie, request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			const security = validateMutationSecurity(request, cookie[csrfCookieName]?.value, appOrigin);
			if (security !== 'allowed') { set.status = 403; return { error: security === 'origin_rejected' ? 'request_origin_rejected' : 'csrf_rejected' }; }
			if (!db) { set.status = 503; return { error: 'incident_batch_unavailable' }; }
			if (!authorization.globalScope || !(await isCurrentGlobalSuperadmin(db, authorization.userId))) {
				set.status = 403; return { error: 'forbidden' };
			}
			const retryAfter = consumeRouteRateLimit(authorization.userId, 'cancel', 10, Date.now());
			if (retryAfter !== null) { set.status = 429; set.headers['retry-after'] = String(retryAfter); return { error: 'rate_limited' }; }
			if (!requestIdPattern.test(params.requestId)) { set.status = 400; return { error: 'invalid_request_id' }; }
			try {
				const requestIdHeader = set.headers['x-request-id'];
				const batch = await cancelIncidentBatchForCreator(db, { creatorId: authorization.userId,
					requestId: params.requestId,
					auditRequestId: typeof requestIdHeader === 'string' ? requestIdHeader : 'unknown' });
				return { batch };
			} catch (error: unknown) {
				if (error instanceof IncidentBatchNotCancellableError) { set.status = 409; return { error: error.message }; }
				console.error({ event: 'nossa_incident_batch_cancel_failed' });
				set.status = 503; return { error: 'incident_batch_unavailable' };
			}
		}, { params: t.Object({ requestId: t.String({ minLength: 36, maxLength: 36 }) }),
			cookie: t.Cookie({ [csrfCookieName]: t.Optional(t.String()) }), requirePermission: 'sync.manage' });
}
