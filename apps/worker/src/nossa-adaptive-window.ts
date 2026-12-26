import { parseSourceTimestamp } from '@dompis/contracts';
import type { NossaWindowObservation } from '@dompis/contracts';
import type { NossaPageFetchInput } from './nossa-client';
import { resolveNossaObservations } from './nossa-observation-resolution';
import { scanNossaWindowPages } from './nossa-window-driver';
import type { NossaPageFetcher, NossaWindowDriverResult, NossaWindowDriverState } from './nossa-window-driver';

export interface NossaAdaptiveWindowOptions {
	readonly maximumWindows?: number;
}

interface WindowBounds {
	readonly startInclusive: number;
	readonly endExclusive: number;
}

function parseBound(value: string): { epochSecond: number; isDateOnly: boolean } | null {
	const isDateOnly = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value);
	const parsed = parseSourceTimestamp(isDateOnly ? `${value}T00:00:00` : value);
	if (!parsed.ok) return null;
	const milliseconds = Date.parse(parsed.utcTimestamp);
	if (!Number.isFinite(milliseconds)) return null;
	return { epochSecond: Math.floor(milliseconds / 1000), isDateOnly };
}

function inclusiveBounds(dateFrom: string, dateTo: string): WindowBounds | null {
	const from = parseBound(dateFrom);
	const to = parseBound(dateTo);
	if (from === null || to === null) return null;
	const startInclusive = from.epochSecond;
	const endExclusive = to.epochSecond + (to.isDateOnly ? 86_400 : 1);
	return endExclusive > startInclusive ? { startInclusive, endExclusive } : null;
}

export function formatNossaWibSecond(epochSecond: number): string {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
		hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
	}).formatToParts(new Date(epochSecond * 1000));
	const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value;
	const year = part('year');
	const month = part('month');
	const day = part('day');
	const hour = part('hour');
	const minute = part('minute');
	const second = part('second');
	if (!year || !month || !day || !hour || !minute || !second) throw new Error('nossa_window_format_failed');
	return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
}

function result(
	scanState: NossaWindowDriverState,
	observations: readonly NossaWindowObservation[],
	pagesFetched: number,
	failureReason?: string,
	rejections: NossaWindowDriverResult['rejections'] = []
): NossaWindowDriverResult {
	return {
		scanState,
		observations,
		rejections,
		pagesFetched,
		coverageProven: false,
		checkpointEligible: false,
		...(failureReason ? { failureReason } : {})
	};
}

/** Execute bounded inclusive provider child windows after an offset ceiling, without claiming coverage. */
export async function scanNossaAdaptiveWindowPages(
	request: Omit<NossaPageFetchInput, 'offset'>,
	fetchPage: NossaPageFetcher,
	options: NossaAdaptiveWindowOptions = {}
): Promise<NossaWindowDriverResult> {
	const maximumWindows = options.maximumWindows ?? 16;
	const bounds = inclusiveBounds(request.dateFrom, request.dateTo);
	if (!bounds || !Number.isInteger(maximumWindows) || maximumWindows < 1 || maximumWindows > 64) {
		return result('invalid_sequence', [], 0, 'invalid_window_bounds');
	}

	let windowsVisited = 0;
	const scanWindow = async (window: WindowBounds): Promise<NossaWindowDriverResult> => {
		if (windowsVisited >= maximumWindows) return result('split_required', [], 0, 'child_window_limit');
		windowsVisited += 1;
		const childRequest = {
			...request,
			dateFrom: formatNossaWibSecond(window.startInclusive),
			dateTo: formatNossaWibSecond(window.endExclusive - 1)
		};
		const current = await scanNossaWindowPages(childRequest, fetchPage);
		if (current.scanState !== 'split_required') return current;
		const width = window.endExclusive - window.startInclusive;
		if (width < 2) {
			return result('split_required', current.observations, current.pagesFetched,
				current.failureReason ?? 'minimum_window_width_reached', current.rejections);
		}
		const split = window.startInclusive + Math.floor(width / 2);
		const first = await scanWindow({ startInclusive: window.startInclusive, endExclusive: split });
		const second = await scanWindow({ startInclusive: split, endExclusive: window.endExclusive });
		const observations = [...current.observations, ...first.observations, ...second.observations];
		const rejections = [...current.rejections, ...first.rejections, ...second.rejections];
		const pagesFetched = current.pagesFetched + first.pagesFetched + second.pagesFetched;
		if (first.scanState === 'failed' || second.scanState === 'failed') {
			return result('failed', observations, pagesFetched, first.failureReason ?? second.failureReason ?? 'child_window_failed', rejections);
		}
		if (first.scanState === 'invalid_sequence' || second.scanState === 'invalid_sequence') {
			return result('invalid_sequence', observations, pagesFetched, first.failureReason ?? second.failureReason ?? 'child_window_invalid', rejections);
		}
		if (first.scanState === 'split_required' || second.scanState === 'split_required') {
			return result('split_required', observations, pagesFetched, first.failureReason ?? second.failureReason ?? 'child_window_limit', rejections);
		}
		return result('observed_end', observations, pagesFetched, rejections.length > 0 ? 'row_rejected' : undefined, rejections);
	};

	const scanned = await scanWindow(bounds);
	const unresolvedIncidents = new Set(scanned.rejections.filter(row => row.reason === 'conflicting_observation').map(row => row.incident));
	const resolved = resolveNossaObservations(scanned.observations.filter(row => !unresolvedIncidents.has(row.incident)));
	return {
		...scanned,
		observations: resolved.observations,
		rejections: [...scanned.rejections, ...resolved.rejections],
		...(scanned.scanState === 'observed_end' && resolved.rejections.length ? { failureReason: 'row_rejected' } : {})
	};
}
