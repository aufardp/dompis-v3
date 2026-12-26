import { createHash, randomUUID } from 'node:crypto';
import type { SQL, TransactionSQL } from 'bun';
import {
	emptyFullOpenRecoveryCounters, fullOpenRecoveryIssueLimit, fullOpenRecoveryPageLimit, fullOpenRecoveryProfiles,
	inspectNossaWindowScan, parseSourceTimestamp, projectNossaTicketSourceFields, splitNossaWindowAtMaximumOffset,
	type FullOpenRecoveryCounters, type FullOpenRecoveryIssue, type FullOpenRecoveryProfile, type FullOpenRecoveryResource, type NossaWindowPage
} from '@dompis/contracts';
import { writeNossaRejections, writeNossaTicketBatch, type NossaRejection, type NossaTicketWriteObservation } from '@dompis/db';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import { loadNossaCatalogSnapshot } from './nossa-catalog';
import type { NossaPageFetchInput, NossaPageFetchResult } from './nossa-client';
import type { NossaRunTelemetrySnapshot } from './nossa-run-telemetry';

const limit = fullOpenRecoveryPageLimit;
const maxDepth = 22;
const maxRootWindows = 512;

type Window = {
	id: string; job_id: string; start_at: Date; end_at: Date; root_start_at: Date;
	depth: number; page_offset: number; failures: number; has_issues: boolean; history: NossaWindowPage[]; issue_samples: FullOpenRecoveryIssue[];
};
type Job = { id: string; frontier_at: Date; end_at: Date; width_seconds: number; profile: FullOpenRecoveryProfile; resource: FullOpenRecoveryResource; counters: Partial<FullOpenRecoveryCounters> };
type Slot = {
	maxRate?: 1 | 2 | 4;
	canStart(): boolean;
	canCommit(): boolean;
	fetch(request: Omit<NossaPageFetchInput, 'baseUrl'>): Promise<NossaPageFetchResult>;
	telemetry(): NossaRunTelemetrySnapshot;
};

export type RecoverySlotOutcome = 'idle' | 'progress' | 'processed' | 'database_held';

async function bound(tx: TransactionSQL, phase: 'claim' | 'write') {
	if (phase === 'claim') await tx`SET LOCAL transaction_timeout = '250ms'`;
	else await tx`SET LOCAL transaction_timeout = '1700ms'`;
	await tx`SET LOCAL lock_timeout = '100ms'`;
	await tx`SET LOCAL statement_timeout = '1200ms'`;
}

export async function canRunFullOpenRecovery(database: SQL): Promise<boolean> {
	const [row] = await database`SELECT current_setting('server_version_num')::int >= 180000
		AND current_setting('transaction_timeout', true) IS NOT NULL
		AND to_regclass('public.nossa_full_open_recovery_jobs') IS NOT NULL
		AND to_regclass('public.nossa_full_open_recovery_windows') IS NOT NULL AS supported`;
	if (row?.supported !== true) return false;
	const [grants] = await database`SELECT
		has_table_privilege('public.nossa_full_open_recovery_jobs', 'SELECT')
		AND has_table_privilege('public.nossa_full_open_recovery_jobs', 'UPDATE')
		AND has_table_privilege('public.nossa_full_open_recovery_windows', 'SELECT')
		AND has_table_privilege('public.nossa_full_open_recovery_windows', 'INSERT')
		AND has_table_privilege('public.nossa_full_open_recovery_windows', 'UPDATE') AS allowed`;
	return grants?.allowed === true;
}

