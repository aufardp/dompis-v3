import { sql, type SQLWrapper } from 'drizzle-orm';
import type { TselCnopRule } from '../../contracts/src/tsel-cnop-eligibility';
import { tickets } from './schema';

const activeTerms = (rules: readonly TselCnopRule[]) => rules.filter(({ enabled }) => enabled)
	.map(({ term }) => ({ term, phrase: term.replaceAll(' ', '[[:space:]_-]+') }));
const wholeWords = (phrase: string) => `(^|[^[:alnum:]])(${phrase})($|[^[:alnum:]])`;
const matches = (domain: SQLWrapper, pattern: string) => sql<boolean>`coalesce(${domain}, '') ~* ${pattern}`;

export const cnopIsTselSql = sql<boolean>`upper(btrim(${tickets.jenisTiket1})) = 'TSEL'`;
export const cnopIncidentDomainSql = sql<string | null>`${tickets.displayDetails}->>'incidentDomain'`;

export function cnopExcludedSql(domain: SQLWrapper, rules: readonly TselCnopRule[]) {
	const terms = activeTerms(rules);
	return terms.length ? matches(domain, wholeWords(terms.map(({ phrase }) => phrase).join('|'))) : sql<boolean>`false`;
}

export function cnopExclusionReasonsSql(domain: SQLWrapper, rules: readonly TselCnopRule[]) {
	const reasons = sql.join(activeTerms(rules).map(({ term, phrase }) =>
		sql`CASE WHEN ${matches(domain, wholeWords(phrase))} THEN ${term}::text END`), sql`, `);
	return sql<readonly string[]>`to_jsonb(array_remove(ARRAY[${reasons}]::text[], NULL))`;
}
