export const tselCnopRuleLimit = 32;
export const tselCnopTermLimit = 64;

export type TselCnopRule = { term: string; enabled: boolean };
export type TselCnopRuleRevision = {
	id: string;
	revision: number;
	rules: TselCnopRule[];
	createdBy: string | null;
	createdAt: string;
};
export type TselCnopEligibility = { flag: 'include' | 'exclude'; reasons: readonly string[] };
export type TselCnopImpact = {
	candidates: number;
	blankDomain: number;
	excludedBefore: number;
	excludedAfter: number;
	becameExcluded: number;
	becameIncluded: number;
};

export function normalizeTselCnopRules(input: unknown): TselCnopRule[] | null {
	if (!Array.isArray(input) || input.length > tselCnopRuleLimit) return null;
	const rules = new Map<string, TselCnopRule>();
	for (const rule of input) {
		if (!rule || typeof rule !== 'object' || typeof rule.term !== 'string' || typeof rule.enabled !== 'boolean'
			|| rule.term.length > tselCnopTermLimit || /[^A-Za-z0-9 \t_-]/.test(rule.term)) return null;
		const term = rule.term.replace(/[ \t_-]+/g, ' ').trim().toUpperCase();
		if (!term || rules.has(term)) return null;
		rules.set(term, { term, enabled: rule.enabled });
	}
	return [...rules.values()];
}
