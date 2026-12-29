import {
	classifyTicketLifecycle,
	evaluateB2bTicketTtrCompliance,
	evaluateB2cTicketTtrCompliance,
	evaluateManjaTicketTtrCompliance,
	isTselCnqTicketType,
	parseSourceTimestamp,
	resolveTicketDisplayedMaxTtrDeadline,
	resolveTicketComplianceLabel,
	resolveTicketPriorityCountdown
} from '@dompis/contracts';

export interface TicketTtrViewFacts {
	readonly status: string | null;
	readonly lifecycle?: string;
	readonly customerSegment: string | null;
	readonly customerType: string | null;
	readonly kpiSeg?: string | null;
	readonly operationalBucket?: string | null;
	readonly ticketTypeOne: string | null;
	readonly ticketTypeTwo: string | null;
	readonly ticketIdGamas: string | null;
	readonly bookingDateUtc: string | null;
	readonly reportedDateUtc: string | null;
	readonly resolveDateUtc: string | null;
	readonly guaranteeStatus: string | null;
	readonly flaggingManja: string | null;
}

function closedCountdownState(facts: TicketTtrViewFacts, deadlineUtc: string | null): 'safe' | 'over' | null {
	const resolved = parseSourceTimestamp(facts.resolveDateUtc);
	const deadline = parseSourceTimestamp(deadlineUtc);
	const reported = parseSourceTimestamp(facts.reportedDateUtc);
	if (!resolved.ok || !deadline.ok || (reported.ok && resolved.utcTimestamp < reported.utcTimestamp)) return null;
	return resolved.utcTimestamp <= deadline.utcTimestamp ? 'safe' : 'over';
}

export function calculateTicketTtrView(
	facts: TicketTtrViewFacts,
	currentTime: Date
) {
	const displayedMaxTtr = resolveTicketDisplayedMaxTtrDeadline({
		reportedDate: facts.reportedDateUtc,
		bookingDate: facts.bookingDateUtc,
		guaranteeStatus: facts.guaranteeStatus,
		manjaFlag: facts.flaggingManja,
		customerSegment: facts.customerSegment,
		customerType: facts.customerType,
		ticketTypeOne: facts.ticketTypeOne,
		ticketTypeTwo: facts.ticketTypeTwo,
		ticketIdGamas: facts.ticketIdGamas
	});
	const priorityCountdown = resolveTicketPriorityCountdown({
		ticketTypeTwo: facts.ticketTypeTwo,
		customerType: facts.customerType,
		flaggingManja: facts.flaggingManja,
		reportedDate: facts.reportedDateUtc,
		bookingDate: facts.bookingDateUtc
	}, currentTime);
	const usesB2bCustomerCountdown = facts.kpiSeg === 'b2b' && facts.operationalBucket === 'kpi_customer';
	const countdownAt = usesB2bCustomerCountdown ? displayedMaxTtr?.deadlineUtc ?? null : priorityCountdown.deadlineUtc;
	const countdownBaseAt = usesB2bCustomerCountdown && displayedMaxTtr?.source === 'booking_date'
		? facts.bookingDateUtc
		: facts.reportedDateUtc;
	const b2bCountdownDuration = usesB2bCustomerCountdown && countdownAt && countdownBaseAt
		? Date.parse(countdownAt) - Date.parse(countdownBaseAt)
		: Number.NaN;
	const countdownNearThreshold = usesB2bCustomerCountdown && Number.isFinite(b2bCountdownDuration) && b2bCountdownDuration > 0
		? b2bCountdownDuration / 10
		: priorityCountdown.nearThresholdMilliseconds;
	const countdownRemaining = countdownAt ? Date.parse(countdownAt) - currentTime.getTime() : null;
	const countdownState = usesB2bCustomerCountdown && countdownRemaining !== null && Number.isFinite(countdownRemaining)
		? countdownRemaining <= 0 ? 'over' : countdownNearThreshold !== null && countdownRemaining <= countdownNearThreshold ? 'near' : 'safe'
		: priorityCountdown.state;
	const closed = (facts.lifecycle ?? classifyTicketLifecycle(facts.status)) === 'closed';

	const normalizedCustomerSegment = facts.customerSegment?.trim().toUpperCase();
	const isB2cSegment = (normalizedCustomerSegment === 'DCS' || normalizedCustomerSegment === 'PL-TSEL') &&
		!isTselCnqTicketType(facts.ticketTypeTwo);
	const complianceFacts = {
		status: facts.status,
		reportedDate: facts.reportedDateUtc,
		resolveDate: facts.resolveDateUtc
	};
	const slaCompliance = isB2cSegment
		? evaluateB2cTicketTtrCompliance({
				...complianceFacts,
				customerSegment: facts.customerSegment,
				customerType: facts.customerType
			})
		: evaluateB2bTicketTtrCompliance({
				...complianceFacts,
				ticketTypeOne: facts.ticketTypeOne,
				ticketTypeTwo: facts.ticketTypeTwo,
				ticketIdGamas: facts.ticketIdGamas
			});
	const manjaCompliance = evaluateManjaTicketTtrCompliance({
		status: facts.status,
		flaggingManja: facts.flaggingManja,
		bookingDate: facts.bookingDateUtc,
		resolveDate: facts.resolveDateUtc
	});

	return {
		displayedMaxTtrAt: displayedMaxTtr?.deadlineUtc ?? null,
		displayedMaxTtrSource: displayedMaxTtr?.source ?? null,
		priorityCountdownBucket: priorityCountdown.bucket,
		priorityCountdownAt: countdownAt,
		priorityCountdownState: closed ? closedCountdownState(facts, countdownAt)
			: priorityCountdown.bucket === null && !usesB2bCustomerCountdown ? null : countdownState,
		priorityCountdownRemainingMilliseconds: closed ? null
			: usesB2bCustomerCountdown ? countdownRemaining : priorityCountdown.remainingMilliseconds,
		priorityCountdownNearThresholdMilliseconds: closed ? null : countdownNearThreshold,
		ttrComplianceStatus: slaCompliance?.status ?? null,
		manjaTtrComplianceStatus: manjaCompliance?.status ?? null,
		compliance: resolveTicketComplianceLabel(slaCompliance?.status ?? null, manjaCompliance?.status ?? null, facts.flaggingManja?.trim().toUpperCase() === 'P1')
	};
}
