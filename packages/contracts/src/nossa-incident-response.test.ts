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
		ok: true, resource: 'nossa', matchedBy: 'incident', isInduk: false, indukGamas: null,
		observations: [{
			incident: openRequest.incident, status: 'BACKEND',
			sourceStatusDate: '2026-01-15T14:51:45+07:00', sourceLastUpdate: '2026-01-15T14:51:45+07:00',
			cDescriptionServiceId: 'null'
		}]
	});
	expect(validateNossaExactIncidentResponse(closedRequest, fixture.closed)).toEqual({
		ok: true, resource: 'nossa_closed', matchedBy: 'incident', isInduk: false, indukGamas: null,
		observations: [{
			incident: closedRequest.incident, status: 'CLOSED',
			sourceStatusDate: '2026-01-15T14:55:55+07:00', sourceLastUpdate: '2026-01-15T14:55:55+07:00',
			cDescriptionServiceId: 'null'
		}]
	});
	expect(validateNossaExactIncidentResponse(openRequest, { ...fixture.closed, resource: 'nossa' }))
		.toMatchObject({ ok: true, observations: [{ status: 'CLOSED' }] });
});

test('distinguishes empty observations, missing clocks and explicit null clocks', () => {
	expect(validateNossaExactIncidentResponse(openRequest, {
		...fixture.open, data: [], meta: { ...fixture.open.meta, count: 0 }
	})).toEqual({ ok: true, resource: 'nossa', matchedBy: 'incident', isInduk: false, indukGamas: null,
		observations: [], confirmsAbsence: true });
	expect(validateNossaExactIncidentResponse(openRequest, {
		...fixture.open, data: [{ Incident: openRequest.incident, Status: 'BACKEND', Status_Date: null }]
	})).toEqual({
		ok: true, resource: 'nossa', matchedBy: 'incident', isInduk: false, indukGamas: null,
		observations: [{
			incident: openRequest.incident, status: 'BACKEND', sourceStatusDate: null, sourceLastUpdate: undefined,
			cDescriptionServiceId: undefined
		}]
	});
});

test('rejects wrong resources, unexpected lookup metadata and wrong incident correlation', () => {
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

test('accepts documented parent GAMAS fallback and returns all correlated child observations', () => {
	const childA = { ...fixture.open.data[0], Incident: 'INC00000011', Induk_gamas: openRequest.incident };
	const childB = { ...fixture.open.data[0], Incident: 'INC00000012', Induk_gamas: openRequest.incident, Status: 'PENDING' };
	const parentResponse = {
		...fixture.open,
		matched_by: 'induk_gamas',
		is_induk: true,
		induk_gamas: openRequest.incident,
		meta: { ...fixture.open.meta, count: 2, is_induk: true },
		data: [childA, childB]
	};
	expect(validateNossaExactIncidentResponse(openRequest, parentResponse)).toMatchObject({
		ok: true,
		resource: 'nossa',
		isInduk: true,
		indukGamas: openRequest.incident,
		observations: [
			{ incident: 'INC00000011', status: 'BACKEND' },
			{ incident: 'INC00000012', status: 'PENDING' }
		]
	});
});

test('accepts the nossa response resource alias for parent lookup requested from nossa-closed', () => {
	const parent = 'INC-PARENT';
	const response = {
		...fixture.open,
		resource: 'nossa',
		filters: { incident: parent },
		matched_by: 'induk_gamas',
		is_induk: true,
		induk_gamas: parent,
		meta: { ...fixture.open.meta, is_induk: true },
		data: [{ ...fixture.open.data[0], Incident: 'INC-CHILD-1', Induk_gamas: parent }]
	};

	expect(validateNossaExactIncidentResponse({ resource: 'nossa_closed', incident: parent, limit: 100, offset: 0 }, response))
		.toMatchObject({ ok: true, resource: 'nossa_closed', isInduk: true, indukGamas: parent });
});

test('accepts a later GAMAS child page when meta.count may represent total children', () => {
	const parent = 'INC-PARENT';
	const children = ['INC-CHILD-3', 'INC-CHILD-4'];
	const response = {
		...fixture.open,
		filters: { incident: parent },
		matched_by: 'induk_gamas',
		is_induk: true,
		induk_gamas: parent,
		meta: { count: 5, limit: 2, offset: 2, is_induk: true },
		data: children.map((Incident) => ({ ...fixture.open.data[0], Incident, Induk_gamas: parent }))
	};

	expect(validateNossaExactIncidentResponse({ resource: 'nossa', incident: parent, limit: 2, offset: 2 }, response))
		.toMatchObject({ ok: true, isInduk: true, observations: children.map((incident) => ({ incident })) });
});

test('rejects a GAMAS fallback child linked to a different parent', () => {
	const parentResponse = {
		...fixture.open,
		matched_by: 'induk_gamas',
		is_induk: true,
		induk_gamas: openRequest.incident,
		meta: { ...fixture.open.meta, is_induk: true },
		data: [{ ...fixture.open.data[0], Incident: 'INC00000011', Induk_gamas: 'INC00000099' }]
	};
	expect(validateNossaExactIncidentResponse(openRequest, parentResponse))
		.toEqual({ ok: false, reason: 'gamas_parent_mismatch' });
});

test('rejects inconsistent GAMAS parent metadata and parent row returned as its own child', () => {
	const parentResponse = {
		...fixture.open,
		matched_by: 'induk_gamas',
		is_induk: true,
		induk_gamas: openRequest.incident,
		meta: { ...fixture.open.meta, is_induk: true }
	};
	expect(validateNossaExactIncidentResponse(openRequest, { ...parentResponse, meta: { ...parentResponse.meta, is_induk: false } }))
		.toEqual({ ok: false, reason: 'invalid_metadata' });
	expect(validateNossaExactIncidentResponse(openRequest, {
		...parentResponse, data: [{ ...fixture.open.data[0], Incident: openRequest.incident }]
	})).toEqual({ ok: false, reason: 'incident_row_mismatch' });
});
