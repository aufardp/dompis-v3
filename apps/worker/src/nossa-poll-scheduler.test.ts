import { expect, test } from 'bun:test';
import { buildNossaPollRequests } from './nossa-poll-scheduler';

test('builds the approved overlapping open window and recent closed reconciliation window in WIB', () => {
	const requests = buildNossaPollRequests(Date.parse('2026-12-02T03:00:00.000Z'));
	expect(requests.open).toMatchObject({
		resource: 'nossa', dateFrom: '2026-12-02 09:45:00', dateTo: '2026-12-02 10:00:00', limit: 1000
	});
	expect(requests.closed).toMatchObject({
		resource: 'nossa_closed', dateFrom: '2026-11-25 10:00:00', dateTo: '2026-12-02 10:00:00', limit: 1000
	});
});
