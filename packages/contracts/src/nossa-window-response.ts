import { normalizeIncident } from './incident';
import { readNossaRowAliases } from './nossa-row-aliases';

export type NossaWindowResource = 'nossa' | 'nossa_closed';

export interface NossaWindowPageRequest {
	readonly resource: NossaWindowResource;
	readonly limit: number;
	readonly offset: number;
}

export interface NossaWindowObservation {
	readonly incident: string;
	readonly status: string;
	readonly sourceStatusDate: string | null | undefined;
	readonly sourceLastUpdate: string | null | undefined;
	/** Complete upstream data[] item, for the ticket source snapshot only; never expose or log. */
	readonly sourceRow: Readonly<Record<string, unknown>>;
}

export type NossaWindowPageResponseError =
	| 'invalid_request'
	| 'invalid_envelope'
	| 'invalid_resource'
	| 'invalid_filters'
	| 'invalid_metadata';

export type NossaWindowRowRejectionReason = 'invalid_source_field' | 'invalid_incident' | 'invalid_alias';

export interface NossaWindowPageRejection {
	readonly incident: string | null;
	readonly reason: NossaWindowRowRejectionReason;
	/** Internal to the sync worker so it can hash the row; never persist or log this value. */
	readonly sourceRow: unknown;
}

export type NossaWindowPageResponseResult =
	| { readonly ok: false; readonly reason: NossaWindowPageResponseError }
	| {
		readonly ok: true;
		readonly requestedResource: NossaWindowResource;
		readonly observedResource: NossaWindowResource;
		readonly generatedAt: string;
		readonly limit: number;
		readonly offset: number;
		readonly rowCount: number;
		/** Present only for exact incident lookup; carried through pagination for mode consistency checks. */
		readonly incidentLookupMode?: 'incident' | 'induk_gamas';
		readonly confirmsIncidentAbsence?: true;
		readonly observations: readonly NossaWindowObservation[];
		readonly rejections: readonly NossaWindowPageRejection[];
	};

function isObject(input: unknown): input is Record<string, unknown> {
	return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function isOptionalSourceText(value: unknown): value is string | null | undefined {
	return value === null || value === undefined || typeof value === 'string';
}

function hasSupportedFiltersShape(value: unknown): boolean {
	return (Array.isArray(value) && value.length === 0) || isObject(value);
}

function hasValidOptionalMetadata(envelope: Record<string, unknown>): boolean {
	if (Object.hasOwn(envelope, 'matched_by') && envelope.matched_by !== null &&
		typeof envelope.matched_by !== 'string') return false;
	if (Object.hasOwn(envelope, 'is_induk') && typeof envelope.is_induk !== 'boolean') return false;
	if (Object.hasOwn(envelope, 'induk_gamas') && envelope.induk_gamas !== null &&
		typeof envelope.induk_gamas !== 'string') return false;
	return true;
}

/**
 * Validates list-page correlation and the row identity/status fields needed by
 * the window scanner. It does not validate the complete ticket projection or
 * establish window coverage; callers must do both before writing/checkpointing.
 */
export function validateNossaWindowPageResponse(
	request: NossaWindowPageRequest,
	input: unknown
): NossaWindowPageResponseResult {
	if ((request.resource !== 'nossa' && request.resource !== 'nossa_closed') ||
		!Number.isInteger(request.limit) || request.limit < 1 || request.limit > 1000 ||
		!Number.isInteger(request.offset) || request.offset < 0 || request.offset > 5000) {
		return { ok: false, reason: 'invalid_request' };
	}
	if (!isObject(input) || input.ok !== true || !Array.isArray(input.data) ||
		typeof input.generated_at !== 'string' || input.generated_at.length === 0) {
		return { ok: false, reason: 'invalid_envelope' };
	}
	if (!hasValidOptionalMetadata(input)) return { ok: false, reason: 'invalid_metadata' };
	if (input.resource !== 'nossa' && input.resource !== 'nossa_closed') {
		return { ok: false, reason: 'invalid_resource' };
	}
	if (!hasSupportedFiltersShape(input.filters)) return { ok: false, reason: 'invalid_filters' };
	const metadata = input.meta;
	if (!isObject(metadata) || !Number.isSafeInteger(metadata.count) || (metadata.count as number) < input.data.length ||
		metadata.limit !== request.limit || metadata.offset !== request.offset ||
		input.data.length > request.limit) {
		return { ok: false, reason: 'invalid_metadata' };
	}

	const observations: NossaWindowObservation[] = [];
	const rejections: NossaWindowPageRejection[] = [];
	for (const sourceRow of input.data) {
		if (!isObject(sourceRow)) {
			rejections.push({ incident: null, reason: 'invalid_source_field', sourceRow });
			continue;
		}
		const incident = normalizeIncident(sourceRow.Incident);
		if (!incident.ok) {
			rejections.push({ incident: null, reason: 'invalid_incident', sourceRow });
			continue;
		}
		if (typeof sourceRow.Status !== 'string' || sourceRow.Status.trim().length === 0 ||
			!isOptionalSourceText(sourceRow.Status_Date) || !isOptionalSourceText(sourceRow.Last_Update_Ticket)) {
			rejections.push({ incident: incident.incident, reason: 'invalid_source_field', sourceRow });
			continue;
		}
		if (!readNossaRowAliases(sourceRow).ok) {
			rejections.push({ incident: incident.incident, reason: 'invalid_alias', sourceRow });
			continue;
		}
		observations.push({
			incident: incident.incident,
			status: sourceRow.Status,
			sourceStatusDate: sourceRow.Status_Date,
			sourceLastUpdate: sourceRow.Last_Update_Ticket,
			sourceRow
		});
	}

	return {
		ok: true,
		requestedResource: request.resource,
		observedResource: input.resource,
		generatedAt: input.generated_at,
		limit: request.limit,
		offset: request.offset,
		rowCount: input.data.length,
		observations,
		rejections
	};
}
