import { expect, test } from 'bun:test';
import * as rehearsal from './legacy-ticket-import-rehearsal';

test('accepts only a positive whole-page rehearsal stop boundary', () => {
	expect(rehearsal.parseRehearsalStopAfterRows).toBeFunction();
	expect(rehearsal.parseRehearsalStopAfterRows(undefined, 1_108_814)).toBeNull();
	expect(rehearsal.parseRehearsalStopAfterRows('50000', 1_108_814)).toBe(50_000);
	expect(() => rehearsal.parseRehearsalStopAfterRows('501', 1_108_814)).toThrow('rehearsal_stop_after_rows_invalid');
	expect(() => rehearsal.parseRehearsalStopAfterRows('1200000', 1_108_814)).toThrow('rehearsal_stop_after_rows_invalid');
	expect(() => rehearsal.parseRehearsalStopAfterRows('not-a-number', 1_108_814)).toThrow('rehearsal_stop_after_rows_invalid');
});
