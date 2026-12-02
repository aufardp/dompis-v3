import { expect, test } from 'bun:test';
import { createSourceVlookupResolver, type SourceVlookupCatalogRow } from './source-vlookup';
import { deriveNossaTicketFields } from './nossa-ticket-derived';

const catalogRows: SourceVlookupCatalogRow[] = [
	{ sourceValueId: 10, ticketType: 'REGULER', customerTypeKey: 'HVC_GOLD', secondTicketTypeValue: 'HVC', businessRealm: null, firstFlagValue: null },
	{ sourceValueId: 20, ticketType: 'SQM', customerTypeKey: null, secondTicketTypeValue: null, businessRealm: null, firstFlagValue: null }
];
const resolver = createSourceVlookupResolver(catalogRows);

test('derives lifecycle, source_vlookup ticket types, KPI and version from approved state', () => {
	const result = deriveNossaTicketFields({
		status: 'BACKEND', customerSegment: 'DCS', channel: '10', customerType: 'HVC_GOLD',
		sourceTicket: 'CUSTOMER', serviceType: 'REG', serviceNo: '00123', realm: null,
		symptom: null, summary: null, cDescriptionServiceId: null,
		classificationFlag: 'TECHNICAL', classificationPath: null, sqmUpdateReason: null, isObsolete: false
	}, resolver);
	expect(result).toMatchObject({
		lifecycle: 'open', jenisTiket1: 'REGULER', jenisTiket2: 'HVC',
		kpiSeg: 'b2c', operationalBucket: 'kpi_customer'
	});
	expect(result.ruleVersion).toBe('nossa-derived-v1+ticket-type-candidate-v1+ticket-kpi-segment-v1+ticket-lifecycle-v1+operational-bucket-v1');
});

	test('applies explicit UNKNOWN type rules without inferring technical facts', () => {
	const result = deriveNossaTicketFields({
		status: 'CLOSED', customerSegment: null, channel: null, customerType: null,
		sourceTicket: 'CUSTOMER', serviceType: null, serviceNo: '00123', realm: null,
		symptom: null, summary: null, cDescriptionServiceId: null,
		classificationFlag: null, classificationPath: null, sqmUpdateReason: null, isObsolete: null
	}, createSourceVlookupResolver([]));
	expect(result).toMatchObject({
		lifecycle: 'closed', jenisTiket1: 'UNKNOWN', jenisTiket2: 'UNKNOWN',
		kpiSeg: 'netral', operationalBucket: 'non_technical'
	});
});

test('re-derives a later open observation as a reopen without relying on timestamps', () => {
	const result = deriveNossaTicketFields({
		status: 'ANALYSIS', customerSegment: null, channel: null, customerType: null,
		sourceTicket: null, serviceType: null, serviceNo: null, realm: null,
		symptom: null, summary: null, cDescriptionServiceId: null,
		classificationFlag: null, classificationPath: null, sqmUpdateReason: null, isObsolete: null
	}, resolver);
	expect(result.lifecycle).toBe('open');
});
