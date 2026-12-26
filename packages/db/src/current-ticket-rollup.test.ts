import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { drizzle } from 'drizzle-orm/bun-sql';
import { eq, sql } from 'drizzle-orm';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';
import { getCurrentTicketRollupOverview, getTicketOverview, listTickets, selectCurrentTicketFirstPageKeys, type TicketListFilters } from './tickets';
import { getCurrentWorkorderMatrixRows, getWorkorderMatrix } from './reports';
import type { AuthorizationContext } from './authorization';
import * as schema from './schema';

test('current rollup agrees with raw overview across readiness and hierarchy scope', async () => {
	const client = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const db = drizzle({ client, schema });
	const rollback = new Error('rollback_synthetic_current_rollup');
	try {
		await db.transaction(async (tx) => {
			const suffix = crypto.randomUUID().slice(0, 8);
			const [area] = await tx.insert(schema.areas).values({ code: 'SYN-A-' + suffix, name: 'Synthetic' }).returning();
			const [region] = await tx.insert(schema.regions).values({ areaId: area!.id, code: 'SYN-R-' + suffix, name: 'Synthetic' }).returning();
			const [branch] = await tx.insert(schema.branches).values({ regionId: region!.id, code: 'SYN-B-' + suffix, name: 'Synthetic' }).returning();
			const [service] = await tx.insert(schema.serviceAreas).values({ branchId: branch!.id, code: 'SYN-S-' + suffix, name: 'Synthetic' }).returning();
			const [allowed, denied] = await tx.insert(schema.workzones).values([
				{ serviceAreaId: service!.id, code: 'SYN-W1-' + suffix, name: 'Synthetic' },
				{ serviceAreaId: service!.id, code: 'SYN-W2-' + suffix, name: 'Synthetic' }
			]).returning();
			const [role] = await tx.insert(schema.roles).values({ code: 'synthetic-' + suffix, name: 'Synthetic' }).returning();
			const [user] = await tx.insert(schema.users).values({
				roleId: role!.id, username: 'synthetic-' + suffix, displayName: 'Synthetic', passwordHash: 'synthetic',
			}).returning();
			await tx.insert(schema.userScopes).values({ userId: user!.id, workzoneId: allowed!.id });
			const context: AuthorizationContext = {
				userId: user!.id, username: user!.username, displayName: user!.displayName, scopeVersion: 1,
				globalScope: false, mustChangePassword: false, permissions: new Set(['tickets.read'])
			};
			const filters = {
				population: 'current', resolvedAtFrom: new Date('2026-12-07T17:00:00Z'),
				resolvedAtBefore: new Date('2026-12-08T17:00:00Z')
			} satisfies TicketListFilters;
			const fixture = {
				status: 'BACKEND', lifecycle: 'open', workzoneId: allowed!.id, dataOrigin: 'legacy',
				migratedAt: new Date(), operationalBucket: 'kpi_customer', kpiSeg: 'b2c', ruleVersion: 'synthetic'
			} as const;
			await tx.insert(schema.tickets).values([
				{ ...fixture, incident: 'SYN-OPEN-' + suffix.toUpperCase(), flaggingManja: 'SYN', operationalBucket: 'gamas' },
				{ ...fixture, incident: 'SYN-TODAY-' + suffix.toUpperCase(), status: 'CLOSED', lifecycle: 'closed', resolvedAt: filters.resolvedAtFrom },
				{ ...fixture, incident: 'SYN-TOMORROW-' + suffix.toUpperCase(), status: 'CLOSED', lifecycle: 'closed', resolvedAt: filters.resolvedAtBefore },
				{ ...fixture, incident: 'SYN-DENIED-' + suffix.toUpperCase(), workzoneId: denied!.id }
			]);
			const { needsValidation, ...expected } = await getTicketOverview(tx, context, filters);
			expect(needsValidation).toBe(0);
			expect(expected).toMatchObject({ total: 2, lifecycle: { open: 1, closed: 1 }, buckets: { gamas: 1 }, flagOverlays: { manja: 1 } });
			expect(await getCurrentTicketRollupOverview(tx, context, filters)).toEqual(expected);
			await tx.execute(sql`SELECT rebuild_ticket_workzone_rollups()`);
			expect(await getCurrentTicketRollupOverview(tx, context, filters)).toEqual(expected);
			const matrix = await getWorkorderMatrix(tx, context, filters);
			expect(matrix.rows.map(({ count }) => count)).toEqual([1, 1]);
			expect(await getCurrentWorkorderMatrixRows(tx, context, filters)).toEqual(matrix.rows);
			const page = await listTickets(tx, context, filters, 10);
			const keys = await tx.execute<{ id: string }>(selectCurrentTicketFirstPageKeys(context, filters, 10)!);
			expect(keys.map(({ id }) => id)).toEqual(page.map(({ id }) => id));
			expect(await getCurrentTicketRollupOverview(tx, context, { ...filters, workzoneId: denied!.id }))
				.toMatchObject({ total: 0 });
			expect(await getCurrentTicketRollupOverview(tx, { ...context, globalScope: true, permissions: new Set() }, filters))
				.toMatchObject({ total: 0 });
			expect(await getCurrentTicketRollupOverview(tx, context, { ...filters, status: 'CLOSED' })).toBeUndefined();
			await tx.execute(sql`INSERT INTO tickets(incident, workzone_id, status, lifecycle, data_origin, migrated_at,
				booking_at, operational_bucket, kpi_seg, rule_version)
				SELECT ${'SYN-PREFIX-' + suffix.toUpperCase() + '-'} || n, ${denied!.id}::uuid, 'BACKEND', 'open',
				'legacy', now(), now(), 'kpi_customer', 'b2c', 'synthetic' FROM generate_series(1, 1024) n`);
			const scopedKeys = await tx.execute<{ id: string }>(selectCurrentTicketFirstPageKeys(context, filters, 1)!);
			expect(scopedKeys.map(({ id }) => id)).toEqual(page.map(({ id }) => id));
			const narrowFilters = { ...filters, workzoneId: allowed!.id };
			const narrowKeys = await tx.execute<{ id: string }>(selectCurrentTicketFirstPageKeys(context, narrowFilters, 1)!);
			expect(narrowKeys.map(({ id }) => id)).toEqual(page.map(({ id }) => id));
			expect(await getCurrentTicketRollupOverview(tx, context, filters)).toEqual(expected);
			await tx.update(schema.serviceAreas).set({ active: false }).where(eq(schema.serviceAreas.id, service!.id));
			expect(await getCurrentTicketRollupOverview(tx, context, filters)).toMatchObject({ total: 0 });
			expect(await getCurrentTicketRollupOverview(tx, { ...context, globalScope: true }, filters)).toMatchObject({ total: 0 });
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	} finally {
		await client.close();
	}
});
