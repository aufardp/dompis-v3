import { expect, test } from 'bun:test';
import { nextBackgroundReviewDelay, shouldPrioritizeManualIncident } from './nossa-incident-focus-priority';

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
