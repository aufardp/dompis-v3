export interface LegacyTicketRowAccountingInput {
	readonly sourceRows: number;
	readonly archiveRows: number;
	readonly importedRows: number;
	readonly mergedRows: number;
	readonly quarantinedRows: number;
	readonly excludedRows: number;
}

export type LegacyTicketRowAccountingError =
	| 'invalid_row_count'
	| 'row_count_overflow'
	| 'archive_source_row_mismatch'
	| 'disposition_row_mismatch';

export type LegacyTicketRowAccountingResult =
	| { readonly ok: true; readonly dispositionRows: number }
	| { readonly ok: false; readonly errors: readonly LegacyTicketRowAccountingError[] };

/** Validate that every source ticket has one retained archive row and one disposition. */
export function validateLegacyTicketRowAccounting(
	accounting: LegacyTicketRowAccountingInput
): LegacyTicketRowAccountingResult {
	const rowCounts = [
		accounting.sourceRows,
		accounting.archiveRows,
		accounting.importedRows,
		accounting.mergedRows,
		accounting.quarantinedRows,
		accounting.excludedRows
	];
	if (rowCounts.some((rowCount) => !Number.isSafeInteger(rowCount) || rowCount < 0)) {
		return { ok: false, errors: ['invalid_row_count'] };
	}

	const dispositionRows = accounting.importedRows + accounting.mergedRows +
		accounting.quarantinedRows + accounting.excludedRows;
	if (!Number.isSafeInteger(dispositionRows)) {
		return { ok: false, errors: ['row_count_overflow'] };
	}

	const errors: LegacyTicketRowAccountingError[] = [];
	if (accounting.archiveRows !== accounting.sourceRows) errors.push('archive_source_row_mismatch');
	if (dispositionRows !== accounting.sourceRows) errors.push('disposition_row_mismatch');
	if (errors.length > 0) return { ok: false, errors };
	return { ok: true, dispositionRows };
}
