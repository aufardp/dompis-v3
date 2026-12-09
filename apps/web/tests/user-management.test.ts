import { expect, test } from 'bun:test';
import { buildUserListSearchParams, clearPasswordResetDraft, type PasswordResetDraft } from '../src/lib/components/admin/user-management';

test('builds a trimmed user search query with its cursor', () => {
	const parameters = buildUserListSearchParams('  Alice Smith  ', 'user-cursor');

	expect(parameters.toString()).toBe('limit=50&search=Alice+Smith&after=user-cursor');
});

test('omits an empty search and absent cursor', () => {
	const parameters = buildUserListSearchParams('   ', null);

	expect(parameters.toString()).toBe('limit=50');
});

test('clears every password reset secret after the request', () => {
	const draft: PasswordResetDraft = {
		password: 'new-secret', passwordConfirm: 'new-secret', currentPassword: 'admin-secret'
	};

	expect(clearPasswordResetDraft(draft)).toEqual({ password: '', passwordConfirm: '', currentPassword: '' });
});
