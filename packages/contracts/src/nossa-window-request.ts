import { parseSourceTimestamp } from './source-timestamp';
import type { NossaWindowResource } from './nossa-window-response';

export interface NossaWindowPageRequestTargetInput {
	readonly resource: NossaWindowResource;
	readonly dateFrom: string;
	readonly dateTo: string;
	readonly limit: number;
	readonly offset: number;
}

export type NossaWindowPageRequestTargetResult =
	| { readonly ok: true; readonly target: string }
	| { readonly ok: false; readonly reason: 'invalid_request' };

const dateOnlyPattern = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const dateAndTimePattern = /^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/;
const closedHistoryFloor = '2026-01-01';

function isValidDateFilter(value: string): boolean {
	if (dateOnlyPattern.test(value)) return parseSourceTimestamp(`${value}T00:00:00Z`).ok;
	return dateAndTimePattern.test(value) && parseSourceTimestamp(value).ok;
}

function closedWindowIsValid(dateFrom: string, dateTo: string): boolean {
	const fromDay = dateFrom.slice(0, 10);
	const toDay = dateTo.slice(0, 10);
	if (fromDay < closedHistoryFloor || toDay < closedHistoryFloor) return false;
	const from = Date.parse(`${fromDay}T00:00:00Z`);
	const to = Date.parse(`${toDay}T00:00:00Z`);
	return (to - from) / 86_400_000 < 31;
}

/** Builds a fixed-path, bounded GET target; callers provide already-resolved inclusive provider bounds. */
export function buildNossaWindowPageRequestTarget(
	request: NossaWindowPageRequestTargetInput
): NossaWindowPageRequestTargetResult {
	if ((request.resource !== 'nossa' && request.resource !== 'nossa_closed') ||
		!isValidDateFilter(request.dateFrom) || !isValidDateFilter(request.dateTo) ||
		request.dateFrom > request.dateTo ||
		(request.resource === 'nossa_closed' && !closedWindowIsValid(request.dateFrom, request.dateTo)) ||
		!Number.isInteger(request.limit) || request.limit < 1 || request.limit > 1000 ||
		!Number.isInteger(request.offset) || request.offset < 0 || request.offset > 5000) {
		return { ok: false, reason: 'invalid_request' };
	}

	const query = new URLSearchParams();
	query.set('date_from', request.dateFrom);
	query.set('date_to', request.dateTo);
	query.set('limit', String(request.limit));
	query.set('offset', String(request.offset));
	return {
		ok: true,
		target: `/api/metabase-bridge/${request.resource === 'nossa_closed' ? 'nossa-closed' : 'nossa'}?${query}`
	};
}
