export interface SemestaSummaryFacts {
	total: number;
	lifecycle: { open: number; closed: number; unknown: number };
	kpiSeg: { b2c: number; b2b: number; netral: number; unknown: number };
}

function isCount(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isSemestaSummaryFacts(value: unknown): value is SemestaSummaryFacts {
	if (!isRecord(value) || !isRecord(value.lifecycle) || !isRecord(value.kpiSeg)) return false;
	const { lifecycle, kpiSeg } = value;
	return isCount(value.total) && isCount(lifecycle.open) && isCount(lifecycle.closed) &&
		isCount(lifecycle.unknown) && isCount(kpiSeg.b2c) && isCount(kpiSeg.b2b) &&
		isCount(kpiSeg.netral) && isCount(kpiSeg.unknown);
}

export function semestaSummaryMatches(
	actual: SemestaSummaryFacts,
	expected: SemestaSummaryFacts
): boolean {
	return actual.total === expected.total &&
		actual.lifecycle.open === expected.lifecycle.open &&
		actual.lifecycle.closed === expected.lifecycle.closed &&
		actual.lifecycle.unknown === expected.lifecycle.unknown &&
		actual.kpiSeg.b2c === expected.kpiSeg.b2c &&
		actual.kpiSeg.b2b === expected.kpiSeg.b2b &&
		actual.kpiSeg.netral === expected.kpiSeg.netral &&
		actual.kpiSeg.unknown === expected.kpiSeg.unknown;
}
