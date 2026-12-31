import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { runNossaPollScheduler } from './nossa-poll-scheduler';

const databaseUrl = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);

test('polls open and closed before reviewing a watched incident through the durable gate', async () => {
	const database = new SQL(databaseUrl, { max: 1 });
	const controller = new AbortController();
	const catalogValueId = 2_000_000_000;
	const incident = 'TEST-GATE-INCIDENT';
	const discovered = 'TEST-ZZ-DISCOVERY';
	let physicalRequests = 0;
	const backgroundStarts: number[] = [];
	let runIds: string[] = [];
	try {
		await database`UPDATE public.nossa_reconciliation SET enabled=true,seed_after=NULL,seed_complete=false`;
		await database`UPDATE public.sync_control SET polling_enabled=true,requests_per_minute=50 WHERE singleton=true`;
		await database`UPDATE public.sync_request_gate SET next_allowed_at='-infinity'::timestamptz,
			lease_token=NULL, lease_until=NULL, auth_paused=false, consecutive_failures=0,
			circuit_until=NULL, updated_at=clock_timestamp() WHERE gate_key='nossa'`;
		await database`INSERT INTO public.source_vlookup(value_id,jenis_tiket,customer_type_key,jenis_tiket_2_val,realm_b2b,flag_1)
			VALUES(${catalogValueId},'REGULER',NULL,NULL,NULL,NULL)`;
		await database`CREATE VIEW public.nossa_review_positions AS SELECT stream,state FROM public.sync_checkpoints
			WHERE stream IN ('nossa_incident_review','nossa_week_review') WITH LOCAL CHECK OPTION`;
		await database`INSERT INTO public.sync_checkpoints(stream) VALUES ('nossa_incident_review'),('nossa_week_review')`;
		await database`INSERT INTO public.tickets(incident,status,lifecycle,data_origin,migrated_at,operational_bucket,kpi_seg,rule_version)
			VALUES(${incident},'BACKEND','open','legacy',clock_timestamp(),'unknown','unknown','synthetic')`;
		await runNossaPollScheduler({
			database,
			config: {
				ok: true, enabled: true, databaseUrl, baseUrl: 'https://bridge.example', apiKey: 'synthetic',
				apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ', requestsPerMinute: 50, discoveryMode: 'canary'
			},
			signal: controller.signal,
			fetchImpl: async (input) => {
				physicalRequests += 1;
				const url = new URL(String(input));
				const resource = url.pathname.endsWith('/nossa-closed') ? 'nossa_closed' : 'nossa';
				expect(url.pathname.endsWith(resource === 'nossa' ? '/nossa' : '/nossa-closed')).toBe(true);
				const requestedIncident = url.searchParams.get('incident');
				if (requestedIncident !== null) {
					expect(requestedIncident).toBe(incident);
					backgroundStarts.push(performance.now());
				}
				if (physicalRequests === 1) {
					expect(resource).toBe('nossa');
					expect(url.search).toBe('?limit=100&offset=0');
					return Response.json({ ok: true, resource, filters: [], generated_at: 'synthetic',
						meta: { count: 1, limit: 100, offset: 0 }, data: [{ Incident: discovered, Status: 'BACKEND', Status_Date: new Date().toISOString() }] });
				}
				if (physicalRequests === 2) {
					expect(url.searchParams.has('date_from')).toBe(true);
					const [row] = await database`SELECT status FROM tickets WHERE incident=${discovered}`;
					expect(row?.status).toBe('BACKEND');
				}
				if (physicalRequests === 3) {
					expect(resource).toBe('nossa_closed');
					const from = url.searchParams.get('date_from');
					const to = url.searchParams.get('date_to');
					expect(Date.parse(`${to?.replace(' ', 'T')}+07:00`) -
						Date.parse(`${from?.replace(' ', 'T')}+07:00`)).toBe(86_400_000);
				}
				if (physicalRequests >= 4) {
					expect(requestedIncident).toBe(incident);
					expect(resource).toBe(physicalRequests === 4 ? 'nossa' : 'nossa_closed');
				}
				if (physicalRequests >= 5) controller.abort();
				return Response.json({ ok: true, resource,
					filters: requestedIncident === null ? [] : { incident: requestedIncident }, generated_at: 'synthetic',
					meta: { count: 0, limit: Number(url.searchParams.get('limit')), offset: Number(url.searchParams.get('offset')) }, data: [] });
			}
		});
		const runs = await database`SELECT id, stream, status, origin, error_code FROM public.sync_runs ORDER BY started_at DESC LIMIT 4` as Array<{
			readonly id: string;
			readonly stream: string;
			readonly status: string;
			readonly origin: string;
			readonly error_code: string | null;
		}>;
		runIds = runs.map((run) => run.id);
		expect(runs).toHaveLength(4);
		expect(runs.map(({ stream }) => stream).sort()).toEqual(['closed', 'closed', 'open', 'open']);
		expect(runs.map(({ origin }) => origin).sort()).toEqual([
			'reconciliation', 'reconciliation', 'scheduled_poll', 'scheduled_poll'
		]);
		for (const run of runs) {
			expect(run).toMatchObject({ status: 'partial', error_code: 'coverage_unproven' });
		}
		const [discovery] = await database`SELECT CASE
			WHEN jsonb_typeof(discovery_summary) = 'string' THEN (discovery_summary #>> '{}')::jsonb
			ELSE discovery_summary
			END AS summary
			FROM public.sync_runs WHERE id=${runs.find(run => run.stream === 'open' && run.origin === 'scheduled_poll')!.id}::uuid`;
		expect(discovery.summary).toMatchObject({ mode: 'canary', committed: 1, inserted: 1, outsideScan: 1 });
		expect(discovery.summary.fetchToFirstInsertMs).toBeGreaterThanOrEqual(0);
		expect(discovery.summary.fetchToFirstInsertMs).toBe(discovery.summary.fetchToCommitMs);
		const [gate] = await database`SELECT lease_token IS NULL AS lease_clear,
			next_allowed_at > clock_timestamp() AS spacing_reserved FROM public.sync_request_gate WHERE gate_key='nossa'`;
		expect(gate).toEqual({ lease_clear: true, spacing_reserved: true });
		expect(physicalRequests).toBe(5);
		expect(backgroundStarts[1]! - backgroundStarts[0]!).toBeGreaterThanOrEqual(7500);
		const [watch] = await database`SELECT w.reason,w.attempts FROM nossa_ticket_watch w JOIN tickets t ON t.id=w.ticket_id WHERE t.incident=${incident}`;
		expect(watch).toEqual({ reason: 'closed_no_confirmation', attempts: 2 });

	} finally {
		await database`DELETE FROM public.ticket_status_events WHERE ticket_id IN (SELECT id FROM public.tickets WHERE incident IN (${incident},${discovered}))`;
		await database`DELETE FROM public.tickets WHERE incident IN (${incident},${discovered})`;
		for (const runId of runIds) await database`DELETE FROM public.sync_runs WHERE id=${runId}::uuid`;
		await database`DELETE FROM public.sync_checkpoints WHERE stream IN ('nossa_incident_review','nossa_week_review')`;
		await database`DROP VIEW IF EXISTS public.nossa_review_positions`;
		await database`DELETE FROM public.source_vlookup WHERE value_id=${catalogValueId}`;
		await database`UPDATE public.sync_request_gate SET next_allowed_at='-infinity'::timestamptz,
			lease_token=NULL, lease_until=NULL, auth_paused=false, consecutive_failures=0,
			circuit_until=NULL, updated_at=clock_timestamp() WHERE gate_key='nossa'`;
		await database`UPDATE public.sync_control SET polling_enabled=false,requests_per_minute=20 WHERE singleton=true`;
		await database`UPDATE public.nossa_reconciliation SET enabled=false,seed_after=NULL,seed_complete=false,gap_checked_at=NULL`;
		await database.close();
	}
}, 30_000);

