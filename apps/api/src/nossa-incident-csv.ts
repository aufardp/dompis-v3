import { Elysia, status, t } from 'elysia';
import {
	actOnNossaIncidentCsvJob, appendNossaIncidentCsvChunk, completeNossaIncidentCsvUpload, createNossaIncidentCsvJob,
	isNossaIncidentCsvExportRevision, listNossaIncidentCsvItems, listNossaIncidentCsvJobs, NossaIncidentCsvError, readNossaIncidentCsvJob, type database
} from '@dompis/db';
import {
	maxNossaIncidentCsvChunkBytes, maxNossaIncidentCsvChunkItems, maxNossaIncidentCsvRows, normalizeNossaIncidentCsvChunk,
	nossaIncidentCsvActions, nossaIncidentCsvFlag, nossaIncidentCsvItemStatuses
} from '@dompis/contracts';
import { validateMutationSecurity } from './auth';
import { createPermissionGuard } from './permission-guard';
import { isCurrentGlobalSuperadmin } from './nossa-incident-batches';

type Db = NonNullable<typeof database>;
const path = '/api/admin/nossa/incident-imports';
const csrf = '__Host-dompis_csrf';
const auth = { requirePermission: 'sync.manage' };
const mutation = { ...auth, cookie: t.Cookie({ [csrf]: t.Optional(t.String()) }) };
const uuid = t.String({ format: 'uuid' });
const params = t.Object({ id: uuid });
const maxChunks = Math.ceil(maxNossaIncidentCsvRows / maxNossaIncidentCsvChunkItems);

function parseChunk(body: string): string[] {
	if (new TextEncoder().encode(body).length > maxNossaIncidentCsvChunkBytes)
		throw new NossaIncidentCsvError(400, 'csv_invalid_chunk');
	let input: unknown;
	try { input = JSON.parse(body); }
	catch { throw new NossaIncidentCsvError(400, 'csv_invalid_chunk'); }
	if (typeof input !== 'object' || input === null || !('incidents' in input) || Object.keys(input).length !== 1 ||
		!Array.isArray(input.incidents) || !input.incidents.every(value => typeof value === 'string' && value.length <= 32))
		throw new NossaIncidentCsvError(400, 'csv_invalid_chunk');
	const incidents = normalizeNossaIncidentCsvChunk(input.incidents);
	if (!incidents) throw new NossaIncidentCsvError(400, 'csv_invalid_chunk');
	return incidents;
}

function csvField(value: string | number | null): string {
	const text = String(value ?? '');
	const safe = /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
	return `"${safe.replaceAll('"', '""')}"`;
}

