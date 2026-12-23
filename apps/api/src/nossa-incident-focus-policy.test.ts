import { expect, test } from 'bun:test';
import { incidentFocusIsActive, normalizeIncidentFocusDuration } from './nossa-incident-focus-policy';

test('accepts only supported bounded focus durations', () => {
	expect([15, 30, 60, 120].map(normalizeIncidentFocusDuration)).toEqual([15, 30, 60, 120]);
	expect([0, 10, 90, 121, '60', null, Number.NaN].map(normalizeIncidentFocusDuration)).toEqual(
		[null, null, null, null, null, null, null]
	);
});

test('focus is active strictly before its persisted expiry', () => {
	const until = new Date('2026-12-23T04:00:00.000Z');
	expect(incidentFocusIsActive(until, new Date('2026-12-23T03:59:59.999Z'))).toBe(true);
	expect(incidentFocusIsActive(until, until)).toBe(false);
	expect(incidentFocusIsActive(null, new Date('2026-12-23T03:00:00.000Z'))).toBe(false);
});