test('Focus starts the next incident lookup six seconds after the prior request started', async () => {
	const db = new SQL(databaseUrl, { max: 1 });
	const stop = new AbortController();
	const startedAt = new Date();
	const calls: string[] = [];
	const manualStarts: number[] = [];
	const incident = 'TEST-FOCUS-SLOT';
	let actorId: string | undefined;
	let batchId: string | undefined;
	try {
		const [actor] = await db`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
			SELECT 'synthetic-focus-slot','Synthetic','synthetic',id,true FROM roles WHERE code='superadmin' RETURNING id`;
		actorId = actor.id as string;
		const [batch] = await db`INSERT INTO sync_ingestion_batches(created_by,request_id,request_hash,total_items,expires_at)
			VALUES(${actorId}::uuid,gen_random_uuid(),decode(repeat('00',32),'hex'),1,now()+interval '1 hour') RETURNING id`;
		batchId = batch.id as string;
		await db`INSERT INTO sync_ingestion_batch_items(batch_id,incident,position) VALUES(${batchId}::uuid,${incident},0)`;
		await db`INSERT INTO source_vlookup(value_id,jenis_tiket) VALUES(2000000049,'REGULER')`;
		await db`UPDATE sync_control SET polling_enabled=true,requests_per_minute=40,
			incident_focus_until=now()+interval '15 minutes',incident_focus_batch_id=${batchId}::uuid WHERE singleton`;
		await db`UPDATE sync_request_gate SET next_allowed_at='-infinity',auth_paused=false,consecutive_failures=0,
			circuit_until=NULL,lease_until=NULL,lease_token=NULL WHERE gate_key='nossa'`;
		await runNossaPollScheduler({
			database: db, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(18_000)]),
			config: { ok: true, enabled: true, databaseUrl, baseUrl: 'https://bridge.example', apiKey: 'synthetic',
				apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ', requestsPerMinute: 40 },
			fetchImpl: async input => {
				const url = new URL(String(input));
				const resource = url.pathname.endsWith('/nossa-closed') ? 'nossa_closed' : 'nossa';
				const manual = url.searchParams.get('incident');
				calls.push(manual ? `manual:${resource}` : resource);
				if (manual) {
					expect(manual).toBe(incident);
					manualStarts.push(Date.now());
					if (manualStarts.length === 1) await Bun.sleep(3000);
					else stop.abort();
				}
				return Response.json({ ok: true, resource, filters: manual ? { incident: manual } : [],
					meta: { count: 0, limit: Number(url.searchParams.get('limit')), offset: 0 }, data: [], generated_at: 'synthetic' });
			}
		});
		expect(calls).toEqual(['nossa', 'nossa_closed', 'manual:nossa', 'manual:nossa_closed']);
		expect(manualStarts[1]! - manualStarts[0]!).toBeGreaterThanOrEqual(6000);
		expect(manualStarts[1]! - manualStarts[0]!).toBeLessThan(9500);
		const [item] = await db`SELECT status,attempts FROM sync_ingestion_batch_items WHERE batch_id=${batchId}::uuid`;
		expect(item).toEqual({ status: 'not_found', attempts: 2 });
	} finally {
		await db`UPDATE sync_control SET polling_enabled=false,requests_per_minute=20,
			incident_focus_until=NULL,incident_focus_batch_id=NULL WHERE singleton`;
		if (batchId) await db`DELETE FROM sync_ingestion_batches WHERE id=${batchId}::uuid`;
		if (actorId) await db`DELETE FROM users WHERE id=${actorId}::uuid`;
		await db`DELETE FROM source_vlookup WHERE value_id=2000000049`;
		await db`DELETE FROM sync_runs WHERE started_at>=${startedAt} AND origin IN ('scheduled_poll','incident_review')`;
		await db`UPDATE sync_request_gate SET next_allowed_at='-infinity' WHERE gate_key='nossa'`;
		await db.close();
	}
}, 20_000);

