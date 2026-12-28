import { sql, type SQLWrapper } from 'drizzle-orm';

export interface OperationalStatusDay {
	readonly from: Date;
	readonly before: Date;
}

export function operationalStatusDayPredicate(bucket: SQLWrapper, statusAt: SQLWrapper, day: OperationalStatusDay) {
	return sql`(${bucket} NOT IN ('kpi_customer', 'gamas') OR (
		${statusAt} >= ${day.from.toISOString()}::timestamptz
		AND ${statusAt} < ${day.before.toISOString()}::timestamptz
	))`;
}
