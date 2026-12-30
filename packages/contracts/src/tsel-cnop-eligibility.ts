export const tselCnopExclusionLabels = {
	telkomsel: 'TELKOMSEL',
	double_ticket: 'DOUBLE TICKET',
	power: 'POWER',
	cancel_tiket: 'CANCEL TIKET',
	cra_activity: 'CRA ACTIVITY'
} as const;

export type TselCnopExclusionReason = keyof typeof tselCnopExclusionLabels;
export type TselCnopEligibility = { flag: 'include' | 'exclude'; reasons: readonly TselCnopExclusionReason[] };
