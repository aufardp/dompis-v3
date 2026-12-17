import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import type { SQL } from 'bun';
import { getTableColumns } from 'drizzle-orm';
import type { NossaTicketSourceFields } from '../../contracts/src/nossa-ticket-projection';
import { normalizeIncident } from '../../contracts/src/incident';
import { mergeNossaTicketObservation } from '../../contracts/src/nossa-ticket-merge';
import { tickets } from './schema';

type TicketInsert = typeof tickets.$inferInsert;
type TicketDerivedFields = Partial<Omit<TicketInsert,
	'id' | 'incident' | 'status' | 'dataOrigin' | 'migratedAt' | 'firstSourceSeenAt' |
	'sourceEndpoint' | 'sourceHash' | 'version' | 'createdAt' | 'updatedAt'>>;

export type NossaSyncStream = 'open' | 'closed' | 'backfill' | 'lookup';

export interface NossaTicketWriteObservation {
	readonly incident: string;
	readonly status: string;
	readonly fields: NossaTicketSourceFields;
	readonly sourcePayload?: Readonly<Record<string, unknown>>;
}

export interface NossaTicketWriteBatchInput {
	readonly runId: string;
	readonly stream: NossaSyncStream;
	readonly sourceEndpoint: 'nossa' | 'nossa_closed';
	readonly observations: readonly NossaTicketWriteObservation[];
	/** Set false when the caller records the actual provider-page count after a multi-page scan. */
	readonly countPage?: boolean;
	/** Resolve all derived columns from merged state and the approved reference snapshot. */
	readonly derive: (state: Readonly<Record<string, unknown>>) => TicketDerivedFields;
}

export interface NossaTicketWriteBatchResult {
	readonly inserted: number;
	readonly updated: number;
	readonly unchanged: number;
	readonly revision: number | null;
	readonly revisionAdvanced: boolean;
}

const maximumWriteBatchSize = 500;
const protectedProperties = new Set(['id', 'createdAt', 'updatedAt', 'version']);
const ticketColumns = getTableColumns(tickets);
const propertyByDatabaseName = new Map(Object.entries(ticketColumns).map(([property, column]) => [column.name, property]));
const workzoneRuleVersion = 'nossa-workzone-direct-v1';
const unmappedWorkzoneFlag = 'unmapped_workzone';

function normalizeWorkzoneCode(value: unknown): string {
	return typeof value === 'string' ? value.replace(/^ +| +$/g, '').replace(/[a-z]/g, letter => letter.toUpperCase()) : '';
}

function quoteIdentifier(value: string): string {
	return `"${value.replaceAll('"', '""')}"`;
}

function sourceHash(observation: NossaTicketWriteObservation): Buffer {
	const orderedFields = Object.fromEntries(
		Object.entries(observation.fields).sort(([left], [right]) => left.localeCompare(right))
	);
	return createHash('sha256')
		.update(JSON.stringify({
			incident: observation.incident, status: observation.status, fields: orderedFields,
			sourcePayload: observation.sourcePayload ?? null
		}))
		.digest();
}

function validateBatch(input: NossaTicketWriteBatchInput): readonly string[] {
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.runId) ||
		!['open', 'closed', 'backfill', 'lookup'].includes(input.stream) ||
		(input.sourceEndpoint !== 'nossa' && input.sourceEndpoint !== 'nossa_closed') ||
		input.observations.length < 1 || input.observations.length > maximumWriteBatchSize) {
		throw new Error('invalid_nossa_ticket_write_batch');
	}
	const incidents = input.observations.map((observation) => {
		const normalized = normalizeIncident(observation.incident);
		if (!normalized.ok || normalized.incident !== observation.incident ||
			typeof observation.status !== 'string' || observation.status.trim().length === 0 ||
			observation.fields.status !== observation.status) throw new Error('invalid_nossa_ticket_observation');
		return normalized.incident;
	});
	if (new Set(incidents).size !== incidents.length) throw new Error('duplicate_nossa_ticket_observation');
	return incidents;
}

function camelizeTicketState(value: unknown): Readonly<Record<string, unknown>> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('invalid_nossa_ticket_state');
	const output: Record<string, unknown> = {};
	for (const [databaseName, fieldValue] of Object.entries(value)) {
		const property = propertyByDatabaseName.get(databaseName);
		if (property) output[property] = fieldValue;
	}
	return output;
}

