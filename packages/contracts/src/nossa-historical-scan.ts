import type { NossaWindowResource } from './nossa-window-response';

export const historicalFirstMonth = '2026-01';
export const historicalPageLimit = 1000;
export type HistoricalScanStatus = 'queued' | 'running' | 'paused' | 'finished' | 'partial';
export type HistoricalCandidateResult = 'unseen' | 'closed' | 'active' | 'review';

export interface HistoricalWindow {
	resource: NossaWindowResource;
	startAt: number;
	endAt: number;
}

export function historicalCurrentMonth(now: number): string {
	return new Date(now + 7 * 3600_000).toISOString().slice(0, 7);
}

function monthStart(month: string): number {
	return Date.parse(month + '-01T00:00:00+07:00') / 1000;
}

function nextMonthStart(start: number): number {
	const calendar = new Date(start * 1000 + 7 * 3600_000);
	calendar.setUTCMonth(calendar.getUTCMonth() + 1);
	return calendar.getTime() / 1000 - 7 * 3600;
}

export function historicalReportRange(fromMonth: string, toMonth: string, now: number) {
	const valid = /^\d{4}-(0[1-9]|1[0-2])$/;
	if (!valid.test(fromMonth) || !valid.test(toMonth) || fromMonth < historicalFirstMonth ||
		fromMonth > toMonth || toMonth >= historicalCurrentMonth(now)) return null;
	return { startAt: monthStart(fromMonth), endAt: nextMonthStart(monthStart(toMonth)) };
}

/** Seconds in [startAt, endAt). The provider receives endAt minus one second. */
export function buildHistoricalWindows(startAt: number, cutoff: number): HistoricalWindow[] {
	const windows: HistoricalWindow[] = [];
	const end = Math.floor(cutoff / 1000) + 1;
	for (let start = startAt; start < end;) {
		const next = Math.min(nextMonthStart(start), end);
		for (const resource of ['nossa', 'nossa_closed'] as const) windows.push({ resource, startAt: start, endAt: next });
		start = next;
	}
	return windows;
}

export interface HistoricalScanSnapshot {
	job: null | {
		id: string;
		status: HistoricalScanStatus;
		fromMonth: string;
		toMonth: string;
		cutoffAt: string;
		seedComplete: boolean;
		lastRequestAt: string | null;
		leaseUntil: string | null;
		counts: Record<HistoricalCandidateResult, number>;
		months: {
			month: string;
			resource: NossaWindowResource;
			pending: number;
			observed: number;
			unresolved: number;
			pages: number;
			retryAt: string | null;
		}[];
	};
	pollingEnabled: boolean;
	authPaused: boolean;
}
