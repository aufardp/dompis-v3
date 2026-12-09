import { expect, test } from 'bun:test';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { tickets } from './schema';
import {
	legacyTicketTargetColumnDisposition,
	validateLegacyTicketProjectionColumnNames
} from './legacy-ticket-target-contract';

test('disposes every canonical ticket column exactly once', () => {
	const schemaColumnNames = getTableConfig(tickets).columns.map((column) => column.name).sort();
	const dispositionColumnNames = Object.keys(legacyTicketTargetColumnDisposition).sort();

	expect(dispositionColumnNames).toEqual(schemaColumnNames);
});

test('requires generated ticket projections and migration metadata to be accounted for', () => {
	expect(legacyTicketTargetColumnDisposition.id).toBe('database_default');
	expect(legacyTicketTargetColumnDisposition.data_origin).toBe('migration_metadata');
	expect(legacyTicketTargetColumnDisposition.gamas_incident).toBe('legacy_field_projection');
	expect(legacyTicketTargetColumnDisposition.operational_bucket).toBe('derived_rule_projection');
	expect(legacyTicketTargetColumnDisposition.ttr_deadline_at).toBe('derived_rule_projection');
	expect(legacyTicketTargetColumnDisposition.actual_solution).toBe('legacy_field_projection');
	expect(legacyTicketTargetColumnDisposition.needs_validation).toBe('rule_derived_false_on_legacy_import');
	expect(legacyTicketTargetColumnDisposition.validation_reason).toBe('rule_derived_false_on_legacy_import');
	expect(legacyTicketTargetColumnDisposition.c_description_serviceid).toBe('endpoint_only_null_on_legacy_import');
	expect(legacyTicketTargetColumnDisposition.source_segment).toBe('endpoint_only_null_on_legacy_import');
	expect(legacyTicketTargetColumnDisposition.channel).toBe('legacy_field_projection');
});

test('rejects a canonical row with missing or unexpected projection columns', () => {
	const expectedProjectionColumnNames = Object.entries(legacyTicketTargetColumnDisposition)
		.filter(([, disposition]) => ['legacy_core_projection', 'legacy_field_projection', 'derived_rule_projection', 'rule_derived_false_on_legacy_import'].includes(disposition))
		.map(([columnName]) => columnName);

	expect(validateLegacyTicketProjectionColumnNames(expectedProjectionColumnNames)).toEqual({ ok: true });
	expect(validateLegacyTicketProjectionColumnNames(expectedProjectionColumnNames.slice(1))).toEqual({
		ok: false, error: 'legacy_ticket_projection_columns_invalid'
	});
	expect(validateLegacyTicketProjectionColumnNames([...expectedProjectionColumnNames, 'unreviewed_column'])).toEqual({
		ok: false, error: 'legacy_ticket_projection_columns_invalid'
	});
});
