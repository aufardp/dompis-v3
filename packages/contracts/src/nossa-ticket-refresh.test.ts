import { expect, test } from 'bun:test';
import { decideNossaTicketRefresh } from './nossa-ticket-refresh';
import { isTicketReopen } from './ticket-lifecycle';

const closed = { incident: 'INC00000001', status: 'CLOSED' };

test('refreshes the whole same-incident ticket when any canonical value changed', () => {
	for (const sourceLastUpdate of [
		'2026-01-15T03:00:00.123457Z',
		'2026-01-15T03:00:00.123456Z',
		undefined,
		null,
		'',
		'2026-01-15 10:00:01',
		'2026-01-15T24:00:00+07:00'
	]) {
		const incoming = { incident: closed.incident, status: 'BACKEND', sourceLastUpdate };
		expect(decideNossaTicketRefresh(closed, incoming, false)).toBe('refresh_full_row');
	}
	expect(isTicketReopen(closed.status, 'BACKEND')).toBe(true);
});

test('does not rewrite a same-incident row when every canonical value is unchanged', () => {
	expect(decideNossaTicketRefresh(closed, closed, true)).toBe('unchanged');
});

test('never treats a different incident as an update to the existing ticket', () => {
	const differentTicket = { incident: 'INC00000002', status: 'BACKEND' };
	expect(decideNossaTicketRefresh(
		closed,
		differentTicket,
		false
	)).toBe('different_incident');
});
