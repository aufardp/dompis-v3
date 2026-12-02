import { expect, test } from 'bun:test';
import type { SourceVlookupCatalogRow } from '@dompis/contracts';
import { createNossaCatalogSnapshot } from './nossa-catalog';

const rows: readonly SourceVlookupCatalogRow[] = [{
	sourceValueId: 71, ticketType: 'VOICE', customerTypeKey: null,
	secondTicketTypeValue: null, businessRealm: null, firstFlagValue: null
}];

test('builds a stable resolver snapshot fingerprint and versions derived fields with it', () => {
	const first = createNossaCatalogSnapshot(rows);
	const reordered = createNossaCatalogSnapshot([...rows].reverse());
	expect(first.sha256).toBe(reordered.sha256);
	expect(first.derive({ status: 'BACKEND', channel: '71' }).ruleVersion).toContain(first.sha256);
	expect(first.resolver.findTypeOneByChannel('71')).toBe('VOICE');
});

test('rejects an empty or oversized catalog rather than deriving against incomplete lookup data', () => {
	expect(() => createNossaCatalogSnapshot([])).toThrow('nossa_catalog_snapshot_invalid');
	expect(() => createNossaCatalogSnapshot(rows, 0)).toThrow('nossa_catalog_snapshot_invalid');
});
