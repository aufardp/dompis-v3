import { describe, expect, test } from 'bun:test';
import { projectNossaTicketSourceFields } from './nossa-ticket-projection';

describe('projectNossaTicketSourceFields', () => {
	test('maps only approved typed fields and normalizes source timestamps', () => {
		const result = projectNossaTicketSourceFields({
			Incident: ' inc-1 ', Status: 'BACKEND', Reported_Date: '2026-11-30 10:00:00',
			C_RESOLVE_DATE: null, TTR_END_TO_END: '4.056', Segment: '2', Customer_Name: 'must not persist',
			C_DESCRIPTION_SERVICEID: 'DATIN K1'
		});

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.incident).toBe('INC-1');
		expect(result.fields.status).toBe('BACKEND');
		expect(result.fields.reportedAt).toBe('2026-11-30T03:00:00.000000Z');
		expect(result.fields.resolvedAt).toBe(null);
		expect(result.fields.ttrEndToEndRaw).toBe('4.056');
		expect(result.fields.cDescriptionServiceId).toBe('DATIN K1');
		expect(result.fields.sourceSegment).toBe(2);
		expect(result.displayDetails).toMatchObject({ incidentDomain: null, deviceName: null, rkInformation: null });
		expect(projectNossaTicketSourceFields({ Incident: 'INC-1', Status: 'OPEN', ISOBSOLETE: '0' }).ok).toBe(true);
		expect(Object.hasOwn(result.fields, 'customerName')).toBe(false);
		expect(result.omittedSourceFields).toContain('Actual_Solution');
	});

	test('projects only the approved technical detail fields and does not retain unknown source data', () => {
		const result = projectNossaTicketSourceFields({
			Incident: 'INC-DISPLAY-1', Status: 'BACKEND', INCIDENT_DOMAIN: 'FIBER ACCESS', HOSTNAME: 'ODP-SYNTHETIC',
			RK: 'RK-SYNTHETIC', C_TSC_RESULT: 'PASSED', C_SCC_RESULT: 'N/A', RCA: 'Synthetic RCA', GAUL: 0,
			Customer_Name: 'must not be projected', SN_ONT: 'unmapped', 'RX Power ONT': '-20'
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.displayDetails).toMatchObject({
			incidentDomain: 'FIBER ACCESS', deviceName: 'ODP-SYNTHETIC', rkInformation: 'RK-SYNTHETIC',
			tscResult: 'PASSED', sccResult: 'N/A', rca: 'Synthetic RCA', gaul: '0'
		});
		expect(JSON.stringify(result.displayDetails)).not.toContain('must not be projected');
		expect(JSON.stringify(result.displayDetails)).not.toContain('unmapped');
	});

	test('preserves omitted versus explicit null for optional source fields', () => {
		const omitted = projectNossaTicketSourceFields({ Incident: 'INC-2', Status: 'CLOSED' });
		const explicitNull = projectNossaTicketSourceFields({
			Incident: 'INC-2', Status: 'CLOSED', Actual_Solution: null
		});
		expect(omitted.ok).toBe(true);
		expect(explicitNull.ok).toBe(true);
		if (!omitted.ok || !explicitNull.ok) return;
		expect(Object.hasOwn(omitted.fields, 'actualSolution')).toBe(false);
		expect(Object.hasOwn(explicitNull.fields, 'actualSolution')).toBe(true);
		expect(explicitNull.fields.actualSolution).toBe(null);
	});

	test('preserves the upstream ASSIGN_TO value as a typed raw identifier', () => {
		const result = projectNossaTicketSourceFields({
			Incident: 'INC-ASSIGN-1', Status: 'BACKEND', ASSIGN_TO: ' 0026950056 '
		});
		expect(result.ok && result.fields.assignTo).toBe(' 0026950056 ');
	});

	test('maps the raw work log to its typed field and derives the validation marker', () => {
		const matched = projectNossaTicketSourceFields({
			Incident: 'INC-VALIDATE-1', Status: 'BACKEND', Last_Updated_Work_Log: 'Technician update: TECH CLOSED, waiting customer'
		});
		const noMatch = projectNossaTicketSourceFields({
			Incident: 'INC-VALIDATE-2', Status: 'BACKEND', last_updated_work_log: 'Technician is on the way'
		});
		const omitted = projectNossaTicketSourceFields({ Incident: 'INC-VALIDATE-3', Status: 'BACKEND' });

		expect(matched.ok && matched.fields.validationReason).toBe('last_updated_work_log_contains_tech_closed');
		expect(matched.ok && matched.fields.lastUpdatedWorkLog).toBe('Technician update: TECH CLOSED, waiting customer');
		expect(noMatch.ok && noMatch.fields.validationReason).toBeNull();
		expect(noMatch.ok && noMatch.fields.lastUpdatedWorkLog).toBe('Technician is on the way');
		expect(omitted.ok && Object.hasOwn(omitted.fields, 'validationReason')).toBe(false);
		expect(omitted.ok && Object.hasOwn(omitted.fields, 'lastUpdatedWorkLog')).toBe(false);
	});

	test('preserves an explicit null work log for clearing the dedicated column', () => {
		const result = projectNossaTicketSourceFields({
			Incident: 'INC-VALIDATE-4', Status: 'BACKEND', last_updated_work_log: null
		});
		expect(result.ok && Object.hasOwn(result.fields, 'lastUpdatedWorkLog')).toBe(true);
		expect(result.ok && result.fields.lastUpdatedWorkLog).toBeNull();
	});

	test('rejects invalid required and typed source values without coercion', () => {
		expect(projectNossaTicketSourceFields({ Incident: 'INC-3', Status: 4 })).toEqual({
			ok: false, reason: 'invalid_source_field', field: 'Status'
		});
		expect(projectNossaTicketSourceFields({ Incident: 'INC-3', Status: 'OPEN', ISOBSOLETE: 'true' })).toEqual({
			ok: false, reason: 'invalid_source_field', field: 'ISOBSOLETE'
		});
		expect(projectNossaTicketSourceFields({ Incident: 'INC-3', Status: 'OPEN', TTR_Customer: '4x' })).toEqual({
			ok: false, reason: 'invalid_source_field', field: 'TTR_Customer'
		});
		expect(projectNossaTicketSourceFields({ Incident: 'INC-3', Status: 'OPEN', Segment: '2.5' })).toEqual({
			ok: false, reason: 'invalid_source_field', field: 'Segment'
		});
	});

	test('rejects source numeric values whose JSON number precision is not bounded', () => {
		const result = projectNossaTicketSourceFields({
			Incident: 'INC-4', Status: 'OPEN', TTR_Customer: 1234567890123456
		});
		expect(result).toEqual({ ok: false, reason: 'invalid_source_field', field: 'TTR_Customer' });
	});
});
