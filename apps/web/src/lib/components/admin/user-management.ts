export function buildUserListSearchParams(search: string, after: string | null): URLSearchParams {
	const parameters = new URLSearchParams({ limit: '50' });
	const normalizedSearch = search.trim();
	if (normalizedSearch) parameters.set('search', normalizedSearch);
	if (after) parameters.set('after', after);
	return parameters;
}

export function authenticatedDestination(mustChangePassword: boolean, canReadTickets: boolean): string {
	if (mustChangePassword) return '/password-change';
	return canReadTickets ? '/ticket-management' : '/';
}
