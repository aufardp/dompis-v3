export type PemenanganResult = 'comply_manja' | 'comply' | 'not_comply';
export type PemenanganReason = 'osla' | 'gamas' | 'open_nwh' | 'open_wh' | 'unclassified';

export interface PemenanganTicketFacts {
	lifecycle: 'open' | 'closed' | 'unknown';
	reportedAt: Date;
	resolvedAt: Date | null;
	bookingAt: Date | null;
	manja: boolean;
	ttrHours: number;
	gamasIncident: string | null;
	workingHour: string | null;
}

export interface PemenanganAssessment {
	result: PemenanganResult;
	reason: PemenanganReason | null;
}

/** Evaluate a ticket at one timestamp; `workingHour` is the NOSSA C_WORKING_HOUR value. */
export function assessPemenanganTicket(
	ticket: PemenanganTicketFacts,
	asOf: Date,
	monthStart: Date
): PemenanganAssessment | null {
	if (!Number.isFinite(ticket.reportedAt.getTime()) || !Number.isFinite(asOf.getTime()) ||
		!Number.isFinite(monthStart.getTime()) || !Number.isFinite(ticket.ttrHours) || ticket.ttrHours <= 0) return null;
	if (ticket.reportedAt > asOf) return null;
	const ttrDeadline = ticket.reportedAt.getTime() + ticket.ttrHours * 3_600_000;
	if (!Number.isFinite(ttrDeadline)) return null;

	const hasResolved = ticket.lifecycle === 'closed' && ticket.resolvedAt !== null;
	const resolvedAt = ticket.resolvedAt?.getTime();
	if (ticket.lifecycle === 'closed' && (resolvedAt === undefined || !Number.isFinite(resolvedAt) || resolvedAt < ticket.reportedAt.getTime())) return null;
	const closedResolvedAt = resolvedAt ?? Number.NaN;
	const resolvedByAsOf = hasResolved && closedResolvedAt <= asOf.getTime();
	const openAtAsOf = ticket.lifecycle === 'open' || (hasResolved && closedResolvedAt > asOf.getTime());
	if (!resolvedByAsOf && !openAtAsOf) return null;

	let result: PemenanganResult;
	if (resolvedByAsOf) {
		if (closedResolvedAt > ttrDeadline) result = 'not_comply';
		else if (ticket.manja && ticket.bookingAt && Number.isFinite(ticket.bookingAt.getTime()) &&
			closedResolvedAt <= ticket.bookingAt.getTime() + 3 * 3_600_000) result = 'comply_manja';
		else result = 'comply';
	} else {
		result = ttrDeadline < asOf.getTime() ? 'not_comply' : 'comply';
	}

	if (result !== 'not_comply') return { result, reason: null };
	if (openAtAsOf && ticket.reportedAt < monthStart) return { result, reason: 'osla' };
	if (ticket.gamasIncident?.trim()) return { result, reason: 'gamas' };
	const workingHour = ticket.workingHour?.trim().toUpperCase();
	if (workingHour === 'NO') return { result, reason: 'open_nwh' };
	if (workingHour === 'YES') return { result, reason: 'open_wh' };
	return { result, reason: 'unclassified' };
}
