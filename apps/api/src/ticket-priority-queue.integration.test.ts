import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { randomBytes, randomUUID } from 'node:crypto';
import { createSession, schema } from '@dompis/db';
import type { TicketPriorityQueuePage } from '@dompis/contracts';
import { drizzle } from 'drizzle-orm/bun-sql';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createTicketRoutes } from './tickets';

test('keeps counts and pages scoped, ranks old Open tickets, and invalidates changed snapshots', async () => {
	const client = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const db = drizzle({ client, schema });
	const token = randomBytes(32).toString('base64url');
	const suffix = randomUUID().slice(0, 8);
	const actor = await client.begin(async tx => {
		const [area] = await tx`INSERT INTO areas(code,name) VALUES(${'PQ-' + suffix},'Queue') RETURNING id`;
		const [region] = await tx`INSERT INTO regions(area_id,code,name) VALUES(${area!.id},'PQ','Queue') RETURNING id`;
		const [branch] = await tx`INSERT INTO branches(region_id,code,name) VALUES(${region!.id},'PQ','Queue') RETURNING id`;
		const [service] = await tx`INSERT INTO service_areas(branch_id,code,name) VALUES(${branch!.id},'PQ','Queue') RETURNING id`;
		const [allowed, hidden] = await tx`INSERT INTO workzones(service_area_id,code,name)
			VALUES(${service!.id},'PQ-A','Visible'),(${service!.id},'PQ-H','Hidden') RETURNING id`;
		const [user] = await tx`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
			SELECT ${'queue_' + suffix}, 'Synthetic', 'synthetic', id, false FROM roles WHERE code='superadmin' RETURNING id`;
		await tx`INSERT INTO user_scopes(user_id,workzone_id) VALUES (${user!.id},${allowed!.id})`;
		await tx`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,status_at,
			operational_bucket,kpi_seg,jenis_tiket_2,rule_version)
			SELECT ${suffix.toUpperCase()} || '-PQ-' || n, ${allowed!.id}::uuid,
				CASE WHEN n=52 THEN 'FINALCHECK' ELSE 'ANALYSIS' END, CASE WHEN n=52 THEN 'closed' ELSE 'open' END,
				'legacy',now(),now()-interval '2 days',now()-interval '2 days','kpi_customer','b2b','INDIBIZ','fixture'
			FROM generate_series(1,52) n`;
		return { user: user!.id as string, workzoneId: allowed!.id as string, hidden: hidden!.id as string,
			service: service!.id as string, branch: branch!.id as string, region: region!.id as string, area: area!.id as string };
	});
	try {
		await createSession(db, actor.user, hashSessionToken(token), new Date(Date.now() + 60_000));
		const secret = new Uint8Array(32).fill(1);
		const app = createTicketRoutes(db, secret, { TICKET_PRIORITY_QUEUE_ENABLED: 'true' });
		const disabled = createTicketRoutes(db, secret, {});
		const request = (path: string) => new Request('http://localhost/tickets/priority-queue' + path, {
			headers: { cookie: `__Host-dompis_session=${token}` }
		});
		const get = (path: string) => app.handle(request(path));
		expect((await disabled.handle(request('/options'))).status).toBe(404);
		expect((await disabled.handle(request('?workzoneId=' + actor.workzoneId))).status).toBe(404);
		const options = await get('/options?selected=' + actor.hidden);
		expect(await options.json()).toMatchObject({ options: [{ id: actor.workzoneId }], hasMore: false });
		expect((await get('?workzoneId=' + actor.hidden)).status).toBe(404);

		const first = await get('?workzoneId=' + actor.workzoneId);
		expect(first.status).toBe(200);
		const page = await first.json() as TicketPriorityQueuePage;
		expect(page.counts).toEqual({ overdue: 51, near: 0, inactive: 0 });
		expect(page.items).toHaveLength(50);
		expect(page.nextCursor).toBeTruthy();
		const params = new URLSearchParams({ workzoneId: actor.workzoneId, cursor: page.nextCursor!,
			asOf: page.asOf, revision: String(page.revision) });
		const following = await get('?' + params);
		expect(following.status).toBe(200);
		const next = await following.json() as TicketPriorityQueuePage;
		expect(next.items).toHaveLength(1);
		expect(page.items.some(item => item.incident === next.items[0]!.incident)).toBe(false);
		expect(next.nextCursor).toBeNull();
		expect((await get('?' + params + '&risk=near')).status).toBe(400);
		await client`UPDATE sync_revision SET revision=revision+1 WHERE singleton`;
		expect((await get('?' + params)).status).toBe(409);

		await client`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,
			operational_bucket,kpi_seg,rule_version)
			SELECT ${suffix.toUpperCase()} || '-PQ-LIMIT-' || n, ${actor.workzoneId}::uuid,
				'ANALYSIS','open','legacy',now(),now()-interval '2 days','non_technical','netral','fixture'
			FROM generate_series(1,4950) n`;
		const oversized = await get('?workzoneId=' + actor.workzoneId);
		expect(oversized.status).toBe(422);
		expect(await oversized.json()).toEqual({ error: 'priority_queue_scope_too_large' });
		const narrowed = await get('?workzoneId=' + actor.workzoneId + '&bucket=kpi_customer');
		expect(narrowed.status).toBe(200);
		expect((await narrowed.json() as TicketPriorityQueuePage).counts.overdue).toBe(51);
	} finally {
		await client.begin(async tx => {
			await tx`DELETE FROM tickets WHERE workzone_id=${actor.workzoneId}`;
			await tx`DELETE FROM sessions WHERE user_id=${actor.user}`;
			await tx`DELETE FROM user_scopes WHERE user_id=${actor.user}`;
			await tx`DELETE FROM users WHERE id=${actor.user}`;
			await tx`DELETE FROM workzones WHERE service_area_id=${actor.service}`;
			await tx`DELETE FROM service_areas WHERE id=${actor.service}`;
			await tx`DELETE FROM branches WHERE id=${actor.branch}`;
			await tx`DELETE FROM regions WHERE id=${actor.region}`;
			await tx`DELETE FROM areas WHERE id=${actor.area}`;
		});
		await client.close();
	}
});
