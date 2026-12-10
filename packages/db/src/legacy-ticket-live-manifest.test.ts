import { expect, test } from 'bun:test';
import {
	createLegacyLivePageSha256,
	fingerprintLegacyLiveImportManifest,
	type LegacyLiveImportManifest
} from './legacy-ticket-live-manifest';

const validManifest: LegacyLiveImportManifest = {
	format: 'dompis-live-mysql-ticket-v1',
	snapshotId: 'old-dompis-ticket-2026-12-10',
	capturedAt: '2026-12-10T07:00:00Z',
	source: {
		host: '192.168.88.9', port: 3306, database: 'dompis_db',
		schemaSha256: 'a'.repeat(64), rowCount: 2, highWaterLegacyTicketId: 8,
		sourceVlookupSha256: 'b'.repeat(64), normalizedIncidentCollisionGroups: 0
	},
	target: { host: '192.168.88.7', port: 5432, database: 'dompis_v3', workzoneMappingSha256: 'e'.repeat(64) },
	pages: [
		{ firstLegacyTicketId: 2, lastLegacyTicketId: 3, rowCount: 1, sha256: 'c'.repeat(64) },
		{ firstLegacyTicketId: 8, lastLegacyTicketId: 8, rowCount: 1, sha256: 'd'.repeat(64) }
	]
};

test('fingerprints a direct-source manifest deterministically without credential fields', () => {
	const result = fingerprintLegacyLiveImportManifest(validManifest);
	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect(result.fingerprint).toHaveLength(64);
	expect(fingerprintLegacyLiveImportManifest(structuredClone(validManifest))).toEqual(result);
	expect(JSON.stringify(validManifest)).not.toMatch(/password|secret|payload/i);
});

test('rejects row accounting, page order, database identity, and malformed checksum errors', () => {
	expect(fingerprintLegacyLiveImportManifest({ ...validManifest, source: { ...validManifest.source, rowCount: 3 } }))
		.toEqual({ ok: false, errors: ['live_manifest_row_accounting_invalid'] });
	expect(fingerprintLegacyLiveImportManifest({
		...validManifest,
		pages: [validManifest.pages[1]!, validManifest.pages[0]!]
	})).toEqual({ ok: false, errors: ['live_manifest_page_order_invalid', 'live_manifest_row_accounting_invalid'] });
	expect(fingerprintLegacyLiveImportManifest({
		...validManifest,
		target: { ...validManifest.target, database: 'dompis_wrong' }
	})).toEqual({ ok: false, errors: ['live_manifest_target_invalid'] });
	expect(fingerprintLegacyLiveImportManifest({
		...validManifest,
		source: { ...validManifest.source, schemaSha256: 'bad' }
	})).toEqual({ ok: false, errors: ['live_manifest_hash_invalid'] });
});

test('hashes page rows without retaining their values in output', () => {
	const hash = createLegacyLivePageSha256(['["ROW",1,"PRIVATE"]']);
	expect(hash).toMatch(/^[a-f0-9]{64}$/);
	expect(hash).not.toContain('PRIVATE');
});
