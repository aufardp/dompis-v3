import { expect, test } from 'bun:test';
import {
	createLegacyWorkzoneIdByNormalizedName,
	normalizeLegacyWorkzoneName
} from './legacy-workzone-map';

const firstWorkzoneId = '00000000-0000-7000-8000-000000000001';
const secondWorkzoneId = '00000000-0000-7000-8000-000000000002';

test('normalizes only surrounding whitespace and letter case for direct matching', () => {
	expect(normalizeLegacyWorkzoneName(' Surabaya Utara ')).toBe('SURABAYA UTARA');
	expect(normalizeLegacyWorkzoneName('   ')).toBeNull();
	expect(normalizeLegacyWorkzoneName(null)).toBeNull();
});

test('builds one deterministic direct-name map and does not infer parent paths', () => {
	const workzoneIdsByNormalizedName = createLegacyWorkzoneIdByNormalizedName([
		{ workzoneName: 'Surabaya Utara', workzoneId: firstWorkzoneId },
		{ workzoneName: 'Surabaya Selatan', workzoneId: secondWorkzoneId }
	]);

	expect(workzoneIdsByNormalizedName.get('SURABAYA UTARA')).toBe(firstWorkzoneId);
	expect(workzoneIdsByNormalizedName.has('REG-5/SURABAYA UTARA')).toBe(false);
});

test('rejects blank and duplicate normalized Workzone names without exposing source values', () => {
	expect(() => createLegacyWorkzoneIdByNormalizedName([
		{ workzoneName: ' ', workzoneId: firstWorkzoneId }
	])).toThrow('legacy_workzone_name_blank');

	expect(() => createLegacyWorkzoneIdByNormalizedName([
		{ workzoneName: 'Surabaya Utara', workzoneId: firstWorkzoneId },
		{ workzoneName: ' SURABAYA UTARA ', workzoneId: secondWorkzoneId }
	])).toThrow('duplicate_legacy_workzone_name');
});
