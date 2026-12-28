import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { Elysia } from 'elysia';
import { eq } from 'drizzle-orm';
import { createSession, database, schema } from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { createAuthRoutes, hashSessionToken } from './auth';
import { createPermissionGuard } from './permission-guard';
import { createTicketRoutes, TICKET_READ_PERMISSION } from './tickets';
import { createReportRoutes } from './reports';

getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
if (!database) throw new Error('auth_test_database_not_configured');
const db = database;

class RollbackFixture extends Error {}

function firstInserted<T>(rows: readonly T[], label: string): T {
	const row = rows[0];
	if (!row) throw new Error(`synthetic_${label}_insert_missing`);
	return row;
}

test('HTTP auth checks Origin, issues secure opaque cookies, and revokes sessions on logout', async () => {
	try {
		await db.transaction(async (tx) => {
			const suffix = crypto.randomUUID().replaceAll('-', '');
			const role = firstInserted(await tx.insert(schema.roles).values({
				code: `auth-test-${suffix}`,
				name: 'Synthetic authentication role'
			}).returning({ id: schema.roles.id }), 'role');
			const permissionCode = TICKET_READ_PERMISSION;
			const [permission] = await tx.select({ id: schema.permissions.id })
				.from(schema.permissions)
				.where(eq(schema.permissions.code, permissionCode))
				.limit(1);
			if (!permission) throw new Error('auth_test_ticket_read_permission_seed_missing');
			await tx.insert(schema.rolePermissions).values({ roleId: role.id, permissionId: permission.id });
			const user = firstInserted(await tx.insert(schema.users).values({
				username: `auth-${suffix}`,
				displayName: 'Synthetic auth user',
				passwordHash: await Bun.password.hash('synthetic-password', { algorithm: 'argon2id' }),
				roleId: role.id
			}).returning({ id: schema.users.id, username: schema.users.username }), 'user');
			const noPermissionRole = firstInserted(await tx.insert(schema.roles).values({
				code: `auth-test-no-ticket-read-${suffix}`,
				name: 'Synthetic no ticket read role'
			}).returning({ id: schema.roles.id }), 'no_permission_role');
			const noPermissionUser = firstInserted(await tx.insert(schema.users).values({
				username: `auth-no-ticket-read-${suffix}`,
				displayName: 'Synthetic user without ticket permission',
				passwordHash: 'synthetic-not-a-password-hash',
				roleId: noPermissionRole.id
			}).returning({ id: schema.users.id }), 'no_permission_user');
			const noPermissionToken = randomBytes(32).toString('base64url');
			await createSession(tx, noPermissionUser.id, hashSessionToken(noPermissionToken), new Date(Date.now() + 60 * 60 * 1000));
			const area = firstInserted(await tx.insert(schema.areas).values({
				code: `AREA-${suffix}`, name: 'Synthetic ticket area'
			}).returning({ id: schema.areas.id }), 'area');
			const region = firstInserted(await tx.insert(schema.regions).values({
				areaId: area.id, code: `REG-${suffix}`, name: 'Synthetic ticket region'
			}).returning({ id: schema.regions.id }), 'region');
			const branch = firstInserted(await tx.insert(schema.branches).values({
				regionId: region.id, code: `BR-${suffix}`, name: 'Synthetic ticket branch'
			}).returning({ id: schema.branches.id }), 'branch');
			const serviceArea = firstInserted(await tx.insert(schema.serviceAreas).values({
				branchId: branch.id, code: `SA-${suffix}`, name: 'Synthetic ticket service area'
			}).returning({ id: schema.serviceAreas.id }), 'service_area');
			const allowedWorkzoneCode = `WZ-A-${suffix}`;
			const allowedWorkzone = firstInserted(await tx.insert(schema.workzones).values({
				serviceAreaId: serviceArea.id, code: allowedWorkzoneCode, name: 'Synthetic allowed workzone'
			}).returning({ id: schema.workzones.id }), 'workzone');
			const deniedWorkzoneCode = `WZ-B-${suffix}`;
			const deniedWorkzone = firstInserted(await tx.insert(schema.workzones).values({
				serviceAreaId: serviceArea.id, code: deniedWorkzoneCode, name: 'Synthetic sibling workzone'
			}).returning({ id: schema.workzones.id }), 'workzone');
			await tx.insert(schema.userScopes).values({ userId: user.id, workzoneId: allowedWorkzone.id });
			const allowedIncident = `AUTH-ALLOWED-${suffix}`.toUpperCase();
			const olderIncident = `AUTH-OLDER-${suffix}`.toUpperCase();
			const unknownDateIncident = `AUTH-UNKNOWN-DATE-${suffix}`.toUpperCase();
			const deniedIncident = `AUTH-DENIED-${suffix}`.toUpperCase();
			await tx.insert(schema.tickets).values([
				{
					incident: allowedIncident, workzoneId: allowedWorkzone.id, sourceWorkzone: allowedWorkzoneCode,
					status: 'OPEN', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(),
					reportedAt: new Date('2026-11-26T10:00:00.123Z'),
					actualSolution: 'Synthetic repair completed',
					operationalBucket: 'kpi_customer', statusAt: new Date(), kpiSeg: 'unknown', ruleVersion: 'auth-test'
				},
				{
					incident: olderIncident, workzoneId: allowedWorkzone.id, sourceWorkzone: allowedWorkzoneCode,
					status: 'BACKEND', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(),
					serviceNo: `SYN-SERVICE-${suffix}`,
					customerSegment: 'DCS',
					customerType: 'HVC Diamond',
					jenisTiket1: 'Reguler',
					jenisTiket2: 'HVC',
					classificationFlag: `SYN-CLASS-${suffix}`,
					ownerGroup: `SYN-GROUP-${suffix}`,
					flaggingManja: 'YES',
					flaggingDatin: 'YES',
					lastUpdatedWorkLog: 'Tech Closed — synthetic test',
					validationReason: 'last_updated_work_log_contains_tech_closed', needsValidation: true,
					reportedAt: new Date('2026-11-26T10:00:00.122Z'),
					bookingAt: new Date('2026-11-25T21:00:00Z'),
					resolvedAt: new Date('2026-11-26T12:00:00Z'),
					operationalBucket: 'kpi_customer', statusAt: new Date(), kpiSeg: 'unknown', ruleVersion: 'auth-test'
				},
				{
					incident: unknownDateIncident, workzoneId: allowedWorkzone.id, sourceWorkzone: allowedWorkzoneCode,
					status: 'UNKNOWN', lifecycle: 'unknown', dataOrigin: 'legacy', migratedAt: new Date(),
					bookingAt: new Date('2026-11-27T10:00:00Z'),
					lastUpdatedWorkLog: 'Tech Closed — synthetic test',
					validationReason: 'last_updated_work_log_contains_tech_closed', needsValidation: true,
					operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'auth-test'
				},
				{
					incident: `AUTH-CLOSED-${suffix}`.toUpperCase(), workzoneId: allowedWorkzone.id, sourceWorkzone: allowedWorkzoneCode,
					status: 'FINALCHECK', lifecycle: 'closed', dataOrigin: 'legacy', migratedAt: new Date(),
					resolvedAt: new Date('2026-11-27T10:30:00Z'),
					closedAt: new Date('2026-11-27T11:00:00Z'),
					operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'auth-test'
				},
				{
					incident: deniedIncident, workzoneId: deniedWorkzone.id, sourceWorkzone: deniedWorkzoneCode,
					status: 'CLOSED', lifecycle: 'closed', dataOrigin: 'legacy', migratedAt: new Date(),
					closedAt: new Date('2026-11-27T12:00:00Z'),
					customerType: 'HVC_PLATINUM',
					operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'auth-test'
				}
			]);
			const openSyncRun = firstInserted(await tx.insert(schema.syncRuns).values({
				stream: 'open', status: 'partial', startedAt: new Date('2026-12-02T03:00:00Z'),
				finishedAt: new Date('2026-12-02T03:01:00Z'), rejected: 2n
			}).returning({ id: schema.syncRuns.id }), 'open_sync_run');
			await tx.insert(schema.syncRuns).values({
				stream: 'closed', status: 'succeeded', startedAt: new Date('2026-12-02T03:02:00Z'),
				finishedAt: new Date('2026-12-02T03:03:00Z')
			});
			await tx.insert(schema.syncQuarantine).values({
				runId: openSyncRun.id, reason: 'invalid_source_field', fingerprint: randomBytes(32)
			});
			const app = new Elysia().use(createAuthRoutes(tx, 'https://dompis.example.test'));
			const csrfResponse = await app.handle(new Request('http://localhost/auth/csrf'));
			expect(csrfResponse.status).toBe(200);
			const csrfToken = (await csrfResponse.json() as { csrfToken: string }).csrfToken;
			const csrfCookie = /__Host-dompis_csrf=([^;]+)/.exec(csrfResponse.headers.get('set-cookie') ?? '')?.[1];
			if (!csrfCookie) throw new Error('synthetic_csrf_cookie_missing');
			expect(csrfToken).toBe(csrfCookie);

			const badOrigin = await app.handle(new Request('http://localhost/auth/login', {
				method: 'POST',
				headers: {
					origin: 'https://attacker.example.test',
					'content-type': 'application/json',
					'x-csrf-token': csrfToken,
					cookie: `__Host-dompis_csrf=${csrfCookie}`
				},
				body: JSON.stringify({ username: user.username, password: 'synthetic-password' })
			}));
			expect(badOrigin.status).toBe(403);
			const badCsrf = await app.handle(new Request('http://localhost/auth/login', {
				method: 'POST',
				headers: {
					origin: 'https://dompis.example.test',
					'content-type': 'application/json',
					'x-csrf-token': `${csrfToken.slice(1)}x`,
					cookie: `__Host-dompis_csrf=${csrfCookie}`
				},
				body: JSON.stringify({ username: user.username, password: 'synthetic-password' })
			}));
			expect(badCsrf.status).toBe(403);

			const login = await app.handle(new Request('http://localhost/auth/login', {
				method: 'POST',
				headers: {
					origin: 'https://dompis.example.test',
					'content-type': 'application/json',
					'x-csrf-token': csrfToken,
					cookie: `__Host-dompis_csrf=${csrfCookie}`
				},
				body: JSON.stringify({ username: user.username.toUpperCase(), password: 'synthetic-password' })
			}));
			expect(login.status).toBe(200);
			const setCookie = login.headers.get('set-cookie') ?? '';
			expect(setCookie).toContain('Secure');
			expect(setCookie).toContain('HttpOnly');
			expect(setCookie).toContain('SameSite=Lax');
			const token = /__Host-dompis_session=([^;]+)/.exec(setCookie)?.[1];
			if (!token) throw new Error('synthetic_auth_cookie_missing');
			expect(token).not.toContain('=');

			const me = await app.handle(new Request('http://localhost/auth/me', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(me.status).toBe(200);
			expect(await me.json()).toMatchObject({ mustChangePassword: false });

			const unavailableDatabase = {
				select: () => { throw new Error('synthetic_database_connection_failure'); },
				execute: async () => { throw new Error('synthetic_database_connection_failure'); }
			} as unknown as typeof db;
			const outageApp = new Elysia()
				.onError(({ set }) => {
					set.status = 500;
					return { error: 'internal_error' };
				})
				.use(createAuthRoutes(unavailableDatabase, 'https://dompis.example.test'));
			const duringOutage = await outageApp.handle(new Request('http://localhost/auth/me', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(duringOutage.status).toBe(503);
			expect(await duringOutage.json()).toEqual({ error: 'authentication_unavailable' });
			expect(duringOutage.headers.get('set-cookie') ?? '').not.toContain('__Host-dompis_session=;');

			const failingQueryDatabase = {
				select: () => { throw new Error('synthetic_query_failure'); },
				execute: async () => []
			} as unknown as typeof db;
			const queryFailureApp = new Elysia()
				.onError(({ set }) => {
					set.status = 500;
					return { error: 'internal_error' };
				})
				.use(createAuthRoutes(failingQueryDatabase, 'https://dompis.example.test'));
			const queryFailure = await queryFailureApp.handle(new Request('http://localhost/auth/me', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(queryFailure.status).toBe(500);
			expect(await queryFailure.json()).toEqual({ error: 'internal_error' });

			const guardedApp = new Elysia()
				.use(createPermissionGuard(tx))
				.get('/protected', ({ authorization }) => ({ userId: authorization.userId }), {
					requirePermission: permissionCode
				})
				.get('/forbidden', () => ({ reachedHandler: true }), {
					requirePermission: 'permission.not.granted'
				});
			const unauthenticated = await guardedApp.handle(new Request('http://localhost/protected'));
			expect(unauthenticated.status).toBe(401);
			const authorized = await guardedApp.handle(new Request('http://localhost/protected', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(authorized.status).toBe(200);
			expect(authorized.headers.get('cache-control')).toBe('private, no-store');
			const missingPermission = await guardedApp.handle(new Request('http://localhost/forbidden', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(missingPermission.status).toBe(403);

			const ticketApp = new Elysia().use(createTicketRoutes(tx));
			const reportApp = new Elysia().use(createReportRoutes(tx));
			const unauthenticatedTicketList = await ticketApp.handle(new Request('http://localhost/tickets'));
			expect(unauthenticatedTicketList.status).toBe(401);
			const deniedTicketList = await ticketApp.handle(new Request('http://localhost/tickets', {
				headers: { cookie: `__Host-dompis_session=${noPermissionToken}` }
			}));
			expect(deniedTicketList.status).toBe(403);
			expect(deniedTicketList.headers.get('cache-control')).toBe('private, no-store');
			const semestaResponse = await reportApp.handle(new Request('http://localhost/reports/semesta?dateFrom=2026-11-26&dateTo=2026-11-26', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(semestaResponse.status).toBe(200);
			const semesta = await semestaResponse.json() as { total: number; kpiSeg: Record<string, number>; byType: Array<{ count: number }> };
			expect(semesta.total).toBe(2);
			expect(Object.values(semesta.kpiSeg).reduce((sum, count) => sum + count, 0)).toBe(semesta.total);
			expect(semesta.byType.reduce((sum, item) => sum + item.count, 0)).toBe(semesta.total);
			const rekapResponse = await reportApp.handle(new Request('http://localhost/reports/rekap-workorder', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(rekapResponse.status).toBe(200);
			const rekap = await rekapResponse.json() as { summary: { total: number }; rows: Array<{ count: number; workzoneId: string }> };
			expect(rekap.summary.total).toBe(2);
			expect(rekap.rows.every((row) => row.workzoneId === allowedWorkzone.id)).toBe(true);
			expect(rekap.rows.reduce((sum, row) => sum + row.count, 0)).toBe(rekap.summary.total);
			const semestaTicketsResponse = await reportApp.handle(new Request('http://localhost/reports/semesta/tickets?dateFrom=2026-11-26&dateTo=2026-11-26', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(semestaTicketsResponse.status).toBe(200);
			const semestaTickets = await semestaTicketsResponse.json() as { items: Array<Record<string, unknown>>; nextCursor: string | null };
			expect(semestaTickets.items).toHaveLength(2);
			expect(semestaTickets.nextCursor).toBeNull();
			expect(semestaTickets.items[0]).not.toHaveProperty('summary');
			expect(semestaTickets.items[0]).not.toHaveProperty('serviceNo');
			expect(semestaTickets.items[0]).not.toHaveProperty('actualSolution');
			const detailWoResponse = await reportApp.handle(new Request('http://localhost/reports/detail-wo-hi', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(detailWoResponse.status).toBe(200);
			const detailWo = await detailWoResponse.json() as { total: number; items: Array<Record<string, unknown>> };
			expect(detailWo.total).toBe(2);
			expect(detailWo.items).toHaveLength(2);
			const cellResponse = await reportApp.handle(new Request(`http://localhost/reports/rekap-workorder/drilldown?workzoneId=${allowedWorkzone.id}&bucket=kpi_customer&lifecycle=open`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(cellResponse.status).toBe(200);
			const workzoneCell = await cellResponse.json() as { total: number; items: Array<{ incident: string; actualSolution: string | null }> };
			expect(workzoneCell.total).toBe(2);
			expect(workzoneCell.items).toHaveLength(workzoneCell.total);
			expect(workzoneCell.items.find((item) => item.incident === allowedIncident)?.actualSolution).toBe('Synthetic repair completed');
			const sharedReportCursorSecret = new Uint8Array(32).fill(19);
			const firstReportProcess = new Elysia().use(createReportRoutes(tx, sharedReportCursorSecret));
			const secondReportProcess = new Elysia().use(createReportRoutes(tx, sharedReportCursorSecret));
			const firstReportPageResponse = await firstReportProcess.handle(new Request(
				`http://localhost/reports/rekap-workorder/drilldown?workzoneId=${allowedWorkzone.id}&bucket=kpi_customer&lifecycle=open&limit=1`,
				{ headers: { cookie: `__Host-dompis_session=${token}` } }
			));
			expect(firstReportPageResponse.status).toBe(200);
			const firstReportPage = await firstReportPageResponse.json() as { nextCursor: string | null };
			expect(firstReportPage.nextCursor).not.toBeNull();
			const secondReportPageResponse = await secondReportProcess.handle(new Request(
				`http://localhost/reports/rekap-workorder/drilldown?workzoneId=${allowedWorkzone.id}&bucket=kpi_customer&lifecycle=open&limit=1&cursor=${encodeURIComponent(firstReportPage.nextCursor!)}`,
				{ headers: { cookie: `__Host-dompis_session=${token}` } }
			));
			expect(secondReportPageResponse.status).toBe(200);
			const regionCellResponse = await reportApp.handle(new Request(`http://localhost/reports/rekap-workorder/drilldown?scopeLevel=region&scopeId=${region.id}&bucket=kpi_customer&lifecycle=open`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(regionCellResponse.status).toBe(200);
			const regionCell = await regionCellResponse.json() as { total: number; items: unknown[] };
			expect(regionCell.total).toBe(workzoneCell.total);
			expect(regionCell.items).toHaveLength(regionCell.total);
			const invalidScopeCell = await reportApp.handle(new Request(`http://localhost/reports/rekap-workorder/drilldown?scopeLevel=region&scopeId=${region.id}&workzoneId=${allowedWorkzone.id}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(invalidScopeCell.status).toBe(400);
			const unknownLifecycleCell = await reportApp.handle(new Request(`http://localhost/reports/rekap-workorder/drilldown?workzoneId=${allowedWorkzone.id}&bucket=kpi_customer&lifecycle=unknown`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(unknownLifecycleCell.status).toBe(422);
			const semestaCsvResponse = await reportApp.handle(new Request('http://localhost/reports/semesta.csv?dateFrom=2026-11-26&dateTo=2026-11-26', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(semestaCsvResponse.status).toBe(200);
			expect(semestaCsvResponse.headers.get('content-type')).toContain('text/csv');
			expect(semestaCsvResponse.headers.get('content-disposition')).toContain('semesta.csv');
			const semestaCsv = await semestaCsvResponse.text();
			expect(semestaCsv).toContain(allowedIncident);
			expect(semestaCsv).toContain(olderIncident);
			expect(semestaCsv).not.toContain(deniedIncident);
			const invalidSemestaRange = await reportApp.handle(new Request('http://localhost/reports/semesta?dateFrom=2026-11-01&dateTo=2026-12-02', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(invalidSemestaRange.status).toBe(400);
			const partialSemestaRange = await reportApp.handle(new Request('http://localhost/reports/semesta?dateFrom=2026-11-26', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(partialSemestaRange.status).toBe(400);
			const deniedTicketDetail = await ticketApp.handle(new Request(`http://localhost/tickets/${allowedIncident}`, {
				headers: { cookie: `__Host-dompis_session=${noPermissionToken}` }
			}));
			expect(deniedTicketDetail.status).toBe(403);
			expect(deniedTicketDetail.headers.get('cache-control')).toBe('private, no-store');
			const ticketResponse = await ticketApp.handle(new Request(`http://localhost/tickets/${allowedIncident.toLowerCase()}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(ticketResponse.status).toBe(200);
			const ticketDto = await ticketResponse.json() as Record<string, unknown>;
			expect(ticketDto.incident).toBe(allowedIncident);
			expect(Object.keys(ticketDto).sort()).toEqual([
				'bookingAt', 'classificationFlag', 'closedAt', 'compliance', 'customerType', 'displayedMaxTtrAt', 'displayedMaxTtrSource',
				'incident', 'jenisTiket1', 'jenisTiket2', 'lastUpdatedWorkLog', 'lifecycle', 'manjaTtrComplianceStatus', 'operationalBucket',
				'priorityCountdownAt', 'priorityCountdownNearThresholdMilliseconds', 'priorityCountdownState', 'qualityFlags', 'reportedAt', 'resolvedAt',
				'sourceUpdatedAt', 'status', 'statusAt', 'ttrComplianceStatus', 'workzone'
			].sort());
			expect(Object.keys(ticketDto.workzone as Record<string, unknown>).sort()).toEqual([
				'area', 'branch', 'code', 'name', 'region', 'serviceArea'
			].sort());
			const ttrDetailResponse = await ticketApp.handle(new Request(`http://localhost/tickets/${olderIncident}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(ttrDetailResponse.status).toBe(200);
			const ttrDetail = await ttrDetailResponse.json() as Record<string, unknown>;
			expect(ttrDetail.displayedMaxTtrSource).toBe('compliance_threshold');
			expect(ttrDetail).not.toHaveProperty('priorityCountdownBucket');
			expect(ttrDetail.ttrComplianceStatus).toBeNull();
			expect(ttrDetail).not.toHaveProperty('ttrDeadlineAt');
			expect(ttrDetail).not.toHaveProperty('ttrComplyStatus');
			const outOfScopeTicket = await ticketApp.handle(new Request(`http://localhost/tickets/${deniedIncident}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(outOfScopeTicket.status).toBe(404);

			const pageOneResponse = await ticketApp.handle(new Request('http://localhost/tickets?population=all&limit=1', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(pageOneResponse.status).toBe(200);
			const pageOne = await pageOneResponse.json() as {
				items: Array<Record<string, unknown> & { incident: string }>;
				nextCursor: string | null;
			};
			expect(pageOne.items.map((item) => item.incident)).toEqual([olderIncident]);
			expect(pageOne.nextCursor).toBeString();
			expect(pageOne.items[0]?.serviceNo).toBe(`SYN-SERVICE-${suffix}`);
			expect(pageOne.items[0]).not.toHaveProperty('summary');
			expect(pageOne.items[0]).not.toHaveProperty('detail');
			expect(Object.keys(pageOne.items[0] ?? {}).sort()).toEqual([
				'bookingAt', 'classificationFlag', 'compliance', 'customerType', 'displayedMaxTtrAt', 'displayedMaxTtrSource', 'incident', 'serviceNo',
				'jenisTiket1', 'jenisTiket2', 'lifecycle', 'manjaTtrComplianceStatus', 'operationalBucket', 'priorityCountdownAt',
				'priorityCountdownNearThresholdMilliseconds', 'priorityCountdownState', 'qualityFlags', 'reportedAt', 'resolvedAt', 'status', 'statusAt', 'ttrComplianceStatus', 'workzone'
			].sort());
			expect(Object.keys(pageOne.items[0]?.workzone ?? {}).sort()).toEqual([
				'area', 'branch', 'code', 'name', 'region', 'serviceArea'
			].sort());
			expect(pageOne.items[0]?.displayedMaxTtrSource).toBe('compliance_threshold');
			expect(pageOne.items[0]).not.toHaveProperty('priorityCountdownBucket');
			const validationListResponse = await ticketApp.handle(new Request('http://localhost/tickets?population=closed_today&needsValidation=true', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(validationListResponse.status).toBe(200);
			const validationList = await validationListResponse.json() as { items: Array<{ incident: string; lastUpdatedWorkLog?: string | null }> };
			expect(validationList.items.map(({ incident }) => incident).sort()).toEqual([olderIncident, unknownDateIncident].sort());
			expect(validationList.items.find(({ incident }) => incident === olderIncident)?.lastUpdatedWorkLog).toBe('Tech Closed — synthetic test');
			const bookingDateListResponse = await ticketApp.handle(new Request(
				'http://localhost/tickets?population=all&reportedDateFrom=2026-11-26&reportedDateTo=2026-11-26&hasBookingDate=true',
				{ headers: { cookie: `__Host-dompis_session=${token}` } }
			));
			expect(bookingDateListResponse.status).toBe(200);
			const bookingDateList = await bookingDateListResponse.json() as { items: Array<{ incident: string }> };
			expect(bookingDateList.items.map(({ incident }) => incident)).toEqual([olderIncident]);
			const overviewResponse = await ticketApp.handle(new Request('http://localhost/tickets/overview?population=all', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(overviewResponse.status).toBe(200);
			const overview = await overviewResponse.json() as {
				total: number;
				lifecycle: { open: number; closed: number; unknown: number };
				kpiSeg: { b2c: number; b2b: number; netral: number; unknown: number };
			};
			expect(overview.total).toBe(4);
			expect(overview.lifecycle).toEqual({ open: 2, closed: 1, unknown: 1 });
			expect(Object.values(overview.kpiSeg).reduce((sum, count) => sum + count, 0)).toBe(overview.total);
			expect(overview.kpiSeg.unknown).toBe(4);
			const closeTabResponse = await ticketApp.handle(new Request('http://localhost/tickets?population=all&lifecycle=closed', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(closeTabResponse.status).toBe(200);
			const closeTab = await closeTabResponse.json() as { items: Array<{ incident: string; status: string; lifecycle: string; resolvedAt: string | null }> };
			expect(closeTab.items).toEqual([expect.objectContaining({
				incident: `AUTH-CLOSED-${suffix}`.toUpperCase(), status: 'FINALCHECK', lifecycle: 'closed',
				resolvedAt: '2026-11-27T10:30:00.000Z'
			})]);
			const closeTabOverviewResponse = await ticketApp.handle(new Request('http://localhost/tickets/overview?population=all&lifecycle=closed', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(closeTabOverviewResponse.status).toBe(200);
			expect((await closeTabOverviewResponse.json() as { total: number }).total).toBe(closeTab.items.length);
			const openTabResponse = await ticketApp.handle(new Request('http://localhost/tickets?population=open&lifecycle=open', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(openTabResponse.status).toBe(200);
			const openTab = await openTabResponse.json() as { items: Array<{ incident: string; lifecycle: string }> };
			expect(openTab.items.map(({ lifecycle }) => lifecycle)).toEqual(['open', 'open']);
			expect(openTab.items.map(({ incident }) => incident).sort()).toEqual([allowedIncident, olderIncident].sort());
			const openTabOverviewResponse = await ticketApp.handle(new Request('http://localhost/tickets/overview?population=open&lifecycle=open', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(openTabOverviewResponse.status).toBe(200);
			expect((await openTabOverviewResponse.json() as { total: number }).total).toBe(openTab.items.length);
			for (const population of ['current', 'open', 'closed_today', 'unknown', 'anomaly', 'all'] as const) {
				const populationQuery = new URLSearchParams({ population }).toString();
				const populationListResponse = await ticketApp.handle(new Request(`http://localhost/tickets?${populationQuery}`, {
					headers: { cookie: `__Host-dompis_session=${token}` }
				}));
				expect(populationListResponse.status).toBe(200);
				const populationList = await populationListResponse.json() as { items: unknown[] };
				const populationOverviewResponse = await ticketApp.handle(new Request(`http://localhost/tickets/overview?${populationQuery}`, {
					headers: { cookie: `__Host-dompis_session=${token}` }
				}));
				expect(populationOverviewResponse.status).toBe(200);
				expect((await populationOverviewResponse.json() as { total: number }).total).toBe(populationList.items.length);
			}
			const syncHealthResponse = await ticketApp.handle(new Request('http://localhost/tickets/sync-health', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(syncHealthResponse.status).toBe(200);
			const syncHealth = await syncHealthResponse.json() as {
				resources: { nossa: { status: string; rejected: number | null }; nossa_closed: { status: string; rejected: number | null; lastSuccessfulAt: string | null } };
				quarantinePending: number | null;
			};
			expect(syncHealth).toMatchObject({
				resources: {
					nossa: { status: 'partial', rejected: null },
					nossa_closed: { status: 'succeeded', rejected: null }
				},
				quarantinePending: null
			});
			expect(syncHealth.resources.nossa_closed.lastSuccessfulAt).toBeString();
			if (!pageOne.nextCursor) throw new Error('synthetic_ticket_cursor_missing');

			const cursorUrl = (cursor: string, extra = '') =>
				`http://localhost/tickets?population=all&limit=1${extra}&cursor=${encodeURIComponent(cursor)}`;
			const pageTwoResponse = await ticketApp.handle(new Request(cursorUrl(pageOne.nextCursor), {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(pageTwoResponse.status).toBe(200);
			const pageTwo = await pageTwoResponse.json() as { items: Array<{ incident: string }>; nextCursor: string | null };
			expect(pageTwo.items.map((item) => item.incident)).toEqual([unknownDateIncident]);
			expect(pageTwo.nextCursor).toBeString();
			if (!pageTwo.nextCursor) throw new Error('synthetic_ticket_cursor_missing');

			const pageThreeResponse = await ticketApp.handle(new Request(cursorUrl(pageTwo.nextCursor), {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(pageThreeResponse.status).toBe(200);
			const pageThree = await pageThreeResponse.json() as { items: Array<{ incident: string }>; nextCursor: string | null };
			expect(pageThree.items.map((item) => item.incident)).toEqual([allowedIncident]);
			expect(pageThree.nextCursor).toBeString();
			if (!pageThree.nextCursor) throw new Error('synthetic_ticket_cursor_missing');

			const pageFourResponse = await ticketApp.handle(new Request(cursorUrl(pageThree.nextCursor), {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(pageFourResponse.status).toBe(200);
			const pageFour = await pageFourResponse.json() as { items: Array<{ incident: string }>; nextCursor: string | null };
			expect(pageFour.items.map((item) => item.incident)).toEqual([`AUTH-CLOSED-${suffix}`.toUpperCase()]);
			expect(pageFour.nextCursor).toBeNull();

			const filteredResponse = await ticketApp.handle(new Request('http://localhost/tickets?bucket=kpi_customer&status=BACKEND', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(filteredResponse.status).toBe(200);
			const filtered = await filteredResponse.json() as { items: Array<{ incident: string }> };
			expect(filtered.items.map((item) => item.incident)).toEqual([olderIncident]);
			const filteredOverviewResponse = await ticketApp.handle(new Request('http://localhost/tickets/overview?bucket=kpi_customer&status=BACKEND', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(filteredOverviewResponse.status).toBe(200);
			expect((await filteredOverviewResponse.json() as { total: number }).total).toBe(filtered.items.length);
			const paddedStatusFilter = new URLSearchParams({ population: 'all', bucket: 'kpi_customer', status: ' BACKEND ' });
			const paddedStatusListResponse = await ticketApp.handle(new Request(`http://localhost/tickets?${paddedStatusFilter}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(paddedStatusListResponse.status).toBe(200);
			const paddedStatusList = await paddedStatusListResponse.json() as { items: Array<{ incident: string }> };
			expect(paddedStatusList.items.map((item) => item.incident)).toEqual([olderIncident]);
			const paddedStatusOverviewResponse = await ticketApp.handle(new Request(`http://localhost/tickets/overview?${paddedStatusFilter}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(paddedStatusOverviewResponse.status).toBe(200);
			expect((await paddedStatusOverviewResponse.json() as { total: number }).total).toBe(paddedStatusList.items.length);
			const blankStatusFilter = new URLSearchParams({ population: 'all', status: '   ' });
			const blankStatusListResponse = await ticketApp.handle(new Request(`http://localhost/tickets?${blankStatusFilter}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(blankStatusListResponse.status).toBe(400);
			const blankStatusOverviewResponse = await ticketApp.handle(new Request(`http://localhost/tickets/overview?${blankStatusFilter}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(blankStatusOverviewResponse.status).toBe(400);
			const combinedFilters = new URLSearchParams({
				population: 'all', lifecycle: 'open', bucket: 'kpi_customer', status: 'BACKEND',
				jenisTiket1: 'Reguler', jenisTiket2: 'HVC', classificationFlag: `SYN-CLASS-${suffix}`,
				ownerGroup: `SYN-GROUP-${suffix}`, flaggingManja: 'YES', flaggingDatin: 'YES',
				workzone: allowedWorkzoneCode, areaId: area.id, regionId: region.id,
				branchId: branch.id, serviceAreaId: serviceArea.id, workzoneId: allowedWorkzone.id
			}).toString();
			const combinedListResponse = await ticketApp.handle(new Request(`http://localhost/tickets?${combinedFilters}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(combinedListResponse.status).toBe(200);
			const combinedList = await combinedListResponse.json() as { items: Array<{ incident: string }> };
			expect(combinedList.items.map((item) => item.incident)).toEqual([olderIncident]);
			const combinedOverviewResponse = await ticketApp.handle(new Request(`http://localhost/tickets/overview?${combinedFilters}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(combinedOverviewResponse.status).toBe(200);
			expect((await combinedOverviewResponse.json() as { total: number }).total).toBe(combinedList.items.length);

			const collidingServiceIncident = `AUTH-SEARCH-COLLISION-${suffix}`.toUpperCase();
			await tx.insert(schema.tickets).values({
				incident: collidingServiceIncident, serviceNo: allowedIncident,
				workzoneId: allowedWorkzone.id, sourceWorkzone: allowedWorkzoneCode,
				status: 'OPEN', lifecycle: 'open', dataOrigin: 'legacy', migratedAt: new Date(),
				operationalBucket: 'kpi_customer', statusAt: new Date(), kpiSeg: 'unknown', ruleVersion: 'auth-test'
			});
			const uppercaseExactSearch = await ticketApp.handle(new Request(`http://localhost/tickets?search=${allowedIncident}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(uppercaseExactSearch.status).toBe(200);
			const uppercaseSearchItems = (await uppercaseExactSearch.json() as { items: Array<{ incident: string }> }).items;
			expect(uppercaseSearchItems.map((item) => item.incident)).toContain(allowedIncident);
			expect(uppercaseSearchItems.map((item) => item.incident)).toContain(collidingServiceIncident);
			const uppercaseExactOverview = await ticketApp.handle(new Request(`http://localhost/tickets/overview?population=all&search=${allowedIncident}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(uppercaseExactOverview.status).toBe(200);
			expect((await uppercaseExactOverview.json() as { total: number }).total).toBe(uppercaseSearchItems.length);
			const exactSearch = await ticketApp.handle(new Request(`http://localhost/tickets?search=${allowedIncident.toLowerCase()}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(exactSearch.status).toBe(200);
			expect((await exactSearch.json() as { items: Array<{ incident: string }> }).items.map((item) => item.incident))
				.toEqual([allowedIncident]);
			const exactSearchOverview = await ticketApp.handle(new Request(`http://localhost/tickets/overview?population=all&search=${allowedIncident.toLowerCase()}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(exactSearchOverview.status).toBe(200);
			expect((await exactSearchOverview.json() as { total: number }).total).toBe(1);
			const exactServiceSearch = await ticketApp.handle(new Request(`http://localhost/tickets?search=SYN-SERVICE-${suffix}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(exactServiceSearch.status).toBe(200);
			expect((await exactServiceSearch.json() as { items: Array<{ incident: string }> }).items.map((item) => item.incident))
				.toEqual([olderIncident]);
			const invalidLimit = await ticketApp.handle(new Request('http://localhost/tickets?limit=1.5', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(invalidLimit.status).toBe(422);

			const deniedPathFilter = await ticketApp.handle(new Request(`http://localhost/tickets?population=all&workzoneId=${deniedWorkzone.id}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(deniedPathFilter.status).toBe(200);
			expect((await deniedPathFilter.json() as { items: unknown[] }).items).toHaveLength(0);
			const deniedOverviewFilter = await ticketApp.handle(new Request(`http://localhost/tickets/overview?population=all&workzoneId=${deniedWorkzone.id}`, {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(deniedOverviewFilter.status).toBe(200);
			expect((await deniedOverviewFilter.json() as { total: number }).total).toBe(0);

			const changedFilterCursor = await ticketApp.handle(new Request(cursorUrl(pageOne.nextCursor, '&lifecycle=closed'), {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(changedFilterCursor.status).toBe(400);
			const changedSignature = `${pageOne.nextCursor.slice(0, -1)}${pageOne.nextCursor.endsWith('A') ? 'B' : 'A'}`;
			const tamperedCursor = await ticketApp.handle(new Request(cursorUrl(changedSignature), {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(tamperedCursor.status).toBe(400);

			const platinumIncident = `AUTH-PLATINUM-${suffix}`.toUpperCase();
			await tx.insert(schema.tickets).values({
				incident: platinumIncident, workzoneId: allowedWorkzone.id,
				status: 'BACKEND', lifecycle: 'open', dataOrigin: 'legacy',
				migratedAt: new Date(), reportedAt: new Date('2026-11-26T10:00:00.100Z'),
				customerType: ' platinum ', operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'auth-test'
			});
			const priorityPage = await ticketApp.handle(new Request('http://localhost/tickets?limit=3', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(priorityPage.status).toBe(200);
			expect((await priorityPage.json() as { items: Array<{ incident: string }> }).items.map((item) => item.incident))
				.toEqual([olderIncident, platinumIncident, allowedIncident]);

			const pendingUsername = `pending-${suffix}`;
			const pendingUser = firstInserted(await tx.insert(schema.users).values({
				username: pendingUsername,
				displayName: 'Synthetic pending password user',
				passwordHash: await Bun.password.hash(pendingUsername, { algorithm: 'argon2id' }),
				roleId: role.id,
				mustChangePassword: true
			}).returning({ id: schema.users.id }), 'pending_user');
			const pendingLogin = await app.handle(new Request('http://localhost/auth/login', {
				method: 'POST',
				headers: {
					origin: 'https://dompis.example.test',
					'content-type': 'application/json',
					'x-csrf-token': csrfToken,
					cookie: `__Host-dompis_csrf=${csrfCookie}`
				},
				body: JSON.stringify({ username: pendingUsername, password: pendingUsername })
			}));
			expect(pendingLogin.status).toBe(200);
			const pendingSetCookie = pendingLogin.headers.get('set-cookie') ?? '';
			const pendingToken = /__Host-dompis_session=([^;]+)/.exec(pendingSetCookie)?.[1];
			if (!pendingToken) throw new Error('synthetic_pending_auth_cookie_missing');
			const pendingMe = await app.handle(new Request('http://localhost/auth/me', {
				headers: { cookie: `__Host-dompis_session=${pendingToken}` }
			}));
			expect(pendingMe.status).toBe(200);
			expect(await pendingMe.json()).toMatchObject({ mustChangePassword: true });
			const pendingProtected = await guardedApp.handle(new Request('http://localhost/protected', {
				headers: { cookie: `__Host-dompis_session=${pendingToken}` }
			}));
			expect(pendingProtected.status).toBe(403);
			expect(await pendingProtected.json()).toEqual({ error: 'password_change_required' });
			const pendingTicketList = await ticketApp.handle(new Request('http://localhost/tickets', {
				headers: { cookie: `__Host-dompis_session=${pendingToken}` }
			}));
			expect(pendingTicketList.status).toBe(403);
			expect(await pendingTicketList.json()).toEqual({ error: 'password_change_required' });
			const passwordChangeRequest = (password: string, passwordConfirm: string, headers: Record<string, string> = {}) =>
				app.handle(new Request('http://localhost/auth/change-password', {
					method: 'POST',
					headers: {
						origin: 'https://dompis.example.test',
						'content-type': 'application/json',
						'x-csrf-token': csrfToken,
						cookie: `__Host-dompis_session=${pendingToken}; __Host-dompis_csrf=${csrfCookie}`,
						...headers
					},
					body: JSON.stringify({ password, passwordConfirm })
				}));
			expect((await passwordChangeRequest('replacement-password', 'replacement-password', { origin: 'https://attacker.example' })).status).toBe(403);
			expect((await passwordChangeRequest('replacement-password', 'replacement-password', { 'x-csrf-token': 'invalid' })).status).toBe(403);
			expect((await passwordChangeRequest('1234567', '1234567')).status).toBe(422);
			expect((await passwordChangeRequest('replacement-password', 'different-password')).status).toBe(400);
			expect((await passwordChangeRequest(pendingUsername, pendingUsername)).status).toBe(400);
			const replacementPassword = 'new-synthetic-strong-password';
			const passwordChanged = await passwordChangeRequest(replacementPassword, replacementPassword);
			expect(passwordChanged.status).toBe(200);
			expect(await passwordChanged.json()).toEqual({ status: 'password_changed' });
			expect(passwordChanged.headers.get('set-cookie') ?? '').toContain('__Host-dompis_session=;');
			const [changedPendingUser] = await tx.select({ passwordHash: schema.users.passwordHash,
				mustChangePassword: schema.users.mustChangePassword }).from(schema.users).where(eq(schema.users.id, pendingUser.id)).limit(1);
			expect(changedPendingUser?.mustChangePassword).toBe(false);
			expect(await Bun.password.verify(replacementPassword, changedPendingUser!.passwordHash)).toBe(true);
			const pendingSession = await tx.select({ revokedAt: schema.sessions.revokedAt }).from(schema.sessions)
				.where(eq(schema.sessions.tokenHash, hashSessionToken(pendingToken))).limit(1);
			expect(pendingSession[0]?.revokedAt).toBeInstanceOf(Date);
			const passwordChangedAudits = await tx.select({ action: schema.auditEvents.action, metadata: schema.auditEvents.metadata })
				.from(schema.auditEvents).where(eq(schema.auditEvents.targetId, pendingUser.id));
			expect(passwordChangedAudits).toHaveLength(1);
			expect(passwordChangedAudits[0]?.action).toBe('user.password_changed');
			expect(JSON.stringify(passwordChangedAudits[0]?.metadata)).not.toContain(replacementPassword);
			const invalidatedPendingSession = await app.handle(new Request('http://localhost/auth/me', {
				headers: { cookie: `__Host-dompis_session=${pendingToken}` }
			}));
			expect(invalidatedPendingSession.status).toBe(401);
			const replacementLogin = await app.handle(new Request('http://localhost/auth/login', {
				method: 'POST',
				headers: {
					origin: 'https://dompis.example.test', 'content-type': 'application/json',
					'x-csrf-token': csrfToken, cookie: `__Host-dompis_csrf=${csrfCookie}`
				},
				body: JSON.stringify({ username: pendingUsername, password: replacementPassword })
			}));
			expect(replacementLogin.status).toBe(200);
			const replacementToken = /__Host-dompis_session=([^;]+)/.exec(replacementLogin.headers.get('set-cookie') ?? '')?.[1];
			if (!replacementToken) throw new Error('synthetic_replacement_auth_cookie_missing');
			const replacementMe = await app.handle(new Request('http://localhost/auth/me', {
				headers: { cookie: `__Host-dompis_session=${replacementToken}` }
			}));
			expect(replacementMe.status).toBe(200);
			expect(await replacementMe.json()).toMatchObject({ mustChangePassword: false });

			const logout = await app.handle(new Request('http://localhost/auth/logout', {
				method: 'POST',
				headers: {
					origin: 'https://dompis.example.test',
					'x-csrf-token': csrfToken,
					cookie: `__Host-dompis_session=${token}; __Host-dompis_csrf=${csrfCookie}`
				}
			}));
			expect(logout.status).toBe(200);
			const afterLogout = await app.handle(new Request('http://localhost/auth/me', {
				headers: { cookie: `__Host-dompis_session=${token}` }
			}));
			expect(afterLogout.status).toBe(401);

			const invalidLogin = await app.handle(new Request('http://localhost/auth/login', {
				method: 'POST',
				headers: {
					origin: 'https://dompis.example.test',
					'content-type': 'application/json',
					'x-csrf-token': csrfToken,
					cookie: `__Host-dompis_csrf=${csrfCookie}`
				},
				body: JSON.stringify({ username: user.username, password: 'wrong-password' })
			}));
			expect(invalidLogin.status).toBe(401);
			expect(await invalidLogin.json()).toEqual({ error: 'invalid_credentials' });
			for (let attempt = 1; attempt < 10; attempt += 1) {
				const repeatedFailure = await app.handle(new Request('http://localhost/auth/login', {
					method: 'POST',
					headers: {
						origin: 'https://dompis.example.test',
						'content-type': 'application/json',
						'x-csrf-token': csrfToken,
						cookie: `__Host-dompis_csrf=${csrfCookie}`
					},
					body: JSON.stringify({ username: user.username, password: 'wrong-password' })
				}));
				expect(repeatedFailure.status).toBe(401);
			}
			const throttled = await app.handle(new Request('http://localhost/auth/login', {
				method: 'POST',
				headers: {
					origin: 'https://dompis.example.test',
					'content-type': 'application/json',
					'x-csrf-token': csrfToken,
					cookie: `__Host-dompis_csrf=${csrfCookie}`
				},
				body: JSON.stringify({ username: user.username, password: 'synthetic-password' })
			}));
			expect(throttled.status).toBe(429);

			const concurrentLoginApp = new Elysia()
				.use(createAuthRoutes(tx, 'https://dompis.example.test'));
			const concurrentStatuses = await Promise.all(Array.from({ length: 20 }, async () => {
				const response = await concurrentLoginApp.handle(new Request('http://localhost/auth/login', {
					method: 'POST',
					headers: {
						origin: 'https://dompis.example.test',
						'content-type': 'application/json',
						'x-csrf-token': csrfToken,
						cookie: `__Host-dompis_csrf=${csrfCookie}`
					},
					body: JSON.stringify({ username: user.username, password: 'wrong-password' })
				}));
				return response.status;
			}));
			expect(concurrentStatuses.filter((status) => status === 401)).toHaveLength(10);
			expect(concurrentStatuses.filter((status) => status === 429)).toHaveLength(10);

			throw new RollbackFixture('rollback_synthetic_authentication_fixtures');
		});
	} catch (error: unknown) {
		if (!(error instanceof RollbackFixture)) throw error;
	}
});
