import { expect, test } from 'bun:test';
import { ticketComplianceLabel } from '../src/lib/components/ticket-management/ticket-compliance-label';

test('displays compliance result values in English and preserves the unevaluated label', () => {
	expect(ticketComplianceLabel('comply')).toBe('Comply');
	expect(ticketComplianceLabel('not_comply')).toBe('Not Comply');
	expect(ticketComplianceLabel(null)).toBe('Belum dinilai');
});