test('stops Open after a discovery 429 and lets the next polling stream resume through the shared gate', async () => {
	const database = new SQL(databaseUrl, { max: 1 });
	const controller = new AbortController();
	const requests: string[] = [];
	const startedAt = new Date();
	const catalogValueId = 2_000_000_001;
	try {
		await database`INSERT INTO source_vlookup(value_id,jenis_tiket) VALUES(${catalogValueId},'REGULER')`;
		await database`UPDATE sync_control SET polling_enabled=true, requests_per_minute=40 WHERE singleton`;
		await database`UPDATE sync_request_gate SET next_allowed_at='-infinity', auth_paused=false, circuit_until=NULL
			WHERE gate_key='nossa'`;
		await runNossaPollScheduler({
			database,
			config: {
				ok: true, enabled: true, databaseUrl, baseUrl: 'https://bridge.example', apiKey: 'synthetic',
				apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ', requestsPerMinute: 40, discoveryMode: 'canary'
			},
			signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
			fetchImpl: async (input) => {
				const url = new URL(String(input));
				requests.push(url.pathname.split('/').at(-1) ?? '');
				if (requests.length === 1) return new Response(null, { status: 429, headers: { 'retry-after': '1' } });
				controller.abort();
				return Response.json({ ok: true, resource: 'nossa_closed', filters: [], generated_at: 'synthetic',
					meta: { count: 0, limit: 1000, offset: 0 }, data: [] });
			}
		});
		expect(requests).toEqual(['nossa', 'nossa-closed']);
		const [open] = await database`SELECT error_code, upstream_attempts, http_429 FROM sync_runs
			WHERE origin='scheduled_poll' AND stream='open' AND started_at >= ${startedAt}
			ORDER BY started_at DESC LIMIT 1`;
		expect(open).toEqual({ error_code: 'rate_limited', upstream_attempts: 1, http_429: 1 });
	} finally {
		await database`DELETE FROM source_vlookup WHERE value_id=${catalogValueId}`;
		await database`DELETE FROM sync_runs WHERE origin='scheduled_poll' AND started_at >= ${startedAt}`;
		await database`UPDATE sync_control SET polling_enabled=false, requests_per_minute=20 WHERE singleton`;
		await database`UPDATE sync_request_gate SET next_allowed_at='-infinity' WHERE gate_key='nossa'`;
		await database.close();
	}
}, 10_000);

