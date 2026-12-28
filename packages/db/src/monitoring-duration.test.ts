import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { drizzle } from 'drizzle-orm/bun-sql';
import { readDurationMatrix, readDurationTickets } from './monitoring-duration';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';
import * as schema from './schema';

test('duration totals and drilldown share open-ticket, bucket, scope and GAMAS rules', async () => {
	const client = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const db = drizzle({ client, schema });
	const rollback = new Error('rollback_fixture');
	try {
		await db.transaction(async tx => {
			const [area] = await tx.insert(schema.areas).values({ code: 'DUR-A', name: 'Area' }).returning();
			const [region] = await tx.insert(schema.regions).values({ areaId: area!.id, code: 'DUR-R', name: 'Region' }).returning();
			const [branch] = await tx.insert(schema.branches).values({ regionId: region!.id, code: 'DUR-B', name: 'Branch' }).returning();
			const [sa] = await tx.insert(schema.serviceAreas).values({ branchId: branch!.id, code: 'DUR-SA', name: 'Service Area' }).returning();
			const [allowed, denied] = await tx.insert(schema.workzones).values([
				{ serviceAreaId: sa!.id, code: 'DUR-YES', name: 'Visible' }, { serviceAreaId: sa!.id, code: 'DUR-NO', name: 'Hidden' }
			]).returning();
			const [role] = await tx.insert(schema.roles).values({ code: 'synthetic-duration', name: 'Synthetic' }).returning();
			const [user] = await tx.insert(schema.users).values({ roleId: role!.id, username: 'duration-fixture',
				displayName: 'Synthetic', passwordHash: 'synthetic' }).returning();
			await tx.insert(schema.userScopes).values({ userId: user!.id, workzoneId: allowed!.id });
			const context = { userId: user!.id, globalScope: false, permissions: new Set(['tickets.read']) };
			const asOf = new Date('2026-12-28T02:00:00Z');
			const hoursAgo = (hours: number) => new Date(asOf.getTime() - hours * 3600_000);
			const row = { dataOrigin: 'legacy', migratedAt: asOf, lifecycle: 'open', status: 'BACKEND', kpiSeg: 'unknown',
				operationalBucket: 'kpi_customer', ruleVersion: 'synthetic', workzoneId: allowed!.id, reportedAt: hoursAgo(3) } as const;
			await tx.insert(schema.tickets).values([
				{ ...row, incident: 'DUR-3', statusAt: new Date('2026-12-27T17:00:00Z'), gamasIncident: '  dur-parent ',
					ownerGroup: 'Synthetic Owner', jenisTiket1: 'Reguler', jenisTiket2: 'REG' },
				{ ...row, incident: 'DUR-6', gamasIncident: 'NULL', reportedAt: hoursAgo(6) },
				{ ...row, incident: 'DUR-12', reportedAt: hoursAgo(12), summary: 'GAMAS' },
				{ ...row, incident: 'DUR-24', reportedAt: hoursAgo(24) },
				{ ...row, incident: 'DUR-36', reportedAt: hoursAgo(36) },
				{ ...row, incident: 'DUR-37', reportedAt: hoursAgo(37) },
				{ ...row, incident: 'DUR-MISSING', reportedAt: null },
				{ ...row, incident: 'DUR-CLOSED', status: 'CLOSED', lifecycle: 'closed' },
				{ ...row, incident: 'DUR-DENIED', workzoneId: denied!.id },
				{ ...row, incident: 'DUR-PR', operationalBucket: 'kpi_proactive', gamasIncident: 'DUR-PR' },
				{ ...row, incident: 'DUR-UN', operationalBucket: 'non_kpi_unspec' },
				{ ...row, incident: 'DUR-GAMAS-TODAY', operationalBucket: 'gamas', statusAt: asOf },
				{ ...row, incident: 'DUR-GAMAS-BEFORE', operationalBucket: 'gamas', statusAt: new Date('2026-12-27T16:59:59.999Z') },
				{ ...row, incident: 'DUR-GAMAS-END', operationalBucket: 'gamas', statusAt: new Date('2026-12-28T17:00:00Z') }
			]);
			const rows = await readDurationMatrix(tx, context, 'kpi_customer', asOf);
			expect(rows.map(({ band, gamas, count }) => [band, gamas, count])).toEqual([
				[0, true, 1], [1, false, 1], [2, false, 1], [3, false, 1], [4, false, 1], [5, false, 1], [6, false, 1]
			]);
			expect(new Set(rows.map(({ workzoneId }) => workzoneId))).toEqual(new Set([allowed!.id]));
			const allZones = await readDurationMatrix(tx, { ...context, globalScope: true }, 'kpi_customer', asOf);
			expect(new Set(allZones.map(({ workzoneId }) => workzoneId))).toEqual(new Set([allowed!.id, denied!.id]));
			const regionDetail = await readDurationTickets(tx, context, 'kpi_customer', asOf, {
				scopeLevel: 'region', scopeId: region!.id, band: 0, gamas: true
			});
			expect(regionDetail).toMatchObject({ items: [{
				incident: 'DUR-3', workzone: 'Visible', serviceArea: 'Service Area', branch: 'Branch',
				status: 'BACKEND', ownerGroup: 'Synthetic Owner', jenisTiket1: 'Reguler', jenisTiket2: 'REG', gamas: true
			}], next: null });
			expect(new Date(regionDetail.items[0]!.statusAt!).toISOString()).toBe('2026-12-27T17:00:00.000Z');
			expect(await readDurationTickets(tx, context, 'kpi_customer', asOf, {
				scopeLevel: 'workzone', scopeId: allowed!.id, band: 0, gamas: true
			})).toMatchObject({ items: [{ incident: 'DUR-3' }], next: null });
			expect(await readDurationTickets(tx, context, 'kpi_customer', asOf, {
				scopeLevel: 'workzone', scopeId: denied!.id
			})).toEqual({ items: [], next: null });
			for (const bucket of ['kpi_proactive', 'non_kpi_unspec'] as const) {
				const group = await readDurationMatrix(tx, context, bucket, asOf);
				expect(group).toHaveLength(1);
				expect(group[0]).toMatchObject({ band: 0, gamas: false, count: 1 });
			}
			expect(await readDurationTickets(tx, { ...context, permissions: new Set<string>() }, 'kpi_customer', asOf, {})).toEqual({ items: [], next: null });
			const operationalStatusDay = { from: new Date('2026-12-27T17:00:00Z'), before: new Date('2026-12-28T17:00:00Z') };
			for (const [bucket, incident] of [['kpi_customer', 'DUR-3'], ['gamas', 'DUR-GAMAS-TODAY'],
				['kpi_proactive', 'DUR-PR'], ['non_kpi_unspec', 'DUR-UN']] as const) {
				const matrix = await readDurationMatrix(tx, context, bucket, asOf, operationalStatusDay);
				expect(matrix.reduce((total, row) => total + row.count, 0)).toBe(1);
				const listed = await readDurationTickets(tx, context, bucket, asOf, { operationalStatusDay });
				expect(listed.items.map(ticket => ticket.incident)).toEqual([incident]);
			}
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	} finally {
		await client.close();
	}
});
