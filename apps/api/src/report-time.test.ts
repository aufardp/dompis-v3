import { expect, test } from 'bun:test';
import { createSemestaWindow } from './report-time';

test('defaults Semesta to the latest 30 WIB calendar days with one shared half-open window', () => {
	const window = createSemestaWindow(undefined, undefined, new Date('2026-12-02T10:00:00.000Z'));
	expect(window.fromDate).toBe('2026-11-03');
	expect(window.toDate).toBe('2026-12-02');
	expect(window.from.toISOString()).toBe('2026-11-02T17:00:00.000Z');
	expect(window.before.toISOString()).toBe('2026-12-02T17:00:00.000Z');
});

test('uses inclusive date parameters as WIB days and accepts at most 31 calendar days', () => {
	const window = createSemestaWindow('2026-11-02', '2026-12-02', new Date('2026-12-02T10:00:00.000Z'));
	expect(window.from.toISOString()).toBe('2026-11-01T17:00:00.000Z');
	expect(window.before.toISOString()).toBe('2026-12-02T17:00:00.000Z');
	expect(() => createSemestaWindow('2026-11-01', '2026-12-02', new Date('2026-12-02T10:00:00.000Z')))
		.toThrow('report_date_range_invalid');
});

test('rejects invalid, reversed, or partial date ranges', () => {
	const now = new Date('2026-12-02T10:00:00.000Z');
	expect(() => createSemestaWindow('2026-02-30', '2026-03-01', now)).toThrow('report_date_invalid');
	expect(() => createSemestaWindow('2026-12-02', '2026-12-01', now)).toThrow('report_date_range_invalid');
	expect(() => createSemestaWindow('2026-12-01', undefined, now)).toThrow('report_date_range_incomplete');
});
