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

test('rejects invalid row identity, status, clocks, and conflicting field aliases', () => {
	const baseRow = fixture.open.data[0] as Record<string, unknown>;
	const responseWithRow = (row: unknown) => ({
		...fixture.open,
		data: [row],
		meta: { ...fixture.open.meta, count: 1 }
	});
	const invalidIncidentRow = { ...baseRow, Incident: 'INC 1' };
	const blankStatusRow = { ...baseRow, Status: '  ' };
	const invalidClockRow = { ...baseRow, Status_Date: 42 };
	const conflictingAliasRow = { ...baseRow, Summary: 'CONFLICTING SYNTHETIC SUMMARY' };
	expect(validateNossaWindowPageResponse(pageRequest, responseWithRow(invalidIncidentRow)))
		.toEqual({ ok: false, reason: 'invalid_incident' });
	expect(validateNossaWindowPageResponse(pageRequest, responseWithRow(blankStatusRow)))
		.toEqual({ ok: false, reason: 'invalid_row' });
	expect(validateNossaWindowPageResponse(pageRequest, responseWithRow(invalidClockRow)))
		.toEqual({ ok: false, reason: 'invalid_row' });
	expect(validateNossaWindowPageResponse(pageRequest, responseWithRow(conflictingAliasRow)))
		.toEqual({ ok: false, reason: 'invalid_row_alias' });
});
