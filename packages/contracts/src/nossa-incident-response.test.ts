import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { validateNossaExactIncidentResponse } from './nossa-incident-response';

const fixture = JSON.parse(readFileSync(
	new URL('../../../docs/Phase-0C-NOSSA-Incident-Fixture-Sanitized.json', import.meta.url), 'utf8'
));
const openRequest = { resource: 'nossa', incident: 'INC00000001', limit: 100, offset: 0 } as const;
const closedRequest = { ...openRequest, resource: 'nossa_closed' } as const;

test('correlates the sanitized open and closed observations without ordering them', () => {
	expect(validateNossaExactIncidentResponse(openRequest, fixture.open)).toEqual({
		ok: true, resource: 'nossa',
		observation: {
			incident: openRequest.incident, status: 'BACKEND',
			sourceStatusDate: '2026-01-15T14:51:45+07:00', sourceLastUpdate: '2026-01-15T14:51:45+07:00',
			cDescriptionServiceId: 'null'
		}
	});
	expect(validateNossaExactIncidentResponse(closedRequest, fixture.closed)).toEqual({
		ok: true, resource: 'nossa_closed',
		observation: {
			incident: closedRequest.incident, status: 'CLOSED',
			sourceStatusDate: '2026-01-15T14:55:55+07:00', sourceLastUpdate: '2026-01-15T14:55:55+07:00',
			cDescriptionServiceId: 'null'
		}
	});
	expect(validateNossaExactIncidentResponse(openRequest, { ...fixture.closed, resource: 'nossa' }))
		.toMatchObject({ ok: true, observation: { status: 'CLOSED' } });
});

test('distinguishes empty observations, missing clocks and explicit null clocks', () => {
	expect(validateNossaExactIncidentResponse(openRequest, {
		...fixture.open, data: [], meta: { ...fixture.open.meta, count: 0 }
	})).toEqual({ ok: true, resource: 'nossa', observation: null });
	expect(validateNossaExactIncidentResponse(openRequest, {
		...fixture.open, data: [{ Incident: openRequest.incident, Status: 'BACKEND', Status_Date: null }]
	})).toEqual({
		ok: true, resource: 'nossa',
		observation: {
			incident: openRequest.incident, status: 'BACKEND', sourceStatusDate: null, sourceLastUpdate: undefined,
			cDescriptionServiceId: undefined
		}
	});
});

test('rejects wrong resources, GAMAS fallback and wrong incident correlation', () => {
	expect(validateNossaExactIncidentResponse(openRequest, fixture.closed))
		.toEqual({ ok: false, reason: 'unexpected_resource' });
	expect(validateNossaExactIncidentResponse(openRequest, { ...fixture.open, is_induk: true }))
		.toEqual({ ok: false, reason: 'unexpected_lookup_mode' });
	expect(validateNossaExactIncidentResponse(openRequest, { ...fixture.open, filters: { incident: 'INC00000002' } }))
		.toEqual({ ok: false, reason: 'incident_filter_mismatch' });
	expect(validateNossaExactIncidentResponse(openRequest, {
		...fixture.open, data: [{ ...fixture.open.data[0], Incident: 'INC00000002' }]
	})).toEqual({ ok: false, reason: 'incident_row_mismatch' });
});

test('rejects malformed envelope, inconsistent pagination and invalid status or clock type', () => {
	expect(validateNossaExactIncidentResponse(openRequest, { ...fixture.open, ok: false }))
		.toEqual({ ok: false, reason: 'invalid_envelope' });
	expect(validateNossaExactIncidentResponse(openRequest, { ...fixture.open, meta: { ...fixture.open.meta, count: 0 } }))
		.toEqual({ ok: false, reason: 'invalid_metadata' });
	expect(validateNossaExactIncidentResponse(openRequest, { ...fixture.open, meta: { ...fixture.open.meta, offset: 1 } }))
		.toEqual({ ok: false, reason: 'invalid_metadata' });
	expect(validateNossaExactIncidentResponse(openRequest, {
		...fixture.open, data: [...fixture.open.data, ...fixture.open.data], meta: { ...fixture.open.meta, count: 2 }
	})).toEqual({ ok: false, reason: 'invalid_metadata' });
	expect(validateNossaExactIncidentResponse(openRequest, { ...fixture.open, data: [{ Incident: openRequest.incident }] }))
		.toEqual({ ok: false, reason: 'invalid_row' });
	expect(validateNossaExactIncidentResponse(openRequest, {
		...fixture.open, data: [{ ...fixture.open.data[0], Status_Date: 123 }]
	})).toEqual({ ok: false, reason: 'invalid_row' });
	expect(validateNossaExactIncidentResponse(openRequest, {
		...fixture.open, data: [{ ...fixture.open.data[0], Summary: 'CONFLICTING SYNTHETIC SUMMARY' }]
	})).toEqual({ ok: false, reason: 'invalid_row_alias' });
	expect(validateNossaExactIncidentResponse({ ...openRequest, incident: 'X'.repeat(33) }, fixture.open))
		.toEqual({ ok: false, reason: 'invalid_request' });
});
