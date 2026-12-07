import { expect, test } from 'bun:test';
import { isSemestaSummaryFacts, semestaSummaryMatches, type SemestaSummaryFacts } from './semesta-summary-parity';

const fixture: SemestaSummaryFacts = {
	total: 17,
	lifecycle: { open: 10, closed: 6, unknown: 1 },
	kpiSeg: { b2c: 7, b2b: 4, netral: 3, unknown: 3 }
};

test('accepts matching Semesta summary facts', () => {
	expect(semestaSummaryMatches(fixture, structuredClone(fixture))).toBe(true);
});

test('validates runtime summary shape before comparison', () => {
	expect(isSemestaSummaryFacts(fixture)).toBe(true);
	expect(isSemestaSummaryFacts({ ...fixture, total: -1 })).toBe(false);
	expect(isSemestaSummaryFacts({ ...fixture, lifecycle: null })).toBe(false);
	expect(isSemestaSummaryFacts(null)).toBe(false);
});

test('rejects a mismatch in any reported summary dimension', () => {
	const variants: SemestaSummaryFacts[] = [
		{ ...fixture, total: fixture.total + 1 },
		{ ...fixture, lifecycle: { ...fixture.lifecycle, open: fixture.lifecycle.open + 1 } },
		{ ...fixture, lifecycle: { ...fixture.lifecycle, closed: fixture.lifecycle.closed + 1 } },
		{ ...fixture, lifecycle: { ...fixture.lifecycle, unknown: fixture.lifecycle.unknown + 1 } },
		{ ...fixture, kpiSeg: { ...fixture.kpiSeg, b2c: fixture.kpiSeg.b2c + 1 } },
		{ ...fixture, kpiSeg: { ...fixture.kpiSeg, b2b: fixture.kpiSeg.b2b + 1 } },
		{ ...fixture, kpiSeg: { ...fixture.kpiSeg, netral: fixture.kpiSeg.netral + 1 } },
		{ ...fixture, kpiSeg: { ...fixture.kpiSeg, unknown: fixture.kpiSeg.unknown + 1 } }
	];
	for (const variant of variants) expect(semestaSummaryMatches(fixture, variant)).toBe(false);
});
