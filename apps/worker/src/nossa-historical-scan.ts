import { randomUUID } from 'node:crypto';
import type { SQL, TransactionSQL } from 'bun';
import {
	historicalPageLimit, inspectNossaWindowScan, parseSourceTimestamp, projectNossaTicketSourceFields,
	splitNossaWindowAtMaximumOffset, type HistoricalCandidateResult, type NossaWindowPage, type NossaWindowResource
} from '@dompis/contracts';
import { writeNossaTicketBatch, type NossaTicketWriteObservation } from '@dompis/db';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import { loadNossaCatalogSnapshot } from './nossa-catalog';
import type { NossaPageFetchInput, NossaPageFetchResult } from './nossa-client';
import type { NossaRunTelemetrySnapshot } from './nossa-run-telemetry';
import { describeNossaPage } from './nossa-window-driver';

const seedBatch = 500;
const writeBatch = 250;
const maxSplitDepth = 22;
const maxWindowsPerMonthAndResource = 512;
const requestSpacingMs = 60_000;

type HistoricalPageRequest = Omit<NossaPageFetchInput, 'baseUrl'>;
interface ClaimedWindow {
	id: string;
	scan_id: string;
	resource: NossaWindowResource;
	month: string;
	start_at: Date;
	end_at: Date;
	page_offset: number;
	page_history: NossaWindowPage[];
	failures: number;
	depth: number;
}
interface HistoricalSlot {
	canStart(): boolean;
	fetch(request: HistoricalPageRequest): Promise<NossaPageFetchResult>;
	telemetry(): NossaRunTelemetrySnapshot;
}

async function boundTransaction(tx: TransactionSQL) {
	await tx`SET LOCAL transaction_timeout = '1700ms'`;
	await tx`SET LOCAL lock_timeout = '250ms'`;
}

async function claimHistoricalWindow(database: SQL, token: string, canStart: () => boolean) {
	return database.begin(async tx => {
		await boundTransaction(tx);
		const [job] = await tx`SELECT id, seed_complete, report_from, report_until, cutoff_at,
			seed_after_at::text AS seed_after_at, seed_after_id
			FROM public.nossa_historical_scans
			WHERE status IN ('queued','running') AND COALESCE(lease_until,'-infinity') <= clock_timestamp()
				AND (NOT seed_complete OR COALESCE(next_request_at,'-infinity') <= clock_timestamp())
			FOR UPDATE SKIP LOCKED`;
		if (!job || !canStart()) return null;
		if (!job.seed_complete) {
			const [batch] = await tx`WITH picked AS MATERIALIZED (
				SELECT id, reported_at FROM public.tickets
				WHERE lifecycle='open' AND operational_bucket='kpi_customer'
					AND reported_at >= ${job.report_from} AND reported_at < ${job.report_until}
					AND created_at <= ${job.cutoff_at}
					AND (reported_at, id) > (
						COALESCE(${job.seed_after_at}::timestamptz,'-infinity'),
						COALESCE(${job.seed_after_id}::uuid,'00000000-0000-0000-0000-000000000000'))
				ORDER BY reported_at, id LIMIT ${seedBatch}
			), seeded AS (
				INSERT INTO public.nossa_historical_candidates(scan_id,ticket_id)
				SELECT ${job.id}::uuid,id FROM picked ON CONFLICT DO NOTHING
			)
			SELECT (SELECT reported_at::text FROM picked ORDER BY reported_at DESC,id DESC LIMIT 1) AS last_at,
				(SELECT id FROM picked ORDER BY reported_at DESC,id DESC LIMIT 1) AS last_id,
				count(*) < ${seedBatch} AS complete FROM picked`;
			const [existing] = batch?.complete
				? await tx`SELECT 1 FROM public.nossa_historical_candidates WHERE scan_id=${job.id}::uuid LIMIT 1` : [];
			if (batch?.complete && !existing) {
				await tx`UPDATE public.nossa_historical_windows SET state='observed',reason='no_candidates'
					WHERE scan_id=${job.id}::uuid AND state='pending'`;
			}
			await tx`UPDATE public.nossa_historical_scans SET
				status=${batch?.complete && !existing ? 'finished' : 'running'},
				seed_complete=${batch?.complete === true}, seed_after_at=${batch?.last_at ?? job.seed_after_at}::timestamptz,
				seed_after_id=${batch?.last_id ?? job.seed_after_id}::uuid WHERE id=${job.id}::uuid`;
			return 'progress' as const;
		}
		const [window] = await tx<ClaimedWindow[]>`SELECT id,scan_id,resource,month,start_at,end_at,page_offset,
			page_history,failures,depth FROM public.nossa_historical_windows
			WHERE scan_id=${job.id}::uuid AND state='pending' AND COALESCE(retry_at,'-infinity') <= clock_timestamp()
			ORDER BY month,start_at,depth,resource,id LIMIT 1`;
		if (!window) {
			const [waiting] = await tx`SELECT min(retry_at) AS next_at FROM public.nossa_historical_windows
				WHERE scan_id=${job.id}::uuid AND state='pending'`;
			if (waiting?.next_at) {
				await tx`UPDATE public.nossa_historical_scans SET next_request_at=${waiting.next_at}
					WHERE id=${job.id}::uuid`;
				return null;
			}
			await tx`UPDATE public.nossa_historical_scans SET status=CASE WHEN EXISTS (
				SELECT 1 FROM public.nossa_historical_windows WHERE scan_id=${job.id}::uuid AND state='unresolved'
			) THEN 'partial' ELSE 'finished' END WHERE id=${job.id}::uuid`;
			return 'progress' as const;
		}
		const [claim] = await tx`UPDATE public.nossa_historical_scans SET status='running',lease_token=${token}::uuid,
			lease_until=clock_timestamp()+interval '30 seconds',
			next_request_at=clock_timestamp()+${requestSpacingMs} * interval '1 millisecond'
			WHERE id=${job.id}::uuid AND COALESCE(next_request_at,'-infinity') <= clock_timestamp()
				AND EXISTS (SELECT 1 FROM public.nossa_historical_windows WHERE id=${window.id}::uuid
					AND COALESCE(retry_at,'-infinity') <= clock_timestamp())
			RETURNING id`;
		return claim ? window : null;
	});
}

