import { expect, test } from 'bun:test';
import { rankTicketPriorityQueue } from './ticket-priority-queue';

const asOf = new Date('2026-12-31T05:00:00Z');
const base = {
	lifecycle: 'open', status: 'ANALYSIS', ownerGroup: null, customerSegment: null, customerType: null,
	kpiSeg: 'b2b', operationalBucket: 'kpi_customer', ticketTypeOne: 'NON DATIN', ticketTypeTwo: 'INDIBIZ',
	ticketIdGamas: null, bookingDateUtc: null, guaranteeStatus: null, flaggingManja: null,
	statusAt: null, lastWorkLogAt: null
};

test('uses the displayed B2B deadline and excludes finished tickets', () => {
	const reportedAt = new Date('2026-12-30T05:00:00Z');
	const candidate = { ...base, id: 'b', incident: 'PQ-EXACT', reportedAt, reportedDateUtc: reportedAt.toISOString() };
	const near = new Date('2026-12-30T06:00:00Z');
	const ranked = rankTicketPriorityQueue({
		revision: 1, workzone: { id: 'fixture', code: 'WZ', name: 'Workzone' },
		rows: [
			{ ...candidate, lifecycle: 'closed', status: 'FINALCHECK', id: 'a', incident: 'PQ-DONE' },
			candidate,
			{ ...candidate, id: 'c', incident: 'PQ-NEAR', reportedAt: near, reportedDateUtc: near.toISOString() }
		]
	}, asOf);
	expect(ranked.counts).toEqual({ overdue: 1, near: 1, inactive: 0 });
	expect(ranked.ranked.map(({ item }) => [item.incident, item.risk, item.reasons])).toEqual([
		['PQ-EXACT', 'overdue', ['deadline_passed', 'no_update_recorded']],
		['PQ-NEAR', 'near', ['deadline_near', 'no_update_recorded']]
	]);
});

test('uses the latest valid activity and keeps the three-hour boundary inclusive', () => {
	const candidate = {
		...base, statusAt: new Date('2026-12-31T00:00:00Z'), id: 'a', incident: 'PQ-OLD',
		kpiSeg: 'unknown', operationalBucket: 'non_technical', ticketTypeOne: null, ticketTypeTwo: null,
		reportedAt: null, reportedDateUtc: null
	};
	const ranked = rankTicketPriorityQueue({
		revision: 1, workzone: { id: 'fixture', code: 'WZ', name: 'Workzone' },
		rows: [
			{ ...candidate, lastWorkLogAt: new Date('2026-12-31T02:00:00Z') },
			{ ...candidate, id: 'b', incident: 'PQ-NEW', lastWorkLogAt: new Date('2026-12-31T03:00:00Z') },
			{ ...candidate, id: 'c', incident: 'PQ-INVALID', statusAt: null, lastWorkLogAt: new Date('2026-12-31T06:00:00Z') }
		]
	}, asOf);
	expect(ranked.counts).toEqual({ overdue: 0, near: 0, inactive: 1 });
	expect(ranked.ranked[0]?.item).toMatchObject({ incident: 'PQ-OLD', risk: 'inactive', reasons: ['worklog_inactive'] });
});
