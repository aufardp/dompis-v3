import { expect, test } from 'bun:test';
import { buildHistoricalWindows, historicalReportRange } from './nossa-historical-scan';

const cutoff = Date.parse('2026-12-22T15:30:10.123+07:00');
test('validates completed WIB report months and rejects dates before the floor', () => {
	expect(historicalReportRange('2025-12', '2026-08', cutoff)).toBeNull();
	expect(historicalReportRange('2026-01', '2026-12', cutoff)).toBeNull();
	expect(historicalReportRange('2026-11', '2026-08', cutoff)).toBeNull();
	expect(historicalReportRange('2026-00', '2026-08', cutoff)).toBeNull();
	expect(historicalReportRange('2026-08', '2026-08', cutoff)).toEqual({
		startAt: Date.parse('2026-08-01T00:00:00+07:00') / 1000,
		endAt: Date.parse('2026-09-01T00:00:00+07:00') / 1000
	});
});

test('scans both endpoints chronologically through the December cutoff for August reports', () => {
	const range = historicalReportRange('2026-08', '2026-08', cutoff)!;
	const windows = buildHistoricalWindows(range.startAt, cutoff);
	expect(windows).toHaveLength(10);
	expect(windows[0]?.resource).toBe('nossa');
	expect(windows[1]?.resource).toBe('nossa_closed');
	expect(windows[2]?.startAt).toBe(range.endAt);
	expect(windows.at(-1)?.startAt).toBe(Date.parse('2026-12-01T00:00:00+07:00') / 1000);
	expect(windows.at(-1)?.endAt).toBe(Math.floor(cutoff / 1000) + 1);
});