async function applyHistoricalObservations(
	database: SQL, tx: TransactionSQL, window: ClaimedWindow, runId: string,
	response: Extract<NossaPageFetchResult, { ok: true }>
) {
	const candidates = await tx<{ incident: string; ticket_id: string }[]>`SELECT t.incident,c.ticket_id
		FROM public.tickets t JOIN public.nossa_historical_candidates c ON c.ticket_id=t.id
		WHERE c.scan_id=${window.scan_id}::uuid AND t.incident = ANY(${describeNossaPage(response.page).incidents}::text[])`;
	if (candidates.length === 0) return;
	const catalog = await loadNossaCatalogSnapshot(tx);
	const ids = new Map(candidates.map(row => [row.incident, row.ticket_id]));
	const results = new Map<string, HistoricalCandidateResult>(candidates.map(row => [row.ticket_id, 'review']));
	const observations: NossaTicketWriteObservation[] = [];
	for (const row of response.page.observations) {
		if (!ids.has(row.incident)) continue;
		const projection = projectNossaTicketSourceFields(row.sourceRow);
		if (projection.ok) observations.push({
			incident: projection.incident, status: projection.status, fields: projection.fields,
			displayDetails: projection.displayDetails, sourcePayload: row.sourceRow
		});
	}
	for (let offset = 0; offset < observations.length; offset += writeBatch) {
		const written = await writeNossaTicketBatch(database, {
			runId, stream: window.resource === 'nossa' ? 'open' : 'closed', sourceEndpoint: window.resource,
			observations: observations.slice(offset, offset + writeBatch), derive: catalog.derive,
			countPage: false, historicalCandidates: ids
		}, tx);
		for (const incident of written.historicalAccepted ?? []) results.set(ids.get(incident)!, 'active');
	}
	await tx.unsafe(`UPDATE public.nossa_historical_candidates c SET result=CASE
		WHEN incoming.result='active' THEN CASE WHEN t.status='CLOSED' THEN 'closed'
			WHEN t.lifecycle='open' THEN 'active' ELSE 'review' END
		ELSE incoming.result END
		FROM jsonb_to_recordset($1::jsonb) AS incoming(ticket_id uuid,result text)
		JOIN public.tickets t ON t.id=incoming.ticket_id
		WHERE c.ticket_id=incoming.ticket_id AND c.scan_id=$2::uuid`,
	[Array.from(results, ([ticket_id, result]) => ({ ticket_id, result })), window.scan_id]);
}

