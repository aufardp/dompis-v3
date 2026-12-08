import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import type { NossaWindowPageResponseResult } from '@dompis/contracts';
import type { NossaPageFetchInput, NossaPageFetchResult } from './nossa-client';
import { scanNossaWindowPages } from './nossa-window-driver';

const fixturePath = new URL('../../../docs/Phase-0C-NOSSA-Incident-Fixture-Sanitized.json', import.meta.url);
const fixture = JSON.parse(await readFile(fixturePath, 'utf8')) as { readonly open: Record<string, unknown> };

function page(
	offset: number,
	incidents: readonly string[],
	limit = 2,
	statusDates: readonly (string | null | undefined)[] = [],
	incidentLookupMode?: 'incident' | 'induk_gamas'
): NossaPageFetchResult {
	const template = fixture.open;
	const sourceRow = template.data as readonly Record<string, unknown>[];
	const observations = incidents.map((incident, index) => ({
		incident,
		status: 'BACKEND',
		sourceStatusDate: statusDates[index] ?? null,
		sourceLastUpdate: null,
		sourceRow: sourceRow[index % sourceRow.length]!
	}));
	return {
		ok: true,
		page: {
			ok: true,
			requestedResource: 'nossa',
			observedResource: 'nossa',
			generatedAt: '2026-11-30T00:00:00+07:00',
			limit,
			offset,
			rowCount: incidents.length,
			...(incidentLookupMode === undefined ? {} : { incidentLookupMode }),
			observations,
			rejections: []
		} as Extract<NossaWindowPageResponseResult, { readonly ok: true }>
	};
}

const request: Omit<NossaPageFetchInput, 'offset'> = {
	baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30', limit: 2
};

describe('scanNossaWindowPages', () => {
	test('collects sequential pages but keeps observed-end coverage provisional', async () => {
		const offsets: number[] = [];
		const result = await scanNossaWindowPages(request, async (input) => {
			offsets.push(input.offset);
			return input.offset === 0 ? page(0, ['INC-1', 'INC-2']) : page(input.offset, ['INC-3']);
		});

		expect(offsets).toEqual([0, 2]);
		expect(result.observations.map((item) => item.incident)).toEqual(['INC-1', 'INC-2', 'INC-3']);
		expect(result.scanState).toBe('observed_end');
		expect(result.coverageProven).toBe(false);
		expect(result.checkpointEligible).toBe(false);
	});

	test('stops at the offset ceiling and requests a smaller window without losing observations', async () => {
		const offsets: number[] = [];
		const result = await scanNossaWindowPages({ ...request, limit: 1000 }, async (input) => {
			offsets.push(input.offset);
			return page(input.offset, Array.from({ length: 1000 }, (_, index) => `INC-${input.offset + index}`), 1000);
		});

		expect(offsets).toEqual([0, 1000, 2000, 3000, 4000, 5000]);
		expect(result.scanState).toBe('split_required');
		expect(result.observations).toHaveLength(6000);
		expect(result.coverageProven).toBe(false);
		expect(result.checkpointEligible).toBe(false);
	});

	test('returns partial observations and never advances checkpoint after a fetch error', async () => {
		const result = await scanNossaWindowPages(request, async (input) =>
			input.offset === 0 ? page(0, ['INC-1', 'INC-2']) : { ok: false, reason: 'unauthorized' });

		expect(result.scanState).toBe('failed');
		expect(result.observations.map((item) => item.incident)).toEqual(['INC-1', 'INC-2']);
		expect(result.checkpointEligible).toBe(false);
		expect(result.failureReason).toBe('unauthorized');
	});

	test('uses upstream row count to continue pagination after quarantining a malformed row', async () => {
		const offsets: number[] = [];
		const invalidSourceRow = { Incident: 'INC-REJECTED', Status: null };
		const result = await scanNossaWindowPages(request, async (input) => {
			offsets.push(input.offset);
			if (input.offset === 0) {
				const first = page(0, ['INC-1']);
				if (!first.ok) throw new Error('fixture_page_failed');
				return { ok: true, page: {
					...first.page,
					rowCount: 2,
					rejections: [{ incident: 'INC-REJECTED', reason: 'invalid_source_field', sourceRow: invalidSourceRow }]
				} };
			}
			return page(input.offset, ['INC-3']);
		});

		expect(offsets).toEqual([0, 2]);
		expect(result.observations.map((item) => item.incident)).toEqual(['INC-1', 'INC-3']);
		expect(result.rejections).toHaveLength(1);
		expect(result.rejections[0]).toMatchObject({ incident: 'INC-REJECTED', reason: 'invalid_source_field' });
		expect(result.rejections[0]?.fingerprint).toBeInstanceOf(Uint8Array);
		expect(result.rejections[0]?.fingerprint).toHaveLength(32);
		expect(JSON.stringify(result.rejections)).not.toContain('invalidSourceRow');
		expect(result.checkpointEligible).toBe(false);
	});

	test('rejects repeated incidents across pages', async () => {
		const result = await scanNossaWindowPages(request, async (input) =>
			input.offset === 0 ? page(0, ['INC-1', 'INC-2']) : page(input.offset, ['INC-1']));

		expect(result.scanState).toBe('invalid_sequence');
		expect(result.failureReason).toBe('repeated_incident');
		expect(result.observations.map((item) => item.incident)).toEqual(['INC-1', 'INC-2']);
		expect(result.checkpointEligible).toBe(false);
	});

	test('marks an exact-incident scan invalid when the upstream changes from children to the exact parent', async () => {
		const result = await scanNossaWindowPages({ ...request, incident: 'INC-PARENT' }, async (input) =>
			input.offset === 0
				? page(0, ['INC-CHILD-1', 'INC-CHILD-2'], 2, [], 'induk_gamas')
				: page(input.offset, ['INC-PARENT'], 2, [], 'incident'));

		expect(result.scanState).toBe('invalid_sequence');
		expect(result.failureReason).toBe('lookup_mode_changed');
		expect(result.checkpointEligible).toBe(false);
	});

	test('records an empty terminal page without a GAMAS marker as an observed end', async () => {
		const result = await scanNossaWindowPages({ ...request, incident: 'INC-PARENT' }, async (input) =>
			input.offset === 0
				? page(0, ['INC-CHILD-1', 'INC-CHILD-2'], 2, [], 'induk_gamas')
				: page(input.offset, [], 2, [], 'incident'));

		expect(result.scanState).toBe('observed_end');
		expect(result.observations.map(({ incident }) => incident)).toEqual(['INC-CHILD-1', 'INC-CHILD-2']);
		expect(result.pagesFetched).toBe(2);
		expect(result.coverageProven).toBe(false);
		expect(result.checkpointEligible).toBe(false);
	});

	test('marks a Status_Date page-boundary regression invalid and retains observations', async () => {
		const result = await scanNossaWindowPages(request, async (input) =>
			input.offset === 0
				? page(0, ['INC-1', 'INC-2'], 2, ['2026-12-02T13:41:00+07:00', '2026-12-02T13:40:00+07:00'])
				: page(input.offset, ['INC-3'], 2, ['2026-12-02T13:40:30+07:00']));

		expect(result.scanState).toBe('invalid_sequence');
		expect(result.failureReason).toBe('status_date_order_regression');
		expect(result.observations.map((item) => item.incident)).toEqual(['INC-1', 'INC-2', 'INC-3']);
		expect(result.checkpointEligible).toBe(false);
	});
});
