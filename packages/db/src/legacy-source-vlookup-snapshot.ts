import type { SourceVlookupCatalogRow } from '../../contracts/src/source-vlookup';

export const maximumLegacySourceVlookupRows = 1_000;

export type LegacySourceVlookupSnapshotError =
	| 'source_vlookup_snapshot_size_invalid'
	| 'source_vlookup_snapshot_row_invalid';

export type LegacySourceVlookupSnapshotResult =
	| { readonly ok: true; readonly rows: readonly SourceVlookupCatalogRow[] }
	| { readonly ok: false; readonly error: LegacySourceVlookupSnapshotError };

/** Static JSON projection for the bounded lookup catalog in the registered MySQL snapshot. */
export function buildLegacySourceVlookupSnapshotQuery(): string {
	return [
		"SELECT JSON_ARRAY('LOOKUP', value_id, jenis_tiket, customer_type_key, jenis_tiket_2_val, realm_b2b, flag_1)",
		'FROM source_vlookup ORDER BY value_id, customer_type_key, realm_b2b;'
	].join('\n');
}

function isNullableText(value: unknown): value is string | null {
	return value === null || typeof value === 'string';
}

/** Decode a small catalog page without ever placing source mapping values in errors. */
export function decodeLegacySourceVlookupSnapshot(
	queryOutput: string,
	maximumRows: number = maximumLegacySourceVlookupRows
): LegacySourceVlookupSnapshotResult {
	if (!Number.isSafeInteger(maximumRows) || maximumRows < 1 || maximumRows > maximumLegacySourceVlookupRows) {
		return { ok: false, error: 'source_vlookup_snapshot_size_invalid' };
	}
	const outputLines = queryOutput.split(/\r?\n/).filter((outputLine) => outputLine.length > 0);
	if (outputLines.length > maximumRows) return { ok: false, error: 'source_vlookup_snapshot_size_invalid' };
	const rows: SourceVlookupCatalogRow[] = [];
	for (const outputLine of outputLines) {
		let parsedSnapshotRow: unknown;
		try {
			parsedSnapshotRow = JSON.parse(outputLine) as unknown;
		} catch {
			return { ok: false, error: 'source_vlookup_snapshot_row_invalid' };
		}
		if (!Array.isArray(parsedSnapshotRow) || parsedSnapshotRow.length !== 7 || parsedSnapshotRow[0] !== 'LOOKUP' ||
			typeof parsedSnapshotRow[1] !== 'number' || !Number.isSafeInteger(parsedSnapshotRow[1]) || parsedSnapshotRow[1] < 1 ||
			!isNullableText(parsedSnapshotRow[2]) || !isNullableText(parsedSnapshotRow[3]) ||
			!isNullableText(parsedSnapshotRow[4]) || !isNullableText(parsedSnapshotRow[5]) || !isNullableText(parsedSnapshotRow[6])) {
			return { ok: false, error: 'source_vlookup_snapshot_row_invalid' };
		}
		rows.push({
			sourceValueId: parsedSnapshotRow[1],
			ticketType: parsedSnapshotRow[2],
			customerTypeKey: parsedSnapshotRow[3],
			secondTicketTypeValue: parsedSnapshotRow[4],
			businessRealm: parsedSnapshotRow[5],
			firstFlagValue: parsedSnapshotRow[6]
		});
	}
	return { ok: true, rows };
}
