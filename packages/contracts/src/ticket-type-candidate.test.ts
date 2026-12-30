import { expect, test } from 'bun:test';
import { createSourceVlookupResolver, type SourceVlookupCatalogRow } from './source-vlookup';
import { classifyTicketTypeCandidate, type TicketTypeFacts } from './ticket-type-candidate';

const emptyCatalogValues = {
	ticketType: null, customerTypeKey: null, secondTicketTypeValue: null,
	businessRealm: null, firstFlagValue: null
};
const catalogRows: SourceVlookupCatalogRow[] = [
	{ ...emptyCatalogValues, sourceValueId: 10, ticketType: 'Reguler' },
	{ ...emptyCatalogValues, sourceValueId: 20, ticketType: 'SQM' },
	{ ...emptyCatalogValues, sourceValueId: 30, customerTypeKey: 'HVC_GOLD', secondTicketTypeValue: 'HVC' },
	{ ...emptyCatalogValues, sourceValueId: 40, businessRealm: 'SERVICE-DEMO', firstFlagValue: 'RESELLER' },
	{ ...emptyCatalogValues, sourceValueId: 50, businessRealm: 'ASTINET', firstFlagValue: 'ASTINET' }
];
const catalog = createSourceVlookupResolver(catalogRows);
const businessFacts: TicketTypeFacts = {
	ownerGroup: null,
	customerSegment: 'B2B-DEMO', sourceTicket: 'CUSTOMER', serviceType: 'SERVICE-DEMO', serviceNo: '000123',
	realm: null, channel: '10', customerType: 'HVC_GOLD', symptom: null, summary: null, classificationPath: null,
	datinServiceIdDescription: null
};

const classify = (facts: Partial<TicketTypeFacts> = {}) =>
	classifyTicketTypeCandidate({ ...businessFacts, ...facts }, catalog);

test('matches ERM-RETENSI exactly before other ticket type rules', () => {
	const site = { serviceType: 'SITE', summary: 'Gangguan CNQ', symptom: 'NON TECHNICAL' };
	expect(classify({ ...site, ownerGroup: ' erm-retensi ' }))
		.toEqual({ ticketTypeOne: 'PERMINTAAN', ticketTypeTwo: 'RETENSI', reason: 'override' });
	expect(classify({ ...site, ownerGroup: 'ERM-RETENSI-BACKUP' }).ticketTypeTwo).toBe('PERMINTAAN');
});

test('keeps explicit override precedence ahead of lookup', () => {
	expect(classify({ serviceType: 'SITE', summary: 'CRITICAL', symptom: 'C_KONTEN BILLING' }))
		.toEqual({ ticketTypeOne: 'PERMINTAAN', ticketTypeTwo: 'PERMINTAAN', reason: 'override' });
	expect(classify({ symptom: 'SYNTHETIC NON-TECHNICAL' }).ticketTypeOne).toBe('PERMINTAAN');
	expect(classify({ serviceType: 'SITE', customerSegment: 'DWS', summary: 'LOW CRITICAL' }).ticketTypeTwo)
		.toBe('TSEL CRITICAL');
	expect(classify({ serviceType: 'SITE', summary: 'SLOW response' }).ticketTypeTwo).toBe('TSEL LOW');
	expect(classify({ summary: 'SUPERPREMAN signals' }).ticketTypeOne).toBe('PREMAN');
	expect(classify({ sourceTicket: 'GAMAS', summary: 'PREMAN_P1 ODP FEEDER' }).ticketTypeTwo).toBe('GAMAS FEEDER');
	expect(classify({ sourceTicket: 'GAMAS', summary: 'ODP dan DISTRIBUSI GPON' }).ticketTypeTwo).toBe('GAMAS GPON');
	expect(classify({ sourceTicket: 'GAMAS', summary: 'SUPERGPON tanpa delimiter' }).ticketTypeTwo).toBe('GAMAS GPON');
	expect(classify({ summary: 'PREMAN-P1 [InfraCare]' }).ticketTypeOne).toBe('PREMAN');
	expect(classify({ summary: '[InfraCare]' }).ticketTypeOne).toBe('INFRACARE');
	expect(classify({ serviceNo: 'NN', symptom: 'BILLING' }).ticketTypeOne).toBe('NON NUMBERING');
	expect(classify({ symptom: 'SYNTHETIC BILLING' }).ticketTypeOne).toBe('BILLING');
});

