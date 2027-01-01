import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { randomBytes, randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/bun-sql';
import { createSession, schema } from '@dompis/db';
import type { IncidentSpikeSummary, StatusDurationSummary } from '@dompis/contracts';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createTicketAnalyticsRoutes, evaluateIncidentSpike, resolveSpikeHour } from './ticket-analytics';

test('spike rules enforce startup lag, weekday comparisons, and a minimum sample', () => {
	const now = new Date('2025-02-01T03:14:59Z');
	expect(resolveSpikeHour(undefined, now)?.toISOString()).toBe('2025-02-01T01:00:00.000Z');
	expect(resolveSpikeHour('2025-02-01T09:00', now)).toBeNull();
	expect(resolveSpikeHour('2025-02-30T08:00', new Date('2025-03-04T03:30:00Z'))).toBeNull();
	const slot = (count: number, usable = true) => ({ hour: '', count, late: 0, usable });
	expect(evaluateIncidentSpike(slot(10), [slot(0), slot(0), slot(0), slot(0)]).signal).toBe('spike');
	expect(evaluateIncidentSpike(slot(10), [slot(0), slot(0), slot(0), slot(0, false)]).signal).toBe('insufficient_baseline');
	expect(evaluateIncidentSpike(slot(12, false), [slot(2), slot(2), slot(4), slot(4)])).toMatchObject({ signal: 'provisional', median: 3 });
	expect(evaluateIncidentSpike(slot(10), [slot(5), slot(5), slot(6), slot(6)]).signal).toBe('normal');
});

