import { expect, test } from 'bun:test';
import { getDatabasePoolMax } from './connection-options';

test('uses the safe API database pool default and accepts bounded overrides', () => {
	expect(getDatabasePoolMax(undefined)).toBe(4);
	expect(getDatabasePoolMax('1')).toBe(1);
	expect(getDatabasePoolMax('16')).toBe(16);
	expect(getDatabasePoolMax('64')).toBe(64);
});

test('rejects malformed or unbounded API database pool overrides', () => {
	for (const value of ['', '0', '1.5', '65', 'NaN', '1e2', ' 4']) {
		expect(() => getDatabasePoolMax(value)).toThrow('invalid_database_pool_max');
	}
});
