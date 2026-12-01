import { expect, test } from 'bun:test';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';
import { transformLegacyTicketBatch } from './legacy-ticket-batch-transform';

const workzoneId = '00000000-0000-7000-8000-000000000001';

function createSyntheticLegacyTicketRow(legacyTicketId: number, overrides: Record<string, unknown> = {}) {
	return {
		...Object.fromEntries(legacyTicketArchiveFields.map(([field]) => [field, null])),
		id_ticket: legacyTicketId,
		is_manual: 0,
		needs_validation: 0,
		incident: `INC${legacyTicketId}`,
		status: 'CLOSED',
		reported_date: '29/11/2026 10:00:00',
		reported_date_dt: '2026-11-29 03:00:00.000000',
		resolve_date: '2026-11-29 04:00:00',
		closed_at: '2026-11-29 04:02:00',
		workzone: 'WZ-1',
		...overrides
	};
}

test('validates archive shape, projects core fields and returns only sanitized batch counts', () => {
	const dryRunResult = transformLegacyTicketBatch({
		sourceRows: [
			createSyntheticLegacyTicketRow(101),
			createSyntheticLegacyTicketRow(103, { workzone: 'UNKNOWN-WORKZONE' })
		],
		lastCommittedLegacyTicketId: 100,
		workzoneIdsByNormalizedKey: new Map([['WZ-1', workzoneId]])
	});

	expect(dryRunResult).toEqual({
		ok: true,
		sourceRows: 2,
		archiveValidatedRows: 2,
		candidateRows: 2,
		invalidIncidentRows: 0,
		invalidIncidentErrorCounts: [],
		qualityFlagCounts: [{ flag: 'unmapped_workzone', count: 1 }],
		lastLegacyTicketId: 103
	});
	expect(JSON.stringify(dryRunResult)).not.toContain('INC101');
	expect(JSON.stringify(dryRunResult)).not.toContain('UNKNOWN-WORKZONE');
});

test('quarantines invalid normalized incidents in counts while preserving them in the source archive check', () => {
	const dryRunResult = transformLegacyTicketBatch({
		sourceRows: [createSyntheticLegacyTicketRow(201, { incident: 'INC/201' })],
		lastCommittedLegacyTicketId: 200,
		workzoneIdsByNormalizedKey: new Map()
	});

	expect(dryRunResult).toEqual({
		ok: true,
		sourceRows: 1,
		archiveValidatedRows: 1,
		candidateRows: 0,
		invalidIncidentRows: 1,
		invalidIncidentErrorCounts: [{ reason: 'invalid_characters', count: 1 }],
		qualityFlagCounts: [],
		lastLegacyTicketId: 201
	});
});

test('fails closed on unordered or checkpoint-replayed source rows', () => {
	const dryRunResult = transformLegacyTicketBatch({
		sourceRows: [
			createSyntheticLegacyTicketRow(301), createSyntheticLegacyTicketRow(303),
			createSyntheticLegacyTicketRow(302), createSyntheticLegacyTicketRow(300)
		],
		lastCommittedLegacyTicketId: 300,
		workzoneIdsByNormalizedKey: new Map()
	});

	expect(dryRunResult).toEqual({ ok: false, errors: ['source_row_after_checkpoint_invalid', 'source_row_order_invalid'] });
});

test('fails closed when an archive scalar is invalid and does not return the invalid field value', () => {
	const dryRunResult = transformLegacyTicketBatch({
		sourceRows: [createSyntheticLegacyTicketRow(401, { summary: 'private synthetic text\u0000' })],
		lastCommittedLegacyTicketId: 400,
		workzoneIdsByNormalizedKey: new Map()
	});

	expect(dryRunResult).toEqual({ ok: false, errors: ['legacy_archive_invalid'] });
	expect(JSON.stringify(dryRunResult)).not.toContain('private synthetic text');
});

test('rejects an unbounded source page before validating or retaining its rows', () => {
	const dryRunResult = transformLegacyTicketBatch({
		sourceRows: Array.from({ length: 501 }, (_, index) => createSyntheticLegacyTicketRow(index + 1)),
		lastCommittedLegacyTicketId: 0,
		workzoneIdsByNormalizedKey: new Map()
	});

	expect(dryRunResult).toEqual({ ok: false, errors: ['source_batch_size_exceeded'] });
});

test('interprets offsetless status and booking dates as WIB', () => {
	const result = transformLegacyTicketBatch({
		sourceRows: [createSyntheticLegacyTicketRow(501, {
			status_date: '2026-11-29 14:00:00', booking_date: '2026-11-29 13:00:00.0'
		})],
		lastCommittedLegacyTicketId: 500,
		workzoneIdsByNormalizedKey: new Map([['WZ-1', workzoneId]])
	});
	expect(result.ok && result.qualityFlagCounts).toEqual([]);
});
