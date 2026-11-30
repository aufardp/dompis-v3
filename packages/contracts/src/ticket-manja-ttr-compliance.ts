import { parseSourceTimestamp } from './source-timestamp';
import { classifyTicketLifecycle } from './ticket-lifecycle';
import { compareTicketTtrDeadline } from './ticket-ttr-compliance-utils';

export interface ManjaTtrComplianceFacts {
	readonly status: string | null;
	readonly flaggingManja: unknown;
	readonly bookingDate: unknown;
	readonly resolveDate: unknown;
}

export interface ManjaTtrComplianceResult {
	readonly status: 'comply' | 'not_comply';
	readonly thresholdHours: 3;
}

/** MANJA compliance is a separate P1-only clock starting at booking time. */
export function evaluateManjaTicketTtrCompliance(
	facts: ManjaTtrComplianceFacts
): ManjaTtrComplianceResult | null {
	const normalizedManjaFlag = typeof facts.flaggingManja === 'string' ? facts.flaggingManja.trim().toUpperCase() : '';
	if (normalizedManjaFlag !== 'P1' || classifyTicketLifecycle(facts.status) !== 'closed') return null;

	const parsedBookingDate = parseSourceTimestamp(facts.bookingDate);
	const parsedResolveDate = parseSourceTimestamp(facts.resolveDate);
	if (!parsedBookingDate.ok || !parsedResolveDate.ok) return null;

	const complianceStatus = compareTicketTtrDeadline(
		parsedBookingDate.utcTimestamp,
		parsedResolveDate.utcTimestamp,
		3
	);
	return complianceStatus === null ? null : { status: complianceStatus, thresholdHours: 3 };
}
