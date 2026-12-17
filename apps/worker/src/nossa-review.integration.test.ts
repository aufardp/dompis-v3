import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { getNossaOpenInventoryStartSeconds, reviewOldIncident, reviewOpenInventory, reviewWeek, type ReviewRequest } from './nossa-review';
import type { NossaSyncRunResult } from './nossa-sync-run';

test('resumes a dense weekly slice and retries failed incident lookup without advancing its cursor', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME), { max: 1 });
	const calls: ReviewRequest[] = [];
	const origins: Array<'weekly_review' | 'incident_review' | 'open_inventory'> = [];
	const empty: NossaSyncRunResult = { scanState: 'observed_end', pagesFetched: 1, projected: 0, rejected: 0,
		observations: [], rejections: [], checkpointEligible: false, coverageProven: false,
		runId: '00000000-0000-4000-8000-000000000001', inserted: 0, updated: 0, unchanged: 0,
		telemetry: { upstreamAttempts: 0, httpSuccesses: 0, httpRedirects: 0, httpClientErrors: 0, httpServerErrors: 0,
			httpNetworkErrors: 0, http429: 0, gateWaitMs: 0, gateWaitMaxMs: 0, gateDatabaseMs: 0, gateDatabaseMaxMs: 0,
		httpResponseMs: 0, httpResponseMaxMs: 0, retryAfterCount: 0, circuitOpenCount: 0, authPauseCount: 0 } };
	const run = async (request: ReviewRequest, origin: 'weekly_review' | 'incident_review' | 'open_inventory') => {
		calls.push(request);
		origins.push(origin);
		return empty;
	};
	try {
		await db`CREATE TEMP TABLE nossa_review_fixture(stream text primary key, state jsonb default '{}')`;
		await db`INSERT INTO nossa_review_fixture(stream) VALUES ('nossa_week_review'),('nossa_incident_review')`;
		await db`CREATE VIEW public.nossa_review_positions AS SELECT * FROM public.sync_checkpoints WHERE stream IN ('nossa_week_review','nossa_incident_review') WITH LOCAL CHECK OPTION`;
		await db`INSERT INTO public.sync_checkpoints(stream) SELECT stream FROM nossa_review_fixture`;
		await db`INSERT INTO tickets(incident,status,lifecycle,data_origin,migrated_at,operational_bucket,kpi_seg,rule_version) VALUES ('TEST-REVIEW','FINALCHECK','closed','legacy',now(),'unknown','unknown','test')`;
		const now = Date.UTC(2026, 11, 2);
		await reviewWeek(db, now, async (request) => { calls.push(request); return { ...empty, scanState: 'failed', failureReason: 'review_page_budget' }; });
		await reviewWeek(db, now + 60000, run);
		await reviewWeek(db, now + 120000, run);
		expect(calls[0]?.dateFrom).toBe(calls[1]?.dateFrom);
		expect(calls[0]?.dateTo).not.toBe(calls[1]?.dateTo);
		expect(calls[2]).toMatchObject({ resource: 'nossa_closed', dateTo: calls[1]?.dateTo });
		expect(origins).toEqual(['weekly_review', 'weekly_review']);
		await reviewWeek(db, now + 180000, async (request, origin) => {
			calls.push(request);
			origins.push(origin);
			return { ...empty, scanState: 'failed', failureReason: 'transport_exhausted' };
		});
		const [weeklyRetryOne] = await db`SELECT state FROM nossa_review_positions WHERE stream='nossa_week_review'`;
		expect(weeklyRetryOne.state.retry_count).toBe(1);
		const weeklyRetryAt = Number(weeklyRetryOne.state.retry_after) * 1000;
		const beforeCooldownRetry = calls.length;
		await reviewWeek(db, weeklyRetryAt - 1, run);
		expect(calls.length).toBe(beforeCooldownRetry);
		await reviewWeek(db, weeklyRetryAt, async (request, origin) => {
			calls.push(request);
			origins.push(origin);
			return { ...empty, scanState: 'failed', failureReason: 'transport_exhausted' };
		});
		expect(calls.length).toBe(beforeCooldownRetry + 1);
		expect(calls.at(-1)).toMatchObject({ resource: calls[3]?.resource, dateFrom: calls[3]?.dateFrom, dateTo: calls[3]?.dateTo });
		const [weeklyRetryTwo] = await db`SELECT state FROM nossa_review_positions WHERE stream='nossa_week_review'`;
		const weeklyRetryDelay = Number(weeklyRetryTwo.state.retry_after) - Math.floor(weeklyRetryAt / 1000);
		expect(weeklyRetryTwo.state.retry_count).toBe(2);
		expect(weeklyRetryDelay).toBeGreaterThanOrEqual(96);
		expect(weeklyRetryDelay).toBeLessThanOrEqual(144);
		const weeklyRetryTwoAt = Number(weeklyRetryTwo.state.retry_after) * 1000;
		await reviewWeek(db, weeklyRetryTwoAt - 1, run);
		expect(calls.length).toBe(beforeCooldownRetry + 1);
		await reviewWeek(db, weeklyRetryTwoAt, run);
		expect(calls.at(-1)).toMatchObject({ resource: calls[4]?.resource, dateFrom: calls[4]?.dateFrom, dateTo: calls[4]?.dateTo });
		const [weeklyRecovered] = await db`SELECT state FROM nossa_review_positions WHERE stream='nossa_week_review'`;
		expect(weeklyRecovered.state.retry_count).toBeUndefined();
		await db`UPDATE sync_checkpoints SET state=(state || '{"retry_count":10}'::jsonb) - 'retry_after' WHERE stream='nossa_week_review'`;
		const capCheckAt = weeklyRetryTwoAt + 2000;
		await reviewWeek(db, capCheckAt, async (request, origin) => {
			calls.push(request);
			origins.push(origin);
			return { ...empty, scanState: 'failed', failureReason: 'transport_exhausted' };
		});
		const [weeklyCapped] = await db`SELECT state FROM nossa_review_positions WHERE stream='nossa_week_review'`;
		const cappedDelay = Number(weeklyCapped.state.retry_after) - Math.floor(capCheckAt / 1000);
		expect(weeklyCapped.state.retry_count).toBe(11);
		expect(cappedDelay).toBeGreaterThanOrEqual(720);
		expect(cappedDelay).toBeLessThanOrEqual(900);
		await reviewOldIncident(db, now, async (request, origin) => {
			calls.push(request);
			origins.push(origin);
			return { ...empty, scanState: 'failed', failureReason: 'transport_exhausted' };
		});
		const [cursorAfterFailure] = await db`SELECT state->>'after' AS after FROM nossa_review_positions WHERE stream='nossa_incident_review'`;
		expect(cursorAfterFailure.after).toBeNull();
		const [incidentRetryOne] = await db`SELECT state FROM nossa_review_positions WHERE stream='nossa_incident_review'`;
		expect(incidentRetryOne.state.retry_count).toBe(1);
		const incidentRetryAt = Number(incidentRetryOne.state.retry_after) * 1000;
		const beforeIncidentCooldownRetry = calls.length;
		await reviewOldIncident(db, incidentRetryAt - 1, run);
		expect(calls.length).toBe(beforeIncidentCooldownRetry);
		await reviewOldIncident(db, incidentRetryAt, async (request, origin) => {
			calls.push(request);
			origins.push(origin);
			return { ...empty, scanState: 'failed', failureReason: 'transport_exhausted' };
		});
		const [incidentRetryTwo] = await db`SELECT state FROM nossa_review_positions WHERE stream='nossa_incident_review'`;
		const incidentRetryDelay = Number(incidentRetryTwo.state.retry_after) - Math.floor(incidentRetryAt / 1000);
		expect(incidentRetryTwo.state.retry_count).toBe(2);
		expect(incidentRetryDelay).toBeGreaterThanOrEqual(96);
		expect(incidentRetryDelay).toBeLessThanOrEqual(144);
		const incidentRetryTwoAt = Number(incidentRetryTwo.state.retry_after) * 1000;
		const beforeIncidentRecovery = calls.length;
		await reviewOldIncident(db, incidentRetryTwoAt - 1, run);
		expect(calls.length).toBe(beforeIncidentRecovery);
		await reviewOldIncident(db, incidentRetryTwoAt, run);
		expect(calls.slice(-2).map(r => [r.resource,r.incident])).toEqual([
			['nossa_closed','TEST-REVIEW'],['nossa','TEST-REVIEW']
		]);
		expect(origins.slice(-2)).toEqual(['incident_review','incident_review']);
		const [incidentRecovered] = await db`SELECT state FROM nossa_review_positions WHERE stream='nossa_incident_review'`;
		expect(incidentRecovered.state.retry_count).toBeUndefined();
		await reviewOldIncident(db, incidentRetryTwoAt, run);
		expect(calls.length).toBe(beforeIncidentRecovery + 2);
		expect((await db`SELECT lifecycle FROM tickets WHERE incident='TEST-REVIEW'`)[0].lifecycle).toBe('closed');
		const inventoryNow = Date.UTC(2026, 11, 2);
		const inventoryNowSeconds = Math.floor(inventoryNow / 1000);
		await db`UPDATE sync_checkpoints SET state=${JSON.stringify({ open_inventory: {
			start: inventoryNowSeconds - 86400, end: inventoryNowSeconds, width: 86400,
			cycle_started_at: inventoryNowSeconds - 3 * 86400, windows_completed: 3
		} })}::text::jsonb WHERE stream='nossa_week_review'`;
		let inventoryCalls = 0;
		const inventoryRun = async () => { inventoryCalls += 1; return empty; };
		const nextInventoryCycleMs = await reviewOpenInventory(db, inventoryNow, inventoryRun);
		const [completedInventory] = await db`SELECT state->'open_inventory' AS inventory FROM nossa_review_positions
			WHERE stream='nossa_week_review'`;
		expect(completedInventory.inventory.windows_completed).toBe(0);
		expect(Number(completedInventory.inventory.next_cycle_at)).toBe(inventoryNowSeconds + 86400);
		expect(nextInventoryCycleMs).toBe(Number(completedInventory.inventory.next_cycle_at) * 1000);
		const deferredCycleMs = await reviewOpenInventory(db, inventoryNow + 60_000, inventoryRun);
		expect(deferredCycleMs).toBe(nextInventoryCycleMs);
		expect(inventoryCalls).toBe(1);
		const nextInventoryAt = Number(completedInventory.inventory.next_cycle_at) * 1000;
		const nextInventoryDueMs = await reviewOpenInventory(db, nextInventoryAt, inventoryRun);
		expect(nextInventoryDueMs).toBeNull();
		expect(inventoryCalls).toBe(2);
		const [resumedInventory] = await db`SELECT state->'open_inventory' AS inventory FROM nossa_review_positions
			WHERE stream='nossa_week_review'`;
		expect(Number(resumedInventory.inventory.start)).toBe(getNossaOpenInventoryStartSeconds(nextInventoryAt) + 86400);
		expect(Number(resumedInventory.inventory.windows_completed)).toBe(1);
		const pageBudget = async () => ({ ...empty, scanState: 'failed' as const, failureReason: 'review_page_budget' });
		const weeklyEdgeNow = Date.UTC(2026, 11, 3);
		const weeklyEdgeSeconds = Math.floor(weeklyEdgeNow / 1000);
		await db`UPDATE sync_checkpoints SET state=${JSON.stringify({ review_state_version: 2,
			start: weeklyEdgeSeconds, end: weeklyEdgeSeconds + 2, width: 1, resource: 'nossa' })}::text::jsonb
			WHERE stream='nossa_week_review'`;
		await reviewWeek(db, weeklyEdgeNow, pageBudget);
		const [weeklyEdgeOpen] = await db`SELECT state FROM nossa_review_positions WHERE stream='nossa_week_review'`;
		expect(weeklyEdgeOpen.state).toMatchObject({ start: weeklyEdgeSeconds, width: 1, resource: 'nossa_closed',
			unresolved_page_budget_windows: 1 });
		await reviewWeek(db, weeklyEdgeNow + 1, pageBudget);
		const [weeklyEdgeClosed] = await db`SELECT state FROM nossa_review_positions WHERE stream='nossa_week_review'`;
		expect(weeklyEdgeClosed.state).toMatchObject({ start: weeklyEdgeSeconds + 1, width: 86400, resource: 'nossa',
			unresolved_page_budget_windows: 2 });
		const inventoryEdgeNow = Date.UTC(2026, 11, 4);
		const inventoryEdgeSeconds = Math.floor(inventoryEdgeNow / 1000);
		await db`UPDATE sync_checkpoints SET state=${JSON.stringify({ open_inventory: {
			start: inventoryEdgeSeconds, end: inventoryEdgeSeconds + 2, width: 1,
			cycle_started_at: inventoryEdgeSeconds - 3600, windows_completed: 5
		} })}::text::jsonb WHERE stream='nossa_week_review'`;
		await reviewOpenInventory(db, inventoryEdgeNow, pageBudget);
		const [inventoryEdge] = await db`SELECT state->'open_inventory' AS inventory FROM nossa_review_positions
			WHERE stream='nossa_week_review'`;
		expect(inventoryEdge.inventory).toMatchObject({ start: inventoryEdgeSeconds + 1, width: 86400,
			windows_completed: 6, unresolved_page_budget_windows: 1 });
		const adaptiveInventoryStart = inventoryEdgeSeconds + 100;
		await db`UPDATE sync_checkpoints SET state=${JSON.stringify({ open_inventory: {
			start: adaptiveInventoryStart, end: adaptiveInventoryStart + 86400, width: 86400,
			cycle_started_at: inventoryEdgeSeconds, windows_completed: 0
		} })}::text::jsonb WHERE stream='nossa_week_review'`;
		await reviewOpenInventory(db, inventoryEdgeNow + 10_000, pageBudget);
		const [adaptiveInventorySplit] = await db`SELECT state->'open_inventory' AS inventory FROM nossa_review_positions
			WHERE stream='nossa_week_review'`;
		expect(adaptiveInventorySplit.inventory).toMatchObject({ start: adaptiveInventoryStart, width: 43200 });
		const inventoryCallsBeforeResume = inventoryCalls;
		await reviewOpenInventory(db, inventoryEdgeNow + 11_000, inventoryRun);
		expect(inventoryCalls).toBe(inventoryCallsBeforeResume + 1);
		const [adaptiveInventoryResume] = await db`SELECT state->'open_inventory' AS inventory FROM nossa_review_positions
			WHERE stream='nossa_week_review'`;
		expect(adaptiveInventoryResume.inventory).toMatchObject({ start: adaptiveInventoryStart + 43200, width: 86400 });
	} finally {
		await db`DELETE FROM tickets WHERE incident='TEST-REVIEW'`;
		await db`DELETE FROM sync_checkpoints WHERE stream IN ('nossa_week_review','nossa_incident_review')`;
		await db`DROP VIEW IF EXISTS public.nossa_review_positions`;
		await db.close();
	}
});
