import { parseSourceTimestamp } from './source-timestamp';
import { resolveB2bTicketTtrThresholdHours } from './ticket-b2b-ttr-compliance';
import { resolveB2cComplianceThresholdHours } from './ticket-b2c-ttr-compliance';
import { isTselCnqTicketType } from './tsel-cnq';

export interface TicketDisplayedMaxTtrFacts {
	readonly reportedDate: unknown;
	readonly bookingDate: unknown;
	readonly guaranteeStatus: unknown;
	readonly manjaFlag: unknown;
	readonly customerSegment?: unknown;
	readonly customerType?: unknown;
	readonly ticketTypeOne?: unknown;
	readonly ticketTypeTwo?: unknown;
	readonly ticketIdGamas?: unknown;
}

export interface TicketDisplayedMaxTtrDeadline {
	readonly deadlineUtc: string;
	readonly source:
		| 'booking_date'
		| 'guarantee_manja_flag'
		| 'compliance_threshold'
		| 'ticket_type_display'
		| 'customer_type_fallback';
}

const staticTicketTypeDisplayHours = new Map<string, number>([
	['UNSPEC', 24], ['SQM CCAN', 4], ['INDIBIZ', 24], ['DATIN', 1.5], ['NON DATIN', 24],
	['WIFI ID', 24], ['INFRACARE', 24], ['UNKNOWN', 24], ['DIGITAL SPBU', 24], ['PERMINTAAN', 24],
	['UNSPEC B2B', 24], ['NON NUMBERING', 24], ['BILLING', 24], ['ASTINET', 1.5], ['TSEL', 24],
	['TOP OLO', 4], ['TSEL CRITICAL', 4], ['TSEL MAJOR', 8], ['TSEL MINOR', 16], ['TSEL LOW', 24],
	['TSEL PREMIUM SITE', 2], ['VPN IP', 1.5], ['VPNIP', 1.5], ['METRO E', 1.5], ['DWDM', 7.2],
	['GAMAS', 4], ['GAMAS FEEDER', 10], ['GAMAS GPON', 1], ['GAMAS DISTRIBUSI', 4], ['GAMAS ODP', 3],
	['SIP TRUNK', 10], ['IP TRANSIT', 1.5], ['PREMAN', 24]
]);

function normalizeTicketType(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const normalizedValue = value.trim().toUpperCase().replace(/[\s_-]+/g, ' ');
	return normalizedValue.length > 0 ? normalizedValue : null;
}

function addHoursPreservingMicroseconds(utcTimestamp: string, hours: number): string | null {
	const fractionalSeconds = utcTimestamp.slice(20, 26);
	const timestampMilliseconds = new Date(utcTimestamp).getTime();
	const deadlineDate = new Date(timestampMilliseconds + hours * 60 * 60 * 1000);
	if (!Number.isFinite(deadlineDate.getTime())) return null;

	return `${deadlineDate.toISOString().slice(0, 20)}${fractionalSeconds}Z`;
}

function resolveComplianceThresholdHours(facts: TicketDisplayedMaxTtrFacts): number | null {
	const customerSegment = typeof facts.customerSegment === 'string' ? facts.customerSegment.trim().toUpperCase() : '';
	if ((customerSegment === 'DCS' || customerSegment === 'PL-TSEL') && !isTselCnqTicketType(facts.ticketTypeTwo)) {
		return resolveB2cComplianceThresholdHours(facts.customerType);
	}
	return resolveB2bTicketTtrThresholdHours(facts.ticketTypeOne, facts.ticketTypeTwo, facts.ticketIdGamas);
}

function resolveCustomerTypeFallbackHours(customerType: unknown): number {
	switch (normalizeTicketType(customerType)) {
		case 'HVC DIAMOND':
		case 'DIAMOND':
			return 3;
		case 'HVC PLATINUM':
		case 'PLATINUM':
			return 6;
		case 'HVC GOLD':
		case 'GOLD':
			return 12;
		default:
			return 24;
	}
}

function createDisplayedDeadline(
	baseUtcTimestamp: string,
	hours: number,
	source: TicketDisplayedMaxTtrDeadline['source']
): TicketDisplayedMaxTtrDeadline | null {
	const deadlineUtc = addHoursPreservingMicroseconds(baseUtcTimestamp, hours);
	return deadlineUtc === null ? null : { deadlineUtc, source };
}

/** Resolve booking, guarantee, SLA, static-type and customer fallback display rules in precedence order. */
export function resolveTicketDisplayedMaxTtrDeadline(
	facts: TicketDisplayedMaxTtrFacts
): TicketDisplayedMaxTtrDeadline | null {
	const parsedReportedDate = parseSourceTimestamp(facts.reportedDate);
	if (!parsedReportedDate.ok) return null;

	const parsedBookingDate = parseSourceTimestamp(facts.bookingDate);
	if (parsedBookingDate.ok) {
		return createDisplayedDeadline(parsedBookingDate.utcTimestamp, 3, 'booking_date');
	}

	const normalizedGuaranteeStatus =
		typeof facts.guaranteeStatus === 'string' ? facts.guaranteeStatus.trim().toUpperCase() : '';
	const normalizedManjaFlag = typeof facts.manjaFlag === 'string' ? facts.manjaFlag.trim().toUpperCase() : '';
	if (normalizedGuaranteeStatus === 'GUARANTEE' && ['P1', 'P+'].includes(normalizedManjaFlag)) {
		return createDisplayedDeadline(parsedReportedDate.utcTimestamp, 3, 'guarantee_manja_flag');
	}

	const complianceThresholdHours = resolveComplianceThresholdHours(facts);
	if (complianceThresholdHours !== null) {
		return createDisplayedDeadline(parsedReportedDate.utcTimestamp, complianceThresholdHours, 'compliance_threshold');
	}

	const ticketTypeTwo = normalizeTicketType(facts.ticketTypeTwo);
	const ticketTypeOne = normalizeTicketType(facts.ticketTypeOne);
	const staticTicketTypeHours = (ticketTypeTwo === null ? null : staticTicketTypeDisplayHours.get(ticketTypeTwo)) ??
		(ticketTypeOne === null ? null : staticTicketTypeDisplayHours.get(ticketTypeOne)) ?? null;
	if (staticTicketTypeHours !== null) {
		return createDisplayedDeadline(parsedReportedDate.utcTimestamp, staticTicketTypeHours, 'ticket_type_display');
	}

	return createDisplayedDeadline(
		parsedReportedDate.utcTimestamp,
		resolveCustomerTypeFallbackHours(facts.customerType),
		'customer_type_fallback'
	);
}
