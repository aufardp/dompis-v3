import { createHash } from 'node:crypto';

export const registeredLegacyMigrationTables = [
	'area', 'branch', 'region', 'roles', 'service_area', 'source_vlookup', 'ticket',
	'user_area', 'user_branch', 'user_region', 'user_sa', 'users'
] as const;

export interface LegacyMigrationSnapshotManifest {
	readonly snapshotId: string;
	readonly sourceIdentity: string;
	readonly capturedAt: string;
	readonly sourceSchemaSha256: string;
	readonly ticketRowCount: number;
	readonly highWaterLegacyTicketId: number;
	readonly capturedTables: readonly string[];
}

export type LegacyMigrationManifestError =
	| 'invalid_snapshot_id'
	| 'unregistered_source_identity'
	| 'invalid_capture_timestamp'
	| 'invalid_source_schema_hash'
	| 'invalid_ticket_row_count'
	| 'invalid_high_water_legacy_ticket_id'
	| 'registered_table_set_mismatch';

export type LegacyMigrationManifestResult =
	| { readonly ok: true; readonly fingerprint: string }
	| { readonly ok: false; readonly errors: readonly LegacyMigrationManifestError[] };

const registeredSourceIdentity = 'mysql_baru/dompis_db';
const snapshotIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const timestampWithExplicitOffsetPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const sha256HexPattern = /^[0-9a-f]{64}$/i;

function isValidTimestampWithExplicitOffset(value: string): boolean {
	if (!timestampWithExplicitOffsetPattern.test(value) || !Number.isFinite(Date.parse(value))) return false;
	const timestampParts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(value);
	if (!timestampParts) return false;
	const year = Number(timestampParts[1]);
	const month = Number(timestampParts[2]);
	const day = Number(timestampParts[3]);
	const hour = Number(timestampParts[4]);
	const minute = Number(timestampParts[5]);
	const second = Number(timestampParts[6]);
	const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
	if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth ||
		hour > 23 || minute > 59 || second > 59) return false;

	const offsetParts = /([+-])(\d{2}):(\d{2})$/.exec(value);
	if (!offsetParts) return true;
	const offsetHour = Number(offsetParts[2]);
	const offsetMinute = Number(offsetParts[3]);
	return offsetHour <= 14 && offsetMinute <= 59 && (offsetHour < 14 || offsetMinute === 0);
}

function hasRegisteredTableSet(capturedTables: readonly string[]): boolean {
	if (capturedTables.length !== registeredLegacyMigrationTables.length) return false;
	const uniqueCapturedTables = new Set(capturedTables);
	if (uniqueCapturedTables.size !== registeredLegacyMigrationTables.length) return false;
	return registeredLegacyMigrationTables.every((tableName) => uniqueCapturedTables.has(tableName));
}

/** Validate and fingerprint immutable snapshot identity without returning manifest values. */
export function fingerprintLegacyMigrationManifest(
	manifest: LegacyMigrationSnapshotManifest
): LegacyMigrationManifestResult {
	const errors = new Set<LegacyMigrationManifestError>();
	if (!snapshotIdPattern.test(manifest.snapshotId)) errors.add('invalid_snapshot_id');
	if (manifest.sourceIdentity !== registeredSourceIdentity) errors.add('unregistered_source_identity');
	if (!isValidTimestampWithExplicitOffset(manifest.capturedAt)) errors.add('invalid_capture_timestamp');
	if (!sha256HexPattern.test(manifest.sourceSchemaSha256)) errors.add('invalid_source_schema_hash');
	if (!Number.isSafeInteger(manifest.ticketRowCount) || manifest.ticketRowCount < 0) {
		errors.add('invalid_ticket_row_count');
	}
	if (!Number.isSafeInteger(manifest.highWaterLegacyTicketId) || manifest.highWaterLegacyTicketId < 0 ||
		(manifest.ticketRowCount !== 0 && manifest.highWaterLegacyTicketId === 0)) {
		errors.add('invalid_high_water_legacy_ticket_id');
	}
	if (!hasRegisteredTableSet(manifest.capturedTables)) errors.add('registered_table_set_mismatch');
	if (errors.size > 0) return { ok: false, errors: [...errors].sort() };

	const canonicalManifest = {
		snapshotId: manifest.snapshotId,
		sourceIdentity: manifest.sourceIdentity,
		capturedAt: manifest.capturedAt,
		sourceSchemaSha256: manifest.sourceSchemaSha256.toLowerCase(),
		ticketRowCount: manifest.ticketRowCount,
		highWaterLegacyTicketId: manifest.highWaterLegacyTicketId,
		capturedTables: [...manifest.capturedTables].sort()
	};
	const fingerprint = createHash('sha256').update(JSON.stringify(canonicalManifest), 'utf8').digest('hex');
	return { ok: true, fingerprint };
}
