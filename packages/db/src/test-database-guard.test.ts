import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';

test('accepts only a local database with an explicit disposable test name', () => {
	expect(getVerifiedTestDatabaseUrl(
		'postgresql://pakbreng@localhost:5432/dompis_v3_test_phase3a?host=%2Ftmp',
		'dompis_v3_test_phase3a'
	)).toBe('postgresql://pakbreng@localhost:5432/dompis_v3_test_phase3a?host=%2Ftmp');
});

test('rejects the persistent development database', () => {
	expect(() => getVerifiedTestDatabaseUrl(
		'postgresql://pakbreng@localhost:5432/dompis_v3?host=%2Ftmp',
		'dompis_v3'
	)).toThrow('test_database_target_rejected');
});

test('rejects mismatched explicit database names', () => {
	expect(() => getVerifiedTestDatabaseUrl(
		'postgresql://pakbreng@localhost:5432/dompis_v3_test_phase3a?host=%2Ftmp',
		'dompis_v3_test_another'
	)).toThrow('test_database_target_rejected');
});

test('rejects non-local database hosts and malformed URLs', () => {
	expect(() => getVerifiedTestDatabaseUrl(
		'postgresql://db.example.invalid:5432/dompis_v3_test_phase3a',
		'dompis_v3_test_phase3a'
	)).toThrow('test_database_target_rejected');
	expect(() => getVerifiedTestDatabaseUrl('not-a-url', 'dompis_v3_test_phase3a'))
		.toThrow('test_database_url_invalid');
});

test('rejects connection parameters that redirect a local-looking URL to a remote database', () => {
	expect(() => getVerifiedTestDatabaseUrl(
		'postgresql://pakbreng@localhost:5432/dompis_v3_test_phase3a?host=db.example.invalid',
		'dompis_v3_test_phase3a'
	)).toThrow('test_database_target_rejected');
	expect(() => getVerifiedTestDatabaseUrl(
		'postgresql://pakbreng@localhost:5432/dompis_v3_test_phase3a?hostaddr=203.0.113.10',
		'dompis_v3_test_phase3a'
	)).toThrow('test_database_target_rejected');
});
