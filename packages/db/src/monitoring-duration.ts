import { sql, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { durationBands, type DurationBucket, type DurationRow, type DurationScopeLevel, type DurationTicket } from '../../contracts/src/monitoring-duration';
import { selectAuthorizedWorkzoneIds, type TicketAuthorizationContext } from './authorization';
import { validGamasParentReferenceSql } from './gamas-relation-sql';
import { operationalStatusDayPredicate, type OperationalStatusDay } from './operational-status-day';
import type * as schema from './schema';

type Reader = Pick<BunSQLDatabase<typeof schema>, 'execute'>;
type Selection = { operationalStatusDay?: OperationalStatusDay; scopeLevel?: DurationScopeLevel; scopeId?: string };
const geographicColumns: Record<DurationScopeLevel, SQL> = { region: sql`r.id`, branch: sql`b.id`, service_area: sql`sa.id`, workzone: sql`w.id` };

function durationPopulation(context: TicketAuthorizationContext, bucket: DurationBucket, asOf: Date, selection: Selection = {}) {
	const snapshot = sql`${asOf.toISOString()}::timestamptz`;
	const bands = durationBands.flatMap(({ until }, index) => until === null ? [] :
		[sql`WHEN t.reported_at >= ${snapshot} - make_interval(hours => ${until}::int) THEN ${index}::int`]);
	const geographic = selection.scopeLevel && selection.scopeId
		? sql`AND ${geographicColumns[selection.scopeLevel]} = ${selection.scopeId}::uuid` : sql.empty();
	const statusDay = selection.operationalStatusDay
		? sql`AND ${operationalStatusDayPredicate(sql`t.operational_bucket`, sql`t.status_at`, selection.operationalStatusDay)}` : sql.empty();
	return sql`WITH allowed AS MATERIALIZED (${selectAuthorizedWorkzoneIds(context, 'tickets.read')}),
		ticket_duration AS (
			SELECT r.id AS "regionId",r.name AS region,b.id AS "branchId",b.name AS branch,
				sa.id AS "serviceAreaId",sa.name AS "serviceArea",w.id AS "workzoneId",w.name AS workzone,
				t.id,t.incident,t.status,t.reported_at AS "reportedAt",t.status_at AS "statusAt",
				t.jenis_tiket_1 AS "jenisTiket1",t.jenis_tiket_2 AS "jenisTiket2",t.owner_group AS "ownerGroup",
				${validGamasParentReferenceSql(sql`t.incident`, sql`t.gamas_incident`)} AS gamas,
				CASE WHEN t.reported_at IS NULL OR t.reported_at > ${snapshot} THEN 6
					${sql.join(bands, sql` `)} ELSE 5 END AS band
			FROM allowed
			JOIN public.workzones w USING (id)
			JOIN public.service_areas sa ON sa.id=w.service_area_id
			JOIN public.branches b ON b.id=sa.branch_id
			JOIN public.regions r ON r.id=b.region_id
			JOIN public.tickets t ON t.workzone_id=w.id
			WHERE t.lifecycle='open' AND t.operational_bucket=${bucket} ${geographic} ${statusDay}
		)`;
}

export async function readDurationMatrix(db: Reader, context: TicketAuthorizationContext, bucket: DurationBucket, asOf: Date, operationalStatusDay?: OperationalStatusDay) {
	return db.execute<DurationRow & Record<string, unknown>>(sql`${durationPopulation(context, bucket, asOf, operationalStatusDay ? { operationalStatusDay } : {})}
		SELECT "regionId",region,"branchId",branch,"serviceAreaId","serviceArea","workzoneId",workzone,band,gamas,count(*)::int AS count
		FROM ticket_duration GROUP BY 1,2,3,4,5,6,7,8,9,10
		ORDER BY region,branch,"serviceArea","serviceAreaId",workzone,"workzoneId",band,gamas`);
}

export async function readDurationTickets(db: Reader, context: TicketAuthorizationContext, bucket: DurationBucket, asOf: Date,
	selection: Selection & { band?: number; gamas?: boolean; after?: string }) {
	const band = selection.band === undefined ? sql.empty() : sql`AND band=${selection.band}`;
	const gamas = selection.gamas === undefined ? sql.empty() : sql`AND gamas=${selection.gamas}`;
	const after = selection.after ? sql`AND id < ${selection.after}::uuid` : sql.empty();
	const rows = await db.execute<DurationTicket & Record<string, unknown>>(sql`${durationPopulation(context, bucket, asOf, selection)}
		SELECT id,incident,status,workzone,"serviceArea",branch,"jenisTiket1","jenisTiket2","ownerGroup",
			"reportedAt","statusAt",gamas
		FROM ticket_duration
		WHERE true ${band} ${gamas} ${after} ORDER BY id DESC LIMIT 51`);
	const items = rows.slice(0, 50);
	return { items, next: rows.length > 50 ? items.at(-1)?.id ?? null : null };
}
