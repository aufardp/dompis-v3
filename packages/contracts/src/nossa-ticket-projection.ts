import { normalizeIncident } from './incident';
import { readNossaRowAliases } from './nossa-row-aliases';
import { parseSourceTimestamp } from './source-timestamp';

type TicketSourceField =
	| 'sourceTicket' | 'sourceSegment' | 'channel' | 'customerSegment' | 'serviceId' | 'serviceType'
	| 'technology' | 'gamasIncident' | 'reportedAt' | 'ttrCustomerRaw' | 'status' | 'sourceUpdatedAt'
	| 'statusAt' | 'ownerGroup' | 'sourceWorkzone' | 'sourceWitel' | 'sourceRegion' | 'symptom'
	| 'solutionSegment' | 'actualSolution' | 'classificationId' | 'ttrPendingRaw' | 'customerType'
	| 'isObsolete' | 'resolvedAt' | 'cDescriptionServiceId' | 'ttrEndToEndRaw' | 'guaranteeStatus'
	| 'bookingAt' | 'ttrSlgRaw' | 'realm' | 'sourceDistrict' | 'sourceTifRegion' | 'sourceInsertedAt'
	| 'solutionCode' | 'lastWorkLogAt' | 'lastUpdatedWorkLog' | 'summary' | 'serviceNo' | 'assignTo' | 'validationReason';

export type NossaTicketSourceFields = Partial<Record<TicketSourceField, string | number | boolean | null>>;

export type NossaTicketProjectionResult =
	| {
			readonly ok: true;
			readonly incident: string;
			readonly status: string;
			readonly fields: NossaTicketSourceFields;
			readonly omittedSourceFields: readonly string[];
		}
	| { readonly ok: false; readonly reason: 'invalid_source_field' | 'invalid_incident' | 'invalid_alias'; readonly field?: string };

const textFields = {
	Source: 'sourceTicket', channel: 'channel', customer_segment: 'customerSegment',
	service_id: 'serviceId', service_type: 'serviceType', Technology: 'technology', Induk_gamas: 'gamasIncident',
	Status: 'status', Owner_Group: 'ownerGroup', Workzone: 'sourceWorkzone', witel: 'sourceWitel',
	Regional: 'sourceRegion', Symptom: 'symptom', Solution_Segment: 'solutionSegment',
	Actual_Solution: 'actualSolution', Classificationid: 'classificationId', CUSTOMER_TYPE: 'customerType',
	c_description_serviceid: 'cDescriptionServiceId', C_GUARANTE_STATUS: 'guaranteeStatus', C_REALM: 'realm',
	C_DISTRICT_TIF: 'sourceDistrict', C_REGIONAL_TIF: 'sourceTifRegion', C_SOLUTION_CODE: 'solutionCode',
	summary: 'summary', service_no: 'serviceNo', ASSIGN_TO: 'assignTo'
} as const satisfies Readonly<Record<string, TicketSourceField>>;

const smallintFields = { Segment: 'sourceSegment' } as const satisfies Readonly<Record<string, TicketSourceField>>;

const timestampFields = {
	Reported_Date: 'reportedAt', Last_Update_Ticket: 'sourceUpdatedAt', Status_Date: 'statusAt',
	Last_Work_Log_Date: 'lastWorkLogAt', C_RESOLVE_DATE: 'resolvedAt', C_BOOKING_DATE: 'bookingAt',
	inserted_date: 'sourceInsertedAt'
} as const satisfies Readonly<Record<string, TicketSourceField>>;

const numericFields = {
	TTR_Customer: 'ttrCustomerRaw', TTR_END_TO_END: 'ttrEndToEndRaw',
	Ttr_Pending: 'ttrPendingRaw', C_SLG_TTR: 'ttrSlgRaw'
} as const satisfies Readonly<Record<string, TicketSourceField>>;

const approvedSourceKeys = [
	...Object.keys(textFields), ...Object.keys(smallintFields), ...Object.keys(timestampFields), ...Object.keys(numericFields),
	'ISOBSOLETE', 'last_updated_work_log'
];

export const TECH_CLOSED_VALIDATION_REASON = 'last_updated_work_log_contains_tech_closed';

function numericDecimal(value: unknown): string | null {
	if (typeof value === 'string') {
		const normalized = value.trim();
		return /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(normalized) ? normalized : null;
	}
	if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) return null;
	const decimal = String(value);
	if (decimal.replace('.', '').length > 15 || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(decimal)) return null;
	return decimal;
}

