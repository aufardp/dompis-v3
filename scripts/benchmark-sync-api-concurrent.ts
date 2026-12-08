import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { resolveScratchApiTarget } from './dase/benchmark-target';
import { comparePriorityTopN } from './dase/benchmark-priority-topn';
import { isDaseApiFixtureSize, isDaseApiFixtureWorkzoneCount } from './dase/fixture-sizes';
import { isSemestaSummaryFacts, semestaSummaryMatches, type SemestaSummaryFacts } from './dase/semesta-summary-parity';
import { parseProcessResourceSample, summarizeResourceSamples, type ProcessResourceSample, type ResourceSample } from './dase/resource-samples';
import { getVerifiedTestDatabaseUrl } from '../packages/db/src/test-database-guard';
import { writeNossaTicketBatch } from '../packages/db/src/nossa-ticket-writer';

const name = 'dompis_v3_test_dase_api';
const url = getVerifiedTestDatabaseUrl(Bun.env.DASE_API_BENCH_DATABASE_URL, name);
const apiTarget = await resolveScratchApiTarget(Bun.argv[2] ?? '');
const apiPath = apiTarget.apiPath;
const db = new SQL({ url, max: 1 });
const baseUrl = 'http://127.0.0.1:39891';
const durationMs = 15_000;
const pacing = Bun.argv[3] ?? 'aligned';
const topNMode = Bun.env.DASE_API_TOPN_MODE ?? 'false';
const currentRollups = Bun.env.TICKET_CURRENT_ROLLUPS === 'true';
const currentPrefix = Bun.env.TICKET_CURRENT_PREFIX === 'true';
const profile = Bun.env.DASE_API_PROFILE === 'true';
const sqlOnly = Bun.env.DASE_PRIORITY_PLAN_ONLY === 'true';
const parityOnly = Bun.env.DASE_API_PARITY_ONLY === 'true';
const fixtureRows = Number(Bun.env.DASE_API_FIXTURE_ROWS ?? 100000);
const fixtureWorkzones = Number(Bun.env.DASE_API_FIXTURE_WORKZONES ?? 32);
const dateProfile = Bun.env.DASE_API_DATE_PROFILE ?? 'dense';
if (dateProfile !== 'dense' && dateProfile !== 'history') throw new Error('dase_invalid_date_profile');
const reportedHours = dateProfile === 'history' ? 1095 * 24 : 900;
const poolMax = Number(Bun.env.DASE_API_POOL_MAX ?? 32);
const scopeLevel = Bun.env.DASE_API_SCOPE_LEVEL ?? 'area';
const vusTiers = (Bun.env.DASE_API_VU_TIERS ?? '20,80,200').split(',').map((value) => Number(value.trim()));
if (!isDaseApiFixtureSize(fixtureRows, parityOnly)) {
	throw new Error('dase_invalid_fixture_size');
}
if (!isDaseApiFixtureWorkzoneCount(fixtureWorkzones)) throw new Error('dase_invalid_fixture_workzone_count');
if (!['false', 'true', 'shadow'].includes(topNMode)) throw new Error('dase_invalid_topn_mode');
if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 64) throw new Error('dase_invalid_pool_max');
if (!['area','region','branch','service_area','workzone','global'].includes(scopeLevel)) throw new Error('dase_invalid_scope_level');
if (vusTiers.length === 0 || vusTiers.some((value) => !Number.isInteger(value) || value < 1 || value > 200) ||
	new Set(vusTiers).size !== vusTiers.length) {
	throw new Error('dase_invalid_vu_tiers');
}
if (pacing !== 'aligned' && pacing !== 'staggered') throw new Error('dase_invalid_load_pacing');
let api: ReturnType<typeof Bun.spawn> | undefined;
let apiOutput: Promise<void> | undefined;
const days = { from: '2026-11-05', to: '2026-12-04' };
const percentile = (sorted: readonly number[], fraction: number) => sorted[Math.ceil(sorted.length * fraction) - 1] ?? null;
const routeSelection = Bun.env.DASE_API_ROUTE_SET?.split(',').map((value) => value.trim()).filter(Boolean);

