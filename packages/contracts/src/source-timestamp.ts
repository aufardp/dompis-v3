export type SourceTimestampError =
	| 'not_string'
	| 'blank'
	| 'invalid_format'
	| 'invalid_calendar_date'
	| 'invalid_time'
	| 'invalid_offset'
	| 'out_of_range';

export type SourceTimestampResult =
	| {
		readonly ok: true;
		readonly utcTimestamp: string;
		readonly timezoneMode: 'explicit' | 'wib_default';
	}
	| { readonly ok: false; readonly reason: SourceTimestampError };

const sourceTimestampPattern = /^(?<year>[0-9]{4})-(?<month>[0-9]{2})-(?<day>[0-9]{2})[T ](?<hour>[0-9]{2}):(?<minute>[0-9]{2}):(?<second>[0-9]{2})(?:\.(?<fraction>[0-9]{1,6}))?(?<timezone>Z|[+-][0-9]{2}:[0-9]{2})?$/;
const wibTimezoneOffsetMinutes = 7 * 60;

function isLeapYear(year: number): boolean {
	return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/** Parse a source timestamp to a UTC ISO string; offsetless values use the owner-approved WIB default. */
export function parseSourceTimestamp(value: unknown): SourceTimestampResult {
	if (typeof value !== 'string') return { ok: false, reason: 'not_string' };
	const trimmedValue = value.trim();
	if (trimmedValue.length === 0) return { ok: false, reason: 'blank' };

	const match = sourceTimestampPattern.exec(trimmedValue);
	const groups = match?.groups;
	if (!groups) return { ok: false, reason: 'invalid_format' };

	const year = Number(groups.year);
	const month = Number(groups.month);
	const day = Number(groups.day);
	const hour = Number(groups.hour);
	const minute = Number(groups.minute);
	const second = Number(groups.second);
	const daysPerMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
	const daysInCurrentMonth = daysPerMonth[month - 1] ?? 0;
	if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInCurrentMonth) {
		return { ok: false, reason: 'invalid_calendar_date' };
	}
	if (hour > 23 || minute > 59 || second > 59) return { ok: false, reason: 'invalid_time' };

	const timezoneText = groups.timezone;
	let timezoneOffsetMinutes = wibTimezoneOffsetMinutes;
	let timezoneMode: 'explicit' | 'wib_default' = 'wib_default';
	if (timezoneText !== undefined) {
		timezoneMode = 'explicit';
		if (timezoneText === 'Z') {
			timezoneOffsetMinutes = 0;
		} else {
			const offsetHours = Number(timezoneText.slice(1, 3));
			const offsetMinutes = Number(timezoneText.slice(4, 6));
			if (offsetHours > 23 || offsetMinutes > 59) return { ok: false, reason: 'invalid_offset' };
			const offsetSign = timezoneText.startsWith('+') ? 1 : -1;
			timezoneOffsetMinutes = offsetSign * (offsetHours * 60 + offsetMinutes);
		}
	}

	const utcDate = new Date(0);
	utcDate.setUTCFullYear(year, month - 1, day);
	utcDate.setUTCHours(hour, minute, second, 0);
	utcDate.setTime(utcDate.getTime() - timezoneOffsetMinutes * 60_000);
	const utcYear = utcDate.getUTCFullYear();
	if (!Number.isFinite(utcDate.getTime()) || utcYear < 1 || utcYear > 9999) {
		return { ok: false, reason: 'out_of_range' };
	}

	const fractionalSeconds = (groups.fraction ?? '').padEnd(6, '0');
	return {
		ok: true,
		utcTimestamp: `${utcDate.toISOString().slice(0, 19)}.${fractionalSeconds}Z`,
		timezoneMode
	};
}
