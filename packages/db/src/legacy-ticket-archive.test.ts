import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { encodeLegacyTicketArchive } from './legacy-ticket-archive';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';

const syntheticRow = {
	...Object.fromEntries(legacyTicketArchiveFields.map(([field]) => [field, null])),
	id_ticket: 2147483647,
	incident: 'TEST_ARCHIVE',
	is_manual: 0,
	needs_validation: 1,
	reported_date_dt: '2026-11-29 03:00:00.123456',
	closed_at: '2026-11-29 04:02:00.000000',
	resolve_date: '2026-11-29 04:00:00.234567',
	service_no: '00123',
	summary: '  Contoh 🧪  ',
	symptom: '',
	validation_flagged_at: '2026-11-29 02:00:00.123456',
	synced_at: '2026-11-29 02:00:00',
	sync_date: '0000-00-00'
};

test('archive field manifest covers the documented 84 columns in order', () => {
	const mapping = readFileSync(new URL('../../../docs/Legacy-Field-Mapping.md', import.meta.url), 'utf8');
	const inventory = mapping.split('## 1. Complete scalar inventory')[1]?.split('## 2. Data rules')[0] ?? '';
	const documentedFields = [...inventory.matchAll(/^\| `([a-z0-9_]+)` \|/gm)].map((match) => match[1] ?? '');
	expect(new Set(documentedFields).size).toBe(84);
	expect<readonly string[]>(legacyTicketArchiveFields.map(([field]) => field)).toEqual(documentedFields);
});

test('archive checksum survives property reordering and preserves exact scalar values', () => {
	const original = encodeLegacyTicketArchive(syntheticRow);
	const restored = Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(original.payload))).reverse());
	expect<Readonly<Record<string, unknown>>>(original.payload).toEqual(syntheticRow);
	expect(encodeLegacyTicketArchive(restored)).toEqual(original);
	expect(encodeLegacyTicketArchive({ ...syntheticRow, symptom: null }).checksum).not.toBe(original.checksum);
	expect(encodeLegacyTicketArchive({
		...syntheticRow, validation_flagged_at: '2026-11-29 02:00:00.123000'
	}).checksum).not.toBe(original.checksum);
});

test('archive refuses missing, extra or incompatible fields without logging values', () => {
	const missing = { ...syntheticRow };
	Reflect.deleteProperty(missing, 'summary');
	expect(() => encodeLegacyTicketArchive(missing)).toThrow('legacy_ticket_archive_field_count');
	expect(() => encodeLegacyTicketArchive({ ...missing, unexpected: null })).toThrow('legacy_ticket_archive_missing_field:summary');
	expect(() => encodeLegacyTicketArchive({ ...syntheticRow, unexpected: null })).toThrow('legacy_ticket_archive_field_count');

	for (const [field, invalidValue] of [
		['incident', null], ['summary', undefined], ['summary', '\0'], ['summary', '\uD800'],
		['needs_validation', true], ['id_ticket', 2147483648], ['teknisi_user_id', '123'],
		['validation_flagged_at', '2026-11-29 02:00:00.123'], ['synced_at', new Date(0)]
	] as const) {
		expect(() => encodeLegacyTicketArchive({ ...syntheticRow, [field]: invalidValue }))
			.toThrow(`legacy_ticket_archive_invalid_value:${field}`);
	}
});
