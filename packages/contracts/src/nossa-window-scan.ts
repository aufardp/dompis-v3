interface NossaWindowPage {
	readonly offset: number;
	readonly limit: number;
	readonly count: number;
	/** Rows already validated and normalized by the source adapter. */
	readonly incidents: readonly string[];
}

type NossaWindowScanResult =
	| { readonly kind: 'continue'; readonly nextOffset: number }
	| { readonly kind: 'split_at_offset_limit' }
	| { readonly kind: 'observed_end' }
	| { readonly kind: 'invalid_page_sequence' }
	| { readonly kind: 'repeated_incident' };

const maximumPageLimit = 1000;
const maximumOffset = 5000;

/** Inspects observations from one window attempt. An observed end carries no coverage guarantee. */
export function inspectNossaWindowScan(limit: number, pages: readonly NossaWindowPage[]): NossaWindowScanResult {
	if (!Number.isInteger(limit) || limit < 1 || limit > maximumPageLimit) return { kind: 'invalid_page_sequence' };

	const observedIncidents = new Set<string>();
	let nextOffset = 0;
	for (const [pageIndex, page] of pages.entries()) {
		if (nextOffset > maximumOffset || page.offset !== nextOffset ||
			page.limit !== limit || page.count !== page.incidents.length || page.count > limit) {
			return { kind: 'invalid_page_sequence' };
		}

		for (const incident of page.incidents) {
			if (observedIncidents.has(incident)) return { kind: 'repeated_incident' };
			observedIncidents.add(incident);
		}

		if (page.count < limit) {
			return pageIndex === pages.length - 1 ? { kind: 'observed_end' } : { kind: 'invalid_page_sequence' };
		}
		nextOffset += limit;
	}
	return nextOffset > maximumOffset ? { kind: 'split_at_offset_limit' } : { kind: 'continue', nextOffset };
}
