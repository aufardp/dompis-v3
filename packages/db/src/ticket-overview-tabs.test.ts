import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { drizzle } from 'drizzle-orm/bun-sql';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';
import { getTicketOverview, listTickets } from './tickets';
import type { AuthorizationContext } from './authorization';
import * as schema from './schema';

test('validation overview count stays cross-lifecycle while segment totals keep the selected population', async () => {
	const client = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const db = drizzle({ client, schema });
	const rollback = new Error('rollback_synthetic_ticket_overview_tabs');
	try {
		await db.transaction(async (tx) => {
			const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
			const [area] = await tx.insert(schema.areas).values({ code: `SYN-A-${suffix}`, name: 'Synthetic' }).returning();
			const [region] = await tx.insert(schema.regions).values({ areaId: area!.id, code: `SYN-R-${suffix}`, name: 'Synthetic' }).returning();
			const [branch] = await tx.insert(schema.branches).values({ regionId: region!.id, code: `SYN-B-${suffix}`, name: 'Synthetic' }).returning();
			const [serviceArea] = await tx.insert(schema.serviceAreas).values({ branchId: branch!.id, code: `SYN-SA-${suffix}`, name: 'Synthetic' }).returning();
			const [workzone] = await tx.insert(schema.workzones).values({ serviceAreaId: serviceArea!.id, code: `SYN-WZ-${suffix}`, name: 'Synthetic' }).returning();
			const context: AuthorizationContext = {
				userId: crypto.randomUUID(), username: 'synthetic', displayName: 'Synthetic', globalScope: true,
				scopeVersion: 1, mustChangePassword: false, permissions: new Set(['tickets.read'])
			};
			const common = {
				workzoneId: workzone!.id, dataOrigin: 'legacy', migratedAt: new Date(),
				operationalBucket: 'kpi_customer', ruleVersion: 'synthetic'
			} as const;
			await tx.insert(schema.tickets).values([
				{ ...common, incident: `SYN-BASE-${suffix}`, status: 'BACKEND', lifecycle: 'open', kpiSeg: 'b2c' },
				{ ...common, incident: `SYN-VALID-CURRENT-${suffix}`, status: 'BACKEND', lifecycle: 'open', kpiSeg: 'b2b', needsValidation: true },
				{ ...common, incident: `SYN-VALID-HISTORY-${suffix}`, status: 'BACKEND', lifecycle: 'closed', kpiSeg: 'b2b',
					closedAt: new Date('2026-12-01T00:00:00Z'), needsValidation: true }
			]);
			const filters = {
				population: 'current', needsValidation: true,
				resolvedAtFrom: new Date('2026-12-08T17:00:00Z'), resolvedAtBefore: new Date('2026-12-09T17:00:00Z')
			} as const;
			const overview = await getTicketOverview(tx, context, filters);
			expect(overview.total).toBe(2);
			expect(overview.kpiSeg).toMatchObject({ b2c: 1, b2b: 1 });
			expect(overview.needsValidation).toBe(2);
			const validationTickets = await listTickets(tx, context, { ...filters, population: 'all' }, 10);
			expect(validationTickets).toHaveLength(2);
			expect(validationTickets.some(({ incident }) => incident === `SYN-VALID-HISTORY-${suffix}`)).toBe(true);
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	} finally {
		await client.close();
	}
});
