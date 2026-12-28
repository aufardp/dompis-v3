import { expect, test } from 'bun:test';
import { createSemestaWindow } from './report-time';
import { resolveSemestaFilters } from './semesta-filters';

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

test('applied Semesta dates stay stable across midnight and combine with Status Date and bucket', () => {
	const query = {
		period: '30d', reportedDateFrom: '2026-09-01', reportedDateTo: '2026-10-31',
		statusDateFrom: '2026-11-02', statusDateTo: '2026-11-02', bucket: 'gamas'
	} as const;
	const beforeMidnight = resolveSemestaFilters(query, new Date('2026-12-02T16:59:59Z'));
	const afterMidnight = resolveSemestaFilters(query, new Date('2026-12-02T17:00:00Z'));
	expect(afterMidnight).toEqual(beforeMidnight);
	expect(afterMidnight.window).toMatchObject({
		period: '30d', fromDate: '2026-09-01', toDate: '2026-10-31', granularity: 'month'
	});
	expect(afterMidnight.filters).toMatchObject({
		bucket: 'gamas', reportedAtFrom: new Date('2026-08-31T17:00:00Z'),
		reportedAtBefore: new Date('2026-10-31T17:00:00Z'),
		statusAtFrom: new Date('2026-11-01T17:00:00Z'), statusAtBefore: new Date('2026-11-02T17:00:00Z')
	});
	expect(() => resolveSemestaFilters({ reportedDateFrom: query.reportedDateFrom })).toThrow('report_date_range_incomplete');
});
