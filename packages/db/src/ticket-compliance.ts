import { sql, type SQL } from 'drizzle-orm';
import { b2cComplianceThresholds } from '../../contracts/src/ticket-b2c-ttr-compliance';
import { datinFamilyTicketTypes, neutralTicketTypes, ticketTypeThresholds } from '../../contracts/src/ticket-b2b-ttr-compliance';
import { CLOSED_TICKET_STATUSES } from '../../contracts/src/ticket-lifecycle';
import type { TicketComplianceLabel } from '../../contracts/src/ticket-compliance-label';
import { TSEL_CNQ_TYPE } from '../../contracts/src/tsel-cnq';
import { tickets } from './schema';

const list = (values: Iterable<string>) => sql.join([...values].map((value) => sql`${value}`), sql`, `);
const trim = (value: SQL) => sql`regexp_replace(coalesce(${value}, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g')`;
const normalize = (value: SQL, separator: string) => sql`regexp_replace(upper(${trim(value)}), ${separator === ' ' ? '[[:space:]_-]+' : '[[:space:]-]+'}, ${separator}, 'g')`;
const fromMap = (value: SQL, items: Iterable<readonly [string, number]>) => sql`CASE ${value} ${sql.join([...items].map(([key, hours]) => sql`WHEN ${key} THEN ${hours}::numeric`), sql` `)} END`;

export const isB2cCompliance = sql`(upper(${trim(sql`${tickets.customerSegment}`)}) IN ('DCS','PL-TSEL')
	AND ${normalize(sql`${tickets.jenisTiket2}`, ' ')} <> ${TSEL_CNQ_TYPE})`;
export const manjaApplies = sql`upper(${trim(sql`${tickets.flaggingManja}`)}) = 'P1'`;
export const b2cComplianceHours = fromMap(normalize(sql`${tickets.customerType}`, '_'), Object.entries(b2cComplianceThresholds));
const closed = sql`${tickets.status} IN (${list(CLOSED_TICKET_STATUSES)})`;

function b2bHours(): SQL {
	const one = normalize(sql`${tickets.jenisTiket1}`, ' ');
	const two = normalize(sql`${tickets.jenisTiket2}`, ' ');
	const base = sql`regexp_replace(${two}, ' K[123]$', '')`;
	return sql`CASE
		WHEN ${one} IN (${list(neutralTicketTypes)}) OR ${two} IN (${list(neutralTicketTypes)}) THEN NULL
		WHEN ${two} = 'TOP OLO' THEN CASE WHEN ${trim(sql`${tickets.gamasIncident}`)} <> '' THEN 7 ELSE 4 END
		WHEN ${two} = 'SQM CCAN' AND (extract(hour FROM ${tickets.reportedAt} AT TIME ZONE 'Asia/Jakarta') NOT BETWEEN 8 AND 16) THEN NULL
		WHEN (${one} = 'DATIN' OR ${base} IN (${list(datinFamilyTicketTypes)})) AND ${base} <> 'SIP TRUNK'
			THEN CASE WHEN ${two} ~ '(^| )K3$' THEN 7.2 WHEN ${two} ~ '(^| )K2$' THEN 3.6 ELSE 1.5 END
		ELSE coalesce(${fromMap(two, ticketTypeThresholds)}, ${fromMap(one, ticketTypeThresholds)}) END`;
}

function outcome(start: SQL, hours: SQL, eligible: SQL): SQL<'comply' | 'not_comply' | null> {
	return sql`CASE WHEN ${eligible} AND ${closed} AND ${tickets.resolvedAt} >= ${start}
		THEN CASE WHEN ${tickets.resolvedAt} <= ${start} + (${hours}) * interval '1 hour' THEN 'comply'
			WHEN ${hours} IS NOT NULL THEN 'not_comply' END END`;
}

export const manjaCompliance = outcome(sql`${tickets.bookingAt}`, sql`3`, manjaApplies);
export const classCompliance = outcome(sql`${tickets.reportedAt}`, b2cComplianceHours, isB2cCompliance);

export function ticketComplianceLabelSql(): SQL<TicketComplianceLabel> {
	const regular = outcome(sql`${tickets.reportedAt}`, sql`CASE WHEN ${isB2cCompliance} THEN ${b2cComplianceHours} ELSE ${b2bHours()} END`, sql`true`);
	return sql`CASE WHEN (${manjaCompliance}) = 'comply' THEN 'comply_manja'
		WHEN (${regular}) = 'comply' THEN 'comply_ttr'
		WHEN (${regular}) = 'not_comply' AND (NOT (${manjaApplies}) OR (${manjaCompliance}) = 'not_comply') THEN 'not_comply'
		ELSE 'pending' END`;
}
