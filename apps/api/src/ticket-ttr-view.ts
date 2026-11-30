import {
	evaluateB2bTicketTtrCompliance,
	evaluateB2cTicketTtrCompliance,
	evaluateManjaTicketTtrCompliance,
	resolveTicketDisplayedMaxTtrDeadline,
	resolveTicketPriorityCountdown
} from '@dompis/contracts';

export interface TicketTtrViewFacts {
	readonly status: string | null;
	readonly customerSegment: string | null;
	readonly customerType: string | null;
	readonly ticketTypeOne: string | null;
	readonly ticketTypeTwo: string | null;
	readonly ticketIdGamas: string | null;
	readonly bookingDateUtc: string | null;
	readonly reportedDateUtc: string | null;
	readonly resolveDateUtc: string | null;
	readonly guaranteeStatus: string | null;
	readonly flaggingManja: string | null;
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

	const normalizedCustomerSegment = facts.customerSegment?.trim().toUpperCase();
	const isB2cSegment = normalizedCustomerSegment === 'DCS' || normalizedCustomerSegment === 'PL-TSEL';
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
		priorityCountdownAt: priorityCountdown.deadlineUtc,
		priorityCountdownState: priorityCountdown.bucket === null ? null : priorityCountdown.state,
		priorityCountdownRemainingMilliseconds: priorityCountdown.remainingMilliseconds,
		priorityCountdownNearThresholdMilliseconds: priorityCountdown.nearThresholdMilliseconds,
		ttrComplianceStatus: slaCompliance?.status ?? null,
		manjaTtrComplianceStatus: manjaCompliance?.status ?? null
	};
}
