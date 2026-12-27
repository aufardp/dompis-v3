import { expect, test } from 'bun:test';
import { parseNossaIncidentCsv, normalizeNossaIncidentCsvChunk } from './nossa-incident-csv';

async function* parts(...data: string[]) {
	yield* data;
}

test('reads quoted CSV across chunks, handles BOM and CRLF, and records duplicates and invalid rows', async () => {
	expect(await parseNossaIncidentCsv(parts('\uFEFFnota,INCI', 'DENT\r', '\n"dua\r\nbaris",inc1\r\n"u""ji",INC1\r\nfoo,a b\r\n\r\nbar,-A'))).toEqual({
		incidents: ['INC1', '-A'], duplicateCount: 1, invalidCount: 1, invalidRows: [5]
	});
});

test('rejects malformed quotes and ambiguous headers, and bounds the input rows', async () => {
	await expect(parseNossaIncidentCsv(parts('incident\n"INC1'))).rejects.toThrow('csv_malformed');
	await expect(parseNossaIncidentCsv(parts('incident,INCIDENT\nINC1,INC2'))).rejects.toThrow('csv_header');
	await expect(parseNossaIncidentCsv(parts('incident\nINC1\nINC2'), 1)).rejects.toThrow('csv_row_limit');
});

test('normalizes each ID independently and rejects separators within ID values', () => {
	expect(normalizeNossaIncidentCsvChunk(['inc1', 'ABC_1', ' inc1 '])).toEqual(['INC1', 'ABC_1', 'INC1']);
	expect(normalizeNossaIncidentCsvChunk(['INC1 INC2'])).toBeNull();
	expect(normalizeNossaIncidentCsvChunk([])).toBeNull();
});
