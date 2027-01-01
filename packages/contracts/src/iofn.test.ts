import { expect, test } from 'bun:test';
import { iofnCatalog, defaultIofnTargets, normalizeIofnTargets, assessIofn, parseIofnPercent } from './iofn';

test('katalog IOFN memiliki 24 PI dan target pilot yang disetujui', () => {
	expect(iofnCatalog.map(({ pi }) => pi)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
	expect(iofnCatalog.filter(({ metric }) => metric).map(({ pi, lower }) => [pi, lower]))
		.toEqual([[12, 7300], [13, 9100], [14, 8200], [15, 9100], [16, 9100]]);
	expect(normalizeIofnTargets(defaultIofnTargets)).toEqual(defaultIofnTargets);
	expect(normalizeIofnTargets(defaultIofnTargets.map((target) => ({ ...target, pi: 1 })))).toBeNull();
	expect(normalizeIofnTargets(defaultIofnTargets.map((target) => target.pi === 3 ? { ...target, upper: null } : target))).toBeNull();
});

test('capaian membandingkan rasio asli dan menerima hasil di atas rentang', () => {
	expect(assessIofn(0, 0, 9980)).toEqual({ real: 100, status: 'achieved' });
	expect(assessIofn(197, 3, 9850)).toEqual({ real: 98.5, status: 'achieved' });
	expect(assessIofn(999, 1, 9850)).toEqual({ real: 99.9, status: 'achieved' });
	expect(assessIofn(90799, 9201, 9080)).toEqual({ real: 90.799, status: 'below_target' });
	expect(parseIofnPercent('91,71')).toBe(9171);
	expect(parseIofnPercent('100,01')).toBeNull();
	expect(parseIofnPercent('90.123')).toBeNull();
});
