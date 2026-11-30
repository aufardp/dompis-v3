import { describe, expect, test } from 'bun:test';
import { resolveTicketPriorityCountdown } from './ticket-priority-countdown';

const currentTime = new Date('2026-11-27T03:00:00.000Z');
const baseFacts = {
	ticketTypeTwo: 'REGULER',
	customerType: 'REGULER',
	flaggingManja: null,
	reportedDate: '2026-11-27T10:00:00+07:00',
	bookingDate: null
};

describe('resolveTicketPriorityCountdown', () => {
	test('applies Diamond/VVIP, Platinum, MANJA and the owner-approved 24 hour Reguler buckets', () => {
	expect(resolveTicketPriorityCountdown({ ...baseFacts, customerType: 'HVC_DIAMOND' }, currentTime).bucket).toBe('diamond_vvip');
	expect(resolveTicketPriorityCountdown({ ...baseFacts, customerType: 'diamond' }, currentTime).bucket).toBe('diamond_vvip');
	expect(resolveTicketPriorityCountdown({ ...baseFacts, customerType: 'VVIP' }, currentTime).bucket).toBe('diamond_vvip');
	expect(resolveTicketPriorityCountdown({ ...baseFacts, customerType: 'HVC_PLATINUM' }, currentTime).bucket).toBe('platinum');
	expect(resolveTicketPriorityCountdown({ ...baseFacts, customerType: 'platinum' }, currentTime).bucket).toBe('platinum');
	expect(resolveTicketPriorityCountdown({ ...baseFacts, flaggingManja: 'P+' }, currentTime).bucket).toBe('manja');
	expect(resolveTicketPriorityCountdown(baseFacts, currentTime)).toEqual({
		bucket: 'reguler',
		deadlineUtc: '2026-11-28T03:00:00.000000Z',
		deadlineSource: 'reported',
		state: 'safe',
		remainingMilliseconds: 24 * 60 * 60 * 1000,
			nearThresholdMilliseconds: 24 * 60 * 60 * 1000 / 10,
		isUnknownDeadline: false,
		isInvalidFutureDate: false
	});
	});

	test('MANJA prefers valid booking time and falls back to reported time', () => {
		expect(resolveTicketPriorityCountdown({ ...baseFacts, flaggingManja: 'P1', bookingDate: '2026-11-27 11:00:00' }, currentTime)).toMatchObject({
			bucket: 'manja', deadlineUtc: '2026-11-27T07:00:00.000000Z', deadlineSource: 'booking'
		});
		expect(resolveTicketPriorityCountdown({ ...baseFacts, flaggingManja: 'P1', bookingDate: 'invalid' }, currentTime)).toMatchObject({
			bucket: 'manja', deadlineUtc: '2026-11-27T06:00:00.000000Z', deadlineSource: 'reported'
		});
	});

	test('returns unknown for missing time and rejects reported times over one hour in the future', () => {
		expect(resolveTicketPriorityCountdown({ ...baseFacts, reportedDate: null }, currentTime)).toMatchObject({
			deadlineUtc: null, isUnknownDeadline: true, isInvalidFutureDate: false
		});
		expect(resolveTicketPriorityCountdown({ ...baseFacts, reportedDate: '2026-11-27T11:00:01+07:00' }, currentTime)).toMatchObject({
			deadlineUtc: null, isUnknownDeadline: false, isInvalidFutureDate: true
		});
	});

	test('uses the 10 percent near threshold and marks elapsed deadlines over', () => {
		expect(resolveTicketPriorityCountdown({ ...baseFacts, reportedDate: '2026-11-27T10:00:00+07:00' }, new Date('2026-11-28T00:36:00Z')).state).toBe('near');
		expect(resolveTicketPriorityCountdown({ ...baseFacts, reportedDate: '2026-11-27T10:00:00+07:00' }, new Date('2026-11-28T03:00:00Z')).state).toBe('over');
	});

	test('does not create a countdown for unrelated ticket types', () => {
		expect(resolveTicketPriorityCountdown({ ...baseFacts, ticketTypeTwo: 'INDIBIZ' }, currentTime).bucket).toBeNull();
	});
});
