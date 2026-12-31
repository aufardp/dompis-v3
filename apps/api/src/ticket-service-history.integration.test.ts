import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { randomBytes, randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/bun-sql';
import { createSession, schema } from '@dompis/db';
import type { TicketServiceHistory } from '@dompis/contracts';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createTicketRoutes } from './tickets';

test('scopes service history, preserves identity and precise time bounds, and pages by incident', async () => {
	const client = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const db = drizzle({ client, schema });
	const token = randomBytes(32).toString('base64url');
	const suffix = randomUUID().slice(0, 8).toUpperCase();
	const incident = (part: string) => `SH-${suffix}-${part}`;
	const serviceNo = '00' + randomBytes(4).readUInt32BE().toString().padStart(10, '0');
	const reportedAt = '2025-02-12T05:23:44.123456Z';
	const actor = await client.begin(async tx => {
		const [area] = await tx`INSERT INTO areas(code,name) VALUES(${incident('AREA')},'Synthetic') RETURNING id`;
		const [region] = await tx`INSERT INTO regions(area_id,code,name) VALUES(${area!.id},'SH','Synthetic') RETURNING id`;
		const [branch] = await tx`INSERT INTO branches(region_id,code,name) VALUES(${region!.id},'SH','Synthetic') RETURNING id`;
		const [service] = await tx`INSERT INTO service_areas(branch_id,code,name) VALUES(${branch!.id},'SH','Synthetic') RETURNING id`;
		const [allowed, hidden] = await tx`INSERT INTO workzones(service_area_id,code,name)
			VALUES(${service!.id},'SH-A','Visible'),(${service!.id},'SH-H','Hidden') RETURNING id`;
		const [user] = await tx`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
			SELECT ${'history_' + suffix.toLowerCase()}, 'Synthetic', 'synthetic', id, false FROM roles WHERE code='superadmin' RETURNING id`;
		await tx`INSERT INTO user_scopes(user_id,workzone_id) VALUES (${user!.id},${allowed!.id})`;
		const defaults = {
			workzone_id: allowed!.id, service_no: serviceNo, service_type: ' INTERNET ', reported_at: reportedAt,
			classification_flag: 'TECHNICAL', operational_bucket: 'kpi_customer', gamas_incident: null
		};
		const rows = [
			{ ...defaults, incident: incident('ANCHOR') },
			{ ...defaults, incident: incident('SAME-TIME') },
			{ ...defaults, incident: incident('NO-DATE'), reported_at: null },
			{ ...defaults, incident: incident('PLACEHOLDER'), service_no: '000000' },
			{ ...defaults, incident: incident('TYPE-MISSING'), service_type: 'UNKNOWN' },
			{ ...defaults, incident: incident('EMPTY'), service_no: '0001234500000' },
			{ ...defaults, incident: incident('ONE'), reported_at: '2025-02-12T05:23:44.123455Z', gamas_incident: incident('HIDDEN-PARENT') },
			{ ...defaults, incident: incident('TWO'), reported_at: '2025-02-12T05:23:44.123454Z', gamas_incident: incident('HIDDEN-PARENT') },
			{ ...defaults, incident: incident('HIDDEN-PARENT'), reported_at: '2025-02-10T05:23:44.123455Z', workzone_id: hidden!.id },
			{ ...defaults, incident: incident('OTHER-TYPE'), reported_at: '2025-02-10T05:23:44.123455Z', service_type: 'SITE' },
			{ ...defaults, incident: incident('NO-ZEROS'), reported_at: '2025-02-10T05:23:44.123455Z', service_no: serviceNo.replace(/^0+/, '') },
			{ ...defaults, incident: incident('NONTECH'), reported_at: '2025-02-10T05:23:44.123455Z', operational_bucket: 'non_technical' },
			{ ...defaults, incident: incident('NO-CLASS'), reported_at: '2025-02-10T05:23:44.123455Z', classification_flag: null },
			{ ...defaults, incident: incident('WEEK-START'), reported_at: '2025-02-05T05:23:44.123456Z' },
			{ ...defaults, incident: incident('BEFORE-WEEK'), reported_at: '2025-02-05T05:23:44.123455Z' },
			...Array.from({ length: 20 }, (_, index) => ({
				...defaults, incident: incident(`OLDER-${index}`), reported_at: '2025-02-04T05:23:44.123456Z',
				service_type: 'internet', gamas_incident: 'NONE'
			}))
		];
		await tx`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,
			service_no,service_type,classification_flag,operational_bucket,kpi_seg,gamas_incident,rule_version)
			SELECT incident,workzone_id,'CLOSED','closed','legacy',now(),reported_at,
				service_no,service_type,classification_flag,operational_bucket,'b2b',gamas_incident,'fixture'
			FROM jsonb_to_recordset(${JSON.stringify(rows)}::text::jsonb) AS row(
				incident text,workzone_id uuid,reported_at timestamptz,service_no text,service_type text,
				classification_flag text,operational_bucket text,gamas_incident text)`;
		return { user: user!.id as string, workzone: allowed!.id as string, hidden: hidden!.id as string,
			service: service!.id as string, branch: branch!.id as string, region: region!.id as string, area: area!.id as string };
	});
	try {
		await createSession(db, actor.user, hashSessionToken(token), new Date(Date.now() + 120_000));
		const secret = new Uint8Array(32).fill(8);
		const app = createTicketRoutes(db, secret, { TICKET_SERVICE_HISTORY_ENABLED: 'true' });
		const disabled = createTicketRoutes(db, secret, {});
		const request = (part: string, days = '7', after?: string) => new Request(
			`http://localhost/tickets/${incident(part)}/related-incidents?days=${days}${after ? '&after=' + encodeURIComponent(after) : ''}`,
			{ headers: { cookie: `__Host-dompis_session=${token}` } }
		);
		const fetchHistory = async (part: string, days?: string, after?: string) => {
			const response = await app.handle(request(part, days, after));
			expect(response.status).toBe(200);
			return await response.json() as TicketServiceHistory;
		};

		expect((await disabled.handle(request('ANCHOR'))).status).toBe(404);
		expect((await app.handle(new Request(request('ANCHOR').url))).status).toBe(401);
		expect((await app.handle(request('HIDDEN-PARENT'))).status).toBe(404);
		expect((await app.handle(request('DOES-NOT-EXIST'))).status).toBe(404);
		expect((await app.handle(request('ANCHOR', '90'))).status).toBe(422);
		expect(await fetchHistory('PLACEHOLDER')).toEqual({ status: 'unavailable', reason: 'service_identity' });
		expect(await fetchHistory('TYPE-MISSING')).toEqual({ status: 'unavailable', reason: 'service_identity' });
		expect(await fetchHistory('NO-DATE')).toEqual({ status: 'unavailable', reason: 'reported_at' });
		expect(await fetchHistory('EMPTY')).toMatchObject({ status: 'available', incidentCount: 0, episodeCount: 0, items: [], nextCursor: null });

		const week = await fetchHistory('ANCHOR');
		expect(week).toMatchObject({ status: 'available', before: reportedAt, from: '2025-02-05T05:23:44.123456Z', incidentCount: 3, episodeCount: 2 });
		if (week.status !== 'available') throw new Error('Expected history');
		expect(week.items.map(({ incident, hasGamasRelation }) => [incident, hasGamasRelation])).toEqual([
			[incident('ONE'), true], [incident('TWO'), true], [incident('WEEK-START'), false]
		]);
		expect(Object.keys(week.items[0]!).sort()).toEqual(['hasGamasRelation', 'incident', 'lifecycle', 'reportedAt', 'ticketType', 'workzone']);
		expect(JSON.stringify(week)).not.toContain(serviceNo);
		expect(JSON.stringify(week)).not.toContain(incident('HIDDEN-PARENT'));

		const month = await fetchHistory('ANCHOR', '30');
		if (month.status !== 'available' || !month.nextCursor) throw new Error('Expected a second history page');
		expect(month.incidentCount).toBe(24);
		expect(month.items).toHaveLength(20);
		const second = await fetchHistory('ANCHOR', '30', month.nextCursor);
		if (second.status !== 'available') throw new Error('Expected history');
		expect(second.items).toHaveLength(4);
		expect(second.items.every(item => month.items.every(first => item.incident !== first.incident))).toBe(true);
		expect(second.nextCursor).toBeNull();
		expect((await app.handle(request('ANCHOR', '7', month.nextCursor))).status).toBe(400);
		await client`UPDATE tickets SET version=version+1 WHERE incident=${incident('ANCHOR')}`;
		expect((await app.handle(request('ANCHOR', '30', month.nextCursor))).status).toBe(400);

		await client`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,
			service_no,service_type,classification_flag,operational_bucket,kpi_seg,rule_version)
			SELECT ${incident('LIMIT-')} || n, ${actor.workzone}::uuid,'ANALYSIS','open','legacy',now(),
				'2025-02-04 00:00:00+00',${serviceNo},'INTERNET','TECHNICAL','kpi_customer','b2b','fixture'
			FROM generate_series(1,501) n`;
		expect(await fetchHistory('ANCHOR', '30')).toMatchObject({ status: 'too_many' });
		expect(await fetchHistory('ANCHOR')).toMatchObject({ status: 'available', incidentCount: 3 });
	} finally {
		await client.begin(async tx => {
			await tx`DELETE FROM tickets WHERE workzone_id IN (${actor.workzone},${actor.hidden})`;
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
