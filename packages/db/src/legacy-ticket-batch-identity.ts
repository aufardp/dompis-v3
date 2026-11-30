export type LegacyTicketBatchDisposition = 'imported' | 'merged' | 'quarantined' | 'excluded';

export interface LegacyTicketSourceIdentity {
	readonly legacyTicketId: number;
}

export interface LegacyTicketArchiveIdentity {
	readonly legacyTicketId: number;
	readonly disposition: LegacyTicketBatchDisposition;
	readonly targetTicketId: string | null;
	readonly reasonCode: string | null;
}

export type LegacyTicketBatchIdentityError =
	| 'invalid_legacy_ticket_id'
	| 'duplicate_source_ticket_id'
	| 'duplicate_archive_ticket_id'
	| 'archive_ticket_without_source'
	| 'source_ticket_without_archive'
	| 'invalid_target_ticket_id'
	| 'missing_disposition_reason'
	| 'unexpected_target_ticket_id';

export type LegacyTicketBatchIdentityResult =
	| { readonly ok: true; readonly sourceRows: number; readonly archiveRows: number }
	| { readonly ok: false; readonly errors: readonly LegacyTicketBatchIdentityError[] };

const uuidVersionSevenPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidLegacyTicketId(legacyTicketId: number): boolean {
	return Number.isSafeInteger(legacyTicketId) && legacyTicketId > 0;
}

/**
 * Validates one bounded ETL batch by legacy row identity. It reports aggregate
 * reason codes only and never returns or logs source values.
 */
export function validateLegacyTicketBatchIdentity(
	sourceRows: readonly LegacyTicketSourceIdentity[],
	archiveRows: readonly LegacyTicketArchiveIdentity[]
): LegacyTicketBatchIdentityResult {
	const errors = new Set<LegacyTicketBatchIdentityError>();
	const sourceIds = new Set<number>();
	const archivedIds = new Set<number>();

	for (const sourceRow of sourceRows) {
		if (!isValidLegacyTicketId(sourceRow.legacyTicketId)) {
			errors.add('invalid_legacy_ticket_id');
			continue;
		}
		if (sourceIds.has(sourceRow.legacyTicketId)) errors.add('duplicate_source_ticket_id');
		sourceIds.add(sourceRow.legacyTicketId);
	}

	for (const archiveRow of archiveRows) {
		if (!isValidLegacyTicketId(archiveRow.legacyTicketId)) {
			errors.add('invalid_legacy_ticket_id');
			continue;
		}
		if (archivedIds.has(archiveRow.legacyTicketId)) errors.add('duplicate_archive_ticket_id');
		archivedIds.add(archiveRow.legacyTicketId);

		if (archiveRow.disposition === 'imported' || archiveRow.disposition === 'merged') {
			if (!archiveRow.targetTicketId || !uuidVersionSevenPattern.test(archiveRow.targetTicketId)) {
				errors.add('invalid_target_ticket_id');
			}
		} else if (archiveRow.targetTicketId !== null) {
			errors.add('unexpected_target_ticket_id');
		}

		if (archiveRow.disposition !== 'imported' && !archiveRow.reasonCode?.trim()) {
			errors.add('missing_disposition_reason');
		}
	}

	if (archiveRows.some((archiveRow) => isValidLegacyTicketId(archiveRow.legacyTicketId) && !sourceIds.has(archiveRow.legacyTicketId))) {
		errors.add('archive_ticket_without_source');
	}
	if (sourceRows.some((sourceRow) => isValidLegacyTicketId(sourceRow.legacyTicketId) && !archivedIds.has(sourceRow.legacyTicketId))) {
		errors.add('source_ticket_without_archive');
	}

	return errors.size > 0
		? { ok: false, errors: [...errors].sort() }
		: { ok: true, sourceRows: sourceRows.length, archiveRows: archiveRows.length };
}
