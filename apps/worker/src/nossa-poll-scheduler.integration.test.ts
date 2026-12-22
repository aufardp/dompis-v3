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
			FROM public.sync_runs WHERE stream='open' AND origin='scheduled_poll'`;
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
