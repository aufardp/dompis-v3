import { eq, sql } from 'drizzle-orm';
import { Elysia, status, t } from 'elysia';
import {
	analyticsPageSize, listTicketPriorityWorkzones, readIncidentSpike, readIncidentSpikeTickets, readStatusDuration,
	readStatusDurationTickets, schema, selectAuthorizedWorkzoneIds, statusDurationCandidateCap, type AuthorizationContext, type database
} from '@dompis/db';
import { durationBuckets, statusDurationIssues, statusDurationModes, type IncidentSpikeSlot, type IncidentSpikeSummary } from '@dompis/contracts';
import { createPermissionGuard } from './permission-guard';
import { createTicketCursorCodec } from './ticket-cursor';
import { createSemestaWindow } from './report-time';

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const sampleDelayMs = 15 * 60_000;
const snapshotMaxAgeMs = 5 * 60_000;
const offsetMs = 7 * hourMs;
const workzoneIdSchema = t.String({ format: 'uuid' });
const optionsQuery = t.Object({ search: t.Optional(t.String({ maxLength: 64, pattern: '^[^\\x00-\\x1f\\x7f]*$' })), selected: t.Optional(workzoneIdSchema) });
const dateField = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
const durationQuery = {
	workzoneId: workzoneIdSchema, dateFrom: t.Optional(dateField), dateTo: t.Optional(dateField),
	mode: t.Union([t.Literal(statusDurationModes[0]), t.Literal(statusDurationModes[1])]),
	bucket: t.Optional(t.Union([t.Literal(durationBuckets[0]), t.Literal(durationBuckets[1]), t.Literal(durationBuckets[2]), t.Literal(durationBuckets[3])]))
};
const spikeQuery = { workzoneId: workzoneIdSchema, hour: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:00$' })) };
const paginationQuery = {
	asOf: t.String({ format: 'date-time', maxLength: 32 }), revision: t.Numeric({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1 }),
	after: t.Optional(t.String({ minLength: 1, maxLength: 2048 }))
};

type Database = NonNullable<typeof database>;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export function resolveSpikeHour(value: string | undefined, now: Date): Date | null {
	const latest = Math.floor((now.getTime() - sampleDelayMs) / hourMs) * hourMs - hourMs;
	if (!value) return new Date(latest);
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(value)) return null;
	const time = Date.parse(`${value}:00+07:00`);
	if (!Number.isFinite(time) || time > latest || new Date(time + offsetMs).toISOString().slice(0, 16) !== value) return null;
	return new Date(time);
}

export function evaluateIncidentSpike(target: IncidentSpikeSlot, history: readonly IncidentSpikeSlot[]): Pick<IncidentSpikeSummary, 'signal' | 'median' | 'samples' | 'rule'> {
	const counts = history.filter(slot => slot.usable).map(slot => slot.count).sort((a, b) => a - b);
	const samples = counts.length;
	const median = samples >= 4 ? (counts[Math.floor((samples - 1) / 2)]! + counts[Math.floor(samples / 2)]!) / 2 : null;
	const signal = !target.usable ? 'provisional' : median === null ? 'insufficient_baseline'
		: target.count >= 10 && target.count - median >= 5 && target.count >= 2 * Math.max(median, 1) ? 'spike' : 'normal';
	return { median, samples, signal, rule: 'incident-spike-v1' };
}

function dateWindow(from: string | undefined, to: string | undefined, now: Date) {
	const wibDate = (daysAgo: number) => new Date(now.getTime() + offsetMs - dayMs * daysAgo).toISOString().slice(0, 10);
	try {
		const range = createSemestaWindow(from ?? (to ? undefined : wibDate(6)), to ?? (from ? undefined : wibDate(0)), now);
		return range.from > now || range.toDate > wibDate(0) ? null : range;
	} catch { return null; }
}

