import { expect, test } from 'bun:test';
import { shouldKeepNossaTicketWatched } from './nossa-ticket-watch';

test('keeps any non-CLOSED source status watched regardless of lifecycle or existing watch', () => {
	expect(shouldKeepNossaTicketWatched('MEDIACARE', false)).toBe(true);
	expect(shouldKeepNossaTicketWatched('RESOLVED', false)).toBe(true);
	expect(shouldKeepNossaTicketWatched('BACKEND', false)).toBe(true);
});

test('only leaves CLOSED tickets unwatched when they were never under reconciliation', () => {
	expect(shouldKeepNossaTicketWatched('CLOSED', false)).toBe(false);
	expect(shouldKeepNossaTicketWatched('CLOSED', true)).toBe(true);
});

test('normalizes source status before applying the terminal rule', () => {
	expect(shouldKeepNossaTicketWatched(' closed ', false)).toBe(false);
	expect(shouldKeepNossaTicketWatched(' mediacare ', false)).toBe(true);
});
