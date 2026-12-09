import { expect, test } from 'bun:test';
import { authenticatedDestination, buildUserListSearchParams } from '../src/lib/components/admin/user-management';

test('builds a trimmed user search query with its cursor', () => {
	const parameters = buildUserListSearchParams('  Alice Smith  ', 'user-cursor');

	expect(parameters.toString()).toBe('limit=50&search=Alice+Smith&after=user-cursor');
});

test('omits an empty search and absent cursor', () => {
	const parameters = buildUserListSearchParams('   ', null);

	expect(parameters.toString()).toBe('limit=50');
});

test('routes users who must change password before protected pages', () => {
	expect(authenticatedDestination(true, true)).toBe('/password-change');
	expect(authenticatedDestination(false, true)).toBe('/ticket-management');
	expect(authenticatedDestination(false, false)).toBe('/');
});
