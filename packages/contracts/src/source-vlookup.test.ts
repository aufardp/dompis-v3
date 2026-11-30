import { expect, test } from 'bun:test';
import { createSourceVlookupResolver, DuplicateSourceVlookupKeyError, type SourceVlookupCatalogRow } from './source-vlookup';

const channelRow: SourceVlookupCatalogRow = {
	sourceValueId: 50,
	ticketType: ' SQM ',
	customerTypeKey: null,
	secondTicketTypeValue: null,
	businessRealm: null,
	firstFlagValue: null
};

const customerRow: SourceVlookupCatalogRow = {
	...channelRow,
	sourceValueId: 200,
	ticketType: null,
	customerTypeKey: ' HVC_GOLD ',
	secondTicketTypeValue: 'HVC'
};

const serviceRow: SourceVlookupCatalogRow = {
	...channelRow,
	sourceValueId: 300,
	ticketType: null,
	businessRealm: ' service-code ',
	firstFlagValue: 'Reseller'
};

test('matches independent catalog keys and applies Indibiz consolidation', () => {
	const resolver = createSourceVlookupResolver([channelRow, customerRow, serviceRow]);
	expect(resolver.findTypeOneByChannel(' 050 ')).toBe('SQM');
	expect(resolver.findTypeOneByChannel('200')).toBeNull();
	expect(resolver.findTypeTwoByCustomerType('hvc_gold')).toBe('HVC');
	expect(resolver.findTypeTwoByServiceType('SERVICE-CODE')).toBe('INDIBIZ');
	expect(resolver.findTypeTwoByCustomerType('SERVICE-CODE')).toBeNull();
	expect(resolver.findTypeTwoByServiceType('service')).toBeNull();
});

test('rejects non-numeric prefixes, empty keys, and out-of-range channels', () => {
	const resolver = createSourceVlookupResolver([channelRow]);
	for (const value of ['50-extra', '50.0', '+50', '0', '2147483648', '', null, undefined]) {
		expect(resolver.findTypeOneByChannel(value)).toBeNull();
	}
	expect(resolver.findTypeTwoByCustomerType(' ')).toBeNull();
	expect(resolver.findTypeTwoByServiceType(null)).toBeNull();
});

test('rejects duplicated normalized keys even when the two outputs agree', () => {
	expect(() => createSourceVlookupResolver([channelRow, { ...channelRow, ticketType: null }]))
		.toThrow(DuplicateSourceVlookupKeyError);
	expect(() => createSourceVlookupResolver([customerRow, { ...customerRow, sourceValueId: 201, customerTypeKey: 'hvc_gold' }]))
		.toThrow('duplicate_source_vlookup_customer_type');
	expect(() => createSourceVlookupResolver([serviceRow, { ...serviceRow, sourceValueId: 301, businessRealm: 'SERVICE-CODE' }]))
		.toThrow('duplicate_source_vlookup_service_type');
});
