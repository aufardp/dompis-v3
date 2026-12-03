import { getJakartaDayBounds } from './ticket-time';

export interface SemestaWindow {
	readonly fromDate: string;
	readonly toDate: string;
	readonly from: Date;
	readonly before: Date;
}

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;

function formatJakartaDate(instant: Date): string {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
	}).formatToParts(instant);
	const value = (type: 'year' | 'month' | 'day') => parts.find((part) => part.type === type)?.value;
	const year = value('year');
	const month = value('month');
	const day = value('day');
	if (!year || !month || !day) throw new Error('report_date_invalid');
	return `${year}-${month}-${day}`;
}

function parseJakartaDate(value: string): { readonly label: string; readonly from: Date; readonly before: Date } {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('report_date_invalid');
	const [year, month, day] = value.split('-').map(Number);
	const validation = new Date(Date.UTC(year!, month! - 1, day!));
	if (validation.toISOString().slice(0, 10) !== value) throw new Error('report_date_invalid');
	const bounds = getJakartaDayBounds(new Date(`${value}T12:00:00.000Z`));
	return { label: value, ...bounds };
}

export function createSemestaWindow(
	dateFrom: string | undefined,
	dateTo: string | undefined,
	now: Date = new Date()
): SemestaWindow {
	if ((dateFrom === undefined) !== (dateTo === undefined)) throw new Error('report_date_range_incomplete');
	let start: ReturnType<typeof parseJakartaDate>;
	let end: ReturnType<typeof parseJakartaDate>;
	if (dateFrom && dateTo) {
		start = parseJakartaDate(dateFrom);
		end = parseJakartaDate(dateTo);
	} else {
		if (!Number.isFinite(now.getTime())) throw new Error('report_date_invalid');
		const today = getJakartaDayBounds(now);
		const from = new Date(today.from.getTime() - 29 * DAY_MILLISECONDS);
		const fromDate = formatJakartaDate(from);
		const toDate = formatJakartaDate(now);
		start = parseJakartaDate(fromDate);
		end = parseJakartaDate(toDate);
	}
	const days = (end.before.getTime() - start.from.getTime()) / DAY_MILLISECONDS;
	if (days < 1 || days > 31) throw new Error('report_date_range_invalid');
	return { fromDate: start.label, toDate: end.label, from: start.from, before: end.before };
}
