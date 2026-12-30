import { expect, test } from 'bun:test';
import { normalizeTselCnopRules } from './tsel-cnop-eligibility';

test('normalizes literal terms, keeps disabled rules, and accepts an empty list', () => {
	expect(normalizeTselCnopRules([{ term: ' Double_\tTicket ', enabled: true }, { term: 'power', enabled: false }]))
		.toEqual([{ term: 'DOUBLE TICKET', enabled: true }, { term: 'POWER', enabled: false }]);
	expect(normalizeTselCnopRules([])).toEqual([]);
});

test('rejects duplicate, invalid, and oversized terms', () => {
	expect(normalizeTselCnopRules([{ term: 'A-B', enabled: true }, { term: 'a_b', enabled: false }])).toBeNull();
	for (const term of ['[POWER]', 'P.*', ' ', '_-', 'A'.repeat(65)]) {
		expect(normalizeTselCnopRules([{ term, enabled: true }])).toBeNull();
	}
	expect(normalizeTselCnopRules(Array.from({ length: 33 }, (_, index) => ({ term: String(index), enabled: true })))).toBeNull();
});