test('schedules the retry of an incomplete Recovery Window after both regular polls', async () => {
	const db = new SQL(databaseUrl, { max: 1 });
	const stop = new AbortController();
	const start = new Date('2026-12-26T00:00:00Z');
	const end = new Date('2026-12-26T00:00:02Z');
	const startedAt = new Date();
	const requests: string[] = [];
	const [window] = await db`INSERT INTO nossa_recovery_windows (stream,start_at,end_at,cursor_at,state)
		VALUES ('open',${start},${end},${end},'incomplete') RETURNING id`;
	try {
		await db`INSERT INTO nossa_recovery_retries(window_id,start_at,end_at,reason)
			VALUES(${window!.id},${start},${end},'rejected_observations')`;
		await db`INSERT INTO source_vlookup(value_id,jenis_tiket) SELECT 2000000049,'REGULER' WHERE NOT EXISTS (SELECT 1 FROM source_vlookup)`;
		await db`UPDATE nossa_reconciliation SET enabled=true,seed_complete=true WHERE singleton`;
		await db`UPDATE sync_control SET polling_enabled=true,requests_per_minute=40 WHERE singleton`;
		await db`UPDATE sync_request_gate SET next_allowed_at='-infinity',auth_paused=false,consecutive_failures=0,
			circuit_until=NULL,lease_until=NULL,lease_token=NULL WHERE gate_key='nossa'`;
		await runNossaPollScheduler({
			database: db, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(25_000)]),
			config: { ok: true, enabled: true, databaseUrl, baseUrl: 'https://bridge.example', apiKey: 'synthetic',
				apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ', requestsPerMinute: 40, recoveryRetry: true },
			wait: async milliseconds => {
				if (requests.includes('gap-retry')) stop.abort();
				else await Bun.sleep(milliseconds);
			},
			fetchImpl: async input => {
				const url = new URL(String(input));
				const resource = url.pathname.endsWith('/nossa-closed') ? 'nossa_closed' : 'nossa';
				const dateFrom = url.searchParams.get('date_from');
				const dateTo = url.searchParams.get('date_to');
				requests.push(dateFrom === '2026-12-26 07:00:00' ? 'gap-retry' : resource);
				return Response.json({ ok: true, resource, meta: { limit: 1000, offset: 0, count: 0 },
					generated_at: 'synthetic', filters: { date_from: dateFrom, date_to: dateTo }, data: [] });
			}
		});
		expect(requests).toEqual(['nossa', 'nossa_closed', 'gap-retry']);
		const [stored] = await db`SELECT state FROM nossa_recovery_windows WHERE id=${window!.id}`;
		expect(stored?.state).toBe('observed');
	} finally {
		await db`DELETE FROM nossa_recovery_windows WHERE id=${window!.id}`;
		await db`DELETE FROM source_vlookup WHERE value_id=2000000049`;
		await db`DELETE FROM sync_runs WHERE started_at>=${startedAt} AND origin IN ('scheduled_poll','weekly_review')`;
		await db`UPDATE sync_control SET polling_enabled=false,requests_per_minute=20 WHERE singleton`;
		await db`UPDATE nossa_reconciliation SET enabled=false,seed_complete=false,gap_checked_at=NULL WHERE singleton`;
		await db.close();
	}
}, 30_000);

