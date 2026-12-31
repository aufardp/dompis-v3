export type TicketServiceHistoryDays = 7 | 30;

export interface TicketServiceHistoryItem {
	incident: string;
	reportedAt: string;
	lifecycle: 'open' | 'closed';
	workzone: string;
	ticketType: string | null;
	hasGamasRelation: boolean;
}

export type TicketServiceHistory =
	| { status: 'unavailable'; reason: 'service_identity' | 'reported_at' }
	| { status: 'too_many'; from: string; before: string }
	| {
		status: 'available'; from: string; before: string;
		incidentCount: number; episodeCount: number;
		items: TicketServiceHistoryItem[]; nextCursor: string | null;
	};