try {
	const [target] = await db`SELECT current_database() AS name, current_user AS role_name, inet_server_addr() IS NULL AS socket,
		current_setting('port') AS port,current_setting('listen_addresses') AS addresses,
		(SELECT count(*)::int FROM public.tickets) AS tickets`;
	if (target?.name !== name || target.socket !== true || target.port !== '55473' || target.addresses !== '' || target.tickets !== 0) {
		throw new Error('dase_api_benchmark_target_rejected');
	}
	const [area] = await db`INSERT INTO public.areas(code,name) VALUES('DASE-A','Synthetic') RETURNING id`;
	const zones = await db`WITH r AS (
		INSERT INTO public.regions(area_id,code,name) VALUES(${area.id}::uuid,'DASE-R','Synthetic') RETURNING id
	), b AS (
		INSERT INTO public.branches(region_id,code,name) SELECT id,'DASE-B','Synthetic' FROM r RETURNING id
	), sa AS (
		INSERT INTO public.service_areas(branch_id,code,name) SELECT id,'DASE-SA','Synthetic' FROM b RETURNING id
	) INSERT INTO public.workzones(service_area_id,code,name)
		SELECT id,'DASE-W-'||i,'Synthetic' FROM sa CROSS JOIN generate_series(1,${fixtureWorkzones}::int) i RETURNING id::text,code`;
	const workzone = zones[0]?.id;
	if (typeof workzone !== 'string') throw new Error('dase_api_benchmark_zone_missing');
	const [scopeParents] = await db`SELECT r.id::text AS region_id,b.id::text AS branch_id,sa.id::text AS service_area_id
		FROM public.workzones w JOIN public.service_areas sa ON sa.id=w.service_area_id
		JOIN public.branches b ON b.id=sa.branch_id JOIN public.regions r ON r.id=b.region_id
		WHERE w.id=${workzone}::uuid`;
	if (!scopeParents) throw new Error('dase_api_benchmark_scope_missing');
	const token = randomBytes(32).toString('base64url');
	const tokenHash = '\\x' + createHash('sha256').update(token).digest('hex');
	const [user] = await db`INSERT INTO public.users(username,display_name,password_hash,role_id,global_scope)
		SELECT 'dase-fixture','Synthetic','invalid-for-login',id,${scopeLevel === 'global'} FROM public.roles WHERE code='superadmin' RETURNING id`;
	if (scopeLevel === 'area') await db`INSERT INTO public.user_scopes(user_id,area_id) VALUES(${user.id}::uuid,${area.id}::uuid)`;
	if (scopeLevel === 'region') await db`INSERT INTO public.user_scopes(user_id,region_id) VALUES(${user.id}::uuid,${scopeParents.region_id}::uuid)`;
	if (scopeLevel === 'branch') await db`INSERT INTO public.user_scopes(user_id,branch_id) VALUES(${user.id}::uuid,${scopeParents.branch_id}::uuid)`;
	if (scopeLevel === 'service_area') await db`INSERT INTO public.user_scopes(user_id,service_area_id) VALUES(${user.id}::uuid,${scopeParents.service_area_id}::uuid)`;
	if (scopeLevel === 'workzone') await db`INSERT INTO public.user_scopes(user_id,workzone_id) VALUES(${user.id}::uuid,${workzone}::uuid)`;
	await db`INSERT INTO public.sessions(user_id,token_hash,expires_at)
		VALUES(${user.id}::uuid,${tokenHash}::bytea,now()+interval '1 hour')`;
	await db`INSERT INTO public.tickets (incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,closed_at,
		operational_bucket,kpi_seg,rule_version)
		SELECT 'SYN-'||i,w.id,CASE WHEN i%10<7 THEN 'BACKEND' ELSE 'CLOSED' END,
		CASE WHEN i%10<7 THEN 'open' ELSE 'closed' END,'legacy',now(),
		'2026-12-04 08:00:00+07'::timestamptz - i%${reportedHours}::int * interval '1 hour',
		CASE WHEN i%10>=7 THEN now() - (i / 10 % 720) * interval '1 hour' END,
		'kpi_customer','b2c','dase-api-fixture' FROM generate_series(1,${fixtureRows}::int) i
		JOIN public.workzones w ON w.code='DASE-W-'||((i-1)%${fixtureWorkzones}+1)`;
	await db`SELECT public.rebuild_ticket_workzone_rollups()`;
	await db`ANALYZE public.tickets`;
	if (sqlOnly) {
		await comparePriorityTopN(db, area.id);
	} else {
		const occupied = await fetch(baseUrl+'/health/live', { signal:AbortSignal.timeout(300) })
			.then(() => true, () => false);
		if (occupied) throw new Error('dase_api_benchmark_port_in_use');
		api = Bun.spawn([process.execPath,'--no-env-file',resolve(import.meta.dir,'dase/api-resource-runner.ts'),apiPath], {
			cwd: apiTarget.projectRoot,
			env: { DATABASE_URL:url, PGUSER:String(target.role_name), USER:String(target.role_name), APP_ORIGIN:baseUrl,
				API_HOST:'127.0.0.1', API_PORT:'39891', DATABASE_POOL_MAX:String(poolMax),
				TICKET_CURRENT_ROLLUPS:String(currentRollups), TICKET_CURRENT_PREFIX:String(currentPrefix),
				DASE_PRIORITY_TOPN:topNMode, DASE_PRIORITY_DEBUG:Bun.env.DASE_PRIORITY_DEBUG ?? 'false' },
			stdout:'pipe', stderr:Bun.env.DASE_API_DEBUG === 'true' ? 'inherit' : 'ignore'
		});
		const processSamples: ProcessResourceSample[] = [];
		if (!(api.stdout instanceof ReadableStream)) throw new Error('dase_api_resource_stream_unavailable');
		const apiStdout = api.stdout;
		apiOutput = (async () => {
			const reader = apiStdout.getReader();
			const decoder = new TextDecoder();
			let pending = '';
			while (true) {
				const { value, done } = await reader.read();
				pending += decoder.decode(value, { stream:!done });
				const lines = pending.split('\n');
				pending = lines.pop() ?? '';
				for (const line of lines) {
					if (!line.startsWith('DASE_RESOURCE ')) continue;
					const sample = parseProcessResourceSample(line.slice('DASE_RESOURCE '.length));
					if (sample) processSamples.push(sample);
				}
				if (done) break;
			}
		})();
		let ready = false;
		for (let i = 0; i < 50 && !ready; i++) {
			try { ready = (await fetch(baseUrl+'/health/ready',{ signal: AbortSignal.timeout(500) })).ok; }
			catch { ready = false; }
			if (!ready) await Bun.sleep(100);
		}
		if (!ready) throw new Error('dase_api_benchmark_api_not_ready');
		const scope = 'scopeLevel=area&scopeId='+area.id;
		const routes = [
			['list','/tickets?population=current&limit=50&areaId='+area.id,350],
			['overview','/tickets/overview?population=current&areaId='+area.id,1000],
			['detail','/tickets/SYN-1',200],
			['rekap','/reports/rekap-workorder?'+scope,1000],
			['semesta','/reports/semesta?dateFrom='+days.from+'&dateTo='+days.to+'&'+scope,2000],
			['semesta_breakdown','/reports/semesta/workzones?dateFrom='+days.from+'&dateTo='+days.to+'&'+scope,2000],
			['wo_hi','/reports/detail-wo-hi?limit=50&'+scope,1000]
		] as const;
		const routeNames = new Set(routes.map(([label]) => label));
		if (routeSelection && (routeSelection.length === 0 || new Set(routeSelection).size !== routeSelection.length ||
			routeSelection.some((label) => !routeNames.has(label as typeof routes[number][0])))) {
			throw new Error('dase_invalid_route_set');
		}
		const activeRoutes = routeSelection
			? routes.filter(([label]) => routeSelection.includes(label))
			: routes.filter(([label]) => label !== 'semesta_breakdown');
		const headers = { cookie: '__Host-dompis_session='+token };
		let semestaSummary: SemestaSummaryFacts | undefined;
		for (const [label,path] of activeRoutes) {
			const response = await fetch(baseUrl+path,{headers});
			if (!response.ok) throw new Error('dase_api_preflight_'+label+'_'+response.status);
			if (label === 'semesta') {
				const body: unknown = await response.json();
				if (!isSemestaSummaryFacts(body)) throw new Error('dase_api_semesta_summary_invalid');
				semestaSummary = body;
			} else {
				await response.arrayBuffer();
			}
		}
		if (parityOnly) {
			if (!semestaSummary) throw new Error('dase_api_semesta_parity_requires_semesta_route');
			const [expected] = await db`SELECT count(*)::int AS total,
				count(*) FILTER (WHERE t.lifecycle='open')::int AS open,
				count(*) FILTER (WHERE t.lifecycle='closed')::int AS closed,
				count(*) FILTER (WHERE t.lifecycle='unknown')::int AS unknown,
				count(*) FILTER (WHERE t.kpi_seg='b2c')::int AS b2c,
				count(*) FILTER (WHERE t.kpi_seg='b2b')::int AS b2b,
				count(*) FILTER (WHERE t.kpi_seg='netral')::int AS netral,
				count(*) FILTER (WHERE t.kpi_seg='unknown')::int AS unknown_kpi
				FROM public.tickets t
				JOIN public.workzones w ON w.id=t.workzone_id AND w.active
				JOIN public.service_areas sa ON sa.id=w.service_area_id AND sa.active
				JOIN public.branches b ON b.id=sa.branch_id AND b.active
				JOIN public.regions r ON r.id=b.region_id AND r.active
				JOIN public.areas a ON a.id=r.area_id AND a.active AND a.is_scope_grantable
				WHERE a.id=${area.id}::uuid AND t.reported_at >= '2026-11-05 00:00:00+07'::timestamptz
					AND t.reported_at < '2026-12-05 00:00:00+07'::timestamptz`;
			if (!expected || !semestaSummary || !semestaSummaryMatches(semestaSummary, {
				total: expected.total,
				lifecycle: { open: expected.open, closed: expected.closed, unknown: expected.unknown },
				kpiSeg: { b2c: expected.b2c, b2b: expected.b2b, netral: expected.netral, unknown: expected.unknown_kpi }
			})) throw new Error('dase_api_semesta_summary_parity_failed');
			console.log(JSON.stringify({semestaSummaryParity:'pass'}));
		}
		const parityQueries = [
			'population=open', 'population=current', 'population=closed_today',
			'population=open&bucket=kpi_customer', 'population=open&status=BACKEND',
			'population=open&workzoneId='+workzone
		];
		for (const query of parityQueries) {
			const firstResponse = await fetch(`${baseUrl}/tickets?${query}&limit=50&areaId=${area.id}`,{headers});
			const first = await firstResponse.json() as {items?:Array<{incident:string}>;nextCursor?:string|null};
			if (!firstResponse.ok || !Array.isArray(first.items)) throw new Error('dase_api_parity_page_one_failed');
			if (first.nextCursor) {
				const secondResponse = await fetch(`${baseUrl}/tickets?${query}&limit=50&areaId=${area.id}&cursor=${encodeURIComponent(first.nextCursor)}`,{headers});
				const second = await secondResponse.json() as {items?:Array<{incident:string}>;nextCursor?:string|null};
				if (!secondResponse.ok || !Array.isArray(second.items) ||
					new Set([...first.items,...second.items].map((row)=>row.incident)).size !== first.items.length+second.items.length) {
					throw new Error('dase_api_parity_page_two_failed');
				}
			}
		}
		console.log(JSON.stringify({apiMode:topNMode,currentRollups,currentPrefix,queries:parityQueries.length,scopeLevel,cursorPages:true,
			comparison:topNMode === 'shadow' ? 'baseline_candidate_parity' : 'page_two_uniqueness_only'}));
		if (parityOnly) {
			const [parity] = await db`WITH raw AS (SELECT workzone_id,lifecycle,sum(1) n FROM public.tickets GROUP BY 1,2),
				rollup AS (SELECT workzone_id,lifecycle,sum(ticket_count) n FROM public.ticket_workzone_rollups GROUP BY 1,2)
				SELECT count(*)::int AS mismatches FROM raw FULL JOIN rollup USING(workzone_id,lifecycle) WHERE raw.n IS DISTINCT FROM rollup.n`;
			if (parity?.mismatches!==0) throw new Error('dase_api_rollup_mismatch');
			console.log(JSON.stringify({rollupMismatches:0}));
		}
		if (profile) await db`CREATE EXTENSION IF NOT EXISTS pg_stat_statements`;
		for (const vus of parityOnly ? [] : vusTiers) {
			if (profile) await db`SELECT pg_stat_statements_reset()`;
			const tierProcessSampleStart = processSamples.length;
			const [run] = await db`INSERT INTO public.sync_runs(stream,status) VALUES('open','running') RETURNING id`;
			const deadline = performance.now() + durationMs;
			let writes = 0;
			const writerTimes: number[] = [];
			const writer = (async () => {
				while (performance.now() < deadline) {
					const started = performance.now();
					const offset = writes;
					const result = await writeNossaTicketBatch(db,{
						runId:run.id, stream:'open',sourceEndpoint:'nossa',
						observations:Array.from({ length:5 },(_,i)=>({incident:`DASE-API-${vus}-${offset+i}`,status:'BACKEND',
							fields:{status:'BACKEND',reportedAt:'2026-12-04T01:00:00.000Z'}})),
						derive:()=>({workzoneId:workzone,lifecycle:'open',operationalBucket:'kpi_customer',kpiSeg:'b2c',ruleVersion:'dase-api-fixture'})
					});
					writes += result.inserted;
					writerTimes.push(performance.now()-started);
					await Bun.sleep(Math.max(0,200-(performance.now()-started)));
				}
			})();
			const results = activeRoutes.map(([label,,threshold])=>({label,threshold,times:[] as number[],errors:0}));
			const resourceSamples: ResourceSample[] = [];
			let lastProcessSampleCount = tierProcessSampleStart;
			const resourceSampler = (async () => {
				while (performance.now() < deadline) {
					const [activity] = await db`SELECT
						count(*) FILTER (WHERE state='active')::int AS active,
						count(*) FILTER (WHERE state='active' AND wait_event_type IS NOT NULL)::int AS waiting
						FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()`;
					const processSample = processSamples.at(-1);
					if (processSample && processSamples.length > lastProcessSampleCount &&
						typeof activity?.active === 'number' && typeof activity.waiting === 'number') {
						resourceSamples.push({ ...processSample, databaseActive:activity.active, databaseWaiting:activity.waiting });
						lastProcessSampleCount = processSamples.length;
					}
					await Bun.sleep(1000);
				}
			})();
			const clients = Array.from({length:vus},(_,vu)=>(async()=>{
				if (pacing === 'staggered') await Bun.sleep(Math.floor(vu * 1000 / vus));
				for(let turn=0;performance.now()<deadline;turn++){
					const idx=(vu+turn)%activeRoutes.length;
					const route=activeRoutes[idx]!;
					const result=results[idx]!;
					const started=performance.now();
					try {
						const response=await fetch(baseUrl+route[1],{headers,signal:AbortSignal.timeout(3000)});
						await response.arrayBuffer();
						if(!response.ok) result.errors++;
					} catch { result.errors++; }
					result.times.push(performance.now()-started);
					await Bun.sleep(Math.max(0,1000-(performance.now()-started)));
				}
			})());
			await Promise.all([writer,...clients,resourceSampler]);
			await db`UPDATE public.sync_runs SET status='partial', finished_at=now() WHERE id=${run.id}::uuid`;
			const report = results.map(({label,threshold,times,errors})=>{
				times.sort((a,b)=>a-b);
				return { label, threshold, requests:times.length, errors,
					p50Ms:percentile(times,.5), p95Ms:percentile(times,.95), p99Ms:percentile(times,.99) };
			});
			const total = report.reduce((a,r)=>a+r.requests,0);
			const errors = report.reduce((a,r)=>a+r.errors,0);
			const pass=total>0&&errors/total<.01&&report.every(r=>r.p95Ms!==null&&r.p95Ms<r.threshold);
			console.log(JSON.stringify({vus,pacing,durationMs,poolMax,scopeLevel,fixtureRows,fixtureWorkzones,dateProfile,routeSet:activeRoutes.map(([label])=>label),total,errors,writes,writerBatchP95Ms:percentile(writerTimes.sort((a,b)=>a-b),.95),resourceSampling:'api_process_and_pg_stat_activity',resourceSamples:summarizeResourceSamples(resourceSamples),pass,report}));
			if (profile) {
				const statementStats = await db`SELECT
					CASE WHEN query ILIKE '%order by CASE WHEN "tickets"."booking_at"%' THEN 'ticket_priority_page'
						WHEN query ILIKE '%ticket_workzone_rollups%' THEN 'workzone_rollup'
						WHEN query ILIKE '%from "sessions"%' THEN 'session_lookup'
						WHEN query ILIKE '%insert into public.tickets%' THEN 'writer_upsert'
						WHEN query ILIKE '%from "tickets"%' THEN 'other_ticket_read'
						ELSE 'other' END AS family,
					sum(calls)::int AS calls, round(sum(total_exec_time)::numeric,1)::float8 AS total_ms,
					round((sum(total_exec_time)/sum(calls))::numeric,2)::float8 AS mean_ms,
					sum(shared_blks_hit)::int AS buffer_hits,sum(shared_blks_read)::int AS buffer_reads
					FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND calls>0
					GROUP BY 1 ORDER BY total_ms DESC`;
				console.log(JSON.stringify({ vus, pacing, statementStats }));
			}
			if(!pass) break;
		}
		const [parity] = await db`WITH raw AS (SELECT workzone_id,lifecycle,sum(1) n FROM public.tickets GROUP BY 1,2),
			rollup AS (SELECT workzone_id,lifecycle,sum(ticket_count) n FROM public.ticket_workzone_rollups GROUP BY 1,2)
			SELECT count(*)::int AS mismatches FROM raw FULL JOIN rollup USING(workzone_id,lifecycle) WHERE raw.n IS DISTINCT FROM rollup.n`;
		if(parity?.mismatches!==0) throw new Error('dase_api_rollup_mismatch');
		console.log(JSON.stringify({rollupMismatches:0}));
	}
} finally {
	if (api) { api.kill('SIGTERM'); await api.exited; }
	if (apiOutput) await apiOutput;
	await db.close();
}