test('uses the B2C catalog and preserves the legacy Reg fallback', () => {
	expect(classify({ customerSegment: 'DCS' })).toEqual({ ticketTypeOne: 'Reguler', ticketTypeTwo: 'HVC', reason: 'catalog' });
	expect(classify({ customerSegment: 'PL-TSEL', channel: '020' }).ticketTypeTwo).toBe('SQM');
	expect(classify({ customerSegment: 'DCS', customerType: null }))
		.toEqual({ ticketTypeOne: 'Reguler', ticketTypeTwo: 'REG', reason: 'catalog_miss' });
	expect(classify({ customerSegment: 'DCS', channel: '10-extra' }))
		.toEqual({ ticketTypeOne: 'UNKNOWN', ticketTypeTwo: 'UNKNOWN', reason: 'catalog_miss' });
	expect(classify({ customerSegment: 'DCS', symptom: 'TECHNICAL' }).ticketTypeOne).toBe('UNSPEC');
	expect(classify({ customerSegment: 'DCS', serviceType: 'DIGITAL_SPBU', classificationPath: 'Z_PERMINTAAN' }).ticketTypeOne)
		.toBe('DIGITAL_SPBU');
});

test('keeps B2B overrides, catalog outputs, DATIN tier and conflicting paths distinct', () => {
	expect(classify()).toEqual({ ticketTypeOne: 'NON DATIN', ticketTypeTwo: 'INDIBIZ', reason: 'catalog' });
	expect(classify({ realm: 'TELKOM.B2B' })).toEqual({ ticketTypeOne: 'NON DATIN', ticketTypeTwo: 'INDIBIZ', reason: 'override' });
	expect(classify({ serviceType: 'ASTINET', datinServiceIdDescription: 'K1' }))
		.toEqual({ ticketTypeOne: 'DATIN', ticketTypeTwo: 'ASTINET K1', reason: 'catalog' });
	expect(classify({ serviceType: 'ASTINET', datinServiceIdDescription: 'K2' }).ticketTypeTwo).toBe('ASTINET K2');
	expect(classify({ serviceType: 'ASTINET', datinServiceIdDescription: null }).ticketTypeTwo).toBe('ASTINET K3');
	expect(classify({ serviceType: 'ASTINET', datinServiceIdDescription: 'null' }).ticketTypeTwo).toBe('ASTINET K3');
	expect(classify({ serviceType: 'VPN IP', datinServiceIdDescription: 'K2' }))
		.toEqual({ ticketTypeOne: 'VPN IP', ticketTypeTwo: 'VPN IP', reason: 'override' });
	expect(classify({ serviceType: 'SERVICE-DEMO', datinServiceIdDescription: null }))
		.toEqual({ ticketTypeOne: 'NON DATIN', ticketTypeTwo: 'INDIBIZ', reason: 'catalog' });
	expect(classify({ classificationPath: 'C_PROACTIVE_005_009 | Z_PERMINTAAN' }))
		.toEqual({ ticketTypeOne: 'PERMINTAAN', ticketTypeTwo: 'UNSPEC B2B', reason: 'override' });
	expect(classify({ customerSegment: null }).ticketTypeTwo).toBe('INDIBIZ');
	expect(classify({ serviceNo: null }).ticketTypeOne).toBe('UNKNOWN');
	expect(classify({ sourceTicket: null }).ticketTypeTwo).toBe('UNKNOWN');
	expect(classify({ sourceTicket: 'PROACTIVE' }).ticketTypeTwo).toBe('SQM-CCAN');
});
