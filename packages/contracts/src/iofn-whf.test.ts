import { expect, test } from 'bun:test';
import { defaultIofnTargets, iofnComparableReal, summarizeIofnPi3 } from './iofn';
import { assessIofnWhf, emptyWhfSegment, type WhfCounts } from './iofn-whf';

const counts: WhfCounts = {
	repeat: { eligibleTickets: 5, gaulServices: 2, lapulServices: 1, closedTickets: 1, missingServiceNo: 0, missingClosure: 0 },
	segments: [], repeatLimited: false, limited: false
};

test('Assurance Guarantee menunggu penyebut dan menampilkan rasio setelah tersedia', () => {
	const target = defaultIofnTargets[0]!;
	for (const closedTickets of [0, 1]) {
		expect(assessIofnWhf(target, { ...counts, repeat: { ...counts.repeat, closedTickets } })).toMatchObject({
			real: null, status: 'waiting_data', repeat: { gaulServices: 2, closedTickets }
		});
	}
	expect(assessIofnWhf(target, { ...counts, repeat: { ...counts.repeat, closedTickets: 2 } }).real).toBe(0);
	expect(assessIofnWhf(target, { ...counts, repeat: { ...counts.repeat, closedTickets: 4 } }).real).toBe(50);
	expect(assessIofnWhf(target, { ...counts, repeatLimited: true })).toEqual({ pi: 1, real: null, status: 'calculation_limited' });
});

test('Assurance Guarantee mencapai 100% hanya ketika populasi kosong', () => {
	const target = defaultIofnTargets[0]!;
	const repeat = { eligibleTickets: 0, closedTickets: 0, gaulServices: 0, lapulServices: 0, missingServiceNo: 0, missingClosure: 0 };
	expect(assessIofnWhf(target, { ...counts, repeat })).toMatchObject({ real: 100, status: 'achieved' });
	expect(assessIofnWhf(target, { ...counts, repeat: { ...repeat, eligibleTickets: 1 } }))
		.toMatchObject({ real: null, status: 'waiting_data' });
});

test('Batas Repeat Faults dan TTR hanya memengaruhi indikator masing-masing', () => {
	const repeatTarget = defaultIofnTargets[0]!;
	const ttrTarget = defaultIofnTargets[2]!;
	const sample: WhfCounts = {
		...counts, repeat: { ...counts.repeat, closedTickets: 4 },
		segments: [{ segment: 'regular', comply: 3, notComply: 1, waiting: 0, invalidDates: 0 }]
	};
	expect(assessIofnWhf(repeatTarget, { ...sample, repeatLimited: true }).status).toBe('calculation_limited');
	expect(assessIofnWhf(ttrTarget, { ...sample, repeatLimited: true }).real).toBe(75);
	expect(assessIofnWhf(repeatTarget, { ...sample, ttrLimited: true }).real).toBe(50);
	expect(assessIofnWhf(ttrTarget, { ...sample, ttrLimited: true }).status).toBe('calculation_limited');
});

test('TTR WHF menghitung per tipe, menunda tiket Open, dan memakai batas bawah target', () => {
	const target = defaultIofnTargets[2]!;
	const regular = { segment: 'regular', comply: 197, notComply: 3, waiting: 50, invalidDates: 2 } as const;
	const gold = { segment: 'gold', comply: 0, notComply: 0, waiting: 3, invalidDates: 0 } as const;
	const result = assessIofnWhf(target, { ...counts, segments: [regular, gold] });
	expect(result).toMatchObject({ real: null, status: 'by_segment', segments: [
		{ segment: 'regular', real: 98.5, status: 'achieved', waiting: 50 },
		{ segment: 'gold', real: null, status: 'waiting_assessment' }
	] });
	expect(assessIofnWhf(target, { ...counts, segments: [{ ...regular, comply: 200, notComply: 0 }] }))
		.toMatchObject({ real: 100, status: 'achieved' });
	expect(assessIofnWhf(target, counts)).toMatchObject({ real: 100, status: 'achieved', segments: [] });
	expect(emptyWhfSegment(result, 'gold')).toBe(false);
	expect(emptyWhfSegment(result, 'silver')).toBe(true);
	expect(emptyWhfSegment(assessIofnWhf(target, { ...counts, limited: true }), 'silver')).toBe(false);
});

test('Ringkasan PI 3 dan pembanding tren memakai total tiket yang sudah dinilai', () => {
	const target = defaultIofnTargets[2]!;
	const regular = { segment: 'regular', comply: 90, notComply: 10, waiting: 12, invalidDates: 1 } as const;
	const gold = { segment: 'gold', comply: 5, notComply: 5, waiting: 3, invalidDates: 0 } as const;
	const measure = assessIofnWhf(target, { ...counts, segments: [regular, gold] });
	const real = 95 * 100 / 110;
	expect(summarizeIofnPi3(measure, target.lower)).toMatchObject({ real, status: 'below_target', comply: 95, notComply: 15 });
	expect(iofnComparableReal(measure)).toEqual([['3:regular', 90], ['3:gold', 50], ['3', real]]);
	const pending = assessIofnWhf(target, { ...counts, segments: [{ ...gold, comply: 0, notComply: 0 }] });
	expect(summarizeIofnPi3(pending, target.lower)).toMatchObject({ real: null, status: 'waiting_assessment' });
	expect(iofnComparableReal(pending)).toEqual([]);
	const empty = assessIofnWhf(target, counts);
	expect(summarizeIofnPi3(empty, target.lower)).toMatchObject({ real: 100, status: 'achieved' });
	expect(iofnComparableReal(empty)).toEqual([]);
});
