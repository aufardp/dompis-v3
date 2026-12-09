import { expect, test } from 'bun:test';
import { ticketComplianceLabel } from '../src/lib/components/ticket-management/ticket-compliance-label';

test('displays compliance result values in English and preserves the unevaluated label', () => {
	expect(ticketComplianceLabel('comply')).toBe('comply');
	expect(ticketComplianceLabel('not_comply')).toBe('not comply');
	expect(ticketComplianceLabel(null)).toBe('Belum dinilai');
});
