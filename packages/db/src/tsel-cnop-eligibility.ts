import { sql, type SQLWrapper } from 'drizzle-orm';
import { tselCnopExclusionLabels, type TselCnopExclusionReason } from '../../contracts/src/tsel-cnop-eligibility';
import { tickets } from './schema';

const terms = Object.entries(tselCnopExclusionLabels).map(([reason, label]) => ({
	reason, phrase: label.replaceAll(' ', '[[:space:]_-]+')
}));
const wholeWords = (phrase: string) => `(^|[^[:alnum:]])(${phrase})($|[^[:alnum:]])`;
const matches = (solution: SQLWrapper, pattern: string) => sql<boolean>`coalesce(${solution}, '') ~* ${pattern}`;

export const cnopIsTselSql = sql<boolean>`upper(btrim(${tickets.jenisTiket1})) = 'TSEL'`;
export const cnopExcludedSql = matches(tickets.actualSolution, wholeWords(terms.map(({ phrase }) => phrase).join('|')));

export function cnopExclusionReasonsSql(solution: SQLWrapper) {
	const reasons = sql.join(terms.map(({ reason, phrase }) =>
		sql`CASE WHEN ${matches(solution, wholeWords(phrase))} THEN ${reason}::text END`), sql`, `);
	return sql<readonly TselCnopExclusionReason[]>`to_jsonb(array_remove(ARRAY[${reasons}], NULL))`;
}
