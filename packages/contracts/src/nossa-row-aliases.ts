const observedNossaAliases = [
	['summary', 'Summary', 'text'],
	['channel', 'Channel', 'text'],
	['customer_segment', 'Customer_Segment', 'text'],
	['service_id', 'Service_ID', 'text'],
	['service_no', 'Service_No', 'text'],
	['service_type', 'Service_Type', 'text'],
	['Induk_gamas', 'Induk_Gamas', 'text'],
	['c_description_serviceid', 'C_DESCRIPTION_SERVICEID', 'text'],
	['witel', 'Witel', 'text'],
	['last_updated_work_log', 'Last_Updated_Work_Log', 'text'],
	['JML_TIKET_ANAK_GAMAS', '\r\nJML_TIKET_ANAK_GAMAS', 'numeric_source'],
	['TOTAL_INTERNET_INDIHOME', '\r\nTOTAL_INTERNET_INDIHOME', 'numeric_source']
] as const;

type NossaAliasField = (typeof observedNossaAliases)[number][0];
type NossaAliasValue = string | number | null;

type NossaAliasResult =
	| { readonly ok: true; readonly fields: Readonly<Partial<Record<NossaAliasField, NossaAliasValue>>> }
	| { readonly ok: false; readonly reason: 'alias_conflict' | 'invalid_alias_value'; readonly field: NossaAliasField };

function isSourceValue(value: unknown, kind: 'text' | 'numeric_source'): value is NossaAliasValue {
	if (value === null || typeof value === 'string') return true;
	return kind === 'numeric_source' && typeof value === 'number' && Number.isFinite(value);
}

/** Extracts known source aliases for internal normalization. Callers must apply their own output allowlist. */
export function readNossaRowAliases(row: Readonly<Record<string, unknown>>): NossaAliasResult {
	const fields: Partial<Record<NossaAliasField, NossaAliasValue>> = {};
	for (const [canonical, alias, kind] of observedNossaAliases) {
		const canonicalPresent = Object.hasOwn(row, canonical);
		const aliasPresent = Object.hasOwn(row, alias);
		if (!canonicalPresent && !aliasPresent) continue;

		const canonicalValue = row[canonical];
		const aliasValue = row[alias];
		if (canonical === 'JML_TIKET_ANAK_GAMAS' && canonicalPresent !== aliasPresent &&
			!isSourceValue(canonicalPresent ? canonicalValue : aliasValue, kind)) {
			// A malformed optional count does not invalidate the ticket observation.
			fields[canonical] = null;
			continue;
		}
		if ((canonicalPresent && !isSourceValue(canonicalValue, kind)) ||
			(aliasPresent && !isSourceValue(aliasValue, kind))) {
			return { ok: false, reason: 'invalid_alias_value', field: canonical };
		}
		if (canonicalPresent && aliasPresent && canonicalValue !== aliasValue) {
			return { ok: false, reason: 'alias_conflict', field: canonical };
		}

		const value = canonicalPresent ? canonicalValue : aliasValue;
		if (!isSourceValue(value, kind)) {
			return { ok: false, reason: 'invalid_alias_value', field: canonical };
		}
		fields[canonical] = value;
	}
	return { ok: true, fields };
}
