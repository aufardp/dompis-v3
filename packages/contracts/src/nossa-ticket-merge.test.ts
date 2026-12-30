import { describe, expect, test } from 'bun:test';
import { classifyTicketLifecycle } from './ticket-lifecycle';
import { mergeNossaTicketObservation, type NossaTicketObservationForMerge } from './nossa-ticket-merge';
import { projectNossaTicketSourceFields } from './nossa-ticket-projection';

describe('mergeNossaTicketObservation', () => {
	test('preserves or recovers Incident Domain when a later NOSSA row omits the field', () => {
		const incident = 'SYN-DOMAIN';
		const sparsePayload = { Incident: incident, Status: 'CLOSED', HOSTNAME: 'SYN-NODE' };
		const retainedPayload = { ...sparsePayload, INCIDENT_DOMAIN: 'POWER / TELKOMSEL' };
		const projected = projectNossaTicketSourceFields(sparsePayload);
		if (!projected.ok) throw new Error('invalid fixture');
		const observation = { ...projected, sourcePayload: sparsePayload };
		const recovered = mergeNossaTicketObservation({ incident, sourcePayload: retainedPayload }, observation, () => ({}));
		expect(recovered.displayDetails).toMatchObject({ incidentDomain: 'POWER / TELKOMSEL', deviceName: 'SYN-NODE' });
		const preserved = mergeNossaTicketObservation(recovered, observation, () => ({}));
		expect(preserved.displayDetails).toMatchObject({ incidentDomain: 'POWER / TELKOMSEL' });
		const cleared = mergeNossaTicketObservation(preserved, {
			...observation, sourcePayload: { ...sparsePayload, INCIDENT_DOMAIN: null }
		}, () => ({}));
		expect(cleared.displayDetails).toMatchObject({ incidentDomain: null });
		const replacedPayload = { ...sparsePayload, INCIDENT_DOMAIN: 'FIBER ACCESS' };
		const replaced = projectNossaTicketSourceFields(replacedPayload);
		if (!replaced.ok) throw new Error('invalid fixture');
		expect(mergeNossaTicketObservation(preserved, { ...replaced, sourcePayload: replacedPayload }, () => ({})).displayDetails)
			.toMatchObject({ incidentDomain: 'FIBER ACCESS' });
	});
	test('preserves omitted facts and local metadata while applying explicit null and re-deriving fields', () => {
		const result = mergeNossaTicketObservation({
			id: 'stable-id', incident: 'INC-1', serviceNo: 'SERVICE-1', actualSolution: 'old',
			lastUpdatedWorkLog: 'previous work log', lastWorkLogAt: '2026-12-08T14:08:15.000Z',
			legacyArchiveId: 'archive-1', status: 'BACKEND', lifecycle: 'open', derivedStatus: 'open'
		}, { incident: 'INC-1', status: 'CLOSED', fields: { status: 'CLOSED', actualSolution: null } }, (state) => ({
			lifecycle: classifyTicketLifecycle(String(state.status)),
			derivedStatus: String(state.status).toLowerCase()
		}));

		expect(result.id).toBe('stable-id');
		expect(result.incident).toBe('INC-1');
		expect(result.serviceNo).toBe('SERVICE-1');
		expect(result.actualSolution).toBe(null);
		expect(result.lastUpdatedWorkLog).toBe('previous work log');
		expect(result.lastWorkLogAt).toBe('2026-12-08T14:08:15.000Z');
		expect(result.legacyArchiveId).toBe('archive-1');
		expect(result.lifecycle).toBe('closed');
		expect(result.derivedStatus).toBe('closed');
	});

	test('applies a later open observation as a reopen without replacing ticket identity', () => {
		const previous = {
			id: 'stable-id', incident: 'INC-2', status: 'CLOSED', lifecycle: 'closed', version: 4
		};
		const result = mergeNossaTicketObservation(previous,
			{ incident: 'INC-2', status: 'BACKEND', fields: { status: 'BACKEND' } }, (state) => ({
			id: 'wrong-id', version: 99,
			lifecycle: classifyTicketLifecycle(String(state.status))
		}));

		expect(result.id).toBe('stable-id');
		expect(result.version).toBe(4);
		expect(result.status).toBe('BACKEND');
		expect(result.lifecycle).toBe('open');
	});

	test('keeps a nonblank SQM Update reason when NOSSA explicitly clears it', () => {
		const result = mergeNossaTicketObservation({ incident: 'INC-SQM', sqmUpdateReason: 'Alamat tidak ditemukan' },
			{ incident: 'INC-SQM', status: 'BACKEND', fields: { status: 'BACKEND', sqmUpdateReason: null } as NossaTicketObservationForMerge['fields'] },
			(state) => ({ effectiveReason: state.sqmUpdateReason }));

		expect(result.sqmUpdateReason).toBe('Alamat tidak ditemukan');
		expect(result.effectiveReason).toBe('Alamat tidak ditemukan');
	});

	test('refuses an observation for a different incident', () => {
		expect(() => mergeNossaTicketObservation({ incident: 'INC-A' },
			{ incident: 'INC-B', status: 'CLOSED', fields: { status: 'CLOSED' } }, () => ({})))
			.toThrow('nossa_ticket_incident_mismatch');
	});
});
