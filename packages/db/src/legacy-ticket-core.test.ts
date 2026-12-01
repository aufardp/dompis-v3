import { expect, test } from 'bun:test';
import { transformLegacyTicketCore } from './legacy-ticket-core';

const workzoneId = '00000000-0000-7000-8000-000000000001';
const workzoneIds = new Map([['EXACT', workzoneId]]);
const source = {
	incident: ' test-42 ',
	status: 'CLOSED',
	reportedDateText: '29/11/2026 10:00:59',
	reportedDateUtcCompanion: '2026-11-29 03:00:00',
	resolvedDateUtc: '2026-11-29 04:00:00',
	closedDateUtc: '2026-11-29 04:02:00',
	sourceWorkzone: ' exact '
};

function transformedFields(overrides: Partial<Parameters<typeof transformLegacyTicketCore>[0]> = {}) {
	const result = transformLegacyTicketCore({ ...source, ...overrides }, workzoneIds);
	if (result.disposition !== 'candidate') throw new Error('synthetic_candidate_expected');
	return result.fields;
}

test('uses the verified UTC companion and keeps closure and resolution distinct', () => {
	expect(transformedFields()).toEqual({
		incident: 'TEST-42', status: 'CLOSED', lifecycle: 'closed',
		reportedAt: '2026-11-29T03:00:00.000Z',
		resolvedAt: '2026-11-29T04:00:00.000Z',
		closedAt: '2026-11-29T04:02:00.000Z',
		sourceWorkzone: ' exact ', workzoneId, qualityFlags: []
	});
});

test('preserves six-digit source timestamp precision in core projections', () => {
	const fields = transformedFields({
		reportedDateUtcCompanion: '2026-11-29 03:00:00.123456',
		resolvedDateUtc: '2026-11-29 04:00:00.234567',
		closedDateUtc: '2026-11-29 04:02:00.345678'
	});
	expect(fields.reportedAt).toBe('2026-11-29T03:00:00.123456Z');
	expect(fields.resolvedAt).toBe('2026-11-29T04:00:00.234567Z');
	expect(fields.closedAt).toBe('2026-11-29T04:02:00.345678Z');
});

test('quarantines an invalid incident and preserves the caller input', () => {
	const invalid = { ...source, incident: 'TEST/42' };
	expect(transformLegacyTicketCore(invalid, workzoneIds)).toEqual({
		disposition: 'quarantined', incidentError: 'invalid_characters'
	});
	expect(invalid.incident).toBe('TEST/42');
});

test('never uses unresolved geography, missing status, or resolution as a closure fallback', () => {
	const noClosure = transformedFields({ closedDateUtc: null, sourceWorkzone: 'EXAC' });
	expect(noClosure.closedAt).toBeNull();
	expect(noClosure.workzoneId).toBeNull();
	expect(noClosure.qualityFlags).toEqual(['closed_without_closed_at', 'unmapped_workzone']);
	const noStatus = transformedFields({ status: null, sourceWorkzone: null });
	expect(noStatus.status).toBe('UNKNOWN');
	expect(noStatus.lifecycle).toBe('unknown');
	expect(noStatus.qualityFlags).toEqual(['unknown_status', 'missing_workzone']);
	expect(transformedFields({ sourceWorkzone: null }).workzoneId).toBeNull();
});

test('preserves an independent historical close timestamp on an open ticket', () => {
	const fields = transformedFields({ status: 'BACKEND' });
	expect(fields.lifecycle).toBe('open');
	expect(fields.closedAt).toBe('2026-11-29T04:02:00.000Z');
	expect(fields.qualityFlags).toEqual(['open_with_legacy_closed_at']);
	expect(source.closedDateUtc).toBe('2026-11-29 04:02:00');
});

test('separates missing from invalid time and flags negative durations', () => {
	expect(transformedFields({ reportedDateText: '', reportedDateUtcCompanion: null }).qualityFlags)
		.toEqual(['missing_reported_at']);
	for (const invalid of ['2026-02-29 00:00:00', '2026-11-29 24:00:00', '0000-00-00 00:00:00', '2026-11-29T03:00:00']) {
		const fields = transformedFields({ reportedDateUtcCompanion: invalid });
		expect(fields.reportedAt).toBeNull();
		expect(fields.qualityFlags).toEqual(['invalid_reported_at']);
	}
	expect(transformedFields({ reportedDateText: '' }).qualityFlags).toEqual(['invalid_reported_at']);
	const fields = transformedFields({ resolvedDateUtc: '2026-11-29 02:59:59', closedDateUtc: '0000-00-00 00:00:00' });
	expect(fields.resolvedAt).toBe('2026-11-29T02:59:59.000Z');
	expect(fields.qualityFlags).toEqual(['invalid_closed_at', 'closed_without_closed_at', 'resolved_before_reported']);
});
