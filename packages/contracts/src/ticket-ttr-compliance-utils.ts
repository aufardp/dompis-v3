export type TicketTtrComplianceStatus = 'comply' | 'not_comply';

function toUtcMicroseconds(utcTimestamp: string): bigint | null {
	const wholeSecondMilliseconds = Date.parse(`${utcTimestamp.slice(0, 19)}Z`);
	if (!Number.isFinite(wholeSecondMilliseconds)) return null;
	return BigInt(wholeSecondMilliseconds) * 1000n + BigInt(utcTimestamp.slice(20, 26));
}

/** Compare parsed UTC timestamps with a threshold expressed in tenths of an hour. */
export function compareTicketTtrDeadline(
	startUtcTimestamp: string,
	resolveUtcTimestamp: string,
	thresholdHours: number
): TicketTtrComplianceStatus | null {
	if (!Number.isFinite(thresholdHours) || thresholdHours <= 0) return null;
	const startMicroseconds = toUtcMicroseconds(startUtcTimestamp);
	const resolveMicroseconds = toUtcMicroseconds(resolveUtcTimestamp);
	if (startMicroseconds === null || resolveMicroseconds === null || resolveMicroseconds < startMicroseconds) return null;

	const thresholdTenthsOfHour = BigInt(Math.round(thresholdHours * 10));
	const thresholdMicroseconds = thresholdTenthsOfHour * 360n * 1_000_000n;
	return resolveMicroseconds <= startMicroseconds + thresholdMicroseconds ? 'comply' : 'not_comply';
}
