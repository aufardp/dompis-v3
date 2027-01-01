import { desc, eq, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { normalizeIofnTargets, type IofnTarget } from '../../contracts/src/iofn';
import { mttrCnopMonthBounds } from '../../contracts/src/mttr-cnop';
import { jakartaDate } from '../../contracts/src/pengawalan';
import { appendAuditEvent } from './audit';
import { isPengawalanManager } from './pengawalan';
import * as schema from './schema';

type Db = BunSQLDatabase<typeof schema>;
const { iofnTargetRevisions: revisions, iofnTargets: targets, users } = schema;
const historyFields = { revision: revisions.revision, effectiveMonth: revisions.effectiveMonth, createdAt: revisions.createdAt };

export async function readIofnTargets(db: Pick<Db, 'select'>, filter: { month?: string; revision?: number } = {}) {
	const [revision] = await db.select({ id: revisions.id, ...historyFields }).from(revisions)
		.where(filter.revision !== undefined ? eq(revisions.revision, filter.revision) :
			filter.month ? or(isNull(revisions.effectiveMonth), lte(revisions.effectiveMonth, `${filter.month}-01`)) : undefined)
		.orderBy(filter.month ? sql`${revisions.effectiveMonth} DESC NULLS LAST` : desc(revisions.revision), desc(revisions.revision)).limit(1);
	if (!revision) return null;
	const values = await db.select({ pi: targets.pi, lower: targets.lower, upper: targets.upper })
		.from(targets).where(eq(targets.revisionId, revision.id)).limit(25);
	const rules = normalizeIofnTargets(values);
	return rules ? {
		revision: revision.revision, createdAt: revision.createdAt.toISOString(),
		effectiveMonth: revision.effectiveMonth?.slice(0, 7) ?? null, targets: rules
	} : null;
}

export async function listIofnTargetRevisions(db: Pick<Db, 'select'>, before?: number) {
	const rows = await db.select(historyFields).from(revisions)
		.where(before === undefined ? undefined : lt(revisions.revision, before)).orderBy(desc(revisions.revision)).limit(21);
	return {
		history: rows.slice(0, 20).map((row) => ({
			...row, createdAt: row.createdAt.toISOString(), effectiveMonth: row.effectiveMonth?.slice(0, 7) ?? null
		})),
		nextBefore: rows.length > 20 ? rows[19]?.revision ?? null : null
	};
}

export async function publishIofnTargets(db: Db, input: {
	actorId: string; expectedRevision: number; effectiveMonth: string; targets: IofnTarget[];
	currentPassword: string; requestId: string
}) {
	const rules = normalizeIofnTargets(input.targets);
	if (!rules || !mttrCnopMonthBounds(input.effectiveMonth) || input.effectiveMonth < jakartaDate().slice(0, 7)) return 'invalid' as const;
	const [actor] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, input.actorId)).limit(1);
	if (!actor || !(await Bun.password.verify(input.currentPassword, actor.passwordHash))) return 'reauthentication_required' as const;

	return db.transaction(async (tx) => {
		await tx.execute(sql`SET LOCAL lock_timeout = '2s'`);
		await tx.execute(sql`SET LOCAL statement_timeout = '4s'`);
		if (input.effectiveMonth < jakartaDate().slice(0, 7)) return 'invalid' as const;
		const [current] = await tx.select({ passwordHash: users.passwordHash }).from(users)
			.where(eq(users.id, input.actorId)).for('share');
		if (current?.passwordHash !== actor.passwordHash) return 'reauthentication_required' as const;
		if (!(await isPengawalanManager(tx, input.actorId))) return 'forbidden' as const;
		const latest = await readIofnTargets(tx);
		if (!latest) return 'unavailable' as const;
		if (latest.revision !== input.expectedRevision) return 'conflict' as const;

		const revision = latest.revision + 1;
		const [saved] = await tx.execute<{ id: string; createdAt: Date }>(sql`
			INSERT INTO ${revisions} (revision, effective_month, created_by)
			VALUES (${revision}, ${`${input.effectiveMonth}-01`}::date, ${input.actorId})
			ON CONFLICT (revision) DO NOTHING RETURNING id, created_at AS "createdAt"
		`);
		if (!saved) return 'conflict' as const;
		await tx.execute(sql`INSERT INTO ${targets} (revision_id, pi, lower_bp, upper_bp) VALUES
			${sql.join(rules.map((rule) => sql`(${saved.id}, ${rule.pi}, ${rule.lower}, ${rule.upper})`), sql`, `)}`);
		await appendAuditEvent(tx, {
			action: 'iofn.targets_published', actorId: input.actorId, requestId: input.requestId, targetId: saved.id,
			metadata: { previous_revision: latest.revision, revision, effective_month: input.effectiveMonth }
		});
		return { revision, effectiveMonth: input.effectiveMonth, createdAt: saved.createdAt.toISOString(), targets: rules };
	});
}
