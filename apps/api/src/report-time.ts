import { getJakartaDayBounds } from './ticket-time';

export interface SemestaWindow {
	readonly fromDate: string;
	readonly toDate: string;
	readonly from: Date;
	readonly before: Date;
}

export type SemestaPeriod = '30d' | '90d' | 'ytd' | 'all' | 'custom';

export interface ResolvedSemestaWindow {
	readonly period: SemestaPeriod;
	readonly fromDate: string | null;
	readonly toDate: string | null;
	readonly from: Date | null;
	readonly before: Date | null;
	readonly granularity: 'day' | 'month';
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

/** Resolves an inclusive Jakarta date range for ticket rows without the 31-day analytics-window cap. */
export function resolveSemestaDateRange(dateFrom: string, dateTo: string): SemestaWindow {
	const start = parseJakartaDate(dateFrom);
	const end = parseJakartaDate(dateTo);
	if (end.before <= start.from) throw new Error('report_date_range_invalid');
	return { fromDate: start.label, toDate: end.label, from: start.from, before: end.before };
}

/** Resolves Semesta presets to half-open Jakarta dates; null bounds mean all historical rows. */
export function resolveSemestaWindow(
	periodInput: SemestaPeriod | undefined,
	dateFrom: string | undefined,
	dateTo: string | undefined,
	now: Date = new Date()
): ResolvedSemestaWindow {
	let period = periodInput ?? (dateFrom || dateTo ? 'custom' : '30d');
	if (period === 'custom' || dateFrom !== undefined || dateTo !== undefined) {
		if ((dateFrom === undefined) !== (dateTo === undefined) || !dateFrom || !dateTo) {
			throw new Error('report_date_range_incomplete');
		}
		if (periodInput && periodInput !== 'custom') throw new Error('report_period_and_dates_conflict');
		period = 'custom';
		const start = parseJakartaDate(dateFrom);
		const end = parseJakartaDate(dateTo);
		if (end.before <= start.from) throw new Error('report_date_range_invalid');
		const rangeDays = (end.before.getTime() - start.from.getTime()) / DAY_MILLISECONDS;
		return { period, fromDate: start.label, toDate: end.label, from: start.from, before: end.before, granularity: rangeDays <= 31 ? 'day' : 'month' };
	}
	if (!Number.isFinite(now.getTime())) throw new Error('report_date_invalid');
	if (period === 'all') return { period, fromDate: null, toDate: null, from: null, before: null, granularity: 'month' };
	const today = getJakartaDayBounds(now);
	const toDate = formatJakartaDate(now);
	let fromDate: string;
	if (period === 'ytd') {
		fromDate = `${toDate.slice(0, 4)}-01-01`;
	} else {
		const days = period === '90d' ? 90 : 30;
		fromDate = formatJakartaDate(new Date(today.from.getTime() - (days - 1) * DAY_MILLISECONDS));
		period = days === 90 ? '90d' : '30d';
	}
	const start = parseJakartaDate(fromDate);
	const end = parseJakartaDate(toDate);
	return { period, fromDate, toDate, from: start.from, before: end.before, granularity: period === '30d' ? 'day' : 'month' };
}
