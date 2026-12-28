import { expect, test } from 'bun:test';
import { incidentFocusIsActive, normalizeIncidentFocusDuration } from './nossa-incident-focus-policy';

test('accepts only supported bounded focus durations', () => {
	expect([15, 30, 60, 120].map(value => normalizeIncidentFocusDuration(value))).toEqual([15, 30, 60, 120]);
	expect([0, 10, 90, 121, '60', null, Number.NaN].map(value => normalizeIncidentFocusDuration(value))).toEqual(
		[null, null, null, null, null, null, null]
	);
});

test('accepts up to 24 hours only for CSV focus', () => {
	const durations = [120, 240, 480, 1440];
	expect(durations.map(value => normalizeIncidentFocusDuration(value, true))).toEqual(durations);
	expect([60, 1439, 1441, '1440'].map(value => normalizeIncidentFocusDuration(value, true))).toEqual([null, null, null, null]);
	expect(durations.slice(1).map(value => normalizeIncidentFocusDuration(value))).toEqual([null, null, null]);
});

test('focus is active strictly before its persisted expiry', () => {
	const until = new Date('2026-12-23T04:00:00.000Z');
	expect(incidentFocusIsActive(until, new Date('2026-12-23T03:59:59.999Z'))).toBe(true);
	expect(incidentFocusIsActive(until, until)).toBe(false);
	expect(incidentFocusIsActive(null, new Date('2026-12-23T03:00:00.000Z'))).toBe(false);
});
