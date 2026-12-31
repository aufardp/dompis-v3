import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { createSourceVlookupResolver, deriveNossaTicketFields } from '@dompis/contracts';
import { writeNossaTicketBatch } from '@dompis/db';
import { discoverNossaRecoveryWindows, reviewNossaRecoveryWindow, reviewNossaWatchedTicket, seedNossaTicketWatch } from './nossa-reconciliation';
import type { NossaSyncRunResult } from './nossa-sync-run';

const empty: NossaSyncRunResult = {
	scanState: 'observed_end', coverageProven: false, checkpointEligible: false, observations: [],
	rejections: [], pagesFetched: 1, projected: 0, rejected: 0, runId: '', inserted: 0, updated: 0, unchanged: 0,
	telemetry: { upstreamAttempts: 1, httpSuccesses: 1, httpRedirects: 0, httpClientErrors: 0, httpServerErrors: 0,
		httpNetworkErrors: 0, http429: 0, gateWaitMs: 0, gateWaitMaxMs: 0, gateDatabaseMs: 0,
		gateDatabaseMaxMs: 0, httpResponseMs: 0, httpResponseMaxMs: 0, retryAfterCount: 0,
		circuitOpenCount: 0, authPauseCount: 0 }
};

test('leases and retries open tickets until a fresh CLOSED observation; a newer reopen enrolls again', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const incident = 'TEST-NOSSA-WATCH';
	const catalog = createSourceVlookupResolver([]);
	let runId: string | null = null;
	const [revisionBefore] = await db`SELECT revision FROM sync_revision WHERE singleton=true`;
	try {
		const [run] = await db`INSERT INTO sync_runs(stream,origin,status) VALUES('open','reconciliation','running') RETURNING id`;
		runId = String(run.id);
		const write = (status: string, statusAt: string) => writeNossaTicketBatch(db, {
			runId: runId!, stream: 'open', sourceEndpoint: 'nossa', observations: [{ incident, status, fields: { status, statusAt } }],
			derive: state => deriveNossaTicketFields(state, catalog)
		});
		await db`INSERT INTO tickets(incident,status,lifecycle,data_origin,migrated_at,operational_bucket,kpi_seg,rule_version)
			VALUES (${incident},'SALAMSIM','closed','legacy',now(),'unknown','unknown','test')`;
		await db`UPDATE nossa_reconciliation SET enabled=true,seed_complete=false,seed_after=NULL`;
		await seedNossaTicketWatch(db);
		const [ticket] = await db`SELECT id FROM tickets WHERE incident=${incident}`;
		const watch = async () => (await db`SELECT * FROM nossa_ticket_watch WHERE ticket_id=${ticket.id}`)[0];
		expect(await watch()).toMatchObject({ attempts: 0, verified_at: null });
		const calls: string[] = [];
		const verifyEmpty = async ({ resource }: { resource: string }) => { calls.push(resource); return empty; };
		await db`UPDATE nossa_ticket_watch SET lease_token=uuidv7(),lease_until=now()+interval '1 hour' WHERE ticket_id=${ticket.id}`;
		await reviewNossaWatchedTicket(db, Date.now(), verifyEmpty);
		expect(calls).toEqual([]);
		await db`UPDATE nossa_ticket_watch SET lease_until=now()-interval '1 second' WHERE ticket_id=${ticket.id}`;
		await reviewNossaWatchedTicket(db, Date.now(), async () => ({ ...empty, scanState: 'failed', failureReason: 'circuit_open',
			telemetry: { ...empty.telemetry, upstreamAttempts: 0 } }));
		expect(await watch()).toMatchObject({ attempts: 0, reason: 'circuit_open', lease_token: null });
		await db`UPDATE nossa_ticket_watch SET due_at=now() WHERE ticket_id=${ticket.id}`;
		await reviewNossaWatchedTicket(db, Date.now(), verifyEmpty);
		expect(calls).toEqual(['nossa']);
		expect(await watch()).toMatchObject({ attempts: 1, reason: 'closed_lookup_pending', lease_token: null });
		expect(await reviewNossaWatchedTicket(db, Date.now(), verifyEmpty, { allowClosed: false })).toBe(false);
		expect(calls).toEqual(['nossa']);
		await reviewNossaWatchedTicket(db, Date.now(), async () => undefined);
		expect(await watch()).toMatchObject({ attempts: 1, reason: 'closed_lookup_pending', lease_token: null });
		await db`UPDATE nossa_ticket_watch SET due_at=now() WHERE ticket_id=${ticket.id}`;
		await reviewNossaWatchedTicket(db, Date.now(), verifyEmpty);
		expect(calls).toEqual(['nossa','nossa_closed']);
		expect(await watch()).toMatchObject({ attempts: 2, reason: 'closed_no_confirmation' });
		await write('BACKEND', '2026-12-20T00:00:00Z');
		expect(await watch()).toMatchObject({ reason: null, verified_at: expect.any(Date) });
		expect(await write('BACKEND', '2026-12-20T00:00:00Z')).toMatchObject({ unchanged: 1, revisionAdvanced: false });
		await write('RESOLVED', '2026-12-20T01:00:00Z');
		expect(await watch()).toBeDefined();
		expect(await write('CLOSED', '2026-12-20T00:30:00Z')).toMatchObject({ unchanged: 1 });
		expect(await watch()).toMatchObject({ reason: 'stale_status_date', completed_at: null });
		await write('CLOSED', '2026-12-20T02:00:00Z');
		expect(await watch()).toMatchObject({ completed_at: expect.any(Date), reconciled_at: expect.any(Date), reason: null });
		expect(await reviewNossaWatchedTicket(db, Date.now(), async () => { throw new Error('completed_ticket_was_reviewed'); })).toBe(false);
		await write('BACKEND', '2026-12-20T01:59:59Z');
		expect(await watch()).toMatchObject({ completed_at: expect.any(Date) });
		await write('BACKEND', '2026-12-20T02:00:01Z');
		expect(await watch()).toMatchObject({ verified_at: expect.any(Date), completed_at: null });
		const [reopened] = await db`SELECT id,status FROM tickets WHERE incident=${incident}`;
		expect(reopened).toEqual({ id: ticket.id, status: 'BACKEND' });
	} finally {
		await db`DELETE FROM ticket_status_events WHERE ticket_id IN (SELECT id FROM tickets WHERE incident=${incident})`;
		await db`DELETE FROM tickets WHERE incident=${incident}`;
		if (runId) await db`DELETE FROM sync_runs WHERE id=${runId}::uuid`;
		if (revisionBefore) await db`UPDATE sync_revision SET revision=${revisionBefore.revision} WHERE singleton=true`;
		else await db`DELETE FROM sync_revision WHERE singleton=true`;
		await db`UPDATE nossa_reconciliation SET enabled=false,seed_complete=false,seed_after=NULL`;
		await db.close();
	}
});

