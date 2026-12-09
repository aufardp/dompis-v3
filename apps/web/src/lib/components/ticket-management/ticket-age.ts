import { ticketAgeMilliseconds } from '#lib/ticket-age.js';

export function formatTicketAge(
	reportedAt: string | null,
	lifecycle: string,
	resolvedAt: string | null,
	nowMilliseconds = Date.now()
): string {
	if (lifecycle === 'closed' && (!reportedAt || !resolvedAt)) return 'Usia belum tersedia';
	if (!reportedAt) return 'Tanggal laporan belum tersedia';
	const ageMilliseconds = ticketAgeMilliseconds(reportedAt, lifecycle, resolvedAt, nowMilliseconds);
	if (ageMilliseconds === null) return 'Usia belum tersedia';
	const totalHours = Math.floor(ageMilliseconds / 3_600_000);
	const days = Math.floor(totalHours / 24);
	const remainingHours = totalHours % 24;
	return days > 0 ? `${days} hari ${remainingHours} jam` : `${totalHours} jam`;
}
