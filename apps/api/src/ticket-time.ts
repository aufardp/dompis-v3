const JAKARTA_TIME_ZONE = 'Asia/Jakarta';
const JAKARTA_OFFSET_MILLISECONDS = 7 * 60 * 60 * 1000;

export interface JakartaDayBounds {
	readonly from: Date;
	readonly before: Date;
}

/** Returns UTC bounds for the WIB calendar day containing the supplied instant. */
export function getJakartaDayBounds(instant: Date): JakartaDayBounds {
	if (!Number.isFinite(instant.getTime())) throw new Error('ticket_day_instant_invalid');
	const dateParts = new Intl.DateTimeFormat('en-CA', {
		timeZone: JAKARTA_TIME_ZONE,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(instant);
	const partValue = (type: 'year' | 'month' | 'day') => dateParts.find((part) => part.type === type)?.value;
	const year = Number(partValue('year'));
	const month = Number(partValue('month'));
	const day = Number(partValue('day'));
	if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
		throw new Error('ticket_day_instant_invalid');
	}
	const from = new Date(Date.UTC(year, month - 1, day) - JAKARTA_OFFSET_MILLISECONDS);
	return { from, before: new Date(from.getTime() + 24 * 60 * 60 * 1000) };
}
