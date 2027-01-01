import { expect, test } from 'bun:test';
import { achievementAtTarget, mttrCnopMetrics, mttrCnopMonthBounds, mttrCnopRates, ttrRatesAtTarget } from './mttr-cnop';

test('CNOP uses its own durations and published targets', () => {
	expect(Object.values(mttrCnopMetrics).map((metric) => metric.hours)).toEqual([24, 12, 8, 6, 4, 2]);
	expect(mttrCnopRates(1179, 20, 'area', 'low').ach).toBeCloseTo(140.4742, 4);
	expect(mttrCnopRates(8, 1, 'branch', 'minor').ach).toBeCloseTo(98.7654, 4);
	expect(mttrCnopRates(1, 1, 'region', 'premium')).toMatchObject({ real: 50, target: 90 });
	expect(mttrCnopRates(0, 0, 'branch', 'major')).toEqual({ real: 100, ach: 125, target: 80, hasSamples: false, additionalComply: null });
});

test('December uses a half-open month in WIB', () => {
	const period = mttrCnopMonthBounds('2026-12');
	expect(period?.from.toISOString()).toBe('2026-11-30T17:00:00.000Z');
	expect(period?.until.toISOString()).toBe('2026-12-31T17:00:00.000Z');
	expect(mttrCnopMonthBounds('2026-13')).toBeNull();
});

test('reports CNQ Real without an unapproved Ach target at any level', () => {
	for (const level of ['area', 'region', 'branch'] as const) {
		expect(mttrCnopRates(3, 1, level, 'cnq')).toEqual({ real: 75, ach: null, target: null, hasSamples: true, additionalComply: null });
	}
});

test('forecasts the minimum number of new compliant tickets at the applied target', () => {
	expect(mttrCnopRates(8, 1, 'branch', 'minor').additionalComply).toBe(1);
	expect(mttrCnopRates(80, 20, 'region', 'premium').additionalComply).toBe(100);
	expect(mttrCnopRates(9, 1, 'branch', 'low').additionalComply).toBe(0);
	expect(mttrCnopRates(8, 1, 'area', 'minor').additionalComply).toBe(0);
	expect(mttrCnopRates(1, 1, 'area', 'low').additionalComply).toBe(2);
	expect(mttrCnopRates(89_999, 10_001, 'branch', 'low').additionalComply).toBe(10);
});

test('the shared TTR table uses a configurable target in basis points, including zero and 100 percent', () => {
	expect(ttrRatesAtTarget(88, 12, 9171)).toMatchObject({ real: 88, target: 91.71, additionalComply: 45 });
	expect(ttrRatesAtTarget(0, 1, 0)).toMatchObject({ real: 0, ach: 100, additionalComply: 0 });
	expect(ttrRatesAtTarget(9, 1, 10000)).toMatchObject({ real: 90, ach: 90, additionalComply: null });
	expect(ttrRatesAtTarget(0, 0, 10000)).toMatchObject({ real: 100, ach: 100, additionalComply: null });
});

test('achievement distinguishes pending results, zero percent, and above-target values', () => {
	expect(achievementAtTarget(null, 90)).toBeNull();
	expect(achievementAtTarget(0, 90)).toBe(0);
	expect(achievementAtTarget(100, 90)).toBeCloseTo(111.1111, 4);
	expect(achievementAtTarget(100, null)).toBeNull();
	expect(achievementAtTarget(null, 0)).toBeNull();
});
