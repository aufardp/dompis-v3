import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import type { SQL, TransactionSQL } from 'bun';
import { getTableColumns } from 'drizzle-orm';
import type { NossaTicketSourceFields } from '../../contracts/src/nossa-ticket-projection';
import type { NossaTicketDisplayDetails } from '../../contracts/src/nossa-ticket-projection';
import { parseSourceTimestamp } from '../../contracts/src/source-timestamp';
import { fullOpenRecoveryIssueLimit, type FullOpenRecoveryIssue } from '../../contracts/src/nossa-full-open-recovery';
import { normalizeIncident } from '../../contracts/src/incident';
import { mergeNossaTicketObservation } from '../../contracts/src/nossa-ticket-merge';
import {
	normalizeNossaWorkzoneCode, normalizedNossaWorkzoneSql, nossaWorkzoneHierarchyActiveSql,
	nossaWorkzoneHierarchySql, nossaWorkzoneRuleVersion, unmappedNossaWorkzoneFlag
} from './nossa-workzone-sql';
import { shouldKeepNossaTicketWatched } from './nossa-ticket-watch';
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
	readonly displayDetails?: NossaTicketDisplayDetails;
	readonly sourcePayload?: Readonly<Record<string, unknown>>;
}

export interface NossaTicketWriteBatchInput {
	readonly runId: string;
	readonly stream: NossaSyncStream;
	readonly sourceEndpoint: 'nossa' | 'nossa_closed';
	readonly observations: readonly NossaTicketWriteObservation[];
	/** Set false when the caller records the actual provider-page count after a multi-page scan. */
	readonly countPage?: boolean;
	readonly reportIncident?: string;
	/** Apply the conservative source clock comparison for historical discovery. */
	readonly fullOpenRecovery?: boolean;
	/** Historical scans may update only the ticket IDs enrolled before scanning. */
	readonly historicalCandidates?: ReadonlyMap<string, string>;
	/** Resolve all derived columns from merged state and the approved reference snapshot. */
	readonly derive: (state: Readonly<Record<string, unknown>>) => TicketDerivedFields;
}

export type NossaIncidentWriteDecision =
	| { readonly kind: 'inserted' | 'updated' | 'unchanged' }
	| { readonly kind: 'rejected'; readonly reason: string };

export interface NossaTicketWriteBatchResult {
	readonly inserted: number;
	readonly updated: number;
	readonly unchanged: number;
	readonly revision: number | null;
	readonly revisionAdvanced: boolean;
	readonly recoverySkipped?: { readonly stale: number; readonly conflicts: number; readonly outsideTarget: number };
	readonly recoveryIssueSamples?: readonly FullOpenRecoveryIssue[];
	readonly historicalAccepted?: readonly string[];
	readonly incidentDecision?: NossaIncidentWriteDecision;
}

const maximumWriteBatchSize = 500;
const protectedProperties = new Set(['id', 'createdAt', 'updatedAt', 'version']);
const ticketColumns = getTableColumns(tickets);
const propertyByDatabaseName = new Map(Object.entries(ticketColumns).map(([property, column]) => [column.name, property]));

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

function statusClock(value: unknown): number | null {
	const time = value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
	return Number.isFinite(time) ? time : null;
}

function preciseSourceClock(value: unknown): string | null {
	const parsed = parseSourceTimestamp(value instanceof Date ? value.toISOString() : value);
	return parsed.ok ? parsed.utcTimestamp : null;
}

export function acceptNossaWatchedStatus(previous: Readonly<Record<string, unknown>> | null, observation: NossaTicketWriteObservation): boolean {
	return !previous || watchedObservationRejection(previous, observation) === null;
}

