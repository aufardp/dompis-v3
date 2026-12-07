const fullBenchmarkSizes = new Set([100_000, 500_000, 1_200_000, 3_500_000]);
const maxSyntheticWorkzones = 512;

export function isDaseApiFixtureSize(rows: number, parityOnly: boolean): boolean {
	return Number.isSafeInteger(rows) && (fullBenchmarkSizes.has(rows) || (parityOnly && rows === 1_000));
}

export function isDaseApiFixtureWorkzoneCount(count: number): boolean {
	return Number.isSafeInteger(count) && count >= 1 && count <= maxSyntheticWorkzones;
}
