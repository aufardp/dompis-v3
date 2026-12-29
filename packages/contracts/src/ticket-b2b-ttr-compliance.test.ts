import { describe, expect, test } from 'bun:test';
import {
	evaluateB2bTicketTtrCompliance,
	resolveB2bTicketTtrThresholdHours
} from './ticket-b2b-ttr-compliance';

const baseFacts = {
	status: 'CLOSED',
	ticketTypeOne: 'NON DATIN',
	ticketTypeTwo: 'INDIBIZ',
	ticketIdGamas: null,
	reportedDate: '2026-11-27T10:00:00+07:00',
	resolveDate: '2026-11-27T12:00:00+07:00'
};

describe('resolveB2bTicketTtrThresholdHours', () => {
	test('returns null for neutral or unknown ticket type labels', () => {
		expect(resolveB2bTicketTtrThresholdHours('UNKNOWN', 'UNKNOWN', null)).toBeNull();
		expect(resolveB2bTicketTtrThresholdHours('GAMAS', 'GAMAS ODP', null)).toBeNull();
		expect(resolveB2bTicketTtrThresholdHours('UNRECOGNIZED', 'UNRECOGNIZED', null)).toBeNull();
	});

	test('uses TOP OLO ticket reference for the 4 or 7 hour rule', () => {
		expect(resolveB2bTicketTtrThresholdHours('TOP OLO', 'TOP OLO', null)).toBe(4);
		expect(resolveB2bTicketTtrThresholdHours('TOP OLO', 'TOP OLO', '  GAMAS-123  ')).toBe(7);
		expect(resolveB2bTicketTtrThresholdHours('TOP OLO', 'TOP OLO', 123)).toBe(4);
	});

	test('applies DATIN family tier thresholds and K1 default', () => {
		expect(resolveB2bTicketTtrThresholdHours('DATIN', 'ASTINET', null)).toBe(1.5);
		expect(resolveB2bTicketTtrThresholdHours('DATIN', 'ASTINET K1', null)).toBe(1.5);
		expect(resolveB2bTicketTtrThresholdHours('DATIN', 'ASTINET_K2', null)).toBe(3.6);
		expect(resolveB2bTicketTtrThresholdHours('DATIN', 'ASTINET-K3', null)).toBe(7.2);
		expect(resolveB2bTicketTtrThresholdHours('NON DATIN', 'VPN IP K2', null)).toBe(3.6);
	});

	test('uses SIP TRUNK fixed SLA and type two before type one', () => {
		expect(resolveB2bTicketTtrThresholdHours('DATIN', 'SIP TRUNK', null)).toBe(10);
		expect(resolveB2bTicketTtrThresholdHours('TSEL', 'TSEL MAJOR', null)).toBe(8);
	});

	test('uses type one threshold only when type two has no configured threshold', () => {
		expect(resolveB2bTicketTtrThresholdHours('INDIBIZ', 'UNKNOWN B2B LABEL', null)).toBe(24);
		expect(resolveB2bTicketTtrThresholdHours(null, 'INDIBIZ', null)).toBe(24);
	});
});

describe('evaluateB2bTicketTtrCompliance', () => {
	test('evaluates closed B2B tickets against reported date and selected threshold', () => {
		expect(evaluateB2bTicketTtrCompliance(baseFacts)).toEqual({ status: 'comply', thresholdHours: 24 });
		expect(
			evaluateB2bTicketTtrCompliance({
				...baseFacts,
				ticketTypeOne: 'DATIN',
				ticketTypeTwo: 'ASTINET K1',
				resolveDate: '2026-11-27T11:30:00.000001+07:00'
			})
		).toEqual({ status: 'not_comply', thresholdHours: 1.5 });
	});

	test('does not evaluate open, unknown, neutral, or invalid-date tickets', () => {
		expect(evaluateB2bTicketTtrCompliance({ ...baseFacts, status: 'BACKEND' })).toBeNull();
		expect(evaluateB2bTicketTtrCompliance({ ...baseFacts, status: 'UNKNOWN STATUS' })).toBeNull();
		expect(evaluateB2bTicketTtrCompliance({ ...baseFacts, ticketTypeTwo: 'GAMAS' })).toBeNull();
		expect(evaluateB2bTicketTtrCompliance({ ...baseFacts, reportedDate: 'invalid' })).toBeNull();
	});

	test('evaluates SQM-CCAN only from 08:00 WIB inclusive until 17:00 WIB exclusive', () => {
		const sqmCcanFacts = { ...baseFacts, ticketTypeOne: 'SQM-CCAN', ticketTypeTwo: 'SQM-CCAN' };
		expect(
			evaluateB2bTicketTtrCompliance({
				...sqmCcanFacts,
				reportedDate: '2026-11-27T08:00:00+07:00',
				resolveDate: '2026-11-27T11:59:59.999999+07:00'
			})
		).toEqual({ status: 'comply', thresholdHours: 4 });
		expect(
			evaluateB2bTicketTtrCompliance({
				...sqmCcanFacts,
				reportedDate: '2026-11-27T16:59:00+07:00',
				resolveDate: '2026-11-27T20:58:59+07:00'
			})
		).toEqual({ status: 'comply', thresholdHours: 4 });
		expect(
			evaluateB2bTicketTtrCompliance({
				...sqmCcanFacts,
				reportedDate: '2026-11-27T17:00:00+07:00',
				resolveDate: '2026-11-27T18:00:00+07:00'
			})
		).toBeNull();
	});
});

test('TSEL CNQ complies at six hours and exceeds TTR one second later', () => {
	const facts = { ...baseFacts, ticketTypeOne: 'TSEL', ticketTypeTwo: 'TSEL CNQ', reportedDate: '2026-12-01T08:00:00+07:00' };
	expect(evaluateB2bTicketTtrCompliance({ ...facts, resolveDate: '2026-12-01T14:00:00+07:00' }))
		.toEqual({ status: 'comply', thresholdHours: 6 });
	expect(evaluateB2bTicketTtrCompliance({ ...facts, resolveDate: '2026-12-01T14:00:01+07:00' }))
		.toEqual({ status: 'not_comply', thresholdHours: 6 });
});
