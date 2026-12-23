import { expect, test } from 'bun:test';
import { assessPemenanganTicket, type PemenanganTicketFacts } from './pemenangan-policy';

const asOf = new Date('2026-12-23T12:00:00+07:00');
const monthStart = new Date('2026-12-01T00:00:00+07:00');
const base: PemenanganTicketFacts = {
	lifecycle: 'closed', reportedAt: new Date('2026-12-10T10:00:00+07:00'), resolvedAt: new Date('2026-12-10T15:00:00+07:00'),
	bookingAt: new Date('2026-12-10T10:00:00+07:00'), manja: false, ttrHours: 6, gamasIncident: null, workingHour: 'YES'
};

test('uses MANJA as the preferred compliant label and regular TTR after its deadline', () => {
	expect(assessPemenanganTicket({ ...base, manja: true, resolvedAt: new Date('2026-12-10T12:00:00+07:00') }, asOf, monthStart)?.result).toBe('comply_manja');
	expect(assessPemenanganTicket({ ...base, manja: true, resolvedAt: new Date('2026-12-10T14:00:00+07:00') }, asOf, monthStart)?.result).toBe('comply');
});

test('counts open tickets as comply until TTR expires, regardless of the MANJA window', () => {
	const open = { ...base, lifecycle: 'open' as const, resolvedAt: null, manja: true, reportedAt: new Date('2026-12-23T08:00:00+07:00'), bookingAt: new Date('2026-12-23T08:00:00+07:00') };
	expect(assessPemenanganTicket(open, new Date('2026-12-23T12:00:00+07:00'), monthStart)?.result).toBe('comply');
	expect(assessPemenanganTicket(open, new Date('2026-12-23T14:00:00+07:00'), monthStart)?.result).toBe('comply');
	expect(assessPemenanganTicket(open, new Date('2026-12-23T14:00:01+07:00'), monthStart)?.result).toBe('not_comply');
	expect(assessPemenanganTicket({ ...open, reportedAt: new Date('2026-12-23T13:00:00+07:00') }, new Date('2026-12-23T12:00:00+07:00'), monthStart)).toBeNull();
});

test('uses the agreed exclusive NC priority: OSLA, GAMAS, then C_WORKING_HOUR', () => {
	const oldOpen = { ...base, lifecycle: 'open' as const, resolvedAt: null, reportedAt: new Date('2026-11-30T23:00:00+07:00'), gamasIncident: 'INC-PARENT', workingHour: 'YES' };
	expect(assessPemenanganTicket(oldOpen, asOf, monthStart)?.reason).toBe('osla');
	expect(assessPemenanganTicket({ ...base, resolvedAt: new Date('2026-12-10T17:00:01+07:00'), gamasIncident: 'INC-PARENT' }, asOf, monthStart)?.reason).toBe('gamas');
	expect(assessPemenanganTicket({ ...base, resolvedAt: new Date('2026-12-10T17:00:01+07:00'), workingHour: 'NO' }, asOf, monthStart)?.reason).toBe('open_nwh');
	expect(assessPemenanganTicket({ ...base, resolvedAt: new Date('2026-12-10T17:00:01+07:00'), workingHour: 'YES' }, asOf, monthStart)?.reason).toBe('open_wh');
});

test('does not invent a cause when a non-compliant ticket has no C_WORKING_HOUR value', () => {
	expect(assessPemenanganTicket({ ...base, resolvedAt: new Date('2026-12-10T17:00:01+07:00'), workingHour: null }, asOf, monthStart)?.reason).toBe('unclassified');
});

