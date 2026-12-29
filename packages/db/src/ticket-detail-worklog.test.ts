import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sql';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';
import { findTicketDetail, listTickets } from './tickets';
import type { AuthorizationContext } from './authorization';
import * as schema from './schema';

test('work log is returned in scoped detail and only in the scoped validation list', async () => {
	const client = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const db = drizzle({ client, schema });
	const rollback = new Error('rollback_synthetic_ticket_detail_worklog');
	try {
		await db.transaction(async (tx) => {
			const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
			const [area] = await tx.insert(schema.areas).values({ code: `SYN-A-${suffix}`, name: 'Synthetic' }).returning();
			const [region] = await tx.insert(schema.regions).values({ areaId: area!.id, code: `SYN-R-${suffix}`, name: 'Synthetic' }).returning();
			const [branch] = await tx.insert(schema.branches).values({ regionId: region!.id, code: `SYN-B-${suffix}`, name: 'Synthetic' }).returning();
			const [serviceArea] = await tx.insert(schema.serviceAreas).values({ branchId: branch!.id, code: `SYN-SA-${suffix}`, name: 'Synthetic' }).returning();
			const [workzone] = await tx.insert(schema.workzones).values({ serviceAreaId: serviceArea!.id, code: `SYN-WZ-${suffix}`, name: 'Synthetic' }).returning();
			const [role] = await tx.insert(schema.roles).values({ code: `synthetic-${suffix.toLowerCase()}`, name: 'Synthetic' }).returning();
			const technicianId = `tech-${suffix.toLowerCase()}`;
			const [user] = await tx.insert(schema.users).values({
				roleId: role!.id, username: technicianId, displayName: 'Synthetic technician', passwordHash: 'synthetic'
			}).returning();
			await tx.insert(schema.userScopes).values({ userId: user!.id, workzoneId: workzone!.id });
			const incident = `SYN-WORKLOG-${suffix}`;
			const worklog = 'Synthetic restricted work log for detail test';
			await tx.insert(schema.tickets).values({
				incident, status: 'BACKEND', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(), workzoneId: workzone!.id,
				operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'synthetic', lastUpdatedWorkLog: worklog,
				needsValidation: true, assignTo: ` ${technicianId} `,
				summary: 'Synthetic detail summary', sourceTicket: 'PROACTIVE', ownerGroup: 'Synthetic group',
				displayDetails: sql`${JSON.stringify({
					incidentDomain: 'Synthetic domain', deviceName: 'Synthetic device', rkInformation: null, tknode: null,
					impactedSite: null, tscResult: 'Synthetic TSC', tscResultCategory: null, sccResult: null,
					rca: null, rootCause: null, ctsCause: null, ctsResolution: null, solutionDescription: null,
					mycxResult: null, serviceCategory: null, serviceImpactGamas: null, workingHour: null,
					slgNcx: null, datek: null, dcType: null, oltHostname: null, gaul: null, tselTopPriority: 'LOW'
				})}::text::jsonb`
			});
			const context: AuthorizationContext = {
				userId: user!.id, username: user!.username, displayName: user!.displayName,
				globalScope: false, scopeVersion: 1, mustChangePassword: false, permissions: new Set(['tickets.read'])
			};

			const detail = await findTicketDetail(tx, context, incident);
			expect(detail?.lastUpdatedWorkLog).toBe(worklog);
			expect(detail).toMatchObject({ summary: 'Synthetic detail summary', sourceTicket: 'PROACTIVE', ownerGroup: 'Synthetic group' });
			expect(detail?.displayDetails).toMatchObject({ incidentDomain: 'Synthetic domain', deviceName: 'Synthetic device' });
			expect(Object.hasOwn(detail?.displayDetails ?? {}, 'customerName')).toBe(false);
			expect(Object.hasOwn(detail?.displayDetails ?? {}, 'tselTopPriority')).toBe(false);
			const list = await listTickets(tx, context, { population: 'all' }, 10);
			const listRow = list.find((row) => row.incident === incident);
			expect(listRow).toBeDefined();
			expect(Object.hasOwn(listRow ?? {}, 'lastUpdatedWorkLog')).toBe(false);
			const validationList = await listTickets(tx, context, { population: 'all', needsValidation: true }, 10);
			const validationRow = validationList.find((row) => row.incident === incident);
			expect(validationRow?.lastUpdatedWorkLog).toBe(worklog);
			const technicianList = await listTickets(tx, context, { population: 'all' }, 10, undefined, { includeTechnician: true });
			const technicianRow = technicianList.find((row) => row.incident === incident);
			expect(technicianRow?.assignTo).toBe(` ${technicianId} `);
			expect(technicianRow?.technicianName).toBe('Synthetic technician');
			const unrecognized = await tx.insert(schema.tickets).values({
				incident: `${incident}-UNKNOWN`, status: 'BACKEND', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(),
				workzoneId: workzone!.id, operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'synthetic', assignTo: ' 0099999999 '
			}).returning();
			expect(unrecognized).toHaveLength(1);
			const unrecognizedRow = technicianList.find((row) => row.incident === `${incident}-UNKNOWN`);
			expect(unrecognizedRow).toBeUndefined();
			const withUnknown = await listTickets(tx, context, { population: 'all' }, 10, undefined, { includeTechnician: true });
			const unknownRow = withUnknown.find((row) => row.incident === `${incident}-UNKNOWN`);
			expect(unknownRow?.assignTo).toBe(' 0099999999 ');
			expect(unknownRow?.technicianName).toBeNull();
			expect(await findTicketDetail(tx, {
				...context, userId: crypto.randomUUID()
			}, incident)).toBeUndefined();
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	} finally {
		await client.close();
	}
});
