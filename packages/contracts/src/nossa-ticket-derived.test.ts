import { expect, test } from 'bun:test';
import { createSourceVlookupResolver, type SourceVlookupCatalogRow } from './source-vlookup';
import { deriveNossaTicketFields } from './nossa-ticket-derived';

const catalogRows: SourceVlookupCatalogRow[] = [
	{ sourceValueId: 10, ticketType: 'REGULER', customerTypeKey: 'HVC_GOLD', secondTicketTypeValue: 'HVC', businessRealm: null, firstFlagValue: null },
	{ sourceValueId: 20, ticketType: 'SQM', customerTypeKey: null, secondTicketTypeValue: null, businessRealm: null, firstFlagValue: null },
	{ sourceValueId: 36, ticketType: 'SQM', customerTypeKey: null, secondTicketTypeValue: null, businessRealm: null, firstFlagValue: null }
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
	expect(result.ruleVersion).toBe('nossa-derived-v3+ticket-type-candidate-v1+ticket-kpi-segment-v1+ticket-lifecycle-v1+operational-bucket-v9+ticket-validation-v2');
});

test.each([
	['BACKEND', true], ['CLOSED', false], ['RESOLVED', false], ['SALAMSIM', false], ['MEDIACARE', false], ['FINALCHECK', false],
	[' closed ', false], ['NEW-UNMAPPED', true]
] as const)('flags Tech Closed for status %s as %s', (status, needsValidation) => {
	const result = deriveNossaTicketFields({
		status, lastUpdatedWorkLog: 'Tech Closed', validationReason: 'last_updated_work_log_contains_tech_closed',
		customerSegment: null, sourceTicket: null, serviceType: null, serviceNo: null, realm: null,
		channel: null, customerType: null, symptom: null, summary: null, classificationPath: null,
		cDescriptionServiceId: null, classificationFlag: null, sqmUpdateReason: null
	}, resolver);
	expect(result.needsValidation).toBe(needsValidation);
});

test.each([
	['BACKEND', null, false],
	['BACKEND', 'old legacy reason', false],
	['FINALCHECK', 'Tech Closed', false],
	['RESOLVED', 'worklog: Tech Closed', false],
	['MEDIACARE', 'TECH CLOSED by agent', false],
	['SALAMSIM', 'Tech Closed', false],
	['CLOSED', 'Tech Closed', false],
	['BACKEND', 'worklog: TECH CLOSED by agent', true]
] as const)('uses worklog text for status %s and value %s', (status, worklog, expected) => {
	const result = deriveNossaTicketFields({
		status, lastUpdatedWorkLog: worklog,
		validationReason: 'last_updated_work_log_contains_tech_closed',
		customerSegment: null, sourceTicket: null, serviceType: null, serviceNo: null, realm: null,
		channel: null, customerType: null, symptom: null, summary: null, classificationPath: null,
		cDescriptionServiceId: null, classificationFlag: null, sqmUpdateReason: null
	}, resolver);
	expect(result.needsValidation).toBe(expected);
});

test('derives technical category from Symptom when no source classification flag exists', () => {
	const result = deriveNossaTicketFields({
		status: 'BACKEND', customerSegment: 'DCS', channel: '10', customerType: 'HVC_GOLD',
		sourceTicket: 'CUSTOMER', serviceType: 'REG', serviceNo: '00123', realm: null,
		symptom: 'null | TECHNICAL | Jaringan Tidak Layak', summary: null, cDescriptionServiceId: null,
		classificationFlag: null, classificationPath: null, sqmUpdateReason: null
	}, resolver);
	expect(result.operationalBucket).toBe('kpi_customer');
});

test('derives approved Customer technical TOP OLO bucket from DWS without depending on channel', () => {
	const result = deriveNossaTicketFields({
		status: 'BACKEND', customerSegment: 'DWS', channel: '27', sourceTicket: 'CUSTOMER',
		classificationFlag: 'TECHNICAL', classificationPath: null, symptom: null, summary: null,
		serviceType: null, serviceNo: null, realm: null, customerType: null,
		cDescriptionServiceId: null, sqmUpdateReason: null
	}, resolver);
	expect(result).toMatchObject({ jenisTiket1: 'TOP OLO', operationalBucket: 'kpi_customer' });
	expect(result.ruleVersion).toContain('operational-bucket-v9');
});

test.each([
	['36', 'DCS', null, 'kpi_proactive'],
	['50', null, 'C_PROACTIVE_005_009', 'non_kpi_unspec']
] as const)('marks newly eligible NOSSA channel %s as bucket rule v7', (channel, customerSegment, classificationPath, bucket) => {
	const result = deriveNossaTicketFields({
		status: 'BACKEND', customerSegment, channel, sourceTicket: 'PROACTIVE', classificationPath,
		symptom: 'null | TECHNICAL | Synthetic'
	}, resolver);
	expect(result.operationalBucket).toBe(bucket);
	expect(result.ruleVersion).toContain('operational-bucket-v7');
});

test('derives PREMAN/PREMAN into the Proactive operational bucket while keeping neutral KPI segment', () => {
	const result = deriveNossaTicketFields({
		status: 'BACKEND', customerSegment: null, channel: null, customerType: null,
		sourceTicket: 'CUSTOMER', serviceType: null, serviceNo: '00123', realm: null,
		symptom: null, summary: 'PREMAN_P1 ODP', cDescriptionServiceId: null,
		classificationFlag: 'TECHNICAL', classificationPath: null, sqmUpdateReason: null
	}, resolver);
	expect(result).toMatchObject({ jenisTiket1: 'PREMAN', jenisTiket2: 'PREMAN', kpiSeg: 'netral', operationalBucket: 'kpi_proactive' });
});

test('derives non-technical category from Symptom when no source classification flag exists', () => {
	const result = deriveNossaTicketFields({
		status: 'ANALYSIS', customerSegment: 'DCS', channel: '10', customerType: 'HVC_GOLD',
		sourceTicket: 'CUSTOMER', serviceType: 'REG', serviceNo: '00123', realm: null,
		symptom: 'null | NON TECHNICAL | Permintaan Isolir', summary: null, cDescriptionServiceId: null,
		classificationFlag: null, classificationPath: null, sqmUpdateReason: null
	}, resolver);
	expect(result.operationalBucket).toBe('non_technical');
});

test('recognized Customer type classifies without inferring category from Symptom description', () => {
	const result = deriveNossaTicketFields({
		status: 'BACKEND', customerSegment: 'DCS', channel: '10', customerType: 'HVC_GOLD',
		sourceTicket: 'CUSTOMER', serviceType: 'REG', serviceNo: '00123', realm: null,
		symptom: 'null | UNKNOWN | TECHNICAL network issue', summary: null, cDescriptionServiceId: null,
		classificationFlag: null, classificationPath: null, sqmUpdateReason: null
	}, resolver);
	expect(result.operationalBucket).toBe('kpi_customer');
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
