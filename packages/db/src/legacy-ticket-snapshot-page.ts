import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';

export const maximumLegacyTicketSnapshotPageSize = 500;

export interface LegacyTicketSnapshotPage {
	readonly rows: readonly Readonly<Record<string, unknown>>[];
	readonly rowCount: number;
	readonly lastLegacyTicketId: number;
}

export type LegacyTicketSnapshotPageError =
	| 'invalid_snapshot_page_bounds'
	| 'invalid_snapshot_page_size'
	| 'snapshot_page_output_invalid'
	| 'snapshot_page_row_invalid'
	| 'snapshot_page_end_marker_invalid'
	| 'snapshot_page_order_invalid';

export type LegacyTicketSnapshotPageResult =
	| { readonly ok: true; readonly page: LegacyTicketSnapshotPage }
	| { readonly ok: false; readonly error: LegacyTicketSnapshotPageError };

function isSafeNonnegativeInteger(value: number): boolean {
	return Number.isSafeInteger(value) && value >= 0;
}

/** Build a static allowlisted MySQL keyset query bounded by row count. */
export function buildLegacyTicketSnapshotPageQuery(
	lastCommittedLegacyTicketId: number,
	snapshotHighWaterLegacyTicketId: number,
	pageSize: number = maximumLegacyTicketSnapshotPageSize
): string {
	if (!isSafeNonnegativeInteger(lastCommittedLegacyTicketId) ||
		!isSafeNonnegativeInteger(snapshotHighWaterLegacyTicketId) ||
		lastCommittedLegacyTicketId > snapshotHighWaterLegacyTicketId) {
		throw new Error('invalid_snapshot_page_bounds');
	}
	if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > maximumLegacyTicketSnapshotPageSize) {
		throw new Error('invalid_snapshot_page_size');
	}

	const encodedArchiveFields = legacyTicketArchiveFields.map(([fieldName]) => `\`${fieldName}\``).join(', ');
	return [
		`SELECT JSON_ARRAY('ROW', ${encodedArchiveFields}) FROM \`ticket\``,
		`WHERE \`id_ticket\` > ${lastCommittedLegacyTicketId} AND \`id_ticket\` <= ${snapshotHighWaterLegacyTicketId}`,
		`ORDER BY \`id_ticket\` ASC LIMIT ${pageSize};`,
		`SELECT JSON_ARRAY('END', COUNT(*), COALESCE(MAX(\`id_ticket\`), 0))`,
		`FROM (SELECT \`id_ticket\` FROM \`ticket\` WHERE \`id_ticket\` > ${lastCommittedLegacyTicketId}`,
		`  AND \`id_ticket\` <= ${snapshotHighWaterLegacyTicketId} ORDER BY \`id_ticket\` ASC LIMIT ${pageSize}) AS page_summary;`
	].join('\n');
}

/** Decode a mysql CLI page without returning any raw fields in parse errors. */
export function decodeLegacyTicketSnapshotPage(
	queryOutput: string,
	lastCommittedLegacyTicketId: number,
	pageSize: number = maximumLegacyTicketSnapshotPageSize
): LegacyTicketSnapshotPageResult {
	if (!isSafeNonnegativeInteger(lastCommittedLegacyTicketId) ||
		!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > maximumLegacyTicketSnapshotPageSize) {
		return { ok: false, error: 'invalid_snapshot_page_bounds' };
	}

	const outputLines = queryOutput.split(/\r?\n/).filter((line) => line.length > 0);
	if (outputLines.length === 0) return { ok: false, error: 'snapshot_page_output_invalid' };

	const rows: Array<Readonly<Record<string, unknown>>> = [];
	let previousLegacyTicketId = lastCommittedLegacyTicketId;
	let summaryRowCount: number | undefined;
	let summaryLastLegacyTicketId: number | undefined;
	for (const outputLine of outputLines) {
		let parsedRow: unknown;
		try {
			parsedRow = JSON.parse(outputLine) as unknown;
		} catch {
			return { ok: false, error: 'snapshot_page_output_invalid' };
		}
		if (!Array.isArray(parsedRow) || typeof parsedRow[0] !== 'string') {
			return { ok: false, error: 'snapshot_page_row_invalid' };
		}

		if (parsedRow[0] === 'ROW') {
			if (parsedRow.length !== legacyTicketArchiveFields.length + 1 || rows.length >= pageSize) {
				return { ok: false, error: 'snapshot_page_row_invalid' };
			}
			const archiveRow = Object.fromEntries(legacyTicketArchiveFields.map(([fieldName], fieldIndex) => [
				fieldName, parsedRow[fieldIndex + 1]
			]));
			const legacyTicketId = archiveRow.id_ticket;
			if (typeof legacyTicketId !== 'number' || !Number.isSafeInteger(legacyTicketId) ||
				legacyTicketId <= previousLegacyTicketId) {
				return { ok: false, error: 'snapshot_page_order_invalid' };
			}
			previousLegacyTicketId = legacyTicketId;
			rows.push(archiveRow);
			continue;
		}

		if (parsedRow[0] !== 'END' || parsedRow.length !== 3 || summaryRowCount !== undefined) {
			return { ok: false, error: 'snapshot_page_end_marker_invalid' };
		}
		const reportedRowCount = parsedRow[1];
		const reportedLastLegacyTicketId = parsedRow[2];
		if (typeof reportedRowCount !== 'number' || !Number.isSafeInteger(reportedRowCount) ||
			reportedRowCount < 0 || typeof reportedLastLegacyTicketId !== 'number' ||
			!Number.isSafeInteger(reportedLastLegacyTicketId)) {
			return { ok: false, error: 'snapshot_page_end_marker_invalid' };
		}
		summaryRowCount = reportedRowCount;
		summaryLastLegacyTicketId = reportedLastLegacyTicketId;
	}

	if (summaryRowCount === undefined || summaryLastLegacyTicketId === undefined || summaryRowCount !== rows.length ||
		(rows.length > 0 && summaryLastLegacyTicketId !== previousLegacyTicketId) ||
		(rows.length === 0 && summaryLastLegacyTicketId !== 0)) {
		return { ok: false, error: 'snapshot_page_end_marker_invalid' };
	}
	return {
		ok: true,
		page: {
			rows,
			rowCount: summaryRowCount,
			lastLegacyTicketId: summaryLastLegacyTicketId
		}
	};
}
