import { parseSourceTimestamp } from './source-timestamp';
import { classifyTicketLifecycle } from './ticket-lifecycle';
import { compareTicketTtrDeadline } from './ticket-ttr-compliance-utils';

export type B2cTtrComplianceStatus = 'comply' | 'not_comply';

export interface B2cTtrComplianceFacts {
	readonly status: string | null;
	readonly customerSegment: unknown;
	readonly customerType: unknown;
	readonly reportedDate: unknown;
	readonly resolveDate: unknown;
}

export interface B2cTtrComplianceResult {
	readonly status: B2cTtrComplianceStatus;
	readonly thresholdHours: 3 | 6 | 12 | 24;
}

function normalizeText(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const normalizedValue = value.trim().toUpperCase();
	return normalizedValue.length > 0 ? normalizedValue : null;
}

export const b2cComplianceThresholds = {
	HVC_DIAMOND: 3, DIAMOND: 3,
	HVC_PLATINUM: 6, PLATINUM: 6,
	HVC_GOLD: 12, GOLD: 12,
	REGULER: 24, REGULAR: 24
} as const;

export function resolveB2cComplianceThresholdHours(customerType: unknown): 3 | 6 | 12 | 24 | null {
	const key = normalizeText(customerType)?.replace(/[\s-]+/g, '_') ?? '';
	return Object.hasOwn(b2cComplianceThresholds, key) ? b2cComplianceThresholds[key as keyof typeof b2cComplianceThresholds] : null;
}

/** Evaluate only the approved B2C compliance path; other ticket families return null. */
export function evaluateB2cTicketTtrCompliance(
	facts: B2cTtrComplianceFacts
): B2cTtrComplianceResult | null {
	if (classifyTicketLifecycle(facts.status) !== 'closed') return null;

	const customerSegment = normalizeText(facts.customerSegment);
	if (customerSegment !== 'DCS' && customerSegment !== 'PL-TSEL') return null;

	const thresholdHours = resolveB2cComplianceThresholdHours(facts.customerType);
	if (thresholdHours === null) return null;

	const parsedReportedDate = parseSourceTimestamp(facts.reportedDate);
	const parsedResolveDate = parseSourceTimestamp(facts.resolveDate);
	if (!parsedReportedDate.ok || !parsedResolveDate.ok) return null;

	const complianceStatus = compareTicketTtrDeadline(
		parsedReportedDate.utcTimestamp,
		parsedResolveDate.utcTimestamp,
		thresholdHours
	);
	if (complianceStatus === null) return null;
	return {
		status: complianceStatus,
		thresholdHours
	};
}
