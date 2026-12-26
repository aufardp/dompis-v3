import { parseSourceTimestamp } from './source-timestamp';

export interface NossaWindowPage {
	readonly offset: number;
	readonly limit: number;
	readonly count: number;
	/** Rows already validated and normalized by the source adapter. */
	readonly incidents: readonly string[];
	/** Optional upstream Status_Date values in incident order, when available. */
	readonly statusDates?: readonly (string | null | undefined)[];
	/** Present for exact-incident scans; populated pages must agree on lookup mode. */
	readonly incidentLookupMode?: 'incident' | 'induk_gamas';
}

type NossaWindowScanResult =
	| { readonly kind: 'continue'; readonly nextOffset: number }
	| { readonly kind: 'split_at_offset_limit' }
	| { readonly kind: 'observed_end' }
	| { readonly kind: 'invalid_page_sequence' }
	| { readonly kind: 'repeated_incident' }
	| { readonly kind: 'lookup_mode_changed' }
	| { readonly kind: 'status_date_order_regression' };

const maximumPageLimit = 1000;
const maximumOffset = 5000;

export type NossaWindowSplitResult =
	| {
		readonly ok: true;
		readonly firstWindow: {
			readonly startEpochSecond: number;
			readonly endEpochSecondExclusive: number;
		};
		readonly secondWindow: {
			readonly startEpochSecond: number;
			readonly endEpochSecondExclusive: number;
		};
	}
	| { readonly ok: false; readonly reason: 'invalid_window' | 'minimum_window_width_reached' };

/** Splits a saturated half-open window on a whole-second boundary. */
export function splitNossaWindowAtMaximumOffset(
	startInclusiveEpochSecond: number,
	endExclusiveEpochSecond: number
): NossaWindowSplitResult {
	const windowWidthSeconds = endExclusiveEpochSecond - startInclusiveEpochSecond;
	if (!Number.isSafeInteger(startInclusiveEpochSecond) ||
		!Number.isSafeInteger(endExclusiveEpochSecond) ||
		!Number.isSafeInteger(windowWidthSeconds) ||
		windowWidthSeconds < 1) {
		return { ok: false, reason: 'invalid_window' };
	}
	if (windowWidthSeconds < 2) return { ok: false, reason: 'minimum_window_width_reached' };

	const splitEpochSecond = startInclusiveEpochSecond + Math.floor(windowWidthSeconds / 2);
	if (!Number.isSafeInteger(splitEpochSecond) || splitEpochSecond <= startInclusiveEpochSecond ||
		splitEpochSecond >= endExclusiveEpochSecond) {
		return { ok: false, reason: 'invalid_window' };
	}
	return {
		ok: true,
		firstWindow: {
			startEpochSecond: startInclusiveEpochSecond,
			endEpochSecondExclusive: splitEpochSecond
		},
		secondWindow: {
			startEpochSecond: splitEpochSecond,
			endEpochSecondExclusive: endExclusiveEpochSecond
		}
	};
}

/** Inspects observations from one window attempt. An observed end carries no coverage guarantee. */
export function inspectNossaWindowScan(limit: number, pages: readonly NossaWindowPage[]): NossaWindowScanResult {
	if (!Number.isInteger(limit) || limit < 1 || limit > maximumPageLimit) return { kind: 'invalid_page_sequence' };

	const observedIncidents = new Set<string>();
	let nextOffset = 0;
	let previousStatusTimestamp: string | null = null;
	const initialLookupMode = pages[0]?.incidentLookupMode;
	for (const [pageIndex, page] of pages.entries()) {
		if (nextOffset > maximumOffset || page.offset !== nextOffset ||
			page.limit !== limit || page.count < page.incidents.length || page.count > limit ||
			(page.statusDates !== undefined && page.statusDates.length > page.incidents.length) ||
			(page.incidentLookupMode !== undefined && page.incidentLookupMode !== 'incident' && page.incidentLookupMode !== 'induk_gamas')) {
			return { kind: 'invalid_page_sequence' };
		}
		if (pageIndex > 0 && page.incidentLookupMode !== initialLookupMode) {
			// NOSSA can omit GAMAS markers on an empty page after returning children.
			const emptyGamasEnd = initialLookupMode === 'induk_gamas' &&
				page.incidentLookupMode === 'incident' && page.count === 0;
			if (!emptyGamasEnd) return { kind: 'lookup_mode_changed' };
		}

		for (const incident of page.incidents) {
			if (observedIncidents.has(incident)) return { kind: 'repeated_incident' };
			observedIncidents.add(incident);
		}
		for (const statusDate of page.statusDates ?? []) {
			if (statusDate === null || statusDate === undefined) continue;
			const parsed = parseSourceTimestamp(statusDate);
			if (!parsed.ok) continue;
			const statusTimestamp = parsed.utcTimestamp;
			if (previousStatusTimestamp !== null && statusTimestamp > previousStatusTimestamp) {
				return { kind: 'status_date_order_regression' };
			}
			previousStatusTimestamp = statusTimestamp;
		}

		if (page.count < limit) {
			return pageIndex === pages.length - 1 ? { kind: 'observed_end' } : { kind: 'invalid_page_sequence' };
		}
		nextOffset += limit;
	}
	return nextOffset > maximumOffset ? { kind: 'split_at_offset_limit' } : { kind: 'continue', nextOffset };
}
