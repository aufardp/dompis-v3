import { parseSourceTimestamp } from './source-timestamp';

export interface TicketDisplayedMaxTtrFacts {
	readonly reportedDate: unknown;
	readonly bookingDate: unknown;
	readonly guaranteeStatus: unknown;
	readonly manjaFlag: unknown;
}

export interface TicketDisplayedMaxTtrDeadline {
	readonly deadlineUtc: string;
	readonly source: 'booking_date' | 'guarantee_manja_flag';
}

function addThreeHoursPreservingMicroseconds(utcTimestamp: string): string | null {
	const fractionalSeconds = utcTimestamp.slice(20, 26);
	const timestampMilliseconds = new Date(utcTimestamp).getTime();
	const deadlineDate = new Date(timestampMilliseconds + 3 * 60 * 60 * 1000);
	if (!Number.isFinite(deadlineDate.getTime())) return null;

	return `${deadlineDate.toISOString().slice(0, 20)}${fractionalSeconds}Z`;
}

/** Resolve the first two verified branches of the displayed Max TTR fallback. */
export function resolveTicketDisplayedMaxTtrDeadline(
	facts: TicketDisplayedMaxTtrFacts
): TicketDisplayedMaxTtrDeadline | null {
	const parsedReportedDate = parseSourceTimestamp(facts.reportedDate);
	if (!parsedReportedDate.ok) return null;

	const parsedBookingDate = parseSourceTimestamp(facts.bookingDate);
	if (parsedBookingDate.ok) {
		const bookingDeadline = addThreeHoursPreservingMicroseconds(parsedBookingDate.utcTimestamp);
		return bookingDeadline === null ? null : { deadlineUtc: bookingDeadline, source: 'booking_date' };
	}

	const normalizedGuaranteeStatus =
		typeof facts.guaranteeStatus === 'string' ? facts.guaranteeStatus.trim().toUpperCase() : '';
	const normalizedManjaFlag = typeof facts.manjaFlag === 'string' ? facts.manjaFlag.trim().toUpperCase() : '';
	if (normalizedGuaranteeStatus !== 'GUARANTEE' || !['P1', 'P+'].includes(normalizedManjaFlag)) return null;

	const guaranteeDeadline = addThreeHoursPreservingMicroseconds(parsedReportedDate.utcTimestamp);
	return guaranteeDeadline === null
		? null
		: { deadlineUtc: guaranteeDeadline, source: 'guarantee_manja_flag' };
}
