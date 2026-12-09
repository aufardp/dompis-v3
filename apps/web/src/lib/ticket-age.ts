export function ticketAgeMilliseconds(
	reportedAt: string | null,
	lifecycle: string,
	resolvedAt: string | null,
	nowMilliseconds = Date.now()
): number | null {
	if (lifecycle === 'closed' && !resolvedAt) return null;
	if (!reportedAt) return null;
	const endMilliseconds = lifecycle === 'closed' ? new Date(resolvedAt!).getTime() : nowMilliseconds;
	const ageMilliseconds = endMilliseconds - new Date(reportedAt).getTime();
	return Number.isFinite(ageMilliseconds) && ageMilliseconds >= 0 ? ageMilliseconds : null;
}
