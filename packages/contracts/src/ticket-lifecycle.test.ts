import { expect, test } from 'bun:test';
import { classifyTicketLifecycle, isTicketReopen } from './ticket-lifecycle';

test('classifies only the approved status labels', () => {
	for (const status of ['NEW', 'DRAFT', 'ANALYSIS', 'PENDING', 'BACKEND']) {
		expect(classifyTicketLifecycle(status)).toBe('open');
	}
	for (const status of ['FINALCHECK', 'RESOLVED', 'MEDIACARE', 'SALAMSIM', 'CLOSED']) {
		expect(classifyTicketLifecycle(status)).toBe('closed');
	}
	for (const status of ['OPEN', 'CLOSE', 'closed', ' CLOSED ', 'OTHER', '', null]) {
		expect(classifyTicketLifecycle(status)).toBe('unknown');
	}
});

test('recognizes a reopen only after an accepted closed to open status change', () => {
	expect(isTicketReopen('CLOSED', 'BACKEND')).toBe(true);
	expect(isTicketReopen('FINALCHECK', 'NEW')).toBe(true);
	for (const [previous, current] of [
		['CLOSED', 'CLOSED'], ['CLOSED', 'RESOLVED'], ['CLOSED', null],
		['CLOSED', 'OPEN'], ['BACKEND', 'CLOSED'], ['NEW', 'ANALYSIS'], [null, 'BACKEND']
	] as const) {
		expect(isTicketReopen(previous, current)).toBe(false);
	}
});
