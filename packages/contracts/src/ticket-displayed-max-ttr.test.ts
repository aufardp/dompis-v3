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
		expect(
			resolveTicketDisplayedMaxTtrDeadline({ ...facts, guaranteeStatus: 'NON GUARANTEE' })
		).toBeNull();
		expect(
			resolveTicketDisplayedMaxTtrDeadline({ ...facts, guaranteeStatus: 'GUARANTEE', manjaFlag: 'P2' })
		).toBeNull();
	});
});
