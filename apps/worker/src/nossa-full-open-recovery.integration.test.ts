import { randomUUID } from 'node:crypto';
import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { validateNossaWindowPageResponse } from '@dompis/contracts';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { processNossaFullOpenRecoverySlot } from './nossa-full-open-recovery';
import { createNossaRunTelemetry } from './nossa-run-telemetry';

test('discovers historical incidents, rejects stale rewrites and resumes the durable job', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const suffix = randomUUID().slice(0, 8).toUpperCase();
	const jan = 'REC-JAN-' + suffix;
	const feb = 'REC-FEB-' + suffix;
	const closed = 'REC-CLOSED-' + suffix;
	let jobId: string | undefined;
	let catalogInserted = false;
	try {
		const [catalog] = await database`INSERT INTO source_vlookup(value_id,jenis_tiket)
			SELECT 2000000047,'REGULER' WHERE NOT EXISTS (SELECT 1 FROM source_vlookup) RETURNING value_id`;
		catalogInserted = Boolean(catalog);
		const [actor] = await database`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
			SELECT ${'recovery-' + suffix.toLowerCase()},'Synthetic recovery','synthetic',id,true FROM roles WHERE code='superadmin' RETURNING id`;
		const [job] = await database<{ id: string }[]>`INSERT INTO nossa_full_open_recovery_jobs
			(request_id,created_by,from_date,start_at,end_at,cutoff_at,frontier_at)
			VALUES(${randomUUID()}::uuid,${actor.id}::uuid,'2026-01-31','2026-01-31 00:00+07','2026-02-02 00:00+07',
				'2026-02-02 00:00+07','2026-01-31 00:00+07') RETURNING id`;
		if (!job) throw new Error('test_job_missing');
		jobId = job.id;
		let fail = false;
		let pauseDuringFetch = false;
		let stale = false;
		let malformed = false;
		const outsideTarget = 'REC-OTHER-' + suffix;
		const step = async () => {
			const telemetry = createNossaRunTelemetry();
			return processNossaFullOpenRecoverySlot(database, {
				canStart: () => true, canCommit: () => true, telemetry: telemetry.snapshot,
				fetch: async request => {
					if (fail) return { ok: false, reason: 'transport_timeout' };
					const isJanuary = request.dateFrom.startsWith('2026-01');
					const closedSource = request.resource === 'nossa_closed';
					const statusAt = isJanuary ? (stale ? '2026-01-31 21:00:00' : '2026-01-31 23:59:59.999999') : '2026-02-01 00:00:00';
					const data: unknown[] = [{
						Incident: isJanuary ? jan : feb, Status: 'BACKEND', Source: 'CUSTOMER',
						Reported_Date: '2026-01-02 07:00:00', Status_Date: statusAt, Last_Update_Ticket: statusAt
					}];
					if (closedSource) {
						expect(request.resource).toBe('nossa_closed');
						const closedAt = '2026-03-01 08:00:00';
						data.splice(0, data.length, ...[jan, outsideTarget].map(Incident => ({
							Incident, Status: 'CLOSED', Source: 'CUSTOMER',
							Reported_Date: '2026-01-02 07:00:00', Status_Date: closedAt, Last_Update_Ticket: closedAt
						})));
					}
					if (!closedSource && isJanuary) data.push({ Incident: closed, Status: 'CLOSED', Source: 'CUSTOMER',
						Reported_Date: '2026-01-02 07:00:00', Status_Date: statusAt, Last_Update_Ticket: statusAt });
					if (malformed) data.push({ Incident: 'REC-BAD-' + suffix, Status: null });
					if (pauseDuringFetch) await database`UPDATE nossa_full_open_recovery_jobs SET status='paused',lease_token=NULL,lease_until=NULL
						WHERE id=${job.id}::uuid`;
					telemetry.record({ type: 'request_http_finished', status: 200, http_response_ms: 1 });
					const page = validateNossaWindowPageResponse(request, { ok: true, resource: request.resource,
						filters: { date_from: request.dateFrom, date_to: request.dateTo }, generated_at: 'synthetic',
						meta: { limit: request.limit, offset: request.offset, count: data.length }, data });
					if (!page.ok) throw new Error(page.reason);
					return { ok: true, page };
				}
			});
		};
		const ready = () => database`UPDATE nossa_full_open_recovery_jobs SET next_request_at=NULL WHERE id=${job.id}::uuid`;
		const replayWindow = async () => {
			await database`UPDATE nossa_full_open_recovery_windows SET state='pending',page_offset=0,
				history='[]',retry_at=clock_timestamp() WHERE job_id=${job.id}::uuid AND start_at='2026-01-31 00:00+07'`;
			await database`UPDATE nossa_full_open_recovery_jobs SET counters=jsonb_set(counters,'{windowsPending}','1'::jsonb)
				WHERE id=${job.id}::uuid`;
			await ready();
		};
		expect(await step()).toBe('processed');
		const [original] = await database`SELECT id,version, status_at::text AS status_at FROM tickets WHERE incident=${jan}`;
		expect(original?.id).toBeTruthy();
		const [watch] = await database`SELECT count(*)::int AS n FROM nossa_ticket_watch WHERE ticket_id=${original.id}::uuid`;
		expect(watch.n).toBe(1);
		const [closedTicket] = await database`SELECT status,lifecycle,source_endpoint FROM tickets WHERE incident=${closed}`;
		expect(closedTicket).toEqual({ status: 'CLOSED', lifecycle: 'closed', source_endpoint: 'nossa' });

		// Force replay of exactly the same provider page on the same durable leaf.
		await replayWindow();
		expect(await step()).toBe('processed');
		const [unchanged] = await database`SELECT id,version FROM tickets WHERE incident=${jan}`;
		expect(unchanged).toMatchObject({ id: original.id, version: original.version });
		const [events] = await database`SELECT count(*)::int AS n FROM ticket_status_events WHERE ticket_id=${original.id}::uuid`;
		expect(events.n).toBe(1);

		stale = true;
		await replayWindow();
		expect(await step()).toBe('processed');
		const [staleRow] = await database`SELECT version,status_at::text AS status_at FROM tickets WHERE id=${original.id}::uuid`;
		expect(staleRow).toMatchObject({ version: original.version, status_at: original.status_at });
		stale = false;
		pauseDuringFetch = true;
		await ready();
		expect(await step()).toBe('processed');
		expect((await database`SELECT id FROM tickets WHERE incident=${feb}`).length).toBe(0);

		await database`UPDATE nossa_full_open_recovery_jobs SET status='queued',next_request_at=NULL WHERE id=${job.id}::uuid`;
		pauseDuringFetch = false;
		fail = true;
		expect(await step()).toBe('processed');
		const [retry] = await database`SELECT state,reason,page_offset FROM nossa_full_open_recovery_windows
			WHERE job_id=${job.id}::uuid AND start_at='2026-02-01 00:00+07'`;
		expect(retry).toMatchObject({ state: 'pending', reason: 'transport_timeout', page_offset: 0 });
		await database`UPDATE nossa_full_open_recovery_windows SET retry_at=clock_timestamp() WHERE job_id=${job.id}::uuid AND state='pending'`;
		await ready();
		fail = false;
		await database.begin(async tx => {
			await tx`SELECT pg_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0))`;
			expect(await step()).toBe('database_held');
		});
		const [afterLock] = await database`SELECT state,page_offset FROM nossa_full_open_recovery_windows
			WHERE job_id=${job.id}::uuid AND start_at='2026-02-01 00:00+07'`;
		expect(afterLock).toEqual({ state: 'pending', page_offset: 0 });
		expect((await database`SELECT id FROM tickets WHERE incident=${feb}`).length).toBe(0);
		await database`UPDATE nossa_full_open_recovery_windows SET retry_at=clock_timestamp() WHERE job_id=${job.id}::uuid AND state='pending'`;
		await ready();
		malformed = true;
		expect(await step()).toBe('processed');
		expect((await database`SELECT id FROM tickets WHERE incident=${feb}`).length).toBe(1);
		const [bad] = await database`SELECT reason,payload IS NULL AS redacted FROM sync_quarantine WHERE incident=${'REC-BAD-' + suffix}`;
		expect(bad).toMatchObject({ redacted: true, reason: 'invalid_source_field' });
		const [review] = await database`SELECT issue_samples FROM nossa_full_open_recovery_windows
			WHERE job_id=${job.id}::uuid AND state='unresolved'`;
		expect(review.issue_samples).toEqual([{ incident: 'REC-BAD-' + suffix, reason: 'invalid_source_field' }]);
		await ready();
		expect(await step()).toBe('progress');
		const [terminal] = await database`SELECT status,counters FROM nossa_full_open_recovery_jobs WHERE id=${job.id}::uuid`;
		expect(terminal).toMatchObject({ status: 'partial', counters: { inserted: 3, unchanged: 2, stale: 2, rejected: 1, windowsPending: 0, windowsUnresolved: 1 } });
		malformed = false;
		const [closedJob] = await database`INSERT INTO nossa_full_open_recovery_jobs
			(request_id,created_by,from_date,start_at,end_at,cutoff_at,frontier_at,resource)
			VALUES(${randomUUID()}::uuid,${actor.id}::uuid,'2026-03-01','2026-03-01 00:00+07','2026-03-02 00:00+07',
				'2026-03-02 00:00+07','2026-03-01 00:00+07','nossa_closed') RETURNING id`;
		jobId = closedJob.id;
		expect(await step()).toBe('processed');
		const [recovered] = await database`SELECT id, status, lifecycle, source_endpoint FROM tickets WHERE incident=${jan}`;
		expect(recovered).toEqual({ id: original.id, status: 'CLOSED', lifecycle: 'closed', source_endpoint: 'nossa_closed' });
		expect(await database`SELECT id FROM tickets WHERE incident=${outsideTarget}`).toHaveLength(0);
		await database`UPDATE nossa_full_open_recovery_jobs SET next_request_at=NULL WHERE id=${jobId}::uuid`;
		expect(await step()).toBe('progress');
		const [closedResult] = await database`SELECT status, counters FROM nossa_full_open_recovery_jobs WHERE id=${jobId}::uuid`;
		expect(closedResult).toMatchObject({ status: 'finished', counters: { inserted: 0, updated: 1, unchanged: 0, outsideTarget: 1 } });
		expect((await database`SELECT id FROM sync_checkpoints`).length).toBe(0);
	} finally {
		if (jobId) await database`UPDATE nossa_full_open_recovery_jobs SET status='cancelled',lease_token=NULL,lease_until=NULL
			WHERE id=${jobId}::uuid AND status IN ('queued','running','paused')`;
		if (catalogInserted) await database`DELETE FROM public.source_vlookup WHERE value_id=2000000047`;
		await database.close();
	}
});

