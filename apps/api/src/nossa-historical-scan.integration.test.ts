import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { Elysia } from 'elysia';
import { createSession, database, schema } from '@dompis/db';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sql';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { createNossaRunTelemetry } from '../../worker/src/nossa-run-telemetry';
import { processNossaHistoricalSlot } from '../../worker/src/nossa-historical-scan';
import { runNossaPollScheduler } from '../../worker/src/nossa-poll-scheduler';
import { validateNossaWindowPageResponse, type HistoricalScanSnapshot } from '@dompis/contracts';
import { hashSessionToken } from './auth';
import { createNossaHistoricalScanRoutes } from './nossa-historical-scan';

test('historical scan skips a cooling window and keeps the job active while it waits', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const [actor] = await db`INSERT INTO users(username, display_name, role_id, password_hash)
		SELECT 'historical-cooldown', 'Synthetic', id, 'Synthetic' FROM roles WHERE code='superadmin' RETURNING id`;
	const [scan] = await db`INSERT INTO nossa_historical_scans(created_by,from_month,to_month,report_from,report_until,cutoff_at,seed_complete,status)
		VALUES(${actor!.id},'2026-08','2026-08','2026-08-01','2026-09-01','2026-12-31',true,'running') RETURNING id`;
	try {
		await db`INSERT INTO nossa_historical_windows(scan_id,resource,month,start_at,end_at,retry_at)
			VALUES(${scan!.id},'nossa','2026-08','2026-08-01','2026-08-02',now()+interval '10 minutes'),
			      (${scan!.id},'nossa_closed','2026-08','2026-08-02','2026-08-03',NULL)`;
		const slot = {
			canStart: () => true,
			telemetry: createNossaRunTelemetry().snapshot,
			fetch: async (request: { resource: string }) => {
				expect(request.resource).toBe('nossa_closed');
				return { ok: false as const, reason: 'waiting_for_poll_slot' as const };
			}
		};
		expect(await processNossaHistoricalSlot(db, slot)).toBe(true);
		await db`UPDATE nossa_historical_windows SET state='observed' WHERE scan_id=${scan!.id} AND resource='nossa_closed'`;
		expect(await processNossaHistoricalSlot(db, slot)).toBe(false);
		expect(await db<{ status: string; next_request_at: Date }[]>`SELECT status,next_request_at FROM nossa_historical_scans WHERE id=${scan!.id}`)
			.toEqual([{ status: 'running', next_request_at: expect.any(Date) }]);
	} finally {
		await db`DELETE FROM nossa_historical_windows WHERE scan_id=${scan!.id}`;
		await db`DELETE FROM nossa_historical_scans WHERE id=${scan!.id}`;
		await db`DELETE FROM users WHERE id=${actor!.id}`;
		await db.close();
	}
});

