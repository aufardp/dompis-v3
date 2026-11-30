import { describe, expect, test } from 'bun:test';
import { evaluateB2cTicketTtrCompliance } from './ticket-b2c-ttr-compliance';

const baseFacts = {
	status: 'CLOSED',
	customerSegment: 'DCS',
	customerType: 'HVC_DIAMOND',
	reportedDate: '2026-11-27T10:00:00+07:00',
	resolveDate: '2026-11-27T12:00:00+07:00'
};

describe('evaluateB2cTicketTtrCompliance', () => {
	test('applies Diamond, Platinum, Gold and Reguler thresholds', () => {
		const expectedThresholds: readonly (readonly [string, 3 | 6 | 12 | 24])[] = [
			['HVC_DIAMOND', 3],
			['HVC_PLATINUM', 6],
			['HVC_GOLD', 12],
			['REGULER', 24]
		];
		for (const [customerType, thresholdHours] of expectedThresholds) {
			expect(
				evaluateB2cTicketTtrCompliance({ ...baseFacts, customerType })?.thresholdHours
			).toBe(thresholdHours);
		}
		expect(evaluateB2cTicketTtrCompliance({ ...baseFacts, customerType: 'HVC Diamond' })?.thresholdHours).toBe(3);
		expect(evaluateB2cTicketTtrCompliance({ ...baseFacts, customerType: 'Regular' })?.thresholdHours).toBe(24);
	});

	test('includes a resolve exactly at the deadline and rejects one microsecond late', () => {
		expect(
			evaluateB2cTicketTtrCompliance({
				...baseFacts,
				resolveDate: '2026-11-27T13:00:00.000000+07:00'
			})?.status
		).toBe('comply');
		expect(
			evaluateB2cTicketTtrCompliance({
				...baseFacts,
				resolveDate: '2026-11-27T13:00:00.000001+07:00'
			})?.status
		).toBe('not_comply');
	});

	test('uses the approved closed status group and refuses open or unknown status', () => {
		expect(evaluateB2cTicketTtrCompliance({ ...baseFacts, status: 'BACKEND' })).toBeNull();
		expect(evaluateB2cTicketTtrCompliance({ ...baseFacts, status: 'UNRECOGNIZED' })).toBeNull();
	});

	test('returns not evaluated for non-B2C segment and unknown customer type', () => {
		expect(evaluateB2cTicketTtrCompliance({ ...baseFacts, customerSegment: 'RBS' })).toBeNull();
		expect(evaluateB2cTicketTtrCompliance({ ...baseFacts, customerType: null })).toBeNull();
		expect(evaluateB2cTicketTtrCompliance({ ...baseFacts, customerType: 'NOT_IN_CATALOG' })).toBeNull();
	});

	test('returns not evaluated for invalid report or resolve timestamp', () => {
		expect(evaluateB2cTicketTtrCompliance({ ...baseFacts, reportedDate: 'invalid' })).toBeNull();
		expect(evaluateB2cTicketTtrCompliance({ ...baseFacts, resolveDate: null })).toBeNull();
	});
});
