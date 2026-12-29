import { describe, expect, test } from 'bun:test';
import { calculateTicketTtrView } from './ticket-ttr-view';

const currentTime = new Date('2026-11-27T03:00:00.000Z');
const baseFacts = {
	status: 'CLOSED',
	customerSegment: 'DCS',
	customerType: 'HVC_DIAMOND',
	ticketTypeOne: 'Reguler',
	ticketTypeTwo: 'HVC',
	ticketIdGamas: null,
	bookingDateUtc: null,
	reportedDateUtc: '2026-11-27T03:00:00.000000Z',
	resolveDateUtc: '2026-11-27T05:00:00.000000Z',
	guaranteeStatus: null,
	flaggingManja: null
};

describe('calculateTicketTtrView', () => {
	test('keeps display Max TTR, countdown, SLA and MANJA compliance as separate results', () => {
		expect(calculateTicketTtrView(baseFacts, currentTime)).toEqual({
			displayedMaxTtrAt: '2026-11-27T06:00:00.000000Z',
			displayedMaxTtrSource: 'compliance_threshold',
			priorityCountdownBucket: 'diamond_vvip',
			priorityCountdownAt: '2026-11-27T06:00:00.000000Z',
			priorityCountdownState: 'safe',
			priorityCountdownRemainingMilliseconds: null,
			priorityCountdownNearThresholdMilliseconds: null,
			ttrComplianceStatus: 'comply',
			manjaTtrComplianceStatus: null,
			compliance: 'comply_ttr'
		});
	});

	test('freezes the Closed result at Resolve, including the exact deadline and missing data', () => {
		const later = new Date('2026-12-01T00:00:00Z');
		for (const [resolveDateUtc, expected] of [
			[baseFacts.resolveDateUtc, 'safe'],
			['2026-11-27T06:00:00.000000Z', 'safe'],
			['2026-11-27T06:00:00.000001Z', 'over'],
			['2026-11-27T02:59:59Z', null],
			[null, null]
		] as const) {
			expect(calculateTicketTtrView({ ...baseFacts, lifecycle: 'closed', resolveDateUtc }, later)).toMatchObject({
				priorityCountdownState: expected,
				priorityCountdownRemainingMilliseconds: null
			});
		}
	});

	test('uses MANJA booking compliance independently from SLA and displayed deadline', () => {
		expect(calculateTicketTtrView({
			...baseFacts,
			bookingDateUtc: '2026-11-27T04:00:00.000000Z',
			flaggingManja: 'P1',
			resolveDateUtc: '2026-11-27T06:30:00.000000Z'
		}, currentTime)).toMatchObject({
			displayedMaxTtrAt: '2026-11-27T07:00:00.000000Z',
			displayedMaxTtrSource: 'booking_date',
			priorityCountdownBucket: 'manja',
			priorityCountdownAt: '2026-11-27T07:00:00.000000Z',
			ttrComplianceStatus: 'not_comply',
			manjaTtrComplianceStatus: 'comply'
		});
	});

	test('keeps open tickets unevaluated for compliance without hiding active Max TTR', () => {
		expect(calculateTicketTtrView({ ...baseFacts, status: 'BACKEND', resolveDateUtc: null }, currentTime)).toMatchObject({
			displayedMaxTtrAt: '2026-11-27T06:00:00.000000Z',
			priorityCountdownRemainingMilliseconds: 3 * 60 * 60 * 1000,
			ttrComplianceStatus: null,
			manjaTtrComplianceStatus: null
		});
	});

	test('uses Max TTR as countdown for every B2B type in the Customer bucket', () => {
		expect(calculateTicketTtrView({
			...baseFacts,
			status: 'BACKEND',
			customerSegment: 'RBS',
			customerType: null,
			kpiSeg: 'b2b',
			operationalBucket: 'kpi_customer',
			ticketTypeOne: 'NON DATIN',
			ticketTypeTwo: 'INDIBIZ',
			resolveDateUtc: null
		}, currentTime)).toMatchObject({
			displayedMaxTtrAt: '2026-11-28T03:00:00.000000Z',
			priorityCountdownBucket: null,
			priorityCountdownAt: '2026-11-28T03:00:00.000000Z',
			priorityCountdownState: 'safe',
			priorityCountdownRemainingMilliseconds: 24 * 60 * 60 * 1000,
			priorityCountdownNearThresholdMilliseconds: 24 * 60 * 60 * 1000 / 10
		});
	});

	test('does not apply the B2B Customer countdown outside the Customer bucket', () => {
		expect(calculateTicketTtrView({
			...baseFacts,
			customerSegment: 'RBS',
			kpiSeg: 'b2b',
			operationalBucket: 'kpi_proactive',
			ticketTypeOne: 'NON DATIN',
			ticketTypeTwo: 'INDIBIZ'
		}, currentTime)).toMatchObject({ priorityCountdownAt: null, priorityCountdownState: null });
	});
});

test('prioritizes MANJA and falls back to regular TTR using only the resolved timestamp', () => {
	const facts = {
		...baseFacts, status: 'CLOSED', customerType: 'HVC_PLATINUM', flaggingManja: 'P1',
		reportedDateUtc: '2026-12-01T01:00:00Z', bookingDateUtc: '2026-12-01T02:00:00Z'
	};
	const now = new Date('2026-12-02T00:00:00Z');
	expect(calculateTicketTtrView({ ...facts, resolveDateUtc: '2026-12-01T05:00:00Z' }, now).compliance).toBe('comply_manja');
	expect(calculateTicketTtrView({ ...facts, resolveDateUtc: '2026-12-01T05:30:00Z' }, now)).toMatchObject({
		compliance: 'comply_ttr', ttrComplianceStatus: 'comply', manjaTtrComplianceStatus: 'not_comply'
	});
	expect(calculateTicketTtrView({ ...facts, resolveDateUtc: '2026-12-01T07:00:01Z' }, now).compliance).toBe('not_comply');
	expect(calculateTicketTtrView({ ...facts, resolveDateUtc: '2026-12-01T00:59:00Z' }, now).compliance).toBe('pending');
});

test('uses the CNQ deadline and compliance regardless of customer segment', () => {
	for (const customerSegment of ['INFRANEXIA', 'DCS', 'PL-TSEL', null]) {
		const facts = { ...baseFacts, customerSegment, customerType: 'HVC_GOLD', ticketTypeOne: 'TSEL',
			ticketTypeTwo: 'TSEL CNQ', kpiSeg: 'b2b', operationalBucket: 'kpi_customer', resolveDateUtc: '2026-11-27T09:00:00.000000Z' };
		expect(calculateTicketTtrView(facts, currentTime)).toMatchObject({
			displayedMaxTtrAt: '2026-11-27T09:00:00.000000Z', priorityCountdownAt: '2026-11-27T09:00:00.000000Z', ttrComplianceStatus: 'comply'
		});
		expect(calculateTicketTtrView({ ...facts, resolveDateUtc: '2026-11-27T09:00:01.000000Z' }, currentTime))
			.toMatchObject({ ttrComplianceStatus: 'not_comply' });
	}
});