function toInsertRow(
	state: Readonly<Record<string, unknown>>,
	incident: string,
	status: string,
	endpoint: NossaTicketWriteBatchInput['sourceEndpoint'],
	digest: Buffer,
	firstSeenAt: unknown
): Record<string, unknown> {
	const row: Record<string, unknown> = {};
	for (const [property, column] of Object.entries(ticketColumns)) {
		if (protectedProperties.has(property)) continue;
		if (property === 'incident') row[property] = incident;
		else if (property === 'status') row[property] = status;
		else if (property === 'dataOrigin') row[property] = endpoint;
		else if (property === 'migratedAt') row[property] = null;
		else if (property === 'firstSourceSeenAt') row[property] = firstSeenAt;
		else if (property === 'sourceEndpoint') row[property] = endpoint;
		else if (property === 'sourceHash') row[property] = digest;
		else if (Object.hasOwn(state, property)) row[property] = state[property];
		else if (property === 'needsValidation') row[property] = false;
		else if (property === 'qualityFlags') row[property] = [];
		else row[property] = null;
		if (row[property] === undefined || !column) throw new Error('invalid_nossa_ticket_field');
	}
	if (typeof row.operationalBucket !== 'string' || typeof row.kpiSeg !== 'string' ||
		typeof row.ruleVersion !== 'string' || row.ruleVersion.length === 0 ||
		(row.lifecycle !== 'open' && row.lifecycle !== 'closed' && row.lifecycle !== 'unknown')) {
		throw new Error('incomplete_nossa_ticket_canonical_row');
	}
	return row;
}

function toDatabaseRow(row: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
	const databaseRow: Record<string, unknown> = {};
	for (const [property, value] of Object.entries(row)) {
		const column = ticketColumns[property as keyof typeof ticketColumns];
		if (!column) throw new Error('unknown_nossa_ticket_property');
		if (property === 'id' || property === 'version' || property === 'createdAt' || property === 'updatedAt') continue;
		databaseRow[column.name] = property === 'sourceHash' && value instanceof Uint8Array
			? `\\x${Buffer.from(value).toString('hex')}`
			: value;
	}
	return databaseRow;
}