async function claim(database: SQL, token: string, canStart: () => boolean, maxRate: number) {
	return database.begin(async tx => {
		await bound(tx, 'claim');
		const [job] = await tx<Job[]>`SELECT id,frontier_at,end_at,width_seconds,profile,resource,counters FROM public.nossa_full_open_recovery_jobs
			WHERE status IN ('queued','running') AND COALESCE(lease_until,'-infinity') <= clock_timestamp()
				AND COALESCE(next_request_at,'-infinity') <= clock_timestamp()
			LIMIT 1 FOR UPDATE SKIP LOCKED`;
		if (!job || !canStart()) return null;
		const now = new Date();
		const [pending] = await tx<Window[]>`SELECT id,job_id,start_at,end_at,root_start_at,depth,page_offset,failures,has_issues,history,issue_samples
			FROM public.nossa_full_open_recovery_windows WHERE job_id=${job.id}::uuid AND state='pending' AND retry_at <= statement_timestamp()
			ORDER BY retry_at,start_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`;
		let window = pending;
		if (!window && job.frontier_at < job.end_at) {
			const stop = new Date(Math.min(job.end_at.getTime(), job.frontier_at.getTime() + job.width_seconds * 1000));
			[window] = await tx<Window[]>`INSERT INTO public.nossa_full_open_recovery_windows(job_id,start_at,end_at,root_start_at)
				VALUES(${job.id}::uuid,${job.frontier_at},${stop},${job.frontier_at})
				RETURNING id,job_id,start_at,end_at,root_start_at,depth,page_offset,failures,has_issues,history,issue_samples`;
			const counters = { ...emptyFullOpenRecoveryCounters, ...job.counters };
			counters.windowsPending++;
			await tx`UPDATE public.nossa_full_open_recovery_jobs SET frontier_at=${stop},
				counters=${JSON.stringify(counters)}::text::jsonb WHERE id=${job.id}::uuid`;
		}
		if (!window) {
			const [retry] = await tx`SELECT retry_at FROM public.nossa_full_open_recovery_windows
				WHERE job_id=${job.id}::uuid AND state='pending' ORDER BY retry_at,start_at,id LIMIT 1`;
			if (retry) {
				await tx`UPDATE public.nossa_full_open_recovery_jobs SET next_request_at=${retry.retry_at},lease_token=NULL,lease_until=NULL,current_window_id=NULL
					WHERE id=${job.id}::uuid`;
				return null;
			}
			await tx`UPDATE public.nossa_full_open_recovery_jobs SET
				status=${job.counters.windowsUnresolved ? 'partial' : 'finished'},revision=revision+1,
				lease_token=NULL,lease_until=NULL,current_window_id=NULL WHERE id=${job.id}::uuid`;
			return 'progress' as const;
		}
		const spacing = 60_000 / Math.min(maxRate, fullOpenRecoveryProfiles[job.profile]);
		await tx`UPDATE public.nossa_full_open_recovery_jobs SET status='running',lease_token=${token}::uuid,
			current_window_id=${window.id}::uuid,lease_until=clock_timestamp()+interval '30 seconds',
			next_request_at=${new Date(now.getTime() + spacing)}
			WHERE id=${job.id}::uuid`;
		return { job, window, spacing };
	});
}

function digest(value: unknown) {
	return createHash('sha256').update(JSON.stringify(value)).digest();
}

function preparePage(window: Window, page: Extract<NossaPageFetchResult, { ok: true }>['page']) {
	const observations: NossaTicketWriteObservation[] = [];
	const rejections: NossaRejection[] = page.rejections.map(row => ({
		...(row.incident ? { incident: row.incident } : {}), reason: row.reason, fingerprint: digest(row.sourceRow)
	}));
	const incidents = [...page.rejections.flatMap(row => row.incident ? [row.incident] : [])];
	let previous = window.history.at(-1)?.statusDates?.at(-1) ??
		window.history.flatMap(item => item.statusDates ?? []).at(-1) ?? null;
	const start = window.start_at.toISOString().replace('.000Z', '.000000Z');
	const end = window.end_at.toISOString().replace('.000Z', '.000000Z');
	const haloEnd = new Date(window.end_at.getTime() + 1000).toISOString().replace('.000Z', '.000000Z');
	let invalid: string | null = null;
	for (const row of page.observations) {
		incidents.push(row.incident);
		const parsed = parseSourceTimestamp(row.sourceStatusDate);
		if (!parsed.ok) {
			rejections.push({ incident: row.incident, reason: 'invalid_source_field', fingerprint: digest(row.sourceRow) });
			continue;
		}
		const at = parsed.utcTimestamp;
		if (at < start || at >= haloEnd) invalid = 'status_date_outside_window';
		if (previous && at > previous) invalid ??= 'status_date_order_regression';
		previous = at;
		if (at >= end) continue; // Boundary overlap belongs to its own leaf.
		const projected = projectNossaTicketSourceFields(row.sourceRow);
		if (!projected.ok) {
			rejections.push({ incident: row.incident, reason: projected.reason, fingerprint: digest(row.sourceRow) });
		} else {
			observations.push({ incident: projected.incident, status: projected.status, fields: projected.fields,
				displayDetails: projected.displayDetails, sourcePayload: row.sourceRow });
		}
	}
	const description: NossaWindowPage = {
		count: page.rowCount, limit: page.limit, offset: page.offset,
		incidents: incidents.map(incident => digest(incident).toString('base64')),
		...(previous ? { statusDates: [previous] } : {})
	};
	const history = [...window.history, description];
	return { observations, rejections, history, result: invalid ? { kind: invalid } : inspectNossaWindowScan(limit, history) };
}

