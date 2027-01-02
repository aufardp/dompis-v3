import { sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import type { IofnLevel, IofnLocation } from '../../contracts/src/iofn';
import { entSegments, type EntCounts } from '../../contracts/src/iofn-ent';
import { datinFamilyTicketTypes } from '../../contracts/src/ticket-b2b-ttr-compliance';
import { whfSegments, type WhfCounts, type WhfRepeatCounts, type WhfSegmentCounts } from '../../contracts/src/iofn-whf';
import { gamasTicketTypes } from '../../contracts/src/operational-bucket';
import { joinedTicketAccessPredicate, type AuthorizationContext } from './authorization';
import { validGamasParentReferenceSql } from './gamas-relation-sql';
import { cnopGeography } from './pengawalan-mttr-cnop';
import * as schema from './schema';
import { technicalTicketSql } from './technical-ticket-sql';

type Reader = Pick<BunSQLDatabase<typeof schema>, 'execute'>;
type Filters = {
	from: Date; until: Date; asOf: Date; location?: IofnLocation | undefined;
	level?: IofnLevel; unitIds?: readonly string[]; pis?: readonly number[] | undefined;
};
type TicketCounts = Omit<WhfSegmentCounts, 'segment'>;
type Report<Segment extends string> = {
	limited: boolean; repeatLimited: boolean;
	repeats: ({ unitId: string | null } & WhfRepeatCounts)[];
	segments: ({ unitId: string | null; segment: Segment } & TicketCounts)[];
};
type DetailFilters = { pi: number; result: 'comply' | 'not_comply'; segment?: string | undefined; after?: string | undefined };
type FixedDetailRow = {
	id: string; incident: string; ticketType: string; branch: string;
	reportedAt: string; resolvedAt: string; duration: number; exclusionReasons: null;
};
const { areas, regions, branches, serviceAreas, workzones, tickets } = schema;
const monthLimit = 250_000;
const historyLimit = 500_000;
const perServiceLimit = 256;
const period = sql`interval '720 hours'`;
const emptyRepeat = { eligibleTickets: 0, gaulServices: 0, lapulServices: 0, closedTickets: 0, missingServiceNo: 0, missingClosure: 0 };

export const limitedWhfCounts = { limited: true, repeatLimited: true, repeat: emptyRepeat, segments: [] as never[] };

function normalizedEntType(value: ReturnType<typeof sql>) {
	return sql`regexp_replace(upper(btrim(${value})), '[[:space:]_-]+', ' ', 'g')`;
}

export function iofnWhfCountsQuery(auth: AuthorizationContext, filters: Filters, group: 'WHF' | 'ENT' = 'WHF', detail?: DetailFilters) {
	const unit = filters.level ? sql`${cnopGeography[filters.level].id}` : sql`NULL::uuid`;
	const location = filters.location ? sql`AND ${cnopGeography[filters.location.level].id} = ${filters.location.id}::uuid` : sql.empty();
	const units = filters.level && filters.unitIds ? sql`AND ${unit} IN (${sql.join(filters.unitIds.map((id) => sql`${id}::uuid`), sql`, `)})` : sql.empty();
	const customerType = sql`regexp_replace(upper(btrim(${tickets.customerType})), '[[:space:]-]+', '_', 'g')`;
	const enabled = (pi: number) => !filters.pis || filters.pis.includes(pi);
	const segmentCases = Object.entries(whfSegments).filter(([, rule]) => enabled(rule.pi))
		.map(([segment, rule]) => sql`WHEN upper(btrim(${tickets.jenisTiket2})) = ${rule.ticketType}
			AND ${customerType} IN (${sql.join(rule.aliases.map((alias) => sql`${alias}`), sql`, `)}) THEN ${segment}::text`);
	const parent = validGamasParentReferenceSql(tickets.incident, tickets.gamasIncident);
	const gamasType = sql`(${tickets.operationalBucket} = 'gamas' OR upper(btrim(${tickets.jenisTiket1})) = 'GAMAS'
		OR upper(btrim(${tickets.jenisTiket2})) IN (${sql.join(gamasTicketTypes.map((kind) => sql`${kind}`), sql`, `)})) IS TRUE`;
	const customer = sql`${tickets.operationalBucket} = 'kpi_customer'`;
	const typeOne = normalizedEntType(sql`${tickets.jenisTiket1}`);
	const typeTwo = normalizedEntType(sql`${tickets.jenisTiket2}`);
	const datinBase = sql`regexp_replace(${typeTwo}, ' K[123]( .*)?$', '')`;
	const datin = sql`(${typeOne} ~ '^DATIN( K[123]( .*)?)?$' OR ${datinBase} IN (
		${sql.join([...datinFamilyTicketTypes].map((type) => sql`${type}`), sql`, `)}))`;
	const tier = sql`coalesce(
		substring(${typeTwo} from '(?:^| )(K[123])(?: |$)'),
		substring(${typeOne} from '(?:^| )(K[123])(?: |$)'),
		CASE
		WHEN ${normalizedEntType(sql`${tickets.cDescriptionServiceId}`)} IN ('K1', 'DATIN K1') THEN 'K1'
		END)`;
	const entCases = [
		(enabled(8) || enabled(9)) ? sql`WHEN ${datin} AND (${tier}) = 'K1' THEN 'k1'` : null,
		enabled(9) ? sql`WHEN ${datin} AND (${tier}) = 'K2' THEN 'k2'` : null,
		enabled(10) ? sql`WHEN ${datin} AND (${tier}) = 'K3' THEN 'k3'` : null,
		enabled(7) ? sql`WHEN ${typeOne} ~ '(^| )INDIBIZ( |$)' OR ${typeTwo} ~ '(^| )INDIBIZ( |$)' THEN 'indibiz'` : null,
		enabled(11) ? sql`WHEN ${typeOne} = 'WIFI ID' OR ${typeTwo} = 'WIFI ID' THEN 'wifi'` : null
	].filter((clause) => clause !== null);
	const cases = group === 'ENT' ? entCases : segmentCases;
	const segment = cases.length ? sql`CASE WHEN ${customer} THEN CASE ${sql.join(cases, sql` `)} END END` : sql`NULL::text`;
	const minutesBySegment = group === 'ENT'
		? Object.entries(entSegments).map(([key, rule]) => sql`WHEN ${key} THEN ${rule.minutes}::integer`)
		: Object.entries(whfSegments).map(([key, rule]) => sql`WHEN ${key} THEN ${rule.hours * 60}::integer`);
	const minutes = sql`CASE segment ${sql.join(minutesBySegment, sql` `)} END`;
	const customerFault = group === 'ENT' ? sql`(${datin})` : sql`(${parent} OR (${customer} AND NOT (${gamasType})))`;
	const includesRepeat = enabled(group === 'ENT' ? 6 : 1);
	const repeatEligible = includesRepeat ? customerFault : sql`FALSE`;
	// Match NOSSA classification precedence: explicit flag, then the category in Symptom.
	const whitespace = ' \t\r\n\f\v';
	const classification = sql`coalesce(nullif(btrim(${tickets.classificationFlag}, ${whitespace}), ''),
		btrim(split_part(${tickets.symptom}, '|', 2), ${whitespace}))`;
	const eligible = group === 'ENT'
		? sql`${customer} AND (NOT (${gamasType}) OR (${parent}))`
		: technicalTicketSql(classification, tickets.operationalBucket);
	const from = filters.from.toISOString();
	const before = filters.until.toISOString();
	const asOf = filters.asOf.toISOString();
	const reportedInMonth = sql`${tickets.reportedAt} >= ${from}::timestamptz AND ${tickets.reportedAt} < ${before}::timestamptz
		AND ${tickets.reportedAt} <= ${asOf}::timestamptz`;
	const validResolution = sql`${tickets.lifecycle} = 'closed' AND ${tickets.resolvedAt} >= ${tickets.reportedAt}
		AND ${tickets.resolvedAt} <= ${asOf}::timestamptz`;
	const resolvedInMonth = sql`(${validResolution}) AND ${tickets.resolvedAt} >= ${from}::timestamptz
		AND ${tickets.resolvedAt} < ${before}::timestamptz`;
	// Assessed TTR follows Resolved Date. Open and invalid-resolution rows stay visible in their Reported Date month.
	const ttrInMonth = sql`((${resolvedInMonth}) OR ((${reportedInMonth}) AND (${validResolution}) IS NOT TRUE))`;
	const includedInReport = sql`((${repeatEligible} AND ${reportedInMonth}) OR ((${segment}) IS NOT NULL AND ${ttrInMonth}))`;
	// Evaluate dates before the text predicates, including in a Repeat Faults-only read.
	const dateWindow = cases.length ? sql`(${reportedInMonth}) OR (${resolvedInMonth})` : reportedInMonth;
	const monthlyEligible = sql`${group === 'ENT' || !includesRepeat ? sql`${customer} AND` : sql.empty()}
		CASE WHEN ${dateWindow} THEN (${eligible}) AND ${includedInReport} ELSE FALSE END`;
	// The live writer leaves closed_at unset. An explicit CLOSED observation carries its own effective status time.
	const closed = includesRepeat ? sql`CASE WHEN ${tickets.lifecycle} = 'closed' THEN CASE
		WHEN ${tickets.dataOrigin} = 'legacy' AND ${tickets.closedAt} BETWEEN ${tickets.reportedAt} AND ${asOf}::timestamptz
			THEN ${tickets.closedAt}
		WHEN ${tickets.dataOrigin} IN ('nossa', 'nossa_closed') AND ${tickets.status} = 'CLOSED'
			AND ${tickets.statusAt} BETWEEN ${tickets.reportedAt} AND ${asOf}::timestamptz THEN ${tickets.statusAt}
	END END` : sql`NULL::timestamptz`;

	const candidates = sql`
		WITH scoped_zones AS MATERIALIZED (
			SELECT ${workzones.id} AS id, ${unit} AS unit_id, (TRUE ${location} ${units}) AS selected
			FROM ${workzones}
			JOIN ${serviceAreas} ON ${serviceAreas.id} = ${workzones.serviceAreaId}
			JOIN ${branches} ON ${branches.id} = ${serviceAreas.branchId}
			JOIN ${regions} ON ${regions.id} = ${branches.regionId}
			JOIN ${areas} ON ${areas.id} = ${regions.areaId}
			WHERE ${joinedTicketAccessPredicate(auth, 'tickets.read')}
		), monthly AS MATERIALIZED (
			SELECT ${tickets.id} AS id, z.unit_id, ${tickets.reportedAt} AS reported_at, ${tickets.lifecycle} AS lifecycle,
				${tickets.resolvedAt} AS resolved_at, ${closed} AS closed_at,
				CASE WHEN btrim(${tickets.serviceNo}) <> '' THEN ${tickets.serviceNo} END AS service_no,
				CASE WHEN ${ttrInMonth} THEN ${segment} END AS segment,
				(${repeatEligible} AND ${reportedInMonth}) AS repeat_eligible
			FROM ${tickets} JOIN scoped_zones z ON z.id = ${tickets.workzoneId} AND z.selected
			WHERE ${monthlyEligible}
			LIMIT ${monthLimit + 1}
		), month_budget AS (
			SELECT count(*) > ${monthLimit} AS limited FROM monthly
		), ttr AS (
			SELECT m.*, (lifecycle = 'closed' AND resolved_at >= reported_at AND resolved_at <= ${asOf}::timestamptz) IS TRUE AS valid,
				resolved_at <= reported_at + ${minutes} * interval '1 minute' AS within_deadline
			FROM monthly m WHERE segment IS NOT NULL AND NOT (SELECT limited FROM month_budget)
		)`;

	if (detail) {
		const segment = detail.segment ?? Object.entries(entSegments).find(([, rule]) => rule.pi === detail.pi)?.[0];
		const k2Scored = detail.pi === 9 ? sql`AND EXISTS (SELECT 1 FROM monthly WHERE segment = 'k1')` : sql.empty();
		return sql`${candidates}, page AS (
			SELECT id, reported_at, resolved_at
			FROM ttr WHERE valid AND within_deadline IS ${detail.result === 'comply' ? sql`TRUE` : sql`FALSE`}
				AND segment = ${segment ?? null} ${k2Scored}
				${detail.after ? sql`AND id > ${detail.after}::uuid` : sql.empty()}
			ORDER BY id LIMIT 51
		), details AS (
			SELECT page.id, ${tickets.incident} AS incident,
				coalesce(nullif(btrim(${tickets.jenisTiket2}), ''), nullif(btrim(${tickets.jenisTiket1}), ''), '—') AS "ticketType",
				${branches.name} AS branch, page.reported_at AS "reportedAt", page.resolved_at AS "resolvedAt",
				(extract(epoch FROM page.resolved_at - page.reported_at) / 3600)::double precision AS duration,
				NULL::text[] AS "exclusionReasons"
			FROM page JOIN ${tickets} ON ${tickets.id} = page.id
			JOIN ${workzones} ON ${workzones.id} = ${tickets.workzoneId}
			JOIN ${serviceAreas} ON ${serviceAreas.id} = ${workzones.serviceAreaId}
			JOIN ${branches} ON ${branches.id} = ${serviceAreas.branchId}
		)
		SELECT (SELECT limited FROM month_budget) AS limited,
			coalesce((SELECT jsonb_agg(details ORDER BY id) FROM details), '[]'::jsonb) AS items`;
	}

	return sql`${candidates}, keys AS (
			SELECT DISTINCT service_no FROM monthly
			WHERE repeat_eligible AND service_no IS NOT NULL AND NOT (SELECT limited FROM month_budget)
		), history AS MATERIALIZED (
			SELECT h.*
			FROM keys CROSS JOIN LATERAL (
				SELECT ${tickets.id} AS id, ${tickets.serviceNo} AS service_no, ${tickets.reportedAt} AS reported_at,
					${closed} AS closed_at, ${tickets.lifecycle} = 'open' AS is_open
				FROM ${tickets}
				WHERE ${tickets.serviceNo} = keys.service_no
					AND ${tickets.workzoneId} = ANY (ARRAY(SELECT id FROM scoped_zones))
					AND ${tickets.reportedAt} > '-infinity'::timestamptz AND ${tickets.reportedAt} < ${before}::timestamptz
					AND ${tickets.reportedAt} <= ${asOf}::timestamptz AND ${eligible} AND ${customerFault}
					AND ${tickets.lifecycle} IN ('open', 'closed')
				LIMIT ${perServiceLimit + 1}
			) h
			WHERE ${includesRepeat ? sql`TRUE` : sql`FALSE`}
			LIMIT ${historyLimit + 1}
		), history_sizes AS MATERIALIZED (
			SELECT service_no, count(*) AS size FROM history GROUP BY service_no
		), history_budget AS MATERIALIZED (
			SELECT coalesce(sum(size) > ${historyLimit} OR max(size) > ${perServiceLimit}, false) AS limited
			FROM history_sizes
		), chains AS (
			SELECT h.service_no, array_agg(h.id ORDER BY h.reported_at, h.id) AS ids,
				array_agg(h.reported_at ORDER BY h.reported_at, h.id) AS starts,
				array_agg(h.closed_at ORDER BY h.reported_at, h.id) AS ends,
				array_agg(h.is_open ORDER BY h.reported_at, h.id) AS open_flags
			FROM history h JOIN history_sizes s USING (service_no)
			WHERE s.size > 1 AND NOT (SELECT limited FROM history_budget)
			GROUP BY h.service_no
		), events AS (
			SELECT c.ids[e.position] AS id,
				c.ends[e.anchor] <= c.starts[e.position] AS gaul,
				(c.open_flags[e.anchor] OR c.ends[e.anchor] > c.starts[e.position]) AS lapul
			FROM chains c CROSS JOIN LATERAL (
				WITH RECURSIVE episode(position, anchor) AS (
					SELECT 1, 1 UNION ALL
					SELECT position + 1, CASE WHEN c.starts[position + 1] >= c.starts[anchor] + ${period}
						THEN position + 1 ELSE anchor END
					FROM episode WHERE position < cardinality(c.ids)
				)
				SELECT position, anchor FROM episode
				WHERE c.starts[position] >= ${from}::timestamptz AND c.starts[position] > c.starts[anchor]
			) e
		), repeats AS (
			SELECT m.unit_id AS "unitId", count(*)::int AS "eligibleTickets",
				count(DISTINCT m.service_no) FILTER (WHERE e.gaul)::int AS "gaulServices",
				count(DISTINCT m.service_no) FILTER (WHERE e.lapul)::int AS "lapulServices",
				count(*) FILTER (WHERE m.closed_at IS NOT NULL)::int AS "closedTickets",
				count(*) FILTER (WHERE m.service_no IS NULL AND m.closed_at IS NOT NULL)::int AS "missingServiceNo",
				count(*) FILTER (WHERE m.lifecycle = 'closed' AND m.closed_at IS NULL)::int AS "missingClosure"
			FROM monthly m LEFT JOIN events e USING (id)
			WHERE m.repeat_eligible AND NOT (SELECT limited FROM month_budget) GROUP BY m.unit_id
		), segments AS (
			SELECT unit_id AS "unitId", segment, count(*) FILTER (WHERE valid AND within_deadline)::int AS comply,
				count(*) FILTER (WHERE valid AND NOT within_deadline)::int AS "notComply",
				count(*) FILTER (WHERE lifecycle = 'open')::int AS waiting,
				count(*) FILTER (WHERE lifecycle IS DISTINCT FROM 'open' AND NOT valid)::int AS "invalidDates"
			FROM ttr GROUP BY unit_id, segment
		)
		SELECT (SELECT limited FROM month_budget) AS limited, (SELECT limited FROM history_budget) AS "repeatLimited",
			coalesce((SELECT jsonb_agg(repeats) FROM repeats), '[]'::jsonb) AS repeats,
			coalesce((SELECT jsonb_agg(segments) FROM segments), '[]'::jsonb) AS segments`;
}

export async function readIofnFixedTickets(db: Reader, auth: AuthorizationContext, filters: Filters,
	group: 'WHF' | 'ENT', detail: DetailFilters) {
	const [row] = await db.execute<{ limited: boolean; items: FixedDetailRow[] }>(
		iofnWhfCountsQuery(auth, { ...filters, pis: [detail.pi] }, group, detail));
	if (!row) throw new Error('iofn_ticket_details_missing');
	return row;
}

export function readIofnWhfCounts(db: Reader, auth: AuthorizationContext, filters: Filters) {
	return readFixedCounts<WhfCounts['segments'][number]['segment']>(db, auth, filters, 'WHF');
}

export function readIofnEntCounts(db: Reader, auth: AuthorizationContext, filters: Filters) {
	return readFixedCounts<EntCounts['segments'][number]['segment']>(db, auth, filters, 'ENT');
}

async function readFixedCounts<Segment extends string>(db: Reader, auth: AuthorizationContext, filters: Filters, group: 'WHF' | 'ENT') {
	const [row] = await db.execute<Report<Segment>>(iofnWhfCountsQuery(auth, filters, group));
	if (!row) throw new Error('iofn_whf_counts_missing');
	const report = row as Report<Segment>;
	const repeats = new Map(report.repeats.map(({ unitId, ...counts }) => [unitId, counts]));
	const byUnit = new Map<string | null, (TicketCounts & { segment: Segment })[]>();
	for (const { unitId, ...counts } of report.segments) {
		const segments = byUnit.get(unitId);
		if (segments) segments.push(counts);
		else byUnit.set(unitId, [counts]);
	}
	const order = Object.keys(group === 'ENT' ? entSegments : whfSegments);
	for (const segments of byUnit.values()) segments.sort((a, b) => order.indexOf(a.segment) - order.indexOf(b.segment));
	return (id: string | null) => ({
		limited: report.limited,
		repeatLimited: report.repeatLimited,
		repeat: repeats.get(id) ?? emptyRepeat,
		segments: byUnit.get(id) ?? []
	});
}
