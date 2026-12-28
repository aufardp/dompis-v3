import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { drizzle } from 'drizzle-orm/bun-sql';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';
import { readGamasChildren, readGamasDashboard, readGamasGroupDetail, type GamasFilters } from './gamas';
import * as schema from './schema';

test('GAMAS uses one population for scoped groups, children, recovery, and geography', async () => {
	const client = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const db = drizzle({ client, schema });
	const rollback = new Error('rollback_synthetic_gamas');
	try {
		await db.transaction(async (tx) => {
			const [area] = await tx.insert(schema.areas).values({ code: 'SYN-A', name: 'Synthetic area' }).returning();
			const [region] = await tx.insert(schema.regions).values({ areaId: area!.id, code: 'SYN-R', name: 'Synthetic region' }).returning();
			const [branch] = await tx.insert(schema.branches).values({ regionId: region!.id, code: 'SYN-B', name: 'Synthetic branch' }).returning();
			const [service] = await tx.insert(schema.serviceAreas).values({ branchId: branch!.id, code: 'SYN-S', name: 'Synthetic service' }).returning();
			const [allowed, denied] = await tx.insert(schema.workzones).values([
				{ serviceAreaId: service!.id, code: 'SYN-W1', name: 'Synthetic west' },
				{ serviceAreaId: service!.id, code: 'SYN-W2', name: 'Synthetic east' }
			]).returning();
			const [role] = await tx.insert(schema.roles).values({ code: 'synthetic-gamas', name: 'Synthetic' }).returning();
			const [user] = await tx.insert(schema.users).values({
				roleId: role!.id, username: 'synthetic-gamas', displayName: 'Synthetic', passwordHash: 'synthetic'
			}).returning();
			await tx.insert(schema.userScopes).values({ userId: user!.id, workzoneId: allowed!.id });
			const context = { userId: user!.id, globalScope: false, permissions: new Set(['tickets.read']) };
			const filters = {
				view: 'history', from: new Date('2026-12-19T17:00:00Z'), before: new Date('2026-12-20T17:00:00Z'),
				level: 'workzone', granularity: 'day'
			} satisfies GamasFilters;
			const row = { dataOrigin: 'legacy', migratedAt: new Date(), lifecycle: 'closed', status: 'CLOSED',
				operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'synthetic',
				workzoneId: allowed!.id, reportedAt: new Date('2026-12-19T18:00:00Z') } as const;
			await tx.insert(schema.tickets).values([
				{ ...row, incident: 'SYN-GAMAS-P1', jenisTiket2: 'GAMAS ODP', operationalBucket: 'gamas',
					resolvedAt: new Date('2026-12-19T19:00:00Z') },
				{ ...row, incident: 'SYN-GAMAS-P2', jenisTiket1: 'GAMAS', workzoneId: denied!.id, lifecycle: 'open' },
				{ ...row, incident: 'SYN-GAMAS-C1', gamasIncident: 'SYN-GAMAS-P1', operationalBucket: 'kpi_customer',
					lifecycle: 'open', status: 'BACKEND' },
				{ ...row, incident: 'SYN-GAMAS-C2', gamasIncident: 'SYN-GAMAS-P1', workzoneId: denied!.id },
				{ ...row, incident: 'SYN-GAMAS-C3', jenisTiket1: 'GAMAS', gamasIncident: ' syn-gamas-p2 ' }
			]);

			const history = await readGamasDashboard(tx, context, filters);
			expect(history).toMatchObject({ total: 1, children: 1, sample: 1, median: 3600, p90: 3600,
				trend: [{ date: '2026-12-20', total: 1 }] });
			expect(history.groups[0]).toMatchObject({ incident: 'SYN-GAMAS-P1', children: 1, activeChildren: 1,
				reviewReason: 'closed_with_active_children' });
			expect(await readGamasChildren(tx, context, filters, history.groups[0]!.id))
				.toMatchObject({ children: [{ incident: 'SYN-GAMAS-C1' }], next: null });
			expect(await readGamasDashboard(tx, context, { ...filters, workzone: denied!.id })).toMatchObject({ total: 0 });
			expect(await readGamasDashboard(tx, { ...context, globalScope: true }, { ...filters, view: 'active', from: new Date('2027-01-01Z') })).toMatchObject({ total: 1, children: 1 });
			const review = await readGamasDashboard(tx, context, { ...filters, view: 'review' });
			expect(review.groups).toMatchObject([
				{ incident: 'SYN-GAMAS-P1', reviewReason: 'closed_with_active_children' },
				{ incident: null, status: null, children: 1, reviewReason: 'parent_unavailable' }
			]);
			expect(await readGamasDashboard(tx, context, { ...filters, view: 'review', reviewReason: 'closed_with_active_children' }))
				.toMatchObject({ total: 1, groups: [{ incident: 'SYN-GAMAS-P1' }] });
			expect(JSON.stringify(review)).not.toContain('SYN-GAMAS-P2');
			expect(await readGamasDashboard(tx, context, { ...filters, incident: 'SYN-GAMAS-P2' })).toMatchObject({ total: 0 });
			expect(await readGamasDashboard(tx, context, { ...filters, incident: 'SYN-GAMAS-C3' })).toMatchObject({ total: 1 });
			const global = await readGamasDashboard(tx, { ...context, globalScope: true }, filters);
			expect(global).toMatchObject({ total: 2, children: 3, sample: 1, missingDuration: 0 });
			expect(global.impact).toHaveLength(2);
			expect((await readGamasDashboard(tx, { ...context, globalScope: true },
				{ ...filters, workzone: denied!.id })).children).toBe(1);

			await tx.insert(schema.tickets).values(Array.from({ length: 27 }, (_, i) => ({
				...row, incident: 'SYN-GAMAS-C-PAGE-' + i, gamasIncident: 'SYN-GAMAS-P1'
			})));
			const searched = { ...filters, incident: 'SYN-GAMAS-C-PAGE-26' };
			const searchPage = await readGamasChildren(tx, context, searched, history.groups[0]!.id);
			expect(searchPage?.children[0]?.incident).toBe(searched.incident);
			expect((await readGamasChildren(tx, context, searched, history.groups[0]!.id, searchPage!.next!))?.children).toHaveLength(3);
			const page = await readGamasChildren(tx, context, filters, history.groups[0]!.id);
			expect(page?.children).toHaveLength(25);
			const next = await readGamasChildren(tx, context, filters, history.groups[0]!.id, page!.next!);
			expect(next?.children).toHaveLength(3);
			expect(new Set([...page!.children, ...next!.children].map(({ id }) => id)).size).toBe(28);
			await tx.insert(schema.tickets).values(Array.from({ length: 26 }, (_, i) => ({
				...row, incident: 'SYN-GAMAS-P-PAGE-' + i, jenisTiket1: 'GAMAS'
			})));
			const firstGroups = await readGamasDashboard(tx, context, filters);
			const nextGroups = await readGamasDashboard(tx, context, filters, firstGroups.next!);
			expect(firstGroups.groups).toHaveLength(25);
			expect(nextGroups.groups).toHaveLength(2);
			expect(new Set([...firstGroups.groups, ...nextGroups.groups].map(({ id }) => id)).size).toBe(27);
			const [newest, older] = await tx.insert(schema.tickets).values([
				{ ...row, incident: 'SYN-GAMAS-NEWEST', jenisTiket1: 'GAMAS', lifecycle: 'open',
					reportedAt: new Date('2026-12-21T00:00Z'), status: 'BACKEND', summary: '[ODC-SYN-ABC]' },
				{ ...row, incident: 'SYN-GAMAS-OLDER-IMPORT', jenisTiket1: 'GAMAS', lifecycle: 'open',
					reportedAt: new Date('2026-12-18T00:00Z'), status: 'BACKEND' },
				{ ...row, incident: 'SYN-GAMAS-UNKNOWN-DATE', jenisTiket1: 'GAMAS', lifecycle: 'open',
					reportedAt: null, status: 'BACKEND' },
				{ ...row, incident: 'SYN-GAMAS-OUTSIDE', jenisTiket1: 'GAMAS', lifecycle: 'open',
					reportedAt: new Date('2026-12-22T00:00Z'), workzoneId: denied!.id, status: 'BACKEND' }
			]).returning();
			const active = { ...filters, view: 'active' } as const;
			const live = await readGamasDashboard(tx, context, active);
			expect(live.groups.map((group) => group.incident)).toEqual([
				'SYN-GAMAS-NEWEST', 'SYN-GAMAS-OLDER-IMPORT', 'SYN-GAMAS-UNKNOWN-DATE'
			]);
			expect(live.head).toBe(newest!.id);
			expect((await readGamasDashboard(tx, context, { ...active, sort: 'oldest' })).head).toBe(older!.id);
			expect((await readGamasDashboard(tx, context, { ...active, incident: 'SYN-GAMAS-NEWEST' }, older!.id)).cursorExpired).toBe(true);
			expect(await readGamasGroupDetail(tx, context, active, newest!.id)).toMatchObject({
				incident: 'SYN-GAMAS-NEWEST', impact: { devices: [{ name: 'ODC-SYN-ABC', sources: ['Ringkasan'] }] }
			});
			expect(await readGamasGroupDetail(tx, context, active, global.groups.find((group) => group.incident === 'SYN-GAMAS-P2')!.id)).toBeNull();
			const statusDay = { from: new Date('2026-12-27T17:00:00Z'), before: new Date('2026-12-28T17:00:00Z') };
			const liveParent = { ...row, jenisTiket1: 'GAMAS', lifecycle: 'open', status: 'BACKEND' } as const;
			const [todayParent] = await tx.insert(schema.tickets).values([
				{ ...liveParent, incident: 'SYN-TODAY-START', statusAt: statusDay.from },
				{ ...liveParent, incident: 'SYN-TODAY-LAST', statusAt: new Date(statusDay.before.getTime() - 1) },
				{ ...liveParent, incident: 'SYN-TODAY-OLD', statusAt: new Date(statusDay.from.getTime() - 1) },
				{ ...liveParent, incident: 'SYN-TODAY-END', statusAt: statusDay.before },
				{ ...liveParent, incident: 'SYN-TODAY-CLOSED', lifecycle: 'closed', status: 'CLOSED', statusAt: statusDay.from },
				{ ...liveParent, incident: 'SYN-TODAY-DENIED', workzoneId: denied!.id, statusAt: statusDay.from },
				{ ...row, incident: 'SYN-TODAY-CHILD', gamasIncident: 'SYN-TODAY-START', statusAt: new Date(statusDay.from.getTime() - 1) },
				{ ...row, incident: 'SYN-TODAY-CHILD-DENIED', gamasIncident: 'SYN-TODAY-START', workzoneId: denied!.id }
			]).returning();
			const today = { ...active, activeStatusDay: statusDay };
			const todayDashboard = await readGamasDashboard(tx, context, today);
			expect(todayDashboard).toMatchObject({ total: 2, children: 1, impact: [{ children: 1, groups: 1 }] });
			expect(todayDashboard.groups.map(({ incident }) => incident).sort()).toEqual(['SYN-TODAY-LAST', 'SYN-TODAY-START']);
			expect(await readGamasChildren(tx, context, today, todayParent!.id)).toMatchObject({
				children: [{ incident: 'SYN-TODAY-CHILD' }], next: null
			});
			const todayDetail = await readGamasGroupDetail(tx, context, today, todayParent!.id);
			expect(todayDetail?.children).toBe(1);
			expect(new Date(todayDetail!.statusAt!).toISOString()).toBe(statusDay.from.toISOString());
			expect(await readGamasDashboard(tx, context, { ...today, incident: 'SYN-TODAY-OLD' })).toMatchObject({ total: 1 });
			expect(await readGamasDashboard(tx, context, active)).toMatchObject({ total: 7 });
			expect(await readGamasDashboard(tx, context, { ...today, view: 'history', incident: 'SYN-TODAY-CLOSED' })).toMatchObject({ total: 1 });
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	} finally {
		await client.close();
	}
});
