import { expect, test } from 'bun:test';
import type { NossaWindowDriverResult } from './nossa-window-driver';
import { getNossaSyncRunCompletion } from './nossa-sync-run';

function scan(scanState: NossaWindowDriverResult['scanState'], failureReason?: string): NossaWindowDriverResult {
	return {
		scanState, observations: [], pagesFetched: 1, coverageProven: false, checkpointEligible: false,
		...(failureReason ? { failureReason } : {})
	};
}

test('keeps every scan partial until provider coverage is proven', () => {
	expect(getNossaSyncRunCompletion(scan('observed_end'))).toEqual({ status: 'partial', errorCode: 'coverage_unproven' });
	expect(getNossaSyncRunCompletion(scan('split_required'))).toEqual({ status: 'partial', errorCode: 'split_required' });
	expect(getNossaSyncRunCompletion(scan('failed', 'unauthorized'))).toEqual({ status: 'partial', errorCode: 'unauthorized' });
	expect(getNossaSyncRunCompletion(scan('invalid_sequence', 'repeated_incident'))).toEqual({ status: 'partial', errorCode: 'repeated_incident' });
});
