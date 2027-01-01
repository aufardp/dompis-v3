export const statusDurationModes = ['completed', 'waiting'] as const;
export type StatusDurationMode = typeof statusDurationModes[number];
export const statusDurationIssues = ['missing_start', 'missing_timestamp', 'same_time', 'reversed_time', 'broken_chain', 'status_mismatch', 'history_limit'] as const;
export type StatusDurationIssue = typeof statusDurationIssues[number];

export interface TicketAnalyticsSnapshot { asOf: string; revision: number }
export interface TicketAnalyticsPage<T> { items: T[]; nextCursor: string | null }
export interface StatusDurationSummary extends TicketAnalyticsSnapshot {
	rows: { status: string; intervals: number; tickets: number; medianSeconds: number; p90Seconds: number | null; longestSeconds: number }[];
	quality: { reason: StatusDurationIssue; tickets: number }[];
}
export interface StatusDurationItem {
	incident: string; status: string; from: string | null; before: string | null; durationSeconds: number | null; reason: StatusDurationIssue | null;
}

export interface IncidentSpikeSlot { hour: string; count: number; usable: boolean; late: number }
export interface IncidentSpikeSummary extends TicketAnalyticsSnapshot {
	hour: string; count: number; late: number; median: number | null; samples: number;
	signal: 'spike' | 'normal' | 'provisional' | 'insufficient_baseline'; rule: 'incident-spike-v1';
	history: IncidentSpikeSlot[]; gamasGroups: number; topTypes: { type: string; count: number }[];
}
export interface IncidentSpikeItem { incident: string; status: string; reportedAt: string; ticketType: string; hasGamasRelation: boolean; late: boolean }