test('admin controls a persistent historical scan and a December update closes an August candidate', async () => {
	const dbUrl = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	if (!database) throw new Error('test_database_missing');
	const sql = new SQL(dbUrl);
	const apiSql = new SQL(dbUrl, { max: 1 });
	const origin = 'https://localhost';
	const path = '/api/admin/sync-control/historical-scans';
	const password = 'synthetic-history-password';
	const session = randomBytes(32).toString('base64url');
	const csrf = randomBytes(32).toString('base64url');
	const username = 'synthetic-historical-admin';
	const [role] = await database.select().from(schema.roles).where(eq(schema.roles.code, 'superadmin'));
	const [actor] = await database.insert(schema.users).values({
		username, displayName: username, roleId: role!.id, globalScope: false, passwordHash: await Bun.password.hash(password)
	}).returning();
	const actorId = actor!.id;
	let scanId: string | undefined;
	const incidents = ['HISTORICAL-CLOSED','HISTORICAL-UNSEEN','HISTORICAL-NONCUSTOMER','HISTORICAL-NEWER'];
	const controller = new AbortController();
	try {
		await createSession(database, actorId, hashSessionToken(session), new Date(Date.now() + 120_000));
		const [apiRole] = await sql`SELECT 1 FROM pg_roles WHERE rolname='dompis_api'`;
		if (apiRole) await apiSql`SET ROLE dompis_api`;
		const app = new Elysia().use(createNossaHistoricalScanRoutes(drizzle({ client: apiSql, schema }), origin));
		const headers = { cookie: `__Host-dompis_session=${session}; __Host-dompis_csrf=${csrf}`, origin,
			'x-csrf-token': csrf, 'content-type': 'application/json' };
		const get = (authenticated = true) => app.handle(new Request(origin + path, { headers: authenticated ? headers : {} }));
		const start = (fromMonth: string, currentPassword = password, csrfHeader = csrf) => app.handle(new Request(origin + path, {
			method: 'POST', headers: { ...headers, 'x-csrf-token': csrfHeader },
			body: JSON.stringify({ fromMonth, toMonth: '2026-08', currentPassword })
		}));
		const change = (action: 'pause' | 'resume', currentPassword?: string) => app.handle(new Request(origin + path + '/' + scanId, {
			method: 'PATCH', headers, body: JSON.stringify({ action, currentPassword })
		}));
		expect((await get(false)).status).toBe(401);
		expect((await get()).status).toBe(403);
		await database.update(schema.users).set({ globalScope: true }).where(eq(schema.users.id, actorId));
		expect((await start('2025-12')).status).toBe(400);
		expect((await start('2026-08', password, 'invalid')).status).toBe(403);
		expect((await start('2026-08', 'wrong')).status).toBe(403);
		const started = await start('2026-08');
		expect(started.status).toBe(202);
		scanId = ((await started.json()) as { id: string }).id;
		expect((await start('2026-08')).status).toBe(409);
		expect((await change('pause')).status).toBe(200);
		expect((await change('resume', 'wrong')).status).toBe(403);

		await sql`INSERT INTO public.tickets(incident,status,lifecycle,reported_at,status_at,
			data_origin,migrated_at,created_at,operational_bucket,kpi_seg,rule_version)
			SELECT v.incident,'BACKEND','open','2026-08-05 07:00:00+07',
				CASE WHEN v.incident='HISTORICAL-NEWER' THEN '2026-12-06 10:00:00+07'::timestamptz ELSE '2026-08-05 07:00:00+07'::timestamptz END,
				'legacy',now(),'2026-08-05 07:00:00+07',v.bucket,'unknown','synthetic'
			FROM (VALUES ('HISTORICAL-CLOSED','kpi_customer'),('HISTORICAL-UNSEEN','kpi_customer'),
				('HISTORICAL-NEWER','kpi_customer'),('HISTORICAL-NONCUSTOMER','unknown')) AS v(incident,bucket)`;
		await sql`INSERT INTO public.source_vlookup(value_id,jenis_tiket) VALUES (2000000001,'REGULER')`;
		const telemetry = createNossaRunTelemetry();
		const calls: string[] = [];
		await sql`CREATE VIEW public.nossa_review_positions AS SELECT stream,state FROM public.sync_checkpoints
			WHERE stream IN ('nossa_incident_review','nossa_week_review') WITH LOCAL CHECK OPTION`;
		await sql`INSERT INTO public.sync_checkpoints(stream) VALUES ('nossa_incident_review'),('nossa_week_review')`;
		const slot: Parameters<typeof processNossaHistoricalSlot>[1] = {
			canStart: () => true, telemetry: telemetry.snapshot,
			fetch: async (request) => {
				calls.push(request.dateFrom);
				telemetry.record({ type: 'request_http_finished', status: 200, http_response_ms: 1 });
				const inDecember = request.resource === 'nossa_closed' && request.dateFrom.startsWith('2026-12');
				const data = inDecember ? [incidents[0], incidents[2], incidents[3]].map(Incident => ({
					Incident, Status: 'CLOSED', Reported_Date: '2026-08-05 07:00:00', Status_Date: '2026-12-05 10:00:00'
				})) : [];
				const page = validateNossaWindowPageResponse(request, {
					ok: true, resource: request.resource, filters: [], generated_at: 'synthetic',
					meta: { limit: request.limit, offset: request.offset, count: data.length }, data
				});
				if (!page.ok) throw new Error(page.reason);
				return { ok: true, page };
			}
		};
		expect(await processNossaHistoricalSlot(sql, slot)).toBe(false);
		expect((await change('resume', password)).status).toBe(200);

		// Run the normal scheduler with the historical job queued. Polling both streams must happen before seed.
		await sql`UPDATE public.sync_control SET polling_enabled=true,requests_per_minute=40 WHERE singleton=true`;
		await sql`UPDATE public.sync_request_gate SET next_allowed_at='-infinity',auth_paused=false WHERE gate_key='nossa'`;
		const sources: string[] = [];
		let now = Date.now();
		let waits = 0;
		await runNossaPollScheduler({
			database: sql, signal: controller.signal, now: () => now,
			config: { ok: true, enabled: true, databaseUrl: dbUrl, baseUrl: 'https://bridge.example', apiKey: 'synthetic',
				apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ', requestsPerMinute: 40, discoveryMode: 'off' },
			wait: async (ms) => {
				now += ms;
				await sql`UPDATE public.sync_request_gate SET next_allowed_at='-infinity' WHERE gate_key='nossa'`;
				const [state] = await sql`SELECT seed_complete FROM public.nossa_historical_scans WHERE id=${scanId}::uuid`;
				if (state?.seed_complete || ++waits > 1000) controller.abort();
			},
			fetchImpl: async (input) => {
				const url = new URL(String(input));
				const resource = url.pathname.endsWith('/nossa-closed') ? 'nossa_closed' : 'nossa';
				sources.push(resource);
				const [state] = await sql`SELECT seed_complete FROM public.nossa_historical_scans WHERE id=${scanId}::uuid`;
				expect(state?.seed_complete).toBe(false);
				return Response.json({ ok: true, resource, filters: [], generated_at: 'synthetic', data: [],
					meta: { count: 0, offset: Number(url.searchParams.get('offset')), limit: Number(url.searchParams.get('limit')) } });
			}
		});
		expect(sources.slice(0, 2)).toEqual(['nossa','nossa_closed']);
		const [seed] = await sql`SELECT seed_complete FROM public.nossa_historical_scans WHERE id=${scanId}::uuid`;
		expect(seed?.seed_complete).toBe(true);
		expect(calls).toEqual([]);

		// A crashed process leaves a lease. Only an expired lease can be reclaimed.
		await sql`UPDATE public.nossa_historical_scans SET lease_token=uuidv7(),lease_until=now()+interval '5 minutes' WHERE id=${scanId}::uuid`;
		expect(await processNossaHistoricalSlot(sql, slot)).toBe(false);
		await sql`UPDATE public.nossa_historical_scans SET lease_until=now()-interval '1 second' WHERE id=${scanId}::uuid`;
		await Promise.all([processNossaHistoricalSlot(sql, slot), processNossaHistoricalSlot(sql, slot)]);
		expect(calls).toEqual(['2026-08-01 00:00:00']);
		expect(await processNossaHistoricalSlot(sql, slot)).toBe(false);

		await sql`UPDATE public.nossa_historical_scans SET next_request_at='-infinity' WHERE id=${scanId}::uuid`;
		await processNossaHistoricalSlot(sql, {
			...slot,
			fetch: async () => ({ ok: false, reason: 'rate_limited', retryAfterMs: 120_000 })
		});
		const [retry] = await sql`SELECT state, page_offset, retry_at > now()+interval '1 minute' AS backing_off
			FROM public.nossa_historical_windows WHERE scan_id=${scanId}::uuid AND month='2026-08' AND resource='nossa_closed'`;
		expect(retry).toEqual({ state: 'pending', page_offset: 0, backing_off: true });
		await sql`UPDATE public.nossa_historical_scans SET next_request_at='-infinity' WHERE id=${scanId}::uuid`;
		expect(await processNossaHistoricalSlot(sql, slot)).toBe(true);
		expect(calls[1]).toBe('2026-09-01 00:00:00');
		await sql`UPDATE public.nossa_historical_windows SET retry_at='-infinity' WHERE scan_id=${scanId}::uuid AND retry_at IS NOT NULL`;

		// A contended canonical writer must leave both the page and ticket changes uncommitted.
		await sql`UPDATE public.nossa_historical_windows SET state='observed'
			WHERE scan_id=${scanId}::uuid AND month<'2026-12' AND NOT (month='2026-08' AND resource='nossa_closed')`;
		const [augustClosed] = await sql`SELECT id FROM public.nossa_historical_windows
			WHERE scan_id=${scanId}::uuid AND month='2026-08' AND resource='nossa_closed'`;
		await sql`UPDATE public.nossa_historical_windows SET state='observed' WHERE id=${augustClosed!.id}::uuid`;
		await sql`UPDATE public.nossa_historical_windows SET state='observed'
			WHERE scan_id=${scanId}::uuid AND month='2026-12' AND resource='nossa'`;
		await sql`UPDATE public.nossa_historical_scans SET next_request_at='-infinity' WHERE id=${scanId}::uuid`;
		const acquired = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const lock = sql.begin(async tx => {
			await tx`SELECT pg_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0))`;
			acquired.resolve();
			await release.promise;
		});
		await acquired.promise;
		try {
			await processNossaHistoricalSlot(sql, slot);
		} finally {
			release.resolve();
			await lock;
		}
		const [writeFailed] = await sql`SELECT state, page_offset, reason FROM public.nossa_historical_windows
			WHERE scan_id=${scanId}::uuid AND month='2026-12' AND resource='nossa_closed'`;
		expect(writeFailed).toEqual({ state: 'pending', page_offset: 0, reason: 'database_write_failed' });
		expect((await sql`SELECT status FROM public.tickets WHERE incident='HISTORICAL-CLOSED'`)[0]?.status).toBe('BACKEND');
		calls.pop();
		await sql`UPDATE public.nossa_historical_scans SET next_request_at='-infinity' WHERE id=${scanId}::uuid`;
		await sql`UPDATE public.nossa_historical_windows SET state='pending',retry_at=NULL
			WHERE scan_id=${scanId}::uuid AND NOT (month='2026-08' AND resource='nossa')`;

		// Pause during an in-flight page invalidates the claim and leaves the offset safe to retry.
		await processNossaHistoricalSlot(sql, {
			...slot,
			fetch: async request => {
				expect((await change('pause')).status).toBe(200);
				return slot.fetch(request);
			}
		});
		const [pausedPage] = await sql`SELECT state,pages FROM public.nossa_historical_windows
			WHERE scan_id=${scanId}::uuid AND month='2026-08' AND resource='nossa_closed'`;
		expect(pausedPage).toEqual({ state: 'pending', pages: 0 });
		expect((await change('resume', password)).status).toBe(200);

		// Simulate resuming the last allowed offset of a dense month. A full page must split the range.
		const pages = Array.from({ length: 5 }, (_, index) => ({
			offset: index * 1000, limit: 1000, count: 1000, incidents: []
		}));
		await sql`UPDATE public.nossa_historical_windows SET page_offset=5000,page_history=${JSON.stringify(pages)}::jsonb
			WHERE scan_id=${scanId}::uuid AND month='2026-08' AND resource='nossa_closed'`;
		await sql`UPDATE public.nossa_historical_scans SET next_request_at='-infinity' WHERE id=${scanId}::uuid`;
		await processNossaHistoricalSlot(sql, {
			...slot,
			fetch: async request => {
				expect(request.offset).toBe(5000);
				const data = Array.from({ length: 1000 }, (_, index) => ({
					Incident: 'HIST-SATURATED-' + index, Status: 'CLOSED', Status_Date: '2026-08-15 10:00:00'
				}));
				const page = validateNossaWindowPageResponse(request, {
					ok: true, resource: request.resource, filters: [], generated_at: 'synthetic',
					meta: { count: 1000, offset: 5000, limit: 1000 }, data
				});
				if (!page.ok) throw new Error(page.reason);
				return { ok: true, page };
			}
		});
		const split = await sql`SELECT depth,state,start_at,end_at,page_offset FROM public.nossa_historical_windows
			WHERE scan_id=${scanId}::uuid AND month='2026-08' AND resource='nossa_closed' ORDER BY depth,start_at`;
		expect(split).toHaveLength(3);
		expect(split[0]).toMatchObject({ depth: 0, state: 'split' });
		expect(split[1]).toMatchObject({ depth: 1, state: 'pending', page_offset: 0 });
		expect(split[1]?.end_at).toEqual(split[2]?.start_at);
		expect(split[2]?.end_at).toEqual(split[0]?.end_at);

		// Advance the durable cooldown in the disposable DB instead of waiting one minute per fixture page.
		for (let turn = 0; turn < 30; turn++) {
			await sql`UPDATE public.nossa_historical_scans SET next_request_at='-infinity' WHERE id=${scanId}::uuid`;
			if (!await processNossaHistoricalSlot(sql, { ...slot, telemetry: () => ({ ...telemetry.snapshot(), upstreamAttempts: 1 }) })) break;
		}
		const callsWithoutCooldownBypass = calls.filter((_, index) => index !== 1);
		expect(callsWithoutCooldownBypass).toEqual([...callsWithoutCooldownBypass].sort());
		const status = await get();
		expect(status.status).toBe(200);
		const body = await status.json() as HistoricalScanSnapshot;
		expect(body.job).toMatchObject({ status: 'finished', counts: { unseen: 1, closed: 1, active: 0, review: 1 } });
		const ticketRows = await sql`SELECT incident,status FROM public.tickets WHERE incident=ANY(${incidents}::text[]) ORDER BY incident`;
		expect(ticketRows).toEqual([
			{ incident: incidents[0], status: 'CLOSED' }, { incident: incidents[3], status: 'BACKEND' },
			{ incident: incidents[2], status: 'BACKEND' }, { incident: incidents[1], status: 'BACKEND' }
		]);
		expect(JSON.stringify(body)).not.toContain(incidents[0]!);
	} finally {
		controller.abort();
		if (scanId) {
			await sql`DELETE FROM public.nossa_historical_candidates WHERE scan_id=${scanId}::uuid`;
			await sql`DELETE FROM public.nossa_historical_windows WHERE scan_id=${scanId}::uuid`;
			await sql`DELETE FROM public.nossa_historical_scans WHERE id=${scanId}::uuid`;
		}
		await sql`DELETE FROM public.ticket_status_events WHERE ticket_id IN (SELECT id FROM public.tickets WHERE incident=ANY(${incidents}::text[]))`;
		await sql`DELETE FROM public.nossa_ticket_watch WHERE ticket_id IN (SELECT id FROM public.tickets WHERE incident=ANY(${incidents}::text[]))`;
		await sql`DELETE FROM public.tickets WHERE incident=ANY(${incidents}::text[])`;
		await sql`DELETE FROM public.audit_events WHERE actor_id=${actorId}::uuid`;
		await sql`DELETE FROM public.users WHERE id=${actorId}::uuid`;
		await sql`DELETE FROM public.source_vlookup WHERE value_id=2000000001`;
		await sql`DELETE FROM public.sync_runs WHERE origin IN ('historical_review','scheduled_poll','weekly_review','open_inventory')`;
		await sql`DELETE FROM public.sync_checkpoints WHERE stream IN ('nossa_incident_review','nossa_week_review')`;
		await sql`DROP VIEW IF EXISTS public.nossa_review_positions`;
		await sql`UPDATE public.sync_control SET polling_enabled=false WHERE singleton=true`;
		await apiSql.close();
		await sql.close();
	}
}, 20_000);
