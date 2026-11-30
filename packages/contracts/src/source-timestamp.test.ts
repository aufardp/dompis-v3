import { expect, test } from 'bun:test';
import { parseSourceTimestamp } from './source-timestamp';

test('interprets an offsetless source timestamp as WIB and retains microseconds', () => {
	expect(parseSourceTimestamp('2026-11-27 13:00:00.123456')).toEqual({
		ok: true,
		utcTimestamp: '2026-11-27T06:00:00.123456Z',
		timezoneMode: 'wib_default'
	});
});

test('honors explicit UTC and non-WIB offsets', () => {
	expect(parseSourceTimestamp('2026-11-27T14:54:07+07:00')).toEqual({
		ok: true,
		utcTimestamp: '2026-11-27T07:54:07.000000Z',
		timezoneMode: 'explicit'
	});
	expect(parseSourceTimestamp('2026-11-27T08:30:00.5+05:30')).toEqual({
		ok: true,
		utcTimestamp: '2026-11-27T03:00:00.500000Z',
		timezoneMode: 'explicit'
	});
	expect(parseSourceTimestamp('2026-11-27T08:30:00Z')).toEqual({
		ok: true,
		utcTimestamp: '2026-11-27T08:30:00.000000Z',
		timezoneMode: 'explicit'
	});
	expect(parseSourceTimestamp('2026-11-27T08:30:00-05:00')).toEqual({
		ok: true,
		utcTimestamp: '2026-11-27T13:30:00.000000Z',
		timezoneMode: 'explicit'
	});
	expect(parseSourceTimestamp('2026-01-01T00:00:00+07:00')).toEqual({
		ok: true,
		utcTimestamp: '2025-12-31T17:00:00.000000Z',
		timezoneMode: 'explicit'
	});
});

test('rejects missing values, malformed formats, invalid dates, and invalid offsets', () => {
	expect(parseSourceTimestamp(null)).toEqual({ ok: false, reason: 'not_string' });
	expect(parseSourceTimestamp('  ')).toEqual({ ok: false, reason: 'blank' });
	expect(parseSourceTimestamp('2026/11/27 13:00:00')).toEqual({ ok: false, reason: 'invalid_format' });
	expect(parseSourceTimestamp('2026-02-29T00:00:00Z')).toEqual({ ok: false, reason: 'invalid_calendar_date' });
	expect(parseSourceTimestamp('2024-02-29T00:00:00Z').ok).toBe(true);
	expect(parseSourceTimestamp('2026-11-27T24:00:00Z')).toEqual({ ok: false, reason: 'invalid_time' });
	expect(parseSourceTimestamp('2026-11-27T13:00:00+25:00')).toEqual({ ok: false, reason: 'invalid_offset' });
	expect(parseSourceTimestamp('2026-11-27T13:00:00+05:60')).toEqual({ ok: false, reason: 'invalid_offset' });
});
