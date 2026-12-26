import { expect, test } from 'bun:test';
import { resolveNossaObservations } from './nossa-observation-resolution';

function observation(status: string, statusAt: string | null, updatedAt: string, log = '') {
	return { incident: 'INC-SYNTHETIC', status, sourceStatusDate: statusAt, sourceLastUpdate: updatedAt,
		sourceRow: { Status: status, Last_Updated_Work_Log: log } };
}

test('uses the most recent status clock at microsecond precision in either order', () => {
	const a = observation('BACKEND', '2026-01-01T00:00:00.000001Z', '2026-01-01T00:00:00Z');
	const b = observation('CLOSED', '2026-01-01T00:00:00.000002Z', '2026-01-01T00:00:00Z');
	for (const order of [[a,b],[b,a]]) expect(resolveNossaObservations(order).observations).toEqual([b]);
});

test('keeps a newer worklog with the same status and status date', () => {
	const a = observation('BACKEND', '2026-01-01T00:00:00Z', '2026-01-01T00:00:01Z', 'earlier');
	const b = observation('BACKEND', '2026-01-01T00:00:00Z', '2026-01-01T00:00:02Z', 'later');
	for (const order of [[a,b],[b,a]]) expect(resolveNossaObservations(order).observations).toEqual([b]);
});

test('records equal or missing clock status conflicts regardless of order', () => {
	const a = observation('BACKEND', '2026-01-01T00:00:00Z', '2026-01-01T00:00:01Z');
	for (const time of [a.sourceStatusDate, null]) {
		const b = observation('CLOSED', time, '2026-01-01T00:00:02Z');
		for (const order of [[a,b],[b,a]]) {
			expect(resolveNossaObservations(order)).toMatchObject({ observations: [], rejections: [{ reason: 'conflicting_observation' }] });
		}
	}
});
