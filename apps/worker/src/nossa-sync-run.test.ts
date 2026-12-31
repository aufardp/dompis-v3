import { expect, test } from 'bun:test';
import type { NossaWindowDriverResult } from './nossa-window-driver';
import { classifyNossaSyncFailure, getNossaSyncRunCompletion, resolveNossaSyncRunWindowBounds } from './nossa-sync-run';

test('classifies known database exceptions without returning driver details', () => {
	expect([
		{ cause: { errno: '57P01' } }, { errno: '57014' }, { code: '55P03' },
		{ errno: '40P01' }, { errno: '23514' }, new Error('ticket_writer_busy'),
		new Error('detail rahasia')
	].map(error => classifyNossaSyncFailure(error, 'cycle'))).toEqual([
		'database_connection', 'database_timeout', 'database_lock_timeout',
		'database_deadlock', 'database_constraint', 'ticket_writer_busy', 'sync_cycle_failed'
	]);
	expect(classifyNossaSyncFailure(new Error('detail rahasia'), 'finalize')).toBe('sync_run_finalize_failed');
});

function scan(scanState: NossaWindowDriverResult['scanState'], failureReason?: string): NossaWindowDriverResult {
	return {
		scanState, observations: [], rejections: [], pagesFetched: 1, coverageProven: false, checkpointEligible: false,
		...(failureReason ? { failureReason } : {})
	};
}

test('keeps every scan partial until provider coverage is proven', () => {
	expect(getNossaSyncRunCompletion(scan('observed_end'))).toEqual({ status: 'partial', errorCode: 'coverage_unproven' });
	expect(getNossaSyncRunCompletion(scan('split_required'))).toEqual({ status: 'partial', errorCode: 'split_required' });
	expect(getNossaSyncRunCompletion(scan('failed', 'unauthorized'))).toEqual({ status: 'partial', errorCode: 'unauthorized' });
	expect(getNossaSyncRunCompletion(scan('invalid_sequence', 'repeated_incident'))).toEqual({ status: 'partial', errorCode: 'repeated_incident' });
});

test('records effective inclusive WIB bounds and expands date-only end dates', () => {
	const bounds = resolveNossaSyncRunWindowBounds({
		dateFrom: '2026-12-06', dateTo: '2026-12-06'
	});
	expect(bounds).toEqual({
		windowFrom: new Date('2026-12-05T17:00:00.000Z'),
		windowTo: new Date('2026-12-06T16:59:59.000Z')
	});
	const timestampBounds = resolveNossaSyncRunWindowBounds({
		dateFrom: '2026-12-06 08:00:00', dateTo: '2026-12-06 09:00:00'
	});
	expect(timestampBounds).toEqual({
		windowFrom: new Date('2026-12-06T01:00:00.000Z'),
		windowTo: new Date('2026-12-06T02:00:00.000Z')
	});
});

test('does not claim a date window for exact incident lookup or invalid bounds', () => {
	const windowless = { windowFrom: null, windowTo: null };
	expect(resolveNossaSyncRunWindowBounds({
		dateFrom: '2026-12-06 08:00:00', dateTo: '2026-12-06 09:00:00', incident: 'INC-1'
	})).toEqual(windowless);
	expect(resolveNossaSyncRunWindowBounds({
		dateFrom: 'bad', dateTo: '2026-12-06 09:00:00'
	})).toEqual(windowless);
	expect(resolveNossaSyncRunWindowBounds({
		dateFrom: '2026-12-06 09:00:00', dateTo: '2026-12-06 08:00:00'
	})).toEqual(windowless);
});
