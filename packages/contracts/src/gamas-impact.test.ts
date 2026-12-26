import { expect, test } from 'bun:test';
import { projectGamasImpactDetails } from './gamas-impact';
import { mergeNossaTicketObservation } from './nossa-ticket-merge';
import { projectNossaTicketSourceFields } from './nossa-ticket-projection';

test('GAMAS detail keeps devices, source counts and scoped child totals distinct', () => {
	const row = { Incident: 'SYN-GAMAS', Status: 'CLOSED', 'SERVICE_IMPACT_GAMAS': 12,
		TOTAL_ALL_SERVICE: '13', TOTAL_SERVICE_INDIHOME: '0', TOTAL_SERVICE_INDIHOME_EXTRA: 500,
		TOTAL_SERVICE_DATIN: '-1', '\r\nJML_TIKET_ANAK_GAMAS': 3, C_IBOOSTER_ALERT_ID: 'SYN-ALERT',
		Summary: '[ODC-SYN-AA, odp-syn-aa/12]', TKNODE: 'ODP-SYN-AA/12, ODP-SYN-AA/14, ODP-SYN-AA/14, XODP-SYN/90,' };
	const observation = projectNossaTicketSourceFields(row);
	if (!observation.ok) throw new Error(observation.reason);
	const input = { summary: row.Summary, details: observation.displayDetails, worklog: null, solution: null };
	const detail = projectGamasImpactDetails(input, false);
	expect(detail.devices).toEqual([
		{ name: 'ODC-SYN-AA', kind: 'ODC', sources: ['Ringkasan'] },
		{ name: 'ODP-SYN-AA/12', kind: 'ODP', sources: ['Ringkasan', 'TKNODE'] },
		{ name: 'ODP-SYN-AA/14', kind: 'ODP', sources: ['TKNODE'] }
	]);
	expect(detail.counts).toEqual({});
	expect(projectGamasImpactDetails(input, true).counts).toEqual({ impact: 12, total: 13, indihome: 0, datin: null, reportedChildren: 3 });
	expect(detail.alertId).toBe('SYN-ALERT');
});

test('GAMAS merge retains omitted counts and applies explicit null', () => {
	const prior = projectNossaTicketSourceFields({ Incident: 'SYN-GAMAS', Status: 'BACKEND',
		TOTAL_ALL_SERVICE: 12, TOTAL_SERVICE_INDIHOME: 9, C_IBOOSTER_ALERT_ID: 'SYN-ALERT' });
	const update = projectNossaTicketSourceFields({ Incident: 'SYN-GAMAS', Status: 'CLOSED', TOTAL_SERVICE_INDIHOME: null });
	if (!prior.ok || !update.ok) throw new Error('Unexpected projection failure');
	const state = mergeNossaTicketObservation({ incident: prior.incident, displayDetails: prior.displayDetails }, update, () => ({}));
	expect(state.displayDetails).toMatchObject({ gamas: { counts: { total: 12, indihome: null }, alertId: 'SYN-ALERT' } });
});

test('a malformed child count alone does not reject the GAMAS status', () => {
	const result = projectNossaTicketSourceFields({
		Incident: 'SYN-GAMAS', Status: 'CLOSED', Source: 'GAMAS', JML_TIKET_ANAK_GAMAS: { count: 3 }
	});
	expect(result).toMatchObject({ ok: true, status: 'CLOSED', displayDetails: { gamas: { counts: { reportedChildren: null } } } });
	expect(projectNossaTicketSourceFields({
		Incident: 'SYN-GAMAS', Status: 'CLOSED', JML_TIKET_ANAK_GAMAS: 4, '\r\nJML_TIKET_ANAK_GAMAS': 3
	})).toMatchObject({ ok: false, reason: 'invalid_alias' });
});