/** Apply a bounded canonical batch under the migration/sync writer lock. This function never advances coverage. */
export async function writeNossaTicketBatch(
	database: SQL,
	input: NossaTicketWriteBatchInput
): Promise<NossaTicketWriteBatchResult> {
	const incidents = validateBatch(input);
	return database.begin(async (transaction) => {
		const [lock] = await transaction`SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
		if (!lock?.acquired) throw new Error('ticket_writer_busy');
		const [run] = await transaction`SELECT id FROM public.sync_runs WHERE id=${input.runId}::uuid AND stream=${input.stream} AND status='running' FOR UPDATE`;
		if (!run) throw new Error('nossa_sync_run_not_running');
		const existingRows = await transaction`SELECT to_jsonb(t) AS ticket_state FROM public.tickets t WHERE t.incident = ANY(${incidents}::text[]) FOR UPDATE`;
		const existingByIncident = new Map<string, Readonly<Record<string, unknown>>>();
		for (const row of existingRows) {
			const state = camelizeTicketState(row.ticket_state);
			const incident = state.incident;
			if (typeof incident !== 'string') throw new Error('invalid_nossa_ticket_state');
			existingByIncident.set(incident, state);
		}

		const observedAt = new Date();
		const mergedRows = input.observations.map((observation) => {
			const previous = existingByIncident.get(observation.incident) ?? null;
			const merged = mergeNossaTicketObservation(previous, observation, (state) => ({ ...input.derive(state) }));
			const code = normalizeWorkzoneCode(merged.sourceWorkzone);
			const hasExistingMapping = typeof previous?.workzoneId === 'string' &&
				code === normalizeWorkzoneCode(previous.sourceWorkzone);
			return { observation, previous, merged, code, hasExistingMapping };
		});
		const codes = [...new Set(mergedRows.filter(row => !row.hasExistingMapping && row.code).map(row => row.code))];
		const byCode = new Map<string, string>();
		if (codes.length > 0) {
			const candidates = await transaction<{ code: string; id: string }[]>`
				SELECT normalized.code, (array_agg(w.id))[1] AS id
				FROM public.workzones w
				JOIN public.service_areas sa ON sa.id = w.service_area_id
				JOIN public.branches b ON b.id = sa.branch_id
				JOIN public.regions r ON r.id = b.region_id
				JOIN public.areas a ON a.id = r.area_id
				CROSS JOIN LATERAL (
					SELECT translate(btrim(w.code), 'abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') AS code
				) normalized
				WHERE normalized.code = ANY(${codes}::text[])
				GROUP BY normalized.code
				HAVING count(*) = 1 AND bool_and(w.active AND sa.active AND b.active AND r.active AND a.active)`;
			for (const { code, id } of candidates) byCode.set(code, id);
		}
		const rows = mergedRows.map(({ observation, previous, merged, code, hasExistingMapping }) => {
			const workzoneId = hasExistingMapping ? previous?.workzoneId : byCode.get(code) ?? null;
			const qualityFlags = Array.isArray(merged.qualityFlags)
				? merged.qualityFlags.filter(flag => flag !== unmappedWorkzoneFlag) : [];
			if (workzoneId === null) qualityFlags.push(unmappedWorkzoneFlag);
			const ruleVersion = typeof merged.ruleVersion === 'string' && merged.ruleVersion.length > 0
				? `${merged.ruleVersion}+${workzoneRuleVersion}` : merged.ruleVersion;
			const mapped = { ...merged, workzoneId, qualityFlags, ruleVersion };
			const firstSeen = previous?.firstSourceSeenAt ?? observedAt;
			return toDatabaseRow(toInsertRow(mapped, observation.incident, observation.status, input.sourceEndpoint,
				sourceHash(observation), firstSeen));
		});

		const insertProperties = Object.keys(rows[0]!);
		const insertColumns = insertProperties.map((name) => quoteIdentifier(name)).join(', ');
		const selectColumns = insertProperties.map((name) => `incoming.${quoteIdentifier(name)}`).join(', ');
		const mutableColumns = insertProperties.filter((name) => !['incident', 'first_source_seen_at'].includes(name));
		const setClause = mutableColumns.map((name) => `${quoteIdentifier(name)} = EXCLUDED.${quoteIdentifier(name)}`).join(', ');
		const comparison = [...mutableColumns.map((name) => `public.tickets.${quoteIdentifier(name)} IS DISTINCT FROM EXCLUDED.${quoteIdentifier(name)}`), 'public.tickets."first_source_seen_at" IS NULL'].join(' OR ');
		const insertSql = `INSERT INTO public.tickets (${insertColumns}) SELECT ${selectColumns} FROM jsonb_array_elements($1::jsonb) AS payload(value) CROSS JOIN LATERAL jsonb_populate_record(NULL::public.tickets,payload.value) AS incoming ORDER BY incoming."incident" ON CONFLICT ("incident") DO UPDATE SET ${setClause}, "version"=public.tickets."version"+1, "updated_at"=transaction_timestamp(), "first_source_seen_at"=COALESCE(public.tickets."first_source_seen_at",EXCLUDED."first_source_seen_at") WHERE ${comparison} RETURNING id,incident,status,lifecycle,status_at,version`;
		const returned = await transaction.unsafe(insertSql, [rows]) as Array<{
			id: string;
			incident: string;
			status: string;
			lifecycle: string;
			status_at: Date | string | null;
			version: number | string;
		}>;
		const inserted = returned.filter((row) => !existingByIncident.has(String(row.incident))).length;
		const updated = returned.length - inserted;
		const unchanged = rows.length - returned.length;
		if (returned.length > 0) {
			const events = returned.flatMap((row) => {
				const previous = existingByIncident.get(String(row.incident));
				if (previous && previous.status === row.status && previous.lifecycle === row.lifecycle) return [];
				return [{
					ticket_id: row.id,
					ticket_version: row.version,
					from_status: previous?.status ?? null,
					to_status: row.status,
					from_lifecycle: previous?.lifecycle ?? null,
					to_lifecycle: row.lifecycle,
					effective_at: row.status_at,
					source_endpoint: input.sourceEndpoint
				}];
			});
			if (events.length > 0) {
				await transaction.unsafe(`INSERT INTO public.ticket_status_events(ticket_id,ticket_version,from_status,to_status,from_lifecycle,to_lifecycle,effective_at,source_endpoint) SELECT ticket_id,ticket_version,from_status,to_status,from_lifecycle,to_lifecycle,effective_at,source_endpoint FROM jsonb_to_recordset($1::jsonb) AS e(ticket_id uuid,ticket_version bigint,from_status text,to_status text,from_lifecycle text,to_lifecycle text,effective_at timestamptz,source_endpoint text)`, [events]);
			}
			const [revision] = await transaction`INSERT INTO public.sync_revision(singleton,revision) VALUES(true,1) ON CONFLICT(singleton) DO UPDATE SET revision=public.sync_revision.revision+1,updated_at=transaction_timestamp() RETURNING revision`;
			if (!revision) throw new Error('nossa_sync_revision_update_failed');
			await transaction`SELECT pg_notify('tickets_changed',${String(revision.revision)})`;
			const updatedRun = await transaction`UPDATE public.sync_runs SET pages=pages+${input.countPage === false ? 0 : 1},fetched=fetched+${rows.length},inserted=inserted+${inserted},updated=updated+${updated},unchanged=unchanged+${unchanged} WHERE id=${input.runId}::uuid AND stream=${input.stream} AND status='running' RETURNING id`;
			if (updatedRun.length !== 1) throw new Error('nossa_sync_run_changed');
			return { inserted, updated, unchanged, revision: Number(revision.revision), revisionAdvanced: true };
		}
		const updatedRun = await transaction`UPDATE public.sync_runs SET pages=pages+${input.countPage === false ? 0 : 1},fetched=fetched+${rows.length},unchanged=unchanged+${unchanged} WHERE id=${input.runId}::uuid AND stream=${input.stream} AND status='running' RETURNING id`;
		if (updatedRun.length !== 1) throw new Error('nossa_sync_run_changed');
		return { inserted, updated, unchanged, revision: null, revisionAdvanced: false };
	});
}
