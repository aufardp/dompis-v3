import { expect, test } from 'bun:test';
import { buildNossaWindowPageRequestTarget } from './nossa-window-request';

test('builds only the bounded date-window parameters and encodes provider filter values', () => {
	const result = buildNossaWindowPageRequestTarget({
		resource: 'nossa_closed',
		dateFrom: '2026-01-15 00:00:00',
		dateTo: '2026-01-15 23:59:59',
		limit: 1000,
		offset: 5000
	});

	expect(result).toEqual({
		ok: true,
		target: '/api/metabase-bridge/nossa-closed?date_from=2026-01-15+00%3A00%3A00&date_to=2026-01-15+23%3A59%3A59&limit=1000&offset=5000'
	});
});

test('maps open and closed streams to the exact QOSMIC bridge paths', () => {
	const common = { dateFrom: '2026-12-02', dateTo: '2026-12-02', limit: 100, offset: 0 };
	const open = buildNossaWindowPageRequestTarget({ ...common, resource: 'nossa' });
	const closed = buildNossaWindowPageRequestTarget({ ...common, resource: 'nossa_closed' });
	expect(open.ok && open.target.split('?')[0]).toBe('/api/metabase-bridge/nossa');
	expect(closed.ok && closed.target.split('?')[0]).toBe('/api/metabase-bridge/nossa-closed');
});

test('rejects unsupported resources, bounds, and malformed date filters', () => {
	expect(buildNossaWindowPageRequestTarget({
		resource: 'ticket-by-service' as 'nossa', dateFrom: '2026-01-15', dateTo: '2026-01-16', limit: 100, offset: 0
	})).toEqual({ ok: false, reason: 'invalid_request' });
	expect(buildNossaWindowPageRequestTarget({
		resource: 'nossa', dateFrom: '2026-02-30', dateTo: '2026-03-01', limit: 100, offset: 0
	})).toEqual({ ok: false, reason: 'invalid_request' });
	expect(buildNossaWindowPageRequestTarget({
		resource: 'nossa', dateFrom: '2026-01-16', dateTo: '2026-01-15', limit: 100, offset: 0
	})).toEqual({ ok: false, reason: 'invalid_request' });
	expect(buildNossaWindowPageRequestTarget({
		resource: 'nossa', dateFrom: '2026-01-15', dateTo: '2026-01-16', limit: 1001, offset: 0
	})).toEqual({ ok: false, reason: 'invalid_request' });
});

test('enforces the documented closed history floor and 31 day window', () => {
	const request = { resource: 'nossa_closed' as const, limit: 100, offset: 0 };
	expect(buildNossaWindowPageRequestTarget({ ...request, dateFrom: '2025-12-31', dateTo: '2026-01-01' }).ok).toBe(false);
	expect(buildNossaWindowPageRequestTarget({ ...request, dateFrom: '2026-01-01', dateTo: '2026-02-01' }).ok).toBe(false);
	expect(buildNossaWindowPageRequestTarget({ ...request, dateFrom: '2026-01-01', dateTo: '2026-01-31' }).ok).toBe(true);
	expect(buildNossaWindowPageRequestTarget({
		...request, dateFrom: '2026-01-01 00:00:00', dateTo: '2026-01-31 23:59:59'
	}).ok).toBe(true);
});