/** Project only the typed upstream allowlist; omitted keys remain absent and explicit null remains present. */
export function projectNossaTicketSourceFields(
	row: Readonly<Record<string, unknown>>
): NossaTicketProjectionResult {
	const aliases = readNossaRowAliases(row);
	if (!aliases.ok) return { ok: false, reason: 'invalid_alias', field: aliases.field };
	const incident = normalizeIncident(row.Incident);
	if (!incident.ok) return { ok: false, reason: 'invalid_incident' };
	if (typeof row.Status !== 'string' || row.Status.trim().length === 0) {
		return { ok: false, reason: 'invalid_source_field', field: 'Status' };
	}

	const source: Record<string, unknown> = { ...row };
	for (const [key, value] of Object.entries(aliases.fields)) source[key] = value;
	const fields: NossaTicketSourceFields = {};
	for (const [sourceKey, targetKey] of Object.entries(textFields)) {
		if (!Object.hasOwn(source, sourceKey)) continue;
		const value = source[sourceKey];
		if (value !== null && typeof value !== 'string') {
			return { ok: false, reason: 'invalid_source_field', field: sourceKey };
		}
		(fields as Record<string, unknown>)[targetKey] = value;
	}
	if (Object.hasOwn(aliases.fields, 'last_updated_work_log')) {
		const workLog = aliases.fields.last_updated_work_log;
		if (workLog === undefined) {
			return { ok: false, reason: 'invalid_source_field', field: 'last_updated_work_log' };
		}
		fields.lastUpdatedWorkLog = workLog;
		fields.validationReason = typeof workLog === 'string' && workLog.toLowerCase().includes('tech closed')
			? TECH_CLOSED_VALIDATION_REASON
			: null;
	}
	for (const [sourceKey, targetKey] of Object.entries(timestampFields)) {
		if (!Object.hasOwn(source, sourceKey)) continue;
		const value = source[sourceKey];
		if (value === null) {
			(fields as Record<string, unknown>)[targetKey] = null;
			continue;
		}
		const parsed = parseSourceTimestamp(value);
		if (!parsed.ok) return { ok: false, reason: 'invalid_source_field', field: sourceKey };
		(fields as Record<string, unknown>)[targetKey] = parsed.utcTimestamp;
	}
	for (const [sourceKey, targetKey] of Object.entries(smallintFields)) {
		if (!Object.hasOwn(source, sourceKey)) continue;
		const value = source[sourceKey];
		if (value === null) {
			(fields as Record<string, unknown>)[targetKey] = null;
			continue;
		}
		if ((typeof value !== 'string' && typeof value !== 'number') ||
			(typeof value === 'number' && (!Number.isSafeInteger(value) || value < -32768 || value > 32767)) ||
			(typeof value === 'string' && !/^-?(?:0|[1-9][0-9]*)$/.test(value))) {
			return { ok: false, reason: 'invalid_source_field', field: sourceKey };
		}
		const parsed = Number(value);
		if (!Number.isSafeInteger(parsed) || parsed < -32768 || parsed > 32767) {
			return { ok: false, reason: 'invalid_source_field', field: sourceKey };
		}
		(fields as Record<string, unknown>)[targetKey] = parsed;
	}
	for (const [sourceKey, targetKey] of Object.entries(numericFields)) {
		if (!Object.hasOwn(source, sourceKey)) continue;
		const value = source[sourceKey];
		if (value === null) {
			(fields as Record<string, unknown>)[targetKey] = null;
			continue;
		}
		const decimal = numericDecimal(value);
		if (decimal === null) return { ok: false, reason: 'invalid_source_field', field: sourceKey };
		(fields as Record<string, unknown>)[targetKey] = decimal;
	}
	if (Object.hasOwn(source, 'ISOBSOLETE')) {
		const value = source.ISOBSOLETE;
		if (value === null || typeof value === 'boolean') fields.isObsolete = value;
		else if (value === 0 || value === 1) fields.isObsolete = value === 1;
		else if (value === '0' || value === '1') fields.isObsolete = value === '1';
		else return { ok: false, reason: 'invalid_source_field', field: 'ISOBSOLETE' };
	}
	fields.status = row.Status;
	return {
		ok: true,
		incident: incident.incident,
		status: row.Status,
		fields,
		omittedSourceFields: approvedSourceKeys.filter((key) => !Object.hasOwn(source, key))
	};
}
