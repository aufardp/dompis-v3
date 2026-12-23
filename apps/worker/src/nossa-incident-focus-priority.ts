const idleReviewDelayMs = 10_000;
const activeReviewDelayMs = 1_000;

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
