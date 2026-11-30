import { describe, expect, test } from 'bun:test';
import { evaluateManjaTicketTtrCompliance } from './ticket-manja-ttr-compliance';

const baseFacts = {
	status: 'CLOSED',
	flaggingManja: 'P1',
	bookingDate: '2026-11-27 13:00:00.0',
	resolveDate: '2026-11-27T15:00:00+07:00'
};

describe('evaluateManjaTicketTtrCompliance', () => {
	test('uses booking date plus three hours and interprets offsetless booking as WIB', () => {
		expect(evaluateManjaTicketTtrCompliance(baseFacts)).toEqual({ status: 'comply', thresholdHours: 3 });
	});

	test('treats equality as comply and a resolve one microsecond later as not comply', () => {
		expect(
			evaluateManjaTicketTtrCompliance({ ...baseFacts, resolveDate: '2026-11-27T16:00:00.000000+07:00' })
		).toEqual({ status: 'comply', thresholdHours: 3 });
		expect(
			evaluateManjaTicketTtrCompliance({ ...baseFacts, resolveDate: '2026-11-27T16:00:00.000001+07:00' })
		).toEqual({ status: 'not_comply', thresholdHours: 3 });
	});

	test('does not evaluate P+, open/unknown status, or missing and invalid timestamps', () => {
		expect(evaluateManjaTicketTtrCompliance({ ...baseFacts, flaggingManja: 'P+' })).toBeNull();
		expect(evaluateManjaTicketTtrCompliance({ ...baseFacts, flaggingManja: null })).toBeNull();
		expect(evaluateManjaTicketTtrCompliance({ ...baseFacts, status: 'BACKEND' })).toBeNull();
		expect(evaluateManjaTicketTtrCompliance({ ...baseFacts, status: 'UNKNOWN' })).toBeNull();
		expect(evaluateManjaTicketTtrCompliance({ ...baseFacts, bookingDate: null })).toBeNull();
		expect(evaluateManjaTicketTtrCompliance({ ...baseFacts, bookingDate: '2026-02-30 13:00:00' })).toBeNull();
		expect(evaluateManjaTicketTtrCompliance({ ...baseFacts, resolveDate: null })).toBeNull();
	});
});
