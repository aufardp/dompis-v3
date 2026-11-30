import { encodeLegacyTicketArchive } from './legacy-ticket-archive';
import { transformLegacyTicketCore } from './legacy-ticket-core';

export type LegacyTicketBatchTransformError =
	| 'source_batch_size_exceeded'
	| 'invalid_legacy_ticket_id'
	| 'source_row_order_invalid'
	| 'source_row_after_checkpoint_invalid'
	| 'legacy_archive_invalid'
	| 'core_projection_invalid';

export interface LegacyTicketBatchTransformInput {
	readonly sourceRows: readonly Readonly<Record<string, unknown>>[];
	readonly lastCommittedLegacyTicketId: number;
	readonly workzoneIdsByNormalizedKey: ReadonlyMap<string, string>;
}

export type LegacyTicketBatchTransformResult =
	| {
			readonly ok: true;
			readonly sourceRows: number;
			readonly archiveValidatedRows: number;
			readonly candidateRows: number;
			readonly invalidIncidentRows: number;
			readonly invalidIncidentErrorCounts: readonly { readonly reason: string; readonly count: number }[];
			readonly qualityFlagCounts: readonly { readonly flag: string; readonly count: number }[];
			readonly lastLegacyTicketId: number;
	  }
	| { readonly ok: false; readonly errors: readonly LegacyTicketBatchTransformError[] };

const maximumLegacyTicketBatchSize = 500;

function readNullableText(row: Readonly<Record<string, unknown>>, fieldName: string): string | null | undefined {
	const fieldValue = row[fieldName];
	return fieldValue === null ? null : typeof fieldValue === 'string' ? fieldValue : undefined;
}

function projectCoreFields(row: Readonly<Record<string, unknown>>) {
	const incident = readNullableText(row, 'incident');
	const status = readNullableText(row, 'status');
	const reportedDateText = readNullableText(row, 'reported_date');
	const reportedDateUtcCompanion = readNullableText(row, 'reported_date_dt');
	const resolvedDateUtc = readNullableText(row, 'resolve_date');
	const closedDateUtc = readNullableText(row, 'closed_at');
	const sourceWorkzone = readNullableText(row, 'workzone');
	if (incident === null || incident === undefined || status === undefined || reportedDateText === undefined ||
		reportedDateUtcCompanion === undefined || resolvedDateUtc === undefined || closedDateUtc === undefined ||
		sourceWorkzone === undefined) return null;
	return {
		incident,
		status,
		reportedDateText,
		reportedDateUtcCompanion,
		resolvedDateUtc,
		closedDateUtc,
		sourceWorkzone
	};
}

/** Validate and transform one bounded page. It retains no row payload and never writes data. */
export function transformLegacyTicketBatch(
	input: LegacyTicketBatchTransformInput
): LegacyTicketBatchTransformResult {
	const errors = new Set<LegacyTicketBatchTransformError>();
	if (input.sourceRows.length > maximumLegacyTicketBatchSize) {
		return { ok: false, errors: ['source_batch_size_exceeded'] };
	}
	const qualityFlagCounts = new Map<string, number>();
	const invalidIncidentErrorCounts = new Map<string, number>();
	let archiveValidatedRows = 0;
	let candidateRows = 0;
	let invalidIncidentRows = 0;
	let lastLegacyTicketId = input.lastCommittedLegacyTicketId;

	if (!Number.isSafeInteger(input.lastCommittedLegacyTicketId) || input.lastCommittedLegacyTicketId < 0) {
		errors.add('source_row_after_checkpoint_invalid');
	}

	for (const sourceRow of input.sourceRows) {
		const legacyTicketId = sourceRow.id_ticket;
		if (typeof legacyTicketId !== 'number' || !Number.isSafeInteger(legacyTicketId) || legacyTicketId < 1) {
			errors.add('invalid_legacy_ticket_id');
			continue;
		}
		if (legacyTicketId <= lastLegacyTicketId) {
			errors.add(legacyTicketId <= input.lastCommittedLegacyTicketId
				? 'source_row_after_checkpoint_invalid'
				: 'source_row_order_invalid');
			continue;
		}
		lastLegacyTicketId = legacyTicketId;

		try {
			encodeLegacyTicketArchive(sourceRow);
			archiveValidatedRows += 1;
		} catch {
			errors.add('legacy_archive_invalid');
			continue;
		}

		const coreProjection = projectCoreFields(sourceRow);
		if (!coreProjection) {
			errors.add('core_projection_invalid');
			continue;
		}
		const transformedCore = transformLegacyTicketCore(coreProjection, input.workzoneIdsByNormalizedKey);
		if (transformedCore.disposition === 'quarantined') {
			invalidIncidentRows += 1;
			const incidentError = transformedCore.incidentError;
			invalidIncidentErrorCounts.set(incidentError, (invalidIncidentErrorCounts.get(incidentError) ?? 0) + 1);
			continue;
		}
		candidateRows += 1;
		for (const qualityFlag of transformedCore.fields.qualityFlags) {
			qualityFlagCounts.set(qualityFlag, (qualityFlagCounts.get(qualityFlag) ?? 0) + 1);
		}
	}

	if (errors.size > 0) return { ok: false, errors: [...errors].sort() };
	return {
		ok: true,
		sourceRows: input.sourceRows.length,
		archiveValidatedRows,
		candidateRows,
		invalidIncidentRows,
			invalidIncidentErrorCounts: [...invalidIncidentErrorCounts.entries()]
				.sort(([firstReason], [secondReason]) => firstReason.localeCompare(secondReason))
				.map(([reason, count]) => ({ reason, count })),
		qualityFlagCounts: [...qualityFlagCounts.entries()]
			.sort(([firstFlag], [secondFlag]) => firstFlag.localeCompare(secondFlag))
			.map(([flag, count]) => ({ flag, count })),
		lastLegacyTicketId
	};
}
