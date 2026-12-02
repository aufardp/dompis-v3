import { expect, test } from 'bun:test';
import { getTicketSyncFreshness } from './ticket-sync-freshness';

test('marks each source stale after two missed polling cycles', () => {
	const asOf = new Date('2026-12-02T10:00:00.000Z');
	expect(getTicketSyncFreshness('nossa', '2026-12-02T09:56:00.000Z', asOf)).toBe('stale');
	expect(getTicketSyncFreshness('nossa', '2026-12-02T09:56:00.001Z', asOf)).toBe('fresh');
	expect(getTicketSyncFreshness('nossa_closed', '2026-12-02T09:50:00.000Z', asOf)).toBe('stale');
	expect(getTicketSyncFreshness('nossa_closed', '2026-12-02T09:50:00.001Z', asOf)).toBe('fresh');
});

test('reports unknown for absent or invalid successful-scan timestamps', () => {
	const asOf = new Date('2026-12-02T10:00:00.000Z');
	expect(getTicketSyncFreshness('nossa', null, asOf)).toBe('unknown');
	expect(getTicketSyncFreshness('nossa_closed', 'not-a-date', asOf)).toBe('unknown');
});
