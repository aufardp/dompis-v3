import { expect, test } from 'bun:test';
import { legacyLiveImportInternal } from './legacy-ticket-live-import';

test('parses only PostgreSQL target URLs and returns no credentials', () => {
	expect(legacyLiveImportInternal.parsePgTargetAddress(
		'postgresql://writer:topsecret@192.168.88.7:5432/dompis_v3'
	)).toEqual({ host: '192.168.88.7', port: 5432, database: 'dompis_v3' });
	const result = JSON.stringify(legacyLiveImportInternal.parsePgTargetAddress(
		'postgresql://writer:topsecret@192.168.88.7:5432/dompis_v3'
	));
	expect(result).not.toContain('topsecret');
	expect(() => legacyLiveImportInternal.parsePgTargetAddress('mysql://reader:secret@db:3306/dompis_db'))
		.toThrow('legacy_live_target_url_invalid');
});

test('requires identical endpoint identity for control and writer roles', () => {
	const same = { host: '192.168.88.7', port: 5432, database: 'dompis_v3' };
	expect(() => legacyLiveImportInternal.assertSamePgTarget(same, { ...same })).not.toThrow();
	expect(() => legacyLiveImportInternal.assertSamePgTarget(same, { ...same, database: 'other_db' }))
		.toThrow('legacy_live_target_connections_mismatch');
});