function watchedObservationRejection(
	previous: Readonly<Record<string, unknown>>,
	observation: NossaTicketWriteObservation,
	preferClosedOnTie = false
): string | null {
	const before = preciseSourceClock(previous.statusAt);
	const incoming = preciseSourceClock(observation.fields.statusAt);
	const savedUpdate = preciseSourceClock(previous.sourceUpdatedAt);
	const sourceUpdate = preciseSourceClock(observation.fields.sourceUpdatedAt);
	if (incoming && before && incoming < before) return 'stale_status_date';
	if (previous.status !== observation.status) {
		if (!incoming) return 'missing_status_date';
		// An imported ticket can have no provider version to defend on its first dated observation.
		const firstLegacyObservation = previous.dataOrigin === 'legacy' && !previous.firstSourceSeenAt && !savedUpdate;
		if (!before && !firstLegacyObservation && (!savedUpdate || incoming <= savedUpdate)) return 'missing_status_date';
		if (incoming === before && !(preferClosedOnTie && observation.status === 'CLOSED')) return 'conflicting_status_date';
		return null;
	}
	if (savedUpdate && sourceUpdate && sourceUpdate < savedUpdate && !(incoming && before && incoming > before))
		return 'stale_source_update';
	const savedWorkLog = preciseSourceClock(previous.lastWorkLogAt);
	const sourceWorkLog = preciseSourceClock(observation.fields.lastWorkLogAt);
	if (savedWorkLog && sourceWorkLog && sourceWorkLog < savedWorkLog) return 'stale_work_log';
	return null;
}

/** Historical discovery may advance a canonical row only with compatible source clocks. */
function decideNossaFullOpenRecoveryWrite(previous: Readonly<Record<string, unknown>> | null, observation: NossaTicketWriteObservation): string | null {
	const incoming = parseSourceTimestamp(observation.fields.statusAt);
	if (!incoming.ok) return 'missing_status_date';
	if (!previous) return null;
	const stored = parseSourceTimestamp(previous.statusAt);
	if (!stored.ok) return 'missing_local_status_date';
	if (incoming.utcTimestamp < stored.utcTimestamp) return 'stale_status_date';
	const beforeUpdate = parseSourceTimestamp(previous.sourceUpdatedAt);
	const incomingUpdate = parseSourceTimestamp(observation.fields.sourceUpdatedAt);
	const sameStatusTime = incoming.utcTimestamp === stored.utcTimestamp;
	if (sameStatusTime && previous.status !== observation.status) return 'conflicting_status_date';
	const sameHash = previous.sourceHash === `\\x${sourceHash(observation).toString('hex')}`;
	if (sameHash) return null;
	if (beforeUpdate.ok && (!incomingUpdate.ok || incomingUpdate.utcTimestamp < beforeUpdate.utcTimestamp)) {
		return sameStatusTime && incomingUpdate.ok ? 'stale_source_update' : 'conflicting_source_update';
	}
	if (sameStatusTime && (!incomingUpdate.ok || (beforeUpdate.ok && incomingUpdate.utcTimestamp <= beforeUpdate.utcTimestamp))) return 'conflicting_source_update';
	return null;
}

