import type { MttrCnopReportMetric } from './mttr-cnop';
import type { WhfRepeatCounts, WhfSegmentMeasure } from './iofn-whf';

export const iofnGroups = { WHF: 'Fixed broadband', ENT: 'Enterprise', WHM: 'Mobile broadband', ONM: 'Pemeliharaan' } as const;
export type IofnGroup = keyof typeof iofnGroups;
export const iofnLevels = ['area', 'region', 'branch', 'service_area', 'workzone'] as const;
export type IofnLevel = typeof iofnLevels[number];
export const iofnLevelLabels: Record<IofnLevel, string> = {
	area: 'Area', region: 'Region', branch: 'Branch', service_area: 'Service Area', workzone: 'Workzone'
};

export type IofnTarget = { pi: number; lower: number; upper: number | null };
export type IofnIndicator = IofnTarget & { group: IofnGroup; label: string; metric?: MttrCnopReportMetric };

export const iofnCatalog: readonly IofnIndicator[] = [
	{ pi: 1, group: 'WHF', label: 'Assurance Guarantee', lower: 9171, upper: null },
	{ pi: 2, group: 'WHF', label: 'Service Availability', lower: 9852, upper: null },
	{ pi: 3, group: 'WHF', label: 'TTR Comply 36 jam (non-HVC)', lower: 9850, upper: 9960 },
	{ pi: 4, group: 'WHF', label: 'TTR Comply 3 jam (D,V)', lower: 9525, upper: null },
	{ pi: 5, group: 'WHF', label: 'TTR Comply 6 jam (P)', lower: 9500, upper: null },
	{ pi: 6, group: 'ENT', label: 'Assurance Guarantee DATIN', lower: 9100, upper: null },
	{ pi: 7, group: 'ENT', label: 'TTR Indibiz Reguler 24 jam', lower: 9500, upper: null },
	{ pi: 8, group: 'ENT', label: 'TTR K1 DATIN 43 menit', lower: 9000, upper: null },
	{ pi: 9, group: 'ENT', label: 'TTR K2/K1 Repair DATIN 3,6 jam', lower: 9600, upper: null },
	{ pi: 10, group: 'ENT', label: 'TTR K3 DATIN 7,2 jam', lower: 9200, upper: null },
	{ pi: 11, group: 'ENT', label: 'TTR Compliance WiFi', lower: 9500, upper: null },
	{ pi: 12, group: 'WHM', label: 'MTTRi Critical', lower: 7300, upper: null, metric: 'critical' },
	{ pi: 13, group: 'WHM', label: 'MTTRi Low', lower: 9100, upper: null, metric: 'low' },
	{ pi: 14, group: 'WHM', label: 'MTTRi Major', lower: 8200, upper: null, metric: 'major' },
	{ pi: 15, group: 'WHM', label: 'MTTRi Minor', lower: 9100, upper: null, metric: 'minor' },
	{ pi: 16, group: 'WHM', label: 'MTTRi Premium Site', lower: 9100, upper: null, metric: 'premium' },
	{ pi: 17, group: 'WHM', label: 'Transport Service Availability Access*', lower: 9970, upper: 9996 },
	{ pi: 18, group: 'ONM', label: '% Closed SQM EBIS DATIN', lower: 9200, upper: null },
	{ pi: 19, group: 'ONM', label: '% Closed SQM HSI', lower: 7900, upper: null },
	{ pi: 20, group: 'ONM', label: 'Underspec DATIN', lower: 9000, upper: null },
	{ pi: 21, group: 'ONM', label: 'Underspec HSI EBIS', lower: 9000, upper: null },
	{ pi: 22, group: 'ONM', label: 'MTTRq RAN to Core Critical*', lower: 8830, upper: 9130 },
	{ pi: 23, group: 'ONM', label: 'MTTRq RAN to Core Major*', lower: 8830, upper: 9130 },
	{ pi: 24, group: 'ONM', label: 'MTTRq RAN to Core Minor*', lower: 9350, upper: 9490 }
];

