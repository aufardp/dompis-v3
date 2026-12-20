export const TICKET_LIFECYCLE_RULE_VERSION = 'ticket-lifecycle-v1';

export const OPEN_TICKET_STATUSES = ['NEW', 'DRAFT', 'ANALYSIS', 'PENDING', 'BACKEND'] as const;
const openTicketStatuses: ReadonlySet<string> = new Set(OPEN_TICKET_STATUSES);

const closedTicketStatuses: ReadonlySet<string> = new Set([
	'FINALCHECK', 'RESOLVED', 'MEDIACARE', 'SALAMSIM', 'CLOSED'
]);

export type TicketLifecycle = 'open' | 'closed' | 'unknown';

export function classifyTicketLifecycle(status: string | null): TicketLifecycle {
	if (status !== null && openTicketStatuses.has(status)) return 'open';
	if (status !== null && closedTicketStatuses.has(status)) return 'closed';
	return 'unknown';
}

/** Apply only to an accepted latest status for the same incident. */
export function isTicketReopen(previousStatus: string | null, acceptedStatus: string | null): boolean {
	return classifyTicketLifecycle(previousStatus) === 'closed' &&
		classifyTicketLifecycle(acceptedStatus) === 'open';
}
