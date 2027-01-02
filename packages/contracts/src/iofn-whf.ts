import type { IofnMeasure, IofnTarget } from './iofn';

export const iofnWhfVersion = 'whf-stage1-repeat-v1';

export const iofnWhfViews = {
	ttr: { label: 'TTR Comply', pis: [3, 4, 5] },
	assurance: { label: 'Assurance Guarantee', pis: [1] },
	availability: { label: 'Service Availability', pis: [2] }
} as const satisfies Record<string, { label: string; pis: readonly number[] }>;
export type IofnWhfView = keyof typeof iofnWhfViews;

export const whfSegments = {
	regular: { pi: 3, label: 'Reguler', ticketType: 'REG', hours: 24, aliases: ['REGULER', 'REGULAR'] },
	silver: { pi: 3, label: 'Silver', ticketType: 'REG', hours: 24, aliases: ['SILVER', 'HVC_SILVER'] },
	gold: { pi: 3, label: 'Gold', ticketType: 'REG', hours: 12, aliases: ['GOLD', 'HVC_GOLD'] },
	diamond: { pi: 4, label: 'Diamond', ticketType: 'HVC', hours: 3, aliases: ['DIAMOND', 'HVC_DIAMOND'] },
	vvip: { pi: 4, label: 'VVIP', ticketType: 'HVC', hours: 3, aliases: ['VVIP', 'HVC_VVIP'] },
	platinum: { pi: 5, label: 'Platinum', ticketType: 'HVC', hours: 6, aliases: ['PLATINUM', 'HVC_PLATINUM'] }
} as const;

export type WhfSegment = keyof typeof whfSegments;
export type WhfSegmentCounts = { segment: WhfSegment; comply: number; notComply: number; waiting: number; invalidDates: number };
export type WhfRepeatCounts = {
	eligibleTickets: number; gaulServices: number; lapulServices: number; closedTickets: number;
	missingServiceNo: number; missingClosure: number;
};
export type WhfSegmentMeasure = WhfSegmentCounts & Pick<IofnMeasure, 'real' | 'status'>;
export type WhfCounts = {
	repeat: WhfRepeatCounts;
	segments: WhfSegmentCounts[];
	repeatLimited: boolean;
	limited: boolean;
	ttrLimited?: boolean;
};

export function emptyWhfSegment(measure: IofnMeasure | undefined, segment: WhfSegment) {
	return measure?.segments?.some((row) => row.segment === segment) === false;
}

function achievement(numerator: number, denominator: number, target: IofnTarget) {
	return {
		real: 100 * numerator / denominator,
		status: numerator * 10000 >= target.lower * denominator ? 'achieved' : 'below_target'
	} as const;
}

export function assessIofnRepeat(target: IofnTarget, counts: Omit<WhfCounts, 'segments'>): IofnMeasure {
	const { pi } = target;
	if (counts.limited || counts.repeatLimited) return { pi, real: null, status: 'calculation_limited' };
	if (counts.repeat.eligibleTickets === 0) return { pi, real: 100, status: 'achieved', repeat: counts.repeat };
	const { closedTickets, gaulServices } = counts.repeat;
	const result = closedTickets === 0 || gaulServices > closedTickets
		? { real: null, status: 'waiting_data' } as const
		: achievement(closedTickets - gaulServices, closedTickets, target);
	return { pi, ...result, repeat: counts.repeat };
}

export function assessIofnWhf(target: IofnTarget, counts: WhfCounts): IofnMeasure {
	const { pi } = target;
	if (pi === 1) return assessIofnRepeat(target, counts);
	if (counts.limited || counts.ttrLimited) return { pi, real: null, status: 'calculation_limited' };
	const segments = counts.segments.filter(({ segment }) => whfSegments[segment].pi === pi).map((row): WhfSegmentMeasure => {
		const assessed = row.comply + row.notComply;
		return { ...row, ...(assessed === 0 ? {
			real: null, status: row.waiting > 0 ? 'waiting_assessment' : 'waiting_data'
		} as const : achievement(row.comply, assessed, target)) };
	});
	if (segments.length === 0) return { pi, real: 100, status: 'achieved', segments };
	if (segments.length > 1) return { pi, real: null, status: 'by_segment', segments };
	return { pi, real: segments[0]!.real, status: segments[0]!.status, segments };
}