async function finishHistoricalPage(
	database: SQL, window: ClaimedWindow, token: string, response: NossaPageFetchResult,
	startedAt: Date, telemetry: NossaRunTelemetrySnapshot
) {
	await database.begin(async tx => {
		await boundTransaction(tx);
		const [claim] = await tx`SELECT id FROM public.nossa_historical_scans WHERE id=${window.scan_id}::uuid
			AND lease_token=${token}::uuid AND lease_until > clock_timestamp() AND status='running' FOR UPDATE`;
		if (!claim) return;
		await tx`UPDATE public.nossa_historical_scans SET lease_token=NULL,lease_until=NULL,
			last_request_at=CASE WHEN ${telemetry.upstreamAttempts} > 0 THEN clock_timestamp() ELSE last_request_at END,
			next_request_at=CASE WHEN ${telemetry.upstreamAttempts} > 0 THEN clock_timestamp()+interval '1 minute' ELSE next_request_at END
			WHERE id=${window.scan_id}::uuid`;
		if (!response.ok && response.reason === 'waiting_for_poll_slot') {
			await tx`UPDATE public.nossa_historical_scans SET next_request_at=NULL WHERE id=${window.scan_id}::uuid`;
			return;
		}
		const stream = window.resource === 'nossa' ? 'open' : 'closed';
		const [run] = await tx<{ id: string }[]>`INSERT INTO public.sync_runs(stream,origin,status,window_from,window_to,started_at)
			VALUES(${stream},'historical_review','running',${window.start_at},${window.end_at},${startedAt}) RETURNING id`;
		let reason = 'coverage_unproven';
		let rejected = 0;
		if (!response.ok) {
			reason = response.reason;
			const failures = window.failures + 1;
			const sharedGateHold = ['rate_limited','unauthorized','circuit_open','request_gate_unavailable'].includes(reason);
			const terminal = reason === 'upstream_rejected' || reason === 'invalid_config' || (!sharedGateHold && failures >= 4);
			const delay = Math.max(60_000 * Math.pow(2, Math.min(5, failures - 1)),
				response.reason === 'rate_limited' ? response.retryAfterMs ?? 0 : 0);
			await tx`UPDATE public.nossa_historical_windows SET reason=${reason},
				failures=${sharedGateHold ? window.failures : failures},state=${terminal ? 'unresolved' : 'pending'},
				retry_at=CASE WHEN ${terminal} THEN NULL ELSE clock_timestamp()+${delay} * interval '1 millisecond' END
				WHERE id=${window.id}::uuid`;
		} else {
			const described = describeNossaPage(response.page);
			const utcDates = described.statusDates?.map(value => {
				const parsed = parseSourceTimestamp(value);
				return parsed.ok ? parsed.utcTimestamp : null;
			}) ?? [];
			const page = { ...described, statusDates: utcDates };
			const history = [...window.page_history, page];
			const outsideWindow = utcDates.some(value => {
				if (!value) return false;
				const time = Date.parse(value);
				return time < window.start_at.getTime() || time >= window.end_at.getTime();
			});
			const scanned = outsideWindow ? { kind: 'status_date_outside_window' } as const
				: inspectNossaWindowScan(historicalPageLimit, history);
			rejected = response.page.rejections.length + response.page.observations.filter(
				row => !projectNossaTicketSourceFields(row.sourceRow).ok).length;
			if (scanned.kind === 'continue' || scanned.kind === 'observed_end' || scanned.kind === 'split_at_offset_limit') {
				await applyHistoricalObservations(database, tx, window, run!.id, response);
			}
			if (scanned.kind === 'continue') {
				await tx`UPDATE public.nossa_historical_windows SET page_offset=${scanned.nextOffset},page_history=${JSON.stringify(history)}::jsonb,
					pages=pages+1,failures=0,reason=NULL,retry_at=NULL WHERE id=${window.id}::uuid`;
			} else if (scanned.kind === 'observed_end') {
				await tx`UPDATE public.nossa_historical_windows SET state='observed',page_history='[]',pages=pages+1,
					reason=NULL,retry_at=NULL WHERE id=${window.id}::uuid`;
			} else {
				reason = scanned.kind;
				const split = splitNossaWindowAtMaximumOffset(window.start_at.getTime() / 1000, window.end_at.getTime() / 1000);
				const [splitBudget] = await tx`SELECT count(*)::int AS used FROM public.nossa_historical_windows
					WHERE scan_id=${window.scan_id}::uuid AND month=${window.month} AND resource=${window.resource}`;
				const canSplit = split.ok && !outsideWindow && window.depth < maxSplitDepth &&
					Number(splitBudget?.used ?? maxWindowsPerMonthAndResource) + 2 <= maxWindowsPerMonthAndResource;
				if (split.ok && canSplit) {
					await tx`INSERT INTO public.nossa_historical_windows(scan_id,resource,month,start_at,end_at,depth) VALUES
						(${window.scan_id}::uuid,${window.resource},${window.month},${window.start_at},
						 to_timestamp(${split.secondWindow.startEpochSecond}),${window.depth + 1}),
						(${window.scan_id}::uuid,${window.resource},${window.month},
						 to_timestamp(${split.secondWindow.startEpochSecond}),${window.end_at},${window.depth + 1})`;
				}
				await tx`UPDATE public.nossa_historical_windows SET state=${canSplit ? 'split' : 'unresolved'},
					pages=pages+1,page_history='[]',reason=${reason},retry_at=NULL WHERE id=${window.id}::uuid`;
			}
		}
		await tx`UPDATE public.sync_runs SET status='partial',finished_at=clock_timestamp(),error_code=${reason},
			pages=${response.ok ? 1 : 0},rejected=${rejected},upstream_attempts=${telemetry.upstreamAttempts},
			http_successes=${telemetry.httpSuccesses},http_redirects=${telemetry.httpRedirects},
			http_client_errors=${telemetry.httpClientErrors},http_server_errors=${telemetry.httpServerErrors},
			http_network_errors=${telemetry.httpNetworkErrors},http_429=${telemetry.http429},
			gate_wait_ms=${telemetry.gateWaitMs},gate_wait_max_ms=${telemetry.gateWaitMaxMs},
			gate_database_ms=${telemetry.gateDatabaseMs},gate_database_max_ms=${telemetry.gateDatabaseMaxMs},
			http_response_ms=${telemetry.httpResponseMs},http_response_max_ms=${telemetry.httpResponseMaxMs},
			retry_after_count=${telemetry.retryAfterCount},circuit_open_count=${telemetry.circuitOpenCount},
			auth_pause_count=${telemetry.authPauseCount} WHERE id=${run!.id}::uuid`;
	});
}

