import type { TopicPhase } from '@dompis/contracts';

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
		const message = response.status === 409 ? 'Topik sudah berubah. Muat versi terbaru untuk melanjutkan.'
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
