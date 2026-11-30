import { expect, test } from 'bun:test';
import { getJakartaDayBounds } from './ticket-time';

test('Jakarta day bounds follow midnight WIB and are represented as UTC instants', () => {
	const beforeJakartaMidnight = getJakartaDayBounds(new Date('2026-11-30T16:59:59.999Z'));
	expect(beforeJakartaMidnight.from.toISOString()).toBe('2026-11-29T17:00:00.000Z');
	expect(beforeJakartaMidnight.before.toISOString()).toBe('2026-11-30T17:00:00.000Z');

	const atJakartaMidnight = getJakartaDayBounds(new Date('2026-11-30T17:00:00.000Z'));
	expect(atJakartaMidnight.from.toISOString()).toBe('2026-11-30T17:00:00.000Z');
	expect(atJakartaMidnight.before.toISOString()).toBe('2026-12-01T17:00:00.000Z');
});

test('rejects an invalid instant instead of silently using the host timezone', () => {
	expect(() => getJakartaDayBounds(new Date(Number.NaN))).toThrow('ticket_day_instant_invalid');
});
