import type { SQL } from 'bun';
import type { NossaWindowResource } from '@dompis/contracts';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import type { NossaSyncRunResult, NossaSyncRunOrigin } from './nossa-sync-run';

const week = 7 * 86400;
const openInventoryLookbackSeconds = 90 * 86400;
const openInventoryRescanIntervalSeconds = 24 * 60 * 60;
const reviewSliceSeconds = 24 * 60 * 60;
const openInventoryMaximumSliceSeconds = 7 * reviewSliceSeconds;
const reviewStateVersion = 2;
const sparseWindowRowThreshold = 800;
const reviewRetryBaseSeconds = 60;
const reviewRetryMaximumSeconds = 900;
type Position = 'nossa_week_review' | 'nossa_incident_review';
export interface ReviewRequest {
	resource: NossaWindowResource;
	dateFrom: string;
	dateTo: string;
	limit: number;
	incident?: string;
	onePage?: boolean;
}
type ReviewOrigin = Extract<NossaSyncRunOrigin, 'weekly_review' | 'incident_review' | 'open_inventory'>;
type Run = (request: ReviewRequest, origin: ReviewOrigin) => Promise<NossaSyncRunResult | undefined>;

export function getNossaOpenInventoryStartSeconds(nowMilliseconds: number): number {
	if (!Number.isFinite(nowMilliseconds)) throw new Error('invalid_nossa_inventory_clock');
	return Math.floor(nowMilliseconds / 1000) - openInventoryLookbackSeconds;
}

export function buildNossaOpenInventoryLogFields(input: {
	readonly start: number;
	readonly stop: number;
	readonly width: number;
	readonly elapsedMs: number;
	readonly result: NossaSyncRunResult | null;
}) {
	return {
		date_from: formatNossaWibSecond(input.start),
		date_to: formatNossaWibSecond(input.stop - 1),
		requested_window_seconds: input.width,
		requested_window_days: Number((input.width / 86400).toFixed(5)),
		elapsed_ms: Math.max(0, Math.round(input.elapsedMs)),
		scan_state: input.result?.scanState ?? 'sync_run_failed',
		failure_reason: input.result?.failureReason ?? null,
		pages_fetched: input.result?.pagesFetched ?? 0,
		projected: input.result?.projected ?? 0,
		rejected: input.result?.rejected ?? 0
	};
}

export function buildNossaStaleReviewLogFields(input: {
	readonly lifecycle: 'open' | 'closed';
	readonly statusAgeDays: number | null;
	readonly attemptedEndpoints: number;
	readonly result: NossaSyncRunResult | null;
	readonly failureCode?: string | null;
}) {
	const outcome = input.failureCode ? 'failed' : input.result
		? input.result.inserted > 0 ? 'inserted' : input.result.updated > 0 ? 'updated' : 'unchanged'
		: 'not_found';
	return {
		candidate_lifecycle: input.lifecycle,
		status_age_days: input.statusAgeDays,
		attempted_endpoints: input.attemptedEndpoints,
		outcome,
		inserted: input.result?.inserted ?? 0,
		updated: input.result?.updated ?? 0,
		unchanged: input.result?.unchanged ?? 0,
		...(input.failureCode ? { error_code: input.failureCode } : {})
	};
}

async function position(database: SQL, stream: Position) {
	const [row] = await database`SELECT state FROM public.nossa_review_positions WHERE stream=${stream}`;
	if (!row) throw new Error('review_position_missing');
	return row.state as Record<string, unknown>;
}

async function save(database: SQL, stream: Position, state: Record<string, unknown>) {
	await database`UPDATE public.nossa_review_positions SET state=${JSON.stringify(state)}::text::jsonb WHERE stream=${stream}`;
}

function isReviewCoolingDown(state: Record<string, unknown>, now: number): boolean {
	return typeof state.retry_after === 'number' && Number.isFinite(state.retry_after) &&
		now < state.retry_after * 1000;
}

function withReviewCooldown(state: Record<string, unknown>, now: number): Record<string, unknown> {
	const previousAttempt = typeof state.retry_count === 'number' && Number.isSafeInteger(state.retry_count) && state.retry_count > 0
		? state.retry_count : 0;
	const retryCount = previousAttempt + 1;
	const exponentialDelay = Math.min(reviewRetryMaximumSeconds,
		reviewRetryBaseSeconds * 2 ** Math.min(retryCount - 1, 10));
	const jitteredDelay = Math.min(reviewRetryMaximumSeconds, Math.round(exponentialDelay * (0.8 + Math.random() * 0.4)));
	return { ...state, retry_count: retryCount, retry_after: Math.floor(now / 1000) + jitteredDelay };
}

