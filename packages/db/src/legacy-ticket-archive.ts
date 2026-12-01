import { createHash } from 'node:crypto';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';

type LegacyTicketArchiveField = (typeof legacyTicketArchiveFields)[number];
type LegacyTicketArchiveFieldKind = LegacyTicketArchiveField[1];
type LegacyTicketArchiveValue = string | number | null;
type LegacyTicketArchivePayload = Record<LegacyTicketArchiveField[0], LegacyTicketArchiveValue>;

const archiveDatePatterns = {
	date: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
	datetime: /^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{6})?$/,
	datetime_microseconds: /^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}$/,
	timestamp: /^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{6})?$/
};

function isArchiveValue(value: unknown, kind: LegacyTicketArchiveFieldKind): value is string | number {
	if (kind === 'integer' || kind === 'tinyint') {
		const limit = kind === 'integer' ? 2147483648 : 128;
		return typeof value === 'number' && Number.isInteger(value) && value >= -limit && value < limit;
	}

	if (typeof value !== 'string' || value.includes('\0') || /[\uD800-\uDFFF]/u.test(value)) return false;
	if (kind === 'text') return true;
	// Validate storage shape only. Historical calendar anomalies belong in the archive.
	const match = archiveDatePatterns[kind].exec(value);
	return match?.[0] === value;
}

/** Encode one ticket row read with temporal values as strings and TIMESTAMP in UTC. */
export function encodeLegacyTicketArchive(row: Readonly<Record<string, unknown>>) {
	if (Object.keys(row).length !== legacyTicketArchiveFields.length) {
		throw new Error('legacy_ticket_archive_field_count');
	}

	const fieldValues: Array<[LegacyTicketArchiveField[0], LegacyTicketArchiveValue]> = [];
	for (const [field, kind, nullable] of legacyTicketArchiveFields) {
		if (!Object.prototype.propertyIsEnumerable.call(row, field)) {
			throw new Error(`legacy_ticket_archive_missing_field:${field}`);
		}

		const value = row[field];
		if (!(value === null ? nullable : isArchiveValue(value, kind))) {
			throw new Error(`legacy_ticket_archive_invalid_value:${field}`);
		}
		fieldValues.push([field, value as LegacyTicketArchiveValue]);
	}

	return {
		payload: Object.fromEntries(fieldValues) as LegacyTicketArchivePayload,
		checksum: createHash('sha256').update(JSON.stringify(fieldValues), 'utf8').digest('hex')
	};
}
