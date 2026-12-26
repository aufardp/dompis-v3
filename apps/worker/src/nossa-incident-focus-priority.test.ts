import { expect, test } from 'bun:test';
import { nextBackgroundReviewDelay, nextNossaBackgroundRequestAt, shouldPrioritizeManualIncident } from './nossa-incident-focus-priority';

test('focus mode uses an available background turn before the usual manual queue turn', () => {
	expect(shouldPrioritizeManualIncident({ focusActive: true, turn: 0, now: 20_000, nextManualQueueAt: 15_000, backgroundReady: true })).toBe(true);
	expect(shouldPrioritizeManualIncident({ focusActive: false, turn: 0, now: 20_000, nextManualQueueAt: 15_000, backgroundReady: true })).toBe(false);
});

test('manual queue priority still waits for healthy background capacity and its spacing', () => {
	expect(shouldPrioritizeManualIncident({ focusActive: true, turn: 2, now: 20_000, nextManualQueueAt: 15_000, backgroundReady: false })).toBe(false);
	expect(shouldPrioritizeManualIncident({ focusActive: false, turn: 2, now: 14_999, nextManualQueueAt: 15_000, backgroundReady: true })).toBe(false);
});

test('focus mode is not held by the normal manual queue spacing', () => {
	expect(shouldPrioritizeManualIncident({ focusActive: true, turn: 0, now: 14_999, nextManualQueueAt: 15_000, backgroundReady: true })).toBe(true);
});

test('focus mode checks for the next free slot promptly without changing normal idle cadence', () => {
	expect(nextBackgroundReviewDelay(false, true)).toBe(1_000);
	expect(nextBackgroundReviewDelay(false, false)).toBe(10_000);
	expect(nextBackgroundReviewDelay(true, false)).toBe(1_000);
});

test('spaces background requests from their start, including during Focus', () => {
	expect(nextNossaBackgroundRequestAt([], false)).toBe(-Infinity);
	const startedAt = 10_000;
	const finishedAt = startedAt + 3_000;
	expect(nextNossaBackgroundRequestAt([startedAt], false) - finishedAt).toBe(4500);
	expect(nextNossaBackgroundRequestAt([startedAt], true) - finishedAt).toBe(3000);
});

test('falls back to eight background starts per rolling minute when Focus expires', () => {
	const focused = Array.from({ length: 10 }, (_, index) => index * 6000);
	expect(nextNossaBackgroundRequestAt(focused, true)).toBe(60_000);
	expect(nextNossaBackgroundRequestAt(focused, false)).toBe(72_000);
	expect(nextNossaBackgroundRequestAt([0, 7500, 15_000, 22_500, 30_000, 37_500, 45_000, 52_500], false)).toBe(60_000);
});
