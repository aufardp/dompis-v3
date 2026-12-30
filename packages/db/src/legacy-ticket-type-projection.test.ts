import { expect, test } from 'bun:test';
import { createSourceVlookupResolver, type SourceVlookupCatalogRow } from '../../contracts/src/source-vlookup';
import { projectLegacyTicketTypeCandidate } from './legacy-ticket-type-projection';

const sourceVlookupRows: SourceVlookupCatalogRow[] = [
	{
		sourceValueId: 10,
		ticketType: 'Reguler',
		customerTypeKey: 'HVC_GOLD',
		secondTicketTypeValue: 'HVC',
		businessRealm: null,
		firstFlagValue: null
	},
	{
		sourceValueId: 20,
		ticketType: 'NON DATIN',
		customerTypeKey: null,
		secondTicketTypeValue: null,
		businessRealm: 'ASTINET',
		firstFlagValue: 'ASTINET'
	}
];

const sourceVlookupResolver = createSourceVlookupResolver(sourceVlookupRows);

test('projects a B2C historical ticket from the snapshot-authoritative lookup catalog', () => {
	const projectionResult = projectLegacyTicketTypeCandidate({
		customer_segment: 'DCS',
		classification_flag: 'TECHNICAL',
		source_ticket: 'CUSTOMER',
		service_type: 'INTERNET',
		service_no: '000123',
		realm: null,
		channel: '10',
		customer_type: 'HVC_GOLD',
		symptom: null,
		summary: null,
		classification_path: null
	}, sourceVlookupResolver);
	expect(projectionResult).toEqual({
		ok: true,
		classification: { ticketTypeOne: 'Reguler', ticketTypeTwo: 'HVC', reason: 'catalog' },
		operationalBucket: 'kpi_customer',
		kpiSegment: 'b2c'
	});
});

test('uses the verified B2B realm lookup and keeps omitted DATIN tier input explicit', () => {
	const projectionResult = projectLegacyTicketTypeCandidate({
		customer_segment: 'B2B',
		source_ticket: 'CUSTOMER',
		service_type: 'ASTINET',
		service_no: '000456',
		realm: null,
		channel: null,
		customer_type: null,
		symptom: null,
		summary: null,
		classification_path: null
	}, sourceVlookupResolver);
	expect(projectionResult).toEqual({
		ok: true,
		classification: { ticketTypeOne: 'DATIN', ticketTypeTwo: 'ASTINET K3', reason: 'catalog' },
		operationalBucket: 'kpi_customer',
		kpiSegment: 'b2b'
	});
});

test('classifies historical ERM-RETENSI tickets from their stored owner group', () => {
	expect(projectLegacyTicketTypeCandidate({
		owner_group: 'ERM-RETENSI', customer_segment: 'B2B', service_type: 'SITE'
	}, sourceVlookupResolver)).toMatchObject({
		ok: true,
		classification: { ticketTypeOne: 'PERMINTAAN', ticketTypeTwo: 'RETENSI' },
		kpiSegment: 'b2b',
		operationalBucket: 'non_technical'
	});
});

test('rejects unsupported source field types without exposing content', () => {
	const projectionResult = projectLegacyTicketTypeCandidate({
		customer_segment: { private: 'synthetic' }
	}, sourceVlookupResolver);
	expect(projectionResult).toEqual({ ok: false, error: 'legacy_ticket_type_input_invalid' });
	expect(JSON.stringify(projectionResult)).not.toContain('synthetic');
});
