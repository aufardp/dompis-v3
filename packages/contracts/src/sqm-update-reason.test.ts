import { describe, expect, test } from 'bun:test';
import {
	formatSqmUpdateReason,
	SQM_UPDATE_NOTE_MAX_LENGTH,
	SQM_UPDATE_NOTE_MIN_LENGTH,
	SQM_UPDATE_REASON_MAX_LENGTH,
	SQM_UPDATE_REASON_OPTIONS
} from './sqm-update-reason';

describe('SQM Update reason', () => {
	test('matches the approved v2 reason choices', () => {
		expect(SQM_UPDATE_REASON_OPTIONS.map(({ code }) => code)).toEqual([
			'CABUT', 'ISOLIR', 'ALAMAT_TIDAK_DITEMUKAN', 'PELANGGAN_TIDAK_MAU_DIKUNJUNGI', 'LOKASI_KOSONG', 'ONT_DIMATIKAN'
		]);
	});

	test('stores the selected code and trimmed free text in the v2 format', () => {
		expect(formatSqmUpdateReason('ISOLIR', '  pelanggan meminta isolir  ')).toBe('[ISOLIR] pelanggan meminta isolir');
	});

	test('enforces code and free text length while staying within the storage limit', () => {
		expect(SQM_UPDATE_NOTE_MIN_LENGTH).toBe(10);
		expect(SQM_UPDATE_NOTE_MAX_LENGTH).toBe(255);
		expect(formatSqmUpdateReason('NOT_A_REASON', 'a'.repeat(20))).toBeNull();
		expect(formatSqmUpdateReason('CABUT', 'a'.repeat(9))).toBeNull();
		expect(formatSqmUpdateReason('CABUT', 'a'.repeat(256))).toBeNull();
		expect(formatSqmUpdateReason('PELANGGAN_TIDAK_MAU_DIKUNJUNGI', 'a'.repeat(255))?.length).toBeLessThanOrEqual(SQM_UPDATE_REASON_MAX_LENGTH);
	});
});