test('bounds and scopes status durations and hourly spikes through their paginated routes', async () => {
	const client = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const db = drizzle({ client, schema });
	const token = randomBytes(32).toString('base64url');
	const suffix = 'AN-' + randomUUID().slice(0, 8).toUpperCase();
	const phaseDate = '2025-01-05';
	const spikeAt = '2025-02-13T03:00:00Z';
	const actor = await client.begin(async tx => {
		const [area] = await tx`INSERT INTO areas(code,name) VALUES(${suffix},'Synthetic') RETURNING id`;
		const [region] = await tx`INSERT INTO regions(area_id,code,name) VALUES(${area!.id},'AN','Synthetic') RETURNING id`;
		const [branch] = await tx`INSERT INTO branches(region_id,code,name) VALUES(${region!.id},'AN','Synthetic') RETURNING id`;
		const [service] = await tx`INSERT INTO service_areas(branch_id,code,name) VALUES(${branch!.id},'AN','Synthetic') RETURNING id`;
		const [allowed, hidden] = await tx`INSERT INTO workzones(service_area_id,code,name)
			VALUES(${service!.id},'AN-A','Visible'),(${service!.id},'AN-H','Hidden') RETURNING id`;
		const [user] = await tx`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
			SELECT ${suffix.toLowerCase()}, 'Synthetic', 'synthetic', id, false FROM roles WHERE code='superadmin' RETURNING id`;
		await tx`INSERT INTO user_scopes(user_id,workzone_id) VALUES (${user!.id},${allowed!.id})`;
		await tx`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,status_at,
			classification_flag,operational_bucket,kpi_seg,rule_version,version)
			SELECT ${suffix} || '-D-' || n, CASE WHEN n=35 THEN ${hidden!.id}::uuid ELSE ${allowed!.id}::uuid END,
				CASE WHEN n=36 THEN 'ANALYSIS' ELSE 'CLOSED' END,CASE WHEN n=36 THEN 'open' ELSE 'closed' END,
				'legacy',now(),timestamptz '2025-01-04 16:00:00+00',timestamptz '2025-01-04 18:00:00+00',
				'TECHNICAL','kpi_customer','b2b','fixture',2
			FROM generate_series(1,36) n`;
		await tx`INSERT INTO ticket_status_events(ticket_id,ticket_version,from_status,to_status,from_lifecycle,to_lifecycle,effective_at,observed_at,source_endpoint)
			SELECT id,1,NULL,'ANALYSIS',NULL,'open',timestamptz '2025-01-04 16:00:00+00',timestamptz '2025-01-04 16:00:05+00','nossa'
			FROM tickets WHERE incident LIKE ${suffix + '-D-%'} AND incident <> ${suffix + '-D-36'}
			UNION ALL
			SELECT id,2,CASE WHEN incident=${suffix + '-D-34'} THEN 'BACKEND' ELSE 'ANALYSIS' END,'CLOSED','open','closed',
				CASE WHEN incident=${suffix + '-D-33'} THEN timestamptz '2025-01-04 16:00:00+00' ELSE timestamptz '2025-01-04 18:00:00+00' END,
				timestamptz '2025-01-04 18:00:05+00','nossa_closed'
			FROM tickets WHERE incident LIKE ${suffix + '-D-%'} AND incident <> ${suffix + '-D-36'}`;
		await tx`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,
			classification_flag,operational_bucket,kpi_seg,rule_version,jenis_tiket_2,gamas_incident)
			SELECT ${suffix}||'-S-'||week||'-'||n,
				CASE WHEN n=32 AND week=0 THEN ${hidden!.id}::uuid ELSE ${allowed!.id}::uuid END,
				CASE WHEN n%2=0 THEN 'CLOSED' ELSE 'ANALYSIS' END,CASE WHEN n%2=0 THEN 'closed' ELSE 'open' END,
				'legacy',now(),${spikeAt}::timestamptz-week*interval '168 hours'+n*interval '1 minute',
				' TECHNICAL ','kpi_customer','b2b','fixture','REG',CASE WHEN n<=2 THEN ${suffix + '-GAMAS'} END
			FROM generate_series(0,6) week CROSS JOIN LATERAL generate_series(1,CASE WHEN week=0 THEN 32 WHEN week<=2 THEN 2 ELSE 4 END) n`;
		const polls = await tx<{ id: string }[]>`INSERT INTO sync_runs(stream,origin,status,started_at,finished_at,http_successes,error_code)
			SELECT stream,'scheduled_poll','partial',${spikeAt}::timestamptz-week*interval '168 hours'+minute*interval '1 minute',
				${spikeAt}::timestamptz-week*interval '168 hours'+(minute+1)*interval '1 minute',1,'coverage_unproven'
			FROM generate_series(0,4) week CROSS JOIN (VALUES ('open',5),('open',35),('closed',5),('closed',35)) s(stream,minute)
			RETURNING id`;
		return { user: user!.id as string, allowed: allowed!.id as string, hidden: hidden!.id as string,
			service: service!.id as string, branch: branch!.id as string, region: region!.id as string, area: area!.id as string,
			polls: polls.map(row => row.id) };
	});
	try {
		await createSession(db, actor.user, hashSessionToken(token), new Date(Date.now() + 120_000));
		const secret = new Uint8Array(32).fill(4);
		const app = createTicketAnalyticsRoutes(db, secret, { TICKET_STATUS_DURATION_ENABLED: 'true', TICKET_INCIDENT_SPIKES_ENABLED: 'true' });
		const closed = createTicketAnalyticsRoutes(db, secret, {});
		const statusPath = '/reports/monitoring-durasi/status-duration';
		const spikePath = '/tickets/incident-spikes';
		const request = (path: string) => new Request('http://localhost' + path, { headers: { cookie: `__Host-dompis_session=${token}` } });
		const get = (path: string) => app.handle(request(path));
		const query = new URLSearchParams({ workzoneId: actor.allowed, dateFrom: phaseDate, dateTo: phaseDate, mode: 'completed' });
		expect((await closed.handle(request(statusPath + '?' + query))).status).toBe(404);
		const detailOptions = await get(statusPath + '/options?selected=' + actor.hidden);
		expect(await detailOptions.json()).toMatchObject({ options: [{ id: actor.allowed }], hasMore: false });
		const summaryResponse = await get(statusPath + '?' + query);
		expect(summaryResponse.status).toBe(200);
		const summary = await summaryResponse.json() as StatusDurationSummary;
		expect(summary.rows).toEqual([{ status: 'ANALYSIS', intervals: 32, tickets: 32, medianSeconds: 7200, longestSeconds: 7200, p90Seconds: 7200 }]);
		expect(summary.quality).toEqual([{ reason: 'broken_chain', tickets: 1 }]);
		const equalTime = await get(statusPath + '?' + new URLSearchParams({ ...Object.fromEntries(query), dateFrom: '2025-01-04' }));
		expect((await equalTime.json() as StatusDurationSummary).quality).toContainEqual({ reason: 'same_time', tickets: 1 });
		const snapshot = new URLSearchParams({ ...Object.fromEntries(query), asOf: summary.asOf, revision: String(summary.revision), status: 'ANALYSIS' });
		const first = await (await get(statusPath + '/tickets?' + snapshot)).json() as { items: { incident: string }[]; nextCursor: string | null };
		expect(first.items).toHaveLength(30);
		expect(first.nextCursor).toBeTruthy();
		snapshot.set('after', first.nextCursor!);
		const second = await (await get(statusPath + '/tickets?' + snapshot)).json() as typeof first;
		expect(second.items).toHaveLength(2);
		expect(second.items.every(item => first.items.every(firstItem => item.incident !== firstItem.incident))).toBe(true);
		const waiting = await get(statusPath + '?' + new URLSearchParams({ ...Object.fromEntries(query), mode: 'waiting' }));
		expect((await waiting.json() as StatusDurationSummary).quality).toEqual([{ reason: 'missing_start', tickets: 1 }]);
		const spikeParams = new URLSearchParams({ workzoneId: actor.allowed, hour: '2025-02-13T10:00' });
		const spikeResponse = await get(spikePath + '?' + spikeParams);
		expect(spikeResponse.status).toBe(200);
		const spike = await spikeResponse.json() as IncidentSpikeSummary;
		expect(spike).toMatchObject({ signal: 'spike', count: 31, samples: 4, median: 3, gamasGroups: 1 });
		spikeParams.set('asOf', spike.asOf);
		spikeParams.set('revision', String(spike.revision));
		const spikeFirst = await (await get(spikePath + '/tickets?' + spikeParams)).json() as typeof first;
		expect(spikeFirst.items).toHaveLength(30);
		spikeParams.set('after', spikeFirst.nextCursor!);
		const spikeRemaining = await (await get(spikePath + '/tickets?' + spikeParams)).json() as typeof first;
		expect(spikeRemaining.items).toHaveLength(1);
		expect(await get(spikePath + '?' + new URLSearchParams({ workzoneId: actor.hidden, hour: '2025-02-13T10:00' }))).toHaveProperty('status', 404);
		await client`UPDATE sync_revision SET revision=revision+1 WHERE singleton`;
		expect((await get(spikePath + '/tickets?' + spikeParams)).status).toBe(409);
	} finally {
		await client.begin(async tx => {
			await tx`DELETE FROM sync_runs WHERE id=ANY(${actor.polls}::uuid[])`;
			await tx`DELETE FROM ticket_status_events WHERE ticket_id IN (SELECT id FROM tickets WHERE workzone_id IN (${actor.allowed},${actor.hidden}))`;
			await tx`DELETE FROM tickets WHERE workzone_id IN (${actor.allowed},${actor.hidden})`;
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
