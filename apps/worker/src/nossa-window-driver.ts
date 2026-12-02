import { inspectNossaWindowScan } from '@dompis/contracts';
import type { NossaWindowObservation, NossaWindowPage } from '@dompis/contracts';
import type { NossaPageFetchInput, NossaPageFetchResult } from './nossa-client';

export type NossaWindowDriverState = 'observed_end' | 'split_required' | 'failed' | 'invalid_sequence';

export interface NossaWindowDriverResult {
	readonly scanState: NossaWindowDriverState;
	readonly observations: readonly NossaWindowObservation[];
	readonly pagesFetched: number;
	readonly coverageProven: false;
	readonly checkpointEligible: false;
	readonly failureReason?: string;
}

export type NossaPageFetcher = (request: NossaPageFetchInput) => Promise<NossaPageFetchResult>;

function keepLatestObservationPerIncident(
	items: readonly NossaWindowObservation[]
): readonly NossaWindowObservation[] {
	const latestByIncident = new Map<string, NossaWindowObservation>();
	for (const item of items) latestByIncident.set(item.incident, item);
	return [...latestByIncident.values()];
}

/** Fetch one bounded offset sequence. Provisional observations never imply checkpoint coverage. */
export async function scanNossaWindowPages(
	request: Omit<NossaPageFetchInput, 'offset'>,
	fetchPage: NossaPageFetcher
): Promise<NossaWindowDriverResult> {
	const pages: NossaWindowPage[] = [];
	const observations: NossaWindowObservation[] = [];
	let offset = 0;
	while (offset <= 5000) {
		const result = await fetchPage({ ...request, offset });
		if (!result.ok) {
			return {
				scanState: 'failed', observations, pagesFetched: pages.length,
				coverageProven: false, checkpointEligible: false, failureReason: result.reason
			};
		}
		const responsePage = result.page;
		if (responsePage.limit !== request.limit || responsePage.offset !== offset ||
			responsePage.requestedResource !== request.resource) {
			return {
				scanState: 'invalid_sequence', observations, pagesFetched: pages.length,
				coverageProven: false, checkpointEligible: false, failureReason: 'page_request_mismatch'
			};
		}
		observations.push(...responsePage.observations);
		pages.push({
			offset: responsePage.offset,
			limit: responsePage.limit,
			count: responsePage.observations.length,
			incidents: responsePage.observations.map((observation) => observation.incident),
			statusDates: responsePage.observations.map((observation) => observation.sourceStatusDate)
		});
		const inspected = inspectNossaWindowScan(request.limit, pages);
		if (inspected.kind === 'repeated_incident' || inspected.kind === 'invalid_page_sequence' ||
			inspected.kind === 'status_date_order_regression') {
			return {
				scanState: 'invalid_sequence', observations: keepLatestObservationPerIncident(observations), pagesFetched: pages.length,
				coverageProven: false, checkpointEligible: false, failureReason: inspected.kind
			};
		}
		if (inspected.kind === 'observed_end') {
			return { scanState: 'observed_end', observations, pagesFetched: pages.length, coverageProven: false, checkpointEligible: false };
		}
		if (inspected.kind === 'split_at_offset_limit') {
			return { scanState: 'split_required', observations, pagesFetched: pages.length, coverageProven: false, checkpointEligible: false };
		}
		offset = inspected.nextOffset;
	}
	return {
		scanState: 'split_required', observations, pagesFetched: pages.length,
		coverageProven: false, checkpointEligible: false
	};
}