async function release(database: SQL, window: Window, token: string, reason: string, attempts: number, hold: boolean) {
	await database.begin(async tx => {
		await bound(tx, 'claim');
		const [job] = await tx<{ counters: Partial<FullOpenRecoveryCounters> }[]>`SELECT counters FROM public.nossa_full_open_recovery_jobs
			WHERE id=${window.job_id}::uuid AND lease_token=${token}::uuid AND lease_until>clock_timestamp() AND status='running' FOR UPDATE`;
		if (!job) return;
		const counters = { ...emptyFullOpenRecoveryCounters, ...job.counters };
		counters.requests += attempts;
		if (hold) counters.retries++;
		const terminal = hold && window.failures >= 3;
		if (terminal) {
			counters.windowsPending--;
			counters.windowsUnresolved++;
		}
		await tx`UPDATE public.nossa_full_open_recovery_jobs SET lease_token=NULL,lease_until=NULL,current_window_id=NULL,
			last_error=${reason},counters=${JSON.stringify(counters)}::text::jsonb,
			next_request_at=CASE WHEN ${hold} THEN GREATEST(next_request_at,clock_timestamp()+interval '2 minutes') ELSE next_request_at END
			WHERE id=${window.job_id}::uuid`;
		if (hold) await tx`UPDATE public.nossa_full_open_recovery_windows SET failures=failures+1,reason=${reason},
			state=${terminal ? 'unresolved' : 'pending'},retry_at=clock_timestamp()+interval '2 minutes',
			history=CASE WHEN ${terminal} THEN '[]'::jsonb ELSE history END
			WHERE id=${window.id}::uuid`;
	});
}

