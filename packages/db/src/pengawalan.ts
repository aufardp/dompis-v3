import { and, asc, desc, eq, lt, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql';
import type { TopicInput, TopicPublication } from '../../contracts/src/pengawalan';
import { appendAuditEvent } from './audit';
import { joinedTicketAccessPredicate, selectAuthorizedWorkzoneIds, type AuthorizationContext } from './authorization';
import * as schema from './schema';

type Db = BunSQLDatabase<typeof schema>;
const topics = schema.pengawalanTopics;
const { areas, regions, branches, serviceAreas, workzones, users, roles } = schema;
type TopicValues = Omit<TopicInput, 'externalUrl' | 'internalPath'> & { externalUrl: string | null; internalPath: string | null };

export async function isPengawalanManager(db: Pick<Db, 'select'>, userId: string): Promise<boolean> {
	const [row] = await db.select({ id: users.id }).from(users).innerJoin(roles, eq(roles.id, users.roleId))
		.innerJoin(schema.rolePermissions, eq(schema.rolePermissions.roleId, roles.id))
		.innerJoin(schema.permissions, eq(schema.permissions.id, schema.rolePermissions.permissionId))
		.where(and(eq(users.id, userId), eq(users.active, true), eq(users.mustChangePassword, false),
			eq(users.globalScope, true), eq(roles.code, 'superadmin'), eq(roles.active, true),
			eq(schema.permissions.code, 'pengawalan.manage'))).limit(1);
	return Boolean(row);
}

function visibleTopic(auth: AuthorizationContext) {
	return and(eq(topics.publication, 'published'), eq(areas.active, true),
		auth.globalScope ? undefined : sql`EXISTS (${selectAuthorizedWorkzoneIds(auth, 'pengawalan.read', [eq(areas.id, topics.areaId)])})`);
}

const topicSelection = {
	id: topics.id, slug: topics.slug, areaName: areas.name, areaId: topics.areaId, title: topics.title,
	summary: topics.summary, destination: topics.destination, externalUrl: topics.externalUrl, internalPath: topics.internalPath,
	publication: topics.publication, startDate: topics.startDate, endDate: topics.endDate, version: topics.version
};

export function listPengawalanTopics(db: Db, auth: AuthorizationContext, admin: boolean, after?: string) {
	return db.select(topicSelection).from(topics).innerJoin(areas, eq(areas.id, topics.areaId))
		.where(and(admin ? undefined : visibleTopic(auth), after ? lt(topics.id, after) : undefined))
		.orderBy(desc(topics.id)).limit(21);
}

export function listPengawalanAreas(db: Db) {
	return db.select({ id: areas.id, name: areas.name }).from(areas).where(eq(areas.active, true))
		.orderBy(asc(areas.name), asc(areas.id));
}

export async function readPengawalanCnop(db: Db, auth: AuthorizationContext, slug: string) {
	const [topic] = await db.select(topicSelection).from(topics).innerJoin(areas, eq(areas.id, topics.areaId))
		.where(and(visibleTopic(auth), eq(topics.slug, slug), eq(topics.destination, 'cnop'))).limit(1);
	if (!topic) return null;
	const hierarchy = await db.selectDistinct({
		regionId: regions.id, region: regions.name, branchId: branches.id, branch: branches.name
	}).from(workzones).innerJoin(serviceAreas, eq(serviceAreas.id, workzones.serviceAreaId))
		.innerJoin(branches, eq(branches.id, serviceAreas.branchId))
		.innerJoin(regions, eq(regions.id, branches.regionId)).innerJoin(areas, eq(areas.id, regions.areaId))
		.where(and(eq(areas.id, topic.areaId), joinedTicketAccessPredicate(auth, 'tickets.read')))
		.orderBy(asc(regions.name), asc(branches.name), asc(branches.id));
	return hierarchy.length ? { topic, hierarchy } : null;
}

type Change =
	| { kind: 'create'; id: string; values: TopicValues }
	| { kind: 'edit'; id: string; version: number; values: TopicValues }
	| { kind: 'publish' | 'archive'; id: string; version: number };

function replayResult(topic: typeof topics.$inferSelect | undefined, actorId: string, values: TopicValues) {
	if (!topic || topic.createdBy !== actorId || topic.publication !== 'draft' || topic.version !== 1) return 'conflict' as const;
	return Object.entries(values).every(([key, value]) => topic[key as keyof TopicValues] === value)
		? 'saved' as const : 'conflict' as const;
}

export function savePengawalanTopic(db: Db, actorId: string, requestId: string, change: Change, allowedUrls: readonly string[]) {
	return db.transaction(async (tx) => {
		if (!(await isPengawalanManager(tx, actorId))) return 'forbidden' as const;
		const [current] = await tx.select().from(topics).where(eq(topics.id, change.id)).for('update');
		if (change.kind === 'create' && current) return replayResult(current, actorId, change.values);
		if (change.kind !== 'create') {
			if (!current) return 'not_found' as const;
			if (current.version !== change.version || current.publication === 'archived') return 'conflict' as const;
			if (change.kind === 'publish' && current.publication !== 'draft') return 'conflict' as const;
		}
		const values = 'values' in change ? change.values : current;
		if (!values) return 'not_found' as const;
		if (change.kind !== 'archive') {
			const [area] = await tx.select({ id: areas.id }).from(areas)
				.where(and(eq(areas.id, values.areaId), eq(areas.active, true))).for('share');
			if (!area) return 'invalid_area' as const;
			if (values.destination === 'external' && (!values.externalUrl || !allowedUrls.includes(values.externalUrl))) {
				return 'invalid_destination' as const;
			}
		}

		if (change.kind === 'create') {
			const prefix = change.values.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
			const slug = prefix ? `${prefix}-${change.id}` : change.id;
			const [inserted] = await tx.insert(topics).values({ ...change.values, slug, id: change.id, createdBy: actorId, updatedBy: actorId })
				.onConflictDoNothing({ target: topics.id }).returning({ id: topics.id });
			if (!inserted) {
				const [winner] = await tx.select().from(topics).where(eq(topics.id, change.id));
				return replayResult(winner, actorId, change.values);
			}
		} else {
			const nextPublication: TopicPublication | undefined = change.kind === 'publish' ? 'published' : change.kind === 'archive' ? 'archived' : undefined;
			await tx.update(topics).set({
				...(change.kind === 'edit' ? change.values : { publication: nextPublication }),
				updatedBy: actorId, updatedAt: new Date(), version: sql`${topics.version} + 1`
			}).where(eq(topics.id, change.id));
		}
		await appendAuditEvent(tx, { actorId, requestId, action: `pengawalan.${change.kind}`, targetId: change.id,
			metadata: { previousPublication: current?.publication ?? null } });
		return 'saved' as const;
	});
}
