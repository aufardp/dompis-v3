import { expect, test } from 'bun:test';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';
import { buildLegacyTicketSnapshotPageQuery, decodeLegacyTicketSnapshotPage } from './legacy-ticket-snapshot-page';

function encodePageOutput(rows: readonly Readonly<Record<string, unknown>>[]): string {
	const encodedRows = rows.map((sourceRow) => JSON.stringify([
		'ROW', ...legacyTicketArchiveFields.map(([fieldName]) => sourceRow[fieldName])
	]));
	const lastLegacyTicketId = rows.at(-1)?.id_ticket ?? 0;
	return [...encodedRows, JSON.stringify(['END', rows.length, lastLegacyTicketId])].join('\n');
}

test('builds a bounded allowlisted keyset query with numeric validated bounds', () => {
	const pageQuery = buildLegacyTicketSnapshotPageQuery(100, 10_000, 250);
	expect(pageQuery).toContain('WHERE `id_ticket` > 100 AND `id_ticket` <= 10000');
	expect(pageQuery).toContain('ORDER BY `id_ticket` ASC LIMIT 250');
	expect(pageQuery).toContain("JSON_ARRAY('ROW'");
	expect(pageQuery).toContain("JSON_ARRAY('END', COUNT(*), COALESCE(MAX(`id_ticket`), 0))");
	expect(pageQuery.match(/SELECT JSON_ARRAY\('ROW'/g)).toHaveLength(1);
	expect(pageQuery).not.toContain('OFFSET');
	expect(() => buildLegacyTicketSnapshotPageQuery(-1, 10_000)).toThrow('invalid_snapshot_page_bounds');
	expect(() => buildLegacyTicketSnapshotPageQuery(100, 10_000, 501)).toThrow('invalid_snapshot_page_size');
});

test('decodes ordered source rows and the summary marker without exposing raw data in errors', () => {
	const firstSourceRow = Object.fromEntries(legacyTicketArchiveFields.map(([fieldName]) => [fieldName, null]));
	Object.assign(firstSourceRow, { id_ticket: 101, incident: 'INC101' });
	const secondSourceRow = Object.fromEntries(legacyTicketArchiveFields.map(([fieldName]) => [fieldName, null]));
	Object.assign(secondSourceRow, { id_ticket: 104, incident: 'INC104' });
	const pageResult = decodeLegacyTicketSnapshotPage(encodePageOutput([firstSourceRow, secondSourceRow]), 100);

	expect(pageResult).toEqual({
		ok: true,
		page: { rows: [firstSourceRow, secondSourceRow], rowCount: 2, lastLegacyTicketId: 104 }
	});
});

test('accepts an empty final page and rejects count/order/marker mismatches', () => {
	expect(decodeLegacyTicketSnapshotPage(JSON.stringify(['END', 0, 0]), 104)).toEqual({
		ok: true,
		page: { rows: [], rowCount: 0, lastLegacyTicketId: 0 }
	});
	expect(decodeLegacyTicketSnapshotPage(JSON.stringify(['END', 1, 0]), 104)).toEqual({
		ok: false,
		error: 'snapshot_page_end_marker_invalid'
	});
	expect(decodeLegacyTicketSnapshotPage(
		[JSON.stringify(['ROW', ...legacyTicketArchiveFields.map(([fieldName]) => fieldName === 'id_ticket' ? 103 : null)]),
			JSON.stringify(['ROW', ...legacyTicketArchiveFields.map(([fieldName]) => fieldName === 'id_ticket' ? 102 : null)]),
			JSON.stringify(['END', 2, 102])].join('\n'), 100
	)).toEqual({ ok: false, error: 'snapshot_page_order_invalid' });
	expect(JSON.stringify(decodeLegacyTicketSnapshotPage('not-json private value', 0))).not.toContain('private value');
});