test('schedules one recovery page after polling Open and Closed through the shared gate', async () => {
	const db = new SQL(databaseUrl, { max: 1 });
	const actor = crypto.randomUUID();
	const incident = 'TEST-RECOVERY-SCHEDULER';
	const calls: string[] = [];
	const stop = new AbortController();
	const startedAt = new Date();
	let jobId: string | undefined;
	try {
		const [user] = await db`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
			SELECT ${'recovery-' + actor},'Synthetic scheduler','synthetic',id,true FROM roles
			WHERE code='superadmin' RETURNING id`;
		const [job] = await db`INSERT INTO nossa_full_open_recovery_jobs
			(request_id,created_by,from_date,start_at,end_at,cutoff_at,frontier_at)
			VALUES (${crypto.randomUUID()}::uuid,${user.id}::uuid,'2026-01-01','2026-01-01 00:00+07',
				'2026-01-02 00:00+07','2026-01-02 00:00+07','2026-01-01 00:00+07') RETURNING id`;
		jobId = job.id;
		await db`INSERT INTO source_vlookup(value_id,jenis_tiket) SELECT 2000000048,'REGULER'
			WHERE NOT EXISTS (SELECT 1 FROM source_vlookup)`;
		await db`CREATE VIEW public.nossa_review_positions AS SELECT stream,state FROM public.sync_checkpoints
			WHERE stream IN ('nossa_incident_review','nossa_week_review') WITH LOCAL CHECK OPTION`;
		await db`INSERT INTO sync_checkpoints(stream) VALUES ('nossa_incident_review'),('nossa_week_review')`;
		await db`UPDATE nossa_reconciliation SET enabled=true,seed_complete=true WHERE singleton`;
		await db`UPDATE sync_control SET polling_enabled=true,requests_per_minute=40 WHERE singleton`;
		await db`UPDATE sync_request_gate SET next_allowed_at='-infinity',auth_paused=false,consecutive_failures=0,
			circuit_until=NULL,lease_until=NULL,lease_token=NULL WHERE gate_key='nossa'`;
		await runNossaPollScheduler({
			database: db, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(65_000)]),
			config: { ok: true, enabled: true, databaseUrl, baseUrl: 'https://bridge.example', apiKey: 'synthetic',
				apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ', requestsPerMinute: 40, fullOpenRecovery: true, fullOpenRecoveryRate: 1 },
			wait: async milliseconds => {
				if (calls.includes('recovery')) stop.abort();
				else await Bun.sleep(milliseconds);
			},
			fetchImpl: async input => {
				const url = new URL(String(input));
				const resource = url.pathname.endsWith('/nossa-closed') ? 'nossa_closed' : 'nossa';
				const limit = Number(url.searchParams.get('limit'));
				const offset = Number(url.searchParams.get('offset'));
				const recovery = limit === 250;
				calls.push(recovery ? 'recovery' : resource);
				const data = recovery ? [{ Incident: incident, Status: 'BACKEND', Source: 'CUSTOMER',
					Reported_Date: '2026-01-01 00:00:00', Status_Date: '2026-01-01 01:00:00' }] : [];
				return Response.json({ ok: true, resource, meta: { limit, offset, count: data.length }, generated_at: 'synthetic',
					filters: { date_from: url.searchParams.get('date_from'), date_to: url.searchParams.get('date_to') }, data });
			}
		});
		expect(calls.slice(0, 2)).toEqual(['nossa', 'nossa_closed']);
		expect(calls.filter(call => call === 'recovery')).toHaveLength(1);
		const [summary] = await db`SELECT counters,last_commit_at FROM nossa_full_open_recovery_jobs WHERE id=${jobId}::uuid`;
		expect(summary).toMatchObject({ counters: { inserted: 1, requests: 1, windowsObserved: 1 } });
		expect(summary.last_commit_at).toBeInstanceOf(Date);
		const [run] = await db`SELECT upstream_attempts,http_successes FROM sync_runs WHERE origin='full_open_recovery'
			AND started_at>=${startedAt} ORDER BY started_at DESC LIMIT 1`;
		expect(run).toEqual({ upstream_attempts: 1, http_successes: 1 });
	} finally {
		if (jobId) await db`UPDATE nossa_full_open_recovery_jobs SET status='cancelled',lease_until=NULL,lease_token=NULL
			WHERE id=${jobId}::uuid AND status IN ('queued','running','paused')`;
		await db`DELETE FROM ticket_status_events WHERE ticket_id IN (SELECT id FROM tickets WHERE incident=${incident})`;
		await db`DELETE FROM tickets WHERE incident=${incident}`;
		await db`DELETE FROM source_vlookup WHERE value_id=2000000048`;
		await db`DELETE FROM sync_runs WHERE started_at >= ${startedAt} AND origin IN ('scheduled_poll','weekly_review','full_open_recovery')`;
		await db`UPDATE sync_control SET polling_enabled=false,requests_per_minute=20 WHERE singleton`;
		await db`UPDATE nossa_reconciliation SET enabled=false,seed_complete=false,gap_checked_at=NULL WHERE singleton`;
		await db`DELETE FROM sync_checkpoints WHERE stream IN ('nossa_incident_review','nossa_week_review')`;
		await db`DROP VIEW IF EXISTS public.nossa_review_positions`;
		await db.close();
	}
}, 70_000);

