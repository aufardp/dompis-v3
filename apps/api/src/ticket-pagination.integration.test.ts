import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { Elysia } from 'elysia';
import { eq } from 'drizzle-orm';
import { createSession, database, listSemestaExportRows, schema } from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createReportRoutes } from './reports';
import { getJakartaDayBounds } from './ticket-time';
import { createTicketRoutes, TICKET_READ_PERMISSION } from './tickets';

getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
if (!database) throw new Error('ticket_pagination_test_database_not_configured');
const db = database;

class RollbackPaginationFixture extends Error {}

function firstRow<T>(rows: readonly T[], label: string): T {
	const row = rows[0];
	if (!row) throw new Error(`synthetic_${label}_insert_missing`);
	return row;
}

test('Ticket Management pagination covers every bucket and replays pages 3 → 2 → 1 exactly', async () => {
	const token = randomBytes(32).toString('base64url');
	const cursorSecret = randomBytes(32);
	try {
		await db.transaction(async (tx) => {
			const suffix = crypto.randomUUID().replaceAll('-', '').toUpperCase();
			const role = firstRow(await tx.insert(schema.roles).values({
				code: `pagination-${suffix}`,
				name: 'Synthetic pagination role'
			}).returning({ id: schema.roles.id }), 'role');
			const [permission] = await tx.select({ id: schema.permissions.id })
				.from(schema.permissions)
				.where(eq(schema.permissions.code, TICKET_READ_PERMISSION))
				.limit(1);
			if (!permission) throw new Error('ticket_read_permission_seed_missing');
			await tx.insert(schema.rolePermissions).values({ roleId: role.id, permissionId: permission.id });
			const user = firstRow(await tx.insert(schema.users).values({
				username: `pagination-${suffix.toLowerCase()}`,
				displayName: 'Synthetic pagination user',
				passwordHash: 'synthetic-not-used',
				roleId: role.id,
				globalScope: true
			}).returning({ id: schema.users.id }), 'user');
			await createSession(tx, user.id, hashSessionToken(token), new Date(Date.now() + 60 * 60 * 1000));

			const area = firstRow(await tx.insert(schema.areas).values({
				code: `PAG-A-${suffix}`, name: 'Synthetic pagination area'
			}).returning({ id: schema.areas.id }), 'area');
			const region = firstRow(await tx.insert(schema.regions).values({
				areaId: area.id, code: `PAG-R-${suffix}`, name: 'Synthetic pagination region'
			}).returning({ id: schema.regions.id }), 'region');
			const branch = firstRow(await tx.insert(schema.branches).values({
				regionId: region.id, code: `PAG-B-${suffix}`, name: 'Synthetic pagination branch'
			}).returning({ id: schema.branches.id }), 'branch');
			const serviceArea = firstRow(await tx.insert(schema.serviceAreas).values({
				branchId: branch.id, code: `PAG-SA-${suffix}`, name: 'Synthetic pagination service area'
			}).returning({ id: schema.serviceAreas.id }), 'service_area');
			const workzone = firstRow(await tx.insert(schema.workzones).values({
				serviceAreaId: serviceArea.id, code: `PAG-WZ-${suffix}`, name: 'Synthetic pagination workzone'
			}).returning({ id: schema.workzones.id, code: schema.workzones.code }), 'workzone');

			const buckets = [
				'kpi_customer', 'kpi_proactive', 'non_kpi_unspec', 'non_technical', 'sqm_update', 'obsolete', 'unknown', 'gamas'
			] as const;
			const { from, before } = getJakartaDayBounds(new Date());
			const statusDate = (instant: Date) => new Date(instant.getTime() + 25_200_000).toISOString().slice(0, 10);
			const today = statusDate(from);
			const tomorrow = statusDate(before);
			const statusTimes = [
				new Date(from.getTime() - 1), from, new Date(before.getTime() - 1),
				before, new Date(from.getTime() + 1_000), new Date(before.getTime() + 86_400_000), null
			];
			const rows = buckets.flatMap((operationalBucket, bucketIndex) =>
				Array.from({ length: 7 }, (_, rowIndex) => ({
					incident: `PAG-${operationalBucket}-${rowIndex}-${suffix}`.toUpperCase(),
					workzoneId: workzone.id,
					sourceWorkzone: workzone.code,
					status: 'OPEN',
					lifecycle: 'open' as const,
					dataOrigin: 'legacy' as const,
					migratedAt: new Date(),
					reportedAt: rowIndex === 6 ? null : new Date(Date.UTC(2026, 11, rowIndex === 4 ? 3 : 1, 0, bucketIndex, rowIndex)),
					statusAt: statusTimes[rowIndex] ?? null,
					bookingAt: rowIndex % 3 === 0 ? new Date(Date.UTC(2026, 11, 1, 1, bucketIndex, rowIndex)) : null,
					operationalBucket,
					kpiSeg: operationalBucket === 'kpi_customer' && rowIndex % 2 === 0 ? 'b2c' as const : 'unknown' as const,
					ruleVersion: 'pagination-integration-test'
				}))
			);
			await tx.insert(schema.tickets).values(rows);

			const headers = { cookie: `__Host-dompis_session=${token}` };
			const invalidCursorParameters = new URLSearchParams({ population: 'open', cursor: 'invalid-cursor' });
			const invalidCursorResponse = await new Elysia().use(createTicketRoutes(tx, cursorSecret)).handle(new Request(
				`http://localhost/tickets?${invalidCursorParameters.toString()}`, { headers }
			));
			expect(invalidCursorResponse.status).toBe(400);
			expect(await invalidCursorResponse.json()).toMatchObject({ error: 'invalid_cursor' });

			for (const bucket of buckets) {
				const filters = new URLSearchParams({ population: 'open', lifecycle: 'open', bucket });
				const overviewResponse = await new Elysia().use(createTicketRoutes(tx, cursorSecret)).handle(new Request(
					`http://localhost/tickets/overview?${filters.toString()}`, { headers }
				));
				expect(overviewResponse.status).toBe(200);
				const overview = await overviewResponse.json() as { total: number; buckets: Record<string, number> };
				const restricted = bucket === 'gamas' || bucket === 'kpi_customer';
				expect(overview.total).toBe(restricted ? 3 : 7);
				expect(overview.buckets[bucket]).toBe(restricted ? 3 : 7);

				const pages: string[][] = [];
				const cursors: Array<string | null> = [];
				let cursor: string | null = null;
				for (let pageIndex = 0; pageIndex < 10; pageIndex += 1) {
					const parameters = new URLSearchParams(filters);
					parameters.set('limit', '2');
					if (cursor) parameters.set('cursor', cursor);
					// A new route instance per request simulates API process replacement.
					const response = await new Elysia().use(createTicketRoutes(tx, cursorSecret)).handle(new Request(
						`http://localhost/tickets?${parameters.toString()}`, { headers }
					));
					expect(response.status).toBe(200);
					const page = await response.json() as {
						items: Array<{ incident: string; operationalBucket: string }>;
						nextCursor: string | null;
					};
					expect(page.items.length).toBeGreaterThan(0);
					expect(page.items.every((item) => item.operationalBucket === bucket)).toBe(true);
					pages.push(page.items.map((item) => item.incident));
					cursors.push(cursor);
					cursor = page.nextCursor;
					if (!cursor) break;
				}

				const traversed = pages.flat();
				expect(pages.map((page) => page.length)).toEqual(restricted ? [2, 1] : [2, 2, 2, 1]);
				expect(traversed).toHaveLength(overview.total);
				expect(new Set(traversed).size).toBe(overview.total);
				expect(cursor).toBeNull();

				// The UI's previous-page stack reuses the cursor that started each page.
				for (const pageIndex of restricted ? [1, 0] : [2, 1, 0]) {
					const parameters = new URLSearchParams(filters);
					parameters.set('limit', '2');
					const priorCursor = cursors[pageIndex];
					const expectedPage = pages[pageIndex];
					if (!expectedPage) throw new Error('synthetic_ticket_page_missing');
					if (priorCursor) parameters.set('cursor', priorCursor);
					const response = await new Elysia().use(createTicketRoutes(tx, cursorSecret)).handle(new Request(
						`http://localhost/tickets?${parameters.toString()}`, { headers }
					));
					expect(response.status).toBe(200);
					const replay = await response.json() as { items: Array<{ incident: string }> };
					expect(replay.items.map((item) => item.incident)).toEqual(expectedPage);
				}
			}

			const dateApp = new Elysia().use(createTicketRoutes(tx, cursorSecret)).use(createReportRoutes(tx, cursorSecret));
			const requestDate = (path: string, parameters: URLSearchParams) => dateApp.handle(new Request(
				`http://localhost${path}?${parameters}`, { headers }
			));
			const statusFilters = new URLSearchParams({ bucket: 'kpi_customer', statusDateFrom: today, statusDateTo: today });
			const expectedIncidents = [1, 2, 4].map(rowIndex => `PAG-KPI_CUSTOMER-${rowIndex}-${suffix}`);
			const listFilters = new URLSearchParams(statusFilters);
			listFilters.set('population', 'open');
			const semestaFilters = new URLSearchParams(statusFilters);
			semestaFilters.set('period', 'all');

			for (const [listPath, summaryPath, filters] of [
				['/tickets', '/tickets/overview', listFilters],
				['/reports/semesta/tickets', '/reports/semesta', semestaFilters]
			] as const) {
				const filtered = await requestDate(listPath, filters);
				expect(filtered.status).toBe(200);
				const filteredPage = await filtered.json() as { items: Array<{ incident: string }> };
				expect(filteredPage.items.map(item => item.incident).sort()).toEqual([...expectedIncidents].sort());
				const summary = await requestDate(summaryPath, filters);
				expect(summary.status).toBe(200);
				expect(await summary.json()).toMatchObject({ total: 3 });

				const paginated = new URLSearchParams(filters);
				paginated.set('limit', '1');
				const first = await requestDate(listPath, paginated);
				const { nextCursor } = await first.json() as { nextCursor: string | null };
				expect(nextCursor).toBeString();
				paginated.set('statusDateTo', tomorrow);
				paginated.set('cursor', nextCursor!);
				const invalidated = await requestDate(listPath, paginated);
				expect(invalidated.status).toBe(400);
				expect(await invalidated.json()).toMatchObject({ error: 'invalid_cursor' });

				const incomplete = new URLSearchParams(filters);
				incomplete.delete('statusDateTo');
				expect((await requestDate(listPath, incomplete)).status).toBe(400);
				incomplete.set('statusDateTo', statusDate(new Date(from.getTime() - 1)));
				expect((await requestDate(summaryPath, incomplete)).status).toBe(400);
			}

			const combinedFilters = new URLSearchParams(listFilters);
			combinedFilters.set('reportedDateFrom', '2026-12-01');
			combinedFilters.set('reportedDateTo', '2026-12-01');
			const combined = await requestDate('/tickets', combinedFilters);
			expect(combined.status).toBe(200);
			const combinedPage = await combined.json() as { items: Array<{ incident: string }> };
			expect(combinedPage.items.map(item => item.incident).sort()).toEqual(expectedIncidents.slice(0, 2).sort());

			const historic = new URLSearchParams(listFilters);
			const yesterday = statusDate(new Date(from.getTime() - 1));
			historic.set('statusDateFrom', yesterday);
			historic.set('statusDateTo', yesterday);
			const historicList = await requestDate('/tickets', historic);
			expect(await historicList.json()).toMatchObject({ items: [] });

			const rekap = await requestDate('/reports/rekap-workorder', new URLSearchParams());
			expect(rekap.status).toBe(200);
			expect(await rekap.json()).toMatchObject({ summary: { total: 48 } });
			const detail = await requestDate('/reports/detail-wo-hi', new URLSearchParams());
			expect(detail.status).toBe(200);
			expect(await detail.json()).toMatchObject({ total: 48 });
			const exportRows = await listSemestaExportRows(tx, {
				userId: user.id, globalScope: true, permissions: new Set([TICKET_READ_PERMISSION])
			}, {
				population: 'current', operationalStatusDay: { from, before },
				resolvedAtFrom: from, resolvedAtBefore: before
			}, undefined, 100);
			expect(exportRows).toHaveLength(48);
			expect(exportRows.filter(row => row.bucket === 'kpi_customer').map(row => row.incident).sort())
				.toEqual([...expectedIncidents].sort());
			const drilldown = await requestDate('/reports/rekap-workorder/drilldown',
				new URLSearchParams({ workzoneId: workzone.id, bucket: 'kpi_customer', lifecycle: 'open' }));
			expect(drilldown.status).toBe(200);
			const drilldownBody = await drilldown.json() as { total: number; items: Array<{ incident: string }> };
			expect(drilldownBody.total).toBe(3);
			expect(drilldownBody.items.map(item => item.incident).sort()).toEqual([...expectedIncidents].sort());

			const csv = await requestDate('/reports/semesta.csv', semestaFilters);
			expect(csv.status).toBe(200);
			const csvText = await csv.text();
			for (const incident of expectedIncidents) expect(csvText).toContain(incident);
			expect(csvText).not.toContain(`PAG-KPI_CUSTOMER-3-${suffix}`);

			const closedIncident = `PAG-CLOSED-${suffix}`;
			await tx.insert(schema.tickets).values({
				incident: closedIncident, workzoneId: workzone.id, status: 'CLOSED', lifecycle: 'closed',
				dataOrigin: 'legacy', migratedAt: new Date(), operationalBucket: 'kpi_customer', kpiSeg: 'b2c',
				customerType: 'HVC_DIAMOND', jenisTiket2: 'HVC', ruleVersion: 'pagination-integration-test', statusAt: from,
				reportedAt: new Date('2026-11-27T03:00:00Z'), resolvedAt: new Date('2026-11-27T05:00:00Z')
			});
			const closedList = await new Elysia().use(createTicketRoutes(tx, cursorSecret)).handle(new Request(
				'http://localhost/tickets?population=all&lifecycle=closed', { headers }));
			expect(closedList.status).toBe(200);
			const countdownResult = { incident: closedIncident, priorityCountdownState: 'safe', priorityCountdownNearThresholdMilliseconds: null };
			expect(await closedList.json()).toMatchObject({ items: [countdownResult] });
			const closedDetail = await new Elysia().use(createTicketRoutes(tx, cursorSecret)).handle(new Request(
				`http://localhost/tickets/${closedIncident}`, { headers }));
			expect(closedDetail.status).toBe(200);
			expect(await closedDetail.json()).toMatchObject(countdownResult);

			throw new RollbackPaginationFixture('rollback_synthetic_ticket_pagination_fixtures');
		});
	} catch (error) {
		if (!(error instanceof RollbackPaginationFixture)) throw error;
	}
});
