import { and, asc, eq, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { selectAuthorizedWorkzoneIds, type AuthorizationContext } from './authorization';
import type { OperationalBucket } from '../../contracts/src/operational-bucket';
import * as schema from './schema';

type TicketReader = Pick<BunSQLDatabase<typeof schema>, 'select'>;
const tickets = schema.tickets;
const workzones = schema.workzones;
const workzoneFields = { id: workzones.id, code: workzones.code, name: workzones.name };
export const ticketPriorityQueueCandidateCap = 5000;

export function listTicketPriorityWorkzones(db: TicketReader, auth: AuthorizationContext, search: string, selected?: string) {
	const matchesSearch = search
		? sql`strpos(lower(${workzones.code}), lower(${search})) > 0 OR strpos(lower(${workzones.name}), lower(${search})) > 0`
		: undefined;
	return db.select(workzoneFields).from(workzones)
		.where(and(sql`${workzones.id} IN (${selectAuthorizedWorkzoneIds(auth, 'tickets.read')})`,
			matchesSearch && selected ? or(matchesSearch, eq(workzones.id, selected)) : matchesSearch))
		.orderBy(selected ? sql`(${workzones.id}=${selected}::uuid) DESC` : asc(workzones.code),
			asc(workzones.code), asc(workzones.id)).limit(51);
}

export async function readTicketPriorityQueue(db: TicketReader, auth: AuthorizationContext, filters: {
	workzoneId: string; ownerGroup?: string; bucket?: OperationalBucket;
}) {
	const [workzone] = await db.select(workzoneFields).from(workzones)
		.where(and(eq(workzones.id, filters.workzoneId),
			sql`${workzones.id} IN (${selectAuthorizedWorkzoneIds(auth, 'tickets.read', [eq(workzones.id, filters.workzoneId)])})`)).limit(1);
	if (!workzone) return null;
	const [revision] = await db.select({ revision: schema.syncRevision.revision }).from(schema.syncRevision)
		.where(eq(schema.syncRevision.singleton, true)).limit(1);
	const rows = await db.select({
		id: tickets.id, incident: tickets.incident, status: tickets.status, lifecycle: tickets.lifecycle,
		ownerGroup: tickets.ownerGroup, statusAt: tickets.statusAt, lastWorkLogAt: tickets.lastWorkLogAt, reportedAt: tickets.reportedAt,
		reportedDateUtc: sql<string | null>`to_char(${tickets.reportedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
		bookingDateUtc: sql<string | null>`to_char(${tickets.bookingAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
		customerSegment: tickets.customerSegment, customerType: tickets.customerType,
		kpiSeg: tickets.kpiSeg, operationalBucket: tickets.operationalBucket, ticketTypeOne: tickets.jenisTiket1,
		ticketTypeTwo: tickets.jenisTiket2, ticketIdGamas: tickets.gamasIncident, guaranteeStatus: tickets.guaranteeStatus,
		flaggingManja: tickets.flaggingManja
	}).from(tickets)
		.where(and(eq(tickets.workzoneId, workzone.id), eq(tickets.lifecycle, 'open'),
			filters.ownerGroup ? eq(tickets.ownerGroup, filters.ownerGroup) : undefined,
			filters.bucket ? eq(tickets.operationalBucket, filters.bucket) : undefined))
		.limit(ticketPriorityQueueCandidateCap + 1);
	return { revision: revision?.revision ?? 0, workzone, rows };
}
