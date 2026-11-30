import { parseSourceTimestamp } from './source-timestamp';

export type TicketPriorityCountdownBucket = 'diamond_vvip' | 'platinum' | 'manja' | 'reguler';
export type TicketPriorityCountdownState = 'safe' | 'near' | 'over';
export type TicketPriorityCountdownDeadlineSource = 'reported' | 'booking' | 'unknown';

export interface TicketPriorityCountdownFacts {
	readonly ticketTypeTwo: unknown;
	readonly customerType: unknown;
	readonly flaggingManja: unknown;
	readonly reportedDate: unknown;
	readonly bookingDate: unknown;
}

export interface TicketPriorityCountdownResult {
	readonly bucket: TicketPriorityCountdownBucket | null;
	readonly deadlineUtc: string | null;
	readonly deadlineSource: TicketPriorityCountdownDeadlineSource;
	readonly state: TicketPriorityCountdownState;
	readonly remainingMilliseconds: number | null;
	readonly nearThresholdMilliseconds: number | null;
	readonly isUnknownDeadline: boolean;
	readonly isInvalidFutureDate: boolean;
}

const priorityCountdownBucketHours: Readonly<Record<TicketPriorityCountdownBucket, number>> = {
	diamond_vvip: 3,
	platinum: 6,
	manja: 3,
	reguler: 24
};

const manjaCountdownFlags = new Set(['P1', 'P+', 'P-', 'EXPIRED', 'MANJA']);

function normalizeText(value: unknown): string {
	return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function resolvePriorityCountdownBucket(facts: TicketPriorityCountdownFacts): TicketPriorityCountdownBucket | null {
	const ticketTypeTwo = normalizeText(facts.ticketTypeTwo);
	if (!['REG', 'REGULER', 'HVC'].includes(ticketTypeTwo)) return null;

	const customerType = normalizeText(facts.customerType);
	const flaggingManja = normalizeText(facts.flaggingManja);
	if (manjaCountdownFlags.has(flaggingManja)) return 'manja';
	if (['HVC_DIAMOND', 'HVC DIAMOND', 'DIAMOND', 'VVIP'].includes(customerType)) return 'diamond_vvip';
	if (['HVC_PLATINUM', 'HVC PLATINUM', 'PLATINUM'].includes(customerType)) return 'platinum';
	return 'reguler';
}

function toUtcMicroseconds(utcTimestamp: string): bigint | null {
	const wholeSecondMilliseconds = Date.parse(`${utcTimestamp.slice(0, 19)}Z`);
	if (!Number.isFinite(wholeSecondMilliseconds)) return null;
	return BigInt(wholeSecondMilliseconds) * 1000n + BigInt(utcTimestamp.slice(20, 26));
}

function formatUtcTimestamp(utcMicroseconds: bigint): string | null {
	const wholeSecondMicroseconds = utcMicroseconds - (utcMicroseconds % 1_000_000n);
	const wholeSecondMilliseconds = Number(wholeSecondMicroseconds / 1000n);
	const date = new Date(wholeSecondMilliseconds);
	if (!Number.isFinite(date.getTime())) return null;
	const fractionalMicroseconds = (utcMicroseconds % 1_000_000n).toString().padStart(6, '0');
	return `${date.toISOString().slice(0, 19)}.${fractionalMicroseconds}Z`;
}

function createUnavailableCountdown(
	bucket: TicketPriorityCountdownBucket,
	deadlineSource: TicketPriorityCountdownDeadlineSource,
	flags: { readonly isUnknownDeadline: boolean; readonly isInvalidFutureDate: boolean }
): TicketPriorityCountdownResult {
	return {
		bucket,
		deadlineUtc: null,
		deadlineSource,
		state: 'safe',
		remainingMilliseconds: null,
		nearThresholdMilliseconds: null,
		...flags
	};
}

/** Resolve the legacy-compatible priority countdown with the owner-approved 24h Reguler bucket. */
export function resolveTicketPriorityCountdown(
	facts: TicketPriorityCountdownFacts,
	currentTime: Date = new Date()
): TicketPriorityCountdownResult {
	const bucket = resolvePriorityCountdownBucket(facts);
	if (bucket === null) {
		return {
			bucket: null,
			deadlineUtc: null,
			deadlineSource: 'unknown',
			state: 'safe',
			remainingMilliseconds: null,
			nearThresholdMilliseconds: null,
			isUnknownDeadline: false,
			isInvalidFutureDate: false
		};
	}
	if (!Number.isFinite(currentTime.getTime())) {
		return createUnavailableCountdown(bucket, 'unknown', { isUnknownDeadline: true, isInvalidFutureDate: false });
	}

	const isManjaBucket = bucket === 'manja';
	const parsedBookingDate = isManjaBucket ? parseSourceTimestamp(facts.bookingDate) : null;
	const parsedReportedDate = parseSourceTimestamp(facts.reportedDate);
	const selectedTimestamp = parsedBookingDate?.ok ? parsedBookingDate : parsedReportedDate;
	const deadlineSource: TicketPriorityCountdownDeadlineSource = parsedBookingDate?.ok
		? 'booking'
		: parsedReportedDate.ok ? 'reported' : 'unknown';
	if (!selectedTimestamp?.ok) {
		return createUnavailableCountdown(bucket, deadlineSource, {
			isUnknownDeadline: !facts.bookingDate && !facts.reportedDate,
			isInvalidFutureDate: false
		});
	}

	const baseMicroseconds = toUtcMicroseconds(selectedTimestamp.utcTimestamp);
	const currentTimeMicroseconds = BigInt(currentTime.getTime()) * 1000n;
	if (baseMicroseconds === null) {
		return createUnavailableCountdown(bucket, deadlineSource, { isUnknownDeadline: false, isInvalidFutureDate: false });
	}
	if (deadlineSource !== 'booking' && baseMicroseconds - currentTimeMicroseconds > 60n * 60n * 1_000_000n) {
		return createUnavailableCountdown(bucket, deadlineSource, { isUnknownDeadline: false, isInvalidFutureDate: true });
	}

	const bucketHours = priorityCountdownBucketHours[bucket];
	const deadlineMicroseconds = baseMicroseconds + BigInt(bucketHours) * 60n * 60n * 1_000_000n;
	const deadlineUtc = formatUtcTimestamp(deadlineMicroseconds);
	if (deadlineUtc === null) {
		return createUnavailableCountdown(bucket, deadlineSource, { isUnknownDeadline: false, isInvalidFutureDate: false });
	}

	const remainingMicroseconds = deadlineMicroseconds - currentTimeMicroseconds;
	const remainingMilliseconds = Number(remainingMicroseconds) / 1000;
	const state: TicketPriorityCountdownState = remainingMicroseconds <= 0n
		? 'over'
		: remainingMicroseconds <= BigInt(bucketHours) * 60n * 60n * 1_000_000n / 10n ? 'near' : 'safe';
	return {
		bucket,
		deadlineUtc,
		deadlineSource,
		state,
		remainingMilliseconds,
		nearThresholdMilliseconds: bucketHours * 60 * 60 * 1000 / 10,
		isUnknownDeadline: false,
		isInvalidFutureDate: false
	};
}
