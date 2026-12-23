import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { randomBytes } from 'node:crypto';
import { database } from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createPengawalanRoutes } from './pengawalan';

const testName = Bun.env.DOMPIS_TEST_DATABASE_NAME;
getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, testName);
const fixtureUrl = getVerifiedTestDatabaseUrl(Bun.env.MIGRATION_DATABASE_URL, testName);
if (new URL(fixtureUrl).host !== new URL(Bun.env.DATABASE_URL!).host) throw new Error('test_database_hosts_differ');

test('admin can publish and archive a CNOP topic through the runtime API role', async () => {
	const fixture = new SQL(fixtureUrl);
	const suffix = crypto.randomUUID();
	const origin = 'https://dompis.example';
	const csrf = randomBytes(32).toString('base64url');
	const token = randomBytes(32).toString('base64url');
	const viewerToken = randomBytes(32).toString('base64url');
	const topicId = crypto.randomUUID();
	const app = createPengawalanRoutes(database, origin, []);
	try {
		const [area] = await fixture`INSERT INTO areas(code,name) VALUES (${suffix},'Area sintetis') RETURNING id`;
		const [region] = await fixture`INSERT INTO regions(area_id,code,name) VALUES (${area.id},'R','Region sintetis') RETURNING id`;
		const [branch] = await fixture`INSERT INTO branches(region_id,code,name) VALUES (${region.id},'B','Branch sintetis') RETURNING id`;
		const [service] = await fixture`INSERT INTO service_areas(branch_id,code,name) VALUES (${branch.id},'S','Service sintetis') RETURNING id`;
		const [workzone] = await fixture`INSERT INTO workzones(service_area_id,code,name) VALUES (${service.id},'W','Workzone sintetis') RETURNING id`;
		const [admin] = await fixture`INSERT INTO users(username,display_name,password_hash,global_scope,role_id)
			SELECT ${suffix},'Admin sintetis','synthetic',true,id FROM roles WHERE code='superadmin' RETURNING id`;
		const [viewerRole] = await fixture`INSERT INTO roles(code,name) VALUES (${'viewer-' + suffix},'Viewer sintetis') RETURNING id`;
		await fixture`INSERT INTO role_permissions(role_id,permission_id)
			SELECT ${viewerRole.id},id FROM permissions WHERE code IN ('pengawalan.read','tickets.read')`;
		const [viewer] = await fixture`INSERT INTO users(username,display_name,password_hash,role_id)
			VALUES (${'viewer-' + suffix},'Viewer sintetis','synthetic',${viewerRole.id}) RETURNING id`;
		for (const [userId, rawToken] of [[admin.id, token], [viewer.id, viewerToken]]) {
			await fixture`INSERT INTO sessions(user_id,token_hash,expires_at) VALUES (${userId},${Buffer.from(hashSessionToken(rawToken))},now()+interval '30 minutes')`;
		}
		const request = (path: string, method = 'GET', body?: object, session = token, validCsrf = true) => app.handle(new Request(origin + path, {
			method, headers: { cookie: `__Host-dompis_session=${session}; __Host-dompis_csrf=${csrf}`, origin,
				'x-csrf-token': validCsrf ? csrf : '', 'content-type': 'application/json' },
			body: body ? JSON.stringify(body) : null
		}));
		const adminPath = '/api/admin/pengawalan/topics';
		const publicPath = '/api/pengawalan/topics';
		const input = { requestId: topicId, title: 'Uji CNOP', summary: '', areaId: area.id, startDate: '2026-12-22',
			endDate: '2027-01-03', destination: 'cnop', externalUrl: '' };
		expect((await request(adminPath, 'POST', input, token, false)).status).toBe(403);
		expect((await request(adminPath, 'POST', input, viewerToken)).status).toBe(403);
		const created = await Promise.all([request(adminPath, 'POST', input), request(adminPath, 'POST', input)]);
		expect(created.map((response) => response.status)).toEqual([200, 200]);
		expect((await request(adminPath, 'POST', { ...input, title: 'Beda' })).status).toBe(409);
		const listing = await (await request(adminPath)).json() as { items: { id: string; slug: string }[] };
		const slug = listing.items.find((topic) => topic.id === topicId)?.slug;
		expect(slug).toBeTruthy();
		const cnopPath = `${publicPath}/${slug}/cnop?month=2026-12`;
		expect((await request(cnopPath)).status).toBe(404);
		const { requestId: _, ...editable } = input;
		expect((await request(`${adminPath}/${topicId}`, 'PATCH', { ...editable, title: 'Judul diperbarui', expectedVersion: 1 })).status).toBe(200);
		expect((await request(`${adminPath}/${topicId}/publish`, 'POST', { expectedVersion: 2 })).status).toBe(200);
		expect((await request(`${adminPath}/${topicId}/archive`, 'POST', { expectedVersion: 2 })).status).toBe(409);
		expect((await request(cnopPath, 'GET', undefined, viewerToken)).status).toBe(404);
		await fixture`INSERT INTO user_scopes(user_id,workzone_id) VALUES (${viewer.id},${workzone.id})`;
		const dashboard = await request(cnopPath, 'GET', undefined, viewerToken);
		expect(dashboard.status).toBe(200);
		expect(await dashboard.json()).toMatchObject({ month: '2026-12', topic: { title: 'Judul diperbarui' },
			hierarchy: [{ branch: 'Branch sintetis' }], indicators: expect.arrayContaining([{ id: 'low', name: 'MTTR Low', target: 90, status: 'unavailable' }]) });
		expect((await request(`${adminPath}/${topicId}/archive`, 'POST', { expectedVersion: 3 })).status).toBe(200);
		expect((await request(cnopPath)).status).toBe(404);
		const [audit] = await fixture`SELECT count(*)::int AS count FROM audit_events WHERE target_id=${topicId}`;
		expect(audit.count).toBe(4);
	} finally { await fixture.close(); }
});
