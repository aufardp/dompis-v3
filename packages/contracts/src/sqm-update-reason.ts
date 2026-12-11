export const SQM_UPDATE_REASON_OPTIONS = [
	{ code: 'CABUT', label: 'Cabut' },
	{ code: 'ISOLIR', label: 'Isolir' },
	{ code: 'ALAMAT_TIDAK_DITEMUKAN', label: 'Alamat tidak ditemukan' },
	{ code: 'PELANGGAN_TIDAK_MAU_DIKUNJUNGI', label: 'Pelanggan tidak mau dikunjungi' },
	{ code: 'LOKASI_KOSONG', label: 'Lokasi kosong' },
	{ code: 'ONT_DIMATIKAN', label: 'ONT dimatikan' }
] as const;

export type SqmUpdateReasonCode = (typeof SQM_UPDATE_REASON_OPTIONS)[number]['code'];

export const SQM_UPDATE_NOTE_MIN_LENGTH = 10;
export const SQM_UPDATE_NOTE_MAX_LENGTH = 255;
export const SQM_UPDATE_REASON_MAX_LENGTH = 300;

export function isSqmUpdateReasonCode(value: unknown): value is SqmUpdateReasonCode {
	return typeof value === 'string' && SQM_UPDATE_REASON_OPTIONS.some((option) => option.code === value);
}

/** Keep the v2 storage contract: `[CODE] free text note`. */
export function formatSqmUpdateReason(code: unknown, note: unknown): string | null {
	if (!isSqmUpdateReasonCode(code) || typeof note !== 'string') return null;
	const normalizedNote = note.trim();
	if (normalizedNote.length < SQM_UPDATE_NOTE_MIN_LENGTH || normalizedNote.length > SQM_UPDATE_NOTE_MAX_LENGTH) return null;
	const formatted = `[${code}] ${normalizedNote}`;
	return formatted.length <= SQM_UPDATE_REASON_MAX_LENGTH ? formatted : null;
}
