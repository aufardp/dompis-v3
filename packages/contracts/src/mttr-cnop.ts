import { TSEL_CNQ_TYPE, TSEL_CNQ_TTR_HOURS } from './tsel-cnq';

export const mttrCnopVersion = 'mttr-cnop-v7';
export const mttrCnopMetrics = {
	low: { label: 'TTR Low', type: 'TSEL LOW', hours: 24, target: 90 },
	minor: { label: 'TTR Minor', type: 'TSEL MINOR', hours: 12, target: 90 },
	major: { label: 'TTR Major', type: 'TSEL MAJOR', hours: 8, target: 80 },
	cnq: { label: 'TTR CNQ', type: TSEL_CNQ_TYPE, hours: TSEL_CNQ_TTR_HOURS, target: null },
	critical: { label: 'TTR Critical', type: 'TSEL CRITICAL', hours: 4, target: 70 },
	premium: { label: 'TTR Premium', type: 'TSEL PREMIUM SITE', hours: 2, target: 90 }
} as const;

export type MttrCnopMetric = keyof typeof mttrCnopMetrics;
export const mttrCnopReportMetrics = ['low', 'minor', 'major', 'critical', 'premium'] as const satisfies readonly MttrCnopMetric[];
export type MttrCnopReportMetric = typeof mttrCnopReportMetrics[number];
export type MttrCnopDetailMetric = MttrCnopMetric | 'unclassified' | 'all_classified';
export type MttrCnopLevel = 'area' | 'region' | 'branch';
export type MttrCnopResult = 'comply' | 'not_comply' | 'unassessable';
export type MttrCnopDetailResult = MttrCnopResult | 'excluded';
export type MttrCnopExclusionSummary = { unitId: string; name: string; total: number };
export type MttrCnopCounts = Record<MttrCnopResult, number>;
export type MttrCnopRow = {
	unitId: string;
	name: string;
	metrics: Record<MttrCnopMetric, MttrCnopCounts>;
	unclassified: number;
};

export function mttrCnopRates(comply: number, notComply: number, level: MttrCnopLevel, metric: MttrCnopMetric) {
	const metricTarget = mttrCnopMetrics[metric].target;
	return ttrRatesAtTarget(comply, notComply, metricTarget === null ? null : (level === 'area' ? 70 : metricTarget) * 100);
}

export function achievementAtTarget(real: number | null, target: number | null): number | null {
	if (real === null || target === null) return null;
	return target === 0 ? 100 : real * 100 / target;
}

export function ttrRatesAtTarget(comply: number, notComply: number, targetBasisPoints: number | null) {
	const total = comply + notComply;
	const real = total ? comply * 100 / total : 100;
	const target = targetBasisPoints === null ? null : targetBasisPoints / 100;
	const additionalComply = total > 0 && targetBasisPoints !== null && targetBasisPoints < 10000
		? Math.max(0, Math.ceil((targetBasisPoints * total - 10000 * comply) / (10000 - targetBasisPoints)))
		: null;
	return { real, ach: achievementAtTarget(real, target),
		target, hasSamples: total > 0, additionalComply };
}

export function mttrCnopMonthBounds(month: string) {
	if (!/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(month)) return null;
	const from = new Date(`${month}-01T00:00:00+07:00`);
	const year = Number(month.slice(0, 4));
	const value = Number(month.slice(5));
	const next = value === 12 ? `${year + 1}-01` : `${year}-${String(value + 1).padStart(2, '0')}`;
	const until = new Date(`${next}-01T00:00:00+07:00`);
	return Number.isFinite(until.getTime()) ? { from, until } : null;
}
