import { expect, test } from 'bun:test';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';
import { decryptLegacyTicketArchive, encryptLegacyTicketArchive } from './legacy-ticket-archive-encryption';

const archiveRow = {
	...Object.fromEntries(legacyTicketArchiveFields.map(([field]) => [field, null])),
	id_ticket: 2147483647,
	incident: 'TEST_ARCHIVE',
	is_manual: 0,
	needs_validation: 1,
	service_no: '00123',
	contact_name: 'Nama Contoh Privat',
	contact_phone: '081234567890',
	summary: 'GGN INET LOSS MERAH',
	validation_flagged_at: '2026-11-29 02:00:00.123456',
	synced_at: '2026-11-29 02:00:00',
	sync_date: '0000-00-00'
} as const;

const archiveIdentity = {
	legacyTicketId: archiveRow.id_ticket,
	runId: '018c2f67-4b2a-7abc-8def-0123456789ab'
} as const;
const firstKey = Buffer.alloc(32, 7);
const secondKey = Buffer.alloc(32, 9);

test('encrypts all archived source values and recovers them only with the matching key and identity', () => {
	const encrypted = encryptLegacyTicketArchive(archiveRow, firstKey, 'archive-key-2026-01', archiveIdentity);
	const serializedEnvelope = JSON.stringify(encrypted.envelope);

	expect(encrypted.envelope.algorithm).toBe('A256GCM');
	expect(serializedEnvelope).not.toContain('Nama Contoh Privat');
	expect(serializedEnvelope).not.toContain('081234567890');
	expect(serializedEnvelope).not.toContain('GGN INET LOSS MERAH');
	expect(encrypted.rowHash.byteLength).toBe(32);
	expect(decryptLegacyTicketArchive(
		encrypted.envelope,
		encrypted.rowHash,
		new Map([['archive-key-2026-01', firstKey]]),
		archiveIdentity
	)).toEqual(archiveRow);
});

test('uses a random nonce while keeping a stable keyed replay hash for the same source row', () => {
	const firstEncryption = encryptLegacyTicketArchive(archiveRow, firstKey, 'archive-key-2026-01', archiveIdentity);
	const secondEncryption = encryptLegacyTicketArchive(archiveRow, firstKey, 'archive-key-2026-01', archiveIdentity);

	expect(firstEncryption.envelope.nonce).not.toBe(secondEncryption.envelope.nonce);
	expect(firstEncryption.envelope.ciphertext).not.toBe(secondEncryption.envelope.ciphertext);
	expect(firstEncryption.rowHash).toEqual(secondEncryption.rowHash);
});

test('rejects a different key, archive identity, changed row hash, and malformed envelope', () => {
	const encrypted = encryptLegacyTicketArchive(archiveRow, firstKey, 'archive-key-2026-01', archiveIdentity);
	const availableKeys = new Map([['archive-key-2026-01', firstKey], ['archive-key-2026-02', secondKey]]);
	const ciphertextBytes = Buffer.from(encrypted.envelope.ciphertext, 'base64url');
	ciphertextBytes[0] = (ciphertextBytes[0] ?? 0) ^ 1;

	expect(() => decryptLegacyTicketArchive(
		encrypted.envelope, encrypted.rowHash,
		new Map([['archive-key-2026-01', secondKey]]), archiveIdentity
	)).toThrow('legacy_ticket_archive_authentication_failed');
	expect(() => decryptLegacyTicketArchive(
		{ ...encrypted.envelope, ciphertext: ciphertextBytes.toString('base64url') },
		encrypted.rowHash, availableKeys, archiveIdentity
	)).toThrow('legacy_ticket_archive_authentication_failed');
	expect(() => decryptLegacyTicketArchive(
		encrypted.envelope, encrypted.rowHash, availableKeys,
		{ ...archiveIdentity, legacyTicketId: archiveIdentity.legacyTicketId + 1 }
	)).toThrow('legacy_ticket_archive_authentication_failed');
	expect(() => decryptLegacyTicketArchive(
		encrypted.envelope, Buffer.alloc(32), availableKeys, archiveIdentity
	)).toThrow('legacy_ticket_archive_row_hash_mismatch');
	expect(() => decryptLegacyTicketArchive(
		{ ...encrypted.envelope, unreviewed: true }, encrypted.rowHash, availableKeys, archiveIdentity
	)).toThrow('legacy_ticket_archive_envelope_invalid');
	expect(() => decryptLegacyTicketArchive(
		encrypted.envelope, encrypted.rowHash, new Map(), archiveIdentity
	)).toThrow('legacy_ticket_archive_key_unavailable');
});

test('rejects invalid key material and invalid identity before creating ciphertext', () => {
	expect(() => encryptLegacyTicketArchive(archiveRow, Buffer.alloc(31), 'archive-key-2026-01', archiveIdentity))
		.toThrow('legacy_ticket_archive_key_invalid');
	expect(() => encryptLegacyTicketArchive(archiveRow, firstKey, 'archive key', archiveIdentity))
		.toThrow('legacy_ticket_archive_key_id_invalid');
	expect(() => encryptLegacyTicketArchive(archiveRow, firstKey, 'archive-key-2026-01', {
		...archiveIdentity, legacyTicketId: 0
	})).toThrow('legacy_ticket_archive_identity_invalid');
});
