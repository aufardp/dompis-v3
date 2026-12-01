import { expect, test } from 'bun:test';
import { createSourceVlookupResolver, type SourceVlookupCatalogRow } from '../../contracts/src/source-vlookup';
import { auditLegacyTicketClassificationBatch } from './legacy-ticket-classification-audit';

const sourceVlookupRows: SourceVlookupCatalogRow[] = [
	{
		sourceValueId: 10, ticketType: 'Reguler', customerTypeKey: 'HVC_GOLD', secondTicketTypeValue: 'HVC',
		businessRealm: null, firstFlagValue: null
	},
	{
		sourceValueId: 20, ticketType: 'NON DATIN', customerTypeKey: null, secondTicketTypeValue: null,
		businessRealm: 'TELKOM.B2B', firstFlagValue: 'INDIBIZ'
	}
];

test('returns only aggregate parity counts and counts the approved Reseller to Indibiz difference', () => {
	const auditResult = auditLegacyTicketClassificationBatch([
		{
			customer_segment: 'DCS', channel: '10', customer_type: 'HVC_GOLD', service_type: 'INTERNET',
			service_no: '000123', source_ticket: 'CUSTOMER', realm: null, symptom: null, summary: 'synthetic',
			classification_path: null, jenis_tiket_1: 'Reguler', jenis_tiket_2: 'HVC', kpi_seg: 'b2c'
		},
		{
			customer_segment: 'B2B', channel: '20', customer_type: null, service_type: 'TELKOM.B2B',
			service_no: '000456', source_ticket: 'CUSTOMER', realm: null, symptom: null, summary: null,
			classification_path: null, jenis_tiket_1: 'NON DATIN', jenis_tiket_2: 'RESELLER', kpi_seg: 'b2b'
		}
	], createSourceVlookupResolver(sourceVlookupRows));

	expect(auditResult).toEqual({
		ok: true,
		counts: {
			rows: 2,
			pairMatches: 1,
			pairDifferences: 1,
			typeOneMatches: 2,
			typeOneDifferences: 0,
			typeOneMissingStoredValue: 0,
			typeTwoMatches: 1,
			typeTwoDifferences: 1,
			typeTwoMissingStoredValue: 0,
			resellerToIndibizDifferences: 1,
			operationalBucketMatches: 0,
			operationalBucketDifferences: 2,
			kpiSegmentMatches: 2,
			kpiSegmentDifferences: 0,
			kpiSegmentMissingStoredValue: 0,
			candidateKpiSegmentCounts: { b2c: 1, b2b: 1, netral: 0, unknown: 0 },
			storedKpiSegmentCounts: { b2c: 1, b2b: 1, netral: 0, unknown: 0, invalid: 0 },
			reasonCounts: { catalog: 2 }
		}
	});
	const serializedAuditResult = JSON.stringify(auditResult);
	expect(serializedAuditResult).not.toContain('synthetic');
	expect(serializedAuditResult).not.toContain('NON DATIN');
});

test('fails closed on unexpected legacy field types without exposing values', () => {
	const auditResult = auditLegacyTicketClassificationBatch([
		{ customer_segment: { private: true }, jenis_tiket_1: 'PRIVATE' }
	], createSourceVlookupResolver([]));
	expect(auditResult).toEqual({ ok: false, error: 'source_ticket_classification_input_invalid' });
	expect(JSON.stringify(auditResult)).not.toContain('PRIVATE');
});

test('fails closed on an unexpected stored KPI segment type without exposing it', () => {
	const auditResult = auditLegacyTicketClassificationBatch(
		[{ customer_segment: 'RBS', jenis_tiket_2: 'INDIBIZ', kpi_seg: 123 }],
		createSourceVlookupResolver([])
	);
	expect(auditResult).toEqual({ ok: false, error: 'source_ticket_classification_input_invalid' });
	expect(JSON.stringify(auditResult)).not.toContain('123');
});
