import { normalizeIncident } from './incident';
import { readNossaRowAliases } from './nossa-row-aliases';

type NossaLookupResource = 'nossa' | 'nossa_closed';

interface NossaExactIncidentRequest {
	readonly resource: NossaLookupResource;
	readonly incident: string;
	readonly limit: number;
	readonly offset: number;
}

type NossaLookupError =
	| 'invalid_request'
	| 'invalid_envelope'
	| 'unexpected_resource'
	| 'unexpected_lookup_mode'
	| 'incident_filter_mismatch'
	| 'invalid_metadata'
	| 'invalid_row'
	| 'invalid_row_alias'
	| 'incident_row_mismatch';

type NossaLookupResult =
	| { readonly ok: false; readonly reason: NossaLookupError }
	| {
		readonly ok: true;
		readonly resource: NossaLookupResource;
		readonly observation: {
			readonly incident: string;
			readonly status: string;
			readonly sourceStatusDate: string | null | undefined;
			readonly sourceLastUpdate: string | null | undefined;
			readonly cDescriptionServiceId: string | null | undefined;
		} | null;
	};

function isObject(input: unknown): input is Record<string, unknown> {
	return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function matchesIncident(value: unknown, expectedIncident: string): boolean {
	const normalized = normalizeIncident(value);
	return normalized.ok && normalized.incident === expectedIncident;
}

function isOptionalSourceText(value: unknown): value is string | null | undefined {
	return value === null || value === undefined || typeof value === 'string';
}

function isExactLookupMode(envelope: Record<string, unknown>): boolean {
	return (envelope.matched_by === undefined || envelope.matched_by === null || envelope.matched_by === 'incident')
		&& (envelope.is_induk === undefined || envelope.is_induk === false)
		&& (envelope.induk_gamas === undefined || envelope.induk_gamas === null);
}

/** Checks exact-incident response correlation. Source clock values stay raw and unordered. */
export function validateNossaExactIncidentResponse(
	request: NossaExactIncidentRequest,
	input: unknown
): NossaLookupResult {
	const incident = normalizeIncident(request.incident);
	if (!incident.ok || incident.incident.length > 32 ||
		!Number.isInteger(request.limit) || request.limit < 1 || request.limit > 1000 ||
		!Number.isInteger(request.offset) || request.offset < 0 || request.offset > 5000) {
		return { ok: false, reason: 'invalid_request' };
	}
	if (!isObject(input) || input.ok !== true || !Array.isArray(input.data) ||
		typeof input.generated_at !== 'string' || input.generated_at.length === 0) {
		return { ok: false, reason: 'invalid_envelope' };
	}
	if (input.resource !== request.resource) return { ok: false, reason: 'unexpected_resource' };
	if (!isExactLookupMode(input)) return { ok: false, reason: 'unexpected_lookup_mode' };
	if (!isObject(input.filters) || !matchesIncident(input.filters.incident, incident.incident)) {
		return { ok: false, reason: 'incident_filter_mismatch' };
	}
	const metadata = input.meta;
	if (!isObject(metadata) || metadata.count !== input.data.length || metadata.limit !== request.limit ||
		metadata.offset !== request.offset || input.data.length > 1 ||
		(metadata.is_induk !== undefined && metadata.is_induk !== false)) {
		return { ok: false, reason: 'invalid_metadata' };
	}
	if (input.data.length === 0) return { ok: true, resource: request.resource, observation: null };

	const row: unknown = input.data[0];
	if (!isObject(row) || typeof row.Status !== 'string' || row.Status.trim().length === 0 ||
		!isOptionalSourceText(row.Status_Date) || !isOptionalSourceText(row.Last_Update_Ticket)) {
		return { ok: false, reason: 'invalid_row' };
	}
	if (!matchesIncident(row.Incident, incident.incident)) {
		return { ok: false, reason: 'incident_row_mismatch' };
	}
	const rowAliases = readNossaRowAliases(row);
	if (!rowAliases.ok) return { ok: false, reason: 'invalid_row_alias' };
	const cDescriptionServiceId = rowAliases.fields.c_description_serviceid;
	if (cDescriptionServiceId !== null && cDescriptionServiceId !== undefined &&
		typeof cDescriptionServiceId !== 'string') return { ok: false, reason: 'invalid_row_alias' };
	return {
		ok: true,
		resource: request.resource,
		observation: {
			incident: incident.incident,
			status: row.Status,
			sourceStatusDate: row.Status_Date,
			sourceLastUpdate: row.Last_Update_Ticket,
			cDescriptionServiceId
		}
	};
}
