import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { SQL } from 'bun';
import { database } from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createPengawalanRoutes } from './pengawalan';
import { createUserRoutes } from './users';
import { createTicketRoutes } from './tickets';
import { createGamasRoutes } from './gamas';
import { createReportRoutes } from './reports';

const testName = Bun.env.DOMPIS_TEST_DATABASE_NAME;
const runtimeUrl = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, testName);
const fixtureUrl = getVerifiedTestDatabaseUrl(Bun.env.MIGRATION_DATABASE_URL, testName);
if (new URL(runtimeUrl).host !== new URL(fixtureUrl).host) throw new Error('test_database_hosts_differ');

test('global superadmin can grant and revoke page access independently for a role', async () => {
	const fixture = new SQL(fixtureUrl);
	const origin = 'https://dompis.example';
	const password = 'Synthetic role grant password';
	const hash = await Bun.password.hash(password, { algorithm: 'bcrypt', cost: 4 });
	const key = crypto.randomUUID();
	const csrf = randomBytes(32).toString('base64url');
	const adminToken = randomBytes(32).toString('base64url');
	const viewerToken = randomBytes(32).toString('base64url');
	const scopedAdminToken = randomBytes(32).toString('base64url');
	const access = createUserRoutes(database, origin);
	const pengawalan = createPengawalanRoutes(database, origin, []);
	const tickets = createTicketRoutes(database, randomBytes(32));
	const gamas = createGamasRoutes(database);
	const reports = createReportRoutes(database);
	const path = '/api/admin/page-access';

	try {
		const [root] = await fixture`SELECT id FROM roles WHERE code='superadmin'`;
		const [viewerRole] = await fixture`INSERT INTO roles(code,name) VALUES (${'page-viewer-' + key},'Viewer sintetis') RETURNING id`;
		for (const [name, roleId, global, token] of [
			['global', root.id, true, adminToken],
			['scoped', root.id, false, scopedAdminToken],
			['viewer', viewerRole.id, false, viewerToken]
		] as const) {
			const [user] = await fixture`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
				VALUES (${name + '-' + key},'Akun sintetis',${hash},${roleId},${global}) RETURNING id`;
			await fixture`INSERT INTO sessions(user_id,token_hash,expires_at)
				VALUES (${user.id},${Buffer.from(hashSessionToken(token))},now()+interval '10 minutes')`;
		}
		const request = (url: string, token = adminToken, body?: object, validCsrf = true) => {
			const headers = { cookie: `__Host-dompis_session=${token}; __Host-dompis_csrf=${csrf}`, origin,
				'content-type': 'application/json', 'x-csrf-token': validCsrf ? csrf : '' };
			const req = new Request(origin + url, { method: body ? 'PATCH' : 'GET', headers, body: body ? JSON.stringify(body) : null });
			if (url.startsWith(path)) return access.handle(req);
			if (url.startsWith('/tickets/')) return tickets.handle(req);
			if (url.startsWith('/api/gamas/')) return gamas.handle(req);
			if (url.startsWith('/reports/')) return reports.handle(req);
			return pengawalan.handle(req);
		};
		const listing = await request(path);
		expect(listing.status).toBe(200);
		const pages = (await listing.json()) as { pages: { id: string; roles: { id: string; enabled: boolean; canReadTickets: boolean }[] }[] };
		expect(pages.pages.find((entry) => entry.id === 'pengawalan')?.roles.find((role) => role.id === viewerRole.id)).toMatchObject({ enabled: false, canReadTickets: false });
		expect((await request(path, scopedAdminToken)).status).toBe(403);
		const target = `${path}/pengawalan/${viewerRole.id}`;
		const grant = { enabled: true, expectedEnabled: false, currentPassword: password };
		expect((await request(target, viewerToken, grant)).status).toBe(403);
		expect((await request(target, adminToken, grant, false)).status).toBe(403);
		expect((await request(target, adminToken, { ...grant, currentPassword: 'incorrect' })).status).toBe(403);
		expect((await request(`${path}/pengawalan/${root.id}`, adminToken, grant)).status).toBe(403);
		expect((await request('/api/pengawalan/topics', viewerToken)).status).toBe(403);
		expect((await request(target, adminToken, grant)).status).toBe(200);
		expect((await request(target, adminToken, grant)).status).toBe(409);
		expect((await request('/api/pengawalan/topics', viewerToken)).status).toBe(200);
		expect((await request('/api/admin/pengawalan/topics', viewerToken)).status).toBe(403);
		expect((await request('/api/pengawalan/pemenangan-balnus?level=branch', viewerToken)).status).toBe(403);
		expect((await request(target, adminToken, { ...grant, enabled: false, expectedEnabled: true })).status).toBe(200);
		expect((await request('/api/pengawalan/topics', viewerToken)).status).toBe(403);

		const ticketPage = `${path}/ticket-management/${viewerRole.id}`;
		expect((await request(ticketPage, adminToken, grant)).status).toBe(403);
		await fixture`INSERT INTO role_permissions(role_id,permission_id)
			SELECT ${viewerRole.id},id FROM permissions WHERE code='tickets.read'`;
		expect((await request('/tickets/overview', viewerToken)).status).toBe(200);
		expect((await request('/api/gamas/organization?level=region', viewerToken)).status).toBe(200);
		expect((await request(ticketPage, adminToken, { ...grant, enabled: false, expectedEnabled: true })).status).toBe(200);
		expect((await request('/tickets/overview', viewerToken)).status).toBe(403);
		expect((await request('/api/gamas/organization?level=region', viewerToken)).status).toBe(200);
		expect((await request(ticketPage, adminToken, grant)).status).toBe(200);
		expect((await request('/tickets/overview', viewerToken)).status).toBe(200);

		const durationPage = `${path}/monitoring-durasi/${viewerRole.id}`;
		const durationPath = '/reports/monitoring-durasi?bucket=kpi_customer';
		const duration = await request(durationPath, viewerToken);
		expect(duration.status).toBe(200);
		const { asOf } = await duration.json() as { asOf: string };
		const durationTicketsPath = '/reports/monitoring-durasi/tickets?' + new URLSearchParams({
			bucket: 'kpi_customer', asOf, scopeLevel: 'workzone', scopeId: key
		});
		expect((await request(durationTicketsPath, viewerToken)).status).toBe(200);
		expect((await request(durationPage, adminToken, { ...grant, enabled: false, expectedEnabled: true })).status).toBe(200);
		expect((await request(durationPath, viewerToken)).status).toBe(403);
		expect((await request(durationTicketsPath, viewerToken)).status).toBe(403);
		expect((await request('/reports/rekap-workorder', viewerToken)).status).toBe(200);
		expect((await request(durationPage, adminToken, grant)).status).toBe(200);
		expect((await request(durationPath, viewerToken)).status).toBe(200);

		const audits = await fixture<{ metadata: { enabled: boolean } }[]>`SELECT metadata FROM audit_events
			WHERE target_id=${viewerRole.id} AND action='role.page_access_changed' ORDER BY created_at, id`;
		expect(audits.map((row) => row.metadata.enabled)).toEqual([true, false, false, true, false, true]);
	} finally {
		await fixture.close();
	}
});