test('enrolls a newly observed non-CLOSED ticket even when lifecycle is closed after initial seed', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const incident = `TEST-NOSSA-CLOSED-LC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
	const catalog = createSourceVlookupResolver([]);
	const [reconciliationBefore] = await db`SELECT enabled,seed_complete,seed_after FROM nossa_reconciliation WHERE singleton=true`;
	let runId: string | null = null;
	const [revisionBefore] = await db`SELECT revision FROM sync_revision WHERE singleton=true`;
	try {
		const [run] = await db`INSERT INTO sync_runs(stream,origin,status) VALUES('closed','scheduled_poll','running') RETURNING id`;
		runId = String(run.id);
		await db`UPDATE nossa_reconciliation SET enabled=true,seed_complete=true`;
		await db`INSERT INTO tickets(incident,status,lifecycle,data_origin,migrated_at,operational_bucket,kpi_seg,rule_version)
			VALUES (${incident},'RESOLVED','closed','legacy',now(),'unknown','unknown','test')`;
		const result = await writeNossaTicketBatch(db, {
			runId, stream: 'closed', sourceEndpoint: 'nossa_closed',
			observations: [{ incident, status: 'MEDIACARE', fields: { status: 'MEDIACARE', statusAt: '2026-12-21T00:00:00Z' } }],
			derive: state => deriveNossaTicketFields(state, catalog)
		});
		expect(result).toMatchObject({ updated: 1, inserted: 0 });
		const [watch] = await db`SELECT verified_at,completed_at FROM nossa_ticket_watch
			WHERE ticket_id=(SELECT id FROM tickets WHERE incident=${incident})`;
		expect(watch).toMatchObject({ verified_at: expect.any(Date), completed_at: null });
	} finally {
		await db`DELETE FROM ticket_status_events WHERE ticket_id IN (SELECT id FROM tickets WHERE incident=${incident})`;
		await db`DELETE FROM nossa_ticket_watch WHERE ticket_id IN (SELECT id FROM tickets WHERE incident=${incident})`;
		await db`DELETE FROM tickets WHERE incident=${incident}`;
		if (runId) await db`DELETE FROM sync_runs WHERE id=${runId}::uuid`;
		if (revisionBefore) await db`UPDATE sync_revision SET revision=${revisionBefore.revision} WHERE singleton=true`;
		else await db`DELETE FROM sync_revision WHERE singleton=true`;
		if (reconciliationBefore) await db`UPDATE nossa_reconciliation SET enabled=${reconciliationBefore.enabled},
			seed_complete=${reconciliationBefore.seed_complete},seed_after=${reconciliationBefore.seed_after}::uuid WHERE singleton=true`;
		await db.close();
	}
});

test('retries a legacy unresolved interval after the parent cursor reaches the end', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const start = new Date('2026-12-26T00:00:00Z');
	const end = new Date('2026-12-26T00:30:00Z');
	const [window] = await db`INSERT INTO nossa_recovery_windows(stream,start_at,end_at,cursor_at,state,unresolved)
		VALUES('open',${start},${end},${end},'incomplete',${JSON.stringify([{
			from: start.getTime() / 1000, toExclusive: start.getTime() / 1000 + 1, reason: 'rejected_observations'
		}])}::text::jsonb) RETURNING id`;
	try {
		const found = await reviewNossaRecoveryWindow(db, Date.now(), async request => {
			expect(request).toMatchObject({ resource: 'nossa', dateFrom: '2026-12-26 07:00:00', dateTo: '2026-12-26 07:00:00' });
			return empty;
		}, { retryEnabled: true });
		expect(found).toBe(true);
		expect(await db<{ state: string; cursor_at: Date }[]>`SELECT state,cursor_at FROM nossa_recovery_windows WHERE id=${window!.id}`)
			.toEqual([{ state: 'observed', cursor_at: end }]);
	} finally {
		await db`DELETE FROM nossa_recovery_windows WHERE id=${window!.id}`;
		await db.close();
	}
});

test('keeps the missing prefix when discovery overlaps an incomplete window with the same end', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const [run] = await db`INSERT INTO sync_runs(stream,origin,status,started_at,finished_at,error_code,window_from,window_to)
		VALUES('closed','scheduled_poll','failed',now()-interval '2 minutes',now()-interval '1 minute','transport_timeout',
			date_trunc('second',now())-interval '30 minutes',date_trunc('second',now())-interval '2 minutes')
		RETURNING id,window_from,window_to`;
	const end = new Date(run!.window_to.getTime() + 1000);
	const middle = new Date(run!.window_from.getTime() + 60_000);
	try {
		await db`INSERT INTO nossa_recovery_windows(stream,start_at,end_at,cursor_at,state)
			VALUES('closed',${middle},${end},${end},'incomplete')`;
		for (let round = 0; round < 2; round++) {
			await db`UPDATE nossa_reconciliation SET enabled=true,gap_checked_at=now()-interval '3 minutes'`;
			await discoverNossaRecoveryWindows(db, true);
		}
		expect(await db<{ start_at: Date; end_at: Date }[]>`SELECT start_at,end_at FROM nossa_recovery_windows WHERE stream='closed' ORDER BY start_at`)
			.toEqual([{ start_at: run!.window_from, end_at: middle }, { start_at: middle, end_at: end }]);
	} finally {
		await db`DELETE FROM nossa_recovery_windows WHERE stream='closed' AND end_at IN (${middle},${end})`;
		await db`DELETE FROM sync_runs WHERE id=${run!.id}`;
		await db`UPDATE nossa_reconciliation SET enabled=false,gap_checked_at=NULL`;
		await db.close();
	}
});

test('excludes a concurrent claimant and fences a stale completion after retry lease expiry', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const [window] = await db`INSERT INTO nossa_recovery_windows(stream,start_at,end_at,cursor_at,state)
		VALUES('open','2026-12-26T00:00:00Z','2026-12-26T00:00:03Z','2026-12-26T00:00:03Z','incomplete') RETURNING id,start_at,end_at`;
	const [work] = await db`INSERT INTO nossa_recovery_retries(window_id,start_at,end_at,reason)
		VALUES(${window!.id},${window!.start_at},${window!.end_at},'rejected_observations') RETURNING id`;
	const started = Promise.withResolvers<void>();
	const stale = Promise.withResolvers<NossaSyncRunResult>();
	const options = { retryEnabled: true };
	const first = reviewNossaRecoveryWindow(db, Date.now(), async () => {
		started.resolve();
		return stale.promise;
	}, options);
	try {
		await Promise.race([started.promise, first]);
		expect(await reviewNossaRecoveryWindow(db, Date.now(), async () => { throw new Error('live_lease_reclaimed'); }, options)).toBe(false);
		await db`UPDATE nossa_recovery_retries SET lease_until=now()-interval '1 second' WHERE id=${work!.id}`;
		expect(await reviewNossaRecoveryWindow(db, Date.now(), async () => empty, options)).toBe(true);
		stale.resolve({ ...empty, scanState: 'split_required' });
		await first;
		expect(await db<{ state: string; attempts: number }[]>`SELECT state,attempts FROM nossa_recovery_retries WHERE window_id=${window!.id}`)
			.toEqual([{ state: 'resolved', attempts: 1 }]);
	} finally {
		stale.resolve(empty);
		await first.catch(() => {});
		await db`DELETE FROM nossa_recovery_windows WHERE id=${window!.id}`;
		await db.close();
	}
});

test('defers a retry without spending attempts and sends the third failed attempt to review', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const [window] = await db`INSERT INTO nossa_recovery_windows(stream,start_at,end_at,cursor_at,state)
		VALUES('open','2026-12-26T01:00:00Z','2026-12-26T01:00:03Z','2026-12-26T01:00:03Z','incomplete') RETURNING id,start_at,end_at`;
	const [work] = await db`INSERT INTO nossa_recovery_retries(window_id,start_at,end_at,reason,attempts)
		VALUES(${window!.id},${window!.start_at},${window!.end_at},'rejected_observations',2) RETURNING id`;
	const read = async () => (await db<{ state: string; attempts: number; delayed: boolean }[]>`
		SELECT state,attempts,retry_at>now() AS delayed FROM nossa_recovery_retries WHERE id=${work!.id}`)[0];
	try {
		expect(await reviewNossaRecoveryWindow(db, Date.now(), async () => undefined, { retryEnabled: true })).toBe(true);
		expect(await read()).toEqual({ state: 'queued', attempts: 2, delayed: true });
		await db`UPDATE nossa_recovery_retries SET retry_at=now() WHERE id=${work!.id}`;
		const rejected = async () => ({ ...empty, rejected: 1, failureReason: 'row_rejected' });
		expect(await reviewNossaRecoveryWindow(db, Date.now(), rejected, { retryEnabled: true })).toBe(true);
		expect(await read()).toEqual({ state: 'needs_review', attempts: 3, delayed: true });
		expect(await reviewNossaRecoveryWindow(db, Date.now(), rejected, { retryEnabled: true })).toBe(false);
	} finally {
		await db`DELETE FROM nossa_recovery_windows WHERE id=${window!.id}`;
		await db.close();
	}
});

test('persists and deduplicates outages, splits dense ranges and retains unresolved seconds', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const runs: string[] = [];
	try {
		await db`UPDATE nossa_reconciliation SET enabled=true,gap_checked_at=now()-interval '5 hours'`;
		for (const minutes of [50, 20]) {
			const [run] = await db`INSERT INTO sync_runs(stream,origin,status,started_at,finished_at,http_successes,window_from,window_to)
				VALUES ('open','scheduled_poll','partial',now()-${minutes}*interval '1 minute',now()-${minutes}*interval '1 minute'+interval '1 minute',1,
					date_trunc('second',now())-${minutes}*interval '1 minute'-interval '15 minutes',
					date_trunc('second',now())-${minutes}*interval '1 minute') RETURNING id`;
			runs.push(String(run.id));
		}
		await discoverNossaRecoveryWindows(db);
		await discoverNossaRecoveryWindows(db);
		const [gap] = await db`SELECT * FROM nossa_recovery_windows`;
		expect(await db`SELECT id FROM nossa_recovery_windows`).toHaveLength(1);
		const dense = async () => ({ ...empty, scanState: 'failed' as const, failureReason: 'review_page_budget' });
		expect(await reviewNossaRecoveryWindow(db, Date.now(), dense)).toBe(true);
		const [split] = await db`SELECT * FROM nossa_recovery_windows WHERE id=${gap.id}`;
		expect(split.cursor_at).toEqual(gap.cursor_at);
		expect(split.width_seconds).toBe(Math.floor((gap.end_at.getTime() - gap.cursor_at.getTime()) / 2000));
		expect(split.state).toBe('pending');
		await db`UPDATE nossa_recovery_windows SET width_seconds=1 WHERE id=${gap.id}`;
		await reviewNossaRecoveryWindow(db, Date.now(), dense);
		const [advanced] = await db`SELECT * FROM nossa_recovery_windows WHERE id=${gap.id}`;
		expect(advanced.cursor_at.getTime() - gap.cursor_at.getTime()).toBe(1_000);
		expect(advanced.unresolved).toHaveLength(1);
		const [partialRun] = await db`INSERT INTO sync_runs(stream,origin,status,started_at,finished_at,http_successes,error_code,window_from,window_to)
			VALUES ('open','scheduled_poll','partial',now()-interval '5 minutes',now()-interval '4 minutes',1,'transport_timeout',
				date_trunc('second',now())-interval '20 minutes',date_trunc('second',now())-interval '5 minutes') RETURNING id`;
		runs.push(String(partialRun.id));
		await db`UPDATE nossa_reconciliation SET gap_checked_at=now()-interval '6 minutes'`;
		await discoverNossaRecoveryWindows(db);
		expect(await db`SELECT id FROM nossa_recovery_windows WHERE end_at=date_trunc('second',now())-interval '5 minutes'+interval '1 second'`).toHaveLength(1);
		const [newer] = await db`INSERT INTO nossa_recovery_windows(stream,start_at,end_at,cursor_at)
			VALUES('closed',date_trunc('second',now())-interval '1 hour',date_trunc('second',now()),date_trunc('second',now())-interval '1 hour')
			RETURNING id`;
		await reviewNossaRecoveryWindow(db, Date.now(), async (request) => {
			expect(request).toMatchObject({ resource: 'nossa_closed', onePage: true });
			expect(request.incident).toBeUndefined();
			return empty;
		});
		const [finished] = await db`SELECT state,cursor_at,end_at FROM nossa_recovery_windows WHERE id=${newer.id}`;
		expect(finished.state).toBe('observed');
		expect(finished.cursor_at).toEqual(finished.end_at);
	} finally {
		await db`DELETE FROM nossa_recovery_windows`;
		await db`DELETE FROM sync_runs WHERE id=ANY(${runs}::uuid[])`;
		await db`UPDATE nossa_reconciliation SET enabled=false,gap_checked_at=NULL`;
		await db.close();
	}
});

test('manual batch defers blocked requests without spending attempts and resumes after lease expiry', async () => {
	const { processOneNossaIncidentBatchItem } = await import('./nossa-incident-batch-queue');
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const worker = crypto.randomUUID();
	let roleId: string | undefined;
	let userId: string | undefined;
	try {
		const [role] = await db`INSERT INTO roles(code,name) VALUES ('test-reconciliation','Test') RETURNING id`;
		roleId = String(role.id);
		const [user] = await db`INSERT INTO users(username,display_name,password_hash,role_id)
			VALUES ('test-reconciliation','Test','unused',${roleId}::uuid) RETURNING id`;
		userId = String(user.id);
		const [batch] = await db`INSERT INTO sync_ingestion_batches (created_by,request_id,request_hash,total_items,expires_at)
			VALUES (${userId}::uuid,uuidv7(),decode(repeat('00',32),'hex'),1,now()+interval '1 hour') RETURNING id`;
		await db`INSERT INTO sync_ingestion_batch_items(batch_id,incident,position) VALUES (${batch.id},'TEST-BATCH',0)`;
		const blocked = async () => ({ ...empty, scanState: 'failed' as const, failureReason: 'circuit_open',
			telemetry: { ...empty.telemetry, upstreamAttempts: 0 } });
		expect(await processOneNossaIncidentBatchItem(db, worker, Date.now(), blocked)).toBe(true);
		const [paused] = await db`SELECT attempts,status,error_code FROM sync_ingestion_batch_items WHERE batch_id=${batch.id}`;
		expect(paused).toEqual({ attempts: 0, status: 'processing', error_code: 'circuit_open' });
		expect(await processOneNossaIncidentBatchItem(db, worker, Date.now(), blocked)).toBe(false);
		await db`UPDATE sync_ingestion_batch_items SET lease_until=now() WHERE batch_id=${batch.id}`;
		expect(await processOneNossaIncidentBatchItem(db, crypto.randomUUID(), Date.now(), async () => empty)).toBe(true);
		const [resumed] = await db`SELECT attempts,status,error_code FROM sync_ingestion_batch_items WHERE batch_id=${batch.id}`;
		expect(resumed).toEqual({ attempts: 2, status: 'not_found', error_code: null });

		const [resumeBatch] = await db`INSERT INTO sync_ingestion_batches (created_by,request_id,request_hash,total_items,expires_at)
			VALUES (${userId}::uuid,uuidv7(),decode(repeat('11',32),'hex'),1,now()+interval '1 hour') RETURNING id`;
		await db`INSERT INTO sync_ingestion_batch_items(batch_id,incident,position) VALUES (${resumeBatch.id},'TEST-BATCH-RESUME',0)`;
		const calls: string[] = [];
		const closedTimeout: NossaSyncRunResult = { ...empty, scanState: 'failed', failureReason: 'transport_timeout',
			telemetry: { ...empty.telemetry, httpSuccesses: 0, httpNetworkErrors: 1 } };
		await processOneNossaIncidentBatchItem(db, worker, Date.now(), async ({ resource }) => {
			calls.push(resource);
			return resource === 'nossa' ? empty : closedTimeout;
		});
		expect(calls).toEqual(['nossa', 'nossa_closed']);
		const [checkpoint] = await db`SELECT lookup_endpoint,status FROM sync_ingestion_batch_items WHERE batch_id=${resumeBatch.id}`;
		expect(checkpoint).toEqual({ lookup_endpoint: 'nossa_closed', status: 'processing' });
		await db`UPDATE sync_ingestion_batch_items SET lease_until=now() WHERE batch_id=${resumeBatch.id}`;
		calls.length = 0;
		await processOneNossaIncidentBatchItem(db, worker, Date.now(), async ({ resource }) => {
			calls.push(resource);
			return null;
		});
		expect(calls).toEqual(['nossa_closed']);
		const [deferred] = await db`SELECT lookup_endpoint,status,attempts,error_code FROM sync_ingestion_batch_items WHERE batch_id=${resumeBatch.id}`;
		expect(deferred).toEqual({ lookup_endpoint: 'nossa_closed', status: 'processing', attempts: 2, error_code: 'waiting_for_poll_slot' });
		await db`UPDATE sync_ingestion_batch_items SET lease_until=now() WHERE batch_id=${resumeBatch.id}`;
		calls.length = 0;
		await processOneNossaIncidentBatchItem(db, crypto.randomUUID(), Date.now(), async ({ resource }) => {
			calls.push(resource);
			return empty;
		});
		expect(calls).toEqual(['nossa_closed']);
		const [completed] = await db`SELECT lookup_endpoint,status FROM sync_ingestion_batch_items WHERE batch_id=${resumeBatch.id}`;
		expect(completed).toEqual({ lookup_endpoint: null, status: 'not_found' });
		const [conflictBatch] = await db`INSERT INTO sync_ingestion_batches (created_by,request_id,request_hash,total_items,expires_at)
			VALUES (${userId}::uuid,uuidv7(),decode(repeat('22',32),'hex'),1,now()+interval '1 hour') RETURNING id`;
		await db`INSERT INTO sync_ingestion_batch_items(batch_id,incident,position) VALUES (${conflictBatch.id},'TEST-BATCH-CONFLICT',0)`;
		const [runsForConflict] = await db`INSERT INTO sync_runs(stream,origin,status) VALUES('open','incident_review','running') RETURNING id`;
		await processOneNossaIncidentBatchItem(db, worker, Date.now(), async () => ({
			...empty, runId: runsForConflict.id, projected: 1, unchanged: 1, incidentDecision: { kind: 'rejected', reason: 'conflicting_status_date' },
			observations: [{ incident: 'TEST-BATCH-CONFLICT', status: 'CLOSED', sourceStatusDate: null, sourceLastUpdate: null, sourceRow: {} }]
		}), String(conflictBatch.id));
		const [conflict] = await db`SELECT status,error_code,outcome FROM sync_ingestion_batch_items WHERE batch_id=${conflictBatch.id}`;
		expect(conflict).toEqual({ status: 'failed', error_code: 'conflicting_status_date', outcome: null });
		await db`DELETE FROM sync_ingestion_batch_items WHERE batch_id=${conflictBatch.id}`;
		await db`DELETE FROM sync_runs WHERE id=${runsForConflict.id}`;

		const [gamasBatch] = await db`INSERT INTO sync_ingestion_batches (created_by,request_id,request_hash,total_items,expires_at)
			VALUES (${userId}::uuid,uuidv7(),decode(repeat('33',32),'hex'),1,now()+interval '1 hour') RETURNING id`;
		await db`INSERT INTO sync_ingestion_batch_items(batch_id,incident,position) VALUES (${gamasBatch.id},'TEST-GAMAS-PARENT',0)`;
		const childrenOnly: NossaSyncRunResult = { ...empty, projected: 1, observations: [
			{ incident: 'TEST-GAMAS-CHILD', status: 'BACKEND', sourceStatusDate: null, sourceLastUpdate: null, sourceRow: {} }
		] };
		await processOneNossaIncidentBatchItem(db, worker, Date.now(), async ({ resource }) => resource === 'nossa' ? childrenOnly : null);
		const [saved] = await db`SELECT lookup_endpoint,source_endpoint FROM sync_ingestion_batch_items WHERE batch_id=${gamasBatch.id}`;
		expect(saved).toEqual({ lookup_endpoint: 'nossa_closed', source_endpoint: 'nossa' });
		await db`UPDATE sync_ingestion_batch_items SET lease_until=now() WHERE batch_id=${gamasBatch.id}`;
		calls.length = 0;
		await processOneNossaIncidentBatchItem(db, worker, Date.now(), async ({ resource }) => {
			calls.push(resource);
			return empty;
		});
		expect(calls).toEqual(['nossa_closed']);
		const [parent] = await db`SELECT status,error_code FROM sync_ingestion_batch_items WHERE batch_id=${gamasBatch.id}`;
		expect(parent).toEqual({ status: 'failed', error_code: 'gamas_children_only' });

	} finally {
		if (userId) await db`DELETE FROM users WHERE id=${userId}::uuid`;
		if (roleId) await db`DELETE FROM roles WHERE id=${roleId}::uuid`;
		await db.close();
	}
});
