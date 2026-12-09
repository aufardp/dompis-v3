export interface PasswordResetDraft {
	readonly password: string;
	readonly passwordConfirm: string;
	readonly currentPassword: string;
}

export function buildUserListSearchParams(search: string, after: string | null): URLSearchParams {
	const parameters = new URLSearchParams({ limit: '50' });
	const normalizedSearch = search.trim();
	if (normalizedSearch) parameters.set('search', normalizedSearch);
	if (after) parameters.set('after', after);
	return parameters;
}

export function clearPasswordResetDraft(draft: PasswordResetDraft): PasswordResetDraft {
	return { ...draft, password: '', passwordConfirm: '', currentPassword: '' };
}
