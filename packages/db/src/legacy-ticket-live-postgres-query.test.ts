import { expect, test } from 'bun:test';
import { buildLegacyLiveTargetIdentityQuery } from './legacy-ticket-live-postgres-query';

test('quotes PostgreSQL camelCase result aliases used by the role preflight', () => {
	const query = buildLegacyLiveTargetIdentityQuery();
	expect(query).toContain('AS "databaseName"');
	expect(query).toContain('AS "roleName"');
	expect(query).toContain('AS "isSuperuser"');
	expect(query).toContain('AS "canReadRevisionSingleton"');
});
