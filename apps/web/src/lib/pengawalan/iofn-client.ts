import { achievementAtTarget, type IofnMeasure, type IofnReport, type IofnTarget, type IofnTrend, type IofnUnit } from '@dompis/contracts';

const percentFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
export const iofnTimestamp = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
export const iofnStatusLabels = {
	achieved: 'Tercapai', below_target: 'Belum tercapai', unavailable: 'Belum tersedia', waiting_data: 'Menunggu data',
	waiting_assessment: 'Menunggu dinilai', by_segment: 'Per tipe pelanggan', calculation_limited: 'Perhitungan dibatasi'
} as const satisfies Record<IofnMeasure['status'], string>;
export const iofnPercent = (real: number | null) => real === null ? '—' : `${percentFormat.format(real)}%`;
export function iofnAchPercent(real: number | null, target: IofnTarget | undefined) {
	const ach = achievementAtTarget(real, target ? target.lower / 100 : null);
	return iofnPercent(ach === null ? null : Math.min(ach, 100));
}

export function iofnTargetLabel(target: IofnTarget | undefined) {
	if (!target) return '—';
	const lower = iofnPercent(target.lower / 100);
	return target.upper === null ? lower : `${lower}–${iofnPercent(target.upper / 100)}`;
}
export type IofnTicketSnapshot = Pick<IofnReport, 'asOf' | 'ruleRevision' | 'ticketRevision'>;
export type IofnGroupUnit = IofnUnit & { indicators: IofnMeasure[]; trends?: Record<string, IofnTrend> };
export type IofnGroupRows = {
	items: IofnGroupUnit[];
	nextCursor: string | null;
	targetRevision: number;
	snapshot?: IofnTicketSnapshot;
	overview?: Pick<IofnReport, 'month' | 'location' | 'targets' | 'policyVersion' | 'whfPolicyVersion'>;
};
