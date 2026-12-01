import { expect, test } from 'bun:test';
import { classifyTicketKpiSegment } from './ticket-kpi-segment';

test('classifies recognized customer and enterprise ticket types into their KPI segments', () => {
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'REGULER', customerSegment: 'DCS' })).toBe('b2c');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'HVC_DIAMOND', customerSegment: 'PL-TSEL' })).toBe('b2c');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'DATIN K3', customerSegment: 'RBS' })).toBe('b2b');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'INDIBIZ', customerSegment: 'RBS' })).toBe('b2b');
});

test('classifies neutral ticket types before the dynamic request segment rule', () => {
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'GAMAS FEEDER', customerSegment: 'DCS' })).toBe('netral');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'UNKNOWN', customerSegment: 'RBS' })).toBe('netral');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'PERMINTAAN', customerSegment: 'PL-TSEL' })).toBe('b2c');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'PERMINTAAN', customerSegment: 'RBS' })).toBe('b2b');
});

test('keeps missing and unrecognized ticket types explicitly unknown', () => {
	expect(classifyTicketKpiSegment({ ticketTypeTwo: null, customerSegment: 'DCS' })).toBe('unknown');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'NEW_UNMAPPED_VALUE', customerSegment: 'RBS' })).toBe('unknown');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: '   ', customerSegment: null })).toBe('unknown');
});

test('normalizes ticket type aliases without changing customer segment facts', () => {
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'non_datIn', customerSegment: 'DCS' })).toBe('b2b');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'Digital_SPBU', customerSegment: 'RBS' })).toBe('netral');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'customerr', customerSegment: 'RBS' })).toBe('b2c');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'SQMCCAN', customerSegment: 'RBS' })).toBe('b2b');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'WIFIID', customerSegment: 'RBS' })).toBe('b2b');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'VPNIP K2', customerSegment: 'RBS' })).toBe('b2b');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'SIPTRUNK', customerSegment: 'RBS' })).toBe('b2b');
	expect(classifyTicketKpiSegment({ ticketTypeTwo: 'IPTRANSIT', customerSegment: 'RBS' })).toBe('b2b');
});