export async function processNossaFullOpenRecoverySlot(database: SQL, slot: Slot): Promise<RecoverySlotOutcome> {
	if (!slot.canStart()) return 'idle';
	const token = randomUUID();
	const claimed = await claim(database, token, slot.canStart, slot.maxRate ?? 1);
	if (!claimed) return 'idle';
	if (claimed === 'progress') return 'progress';
	const { job, window, spacing } = claimed;
	const stream = job.resource === 'nossa_closed' ? 'closed' : 'open';
	const startedAt = new Date();
	try {
		const response = slot.canStart() ? await slot.fetch({
			resource: job.resource, limit, offset: window.page_offset,
			dateFrom: formatNossaWibSecond(window.start_at.getTime() / 1000),
			dateTo: formatNossaWibSecond(window.end_at.getTime() / 1000)
		}) : { ok: false, reason: 'waiting_for_poll_slot' } as const;
		const telemetry = slot.telemetry();
		if (!slot.canCommit() || (!response.ok && response.reason === 'waiting_for_poll_slot')) {
			await release(database, window, token, 'waiting_for_poll_slot', telemetry.upstreamAttempts, false);
			return 'processed';
		}
		const page = response.ok ? preparePage(window, response.page) : null;
		if (!slot.canCommit()) {
			await release(database, window, token, 'waiting_for_poll_slot', telemetry.upstreamAttempts, false);
			return 'processed';
		}
		const writeStartedAt = performance.now();
		await database.begin(async tx => {
			await bound(tx, 'write');
			const [current] = await tx<{ counters: Partial<FullOpenRecoveryCounters> }[]>`SELECT counters FROM public.nossa_full_open_recovery_jobs
				WHERE id=${job.id}::uuid AND lease_token=${token}::uuid AND lease_until>clock_timestamp() AND status='running' FOR UPDATE`;
			if (!current) return;
			// A control mutation or a newer claim cannot pass this lock until commit.
			const counters = { ...emptyFullOpenRecoveryCounters, ...current.counters };
			counters.requests += telemetry.upstreamAttempts;
			const [run] = await tx<{ id: string }[]>`INSERT INTO public.sync_runs(stream,origin,status,window_from,window_to,started_at)
				VALUES(${stream},'full_open_recovery','running',${window.start_at},${window.end_at},${startedAt}) RETURNING id`;
			if (!run) throw new Error('full_open_run_missing');
			let state = 'pending';
			let reason = page?.result.kind ?? (response.ok ? 'coverage_unproven' : response.reason);
			let failures = window.failures;
			let retryAt: Date | null = null;
			let offset = window.page_offset;
			let history = window.history;
			let hasIssues = window.has_issues;
			const samples = new Map(window.issue_samples.map(issue => [issue.incident, issue]));
			const addIssue = (issue: FullOpenRecoveryIssue) => {
				if (samples.size < fullOpenRecoveryIssueLimit && /^[A-Z0-9_-]{1,100}$/.test(issue.incident) && !samples.has(issue.incident)) {
					samples.set(issue.incident, issue);
				}
			};
			let width = job.width_seconds;
			const valid = page && ['continue', 'observed_end', 'split_at_offset_limit'].includes(page.result.kind);
			if (response.ok) counters.fetched += response.page.rowCount;
			if (valid && page) {
				const written = page.observations.length ? await writeNossaTicketBatch(database, {
					runId: run.id, stream, sourceEndpoint: job.resource, observations: page.observations,
					derive: (await loadNossaCatalogSnapshot(tx)).derive, countPage: false, fullOpenRecovery: true
				}, tx) : null;
				if (page.rejections.length) {
					await writeNossaRejections(database, { runId: run.id, stream, rejections: page.rejections }, tx);
				}
				counters.rejected += page.rejections.length;
				for (const rejection of page.rejections) if (rejection.incident) addIssue({ incident: rejection.incident, reason: rejection.reason });
				for (const issue of written?.recoveryIssueSamples ?? []) addIssue(issue);
				const stale = written?.recoverySkipped?.stale ?? 0;
				const conflicts = written?.recoverySkipped?.conflicts ?? 0;
				counters.inserted += written?.inserted ?? 0;
				counters.updated += written?.updated ?? 0;
				const outsideTarget = written?.recoverySkipped?.outsideTarget ?? 0;
				counters.unchanged += (written?.unchanged ?? 0) - stale - conflicts - outsideTarget;
				counters.outsideTarget += outsideTarget;
				counters.stale += stale;
				counters.conflicts += conflicts;
				hasIssues ||= page.rejections.length > 0 || conflicts > 0;
				failures = 0;
				if (page.result.kind === 'continue' && 'nextOffset' in page.result) {
					offset = page.result.nextOffset;
					history = page.history;
				} else if (page.result.kind === 'observed_end') {
					state = hasIssues ? 'unresolved' : 'observed';
					reason = hasIssues ? 'observations_need_review' : 'coverage_unproven';
					if (!hasIssues && offset === 0 && response.ok && response.page.rowCount < limit / 2 && window.depth === 0) {
						width = Math.min(604800, job.width_seconds * 2);
					}
				}
			} else {
				const shared = ['rate_limited', 'unauthorized', 'circuit_open', 'request_gate_unavailable'].includes(reason);
				if (!shared) failures++;
				counters.retries++;
				// Longer provider cooldowns remain enforced by the shared gate.
				const providerDelay = !response.ok && response.reason === 'rate_limited' ? response.retryAfterMs ?? 0 : 0;
				const delay = Math.min(900_000, Math.max(60_000 * 2 ** Math.max(0, Math.min(4, failures - 1)), providerDelay));
				retryAt = new Date(Date.now() + delay + Math.floor(Math.random() * 1000));
				if (!shared && (failures >= 4 || ['upstream_rejected','invalid_config','invalid_filters','status_date_outside_window'].includes(reason))) state = 'unresolved';
			}
			const canRetryBySplit = reason === 'split_at_offset_limit' || reason === 'response_too_large' ||
				(failures >= 2 && ['repeated_incident','status_date_order_regression','invalid_page_sequence'].includes(reason));
			if (canRetryBySplit) {
				const split = splitNossaWindowAtMaximumOffset(window.start_at.getTime() / 1000, window.end_at.getTime() / 1000);
				const [total] = await tx`SELECT count(*)::int AS n FROM public.nossa_full_open_recovery_windows
					WHERE job_id=${job.id}::uuid AND root_start_at=${window.root_start_at}`;
				if (split.ok && window.depth < maxDepth && Number(total?.n) + 2 <= maxRootWindows) {
					const midpoint = new Date(split.secondWindow.startEpochSecond * 1000);
					await tx`INSERT INTO public.nossa_full_open_recovery_windows(job_id,start_at,end_at,root_start_at,depth)
						VALUES(${job.id}::uuid,${window.start_at},${midpoint},${window.root_start_at},${window.depth + 1}),
						(${job.id}::uuid,${midpoint},${window.end_at},${window.root_start_at},${window.depth + 1})`;
					state = 'split';
					counters.windowsPending += 2;
				} else {
					state = 'unresolved';
					reason = 'window_cannot_split';
				}
			}
			if (state !== 'pending') counters.windowsPending--;
			if (state === 'unresolved') counters.windowsUnresolved++;
			if (state === 'observed') {
				counters.windowsObserved++;
				counters.secondsObserved += (window.end_at.getTime() - window.start_at.getTime()) / 1000;
			}
			await tx`UPDATE public.nossa_full_open_recovery_windows SET state=${state},page_offset=${offset},pages=pages+${response.ok ? 1 : 0},
				failures=${failures},retry_at=COALESCE(${retryAt}::timestamptz,'-infinity'),reason=${reason},has_issues=${hasIssues},
				history=${JSON.stringify(state === 'pending' ? history : [])}::text::jsonb,
				issue_samples=${JSON.stringify([...samples.values()])}::text::jsonb WHERE id=${window.id}::uuid`;
			await tx`UPDATE public.sync_runs SET status=${response.ok ? 'partial' : 'failed'},finished_at=clock_timestamp(),
				error_code=${reason},pages=${response.ok ? 1 : 0},upstream_attempts=${telemetry.upstreamAttempts},
				http_successes=${telemetry.httpSuccesses},http_client_errors=${telemetry.httpClientErrors},
				http_server_errors=${telemetry.httpServerErrors},http_network_errors=${telemetry.httpNetworkErrors},
				http_429=${telemetry.http429},gate_wait_ms=${telemetry.gateWaitMs},gate_wait_max_ms=${telemetry.gateWaitMaxMs},
				gate_database_ms=${telemetry.gateDatabaseMs},gate_database_max_ms=${telemetry.gateDatabaseMaxMs},
				http_response_ms=${telemetry.httpResponseMs},http_response_max_ms=${telemetry.httpResponseMaxMs},
				retry_after_count=${telemetry.retryAfterCount},circuit_open_count=${telemetry.circuitOpenCount},auth_pause_count=${telemetry.authPauseCount}
				WHERE id=${run.id}::uuid`;
			await tx`UPDATE public.nossa_full_open_recovery_jobs SET lease_token=NULL,lease_until=NULL,current_window_id=NULL,
				last_commit_at=CASE WHEN ${Boolean(valid)} THEN clock_timestamp() ELSE last_commit_at END,
				last_error=${valid && state !== 'unresolved' ? null : reason},
				next_request_at=GREATEST(next_request_at,clock_timestamp()+${spacing} * interval '1 ms'),
				width_seconds=${width},counters=${JSON.stringify(counters)}::text::jsonb WHERE id=${job.id}::uuid`;
		});
		const writeMs = Math.round(performance.now() - writeStartedAt);
		if (writeMs >= 1_000) {
			console.warn({ event: 'nossa_full_open_recovery_slow_write', job_id: job.id, write_ms: writeMs });
			return 'database_held';
		}
		return 'processed';
	} catch (error) {
		const sqlState = error && typeof error === 'object' && 'errno' in error &&
			typeof error.errno === 'string' && /^[0-9A-Z]{5}$/.test(error.errno) ? error.errno : undefined;
		console.warn({ event: 'nossa_full_open_recovery_write_held', job_id: job.id, sql_state: sqlState });
		try { await release(database, window, token, 'database_write_failed', slot.telemetry().upstreamAttempts, true); }
		catch { /* Lease expiry makes the same page eligible for replay. */ }
		return 'database_held';
	}
}
