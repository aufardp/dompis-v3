import { createHash } from 'node:crypto';
import { inspectNossaWindowScan } from '@dompis/contracts';
import type { NossaWindowObservation, NossaWindowPage, NossaWindowRowRejectionReason } from '@dompis/contracts';
import type { NossaPageFetchInput, NossaPageFetchResult } from './nossa-client';

import { resolveNossaObservations } from './nossa-observation-resolution';

export type NossaWindowDriverState = 'observed_end' | 'split_required' | 'failed' | 'invalid_sequence';

export interface NossaWindowDriverResult {
	readonly scanState: NossaWindowDriverState;
	readonly observations: readonly NossaWindowObservation[];
	readonly rejections: readonly NossaWindowRejectedObservation[];
	readonly pagesFetched: number;
	readonly coverageProven: false;
	readonly checkpointEligible: false;
	readonly failureReason?: string;
	readonly confirmsIncidentAbsence?: true;
}

export interface NossaWindowRejectedObservation {
	readonly incident: string | null;
	readonly reason: NossaWindowRowRejectionReason | 'conflicting_observation';
	readonly fingerprint: Uint8Array;
}

export type NossaPageFetcher = (request: NossaPageFetchInput) => Promise<NossaPageFetchResult>;

function fingerprintSourceRow(sourceRow: unknown): Uint8Array {
	return createHash('sha256').update(JSON.stringify(sourceRow) ?? String(sourceRow)).digest();
}

export function describeNossaPage(responsePage: Extract<NossaPageFetchResult, { ok: true }>['page']): NossaWindowPage {
	return {
		offset: responsePage.offset,
		limit: responsePage.limit,
		count: responsePage.rowCount,
		incidents: [
			...responsePage.observations.map((observation) => observation.incident),
			...responsePage.rejections.flatMap((rejection) => rejection.incident === null ? [] : [rejection.incident])
		],
		statusDates: responsePage.observations.map((observation) => observation.sourceStatusDate),
		...(responsePage.incidentLookupMode === undefined ? {} : { incidentLookupMode: responsePage.incidentLookupMode })
	};
}

/** Fetch one bounded offset sequence. Provisional observations never imply checkpoint coverage. */
export async function scanNossaWindowPages(
	request: Omit<NossaPageFetchInput, 'offset'>,
	fetchPage: NossaPageFetcher
): Promise<NossaWindowDriverResult> {
	const pages: NossaWindowPage[] = [];
	const observations: NossaWindowObservation[] = [];
	const rejections: NossaWindowRejectedObservation[] = [];
	let offset = 0;
	while (offset <= 5000) {
		const result = await fetchPage({ ...request, offset });
		if (!result.ok) {
			return {
				scanState: 'failed', observations, rejections, pagesFetched: pages.length,
				coverageProven: false, checkpointEligible: false, failureReason: result.reason
			};
		}
		const responsePage = result.page;
		if (responsePage.limit !== request.limit || responsePage.offset !== offset ||
			responsePage.requestedResource !== request.resource ||
			(request.incident !== undefined && responsePage.incidentLookupMode === undefined)) {
			return {
				scanState: 'invalid_sequence', observations, rejections, pagesFetched: pages.length,
				coverageProven: false, checkpointEligible: false,
				failureReason: request.incident !== undefined && responsePage.incidentLookupMode === undefined
					? 'incident_lookup_mode_missing' : 'page_request_mismatch'
			};
		}
		observations.push(...responsePage.observations);
		for (const rejection of responsePage.rejections) {
			rejections.push({
				incident: rejection.incident,
				reason: rejection.reason,
				fingerprint: fingerprintSourceRow(rejection.sourceRow)
			});
		}
		pages.push(describeNossaPage(responsePage));
		const inspected = inspectNossaWindowScan(request.limit, pages);
		if (inspected.kind === 'repeated_incident' || inspected.kind === 'invalid_page_sequence' ||
			inspected.kind === 'lookup_mode_changed' ||
			inspected.kind === 'status_date_order_regression') {
			const resolved = resolveNossaObservations(observations);
			return {
				scanState: 'invalid_sequence', observations: resolved.observations,
				rejections: [...rejections, ...resolved.rejections], pagesFetched: pages.length,
				coverageProven: false, checkpointEligible: false, failureReason: inspected.kind
			};
		}
		if (inspected.kind === 'observed_end') {
			return {
				scanState: 'observed_end', observations, rejections, pagesFetched: pages.length,
				coverageProven: false, checkpointEligible: false,
				...(pages.length === 1 && responsePage.confirmsIncidentAbsence ? { confirmsIncidentAbsence: true as const } : {}),
				...(rejections.length > 0 ? { failureReason: 'row_rejected' } : {})
			};
		}
		if (inspected.kind === 'split_at_offset_limit') {
			return {
				scanState: 'split_required', observations, rejections, pagesFetched: pages.length,
				coverageProven: false, checkpointEligible: false
			};
		}
		offset = inspected.nextOffset;
	}
	return {
		scanState: 'split_required', observations, rejections, pagesFetched: pages.length,
		coverageProven: false, checkpointEligible: false
	};
}
