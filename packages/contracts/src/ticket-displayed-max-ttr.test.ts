import { describe, expect, test } from 'bun:test';
import { resolveTicketDisplayedMaxTtrDeadline } from './ticket-displayed-max-ttr';

const validReportedDate = '2026-11-27T10:48:23+07:00';

describe('resolveTicketDisplayedMaxTtrDeadline', () => {
	test('uses booking date plus three hours and interprets offsetless booking as WIB', () => {
		expect(
			resolveTicketDisplayedMaxTtrDeadline({
				reportedDate: validReportedDate,
				bookingDate: '2026-11-27 13:00:00.0',
				guaranteeStatus: 'GUARANTEE',
				manjaFlag: 'P1'
			})
		).toEqual({ deadlineUtc: '2026-11-27T09:00:00.000000Z', source: 'booking_date' });
	});

	test('booking branch precedes guarantee and MANJA flags', () => {
		expect(
			resolveTicketDisplayedMaxTtrDeadline({
				reportedDate: validReportedDate,
				bookingDate: '2026-11-27T13:00:00.123456+07:00',
				guaranteeStatus: 'NON GUARANTEE',
				manjaFlag: null
			})
		).toEqual({ deadlineUtc: '2026-11-27T09:00:00.123456Z', source: 'booking_date' });
	});

	test('uses reported date plus three hours for guarantee with P1 or P+', () => {
		for (const manjaFlag of ['P1', 'P+']) {
			expect(
				resolveTicketDisplayedMaxTtrDeadline({
					reportedDate: validReportedDate,
					bookingDate: null,
					guaranteeStatus: ' guarantee ',
					manjaFlag
				})
			).toEqual({ deadlineUtc: '2026-11-27T06:48:23.000000Z', source: 'guarantee_manja_flag' });
		}
	});

	test('requires reported date even when a valid booking date exists', () => {
		expect(
			resolveTicketDisplayedMaxTtrDeadline({
				reportedDate: null,
				bookingDate: '2026-11-27 13:00:00',
				guaranteeStatus: 'GUARANTEE',
				manjaFlag: 'P1'
			})
		).toBeNull();
	});

	test('falls through an invalid booking date but does not activate unapproved guarantee values', () => {
		const facts = {
			reportedDate: validReportedDate,
			bookingDate: '2026-02-30 13:00:00',
			guaranteeStatus: 'GUARANTEE',
			manjaFlag: 'P1'
		};
		expect(resolveTicketDisplayedMaxTtrDeadline(facts)).toEqual({
			deadlineUtc: '2026-11-27T06:48:23.000000Z',
			source: 'guarantee_manja_flag'
		});
		expect(resolveTicketDisplayedMaxTtrDeadline({ ...facts, guaranteeStatus: 'NON GUARANTEE' })).toMatchObject({
			source: 'customer_type_fallback'
		});
		expect(resolveTicketDisplayedMaxTtrDeadline({ ...facts, guaranteeStatus: 'GUARANTEE', manjaFlag: 'P2' })).toMatchObject({
			source: 'customer_type_fallback'
		});
	});

	test('uses B2C and B2B compliance thresholds after booking and guarantee branches', () => {
		expect(resolveTicketDisplayedMaxTtrDeadline({
			reportedDate: validReportedDate,
			bookingDate: null,
			guaranteeStatus: null,
			manjaFlag: null,
			customerSegment: 'DCS',
			customerType: 'HVC_DIAMOND'
		})).toEqual({ deadlineUtc: '2026-11-27T06:48:23.000000Z', source: 'compliance_threshold' });
		expect(resolveTicketDisplayedMaxTtrDeadline({
			reportedDate: validReportedDate,
			bookingDate: null,
			guaranteeStatus: null,
			manjaFlag: null,
			ticketTypeOne: 'NON DATIN',
			ticketTypeTwo: 'INDIBIZ'
		})).toEqual({ deadlineUtc: '2026-11-28T03:48:23.000000Z', source: 'compliance_threshold' });
	});

	test('uses static ticket-type display threshold for neutral types, then customer fallback', () => {
		expect(resolveTicketDisplayedMaxTtrDeadline({
			reportedDate: validReportedDate,
			bookingDate: null,
			guaranteeStatus: null,
			manjaFlag: null,
			ticketTypeOne: 'GAMAS',
			ticketTypeTwo: 'GAMAS GPON',
			customerType: 'HVC_GOLD'
		})).toEqual({ deadlineUtc: '2026-11-27T04:48:23.000000Z', source: 'ticket_type_display' });
		expect(resolveTicketDisplayedMaxTtrDeadline({
			reportedDate: validReportedDate,
			bookingDate: null,
			guaranteeStatus: null,
			manjaFlag: null,
			customerType: 'HVC_GOLD'
		})).toEqual({ deadlineUtc: '2026-11-27T15:48:23.000000Z', source: 'customer_type_fallback' });
		expect(resolveTicketDisplayedMaxTtrDeadline({
			reportedDate: validReportedDate,
			bookingDate: null,
			guaranteeStatus: null,
			manjaFlag: null
		})).toEqual({ deadlineUtc: '2026-11-28T03:48:23.000000Z', source: 'customer_type_fallback' });
	});
});
