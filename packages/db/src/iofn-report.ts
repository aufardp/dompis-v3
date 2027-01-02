import { and, asc, eq, gt, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { assessIofn, iofnCatalog, iofnLevels, type IofnLevel, type IofnLocation, type IofnMeasure, type IofnTarget, type IofnUnit } from '../../contracts/src/iofn';
import { assessIofnWhf, type WhfCounts } from '../../contracts/src/iofn-whf';
import { assessIofnEnt, type EntCounts } from '../../contracts/src/iofn-ent';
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

function scopedUnits(db: Reader, auth: AuthorizationContext, level: IofnLevel, contextFrom = iofnLevels.indexOf(level)) {
	const unit = cnopGeography[level];
	const parentId = parentIds[level];
	const contextNames = iofnLevels.slice(contextFrom, iofnLevels.indexOf(level)).map((name) => cnopGeography[name].name);
	return {
		unit,
		query: db.selectDistinct({ id: unit.id, name: unit.name, ...(parentId ? { parentId } : {}),
			...(contextNames.length ? { scopeLabel: sql<string>`concat_ws(' / ', ${sql.join(contextNames, sql`, `)})` } : {}) }).from(workzones)
			.innerJoin(serviceAreas, eq(serviceAreas.id, workzones.serviceAreaId))
			.innerJoin(branches, eq(branches.id, serviceAreas.branchId))
			.innerJoin(regions, eq(regions.id, branches.regionId)).innerJoin(areas, eq(areas.id, regions.areaId)),
		scope: joinedTicketAccessPredicate(auth, 'tickets.read')
	};
}

export async function readIofnLocation(db: Reader, auth: AuthorizationContext, location: IofnLocation,
	within?: IofnLocation): Promise<IofnUnit | null> {
	const { query, unit, scope } = scopedUnits(db, auth, location.level);
	const [row] = await query.where(and(scope, eq(unit.id, location.id),
		within ? eq(cnopGeography[within.level].id, within.id) : undefined)).limit(1);
	return row ? { ...row, parentId: row.parentId ?? null, level: location.level } : null;
}

export async function readIofnUnits(db: Reader, auth: AuthorizationContext, location?: IofnLocation, after?: string,
	groupBy?: IofnLevel) {
	const parentLevel = location ? iofnLevels.indexOf(location.level) : -1;
	const level = groupBy ?? iofnLevels[parentLevel + 1];
	if (!level || iofnLevels.indexOf(level) <= parentLevel) return { items: [], nextCursor: null };
	const { query, unit, scope } = scopedUnits(db, auth, level, parentLevel + 1);
	const within = location ? eq(cnopGeography[location.level].id, location.id) : undefined;
	const anchor = after ? await readIofnLocation(db, auth, { level, id: after }, location) : null;
	if (after && !anchor) return { items: [], nextCursor: null };
	const rows = await query.where(and(scope, within, anchor ? or(gt(unit.name, anchor.name),
		and(eq(unit.name, anchor.name), gt(unit.id, anchor.id))) : undefined))
		.orderBy(asc(unit.name), asc(unit.id)).limit(unitPageSize + 1);
	return {
		items: rows.slice(0, unitPageSize).map((row): IofnUnit => ({ ...row, parentId: row.parentId ?? null, level })),
		nextCursor: rows.length > unitPageSize ? rows[unitPageSize - 1]?.id ?? null : null
	};
}

type CountRow = Awaited<ReturnType<typeof readIofnCnopCounts>>[number];
export function iofnMeasures(targets: readonly IofnTarget[], counts: readonly CountRow[], seeExcluded: boolean,
	only?: MttrCnopReportMetric, whf?: WhfCounts, ent?: EntCounts): IofnMeasure[] {
	return iofnCatalog.filter(({ metric }) => !only || metric === only).map(({ pi, metric }) => {
		const target = targets[pi - 1];
		if (whf && target && (pi === 1 || (pi >= 3 && pi <= 5))) return assessIofnWhf(target, whf);
		if (ent && target && pi >= 6 && pi <= 11) return assessIofnEnt(target, ent);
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
