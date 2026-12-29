import { evaluateB2bTicketTtrCompliance, resolveB2bTicketTtrThresholdHours } from './ticket-b2b-ttr-compliance';
import { evaluateB2cTicketTtrCompliance, resolveB2cComplianceThresholdHours } from './ticket-b2c-ttr-compliance';
import { parseSourceTimestamp } from './source-timestamp';
import { isTselCnqTicketType } from './tsel-cnq';

export interface TicketTtrComplianceProjectionFacts {
	readonly status: string | null;
	readonly customerSegment: string | null;
	readonly customerType: string | null;
	readonly ticketTypeOne: string | null;
	readonly ticketTypeTwo: string | null;
	readonly ticketIdGamas: string | null;
	readonly reportedDate: unknown;
	readonly resolveDate: unknown;
}

export interface TicketTtrComplianceProjection {
	readonly slaSeconds: number | null;
	readonly deadlineAt: string | null;
	readonly status: 'comply' | 'not_comply' | null;
}

function addThresholdToUtcTimestamp(utcTimestamp: string, thresholdHours: number): string | null {
	const wholeSecondMilliseconds = Date.parse(`${utcTimestamp.slice(0, 19)}Z`);
	if (!Number.isFinite(wholeSecondMilliseconds)) return null;
	const startMicroseconds = BigInt(wholeSecondMilliseconds) * 1_000n + BigInt(utcTimestamp.slice(20, 26));
	const thresholdTenthsOfHour = BigInt(Math.round(thresholdHours * 10));
	const deadlineMicroseconds = startMicroseconds + thresholdTenthsOfHour * 360_000_000n;
	let wholeDeadlineSeconds = deadlineMicroseconds / 1_000_000n;
	let fractionalMicroseconds = deadlineMicroseconds % 1_000_000n;
	if (fractionalMicroseconds < 0n) {
		wholeDeadlineSeconds -= 1n;
		fractionalMicroseconds += 1_000_000n;
	}
	const deadlineMilliseconds = Number(wholeDeadlineSeconds * 1_000n);
	if (!Number.isFinite(deadlineMilliseconds)) return null;
	const deadlineDate = new Date(deadlineMilliseconds);
	if (!Number.isFinite(deadlineDate.getTime())) return null;
	try {
		return `${deadlineDate.toISOString().slice(0, 19)}.${fractionalMicroseconds.toString().padStart(6, '0')}Z`;
	} catch {
		return null;
	}
}

/** Project the schema's compliance threshold/deadline/status; display Max TTR and countdown stay separate. */
export function projectTicketTtrCompliance(
	facts: TicketTtrComplianceProjectionFacts
): TicketTtrComplianceProjection {
	const normalizedCustomerSegment = facts.customerSegment?.trim().toUpperCase() ?? '';
	const isBusinessToConsumerSegment = (normalizedCustomerSegment === 'DCS' || normalizedCustomerSegment === 'PL-TSEL') &&
		!isTselCnqTicketType(facts.ticketTypeTwo);
	const thresholdHours = isBusinessToConsumerSegment
		? resolveB2cComplianceThresholdHours(facts.customerType)
		: resolveB2bTicketTtrThresholdHours(facts.ticketTypeOne, facts.ticketTypeTwo, facts.ticketIdGamas);
	if (thresholdHours === null) return { slaSeconds: null, deadlineAt: null, status: null };

	const compliance = isBusinessToConsumerSegment
		? evaluateB2cTicketTtrCompliance({
				status: facts.status,
				customerSegment: facts.customerSegment,
				customerType: facts.customerType,
				reportedDate: facts.reportedDate,
				resolveDate: facts.resolveDate
			})
		: evaluateB2bTicketTtrCompliance({
				status: facts.status,
				ticketTypeOne: facts.ticketTypeOne,
				ticketTypeTwo: facts.ticketTypeTwo,
				ticketIdGamas: facts.ticketIdGamas,
				reportedDate: facts.reportedDate,
				resolveDate: facts.resolveDate
			});
	if (compliance === null) {
		return { slaSeconds: Math.round(thresholdHours * 3_600), deadlineAt: null, status: null };
	}

	const parsedReportedDate = parseSourceTimestamp(facts.reportedDate);
	const deadlineAt = parsedReportedDate.ok
		? addThresholdToUtcTimestamp(parsedReportedDate.utcTimestamp, thresholdHours)
		: null;
	return {
		slaSeconds: Math.round(thresholdHours * 3_600),
		deadlineAt,
		status: compliance.status
	};
}
