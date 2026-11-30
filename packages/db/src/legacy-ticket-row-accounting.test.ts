import { expect, test } from 'bun:test';
import { validateLegacyTicketRowAccounting } from './legacy-ticket-row-accounting';

const balancedAccounting = {
	sourceRows: 10,
	archiveRows: 10,
	importedRows: 7,
	mergedRows: 1,
	quarantinedRows: 1,
	excludedRows: 1
};

test('accepts complete one-row-per-source disposition accounting', () => {
	expect(validateLegacyTicketRowAccounting(balancedAccounting)).toEqual({
		ok: true,
		dispositionRows: 10
	});
});

test('rejects source rows missing an archive record', () => {
	expect(validateLegacyTicketRowAccounting({
		...balancedAccounting,
		archiveRows: 9
	})).toEqual({
		ok: false,
		errors: ['archive_source_row_mismatch']
	});
});

test('rejects any source row without exactly one final disposition', () => {
	expect(validateLegacyTicketRowAccounting({
		...balancedAccounting,
		excludedRows: 0
	})).toEqual({
		ok: false,
		errors: ['disposition_row_mismatch']
	});
});

test('rejects negative, fractional, unsafe, and overflowing row counts', () => {
	expect(validateLegacyTicketRowAccounting({
		...balancedAccounting,
		quarantinedRows: -1
	})).toEqual({ ok: false, errors: ['invalid_row_count'] });
	expect(validateLegacyTicketRowAccounting({
		...balancedAccounting,
		excludedRows: 1.5
	})).toEqual({ ok: false, errors: ['invalid_row_count'] });
	expect(validateLegacyTicketRowAccounting({
		sourceRows: Number.MAX_SAFE_INTEGER + 1,
		archiveRows: Number.MAX_SAFE_INTEGER + 1,
		importedRows: Number.MAX_SAFE_INTEGER + 1,
		mergedRows: 0,
		quarantinedRows: 0,
		excludedRows: 0
	})).toEqual({ ok: false, errors: ['invalid_row_count'] });
	expect(validateLegacyTicketRowAccounting({
		sourceRows: Number.MAX_SAFE_INTEGER,
		archiveRows: Number.MAX_SAFE_INTEGER,
		importedRows: Number.MAX_SAFE_INTEGER,
		mergedRows: 1,
		quarantinedRows: 0,
		excludedRows: 0
	})).toEqual({ ok: false, errors: ['row_count_overflow'] });
});
