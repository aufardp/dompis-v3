import { normalizeIncident } from './incident';
import { readNossaRowAliases } from './nossa-row-aliases';

type NossaLookupResource = 'nossa' | 'nossa_closed';

interface NossaExactIncidentRequest {
	readonly resource: NossaLookupResource;
	readonly incident: string;
	readonly limit: number;
	readonly offset: number;
}

export type NossaExactIncidentResponseError =
	| 'invalid_request'
	| 'invalid_envelope'
	| 'unexpected_resource'
	| 'unexpected_lookup_mode'
	| 'incident_filter_mismatch'
	| 'invalid_metadata'
	| 'invalid_row'
	| 'invalid_row_alias'
	| 'gamas_parent_mismatch'
	| 'incident_row_mismatch';

interface NossaIncidentObservation {
	readonly incident: string;
	readonly status: string;
	readonly sourceStatusDate: string | null | undefined;
	readonly sourceLastUpdate: string | null | undefined;
	readonly cDescriptionServiceId: string | null | undefined;
}

type ValidatedNossaIncidentObservation = NossaIncidentObservation & { readonly gamasIncident: string | null };

type NossaLookupResult =
	| { readonly ok: false; readonly reason: NossaExactIncidentResponseError }
	| {
		readonly ok: true;
		readonly resource: NossaLookupResource;
		readonly matchedBy: string | null;
		readonly isInduk: boolean;
		readonly indukGamas: string | null;
		readonly observations: readonly NossaIncidentObservation[];
		readonly confirmsAbsence?: true;
	};

function isObject(input: unknown): input is Record<string, unknown> {
	return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function normalizedIncident(value: unknown): string | null {
	const result = normalizeIncident(value);
	return result.ok && result.incident.length <= 32 ? result.incident : null;
}

function isOptionalSourceText(value: unknown): value is string | null | undefined {
	return value === null || value === undefined || typeof value === 'string';
}

function readObservation(row: unknown): ValidatedNossaIncidentObservation | NossaExactIncidentResponseError {
	if (!isObject(row) || typeof row.Status !== 'string' || row.Status.trim().length === 0 ||
		!isOptionalSourceText(row.Status_Date) || !isOptionalSourceText(row.Last_Update_Ticket)) return 'invalid_row';
	const incident = normalizedIncident(row.Incident);
	if (incident === null) return 'invalid_row';
	const rowAliases = readNossaRowAliases(row);
	if (!rowAliases.ok) return 'invalid_row_alias';
	const cDescriptionServiceId = rowAliases.fields.c_description_serviceid;
	if (cDescriptionServiceId !== null && cDescriptionServiceId !== undefined && typeof cDescriptionServiceId !== 'string') {
		return 'invalid_row_alias';
	}
	return {
		incident,
		status: row.Status,
		sourceStatusDate: row.Status_Date,
		sourceLastUpdate: row.Last_Update_Ticket,
		cDescriptionServiceId,
		gamasIncident: rowAliases.fields.Induk_gamas == null ? null : normalizedIncident(rowAliases.fields.Induk_gamas)
	};
}

/** Validates exact incident lookup and the documented multi-row parent GAMAS fallback. */
export function validateNossaExactIncidentResponse(
	request: NossaExactIncidentRequest,
	input: unknown
): NossaLookupResult {
	const incident = normalizedIncident(request.incident);
	if (incident === null || !Number.isInteger(request.limit) || request.limit < 1 || request.limit > 1000 ||
		!Number.isInteger(request.offset) || request.offset < 0 || request.offset > 5000) {
		return { ok: false, reason: 'invalid_request' };
	}
	if (!isObject(input) || input.ok !== true || !Array.isArray(input.data) ||
		typeof input.generated_at !== 'string' || input.generated_at.length === 0) return { ok: false, reason: 'invalid_envelope' };
	const knownClosedResourceAlias = request.resource === 'nossa_closed' && input.resource === 'nossa';
	if ((input.resource !== 'nossa' && input.resource !== 'nossa_closed') ||
		(input.resource !== request.resource && !knownClosedResourceAlias)) {
		return { ok: false, reason: 'unexpected_resource' };
	}
	if (!isObject(input.filters) || normalizedIncident(input.filters.incident) !== incident) {
		return { ok: false, reason: 'incident_filter_mismatch' };
	}
	const topIsInduk = input.is_induk;
	const topIndukGamas = input.induk_gamas;
	if ((topIsInduk !== undefined && typeof topIsInduk !== 'boolean') ||
		(topIndukGamas !== undefined && topIndukGamas !== null && normalizedIncident(topIndukGamas) === null)) {
		return { ok: false, reason: 'unexpected_lookup_mode' };
	}
	const isInduk = topIsInduk === true;
	const indukGamas = topIndukGamas == null ? null : normalizedIncident(topIndukGamas);
	if ((!isInduk && indukGamas !== null) || (isInduk && indukGamas !== incident)) {
		return { ok: false, reason: 'unexpected_lookup_mode' };
	}
	if (input.matched_by !== undefined && input.matched_by !== null &&
		(typeof input.matched_by !== 'string' || input.matched_by.trim().length === 0)) {
		return { ok: false, reason: 'unexpected_lookup_mode' };
	}
	if (isInduk && input.matched_by !== 'induk_gamas') return { ok: false, reason: 'unexpected_lookup_mode' };
	const metadata = input.meta;
	if (!isObject(metadata) || !Number.isSafeInteger(metadata.count) || (metadata.count as number) < input.data.length ||
		metadata.limit !== request.limit ||
		metadata.offset !== request.offset || input.data.length > request.limit ||
		(metadata.is_induk !== undefined && metadata.is_induk !== isInduk) || (isInduk && metadata.is_induk !== true)) {
		return { ok: false, reason: 'invalid_metadata' };
	}
	if (!isInduk && input.data.length > 1) return { ok: false, reason: 'invalid_metadata' };
	const observations: NossaIncidentObservation[] = [];
	for (const row of input.data) {
		const observation = readObservation(row);
		if (typeof observation === 'string') return { ok: false, reason: observation };
		if ((!isInduk && observation.incident !== incident) || (isInduk && observation.incident === incident)) {
			return { ok: false, reason: 'incident_row_mismatch' };
		}
		if (isInduk && observation.gamasIncident !== incident) return { ok: false, reason: 'gamas_parent_mismatch' };
		observations.push({
			incident: observation.incident,
			status: observation.status,
			sourceStatusDate: observation.sourceStatusDate,
			sourceLastUpdate: observation.sourceLastUpdate,
			cDescriptionServiceId: observation.cDescriptionServiceId
		});
	}
	return {
		ok: true,
		resource: request.resource,
		matchedBy: typeof input.matched_by === 'string' ? input.matched_by : null,
		isInduk,
		indukGamas,
		observations,
		...(!isInduk && request.offset === 0 && observations.length === 0 && metadata.count === 0 &&
			(input.matched_by == null || input.matched_by === 'incident') &&
			Object.keys(input.filters).every(key => key === 'incident') ? { confirmsAbsence: true as const } : {})
	};
}
