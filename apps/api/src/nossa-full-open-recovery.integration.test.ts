import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { Elysia } from 'elysia';
import { createSession, schema } from '@dompis/db';
import { drizzle } from 'drizzle-orm/bun-sql';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createNossaFullOpenRecoveryRoutes } from './nossa-full-open-recovery';

test('guards recovery controls and handles idempotency and optimistic revisions', async () => {
	const url = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
	const owner = new SQL(url, { max: 1 });
	const api = new SQL(url, { max: 1 });
	const origin = 'https://localhost';
	const path = '/api/admin/sync-control/full-open-recovery/jobs';
	const pass = 'recovery-fixture-password';
	const token = randomBytes(32).toString('base64url');
	const csrf = randomBytes(32).toString('base64url');
	const requestId = randomUUID();
	let jobId: string | undefined;
	try {
		const [actor] = await owner`INSERT INTO public.users(username,display_name,password_hash,role_id,global_scope)
			SELECT ${'recovery-' + randomUUID()},'Synthetic recovery',${await Bun.password.hash(pass)},id,false
			FROM public.roles WHERE code='superadmin' RETURNING id`;
		await createSession(drizzle({ client: owner, schema }), actor.id, hashSessionToken(token), new Date(Date.now() + 120_000));
		const [apiRole] = await owner`SELECT 1 FROM pg_roles WHERE rolname='dompis_api'`;
		if (apiRole) await api`SET ROLE dompis_api`;
		const db = drizzle({ client: api, schema });
		const app = new Elysia().use(createNossaFullOpenRecoveryRoutes(db, origin, { NOSSA_FULL_OPEN_INVENTORY_RECOVERY_ENABLED: 'true' }));
		const retryApp = new Elysia().use(createNossaFullOpenRecoveryRoutes(db, origin, { NOSSA_FULL_OPEN_INVENTORY_RECOVERY_ENABLED: 'true' }));
		const disabled = new Elysia().use(createNossaFullOpenRecoveryRoutes(db, origin, {}));
		const headers = { cookie: `__Host-dompis_session=${token}; __Host-dompis_csrf=${csrf}`,
			origin, 'x-csrf-token': csrf, 'content-type': 'application/json' };
		const get = (authenticated = true) => new Request(origin + path + '/current', { headers: authenticated ? headers : {} });
		const start = (currentPassword = pass, csrfHeader = csrf) => app.handle(new Request(origin + path, {
			method: 'POST', headers: { ...headers, 'x-csrf-token': csrfHeader },
			body: JSON.stringify({ requestId, fromDate: '2026-01-01', toDate: '2026-01-02', profile: 'safe', resource: 'nossa_closed', currentPassword })
		}));
		const change = (action: 'pause' | 'resume' | 'cancel' | 'retry', revision: number, windowId?: string) => app.handle(new Request(origin + path + '/' + jobId, {
			method: 'PATCH', headers, body: JSON.stringify({ action, revision, windowId, currentPassword: pass })
		}));
		expect((await app.handle(get(false))).status).toBe(401);
		expect((await app.handle(get())).status).toBe(403);
		await owner`UPDATE public.users SET global_scope=true WHERE id=${actor.id}::uuid`;
		expect(await (await disabled.handle(get())).json()).toMatchObject({ enabled: false, job: null });
		expect((await start(pass, 'invalid')).status).toBe(403);
		expect((await start('wrong')).status).toBe(403);
		const response = await start();
		expect(response.status).toBe(202);
		jobId = ((await response.json()) as { id: string }).id;
		expect(await (await start()).json()).toMatchObject({ id: jobId, status: 'queued' });
		expect(await (await app.handle(get())).json()).toMatchObject({ job: { id: jobId, revision: 1, resource: 'nossa_closed' }, coverage: 'unverified' });
		expect(await (await change('pause', 1)).json()).toMatchObject({ status: 'paused' });
		expect((await change('resume', 1)).status).toBe(409);
		expect(await (await change('cancel', 2)).json()).toMatchObject({ status: 'cancelled' });
		const [window] = await owner`INSERT INTO public.nossa_full_open_recovery_windows
			(job_id,start_at,end_at,root_start_at,state,reason,has_issues,history,issue_samples)
			SELECT id,start_at,end_at,start_at,'unresolved','fixture_failure',true,'[]'::jsonb,
				'[{"incident":"SYNTHETIC-1","reason":"conflicting_status_date"}]'::jsonb
			FROM public.nossa_full_open_recovery_jobs WHERE id=${jobId}::uuid RETURNING id`;
		await owner`UPDATE public.nossa_full_open_recovery_jobs
			SET status='partial',revision=3,counters='{"windowsPending":0,"windowsUnresolved":1}'::jsonb
			WHERE id=${jobId}::uuid`;
		const windows = await retryApp.handle(new Request(origin + path + '/' + jobId + '/windows', { headers }));
		expect(windows.status).toBe(200);
		expect(await windows.json()).toMatchObject({ windows: [{ issueSamples: [{ incident: 'SYNTHETIC-1', reason: 'conflicting_status_date' }] }] });
		const retry = await retryApp.handle(new Request(origin + path + '/' + jobId, {
			method: 'PATCH', headers, body: JSON.stringify({ action: 'retry', revision: 3, windowId: window.id, currentPassword: pass })
		}));
		expect(retry.status).toBe(200);
		expect(await retry.json()).toMatchObject({ id: jobId, status: 'queued' });
		const [retriedWindow] = await owner`SELECT state,page_offset,failures,reason,has_issues,history,issue_samples
			FROM public.nossa_full_open_recovery_windows WHERE id=${window.id}::uuid`;
		expect(retriedWindow).toMatchObject({ state: 'pending', page_offset: 0, failures: 0, reason: null, has_issues: false, history: [], issue_samples: [] });
	} finally {
		if (jobId) await owner`UPDATE public.nossa_full_open_recovery_jobs SET status='cancelled'
			WHERE id=${jobId}::uuid AND status IN ('queued','running','paused')`;
		await api.close();
		await owner.close();
	}
});
