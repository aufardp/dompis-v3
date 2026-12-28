import { sql, type SQLWrapper } from 'drizzle-orm';
import { emptyGamasParentReferences } from '../../contracts/src/gamas';

export function gamasParentReferenceSql(parent: SQLWrapper) {
	return sql`upper(btrim(${parent}, E' \t\n\r\f\v'))`;
}

export function validGamasParentReferenceSql(incident: SQLWrapper, parent: SQLWrapper) {
	const reference = gamasParentReferenceSql(parent);
	return sql<boolean>`(
		${reference} ~ '^[A-Z0-9_-]{1,100}$' AND ${reference} <> upper(${incident})
		AND ${reference} NOT IN (${sql.join(emptyGamasParentReferences.map(value => sql`${value}`), sql`, `)})
	) IS TRUE`;
}
