import { expect, test } from 'bun:test';
import { fingerprintLegacyMigrationManifest, registeredLegacyMigrationTables } from './legacy-migration-manifest';

const validManifest = {
	snapshotId: 'dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7',
	sourceIdentity: 'mysql_baru/dompis_db',
	capturedAt: '2026-11-29T02:19:33Z',
	sourceSchemaSha256: 'a'.repeat(64),
	ticketRowCount: 1_108_814,
	highWaterLegacyTicketId: 1_109_003,
	capturedTables: registeredLegacyMigrationTables
};

test('fingerprints a registered snapshot deterministically independent of table order and hash case', () => {
	const originalResult = fingerprintLegacyMigrationManifest(validManifest);
	const reorderedResult = fingerprintLegacyMigrationManifest({
		...validManifest,
		sourceSchemaSha256: validManifest.sourceSchemaSha256.toUpperCase(),
		capturedTables: [...validManifest.capturedTables].reverse()
	});

	expect(originalResult.ok).toBe(true);
	expect(reorderedResult).toEqual(originalResult);
});

test('rejects a different source identity or incomplete captured table set', () => {
	const manifestResult = fingerprintLegacyMigrationManifest({
		...validManifest,
		sourceIdentity: 'mysql_baru/other_database',
		capturedTables: validManifest.capturedTables.slice(1)
	});

	expect(manifestResult).toEqual({
		ok: false,
		errors: ['registered_table_set_mismatch', 'unregistered_source_identity']
	});
});

test('rejects malformed timestamps, schema hashes, row counts and high-water IDs', () => {
	const manifestResult = fingerprintLegacyMigrationManifest({
		...validManifest,
		capturedAt: '2026-11-29 02:19:33',
		sourceSchemaSha256: 'not-a-hash',
		ticketRowCount: -1,
		highWaterLegacyTicketId: 0
	});

	expect(manifestResult).toEqual({
		ok: false,
		errors: [
			'invalid_capture_timestamp', 'invalid_high_water_legacy_ticket_id',
			'invalid_source_schema_hash', 'invalid_ticket_row_count'
		]
	});
});

test('rejects a calendar-invalid capture date even when the timestamp parser can normalize it', () => {
	const manifestResult = fingerprintLegacyMigrationManifest({
		...validManifest,
		capturedAt: '2026-02-30T02:19:33Z'
	});

	expect(manifestResult).toEqual({ ok: false, errors: ['invalid_capture_timestamp'] });
});

test('does not include invalid manifest values in error output', () => {
	const manifestResult = fingerprintLegacyMigrationManifest({
		...validManifest,
		snapshotId: 'not a snapshot / customer payload',
		sourceIdentity: 'private-host/customer-database'
	});

	expect(JSON.stringify(manifestResult)).not.toContain('customer payload');
	expect(JSON.stringify(manifestResult)).not.toContain('private-host');
});
