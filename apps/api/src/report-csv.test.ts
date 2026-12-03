import { expect, test } from 'bun:test';
import { encodeCsvRow, protectCsvCell } from './report-csv';

test('serializes nulls and RFC 4180 quotes safely', () => {
	expect(encodeCsvRow(['A', 'x,y', 'a"b', null])).toBe('A,"x,y","a""b",\r\n');
});

test('neutralizes spreadsheet formula prefixes including leading whitespace', () => {
	for (const value of ['=1+1', '+SUM(A1:A2)', '-10+2', '@cmd', '  =1+1', '\t@cmd']) {
		expect(protectCsvCell(value).startsWith("'")).toBe(true);
	}
	expect(protectCsvCell('ordinary text')).toBe('ordinary text');
});
