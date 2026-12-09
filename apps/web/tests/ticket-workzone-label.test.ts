import { expect, test } from 'bun:test';
import { ticketWorkzoneServiceAreaLabel } from '../src/lib/components/ticket-management/ticket-workzone-label';

test('uses the service area name as the secondary workzone label', () => {
	expect(ticketWorkzoneServiceAreaLabel('Service Area Jakarta Selatan')).toBe('Service Area Jakarta Selatan');
});

test('shows a placeholder when service area name is missing', () => {
	expect(ticketWorkzoneServiceAreaLabel('  ')).toBe('—');
});
