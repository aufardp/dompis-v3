import { sql, type SQLWrapper } from 'drizzle-orm';

export function technicalTicketSql(classificationFlag: SQLWrapper, bucket: SQLWrapper) {
	return sql`upper(btrim(${classificationFlag})) = 'TECHNICAL'
		AND ${bucket} IN ('kpi_customer', 'kpi_proactive', 'non_kpi_unspec', 'gamas')`;
}
