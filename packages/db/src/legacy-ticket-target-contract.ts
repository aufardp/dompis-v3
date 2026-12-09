/** Every canonical ticket column receives one explicit historical-import disposition. */
export const legacyTicketTargetColumnDisposition = {
	id: 'database_default',
	incident: 'legacy_core_projection',
	workzone_id: 'legacy_core_projection',
	source_workzone: 'legacy_core_projection',
	source_witel: 'legacy_field_projection',
	source_region: 'endpoint_only_null_on_legacy_import',
	status: 'legacy_core_projection',
	lifecycle: 'legacy_core_projection',
	data_origin: 'migration_metadata',
	migrated_at: 'migration_metadata',
	first_source_seen_at: 'legacy_provenance_null',
	source_endpoint: 'legacy_provenance_null',
	reported_at: 'legacy_core_projection',
	status_at: 'legacy_field_projection',
	booking_at: 'legacy_field_projection',
	resolved_at: 'legacy_core_projection',
	closed_at: 'legacy_core_projection',
	source_updated_at: 'endpoint_only_null_on_legacy_import',
	source_ticket: 'legacy_field_projection',
	channel: 'legacy_field_projection',
	source_segment: 'endpoint_only_null_on_legacy_import',
	service_id: 'endpoint_only_null_on_legacy_import',
	classification_id: 'endpoint_only_null_on_legacy_import',
	classification_flag: 'legacy_field_projection',
	classification_path: 'legacy_field_projection',
	customer_segment: 'legacy_field_projection',
	customer_type: 'legacy_field_projection',
	service_type: 'legacy_field_projection',
	service_no: 'legacy_field_projection',
	jenis_tiket_1: 'derived_rule_projection',
	jenis_tiket_2: 'derived_rule_projection',
	operational_bucket: 'derived_rule_projection',
	kpi_seg: 'derived_rule_projection',
	guarantee_status: 'legacy_field_projection',
	gamas_incident: 'legacy_field_projection',
	owner_group: 'legacy_field_projection',
	summary: 'legacy_field_projection',
	source_district: 'endpoint_only_null_on_legacy_import',
	source_tif_region: 'endpoint_only_null_on_legacy_import',
	technology: 'endpoint_only_null_on_legacy_import',
	realm: 'legacy_field_projection',
	is_obsolete: 'endpoint_only_null_on_legacy_import',
	last_work_log_at: 'endpoint_only_null_on_legacy_import',
	last_updated_work_log: 'endpoint_only_null_on_legacy_import',
	source_inserted_at: 'endpoint_only_null_on_legacy_import',
	source_payload: 'endpoint_only_null_on_legacy_import',
	ttr_customer_raw: 'endpoint_only_null_on_legacy_import',
	ttr_end_to_end_raw: 'endpoint_only_null_on_legacy_import',
	ttr_pending_raw: 'endpoint_only_null_on_legacy_import',
	ttr_slg_raw: 'endpoint_only_null_on_legacy_import',
	actual_solution: 'legacy_field_projection',
	c_description_serviceid: 'endpoint_only_null_on_legacy_import',
	solution_code: 'endpoint_only_null_on_legacy_import',
	solution_segment: 'endpoint_only_null_on_legacy_import',
	symptom: 'legacy_field_projection',
	pending_reason: 'legacy_field_projection',
	sqm_update_reason: 'legacy_field_projection',
	flagging_manja: 'legacy_field_projection',
	flagging_datin: 'legacy_field_projection',
	needs_validation: 'rule_derived_false_on_legacy_import',
	validation_reason: 'rule_derived_false_on_legacy_import',
	sla_seconds: 'derived_rule_projection',
	ttr_deadline_at: 'derived_rule_projection',
	ttr_comply_status: 'derived_rule_projection',
	rule_version: 'migration_metadata',
	quality_flags: 'derived_rule_projection',
	source_hash: 'legacy_provenance_null',
	version: 'database_default',
	created_at: 'database_default',
	updated_at: 'database_default'
} as const satisfies Readonly<Record<string,
	'legacy_core_projection' | 'legacy_field_projection' | 'derived_rule_projection' |
	'rule_derived_false_on_legacy_import' |
	'migration_metadata' | 'database_default' | 'legacy_provenance_null' |
	'endpoint_only_null_on_legacy_import'>>;

const requiredLegacyTicketProjectionColumnNames = Object.entries(legacyTicketTargetColumnDisposition)
	.filter(([, disposition]) => disposition === 'legacy_core_projection' ||
		disposition === 'legacy_field_projection' || disposition === 'derived_rule_projection' ||
		disposition === 'rule_derived_false_on_legacy_import')
	.map(([columnName]) => columnName)
	.sort();

export type LegacyTicketProjectionColumnValidationResult =
	| { readonly ok: true }
	| { readonly ok: false; readonly error: 'legacy_ticket_projection_columns_invalid' };

/** Fail closed if the importer row shape drifts from its reviewed target-column contract. */
export function validateLegacyTicketProjectionColumnNames(
	projectedColumnNames: readonly string[]
): LegacyTicketProjectionColumnValidationResult {
	if (new Set(projectedColumnNames).size !== projectedColumnNames.length) {
		return { ok: false, error: 'legacy_ticket_projection_columns_invalid' };
	}
	const normalizedProjectedColumnNames = [...projectedColumnNames].sort();
	if (normalizedProjectedColumnNames.length !== requiredLegacyTicketProjectionColumnNames.length ||
		normalizedProjectedColumnNames.some((columnName, columnIndex) =>
			columnName !== requiredLegacyTicketProjectionColumnNames[columnIndex])) {
		return { ok: false, error: 'legacy_ticket_projection_columns_invalid' };
	}
	return { ok: true };
}
