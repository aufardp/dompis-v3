export interface NossaTicketIdentity {
	readonly incident: string;
}

export type NossaTicketRefreshDecision = 'different_incident' | 'unchanged' | 'refresh_full_row';

/**
 * The owner requires a full current-row refresh whenever an observation for
 * the same incident differs. Source timestamps remain ticket data, but do not
 * suppress a changed row when they are equal, missing, or older.
 */
export function decideNossaTicketRefresh(
	previous: NossaTicketIdentity,
	incoming: NossaTicketIdentity,
	canonicalRowsMatch: boolean
): NossaTicketRefreshDecision {
	if (previous.incident !== incoming.incident) return 'different_incident';
	return canonicalRowsMatch ? 'unchanged' : 'refresh_full_row';
}
