import { and, asc, eq, gt, or } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { assessIofn, iofnCatalog, iofnLevels, type IofnLevel, type IofnLocation, type IofnMeasure, type IofnTarget, type IofnUnit } from '../../contracts/src/iofn';
import type { MttrCnopReportMetric } from '../../contracts/src/mttr-cnop';
import { joinedTicketAccessPredicate, type AuthorizationContext } from './authorization';
import { cnopGeography } from './pengawalan-mttr-cnop';
import type { readIofnCnopCounts } from './pengawalan-mttr-cnop';
import * as schema from './schema';

type Db = BunSQLDatabase<typeof schema>;
type Reader = Pick<Db, 'select' | 'selectDistinct'>;
const { workzones, serviceAreas, branches, regions, areas } = schema;
const parentIds = { area: null, region: regions.areaId, branch: branches.regionId, service_area: serviceAreas.branchId, workzone: workzones.serviceAreaId };
const unitPageSize = 50;

function scopedUnits(db: Reader, auth: AuthorizationContext, level: IofnLevel) {
	const unit = cnopGeography[level];
	const parentId = parentIds[level];
	return {
		unit, parentId,
		query: db.selectDistinct({ id: unit.id, name: unit.name, ...(parentId ? { parentId } : {}) }).from(workzones)
			.innerJoin(serviceAreas, eq(serviceAreas.id, workzones.serviceAreaId))
			.innerJoin(branches, eq(branches.id, serviceAreas.branchId))
			.innerJoin(regions, eq(regions.id, branches.regionId)).innerJoin(areas, eq(areas.id, regions.areaId)),
		scope: joinedTicketAccessPredicate(auth, 'tickets.read')
	};
}

export async function readIofnLocation(db: Reader, auth: AuthorizationContext, location: IofnLocation): Promise<IofnUnit | null> {
	const { query, unit, scope } = scopedUnits(db, auth, location.level);
	const [row] = await query.where(and(scope, eq(unit.id, location.id))).limit(1);
	return row ? { ...row, parentId: row.parentId ?? null, level: location.level } : null;
}

export async function readIofnUnits(db: Reader, auth: AuthorizationContext, location?: IofnLocation, after?: string) {
	const level = iofnLevels[location ? iofnLevels.indexOf(location.level) + 1 : 0];
	if (!level) return { items: [], nextCursor: null };
	const { query, unit, scope, parentId } = scopedUnits(db, auth, level);
	const parent = location && parentId ? eq(parentId, location.id) : undefined;
	const anchor = after ? await readIofnLocation(db, auth, { level, id: after }) : null;
	if (after && (!anchor || anchor.parentId !== (location?.id ?? null))) return { items: [], nextCursor: null };
	const rows = await query.where(and(scope, parent, anchor ? or(gt(unit.name, anchor.name),
		and(eq(unit.name, anchor.name), gt(unit.id, anchor.id))) : undefined))
		.orderBy(asc(unit.name), asc(unit.id)).limit(unitPageSize + 1);
	return {
		items: rows.slice(0, unitPageSize).map((row): IofnUnit => ({ ...row, parentId: row.parentId ?? null, level })),
		nextCursor: rows.length > unitPageSize ? rows[unitPageSize - 1]?.id ?? null : null
	};
}

type CountRow = Awaited<ReturnType<typeof readIofnCnopCounts>>[number];
export function iofnMeasures(targets: readonly IofnTarget[], counts: readonly CountRow[], seeExcluded: boolean,
	only?: MttrCnopReportMetric): IofnMeasure[] {
	return iofnCatalog.filter(({ metric }) => !only || metric === only).map(({ pi, metric }) => {
		const target = targets[pi - 1];
		if (!metric || !target) return { pi, real: null, status: 'unavailable' };
		const sums = { comply: 0, not_comply: 0, unassessable: 0, excluded: 0 };
		for (const row of counts) {
			if (row.metric === metric) sums[row.result] += row.count;
		}
		return { pi, ...assessIofn(sums.comply, sums.not_comply, target.lower),
			comply: sums.comply, notComply: sums.not_comply, unassessable: sums.unassessable,
			...(seeExcluded ? { excluded: sums.excluded } : {}) };
	});
}
