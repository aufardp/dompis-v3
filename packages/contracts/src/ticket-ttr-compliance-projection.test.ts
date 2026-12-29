import { expect, test } from 'bun:test';
import { projectTicketTtrCompliance } from './ticket-ttr-compliance-projection';

test('applies the CNQ threshold to legacy projections with a B2C customer segment', () => {
	expect(projectTicketTtrCompliance({
		status: 'CLOSED', customerSegment: 'DCS', customerType: 'HVC_GOLD',
		ticketTypeOne: 'TSEL', ticketTypeTwo: 'TSEL CNQ', ticketIdGamas: null,
		reportedDate: '2026-12-01T00:00:00+07:00', resolveDate: '2026-12-01T06:00:01+07:00'
	})).toEqual({ slaSeconds: 21600, deadlineAt: '2026-11-30T23:00:00.000000Z', status: 'not_comply' });
});

test('projects closed B2C Diamond compliance deadline from the reported WIB instant', () => {
	const projection = projectTicketTtrCompliance({
		status: 'CLOSED', customerSegment: 'DCS', customerType: 'Diamond',
		ticketTypeOne: null, ticketTypeTwo: null, ticketIdGamas: null,
		reportedDate: '2026-11-29T10:00:00+07:00', resolveDate: '2026-11-29T11:00:00+07:00'
	});

	expect(projection).toEqual({ slaSeconds: 10_800, deadlineAt: '2026-11-29T06:00:00.000000Z', status: 'comply' });
});

test('projects the B2B TOP OLO threshold with a related GAMAS ticket identifier', () => {
	const projection = projectTicketTtrCompliance({
		status: 'RESOLVED', customerSegment: 'RBS', customerType: null,
		ticketTypeOne: 'TOP OLO', ticketTypeTwo: 'TOP OLO', ticketIdGamas: 'INC-GAMAS-1',
		reportedDate: '2026-11-29T10:00:00+07:00', resolveDate: '2026-11-29T16:00:00+07:00'
	});

	expect(projection).toEqual({ slaSeconds: 25_200, deadlineAt: '2026-11-29T10:00:00.000000Z', status: 'comply' });
});

test('keeps threshold but leaves compliance result unset while a ticket is open', () => {
	const projection = projectTicketTtrCompliance({
		status: 'BACKEND', customerSegment: 'DCS', customerType: 'Platinum',
		ticketTypeOne: null, ticketTypeTwo: null, ticketIdGamas: null,
		reportedDate: '2026-11-29T10:00:00+07:00', resolveDate: null
	});

	expect(projection).toEqual({ slaSeconds: 21_600, deadlineAt: null, status: null });
});

test('does not assign a threshold to an unknown B2C customer type', () => {
	const projection = projectTicketTtrCompliance({
		status: 'CLOSED', customerSegment: 'PL-TSEL', customerType: 'Unrecognized',
		ticketTypeOne: null, ticketTypeTwo: null, ticketIdGamas: null,
		reportedDate: '2026-11-29T10:00:00+07:00', resolveDate: '2026-11-29T11:00:00+07:00'
	});

	expect(projection).toEqual({ slaSeconds: null, deadlineAt: null, status: null });
});

test('does not evaluate B2B SQM-CCAN outside its approved WIB work hours', () => {
	const projection = projectTicketTtrCompliance({
		status: 'CLOSED', customerSegment: 'RBS', customerType: null,
		ticketTypeOne: 'SQM-CCAN', ticketTypeTwo: 'SQM-CCAN', ticketIdGamas: null,
		reportedDate: '2026-11-29T07:59:00+07:00', resolveDate: '2026-11-29T08:00:00+07:00'
	});

	expect(projection).toEqual({ slaSeconds: 14_400, deadlineAt: null, status: null });
});