export const defaultIofnTargets = iofnCatalog.map(({ pi, lower, upper }) => ({ pi, lower, upper }));

export function normalizeIofnTargets(targets: readonly IofnTarget[]): IofnTarget[] | null {
	if (targets.length !== iofnCatalog.length) return null;
	const byPi = new Map(targets.map((target) => [target.pi, target]));
	const ordered: IofnTarget[] = [];
	for (const indicator of iofnCatalog) {
		const target = byPi.get(indicator.pi);
		if (!target || !Number.isInteger(target.lower) || target.lower < 0 || target.lower > 10000 ||
			(indicator.upper === null ? target.upper !== null :
				target.upper === null || !Number.isInteger(target.upper) || target.upper < target.lower || target.upper > 10000)) return null;
		ordered.push({ pi: target.pi, lower: target.lower, upper: target.upper });
	}
	return ordered;
}

export function parseIofnPercent(text: string): number | null {
	const value = text.trim();
	if (!/^\d{1,3}(?:[,.]\d{1,2})?$/.test(value)) return null;
	const percent = Math.round(Number(value.replace(',', '.')) * 100);
	return percent <= 10000 ? percent : null;
}

export function assessIofn(comply: number, notComply: number, lower: number) {
	const assessed = comply + notComply;
	const real = assessed === 0 ? 100 : comply * 100 / assessed;
	const status = assessed === 0 || comply * 10000 >= lower * assessed ? 'achieved' : 'below_target';
	return { real, status } as const;
}

export type IofnUnit = { id: string; name: string; level: IofnLevel; parentId: string | null; scopeLabel?: string };
export type IofnLocation = Pick<IofnUnit, 'id' | 'level'>;
export type IofnMeasure = {
	pi: number; real: number | null;
	status: 'achieved' | 'below_target' | 'unavailable' | 'waiting_data' | 'waiting_assessment' | 'by_segment' | 'calculation_limited';
	comply?: number; notComply?: number; unassessable?: number; excluded?: number;
	repeat?: WhfRepeatCounts; segments?: WhfSegmentMeasure[];
};
export type IofnReport = {
	month: string; asOf: string; ticketRevision: number; ruleRevision: number; policyVersion: string;
	whfPolicyVersion?: string;
	targetRevision: number; targets: IofnTarget[]; location: IofnUnit | null; indicators: IofnMeasure[];
	trends?: Record<string, IofnTrend>;
};
export type IofnTargetRevision = { revision: number; effectiveMonth: string | null; createdAt: string; targets: IofnTarget[] };

export function summarizeIofnPi3(measure: IofnMeasure | undefined, lower: number): IofnMeasure | undefined {
	if (measure?.pi !== 3 || !measure.segments?.length) return measure;
	const { comply, notComply } = measure.segments.reduce((total, segment) => ({
		comply: total.comply + segment.comply,
		notComply: total.notComply + segment.notComply
	}), { comply: 0, notComply: 0 });
	if (comply + notComply > 0) return { ...measure, comply, notComply, ...assessIofn(comply, notComply, lower) };
	return { ...measure, comply, notComply, real: null,
		status: measure.segments.some(({ waiting }) => waiting > 0) ? 'waiting_assessment' : 'waiting_data' };
}

// Only assessed values are comparable. Empty-scope defaults have no observations.
export function iofnComparableReal(measure: IofnMeasure): [string, number][] {
	if (measure.segments?.length) {
		const values = measure.segments.flatMap((item): [string, number][] =>
			item.real !== null && item.comply + item.notComply > 0 ? [[`${measure.pi}:${item.segment}`, item.real]] : []);
		if (measure.pi === 3) {
			const real = summarizeIofnPi3(measure, 0)?.real;
			if (real != null) values.push(['3', real]);
		}
		return values;
	}
	if (measure.real === null) return [];
	const assessed = measure.repeat?.closedTickets ?? (measure.comply ?? 0) + (measure.notComply ?? 0);
	return assessed > 0 ? [[String(measure.pi), measure.real]] : [];
}

export type IofnTrend = 'up' | 'down' | 'same';
