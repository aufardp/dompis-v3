import { expect, test } from 'bun:test';
import { safePostgresCode } from './nossa-full-open-recovery';

test('reads a PostgreSQL SQLSTATE from a bounded Drizzle cause chain without exposing messages', () => {
	const wrapped = { message: 'private query details', cause: { errno: '42501', message: 'private database detail' } };
	expect(safePostgresCode(wrapped)).toBe('42501');
	expect(safePostgresCode({ code: '55P03' })).toBe('55P03');
	expect(safePostgresCode({ cause: { errno: 'secret text' } })).toBe('unknown');
	expect(safePostgresCode({ cause: { cause: { code: '42501' } } })).toBe('42501');
});
