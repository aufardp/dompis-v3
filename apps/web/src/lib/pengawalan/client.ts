import type { TopicPhase } from '@dompis/contracts';

export const cnopRulesChangedMessage = 'Aturan Exclude sudah berubah. Muat data terbaru.';

export const phaseLabels: Record<TopicPhase, string> = {
	active: 'Sedang berlangsung', upcoming: 'Akan datang', ended: 'Sudah berakhir'
};

export function topicDate(date: string): string {
	return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

export async function pengawalanRequest<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
	if (!response.ok) {
		const body = await response.json().catch(() => ({})) as { error?: string };
		const message = body.error === 'cnop_rules_changed' ? cnopRulesChangedMessage
			: body.error === 'iofn_revision_changed' ? 'Data atau target IOFN telah berubah. Muat versi terbaru untuk melanjutkan.'
			: body.error === 'iofn_busy' ? 'Permintaan IOFN sedang dibatasi. Coba lagi sebentar.'
			: body.error === 'iofn_unavailable' ? 'Data IOFN belum dapat dimuat. Coba lagi.'
			: body.error === 'invalid_iofn_targets' ? 'Periksa nilai target dan bulan efektif.'
			: body.error === 'invalid_iofn_filters' ? 'Periksa bulan laporan dan wilayah.'
			: body.error === 'invalid_cnop_rules' ? 'Periksa penanda dan konfirmasi daftar tanpa penanda aktif.'
			: body.error === 'reauthentication_required' ? 'Konfirmasi kata sandi tidak berhasil.'
			: body.error === 'cnop_rules_busy' ? 'Terlalu banyak permintaan. Coba lagi sebentar.'
			: body.error === 'cnop_rules_unavailable' ? 'Konfigurasi Exclude belum tersedia.'
			: response.status === 409 ? 'Topik sudah berubah. Muat versi terbaru untuk melanjutkan.'
			: response.status === 401 ? 'Sesi berakhir. Masuk kembali ke DOMPIS.'
			: response.status === 403 ? 'Akses Pengawalan tidak tersedia untuk akun ini.'
			: response.status === 404 ? 'Topik tidak tersedia.'
			: body.error === 'invalid_area' ? 'Pilih area yang aktif.'
			: response.status === 400 ? 'Periksa tanggal, area, dan tautan tujuan yang diizinkan.'
			: 'Pengawalan belum dapat dimuat. Coba lagi.';
		throw new Error(message);
	}
	return response.json() as Promise<T>;
}
