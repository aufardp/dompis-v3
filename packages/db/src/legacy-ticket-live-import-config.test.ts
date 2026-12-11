import { expect, test } from 'bun:test';
import {
	areLegacyLivePostgresRolesSeparated,
	isLegacyMysqlGrantSetReadOnly,
	parseLegacyLiveImportArguments,
	getLegacyLiveSafeFailureDetails,
	getLegacyLivePostgresSqlOptions
} from './legacy-ticket-live-import-config';

test('defaults to dry-run and requires explicit manifest and target confirmation for apply', () => {
	expect(parseLegacyLiveImportArguments([])).toEqual({ ok: true, mode: 'dry-run', manifestPath: null });
	expect(parseLegacyLiveImportArguments(['--manifest', '/secure/run.json']))
		.toEqual({ ok: true, mode: 'dry-run', manifestPath: '/secure/run.json' });
	expect(parseLegacyLiveImportArguments(['--apply', '--manifest', '/secure/run.json']))
		.toEqual({ ok: false, error: 'legacy_live_apply_confirmation_required' });
	expect(parseLegacyLiveImportArguments([
		'--apply', '--manifest', '/secure/run.json', '--fingerprint', 'a'.repeat(64), '--confirm-target', 'dompis_v3'
	])).toEqual({
		ok: true, mode: 'apply', manifestPath: '/secure/run.json', manifestFingerprint: 'a'.repeat(64), targetConfirmation: 'dompis_v3'
	});
});

test('rejects unknown or conflicting flags without returning argument values', () => {
	expect(parseLegacyLiveImportArguments(['--apply', '--dry-run']))
		.toEqual({ ok: false, error: 'legacy_live_cli_arguments_invalid' });
	expect(parseLegacyLiveImportArguments(['--password', 'TOPSECRET']))
		.toEqual({ ok: false, error: 'legacy_live_cli_arguments_invalid' });
	const result = JSON.stringify(parseLegacyLiveImportArguments(['--password', 'TOPSECRET']));
	expect(result).not.toContain('TOPSECRET');
});

test('accepts only direct SELECT grants on ticket and source_vlookup', () => {
	expect(isLegacyMysqlGrantSetReadOnly([
		'GRANT USAGE ON *.* TO `reader`@`%`',
		'GRANT SELECT ON `dompis_db`.`ticket` TO `reader`@`%`',
		'GRANT SELECT ON `dompis_db`.`source_vlookup` TO `reader`@`%`'
	], 'dompis_db')).toBe(true);
	expect(isLegacyMysqlGrantSetReadOnly([
		'GRANT SELECT ON `dompis_db`.* TO `reader`@`%`'
	], 'dompis_db')).toBe(false);
	expect(isLegacyMysqlGrantSetReadOnly([
		'GRANT SELECT, UPDATE ON `dompis_db`.`ticket` TO `reader`@`%`'
	], 'dompis_db')).toBe(false);
});

test('requires separate PostgreSQL control and batch-writer identities', () => {
	expect(areLegacyLivePostgresRolesSeparated('dompis_ticket_writer', 'dompis_migration_control')).toBe(true);
	expect(areLegacyLivePostgresRolesSeparated('dompis_ticket_writer', 'dompis_ticket_writer')).toBe(false);
	expect(areLegacyLivePostgresRolesSeparated('', 'dompis_migration_control')).toBe(false);
});

test('returns safe stage and database codes without exposing raw error messages', () => {
	const failure = getLegacyLiveSafeFailureDetails({
		message: 'password=private SELECT * FROM tickets', code: 'ERR_MYSQL_SERVER_ERROR', errno: 1231, sqlState: '42000'
	}, 'writer_role_preflight');
	expect(failure).toEqual({
		errorCode: 'legacy_live_import_failed', stage: 'writer_role_preflight',
		databaseErrorCode: '42000', databaseErrorNumber: 1231, driverErrorCode: 'ERR_MYSQL_SERVER_ERROR'
	});
	expect(JSON.stringify(failure)).not.toContain('private');
});

test('requires TLS for the restricted PostgreSQL importer roles', () => {
	expect(getLegacyLivePostgresSqlOptions()).toEqual({ max: 1, connectionTimeout: 5, tls: 'require' });
});
