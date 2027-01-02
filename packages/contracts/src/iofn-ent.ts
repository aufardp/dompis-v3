import { assessIofn, type IofnMeasure, type IofnTarget } from './iofn';
import { assessIofnRepeat, type WhfCounts, type WhfSegmentCounts } from './iofn-whf';

export const entSegments = {
	indibiz: { pi: 7, minutes: 1440 },
	k1: { pi: 8, minutes: null },
	k2: { pi: 9, minutes: 216 },
	k3: { pi: 10, minutes: 432 },
	wifi: { pi: 11, minutes: 1440 }
} as const;

export type EntSegment = keyof typeof entSegments;
export type EntCounts = Omit<WhfCounts, 'segments'> & {
	segments: (Omit<WhfSegmentCounts, 'segment'> & { segment: EntSegment })[];
};

export function assessIofnEnt(target: IofnTarget, counts: EntCounts): IofnMeasure {
	const { pi } = target;
	if (pi === 6) return assessIofnRepeat(target, counts);
	if (counts.limited) return { pi, real: null, status: 'calculation_limited' };
	const k1 = counts.segments.some(({ segment }) => segment === 'k1');
	if (pi === 8 && k1) return { pi, real: null, status: 'waiting_data' };
	if ((pi === 8 || pi === 9) && !k1) return { pi, real: 100, status: 'achieved' };

	const row = counts.segments.find(({ segment }) => entSegments[segment].pi === pi);
	if (pi === 9 && !row) return { pi, real: null, status: 'waiting_data' };
	if (row && row.comply + row.notComply === 0) {
		return { pi, real: null, status: row.waiting ? 'waiting_assessment' : 'waiting_data' };
	}
	const comply = row?.comply ?? 0;
	const notComply = row?.notComply ?? 0;
	return { pi, ...assessIofn(comply, notComply, target.lower), comply, notComply };
}