test('an expired lease can resume a saturated one-second window without skipping it', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const suffix = randomUUID().slice(0, 8);
	let jobId: string | undefined;
	try {
		const [actor] = await database`INSERT INTO public.users(username,display_name,password_hash,role_id,global_scope)
			SELECT ${'recovery-' + suffix},'Synthetic recovery','synthetic',id,true FROM public.roles
			WHERE code='superadmin' RETURNING id`;
		const [job] = await database`INSERT INTO public.nossa_full_open_recovery_jobs
			(request_id,created_by,from_date,start_at,end_at,cutoff_at,frontier_at,counters)
			VALUES(${randomUUID()}::uuid,${actor.id}::uuid,'2026-01-01','2026-01-01 00:00:00+07',
				'2026-01-01 00:00:01+07','2026-01-01 00:00:01+07','2026-01-01 00:00:01+07',
				'{"windowsPending":1}'::jsonb) RETURNING id`;
		jobId = job.id;
		const pageSize = 250;
		const history = Array.from({ length: 20 }, (_, page) => ({
			count: pageSize, limit: pageSize, offset: page * pageSize,
			incidents: Array.from({ length: pageSize }, (_, row) => `synthetic-${page}-${row}`),
			statusDates: ['2025-12-31T17:00:01.000000Z']
		}));
		const [window] = await database`INSERT INTO public.nossa_full_open_recovery_windows
			(job_id,start_at,end_at,root_start_at,page_offset,history)
			VALUES(${job.id}::uuid,'2026-01-01 00:00:00+07','2026-01-01 00:00:01+07','2026-01-01 00:00:00+07',
				5000,${JSON.stringify(history)}::text::jsonb) RETURNING id`;
		await database`UPDATE public.nossa_full_open_recovery_jobs SET status='running',current_window_id=${window.id}::uuid,
			lease_token=${randomUUID()}::uuid,lease_until=clock_timestamp()-interval '1 second' WHERE id=${job.id}::uuid`;
		const telemetry = createNossaRunTelemetry();
		let fetched = 0;
		expect(await processNossaFullOpenRecoverySlot(database, {
			canStart: () => true, canCommit: () => true, telemetry: telemetry.snapshot,
			fetch: async request => {
				fetched++;
				expect(request.offset).toBe(5000);
				const data = Array.from({ length: pageSize }, (_, row) => ({
					Incident: `HALO-${suffix}-${row}`.toUpperCase(), Status: 'BACKEND',
					Reported_Date: '2026-01-01 00:00:00', Status_Date: '2026-01-01 00:00:01'
				}));
				const page = validateNossaWindowPageResponse(request, { ok: true, resource: 'nossa', generated_at: 'synthetic',
					filters: { date_from: request.dateFrom, date_to: request.dateTo },
					meta: { count: data.length, limit: request.limit, offset: request.offset }, data });
				if (!page.ok) throw new Error(page.reason);
				return { ok: true, page };
			}
		})).toBe('processed');
		expect(fetched).toBe(1);
		const [result] = await database`SELECT state,reason FROM public.nossa_full_open_recovery_windows WHERE id=${window.id}::uuid`;
		expect(result).toEqual({ state: 'unresolved', reason: 'window_cannot_split' });
		const [persisted] = await database`SELECT counters,lease_until FROM public.nossa_full_open_recovery_jobs WHERE id=${job.id}::uuid`;
		expect(persisted).toMatchObject({ counters: { windowsPending: 0, windowsUnresolved: 1, inserted: 0 }, lease_until: null });
	} finally {
		if (jobId) await database`UPDATE public.nossa_full_open_recovery_jobs SET status='cancelled',lease_token=NULL,lease_until=NULL
			WHERE id=${jobId}::uuid AND status IN ('queued','running','paused')`;
		await database.close();
	}
});
