import { sql, type SQLWrapper } from 'drizzle-orm';
import type { TselCnopRule } from '../../contracts/src/tsel-cnop-eligibility';

const activeTerms = (rules: readonly TselCnopRule[]) => rules.filter(({ enabled }) => enabled)
	.map(({ term }) => ({ term, phrase: term.replaceAll(' ', '[[:space:][:punct:]]*') }));
const matches = (domain: SQLWrapper, pattern: string) => sql<boolean>`coalesce(${domain}, '') ~* ${pattern}`;

export function cnopExcludedSql(domain: SQLWrapper, rules: readonly TselCnopRule[]) {
	const terms = activeTerms(rules);
	return terms.length ? matches(domain, terms.map(({ phrase }) => phrase).join('|')) : sql<boolean>`false`;
}

export function cnopExclusionReasonsSql(domain: SQLWrapper, rules: readonly TselCnopRule[]) {
	const reasons = sql.join(activeTerms(rules).map(({ term, phrase }) =>
		sql`CASE WHEN ${matches(domain, phrase)} THEN ${term}::text END`), sql`, `);
	return sql<readonly string[]>`to_jsonb(array_remove(ARRAY[${reasons}]::text[], NULL))`;
}
