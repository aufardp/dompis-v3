import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { readNossaRowAliases } from './nossa-row-aliases';

const fixture = JSON.parse(readFileSync(
	new URL('../../../docs/Phase-0C-NOSSA-Incident-Fixture-Sanitized.json', import.meta.url), 'utf8'
));

test('extracts the observed open and closed aliases, including exact CRLF keys', () => {
	const open = readNossaRowAliases(fixture.open.data[0]);
	const closed = readNossaRowAliases(fixture.closed.data[0]);
	expect(open).toMatchObject({ ok: true, fields: { summary: 'SYNTHETIC SUMMARY', channel: '117', c_description_serviceid: 'null' } });
	expect(closed).toMatchObject({
			ok: true, fields: {
				summary: 'SYNTHETIC SUMMARY', channel: '117', witel: 'SYNTHETIC_WITEL', c_description_serviceid: 'null',
			service_no: 'SYNTHETIC_SERVICE_NUMBER', JML_TIKET_ANAK_GAMAS: 0, TOTAL_INTERNET_INDIHOME: null
		}
	});
	if (!open.ok) throw Error('open_aliases_expected');
	expect(Object.hasOwn(open.fields, 'TOTAL_INTERNET_INDIHOME')).toBe(false);
});

test('preserves null and significant text without rewriting unknown keys', () => {
	expect(readNossaRowAliases({
		Summary: null,
		Service_No: '00021',
		C_DESCRIPTION_SERVICEID: 'K2',
		'\r\nTOTAL_INTERNET_INDIHOME': '',
		'\nJML_TIKET_ANAK_GAMAS': 99,
		' channel': 'excess',
		Customer_Name: 'synthetic restricted value'
	})).toEqual({ ok: true, fields: { summary: null, service_no: '00021', c_description_serviceid: 'K2', TOTAL_INTERNET_INDIHOME: '' } });
});

test('normalizes the observed closed Induk_Gamas spelling to the open alias', () => {
	expect(readNossaRowAliases({ Induk_Gamas: 'INC-SYNTHETIC' })).toEqual({
		ok: true, fields: { Induk_gamas: 'INC-SYNTHETIC' }
	});
});

test('accepts identical aliases and rejects conflicts without exposing their values', () => {
	expect(readNossaRowAliases({ witel: 'DEMO', Witel: 'DEMO' }))
		.toEqual({ ok: true, fields: { witel: 'DEMO' } });
	expect(readNossaRowAliases({ summary: null, Summary: 'synthetic' }))
		.toEqual({ ok: false, reason: 'alias_conflict', field: 'summary' });
	expect(readNossaRowAliases({ TOTAL_INTERNET_INDIHOME: 1, '\r\nTOTAL_INTERNET_INDIHOME': '1' }))
		.toEqual({ ok: false, reason: 'alias_conflict', field: 'TOTAL_INTERNET_INDIHOME' });
	expect(readNossaRowAliases({ Channel: { raw: 'synthetic' } }))
		.toEqual({ ok: false, reason: 'invalid_alias_value', field: 'channel' });
});
