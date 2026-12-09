import { expect, test } from 'bun:test';
import { projectLegacyTicketAttributes } from './legacy-ticket-attributes';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';

function sourceRow(ticketIdGamas: unknown) {
	return {
		...Object.fromEntries(legacyTicketArchiveFields.map(([fieldName]) => [fieldName, null])),
		needs_validation: 0,
		ticket_id_gamas: ticketIdGamas
	};
}

test('preserves the legacy GAMAS reference as a nullable canonical text attribute', () => {
	const populatedReference = projectLegacyTicketAttributes(sourceRow('INC-GAMAS-123'));
	const emptyReference = projectLegacyTicketAttributes(sourceRow(null));

	expect(populatedReference.gamas_incident).toBe('INC-GAMAS-123');
	expect(emptyReference.gamas_incident).toBeNull();
});

test('projects legacy description_actual_solution to the canonical actual_solution field', () => {
	const projectedSolution = projectLegacyTicketAttributes({
		...sourceRow(null),
		description_actual_solution: 'Perbaikan kabel selesai'
	});
	const emptySolution = projectLegacyTicketAttributes(sourceRow(null));

	expect(projectedSolution.actual_solution).toBe('Perbaikan kabel selesai');
	expect(emptySolution.actual_solution).toBeNull();
});

test('does not carry the legacy validation flag into the NOSSA-only validation rule', () => {
	const projected = projectLegacyTicketAttributes({ ...sourceRow(null), needs_validation: 1, validation_reason: 'old local reason' });
	expect(projected.needs_validation).toBe(false);
	expect(projected.validation_reason).toBeNull();
});

test('rejects a non-text legacy GAMAS reference without exposing its value', () => {
	expect(() => projectLegacyTicketAttributes(sourceRow({ private: 'value' })))
		.toThrow('legacy_ticket_attribute_type_invalid');
});
