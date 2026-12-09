import { expect, test } from 'bun:test';
import {
	applyTicketManagementView,
	readTicketManagementView,
	ticketManagementTabCount
} from '../src/lib/components/ticket-management/ticket-management-view';

test('Close selects tickets resolved today and preserves unrelated filters in the URL', () => {
	const parameters = new URLSearchParams({
		population: 'current', kpiSeg: 'b2b', needsValidation: 'true', search: 'INC-42', status: 'BACKEND',
		bucket: 'kpi_customer', areaId: 'area-1', regionId: 'region-1', branchId: 'branch-1',
		serviceAreaId: 'service-area-1', workzoneId: 'workzone-1'
	});

	const closeParameters = applyTicketManagementView(parameters, 'close');

	expect(closeParameters.get('population')).toBe('closed_today');
	expect(closeParameters.get('lifecycle')).toBe('closed');
	expect(closeParameters.has('kpiSeg')).toBe(false);
	expect(closeParameters.has('needsValidation')).toBe(false);
	expect(closeParameters.get('search')).toBe('INC-42');
	expect(closeParameters.get('status')).toBe('BACKEND');
	expect(closeParameters.get('bucket')).toBe('kpi_customer');
	for (const [key, value] of Object.entries({
		areaId: 'area-1', regionId: 'region-1', branchId: 'branch-1',
		serviceAreaId: 'service-area-1', workzoneId: 'workzone-1'
	})) expect(closeParameters.get(key)).toBe(value);
	expect(readTicketManagementView(new URLSearchParams(closeParameters.toString()))).toBe('close');
});

test('switching from Close to Validasi selects open tickets and retains other filters', () => {
	const parameters = new URLSearchParams({
		population: 'all', lifecycle: 'closed', search: 'INC-42', status: 'CLOSED'
	});

	const validationParameters = applyTicketManagementView(parameters, 'validation');

	expect(validationParameters.get('lifecycle')).toBe('open');
	expect(validationParameters.get('population')).toBe('open');
	expect(validationParameters.get('needsValidation')).toBe('true');
	expect(validationParameters.has('kpiSeg')).toBe(false);
	expect(validationParameters.get('search')).toBe('INC-42');
	expect(validationParameters.get('status')).toBe('CLOSED');
	expect(readTicketManagementView(validationParameters)).toBe('validation');
});

test('Semua, B2C, and B2B always use the open population', () => {
	const original = new URLSearchParams({ population: 'all', lifecycle: 'closed', search: 'INC-42' });
	for (const view of ['all', 'b2c', 'b2b'] as const) {
		const parameters = applyTicketManagementView(original, view);
		expect(parameters.get('population')).toBe('open');
		expect(parameters.get('lifecycle')).toBe('open');
		expect(readTicketManagementView(new URLSearchParams(parameters.toString()))).toBe(view);
	}
});

test('Close displays its separate count instead of the active population total', () => {
	const overview = {
		total: 4,
		kpiSeg: { b2c: 1, b2b: 1 },
		needsValidation: 1
	};

	expect(ticketManagementTabCount('close', overview, 1)).toBe(1);
	expect(ticketManagementTabCount('all', overview)).toBe(4);
	expect(ticketManagementTabCount('b2b', overview)).toBe(1);
	expect(ticketManagementTabCount('validation', overview)).toBe(1);
});
