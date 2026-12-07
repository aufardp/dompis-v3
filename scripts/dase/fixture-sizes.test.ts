import { expect, test } from 'bun:test';
import { isDaseApiFixtureSize, isDaseApiFixtureWorkzoneCount } from './fixture-sizes';

test('allows only named benchmark volumes, except the small parity fixture', () => {
	for (const size of [100_000, 500_000, 1_200_000, 3_500_000]) {
		expect(isDaseApiFixtureSize(size, false)).toBe(true);
	}
	expect(isDaseApiFixtureSize(1_000, true)).toBe(true);
	expect(isDaseApiFixtureSize(1_000, false)).toBe(false);
	expect(isDaseApiFixtureSize(1_200_001, false)).toBe(false);
});

test('bounds synthetic Workzone cardinality while allowing the local maximum Area scope', () => {
	expect(isDaseApiFixtureWorkzoneCount(1)).toBe(true);
	expect(isDaseApiFixtureWorkzoneCount(32)).toBe(true);
	expect(isDaseApiFixtureWorkzoneCount(393)).toBe(true);
	expect(isDaseApiFixtureWorkzoneCount(512)).toBe(true);
	expect(isDaseApiFixtureWorkzoneCount(0)).toBe(false);
	expect(isDaseApiFixtureWorkzoneCount(513)).toBe(false);
	expect(isDaseApiFixtureWorkzoneCount(32.5)).toBe(false);
});