/** Apply a bounded canonical batch under the migration/sync writer lock. This function never advances coverage. */
export async function writeNossaTicketBatch(
	database: SQL,
	input: NossaTicketWriteBatchInput,
	outerTransaction?: TransactionSQL
): Promise<NossaTicketWriteBatchResult> {
	const incidents = validateBatch(input);
	const apply = async (transaction: TransactionSQL): Promise<NossaTicketWriteBatchResult> => {
		const [lock] = await transaction`SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
		if (!lock?.acquired) throw new Error('ticket_writer_busy');
		const [run] = await transaction`SELECT id,origin FROM public.sync_runs WHERE id=${input.runId}::uuid AND stream=${input.stream} AND status='running' FOR UPDATE`;
		if (!run) throw new Error('nossa_sync_run_not_running');
		const existingRows = await transaction`SELECT to_jsonb(t) AS ticket_state, w.ticket_id IS NOT NULL AS watched FROM public.tickets t LEFT JOIN public.nossa_ticket_watch w ON w.ticket_id=t.id WHERE t.incident = ANY(${incidents}::text[])
			AND (${!(input.fullOpenRecovery && input.sourceEndpoint === 'nossa_closed')} OR t.lifecycle='open') FOR UPDATE OF t`;
		const existingByIncident = new Map<string, Readonly<Record<string, unknown>>>();
		const watched = new Set<string>();
		for (const row of existingRows) {
			const state = camelizeTicketState(row.ticket_state);
			const incident = state.incident;
			if (typeof incident !== 'string') throw new Error('invalid_nossa_ticket_state');
			existingByIncident.set(incident, state);
			if (row.watched) watched.add(incident);
		}

		const observedAt = new Date();
		const skipped = { stale: 0, conflicts: 0, outsideTarget: 0 };
		const rejectedWatched: { incident: string; reason: string }[] = [];
		let incidentDecision: NossaIncidentWriteDecision | undefined;
		const outcome = () => incidentDecision ? { incidentDecision } : {};
		const recoveryIssueSamples: FullOpenRecoveryIssue[] = [];
		const recoveryResult = input.fullOpenRecovery ? { recoverySkipped: skipped, recoveryIssueSamples } : {};
		const accepted = input.observations.filter((observation) => {
			const previous = existingByIncident.get(observation.incident) ?? null;
			if (input.fullOpenRecovery) {
				// Closed recovery repairs tickets that are still open locally.
				if (input.sourceEndpoint === 'nossa_closed' &&
					(previous?.lifecycle !== 'open' || observation.status !== 'CLOSED')) {
					skipped.outsideTarget++;
					return false;
				}
				const decision = decideNossaFullOpenRecoveryWrite(previous, observation);
				if (decision?.startsWith('stale_')) skipped.stale++;
				else if (decision) {
					skipped.conflicts++;
					if (recoveryIssueSamples.length < fullOpenRecoveryIssueLimit && /^[A-Z0-9_-]{1,100}$/.test(observation.incident)) {
						recoveryIssueSamples.push({ incident: observation.incident, reason: decision });
					}
				}
				return decision === null;
			}
			if (input.historicalCandidates) {
				if (!previous || previous.id !== input.historicalCandidates.get(observation.incident)) return false;
				const incoming = parseSourceTimestamp(observation.fields.statusAt);
				const storedStatus = parseSourceTimestamp(previous.statusAt);
				const storedUpdate = parseSourceTimestamp(previous.sourceUpdatedAt);
				const incomingUpdate = parseSourceTimestamp(observation.fields.sourceUpdatedAt);
				if (!incoming.ok) return false;
				if (!storedStatus.ok) return !storedUpdate.ok || incoming.utcTimestamp >= storedUpdate.utcTimestamp;
				if (incoming.utcTimestamp !== storedStatus.utcTimestamp) return incoming.utcTimestamp > storedStatus.utcTimestamp;
				return previous.status === observation.status &&
					(!storedUpdate.ok || (incomingUpdate.ok && incomingUpdate.utcTimestamp >= storedUpdate.utcTimestamp));
			}
			const routineOrManualLookup = run.origin === 'scheduled_poll' ||
				(run.origin === 'incident_review' && observation.incident === input.reportIncident);
			// The first NOSSA observation supersedes dates that came only from the import.
			if (routineOrManualLookup &&
				previous?.dataOrigin === 'legacy' && previous.firstSourceSeenAt == null && previous.sourceUpdatedAt == null &&
				preciseSourceClock(observation.fields.statusAt) !== null) return true;
			const preferClosedOnTie = routineOrManualLookup && input.sourceEndpoint === 'nossa_closed';
			const reason = previous ? watchedObservationRejection(previous, observation, preferClosedOnTie) : null;
			if (reason && watched.has(observation.incident)) rejectedWatched.push({ incident: observation.incident, reason });
			if (reason && observation.incident === input.reportIncident) incidentDecision = { kind: 'rejected', reason };
			return reason === null;
		});
		if (!input.fullOpenRecovery && !input.historicalCandidates && rejectedWatched.length > 0) await transaction.unsafe(`UPDATE public.nossa_ticket_watch w SET reason=v.reason,
			due_at=CASE WHEN w.completed_at IS NULL AND v.reason IN ('conflicting_status_date','missing_status_date')
				THEN LEAST(w.due_at,statement_timestamp()+interval '15 minutes') ELSE w.due_at END
			FROM jsonb_to_recordset($1::jsonb) AS v(incident text,reason text)
			JOIN public.tickets t ON t.incident=v.incident WHERE w.ticket_id=t.id`, [rejectedWatched]);
		if (accepted.length === 0) {
			await transaction`UPDATE public.sync_runs SET pages=pages+${input.countPage === false ? 0 : 1},
				fetched=fetched+${incidents.length},unchanged=unchanged+${incidents.length} WHERE id=${input.runId}::uuid`;
			return { inserted: 0, updated: 0, unchanged: incidents.length, revision: null, revisionAdvanced: false, ...recoveryResult, ...outcome(), ...(input.historicalCandidates ? { historicalAccepted: accepted.map(row => row.incident) } : {}) };
		}
		const mergedRows = accepted.map((observation) => {
			const previous = existingByIncident.get(observation.incident) ?? null;
			const merged = mergeNossaTicketObservation(previous, observation, (state) => ({ ...input.derive(state) }));
			const code = normalizeNossaWorkzoneCode(merged.sourceWorkzone);
			const hasExistingMapping = typeof previous?.workzoneId === 'string' &&
				code === normalizeNossaWorkzoneCode(previous.sourceWorkzone);
			return { observation, previous, merged, code, hasExistingMapping };
		});
		const codes = [...new Set(mergedRows.filter(row => !row.hasExistingMapping && row.code).map(row => row.code))];
		const byCode = new Map<string, string>();
		if (codes.length > 0) {
			const candidates = await transaction.unsafe<{ code: string; id: string }[]>(`
				SELECT normalized.code, (array_agg(w.id))[1] AS id
				${nossaWorkzoneHierarchySql}
				CROSS JOIN LATERAL (
					SELECT ${normalizedNossaWorkzoneSql('w.code')} AS code
				) normalized
				WHERE normalized.code = ANY($1::text[])
				GROUP BY normalized.code
				HAVING count(*) = 1 AND bool_and(${nossaWorkzoneHierarchyActiveSql})`, [codes]);
			for (const { code, id } of candidates) byCode.set(code, id);
		}
		const rows = mergedRows.map(({ observation, previous, merged, code, hasExistingMapping }) => {
			const workzoneId = hasExistingMapping ? previous?.workzoneId : byCode.get(code) ?? null;
			const qualityFlags = Array.isArray(merged.qualityFlags)
				? merged.qualityFlags.filter(flag => flag !== unmappedNossaWorkzoneFlag) : [];
			if (workzoneId === null) qualityFlags.push(unmappedNossaWorkzoneFlag);
			const ruleVersion = typeof merged.ruleVersion === 'string' && merged.ruleVersion.length > 0
				? `${merged.ruleVersion}+${nossaWorkzoneRuleVersion}` : merged.ruleVersion;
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
		const insertSql = `INSERT INTO public.tickets (${insertColumns}) SELECT ${selectColumns} FROM jsonb_array_elements($1::jsonb) AS payload(value) CROSS JOIN LATERAL jsonb_populate_record(NULL::public.tickets,payload.value) AS incoming ORDER BY incoming."incident" ON CONFLICT ("incident") DO UPDATE SET ${setClause}, "version"=public.tickets."version"+1, "updated_at"=transaction_timestamp(), "first_source_seen_at"=COALESCE(public.tickets."first_source_seen_at",EXCLUDED."first_source_seen_at") WHERE (${comparison}) ${input.fullOpenRecovery ? 'AND public.tickets.source_hash IS DISTINCT FROM EXCLUDED.source_hash' : ''} RETURNING id,incident,status,lifecycle,status_at,version`;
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
		if (input.reportIncident && !incidentDecision && accepted.some(row => row.incident === input.reportIncident)) {
			const changed = returned.some(row => row.incident === input.reportIncident);
			incidentDecision = { kind: changed ? existingByIncident.has(input.reportIncident) ? 'updated' : 'inserted' : 'unchanged' };
		}
		const unchanged = incidents.length - returned.length;
		const verified = accepted.map(observation => ({
			incident: observation.incident,
			terminal: observation.status === 'CLOSED' && statusClock(observation.fields.statusAt) !== null,
			confirmable: observation.status !== 'CLOSED' || statusClock(observation.fields.statusAt) !== null,
			watch: shouldKeepNossaTicketWatched(observation.status, watched.has(observation.incident)),
			reconciliation: run.origin === 'reconciliation'
		}));
		// Verification metadata is independent of content version and SSE notifications.
		await transaction.unsafe(`WITH verified AS MATERIALIZED (
			SELECT t.id, v.terminal, v.confirmable, v.watch, v.reconciliation
			FROM jsonb_to_recordset($1::jsonb) AS v(incident text,terminal boolean,confirmable boolean,watch boolean,reconciliation boolean)
			JOIN public.tickets t ON t.incident=v.incident
			WHERE t.incident ~ '^[A-Z0-9_-]{1,32}$'
		)
		INSERT INTO public.nossa_ticket_watch (ticket_id,due_at,verified_at,reconciled_at,completed_at)
		SELECT v.id, transaction_timestamp()+interval '1 day', transaction_timestamp(),
			CASE WHEN v.reconciliation THEN transaction_timestamp() ELSE NULL END,
			CASE WHEN v.terminal THEN transaction_timestamp() ELSE NULL END
		FROM verified v LEFT JOIN public.nossa_ticket_watch w ON w.ticket_id=v.id
		WHERE v.confirmable AND v.watch
		ON CONFLICT (ticket_id) DO UPDATE SET due_at=EXCLUDED.due_at,verified_at=EXCLUDED.verified_at,
			reconciled_at=COALESCE(EXCLUDED.reconciled_at,public.nossa_ticket_watch.reconciled_at),
			completed_at=EXCLUDED.completed_at,failures=0,reason=NULL
		WHERE ${input.fullOpenRecovery ? "public.nossa_ticket_watch.due_at <= transaction_timestamp() OR public.nossa_ticket_watch.verified_at IS NULL OR (public.nossa_ticket_watch.completed_at IS NULL) <> (EXCLUDED.completed_at IS NULL)" : "true"}`, [verified]);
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
			const updatedRun = await transaction`UPDATE public.sync_runs SET pages=pages+${input.countPage === false ? 0 : 1},fetched=fetched+${incidents.length},inserted=inserted+${inserted},updated=updated+${updated},unchanged=unchanged+${unchanged} WHERE id=${input.runId}::uuid AND stream=${input.stream} AND status='running' RETURNING id`;
			if (updatedRun.length !== 1) throw new Error('nossa_sync_run_changed');
			return { inserted, updated, unchanged, revision: Number(revision.revision), revisionAdvanced: true, ...recoveryResult, ...outcome(), ...(input.historicalCandidates ? { historicalAccepted: accepted.map(row => row.incident) } : {}) };
		}
		const updatedRun = await transaction`UPDATE public.sync_runs SET pages=pages+${input.countPage === false ? 0 : 1},fetched=fetched+${incidents.length},unchanged=unchanged+${unchanged} WHERE id=${input.runId}::uuid AND stream=${input.stream} AND status='running' RETURNING id`;
		if (updatedRun.length !== 1) throw new Error('nossa_sync_run_changed');
		return { inserted, updated, unchanged, revision: null, revisionAdvanced: false, ...recoveryResult, ...outcome(), ...(input.historicalCandidates ? { historicalAccepted: accepted.map(row => row.incident) } : {}) };
	};
	return outerTransaction ? apply(outerTransaction) : database.begin(apply);
}
