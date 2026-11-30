import { expect, test } from 'bun:test';
import { inspectNossaWindowScan } from './nossa-window-scan';

function observedPage(offset: number, incidents: string[], limit = 2) {
	return { offset, limit, count: incidents.length, incidents };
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