async function deferHistoricalWrite(database: SQL, window: ClaimedWindow, token: string) {
	await database.begin(async tx => {
		await tx`SET LOCAL transaction_timeout = '250ms'`;
		await tx`SET LOCAL lock_timeout = '100ms'`;
		const [claim] = await tx`UPDATE public.nossa_historical_scans SET lease_token=NULL,lease_until=NULL
			WHERE id=${window.scan_id}::uuid AND status='running' AND lease_token=${token}::uuid AND lease_until > clock_timestamp()
			RETURNING id`;
		if (!claim) return;
		await tx`UPDATE public.nossa_historical_windows SET failures=failures+1,reason='database_write_failed',
			state=CASE WHEN failures>=3 THEN 'unresolved' ELSE 'pending' END,
			retry_at=CASE WHEN failures>=3 THEN NULL ELSE clock_timestamp()+interval '1 minute' END
			WHERE id=${window.id}::uuid`;
	});
}

/** Process one bounded seed batch or one provider page. No waits or retries occur in this turn. */
export async function processNossaHistoricalSlot(database: SQL, slot: HistoricalSlot): Promise<boolean> {
	if (!slot.canStart()) return false;
	const token = randomUUID();
	const window = await claimHistoricalWindow(database, token, slot.canStart);
	if (window === 'progress') return true;
	if (!window) return false;
	const startedAt = new Date();
	const response = slot.canStart() ? await slot.fetch({
		resource: window.resource, limit: historicalPageLimit, offset: window.page_offset,
		dateFrom: formatNossaWibSecond(window.start_at.getTime() / 1000),
		dateTo: formatNossaWibSecond(window.end_at.getTime() / 1000 - 1)
	}) : { ok: false, reason: 'waiting_for_poll_slot' } as const;
	try {
		await finishHistoricalPage(database, window, token, response, startedAt, slot.telemetry());
	} catch {
		console.error({ event: 'nossa_historical_page_commit_failed', resource: window.resource });
		await deferHistoricalWrite(database, window, token);
	}
	return true;
}
