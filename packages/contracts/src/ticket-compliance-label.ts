import type { TicketTtrComplianceStatus } from './ticket-ttr-compliance-utils';

export const ticketComplianceLabels = {
	comply_manja: 'Comply MANJA',
	comply_ttr: 'Comply TTR',
	not_comply: 'Not Comply',
	pending: 'Belum Dinilai'
} as const;

export type TicketComplianceLabel = keyof typeof ticketComplianceLabels;

export function resolveTicketComplianceLabel(
	ttr: TicketTtrComplianceStatus | null,
	manja: TicketTtrComplianceStatus | null,
	manjaApplies: boolean
): TicketComplianceLabel {
	if (manja === 'comply') return 'comply_manja';
	if (ttr === 'comply') return 'comply_ttr';
	if (ttr === 'not_comply' && (!manjaApplies || manja === 'not_comply')) return 'not_comply';
	return 'pending';
}