function withoutReviewCooldown(state: Record<string, unknown>): Record<string, unknown> {
	const { retry_count: _retryCount, retry_after: _retryAfter, ...readyState } = state;
	return readyState;
}

function nonnegativeStateCount(state: Record<string, unknown>, key: string): number {
	const value = state[key];
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export async function reviewOldIncident(database: SQL, now: number, run: Run) {
	const key = 'nossa_incident_review';
	const state = await position(database, key);
	if (isReviewCoolingDown(state, now)) return;
	const [ticket] = await database`SELECT incident,lifecycle,status_at FROM public.tickets
		WHERE lifecycle IN ('open','closed') AND (status_at IS NULL OR status_at < ${new Date(now - week * 1000)})
		AND incident > ${typeof state.after === 'string' ? state.after : ''}
		AND incident ~ '^[A-Z0-9_-]{1,32}$' ORDER BY incident LIMIT 1`;
	if (ticket) {
		const incident = String(ticket.incident);
		const resources = ticket.lifecycle === 'closed' ? ['nossa_closed', 'nossa'] as const : ['nossa', 'nossa_closed'] as const;
		const bound = formatNossaWibSecond(Math.floor(now / 1000));
		let lookupComplete = true;
		let attemptedEndpoints = 0;
		let selected: NossaSyncRunResult | null = null;
		let failureCode: string | null = null;
		for (const resource of resources) {
			attemptedEndpoints += 1;
			const result = await run({ resource, incident, limit: 1000, dateFrom: bound, dateTo: bound }, 'incident_review');
			if (result?.scanState !== 'observed_end' || result.rejected) {
				lookupComplete = false;
				failureCode = result?.failureReason ?? result?.scanState ?? 'sync_run_failed';
				break;
			}
			if (result.observations.some(row => row.incident === incident)) {
				selected = result;
				break;
			}
		}
		const statusAt = ticket.status_at === null ? null : new Date(ticket.status_at as string | number).getTime();
		const statusAgeDays = statusAt !== null && Number.isFinite(statusAt)
			? Math.max(0, Math.floor((now - statusAt) / (24 * 60 * 60 * 1000))) : null;
		if (!lookupComplete) {
			await save(database, key, withReviewCooldown(state, now));
			console.warn({ event: 'nossa_stale_review_finished', ...buildNossaStaleReviewLogFields({
				lifecycle: ticket.lifecycle as 'open' | 'closed', statusAgeDays, attemptedEndpoints, result: null, failureCode
			}) });
			return;
		}
		console.info({ event: 'nossa_stale_review_finished', ...buildNossaStaleReviewLogFields({
			lifecycle: ticket.lifecycle as 'open' | 'closed', statusAgeDays, attemptedEndpoints, result: selected
		}) });
	}
	// Each attempt gets a turn, including misses or failures, on the next pass.
	await save(database, key, { after: ticket?.incident ?? '' });
}

export async function reviewWeek(database: SQL, now: number, run: Run) {
	const key = 'nossa_week_review';
	const state = await position(database, key);
	if (isReviewCoolingDown(state, now)) return;
	const end = typeof state.end === 'number' ? state.end : Math.floor(now / 1000);
	const start = typeof state.start === 'number' ? state.start : end - week;
	const storedWidth = typeof state.width === 'number' && Number.isSafeInteger(state.width) && state.width > 0
		? state.width : reviewSliceSeconds;
	// The previous cursor used one-hour slices. Upgrade that persisted cursor
	// once; later reductions remain in effect for dense ranges and grow on sparse ones.
	const width = state.review_state_version === reviewStateVersion
		? Math.min(storedWidth, reviewSliceSeconds) : reviewSliceSeconds;
	const stop = Math.min(end, start + width);
	const resource = state.resource === 'nossa_closed' ? 'nossa_closed' : 'nossa';
	const activeState = { ...state, review_state_version: reviewStateVersion, start, end, resource, width };
	await save(database, key, activeState);
	const result = await run({ resource, dateFrom: formatNossaWibSecond(start),
		dateTo: formatNossaWibSecond(stop - 1), limit: 1000, onePage: width > 1 }, 'weekly_review');
	if (result?.failureReason === 'review_page_budget') {
		if (width > 1) {
			await save(database, key, { ...activeState, width: Math.max(1, Math.floor(width / 2)) });
			return;
		}
		const unresolvedWindows = nonnegativeStateCount(activeState, 'unresolved_page_budget_windows') + 1;
		console.warn({ event: 'nossa_weekly_review_unsplittable_window', resource,
			date_from: formatNossaWibSecond(start), date_to: formatNossaWibSecond(stop - 1), unresolved_windows: unresolvedWindows });
		if (resource === 'nossa') {
			await save(database, key, { ...activeState, resource: 'nossa_closed', unresolved_page_budget_windows: unresolvedWindows });
		} else if (stop < end) {
			await save(database, key, { ...activeState, start: stop, width: reviewSliceSeconds,
				resource: 'nossa', unresolved_page_budget_windows: unresolvedWindows });
		} else {
			await save(database, key, { review_state_version: reviewStateVersion, start: Math.floor(now / 1000) - week,
				end: Math.floor(now / 1000), width: reviewSliceSeconds, resource: 'nossa',
				last_cycle_unresolved_page_budget_windows: unresolvedWindows,
				...(state.open_inventory !== undefined ? { open_inventory: state.open_inventory } : {}) });
		}
		return;
	}
	if (result?.scanState !== 'observed_end') {
		await save(database, key, withReviewCooldown(activeState, now));
		return;
	}
	if (result.rejected > 0) {
		// Valid rows from this bounded window were already written and rejected
		// rows were quarantined. Keep the weekly lane moving; the rolling review
		// revisits this window on its next pass instead of letting one bad row
		// block discovery and refresh for every later ticket.
		console.warn({ event: 'nossa_weekly_review_window_rejected', resource,
			date_from: formatNossaWibSecond(start), date_to: formatNossaWibSecond(stop - 1),
			rejected: result.rejected, retry_on_next_review_cycle: true });
	}
	const observedRows = result.projected + result.rejected;
	const nextWidth = resource === 'nossa_closed' && result.pagesFetched === 1 && observedRows < sparseWindowRowThreshold
		? Math.min(reviewSliceSeconds, width * 2) : width;
	const readyState = withoutReviewCooldown(activeState);
	const next = resource === 'nossa'
		? { ...readyState, start, end, width, resource: 'nossa_closed' }
		: stop < end
			? { ...readyState, start: stop, end, width: nextWidth, resource: 'nossa' }
			: { review_state_version: reviewStateVersion, start: Math.floor(now / 1000) - week,
				end: Math.floor(now / 1000), width: reviewSliceSeconds, resource: 'nossa',
				...(state.open_inventory !== undefined ? { open_inventory: state.open_inventory } : {}) };
	await save(database, key, next);
}

/** Reconcile the operator-selected 90-day open history in bounded, resumable slices. */
export async function reviewOpenInventory(database: SQL, now: number, run: Run) {
	const key = 'nossa_week_review';
	const state = await position(database, key);
	const inventory = typeof state.open_inventory === 'object' && state.open_inventory !== null
		? state.open_inventory as Record<string, unknown> : {};
	if (isReviewCoolingDown(inventory, now)) {
		return typeof inventory.retry_after === 'number' ? inventory.retry_after * 1000 : null;
	}
	const nowSeconds = Math.floor(now / 1000);
	const nextCycleAt = typeof inventory.next_cycle_at === 'number' ? inventory.next_cycle_at : null;
	if (nextCycleAt !== null && nowSeconds < nextCycleAt) return nextCycleAt * 1000;
	const startingCycle = typeof inventory.cycle_started_at !== 'number' || (nextCycleAt !== null && nowSeconds >= nextCycleAt);
	const { next_cycle_at: _nextCycleAt, ...cycleState } = inventory;
	const start = !startingCycle && typeof inventory.start === 'number'
		? inventory.start : getNossaOpenInventoryStartSeconds(now);
	const end = !startingCycle && typeof inventory.end === 'number' ? inventory.end : nowSeconds;
	const storedWidth = typeof inventory.width === 'number' && Number.isSafeInteger(inventory.width) && inventory.width > 0
		? inventory.width : reviewSliceSeconds;
	const width = Math.min(startingCycle ? reviewSliceSeconds : storedWidth, openInventoryMaximumSliceSeconds);
	const stop = Math.min(end, start + width);
	const activeInventory = { ...cycleState, start, end, width,
		cycle_started_at: startingCycle ? nowSeconds : inventory.cycle_started_at,
		windows_completed: startingCycle ? 0 : Number.isSafeInteger(inventory.windows_completed) && Number(inventory.windows_completed) >= 0
			? Number(inventory.windows_completed) : 0,
		unresolved_page_budget_windows: startingCycle ? 0 : nonnegativeStateCount(inventory, 'unresolved_page_budget_windows') };
	if (startingCycle) await save(database, key, { ...state, open_inventory: activeInventory });
	const runStartedAt = performance.now();
	const result = await run({ resource: 'nossa', dateFrom: formatNossaWibSecond(start),
		dateTo: formatNossaWibSecond(stop - 1), limit: 1000, onePage: width > 1 }, 'open_inventory');
	console.info({ event: 'nossa_open_inventory_window_finished', ...buildNossaOpenInventoryLogFields({
		start, stop, width, elapsedMs: performance.now() - runStartedAt, result: result ?? null
	}) });
	if (result?.failureReason === 'review_page_budget') {
		if (width > 1) {
			await save(database, key, { ...state, open_inventory: { ...activeInventory,
				width: Math.max(1, Math.floor(width / 2)) } });
			return null;
		}
		const unresolvedWindows = nonnegativeStateCount(activeInventory, 'unresolved_page_budget_windows') + 1;
		console.warn({ event: 'nossa_open_inventory_unsplittable_window',
			date_from: formatNossaWibSecond(start), date_to: formatNossaWibSecond(stop - 1),
			unresolved_windows: unresolvedWindows });
		const previousWindows = nonnegativeStateCount(activeInventory, 'windows_completed');
		if (stop < end) {
			await save(database, key, { ...state, open_inventory: { ...activeInventory, start: stop,
				width: reviewSliceSeconds, windows_completed: previousWindows + 1,
				unresolved_page_budget_windows: unresolvedWindows } });
			return null;
		}
		const nextCycleAtSeconds = nowSeconds + openInventoryRescanIntervalSeconds;
		await save(database, key, { ...state, open_inventory: { start: getNossaOpenInventoryStartSeconds(now),
			end: nowSeconds, width: reviewSliceSeconds, cycle_started_at: nowSeconds, windows_completed: 0,
			unresolved_page_budget_windows: 0, last_cycle_unresolved_page_budget_windows: unresolvedWindows,
			last_cycle_windows_completed: previousWindows + 1,
			next_cycle_at: nextCycleAtSeconds } });
		console.info({ event: 'nossa_open_inventory_cycle_finished',
			windows_completed: previousWindows + 1,
			cycle_elapsed_seconds: Math.max(0, nowSeconds - Number(activeInventory.cycle_started_at ?? nowSeconds)),
			unresolved_page_budget_windows: unresolvedWindows,
			next_cycle_after_seconds: openInventoryRescanIntervalSeconds });
		return nextCycleAtSeconds * 1000;
	}
	if (result?.scanState !== 'observed_end') {
		const coolingInventory = withReviewCooldown(activeInventory, now);
		await save(database, key, { ...state, open_inventory: coolingInventory });
		return typeof coolingInventory.retry_after === 'number' ? coolingInventory.retry_after * 1000 : null;
	}
	if (result.rejected > 0) {
		console.warn({ event: 'nossa_open_inventory_window_rejected',
			date_from: formatNossaWibSecond(start), date_to: formatNossaWibSecond(stop - 1),
			rejected: result.rejected, retry_on_next_inventory_cycle: true });
	}
	const observedRows = result.projected + result.rejected;
	const nextWidth = result.pagesFetched === 1 && observedRows < sparseWindowRowThreshold
		? Math.min(openInventoryMaximumSliceSeconds, width * 2) : width;
	const readyInventory = withoutReviewCooldown(activeInventory);
	const previousWindows = Number.isSafeInteger(readyInventory.windows_completed) && Number(readyInventory.windows_completed) >= 0
		? Number(readyInventory.windows_completed) : 0;
	const windowsCompleted = previousWindows + 1;
	const nextInventory = stop < end
		? { ...readyInventory, start: stop, width: nextWidth, windows_completed: windowsCompleted }
		: { start: getNossaOpenInventoryStartSeconds(now), end: nowSeconds,
			width: reviewSliceSeconds, cycle_started_at: nowSeconds, windows_completed: 0,
			unresolved_page_budget_windows: 0,
			last_cycle_unresolved_page_budget_windows: nonnegativeStateCount(readyInventory, 'unresolved_page_budget_windows'),
			last_cycle_windows_completed: windowsCompleted,
			next_cycle_at: nowSeconds + openInventoryRescanIntervalSeconds };
	if (stop >= end) {
		console.info({ event: 'nossa_open_inventory_cycle_finished', windows_completed: windowsCompleted,
			cycle_elapsed_seconds: Math.max(0, nowSeconds - Number(readyInventory.cycle_started_at ?? nowSeconds)),
			unresolved_page_budget_windows: nonnegativeStateCount(readyInventory, 'unresolved_page_budget_windows'),
			next_cycle_after_seconds: openInventoryRescanIntervalSeconds });
	}
	await save(database, key, { ...state, open_inventory: nextInventory });
	return stop >= end ? (nowSeconds + openInventoryRescanIntervalSeconds) * 1000 : null;
}