test('CSV focus follows the live polls and keeps the normal background request spacing', async () => {
	const db = new SQL(databaseUrl, { max: 1 });
	const stop = new AbortController();
	const startedAt = new Date();
	const incident = 'TEST-CSV-FOCUS';
	const calls: string[] = [];
	const csvStarts: number[] = [];
	let actorId: string | undefined;
	try {
		const [actor] = await db<{ id: string }[]>`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
			SELECT 'synthetic-csv-focus','Synthetic','synthetic',id,true FROM roles WHERE code='superadmin' RETURNING id`;
		actorId = actor!.id;
		const [job] = await db<{ id: string }[]>`INSERT INTO nossa_incident_csv_jobs(created_by,file_digest,status,expected_rows,uploaded_rows,unique_rows)
			VALUES(${actorId}::uuid,repeat('a',64),'queued',1,1,1) RETURNING id`;
		await db`INSERT INTO nossa_incident_csv_items(job_id,position,incident) VALUES(${job!.id}::uuid,1,${incident})`;
		await db`INSERT INTO source_vlookup(value_id,jenis_tiket) VALUES(2000000056,'REGULER')`;
		await db`UPDATE sync_control SET polling_enabled=true,requests_per_minute=40,incident_focus_until=now()+interval '24 hours',
			incident_focus_csv_job_id=${job!.id}::uuid,incident_focus_csv_revision=0 WHERE singleton`;
		await db`UPDATE sync_request_gate SET next_allowed_at='-infinity',auth_paused=false,consecutive_failures=0,
			circuit_until=NULL,lease_until=NULL,lease_token=NULL WHERE gate_key='nossa'`;
		await runNossaPollScheduler({
			database: db, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(22_000)]),
			config: { ok: true, enabled: true, databaseUrl, baseUrl: 'https://bridge.example', apiKey: 'synthetic',
				apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ', requestsPerMinute: 40, incidentCsv: true },
			fetchImpl: async input => {
				const url = new URL(String(input));
				const resource = url.pathname.endsWith('/nossa-closed') ? 'nossa_closed' : 'nossa';
				const lookup = url.searchParams.get('incident');
				calls.push(lookup ? 'csv:' + resource : resource);
				if (lookup) {
					expect(lookup).toBe(incident);
					csvStarts.push(Date.now());
				}
				if (csvStarts.length === 2) stop.abort();
				return Response.json({ ok: true, resource, filters: lookup ? { incident: lookup } : [], generated_at: 'synthetic',
					meta: { count: 0, limit: Number(url.searchParams.get('limit')), offset: 0 }, data: [] });
			}
		});
		expect(calls).toEqual(['nossa', 'nossa_closed', 'csv:nossa', 'csv:nossa_closed']);
		expect(csvStarts[1]! - csvStarts[0]!).toBeGreaterThanOrEqual(7500);
		const [row] = await db`SELECT i.status,i.attempts FROM sync_ingestion_batch_items i
			JOIN sync_ingestion_batches b ON b.id=i.batch_id WHERE b.csv_import AND i.incident=${incident}`;
		expect(row).toEqual({ status: 'not_found', attempts: 2 });
	} finally {
		await db`UPDATE sync_control SET polling_enabled=false,requests_per_minute=20,incident_focus_until=NULL,
			incident_focus_csv_job_id=NULL,incident_focus_csv_revision=NULL WHERE singleton`;
		if (actorId) await db`DELETE FROM users WHERE id=${actorId}::uuid`;
		await db`DELETE FROM source_vlookup WHERE value_id=2000000056`;
		await db`DELETE FROM sync_runs WHERE started_at>=${startedAt} AND origin IN ('scheduled_poll','incident_review')`;
		await db`UPDATE sync_request_gate SET next_allowed_at='-infinity' WHERE gate_key='nossa'`;
		await db.close();
	}
}, 24_000);
