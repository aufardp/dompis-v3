import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { validateNossaWindowPageResponse } from './nossa-window-response';

const fixture = JSON.parse(readFileSync(
	new URL('../../../docs/Phase-0C-NOSSA-Incident-Fixture-Sanitized.json', import.meta.url), 'utf8'
));

const pageRequest = { resource: 'nossa', limit: 100, offset: 0 } as const;

test('validates synthetic page rows and preserves requested and observed resources separately', () => {
	const closedStreamRequest = { ...pageRequest, resource: 'nossa_closed' } as const;
	const response = {
		...fixture.open,
		filters: { date_from: '2026-01-15 00:00:00', date_to: '2026-01-15 23:59:59' },
		data: [fixture.open.data[0], {
			...fixture.closed.data[0], Incident: 'INC00000002', Status: 'UNRECOGNIZED_STATUS'
		}],
		meta: { ...fixture.open.meta, count: 2 },
		resource: 'nossa'
	};
	const result = validateNossaWindowPageResponse(closedStreamRequest, response);

	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect(result.requestedResource).toBe('nossa_closed');
	expect(result.observedResource).toBe('nossa');
	expect(result.observations.map((observation) => observation.incident)).toEqual([
		'INC00000001', 'INC00000002'
	]);
	expect(result.observations[1]?.status).toBe('UNRECOGNIZED_STATUS');
	expect(result.observations[0]?.sourceRow).toBe(fixture.open.data[0]);
});

test('keeps valid rows from a mixed source page and classifies malformed rows for quarantine', () => {
	const validRow = fixture.open.data[0] as Record<string, unknown>;
	const invalidRow = { ...validRow, Incident: 'INC00000002', Status: null };
	const result = validateNossaWindowPageResponse(pageRequest, {
		...fixture.open,
		data: [validRow, invalidRow],
		meta: { ...fixture.open.meta, count: 2 }
	});

	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect(result.rowCount).toBe(2);
	expect(result.observations.map((row) => row.incident)).toEqual(['INC00000001']);
	expect(result.rejections).toHaveLength(1);
	expect(result.rejections[0]).toMatchObject({ incident: 'INC00000002', reason: 'invalid_source_field' });
	expect(result.rejections[0]?.sourceRow).toBe(invalidRow);
});

test('accepts only the observed no-filter array or object filter envelope shapes', () => {
	expect(validateNossaWindowPageResponse(pageRequest, {
		...fixture.open,
		filters: [],
		data: [],
		meta: { ...fixture.open.meta, count: 0 }
	})).toMatchObject({ ok: true, observations: [] });
	expect(validateNossaWindowPageResponse(pageRequest, {
		...fixture.open,
		filters: 'no filters'
	})).toEqual({ ok: false, reason: 'invalid_filters' });
});

test('rejects wrong request bounds, resource, and page metadata', () => {
	expect(validateNossaWindowPageResponse({ ...pageRequest, limit: 1001 }, fixture.open))
		.toEqual({ ok: false, reason: 'invalid_request' });
	expect(validateNossaWindowPageResponse(pageRequest, { ...fixture.open, resource: 'other' }))
		.toEqual({ ok: false, reason: 'invalid_resource' });
	expect(validateNossaWindowPageResponse(pageRequest, {
		...fixture.open,
		meta: { ...fixture.open.meta, offset: 1 }
	})).toEqual({ ok: false, reason: 'invalid_metadata' });
	expect(validateNossaWindowPageResponse(pageRequest, {
		...fixture.open,
		meta: { ...fixture.open.meta, count: 0 }
	})).toEqual({ ok: false, reason: 'invalid_metadata' });
	expect(validateNossaWindowPageResponse(pageRequest, {
		...fixture.open,
		is_induk: 'false'
	})).toEqual({ ok: false, reason: 'invalid_metadata' });
	expect(validateNossaWindowPageResponse(pageRequest, {
		...fixture.open,
		induk_gamas: 17
	})).toEqual({ ok: false, reason: 'invalid_metadata' });
});

test('accepts page-local rows when meta.count may describe the full result set', () => {
	const result = validateNossaWindowPageResponse({ ...pageRequest, limit: 2, offset: 2 }, {
		...fixture.open,
		data: [{ ...fixture.open.data[0], Incident: 'INC00000003' }],
		meta: { count: 3, limit: 2, offset: 2 }
	});

	expect(result).toMatchObject({ ok: true, rowCount: 1, observations: [{ incident: 'INC00000003' }] });
});

test('rejects invalid or undersized meta.count without using it as page row count', () => {
	for (const count of [-1, 1.5, '2', 0]) {
		expect(validateNossaWindowPageResponse({ ...pageRequest, limit: 2 }, {
			...fixture.open,
			data: [fixture.open.data[0], { ...fixture.open.data[0], Incident: 'INC00000003' }],
			meta: { count, limit: 2, offset: 0 }
		})).toEqual({ ok: false, reason: 'invalid_metadata' });
	}
});

test('classifies invalid row identity, status, clocks, and conflicting aliases for quarantine', () => {
	const baseRow = fixture.open.data[0] as Record<string, unknown>;
	const responseWithRow = (row: unknown) => ({
		...fixture.open,
		data: [row],
		meta: { ...fixture.open.meta, count: 1 }
	});
	const invalidIncidentRow = { ...baseRow, Incident: 'INC 1' };
	const invalidShapeRow = null;
	const blankStatusRow = { ...baseRow, Status: '  ' };
	const invalidClockRow = { ...baseRow, Status_Date: 42 };
	const conflictingAliasRow = { ...baseRow, Summary: 'CONFLICTING SYNTHETIC SUMMARY' };
	const invalidIncident = validateNossaWindowPageResponse(pageRequest, responseWithRow(invalidIncidentRow));
	expect(invalidIncident).toMatchObject({ ok: true, rowCount: 1, observations: [],
		rejections: [{ incident: null, reason: 'invalid_incident' }] });
	const invalidShape = validateNossaWindowPageResponse(pageRequest, responseWithRow(invalidShapeRow));
	expect(invalidShape).toMatchObject({ ok: true, rowCount: 1, observations: [],
		rejections: [{ incident: null, reason: 'invalid_source_field' }] });
	const blankStatus = validateNossaWindowPageResponse(pageRequest, responseWithRow(blankStatusRow));
	expect(blankStatus).toMatchObject({ ok: true, rowCount: 1, observations: [],
		rejections: [{ incident: 'INC00000001', reason: 'invalid_source_field' }] });
	const invalidClock = validateNossaWindowPageResponse(pageRequest, responseWithRow(invalidClockRow));
	expect(invalidClock).toMatchObject({ ok: true, rowCount: 1, observations: [],
		rejections: [{ incident: 'INC00000001', reason: 'invalid_source_field' }] });
	const conflictingAlias = validateNossaWindowPageResponse(pageRequest, responseWithRow(conflictingAliasRow));
	expect(conflictingAlias).toMatchObject({ ok: true, rowCount: 1, observations: [],
		rejections: [{ incident: 'INC00000001', reason: 'invalid_alias' }] });
});
