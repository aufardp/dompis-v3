import { gamasServiceFields, readGamasCount, type GamasSourceCounts } from './gamas-impact';
import { normalizeIncident } from './incident';
import { readNossaRowAliases } from './nossa-row-aliases';
import { parseSourceTimestamp } from './source-timestamp';
import type { TselTopPriority } from './ticket-type-candidate';

type TicketSourceField =
	| 'sourceTicket' | 'sourceSegment' | 'channel' | 'customerSegment' | 'serviceId' | 'serviceType'
	| 'technology' | 'gamasIncident' | 'reportedAt' | 'ttrCustomerRaw' | 'status' | 'sourceUpdatedAt'
	| 'statusAt' | 'ownerGroup' | 'sourceWorkzone' | 'sourceWitel' | 'sourceRegion' | 'symptom'
	| 'solutionSegment' | 'actualSolution' | 'classificationId' | 'ttrPendingRaw' | 'customerType'
	| 'isObsolete' | 'resolvedAt' | 'cDescriptionServiceId' | 'ttrEndToEndRaw' | 'guaranteeStatus'
	| 'bookingAt' | 'ttrSlgRaw' | 'realm' | 'sourceDistrict' | 'sourceTifRegion' | 'sourceInsertedAt'
	| 'solutionCode' | 'lastWorkLogAt' | 'lastUpdatedWorkLog' | 'summary' | 'serviceNo' | 'assignTo' | 'validationReason';

export type NossaTicketSourceFields = Partial<Record<TicketSourceField, string | number | boolean | null>>;

/** Allowlisted source details and internal classification metadata. */
export interface NossaTicketDisplayDetails {
	/** Internal allowlisted class marker retained when an observation omits Top_Priority. */
	readonly tselTopPriority?: TselTopPriority | null;
	readonly gamas?: { counts: GamasSourceCounts; alertId?: string | null };
	readonly incidentDomain: string | null;
	readonly deviceName: string | null;
	readonly rkInformation: string | null;
	readonly tknode: string | null;
	readonly impactedSite: string | null;
	readonly tscResult: string | null;
	readonly tscResultCategory: string | null;
	readonly sccResult: string | null;
	readonly rca: string | null;
	readonly rootCause: string | null;
	readonly ctsCause: string | null;
	readonly ctsResolution: string | null;
	readonly solutionDescription: string | null;
	readonly mycxResult: string | null;
	readonly serviceCategory: string | null;
	readonly serviceImpactGamas: string | null;
	readonly workingHour: string | null;
	readonly slgNcx: string | null;
	readonly datek: string | null;
	readonly dcType: string | null;
	readonly oltHostname: string | null;
	readonly gaul: string | null;
}

export type NossaTicketProjectionResult =
	| {
			readonly ok: true;
			readonly incident: string;
			readonly status: string;
			readonly fields: NossaTicketSourceFields;
			readonly displayDetails: NossaTicketDisplayDetails;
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

const detailTextKeys = {
	incidentDomain: 'INCIDENT_DOMAIN', deviceName: 'HOSTNAME', rkInformation: 'RK', tknode: 'TKNODE',
	impactedSite: 'Impacted_Site', tscResult: 'C_TSC_RESULT', tscResultCategory: 'C_TSC_RESULT_CATEGORY',
	sccResult: 'C_SCC_RESULT', rca: 'RCA', rootCause: 'ROOTCAUSE', ctsCause: 'C_CTS_CAUSE',
	ctsResolution: 'C_CTS_RESOLUTION', solutionDescription: 'C_SOLUTION_DESCRIPTION', mycxResult: 'C_MYCX_RESULT',
	serviceCategory: 'C_SERVICE_CATEGORY', serviceImpactGamas: 'SERVICE_IMPACT_GAMAS', workingHour: 'C_WORKING_HOUR',
	slgNcx: 'C_SLG_NCX', datek: 'Datek', dcType: 'C_DC_TYPE', oltHostname: 'C_HOSTNAME_OLT', gaul: 'GAUL'
} as const;

const gamasFields = { ...gamasServiceFields, total: 'TOTAL_ALL_SERVICE',
		impact: 'SERVICE_IMPACT_GAMAS', reportedChildren: 'JML_TIKET_ANAK_GAMAS' } as const;

const approvedSourceKeys = [
	...Object.keys(textFields), ...Object.keys(smallintFields), ...Object.keys(timestampFields), ...Object.keys(numericFields),
	'ISOBSOLETE', 'last_updated_work_log', ...Object.values(detailTextKeys),
	...Object.values(gamasFields).filter((key) => key !== 'SERVICE_IMPACT_GAMAS'), 'C_IBOOSTER_ALERT_ID'
];

function projectDisplayDetails(source: Readonly<Record<string, unknown>>): NossaTicketDisplayDetails {
	const details: Record<string, string | null> = {};
	for (const [property, sourceKey] of Object.entries(detailTextKeys)) {
		const value = source[sourceKey];
		if (value !== undefined && value !== null && typeof value !== 'string' &&
			!((property === 'gaul' || property === 'serviceImpactGamas') && typeof value === 'number' && Number.isFinite(value))) {
			if (property === 'serviceImpactGamas') { details[property] = null; continue; }
			throw new Error(`invalid_detail_source_field:${sourceKey}`);
		}
		details[property] = typeof value === 'number' ? String(value) : typeof value === 'string' && value.trim() !== '' ? value : null;
	}
	if (typeof source.Source === 'string' && source.Source.trim().toUpperCase() !== 'GAMAS') {
		return details as unknown as NossaTicketDisplayDetails;
	}
	const counts: GamasSourceCounts = {};
	for (const key of Object.keys(gamasFields) as (keyof typeof gamasFields)[]) {
		if (Object.hasOwn(source, gamasFields[key])) counts[key] = readGamasCount(source[gamasFields[key]]);
	}
	const alert = source.C_IBOOSTER_ALERT_ID;
	const gamas = Object.keys(counts).length || Object.hasOwn(source, 'C_IBOOSTER_ALERT_ID')
		? { gamas: { counts, ...(Object.hasOwn(source, 'C_IBOOSTER_ALERT_ID')
			? { alertId: typeof alert === 'string' ? alert.trim().slice(0, 200) || null : null } : {}) } }
		: {};
	return { ...details, ...gamas } as unknown as NossaTicketDisplayDetails;
}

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
			displayDetails: projectDisplayDetails(source),
		omittedSourceFields: approvedSourceKeys.filter((key) => !Object.hasOwn(source, key))
	};
}
