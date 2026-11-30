import { parseSourceTimestamp } from './source-timestamp';
import { classifyTicketLifecycle } from './ticket-lifecycle';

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

function resolveB2cComplianceThresholdHours(customerType: unknown): 3 | 6 | 12 | 24 | null {
	switch (normalizeText(customerType)) {
		case 'HVC_DIAMOND':
			return 3;
		case 'HVC_PLATINUM':
			return 6;
		case 'HVC_GOLD':
			return 12;
		case 'REGULER':
			return 24;
		default:
			return null;
	}
}

function toUtcMicroseconds(utcTimestamp: string): bigint | null {
	const wholeSecondMilliseconds = Date.parse(`${utcTimestamp.slice(0, 19)}Z`);
	if (!Number.isFinite(wholeSecondMilliseconds)) return null;
	const fractionalMicroseconds = BigInt(utcTimestamp.slice(20, 26));
	return BigInt(wholeSecondMilliseconds) * 1000n + fractionalMicroseconds;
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

	const reportedMicroseconds = toUtcMicroseconds(parsedReportedDate.utcTimestamp);
	const resolvedMicroseconds = toUtcMicroseconds(parsedResolveDate.utcTimestamp);
	if (reportedMicroseconds === null || resolvedMicroseconds === null) return null;

	const complianceDeadlineMicroseconds = reportedMicroseconds + BigInt(thresholdHours) * 60n * 60n * 1_000_000n;
	return {
		status: resolvedMicroseconds <= complianceDeadlineMicroseconds ? 'comply' : 'not_comply',
		thresholdHours
	};
}