export function createNossaIncidentCsvRoutes(db: Db | undefined, appOrigin: string | undefined, env = Bun.env) {
	const enabled = env[nossaIncidentCsvFlag] === 'true';
	const purgeEnabled = env.NOSSA_INCIDENT_PERMANENT_DELETE_ENABLED === 'true';
	const configuredMaximum = env.NOSSA_INCIDENT_CSV_MAX_ROWS;
	const maxRows = configuredMaximum === undefined ? maxNossaIncidentCsvRows :
		(/^[1-9][0-9]{0,5}$/.test(configuredMaximum) ? Math.min(Number(configuredMaximum), maxNossaIncidentCsvRows) : 0);
	const rate = new Map<string, { count: number; until: number }>();
	const downloads = new Set<string>();
	let chunksInFlight = 0;
	function rateLimited(actor: string, operation: string, limit: number, duration: number): boolean {
		const now = Date.now();
		const key = `${actor}:${operation}`;
		const current = rate.get(key);
		if (current && current.until > now) return ++current.count > limit;
		if (rate.size >= 1000) {
			for (const [key, entry] of rate) if (entry.until <= now) rate.delete(key);
			if (rate.size >= 1000) return true;
		}
		rate.set(key, { until: now + duration, count: 1 });
		return false;
	}
	async function execute<T>(actor: { userId: string; globalScope: boolean }, operation: (database: Db) => Promise<T>,
		write?: { request: Request; token: string | undefined; kind: 'chunk' | 'control' }) {
		if (!enabled || !maxRows) return status(404, { error: 'csv_disabled' });
		if (!db) return status(503, { error: 'csv_unavailable' });
		if (!actor.globalScope || (write && validateMutationSecurity(write.request, write.token, appOrigin) !== 'allowed'))
			return status(403, { error: 'forbidden' });
		try {
			if (!await isCurrentGlobalSuperadmin(db, actor.userId)) return status(403, { error: 'forbidden' });
			if (write && rateLimited(actor.userId, write.kind, write.kind === 'chunk' ? 8 : 12, write.kind === 'chunk' ? 1000 : 60_000))
				return status(429, { error: 'csv_rate_limited' });
			if (write?.kind !== 'chunk') return await operation(db);
			if (chunksInFlight >= 2) return status(429, { error: 'csv_rate_limited' });
			chunksInFlight++;
			try { return await operation(db); }
			finally { chunksInFlight--; }
		} catch (error) {
			if (error instanceof NossaIncidentCsvError) return status(error.status, { error: error.message });
			console.error({ event: 'nossa_incident_csv_operation_failed', operation: write?.kind ?? 'read' });
			return status(503, { error: 'csv_unavailable' });
		}
	}
	async function owned(database: Db, actorId: string, id: string) {
		const job = await readNossaIncidentCsvJob(database, actorId, id);
		if (!job) throw new NossaIncidentCsvError(404, 'csv_job_not_found');
		return job;
	}
	return new Elysia({ name: 'dompis-nossa-incident-csv' }).use(createPermissionGuard(db))
		.get(path, ({ authorization }) => execute(authorization, async database => ({
			maxRows, purgeEnabled, jobs: await listNossaIncidentCsvJobs(database, authorization.userId)
		})), auth)
		.post(path, ({ authorization, body, request, cookie, set }) => execute(authorization, async database => {
			if (body.expectedRows > maxRows) throw new NossaIncidentCsvError(400, 'csv_row_limit');
			return { job: await createNossaIncidentCsvJob(database, authorization.userId, body, String(set.headers['x-request-id'] ?? 'unknown')) };
		}, { request, token: cookie[csrf]?.value, kind: 'control' }), {
			...mutation, body: t.Object({ id: uuid, expectedRows: t.Integer({ minimum: 1, maximum: maxNossaIncidentCsvRows }),
				fileDigest: t.String({ pattern: '^[a-f0-9]{64}$' }) })
		})
		.put(`${path}/:id/chunks/:index`, ({ authorization, request, cookie, body, params, set }) => {
			set.headers['retry-after'] = '1';
			return execute(authorization, async database => {
				return appendNossaIncidentCsvChunk(database, authorization.userId, params.id, params.index, parseChunk(body));
			}, { request, token: cookie[csrf]?.value, kind: 'chunk' });
		}, {
			...mutation, params: t.Object({ id: uuid, index: t.Numeric({ multipleOf: 1, minimum: 0, maximum: maxChunks - 1 }) }),
			parse: 'text', body: t.String({ minLength: 1, maxLength: maxNossaIncidentCsvChunkBytes })
		})
		.post(`${path}/:id/complete`, ({ authorization, params, request, cookie, set }) => execute(authorization, async database => ({
			job: await completeNossaIncidentCsvUpload(database, authorization.userId, params.id, String(set.headers['x-request-id'] ?? 'unknown'))
		}), { request, token: cookie[csrf]?.value, kind: 'control' }), { ...mutation, params })
		.post(`${path}/:id/actions`, ({ authorization, params, request, cookie, body, set }) => execute(authorization, async database => {
			if (body.action === 'retry-failed' && downloads.has(authorization.userId))
				throw new NossaIncidentCsvError(409, 'csv_export_busy');
			return { job: await actOnNossaIncidentCsvJob(database, authorization.userId, params.id, body, String(set.headers['x-request-id'] ?? 'unknown')) };
		}, { request, token: cookie[csrf]?.value, kind: 'control' }), {
			...mutation, params, body: t.Object({ action: t.UnionEnum(nossaIncidentCsvActions), actionId: uuid,
				revision: t.Integer({ minimum: 0, maximum: 2147483647 }) })
		})
		.get(`${path}/:id`, ({ authorization, params }) => execute(authorization, async database => ({
			job: await owned(database, authorization.userId, params.id)
		})), { ...auth, params })
		.get(`${path}/:id/items`, ({ authorization, params, query }) => execute(authorization, async database => {
			await owned(database, authorization.userId, params.id);
			const items = await listNossaIncidentCsvItems(database, params.id, { ...query, after: query.after ?? 0, limit: 51 });
			return { items: items.slice(0, 50), next: items.length > 50 ? items[49]?.position ?? null : null };
		}), { ...auth, params, query: t.Object({
			after: t.Optional(t.Numeric({ multipleOf: 1, minimum: 0, maximum: maxNossaIncidentCsvRows })),
			status: t.Optional(t.UnionEnum(nossaIncidentCsvItemStatuses)), incident: t.Optional(t.String({ pattern: '^[A-Z0-9_-]{1,32}$' }))
		}) })
		.get(`${path}/:id/results.csv`, ({ authorization, params, request }) => execute(authorization, async database => {
			const job = await owned(database, authorization.userId, params.id);
			if (job.status !== 'completed' && job.status !== 'cancelled') return status(409, { error: 'csv_export_not_ready' });
			const actorId = authorization.userId;
			if (downloads.has(actorId) || downloads.size >= 2 || rateLimited(actorId, 'export', 4, 60_000))
				return status(429, { error: 'csv_export_busy' });
			downloads.add(actorId);
			const encoder = new TextEncoder();
			let after = 0;
			let stopped = false;
			const release = () => {
				if (stopped) return;
				stopped = true;
				request.signal.removeEventListener('abort', release);
				downloads.delete(actorId);
			};
			request.signal.addEventListener('abort', release, { once: true });
			return new Response(new ReadableStream<Uint8Array>({
				start(controller) { controller.enqueue(encoder.encode('incident,status,attempts,source,outcome,error\r\n')); },
				async pull(controller) {
					try {
						if (stopped || request.signal.aborted) { release(); controller.close(); return; }
						const rows = await listNossaIncidentCsvItems(database, job.id, { after, limit: 250 });
						if (stopped) return;
						if (!await isNossaIncidentCsvExportRevision(database, job.id, job.revision)) throw new Error('csv_export_changed');
						if (stopped) return;
						for (const row of rows) after = row.position;
						if (rows.length) controller.enqueue(encoder.encode(rows.map(row => [
							row.incident, row.status === 'queued' ? 'not_processed' : row.status, row.attempts, row.sourceEndpoint, row.outcome, row.errorCode
						].map(csvField).join(',')).join('\r\n') + '\r\n'));
						if (rows.length < 250) { release(); controller.close(); }
					} catch { release(); if (!request.signal.aborted) controller.error(new Error('csv_export_unavailable')); }
				},
				cancel: release
			}), { headers: {
				'content-type': 'text/csv; charset=utf-8', 'cache-control': 'private, no-store',
				'content-disposition': `attachment; filename="nossa-incidents-${job.id}.csv"`
			} });
		}), { ...auth, params });
}
