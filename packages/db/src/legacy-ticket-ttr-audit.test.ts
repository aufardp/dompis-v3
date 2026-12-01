import { expect, test } from 'bun:test';
import { auditLegacyTicketTtrBatch } from './legacy-ticket-ttr-audit';
import { createSourceVlookupResolver } from '../../contracts/src/source-vlookup';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';

function sourceRow(overrides: Readonly<Record<string, unknown>> = {}) {
	return {
		...Object.fromEntries(legacyTicketArchiveFields.map(([fieldName]) => [fieldName, null])),
		id_ticket: 1,
		incident: 'INC-1',
		is_manual: 0,
		needs_validation: 0,
		status: 'CLOSED',
		reported_date: '2026-11-29T10:00:00+07:00',
		reported_date_dt: '2026-11-29 03:00:00.000000',
		resolve_date: '2026-11-29 04:00:00.000000',
		customer_segment: 'DCS',
		customer_type: 'Diamond',
		...overrides
	};
}

test('audits threshold and compliance eligibility in aggregate without returning ticket fields', () => {
	const rows = [
		sourceRow(),
		sourceRow({ id_ticket: 2, incident: 'INC-2', status: 'BACKEND', customer_type: 'Platinum', resolve_date: null }),
		sourceRow({ id_ticket: 3, incident: 'INC-3', customer_segment: 'DWS', customer_type: null,
			source_ticket: 'CUSTOMER', service_no: '00001', ticket_id_gamas: 'INC-GAMAS-1' }),
		sourceRow({ id_ticket: 4, incident: 'INVALID/INC' }),
		sourceRow({ id_ticket: 5, incident: 'MANUAL-1', is_manual: 1 })
	];
	const audit = auditLegacyTicketTtrBatch(rows, createSourceVlookupResolver([]), new Map());

	expect(audit).toEqual({
		ok: true,
		counts: {
			rows: 5,
			canonicalCandidates: 4,
			invalidIncidents: 1,
			manualRows: 1,
			thresholdKnown: 3,
			thresholdUnknown: 0,
			complianceEvaluated: 2,
			complianceComply: 2,
			complianceNotComply: 0,
			complianceNotEvaluated: 1
		}
	});
	expect(JSON.stringify(audit)).not.toContain('INC-1');
});
