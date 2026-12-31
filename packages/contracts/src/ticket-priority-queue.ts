export const ticketPriorityQueueRisks = ['overdue', 'near', 'inactive'] as const;
export type TicketPriorityQueueRisk = (typeof ticketPriorityQueueRisks)[number];
export type TicketPriorityQueueReason = 'deadline_passed' | 'deadline_near' | 'status_inactive' | 'worklog_inactive' | 'no_update_recorded';
export const ticketPriorityQueueInactiveHours = 3;

export interface TicketPriorityQueueItem {
	incident: string;
	status: string;
	ownerGroup: string | null;
	workzone: { code: string; name: string };
	risk: TicketPriorityQueueRisk;
	reasons: TicketPriorityQueueReason[];
	deadlineAt: string | null;
	lastActivityAt: string | null;
}

export interface TicketPriorityQueuePage {
	asOf: string;
	revision: number;
	counts: Record<TicketPriorityQueueRisk, number>;
	items: TicketPriorityQueueItem[];
	nextCursor: string | null;
}
