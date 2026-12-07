import { expect, test } from 'bun:test';
import { inspectNossaWindowScan, splitNossaWindowAtMaximumOffset } from './nossa-window-scan';

function observedPage(offset: number, incidents: string[], limit = 2, statusDates?: readonly (string | null | undefined)[]) {
	return { offset, limit, count: incidents.length, incidents, ...(statusDates ? { statusDates } : {}) };
}

test('reports an observed end when an offset scan may still have missed a ticket', () => {
	const before = ['INC-A', 'INC-B', 'INC-C', 'INC-D'];
	const after = ['INC-B', 'INC-C', 'INC-D'];
	const first = observedPage(0, before.slice(0, 2));
	const second = observedPage(2, after.slice(2, 4));
	expect(inspectNossaWindowScan(2, [first])).toEqual({ kind: 'continue', nextOffset: 2 });
	expect(inspectNossaWindowScan(2, [first, second])).toEqual({ kind: 'observed_end' });
	expect([...first.incidents, ...second.incidents]).not.toContain('INC-C');
});

test('stops when any incident repeats or a response does not match requested pagination', () => {
	const first = observedPage(0, ['INC-A', 'INC-B']);
	expect(inspectNossaWindowScan(2, [first, observedPage(2, ['INC-B', 'INC-C'])]))
		.toEqual({ kind: 'repeated_incident' });
	expect(inspectNossaWindowScan(2, [first, observedPage(4, [])]))
		.toEqual({ kind: 'invalid_page_sequence' });
	expect(inspectNossaWindowScan(2, [{ ...first, count: 1 }]))
		.toEqual({ kind: 'invalid_page_sequence' });
	expect(inspectNossaWindowScan(2, [{ ...first, limit: 3 }]))
		.toEqual({ kind: 'invalid_page_sequence' });
	expect(inspectNossaWindowScan(2, [observedPage(0, []), observedPage(2, [])]))
		.toEqual({ kind: 'invalid_page_sequence' });
});

test('rejects exact and parent-GAMAS lookup modes changing between pages', () => {
	const childPage = { ...observedPage(0, ['INC-CHILD-1', 'INC-CHILD-2']), incidentLookupMode: 'induk_gamas' as const };
	const parentPage = { ...observedPage(2, ['INC-PARENT']), incidentLookupMode: 'incident' as const };
	expect(inspectNossaWindowScan(2, [childPage, parentPage])).toEqual({ kind: 'lookup_mode_changed' });
});

test('detects Status_Date regressions within a page and across page boundaries', () => {
	const earlier = '2026-12-02T13:40:00+07:00';
	const later = '2026-12-02T13:41:00+07:00';
	expect(inspectNossaWindowScan(2, [observedPage(0, ['INC-A', 'INC-B'], 2, [earlier, later])]))
		.toEqual({ kind: 'status_date_order_regression' });
	expect(inspectNossaWindowScan(2, [
		observedPage(0, ['INC-A', 'INC-B'], 2, [later, earlier]),
		observedPage(2, ['INC-C'], 2, [later])
	])).toEqual({ kind: 'status_date_order_regression' });
});

test('splits a full window after the last allowed offset', () => {
	const fullPages = Array.from({ length: 6 }, (_, pageIndex) => {
		const offset = pageIndex * 1000;
		return observedPage(offset, Array.from({ length: 1000 }, (_, rowIndex) => `INC-${offset + rowIndex}`), 1000);
	});
	expect(inspectNossaWindowScan(1000, fullPages.slice(0, 5))).toEqual({ kind: 'continue', nextOffset: 5000 });
	expect(inspectNossaWindowScan(1000, fullPages)).toEqual({ kind: 'split_at_offset_limit' });
	expect(inspectNossaWindowScan(1000, [...fullPages, observedPage(6000, [], 1000)]))
		.toEqual({ kind: 'invalid_page_sequence' });
});

test('splits an offset-saturated half-open time window without a gap or overlap', () => {
	const result = splitNossaWindowAtMaximumOffset(1_700_000_000, 1_700_000_007);

	expect(result).toEqual({
		ok: true,
		firstWindow: { startEpochSecond: 1_700_000_000, endEpochSecondExclusive: 1_700_000_003 },
		secondWindow: { startEpochSecond: 1_700_000_003, endEpochSecondExclusive: 1_700_000_007 }
	});
});

test('allows a two-second window to split into two one-second windows', () => {
	expect(splitNossaWindowAtMaximumOffset(1_700_000_000, 1_700_000_002)).toEqual({
		ok: true,
		firstWindow: { startEpochSecond: 1_700_000_000, endEpochSecondExclusive: 1_700_000_001 },
		secondWindow: { startEpochSecond: 1_700_000_001, endEpochSecondExclusive: 1_700_000_002 }
	});
});

test('refuses invalid and unsplittable one-second windows', () => {
	expect(splitNossaWindowAtMaximumOffset(1_700_000_000, 1_700_000_001)).toEqual({
		ok: false,
		reason: 'minimum_window_width_reached'
	});
	expect(splitNossaWindowAtMaximumOffset(1_700_000_001, 1_700_000_000)).toEqual({
		ok: false,
		reason: 'invalid_window'
	});
	expect(splitNossaWindowAtMaximumOffset(1_700_000_000.5, 1_700_000_002)).toEqual({
		ok: false,
		reason: 'invalid_window'
	});
});
