import { expect, test } from 'bun:test';
import { compareNossaUpdates } from './nossa-update-order';
import { isTicketReopen } from './ticket-lifecycle';

const closed = {
	incident: 'INC00000001', status: 'CLOSED',
	sourceStatusDate: '2026-01-15T10:00:00+07:00',
	sourceLastUpdate: '2026-01-15T10:00:00.123456+07:00'
};

test('accepts a later update within the same second even when Status_Date is identical', () => {
	const incoming = { ...closed, status: 'BACKEND', sourceLastUpdate: '2026-01-15T03:00:00.123457Z' };
	expect(incoming.sourceStatusDate).toBe(closed.sourceStatusDate);
	expect(compareNossaUpdates(closed, incoming, false)).toBe('accept_newer');
	expect(isTicketReopen(closed.status, incoming.status)).toBe(true);
	expect(compareNossaUpdates(incoming, closed, false)).toBe('stale');
});

test('keeps conflicting updates for reconciliation when the clock is equal or unavailable', () => {
	for (const sourceLastUpdate of [
		'2026-01-15T03:00:00.123456Z', undefined, null, '', '2026-01-15 10:00:01',
		'2026-02-29T10:00:01+07:00', '2026-01-15T24:00:00+07:00',
		'2026-01-15T03:00:00.1234567Z', '2026-01-15T03:00:00-00:00',
		'2026-01-15T03:00:00+07:60', '2026-01-15T03:00:00Z\n'
	]) {
		expect(compareNossaUpdates(closed, { ...closed, sourceLastUpdate }, false)).toBe('needs_reconciliation');
	}
	expect(compareNossaUpdates({ ...closed, sourceLastUpdate: null }, closed, false)).toBe('needs_reconciliation');
});

test('separates no change from a newer clock with identical accepted facts', () => {
	expect(compareNossaUpdates(closed, closed, true)).toBe('unchanged');
	expect(compareNossaUpdates(closed, { ...closed, sourceLastUpdate: null }, true)).toBe('unchanged');
	const latest = { ...closed, sourceLastUpdate: '2026-01-15T03:00:02Z' };
	expect(compareNossaUpdates(closed, latest, true)).toBe('advance_source_clock');
	const between = { ...closed, status: 'BACKEND', sourceLastUpdate: '2026-01-15T03:00:01Z' };
	expect(compareNossaUpdates(latest, between, false)).toBe('stale');
});

test('rejects comparison across different incidents', () => {
	expect(compareNossaUpdates(closed, { ...closed, incident: 'INC00000002' }, true)).toBe('different_incident');
});
