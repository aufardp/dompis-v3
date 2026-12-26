import { nossaBackgroundRequestLimit } from '@dompis/contracts';

const idleReviewDelayMs = 10_000;
const activeReviewDelayMs = 1_000;
export const nossaFocusedBackgroundLimit = 10;

/** Starts are ordered oldest to newest and shared by all background work. */
export function nextNossaBackgroundRequestAt(starts: readonly number[], focusActive: boolean): number {
	const limit = focusActive ? nossaFocusedBackgroundLimit : nossaBackgroundRequestLimit;
	const spacing = Math.ceil(60_000 / limit);
	const previousStart = starts.at(-1) ?? -Infinity;
	const oldestInWindow = starts[starts.length - limit] ?? -Infinity;
	return Math.max(previousStart + spacing, oldestInWindow + 60_000);
}

export function shouldPrioritizeManualIncident(input: {
	readonly focusActive: boolean;
	readonly turn: number;
	readonly now: number;
	readonly nextManualQueueAt: number;
	readonly backgroundReady: boolean;
}): boolean {
	return input.backgroundReady && (input.focusActive || (input.now >= input.nextManualQueueAt && input.turn === 2));
}

export function nextBackgroundReviewDelay(reconciliationEnabled: boolean, focusActive: boolean): number {
	return reconciliationEnabled || focusActive ? activeReviewDelayMs : idleReviewDelayMs;
}
