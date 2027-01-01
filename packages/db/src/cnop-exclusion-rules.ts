import { and, desc, eq, lt, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { normalizeTselCnopRules, type TselCnopRule } from '../../contracts/src/tsel-cnop-eligibility';
import { appendAuditEvent } from './audit';
import { isPengawalanManager } from './pengawalan';
import { cnopExclusionReasonsSql } from './tsel-cnop-eligibility';
import * as schema from './schema';

type Db = BunSQLDatabase<typeof schema>;
const revisions = schema.cnopExclusionRuleRevisions;

export async function readCnopReportRevisions(db: Pick<Db, 'select'>) {
	const sync = schema.syncRevision;
	const [current] = await db.select({
		ruleRevision: revisions.revision,
		ticketRevision: sql<number>`coalesce((select ${sync.revision} from ${sync} where ${sync.singleton}), 0)`.mapWith(Number)
	}).from(revisions).orderBy(desc(revisions.revision)).limit(1);
	return current ?? null;
}

export async function readCnopExclusionRules(db: Pick<Db, 'select'>) {
	const [row] = await db.select().from(revisions).orderBy(desc(revisions.revision)).limit(1);
	const rules = normalizeTselCnopRules(row?.rules);
	return row && rules ? { ...row, rules } : null;
}

export function listCnopExclusionRevisions(db: Db, before?: number) {
	return db.select().from(revisions).where(before === undefined ? undefined : lt(revisions.revision, before))
		.orderBy(desc(revisions.revision)).limit(21);
}

export async function matchCnopExclusionTerms(db: Db, domain: string | null, rules: readonly TselCnopRule[]) {
	const [row] = await db.execute<{ reasons: string[] }>(
		sql`SELECT ${cnopExclusionReasonsSql(sql`${domain}::text`, rules)} AS reasons`
	);
	if (!row) throw new Error('cnop_exclusion_match_unavailable');
	return row.reasons;
}

export async function publishCnopExclusionRules(db: Db, input: {
	actorId: string; expectedRevision: number; rules: TselCnopRule[]; currentPassword: string; requestId: string;
}) {
	const users = schema.users;
	const [actor] = await db.select({ hash: users.passwordHash }).from(users)
		.where(and(eq(users.id, input.actorId), eq(users.active, true))).limit(1);
	if (!actor || !(await Bun.password.verify(input.currentPassword, actor.hash))) return 'reauthentication_required' as const;
	return db.transaction(async (tx) => {
		await tx.execute(sql`SET LOCAL lock_timeout = '2s'`);
		await tx.execute(sql`SET LOCAL statement_timeout = '3s'`);
		const [currentActor] = await tx.select({ hash: users.passwordHash }).from(users)
			.where(eq(users.id, input.actorId)).for('share');
		if (currentActor?.hash !== actor.hash) return 'reauthentication_required' as const;
		if (!(await isPengawalanManager(tx, input.actorId))) return 'forbidden' as const;
		const active = await readCnopExclusionRules(tx);
		if (!active) return 'unavailable' as const;
		if (active.revision !== input.expectedRevision) return 'conflict' as const;
		const revision = active.revision + 1;
		const [saved] = await tx.execute<{ id: string; createdAt: Date }>(sql`
			INSERT INTO ${revisions} (revision, rules, created_by)
			VALUES (${revision}, ${JSON.stringify(input.rules)}::text::jsonb, ${input.actorId})
			ON CONFLICT (revision) DO NOTHING
			RETURNING id, created_at AS "createdAt"
		`);
		if (!saved) return 'conflict' as const;
		await appendAuditEvent(tx, {
			actorId: input.actorId, requestId: input.requestId, action: 'cnop.exclusion_rules_published', targetId: saved.id,
			metadata: { previous_revision: active.revision, revision, active_terms: input.rules.filter((rule) => rule.enabled).length }
		});
		return { ...saved, revision, rules: input.rules, createdBy: input.actorId };
	});
}
