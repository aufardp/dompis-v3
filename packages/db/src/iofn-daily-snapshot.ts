import { and, eq, inArray, sql } from 'drizzle-orm';
import type { SQL } from 'bun';
import { drizzle, type BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { iofnComparableReal, type IofnLevel, type IofnMeasure, type IofnTrend } from '../../contracts/src/iofn';
import { mttrCnopMonthBounds } from '../../contracts/src/mttr-cnop';
import { jakartaDate } from '../../contracts/src/pengawalan';
import { joinedTicketAccessPredicate, type AuthorizationContext } from './authorization';
import { readCnopExclusionRules } from './cnop-exclusion-rules';
import { iofnMeasures } from './iofn-report';
import { readIofnTargets } from './iofn-targets';
import { limitedWhfCounts, readIofnEntCounts, readIofnWhfCounts } from './iofn-whf';
import { cnopGeography, readIofnCnopCounts } from './pengawalan-mttr-cnop';
import * as schema from './schema';

type Db = BunSQLDatabase<typeof schema>;
type SnapshotTx = Parameters<Parameters<Db['transaction']>[0]>[0];
const snapshots = schema.iofnDailySnapshots;
const dayMs = 86_400_000;
const captureScope: AuthorizationContext = {
	userId: '00000000-0000-0000-0000-000000000000', username: '', displayName: '',
	globalScope: true, mustChangePassword: false, scopeVersion: 0, permissions: new Set(['tickets.read'])
};
const maxUnits = 2500;
const batchSize = 100;

async function readForSnapshot<T>(tx: SnapshotTx, run: (tx: SnapshotTx) => Promise<T>): Promise<T | undefined> {
	try { return await tx.transaction(run); }
	catch (error) {
		let cause: unknown = error;
		for (let depth = 0; depth < 5 && cause && typeof cause === 'object'; depth++) {
			const nested = cause as { code?: string; errno?: string; cause?: unknown };
			if (nested.code === '57014' || nested.errno === '57014') return undefined;
			cause = nested.cause;
		}
		throw error;
	}
}

function slot(day: string) {
	return Math.floor(Date.parse(day) / dayMs) % 2;
}

export function iofnPreviousDay(now: Date) {
	return jakartaDate(new Date(now.getTime() - dayMs));
}

export function compareIofnReal(measures: readonly IofnMeasure[], previous: Record<string, number>,
	comparableCnop: boolean, sameHistoryScope: boolean) {
	const trends: Record<string, IofnTrend> = {};
	for (const measure of measures) {
		if (measure.pi >= 12 && measure.pi <= 16 && !comparableCnop) continue;
		if (measure.repeat && !sameHistoryScope) continue;
		for (const [key, current] of iofnComparableReal(measure)) {
			const baseline = previous[key];
			if (baseline === undefined || !Number.isFinite(baseline)) continue;
			const a = Math.round(current * 100);
			const b = Math.round(baseline * 100);
			trends[key] = a > b ? 'up' : a < b ? 'down' : 'same';
		}
	}
	return trends;
}

export async function readPreviousIofnReal(db: Pick<Db, 'select'>, auth: AuthorizationContext, month: string,
	level: IofnLevel, ids: readonly string[], now: Date) {
	const unit = cnopGeography[level];
	const { workzones, serviceAreas, branches, regions, areas } = schema;
	const visible = !auth.globalScope && ids.length
		? (await db.select({ id: unit.id }).from(workzones)
			.innerJoin(serviceAreas, eq(serviceAreas.id, workzones.serviceAreaId))
			.innerJoin(branches, eq(branches.id, serviceAreas.branchId))
			.innerJoin(regions, eq(regions.id, branches.regionId))
			.innerJoin(areas, eq(areas.id, regions.areaId))
			.where(inArray(unit.id, ids)).groupBy(unit.id)
			.having(sql`bool_and((${joinedTicketAccessPredicate(auth, 'tickets.read')}) IS TRUE)`)).map(({ id }) => id)
		: ids;
	const day = iofnPreviousDay(now);
	if (!visible.length) return new Map<string, typeof snapshots.$inferSelect>();
	const rows = await db.select().from(snapshots).where(and(eq(snapshots.reportMonth, `${month}-01`),
		eq(snapshots.level, level), eq(snapshots.slot, slot(day)), eq(snapshots.day, day), inArray(snapshots.unitId, visible)));
	return new Map(rows.map((row) => [row.unitId, row]));
}

export async function captureIofnDay(db: Db, month: string, level: IofnLevel, capturedAt: Date) {
	const period = mttrCnopMonthBounds(month);
	if (!period) throw new Error('invalid_iofn_snapshot_month');
	const day = jakartaDate(capturedAt);
	const reportMonth = `${month}-01`;
	const snapshotSlot = slot(day);
	await db.transaction(async (tx) => {
		await tx.execute(sql`SET LOCAL statement_timeout = '4s'`);
		await tx.execute(sql`SET LOCAL lock_timeout = '500ms'`);
		const [lock] = await tx.execute<{ acquired: boolean }>(sql`SELECT pg_try_advisory_xact_lock(
			hashtextextended(${`iofn-daily-snapshot:${month}:${level}`}, 0)) AS acquired`);
		if (!lock?.acquired) return;
		const [saved] = await tx.select({ unitId: snapshots.unitId }).from(snapshots).where(and(eq(snapshots.reportMonth, reportMonth),
			eq(snapshots.level, level), eq(snapshots.slot, snapshotSlot), eq(snapshots.day, day))).limit(1);
		if (saved) return;
		const geography = cnopGeography[level];
		const units = await tx.select({ id: geography.id }).from(geography).limit(maxUnits + 1);
		if (units.length > maxUnits) throw new Error('iofn_snapshot_scope_limited');
		const target = await readIofnTargets(tx, { month });
		const rules = await readCnopExclusionRules(tx);
		if (!target || !rules) return;
		const filters = { ...period, asOf: capturedAt, level };
		const cnop = await readForSnapshot(tx, async (scope) => await readIofnCnopCounts(scope, captureScope, filters, rules.rules)) ?? [];
		const ttr = await readForSnapshot(tx, (scope) => readIofnWhfCounts(scope, captureScope, { ...filters, pis: [3, 4, 5] }));
		const assurance = await readForSnapshot(tx, (scope) => readIofnWhfCounts(scope, captureScope, { ...filters, pis: [1] }));
		const ent = await readForSnapshot(tx, (scope) => readIofnEntCounts(scope, captureScope, filters));
		const cnopByUnit = new Map<string, (typeof cnop)[number][]>();
		for (const row of cnop) {
			if (!row.unitId) continue;
			const results = cnopByUnit.get(row.unitId);
			if (results) results.push(row);
			else cnopByUnit.set(row.unitId, [row]);
		}
		const rows = units.map(({ id }) => {
			const repeat = assurance?.(id) ?? limitedWhfCounts;
			const scores = ttr?.(id) ?? limitedWhfCounts;
			const indicators = iofnMeasures(target.targets, cnopByUnit.get(id) ?? [], false, undefined, {
				limited: false, repeatLimited: repeat.limited || repeat.repeatLimited, repeat: repeat.repeat,
				ttrLimited: scores.limited, segments: scores.segments
			}, ent?.(id));
			return { reportMonth, level, slot: snapshotSlot, unitId: id, day, capturedAt, ruleRevision: rules.revision,
				values: sql`${JSON.stringify(Object.fromEntries(indicators.flatMap(iofnComparableReal)))}::text::jsonb` };
		});
		for (let index = 0; index < rows.length; index += batchSize) {
			await tx.insert(snapshots).values(rows.slice(index, index + batchSize)).onConflictDoUpdate({
				target: [snapshots.reportMonth, snapshots.level, snapshots.slot, snapshots.unitId],
				set: { day: sql`excluded.day`, capturedAt: sql`excluded.captured_at`,
					ruleRevision: sql`excluded.rule_revision`, values: sql`excluded.values` },
				setWhere: sql`${snapshots.day} < excluded.day`
			});
		}
	}, { isolationLevel: 'repeatable read' });
}

export function createIofnSnapshotWriter(client: SQL) {
	const db = drizzle({ client, schema });
	return (month: string, level: IofnLevel, capturedAt: Date) => captureIofnDay(db, month, level, capturedAt);
}
