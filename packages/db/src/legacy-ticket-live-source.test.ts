import { expect, test } from 'bun:test';
import {
	getLegacyLiveMysqlSqlOptions,
	getLegacyLiveMysqlClientOptions,
	buildLegacyLiveTicketPageQuery,
	decodeLegacyLiveTicketPage,
	getLegacyLiveMysqlConnectionConfig
} from './legacy-ticket-live-source';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';

test('requires a MySQL URL with explicit database and valid port without exposing secrets', () => {
	expect(getLegacyLiveMysqlConnectionConfig({ LEGACY_MYSQL_READ_URL: 'postgres://user:secret@db:5432/dompis' }))
		.toEqual({ ok: false, error: 'legacy_mysql_url_invalid' });
	expect(getLegacyLiveMysqlConnectionConfig({ LEGACY_MYSQL_READ_URL: 'mysql://reader:secret@db:3306/old_dompis' }))
		.toEqual({ ok: true, config: { host: 'db', port: 3306, database: 'old_dompis', username: 'reader' } });
	expect(JSON.stringify(getLegacyLiveMysqlConnectionConfig({ LEGACY_MYSQL_READ_URL: 'mysql://reader:secret@db/old_dompis' })))
		.not.toContain('secret');
});

test('requires TLS for MySQL 8 password authentication without enabling public key retrieval', () => {
	expect(getLegacyLiveMysqlSqlOptions()).toEqual({ max: 1, connectionTimeout: 5, tls: 'require' });
});

test('decodes percent-encoded MySQL URL credentials before creating the client options', () => {
	const result = getLegacyLiveMysqlClientOptions({
		LEGACY_MYSQL_READ_URL: 'mysql://reader:p%40ss%2Fword%25%23@192.168.88.8:3306/dompis_db'
	});
	expect(result).toEqual({
		ok: true,
		options: {
			adapter: 'mysql', hostname: '192.168.88.8', port: 3306, database: 'dompis_db',
			username: 'reader', password: 'p@ss/word%#', max: 1, connectionTimeout: 5, tls: 'require'
		}
	});
});

test('builds bounded ordered keyset query with only allowlisted legacy fields', () => {
	const query = buildLegacyLiveTicketPageQuery(100, 900, 500);
	expect(query).toContain('FROM `ticket`');
	expect(query).toContain('WHERE `id_ticket` > 100 AND `id_ticket` <= 900');
	expect(query).toContain('ORDER BY `id_ticket` ASC LIMIT 500');
	expect(query).toContain("JSON_ARRAY('ROW'");
	expect(query).not.toContain('DROP');
	expect(() => buildLegacyLiveTicketPageQuery(-1, 900, 500)).toThrow('invalid_legacy_live_page_bounds');
	expect(() => buildLegacyLiveTicketPageQuery(0, 900, 501)).toThrow('invalid_legacy_live_page_size');
});

test('decodes a bounded source page and rejects malformed or out of range rows without echoing payload', () => {
	const row = Object.fromEntries(legacyTicketArchiveFields.map(([fieldName]) => [fieldName, null]));
	Object.assign(row, { id_ticket: 101, incident: 'INC-101' });
	const encoded = JSON.stringify(['ROW', ...legacyTicketArchiveFields.map(([fieldName]) => row[fieldName as keyof typeof row])]);
	expect(decodeLegacyLiveTicketPage([encoded], 100, 200))
		.toEqual({ ok: true, rows: [row], lastLegacyTicketId: 101 });
	expect(decodeLegacyLiveTicketPage(['not-json'], 100, 200))
		.toEqual({ ok: false, error: 'legacy_mysql_page_invalid' });
	const outOfRangeRow = Object.fromEntries(legacyTicketArchiveFields.map(([fieldName]) => [fieldName, null]));
	Object.assign(outOfRangeRow, { id_ticket: 201, incident: 'PRIVATE' });
	expect(decodeLegacyLiveTicketPage([
		JSON.stringify(['ROW', ...legacyTicketArchiveFields.map(([fieldName]) => outOfRangeRow[fieldName as keyof typeof outOfRangeRow])])
	], 100, 200))
		.toEqual({ ok: false, error: 'legacy_mysql_page_order_invalid' });
	const serialized = JSON.stringify(decodeLegacyLiveTicketPage(['PRIVATE CUSTOMER DATA'], 100, 200));
	expect(serialized).not.toContain('PRIVATE CUSTOMER DATA');
});