function parseSnapshot(value: string): Date | null {
	const then = new Date(value);
	const age = Date.now() - then.getTime();
	return age >= 0 && age <= snapshotMaxAgeMs ? then : null;
}

async function inAnalyticsSnapshot<T>(db: Database, auth: AuthorizationContext, workzoneId: string, expectedRevision: number | undefined,
	read: (tx: Transaction, revision: number) => Promise<T>) {
	return db.transaction(async tx => {
		await tx.execute(sql`SET LOCAL statement_timeout = '1500ms'`);
		const [state] = await tx.execute(sql`SELECT EXISTS(${selectAuthorizedWorkzoneIds(auth, 'tickets.read', [eq(schema.workzones.id, workzoneId)])}) AS allowed,
			(SELECT revision FROM public.sync_revision WHERE singleton) AS revision`);
		if (!state?.allowed) return status(404, { error: 'workzone_not_found' });
		const revision = Number(state.revision ?? 0);
		if (expectedRevision !== undefined && revision !== expectedRevision) return status(409, { error: 'analytics_snapshot_changed' });
		return read(tx, revision);
	}, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export function createTicketAnalyticsRoutes(db: Database | undefined, secret: Uint8Array, env = Bun.env) {
	const cursorCodec = createTicketCursorCodec(secret);
	const statusEnabled = env.TICKET_STATUS_DURATION_ENABLED === 'true';
	const spikeEnabled = env.TICKET_INCIDENT_SPIKES_ENABLED === 'true';
	const disabled = () => status(404, { error: 'analytics_disabled' });
	const unavailable = () => status(503, { error: 'analytics_unavailable' });
	const overLimit = () => status(422, { error: 'analytics_scope_too_large' });
	const changed = () => status(409, { error: 'analytics_snapshot_changed' });
	const badFilter = () => status(400, { error: 'invalid_analytics_filter' });
	const badCursor = () => status(400, { error: 'invalid_cursor' });
	const options = async (auth: AuthorizationContext, query: { search?: string; selected?: string }) => {
		if (!db) return unavailable();
		const rows = await listTicketPriorityWorkzones(db, auth, query.search?.trim() ?? '', query.selected);
		return { options: rows.slice(0, 50), hasMore: rows.length > 50 };
	};
	function selectPage<T extends { id: string }>(items: readonly T[], auth: AuthorizationContext, key: string) {
		const current = items.slice(0, analyticsPageSize);
		const last = current.at(-1);
		return { items: current.map(({ id, ...publicFields }) => publicFields), nextCursor: last && items.length > analyticsPageSize
			? cursorCodec.encode(auth, key, { id: last.id, priority: 0, reportedAt: null }) : null };
	}
	return new Elysia({ name: 'dompis-ticket-analytics' }).use(createPermissionGuard(db))
		.get('/reports/monitoring-durasi/status-duration/options', ({ authorization, query }) => statusEnabled ? options(authorization, query) : disabled(),
			{ requirePermission: 'tickets.read', query: optionsQuery })
		.get('/reports/monitoring-durasi/status-duration', ({ authorization, query }) => {
			if (!statusEnabled) return disabled();
			if (!db) return unavailable();
			const asOf = new Date();
			const dates = dateWindow(query.dateFrom, query.dateTo, asOf);
			if (!dates) return badFilter();
			return inAnalyticsSnapshot(db, authorization, query.workzoneId, undefined, async (tx, revision) => {
				const { candidates, ...result } = await readStatusDuration(tx, { ...query, ...dates, asOf });
				return candidates > statusDurationCandidateCap ? overLimit() : { ...result, asOf: asOf.toISOString(), revision, dateFrom: dates.fromDate, dateTo: dates.toDate };
			});
		}, { requirePermission: 'tickets.read', query: t.Object(durationQuery) })
		.get('/reports/monitoring-durasi/status-duration/tickets', ({ authorization, query }) => {
			if (!statusEnabled) return disabled();
			if (!db) return unavailable();
			if (Boolean(query.status) === Boolean(query.reason)) return badFilter();
			const asOf = parseSnapshot(query.asOf);
			if (!asOf) return changed();
			const dates = dateWindow(query.dateFrom, query.dateTo, asOf);
			if (!dates) return badFilter();
			const key = JSON.stringify(['status-duration', query.workzoneId, dates.fromDate, dates.toDate, query.mode, query.bucket, query.status, query.reason, asOf.toISOString(), query.revision]);
			const position = query.after ? cursorCodec.decode(query.after, authorization, key) : null;
			if (query.after && !position) return badCursor();
			return inAnalyticsSnapshot(db, authorization, query.workzoneId, query.revision, async tx => {
				const result = await readStatusDurationTickets(tx, { ...query, ...dates, asOf }, {
					...(query.status ? { status: query.status } : {}), ...(query.reason ? { reason: query.reason } : {}), ...(position ? { after: position.id } : {})
				});
				if (result.candidates > statusDurationCandidateCap) return overLimit();
				if (!result.cursorAvailable) return changed();
				return selectPage(result.items, authorization, key);
			});
		}, { requirePermission: 'tickets.read', query: t.Object({ ...durationQuery, ...paginationQuery,
			status: t.Optional(t.String({ minLength: 1, maxLength: 100 })), reason: t.Optional(t.Union([
				t.Literal(statusDurationIssues[0]), t.Literal(statusDurationIssues[1]), t.Literal(statusDurationIssues[2]),
				t.Literal(statusDurationIssues[3]), t.Literal(statusDurationIssues[4]), t.Literal(statusDurationIssues[5]), t.Literal(statusDurationIssues[6])
			]))
		}) })
		.get('/tickets/incident-spikes/options', ({ authorization, query }) => spikeEnabled ? options(authorization, query) : disabled(),
			{ requirePermission: 'tickets.read', query: optionsQuery })
		.get('/tickets/incident-spikes', ({ authorization, query }) => {
			if (!spikeEnabled) return disabled();
			if (!db) return unavailable();
			const asOf = new Date();
			const hour = resolveSpikeHour(query.hour, asOf);
			if (!hour) return badFilter();
			return inAnalyticsSnapshot(db, authorization, query.workzoneId, undefined, async (tx, revision) => {
				const { slots, overLimit: capped, topTypes, gamasGroups } = await readIncidentSpike(tx, { ...query, hour, asOf });
				if (capped) return overLimit();
				const [target, ...history] = slots;
				if (!target) return unavailable();
				return { hour: hour.toISOString(), asOf: asOf.toISOString(), revision, count: target.count, late: target.late, history,
					topTypes, gamasGroups, ...evaluateIncidentSpike(target, history) } satisfies IncidentSpikeSummary;
			});
		}, { requirePermission: 'tickets.read', query: t.Object(spikeQuery) })
		.get('/tickets/incident-spikes/tickets', ({ authorization, query }) => {
			if (!spikeEnabled) return disabled();
			if (!db) return unavailable();
			const asOf = parseSnapshot(query.asOf);
			if (!asOf) return changed();
			const hour = resolveSpikeHour(query.hour, asOf);
			if (!hour) return badFilter();
			const key = JSON.stringify(['incident-spike', query.workzoneId, hour.toISOString(), asOf.toISOString(), query.revision]);
			const position = query.after ? cursorCodec.decode(query.after, authorization, key) : null;
			if (query.after && !position) return badCursor();
			return inAnalyticsSnapshot(db, authorization, query.workzoneId, query.revision, async tx => {
				const result = await readIncidentSpikeTickets(tx, { ...query, hour, asOf }, position ? { after: position.id } : {});
				if (result.overLimit) return overLimit();
				if (!result.cursorAvailable) return changed();
				return selectPage(result.items, authorization, key);
			});
		}, { requirePermission: 'tickets.read', query: t.Object({ ...spikeQuery, ...paginationQuery }) });
}
