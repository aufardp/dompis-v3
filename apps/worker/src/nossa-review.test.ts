import { expect, test } from 'bun:test';
import { buildNossaStaleReviewLogFields, getNossaOpenInventoryStartSeconds } from './nossa-review';
import type { NossaSyncRunResult } from './nossa-sync-run';

const run = (counts: Pick<NossaSyncRunResult, 'inserted' | 'updated' | 'unchanged'>) => ({
	...counts,
	scanState: 'observed_end', pagesFetched: 1, projected: 1, rejected: 0,
	observations: [], rejections: [], coverageProven: false, checkpointEligible: false,
	runId: '00000000-0000-4000-8000-000000000001'
}) as NossaSyncRunResult;

test('summarizes a successful stale refresh without exposing incident identity', () => {
	const fields = buildNossaStaleReviewLogFields({
		lifecycle: 'closed', statusAgeDays: 42, attemptedEndpoints: 1,
		result: run({ inserted: 0, updated: 1, unchanged: 0 })
	});
	expect(fields).toEqual({ candidate_lifecycle: 'closed', status_age_days: 42, attempted_endpoints: 1,
		outcome: 'updated', inserted: 0, updated: 1, unchanged: 0 });
	expect(JSON.stringify(fields)).not.toMatch(/incident|runId|payload|token/i);
});

test('reports confirmed absence separately from a failed lookup', () => {
	const missing = buildNossaStaleReviewLogFields({ lifecycle: 'open', statusAgeDays: null, attemptedEndpoints: 2, result: null });
	const failed = buildNossaStaleReviewLogFields({ lifecycle: 'open', statusAgeDays: null, attemptedEndpoints: 1,
		result: null, failureCode: 'transport_timeout' });
	expect(missing).toMatchObject({ outcome: 'not_found', attempted_endpoints: 2 });
	expect(failed).toMatchObject({ outcome: 'failed', attempted_endpoints: 1, error_code: 'transport_timeout' });
});

test('calculates the open inventory boundary as exactly 90 days', () => {
	const now = Date.parse('2026-12-31T12:34:56.000Z');
	expect(getNossaOpenInventoryStartSeconds(now)).toBe(Math.floor(now / 1000) - 90 * 86400);
	expect(getNossaOpenInventoryStartSeconds(Date.parse('2026-05-31T12:34:56.000Z')))
		.toBe(Math.floor(Date.parse('2026-05-31T12:34:56.000Z') / 1000) - 90 * 86400);
	expect(() => getNossaOpenInventoryStartSeconds(Number.NaN)).toThrow('invalid_nossa_inventory_clock');
});
