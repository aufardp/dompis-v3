import { expect, test } from 'bun:test';
import { gamasDashboardFingerprint, resolveGamasFilters } from './gamas';

test('active GAMAS defaults to the current WIB day and invalidates yesterday’s dashboard cursor', () => {
	const request = { view: 'active' } as const;
	const previous = resolveGamasFilters(request, new Date('2026-12-28T16:59:59Z'))!;
	const current = resolveGamasFilters(request, new Date('2026-12-28T17:00:00Z'))!;
	expect(previous.activeDay).toBe('2026-12-28');
	expect(current.activeDay).toBe('2026-12-29');
	expect(current.filters.activeStatusDay).toEqual({
		from: new Date('2026-12-28T17:00:00Z'), before: new Date('2026-12-29T17:00:00Z')
	});
	expect(gamasDashboardFingerprint(request, previous.activeDay)).not.toBe(gamasDashboardFingerprint(request, current.activeDay));
});

test('all active, history, review, and incident searches omit the active day filter', () => {
	const now = new Date('2026-12-28T17:00:00Z');
	for (const query of [{ activeRange: 'all' }, { view: 'history' }, { view: 'review' }, { incident: 'SYN-GAMAS-OLD' }] as const) {
		const resolved = resolveGamasFilters(query, now)!;
		expect(resolved.activeDay).toBeNull();
		expect(resolved.filters.activeStatusDay).toBeUndefined();
	}
});
