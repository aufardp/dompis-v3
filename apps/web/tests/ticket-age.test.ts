import { describe, expect, test } from 'bun:test';
import { formatTicketAge } from '../src/lib/components/ticket-management/ticket-age';

describe('formatTicketAge', () => {
	test('freezes closed ticket age at resolvedAt', () => {
		expect(formatTicketAge(
			'2026-12-01T00:00:00.000Z',
			'closed',
			'2026-12-02T03:00:00.000Z',
			Date.parse('2026-12-09T00:00:00.000Z')
		)).toBe('1 hari 3 jam');
	});

	test('shows unavailable age for a closed ticket without resolvedAt', () => {
		expect(formatTicketAge(
			'2026-12-01T00:00:00.000Z',
			'closed',
			null,
			Date.parse('2026-12-09T00:00:00.000Z')
		)).toBe('Usia belum tersedia');
	});

	test('shows unavailable age for a closed ticket without either date', () => {
		expect(formatTicketAge(
			null,
			'closed',
			null,
			Date.parse('2026-12-09T00:00:00.000Z')
		)).toBe('Usia belum tersedia');
	});

	test('shows unavailable age for a closed ticket without reportedAt', () => {
		expect(formatTicketAge(
			null,
			'closed',
			'2026-12-02T03:00:00.000Z',
			Date.parse('2026-12-09T00:00:00.000Z')
		)).toBe('Usia belum tersedia');
	});

	test('keeps open ticket age running through now', () => {
		expect(formatTicketAge(
			'2026-12-01T00:00:00.000Z',
			'open',
			'2026-12-02T03:00:00.000Z',
			Date.parse('2026-12-02T04:00:00.000Z')
		)).toBe('1 hari 4 jam');
	});
});
