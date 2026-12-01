import { expect, test } from 'bun:test';
import { buildLegacySourceVlookupSnapshotQuery, decodeLegacySourceVlookupSnapshot } from './legacy-source-vlookup-snapshot';

test('builds a bounded and deterministic source lookup projection', () => {
	const query = buildLegacySourceVlookupSnapshotQuery();
	expect(query).toContain('FROM source_vlookup ORDER BY value_id, customer_type_key, realm_b2b');
	expect(query).not.toContain('; SELECT');
});

test('decodes catalog entries without exposing bad source values', () => {
	const decodedCatalog = decodeLegacySourceVlookupSnapshot(
		'["LOOKUP",10,"Reguler",null,null,null,null]\n["LOOKUP",20,"SQM",null,null,null,null]'
	);
	expect(decodedCatalog).toEqual({
		ok: true,
		rows: [
			{ sourceValueId: 10, ticketType: 'Reguler', customerTypeKey: null, secondTicketTypeValue: null, businessRealm: null, firstFlagValue: null },
			{ sourceValueId: 20, ticketType: 'SQM', customerTypeKey: null, secondTicketTypeValue: null, businessRealm: null, firstFlagValue: null }
		]
	});
	const invalidCatalog = decodeLegacySourceVlookupSnapshot('["LOOKUP",10,"PRIVATE VALUE",null,null,null,{}]');
	expect(invalidCatalog).toEqual({ ok: false, error: 'source_vlookup_snapshot_row_invalid' });
	expect(JSON.stringify(invalidCatalog)).not.toContain('PRIVATE VALUE');
	expect(decodeLegacySourceVlookupSnapshot('["LOOKUP",10,null,null,null,null,null]', 0))
		.toEqual({ ok: false, error: 'source_vlookup_snapshot_size_invalid' });
});
