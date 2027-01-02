import { expect, test } from 'bun:test';
import type { IofnMeasure } from '../../contracts/src/iofn';
import { compareIofnReal, iofnPreviousDay } from './iofn-daily-snapshot';

test('tren mengikuti Real yang ditampilkan, dengan segmen yang sama dan tiket yang dinilai', () => {
	const rows: IofnMeasure[] = [
		{ pi: 3, real: null, status: 'by_segment', segments: [
			{ segment: 'regular', real: 95, status: 'below_target', comply: 95, notComply: 5, waiting: 0, invalidDates: 0 },
			{ segment: 'gold', real: 100, status: 'achieved', comply: 1, notComply: 0, waiting: 0, invalidDates: 0 }
		] },
		{ pi: 7, real: 100, status: 'achieved', comply: 0, notComply: 0 },
		{ pi: 11, real: 90.001, status: 'below_target', comply: 9, notComply: 1 },
		{ pi: 13, real: 100, status: 'achieved', comply: 2, notComply: 0 }
	];
	const prior = { '3:regular': 96, '3:gold': 99, '7': 95, '11': 90, '13': 50 };
	expect(compareIofnReal(rows, prior, true, true)).toEqual({ '3:regular': 'down', '3:gold': 'up', '11': 'same', '13': 'up' });
	expect(compareIofnReal(rows, prior, false, false)).toEqual({ '3:regular': 'down', '3:gold': 'up', '11': 'same' });
	// Gold naik, tetapi Real gabungan turun karena jumlah tiket Reguler lebih besar.
	expect(compareIofnReal(rows, { ...prior, '3': 96 }, true, true)['3']).toBe('down');
});

test('tanggal snapshot kemarin berpindah pada tengah malam WIB', () => {
	expect(iofnPreviousDay(new Date('2027-01-01T16:59:59Z'))).toBe('2026-12-31');
	expect(iofnPreviousDay(new Date('2027-01-01T17:00:00Z'))).toBe('2027-01-01');
});
