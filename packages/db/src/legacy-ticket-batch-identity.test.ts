import { expect, test } from 'bun:test';
import { validateLegacyTicketBatchIdentity } from './legacy-ticket-batch-identity';

const ticketUuid = '01935f23-7c00-7000-8000-000000000001';

test('accepts one archive disposition for every source ID with UUIDv7 mappings', () => {
	expect(validateLegacyTicketBatchIdentity(
		[{ legacyTicketId: 10 }, { legacyTicketId: 11 }, { legacyTicketId: 12 }],
		[
			{ legacyTicketId: 10, disposition: 'imported', targetTicketId: ticketUuid, reasonCode: null },
			{ legacyTicketId: 11, disposition: 'merged', targetTicketId: ticketUuid, reasonCode: 'duplicate_incident' },
			{ legacyTicketId: 12, disposition: 'quarantined', targetTicketId: null, reasonCode: 'invalid_incident' }
		]
	)).toEqual({ ok: true, sourceRows: 3, archiveRows: 3 });
});

test('rejects missing, duplicate, and orphaned legacy IDs without exposing row values', () => {
	const validationResult = validateLegacyTicketBatchIdentity(
		[{ legacyTicketId: 20 }, { legacyTicketId: 20 }, { legacyTicketId: 21 }],
		[
			{ legacyTicketId: 20, disposition: 'imported', targetTicketId: ticketUuid, reasonCode: null },
			{ legacyTicketId: 20, disposition: 'imported', targetTicketId: ticketUuid, reasonCode: null },
			{ legacyTicketId: 22, disposition: 'excluded', targetTicketId: null, reasonCode: 'out_of_scope' }
		]
	);

	expect(validationResult).toEqual({
		ok: false,
		errors: ['archive_ticket_without_source', 'duplicate_archive_ticket_id', 'duplicate_source_ticket_id', 'source_ticket_without_archive']
	});
	if (!validationResult.ok) expect(JSON.stringify(validationResult)).not.toContain('legacyTicketId');
});

test('requires UUIDv7 mapping for ticket dispositions', () => {
	const validationResult = validateLegacyTicketBatchIdentity(
		[{ legacyTicketId: 30 }],
		[{ legacyTicketId: 30, disposition: 'imported', targetTicketId: '01935f23-7c00-4000-8000-000000000001', reasonCode: null }]
	);

	expect(validationResult).toEqual({ ok: false, errors: ['invalid_target_ticket_id'] });
});

test('enforces archive mapping and reason requirements for final dispositions', () => {
	const validationResult = validateLegacyTicketBatchIdentity(
		[{ legacyTicketId: 40 }, { legacyTicketId: 41 }, { legacyTicketId: 42 }],
		[
			{ legacyTicketId: 40, disposition: 'quarantined', targetTicketId: ticketUuid, reasonCode: null },
			{ legacyTicketId: 41, disposition: 'excluded', targetTicketId: null, reasonCode: '   ' },
			{ legacyTicketId: 42, disposition: 'merged', targetTicketId: null, reasonCode: 'duplicate_incident' }
		]
	);

	expect(validationResult).toEqual({
		ok: false,
		errors: ['invalid_target_ticket_id', 'missing_disposition_reason', 'unexpected_target_ticket_id']
	});
});

test('rejects invalid legacy IDs', () => {
	const validationResult = validateLegacyTicketBatchIdentity(
		[{ legacyTicketId: 0 }, { legacyTicketId: Number.MAX_SAFE_INTEGER + 1 }],
		[]
	);

	expect(validationResult).toEqual({ ok: false, errors: ['invalid_legacy_ticket_id'] });
});
