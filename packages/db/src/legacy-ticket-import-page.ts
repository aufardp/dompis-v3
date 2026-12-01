import { SQL } from 'bun';
import { encryptLegacyTicketArchive } from './legacy-ticket-archive-encryption';
import { projectLegacyTicketAttributes } from './legacy-ticket-attributes';
import { projectLegacyTicketTypeCandidate } from './legacy-ticket-type-projection';
import { transformLegacyTicketCore } from './legacy-ticket-core';
import type { createSourceVlookupResolver } from '../../contracts/src/source-vlookup';
import { projectTicketTtrCompliance } from '../../contracts/src/ticket-ttr-compliance-projection';
import { validateLegacyTicketProjectionColumnNames } from './legacy-ticket-target-contract';

interface LegacyImportPage {
	sourceRows: readonly Readonly<Record<string, unknown>>[];
	sourceVlookup: ReturnType<typeof createSourceVlookupResolver>;
	workzones: ReadonlyMap<string, string>;
	stream: string;
	runId: string;
	manifestFingerprint: string;
	previousId: number;
	highWaterId: number;
	archiveKey: Uint8Array;
	keyId: string;
}

/** Writes one verified snapshot page to a pre-created migration run and checkpoint. */
export async function importLegacyTicketPage(database: SQL, page: LegacyImportPage) {
	if (!page.stream.startsWith('legacy_migration:') || !/^[a-f0-9]{64}$/.test(page.manifestFingerprint) ||
		!Number.isSafeInteger(page.previousId) || page.previousId < 0 || !Number.isSafeInteger(page.highWaterId) ||
		page.sourceRows.length < 1 || page.sourceRows.length > 500) throw new Error('invalid_import_page');
	let lastId = page.previousId;
	const preparedRows = page.sourceRows.map(source => {
		const legacyId = source.id_ticket;
		if (typeof legacyId !== 'number' || !Number.isSafeInteger(legacyId) || legacyId <= lastId || legacyId > page.highWaterId)
			throw new Error('invalid_import_page_order');
		lastId = legacyId;
		const archive = encryptLegacyTicketArchive(source, page.archiveKey, page.keyId, { runId: page.runId, legacyTicketId: legacyId });
		// The archive encoder has verified the types and presence of every source field.
		function nullableText(field: string) { return source[field] as string | null; }
		const core = transformLegacyTicketCore({
			incident: source.incident as string, status: nullableText('status'), reportedDateText: nullableText('reported_date'),
			reportedDateUtcCompanion: nullableText('reported_date_dt'), resolvedDateUtc: nullableText('resolve_date'),
			closedDateUtc: nullableText('closed_at'), sourceWorkzone: nullableText('workzone')
		}, page.workzones);
		const archiveFields = { legacy_id: legacyId, envelope: archive.envelope, digest: archive.rowHash.toString('hex') };
		if (core.disposition === 'quarantined') return { ...archiveFields, ticket: null, reason: core.incidentError };
		if (source.is_manual === 1) {
			return { ...archiveFields, ticket: null, reason: 'manual_ticket_pending_eligibility_review' };
		}
		if (source.is_manual !== 0) throw new Error('invalid_manual_ticket_flag');
		const attributes = projectLegacyTicketAttributes(source);
		const types = projectLegacyTicketTypeCandidate(source, page.sourceVlookup);
		if (!types.ok) throw new Error(types.error);
		const ttrCompliance = projectTicketTtrCompliance({
			status: core.fields.status,
			customerSegment: attributes.customer_segment,
			customerType: attributes.customer_type,
			ticketTypeOne: types.classification.ticketTypeOne,
			ticketTypeTwo: types.classification.ticketTypeTwo,
			ticketIdGamas: nullableText('ticket_id_gamas'),
			reportedDate: core.fields.reportedAt,
			resolveDate: core.fields.resolvedAt
		});
		return { ...archiveFields, reason: null, ticket: {
			...attributes, incident: core.fields.incident, status: core.fields.status, lifecycle: core.fields.lifecycle,
			source_workzone: core.fields.sourceWorkzone, workzone_id: core.fields.workzoneId, reported_at: core.fields.reportedAt,
			closed_at: core.fields.closedAt, resolved_at: core.fields.resolvedAt, jenis_tiket_1: types.classification.ticketTypeOne,
			jenis_tiket_2: types.classification.ticketTypeTwo, kpi_seg: types.kpiSegment, operational_bucket: types.operationalBucket,
			sla_seconds: ttrCompliance.slaSeconds, ttr_deadline_at: ttrCompliance.deadlineAt,
			ttr_comply_status: ttrCompliance.status,
			quality_flags: [...core.fields.qualityFlags, ...attributes.quality_flags]
		} };
	});
	return database.begin(async transaction => {
		const [lock] = await transaction`SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
		if (!lock?.acquired) throw new Error('ticket_writer_busy');
		const [checkpoint] = await transaction`SELECT c.state FROM public.sync_checkpoints c JOIN public.sync_runs r ON r.id=c.last_run_id
			WHERE c.stream=${page.stream} AND r.id=${page.runId}::uuid AND r.stream='legacy_migration' FOR UPDATE OF c`;
		if (!Number.isSafeInteger(checkpoint?.state?.lastCommittedLegacyTicketId) || checkpoint.state.lastCommittedLegacyTicketId < 0 ||
			checkpoint.state.lastCommittedLegacyTicketId > page.highWaterId) throw new Error('migration_checkpoint_invalid');
		if (checkpoint.state.manifestFingerprint !== page.manifestFingerprint) throw new Error('migration_manifest_mismatch');
		const tickets = preparedRows.flatMap(row => row.ticket ? [row.ticket] : []);
		const archiveRows = preparedRows.map(row => ({legacy_id: row.legacy_id, incident: row.ticket?.incident ?? null,
			envelope: row.envelope, digest: row.digest, reason: row.reason}));
		if (checkpoint.state.lastCommittedLegacyTicketId !== page.previousId) {
			if (checkpoint.state.lastCommittedLegacyTicketId < lastId) throw new Error('migration_checkpoint_changed');
			const [verified] = await transaction`SELECT count(*)::int AS count FROM jsonb_to_recordset(${JSON.stringify(archiveRows)}::text::jsonb)
				AS incoming(legacy_id bigint, incident text, digest text, reason text) JOIN public.ticket_legacy_archive a
				ON a.legacy_ticket_id=incoming.legacy_id AND a.row_hash=decode(incoming.digest,'hex') AND a.run_id=${page.runId}::uuid
				LEFT JOIN public.tickets t ON t.id=a.ticket_id WHERE t.incident IS NOT DISTINCT FROM incoming.incident
				AND a.reason_code IS NOT DISTINCT FROM incoming.reason`;
			if (verified?.count !== preparedRows.length) throw new Error('migration_replay_conflict');
			return {lastId, replay: true};
		}
		if (tickets.length) {
			// Identifiers come exclusively from the fixed projection above. All source values are bound.
			const columns = Object.keys(tickets[0]!);
			const projectionColumnsValidation = validateLegacyTicketProjectionColumnNames(columns);
			if (!projectionColumnsValidation.ok) throw new Error(projectionColumnsValidation.error);
			const columnList = columns.map(column => '"' + column + '"').join(', ');
			await transaction.unsafe('INSERT INTO public.tickets (' + columnList + ',data_origin,migrated_at,rule_version) SELECT ' +
				columnList + ", 'legacy',transaction_timestamp(),'legacy-import-v1' FROM jsonb_populate_recordset(NULL::public.tickets,$1::text::jsonb) ORDER BY incident",
				[JSON.stringify(tickets)]);
		}
		const archived = await transaction`INSERT INTO public.ticket_legacy_archive (legacy_ticket_id,ticket_id,run_id,legacy_payload,disposition,reason_code,row_hash)
			SELECT incoming.legacy_id,t.id,${page.runId}::uuid,incoming.envelope,
			CASE WHEN incoming.reason IS NULL THEN 'imported' ELSE 'quarantined' END,incoming.reason,decode(incoming.digest,'hex')
			FROM jsonb_to_recordset(${JSON.stringify(archiveRows)}::text::jsonb) AS incoming(legacy_id bigint,incident text,envelope jsonb,digest text,reason text)
			LEFT JOIN public.tickets t ON t.incident=incoming.incident RETURNING legacy_ticket_id`;
		if (archived.length !== preparedRows.length) throw new Error('migration_archive_count_mismatch');
		const advanced = await transaction`UPDATE public.sync_checkpoints SET state=jsonb_set(state,'{lastCommittedLegacyTicketId}',to_jsonb(${lastId}::bigint))
			WHERE stream=${page.stream} AND last_run_id=${page.runId}::uuid RETURNING id`;
		if (advanced.length !== 1) throw new Error('migration_checkpoint_changed');
		return {lastId, replay: false};
	});
}
