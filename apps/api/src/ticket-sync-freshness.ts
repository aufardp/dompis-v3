export type TicketSyncResource = 'nossa' | 'nossa_closed';
export type TicketSyncFreshness = 'fresh' | 'stale' | 'unknown';

const freshnessThresholdMs: Record<TicketSyncResource, number> = {
	nossa: 2 * 2 * 60_000,
	nossa_closed: 2 * 5 * 60_000
};

export function getTicketSyncFreshness(
	resource: TicketSyncResource,
	lastSuccessfulAt: string | null,
	asOf: Date
): TicketSyncFreshness {
	if (!lastSuccessfulAt || !Number.isFinite(asOf.getTime())) return 'unknown';
	const lastSuccessMilliseconds = Date.parse(lastSuccessfulAt);
	if (!Number.isFinite(lastSuccessMilliseconds) || lastSuccessMilliseconds > asOf.getTime()) return 'unknown';
	return asOf.getTime() - lastSuccessMilliseconds >= freshnessThresholdMs[resource] ? 'stale' : 'fresh';
}
