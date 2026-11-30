import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { encodeLegacyTicketArchive } from './legacy-ticket-archive';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';

export interface LegacyTicketArchiveEnvelope {
	readonly version: 1;
	readonly algorithm: 'A256GCM';
	readonly keyId: string;
	readonly nonce: string;
	readonly ciphertext: string;
	readonly authenticationTag: string;
}

export interface EncryptedLegacyTicketArchive {
	readonly envelope: LegacyTicketArchiveEnvelope;
	/** Keyed digest for replay comparison; it cannot be used as a plaintext dictionary oracle. */
	readonly rowHash: Buffer;
}

export interface LegacyTicketArchiveIdentity {
	readonly legacyTicketId: number;
	readonly runId: string;
}

const keyLengthBytes = 32;
const nonceLengthBytes = 12;
const authenticationTagLengthBytes = 16;
const maximumKeyIdentifierLength = 80;
const keyIdentifierPattern = /^[A-Za-z0-9._-]+$/;
const derivationSalt = Buffer.from('dompis-v3-legacy-ticket-archive-v1', 'utf8');

function validateKeyAndIdentity(
	masterKey: Uint8Array,
	keyId: string,
	identity: LegacyTicketArchiveIdentity
): void {
	if (masterKey.byteLength !== keyLengthBytes) throw new Error('legacy_ticket_archive_key_invalid');
	if (keyId.length === 0 || keyId.length > maximumKeyIdentifierLength || !keyIdentifierPattern.test(keyId)) {
		throw new Error('legacy_ticket_archive_key_id_invalid');
	}
	if (!Number.isSafeInteger(identity.legacyTicketId) || identity.legacyTicketId < 1 ||
		!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(identity.runId)) {
		throw new Error('legacy_ticket_archive_identity_invalid');
	}
}

function deriveKey(masterKey: Uint8Array, keyId: string, purpose: 'encryption' | 'row-hash'): Buffer {
	return Buffer.from(hkdfSync(
		'sha256',
		masterKey,
		Buffer.concat([derivationSalt, Buffer.from(keyId, 'utf8')]),
		Buffer.from(`dompis-v3:legacy-ticket-archive:${purpose}:v1`, 'utf8'),
		keyLengthBytes
	));
}

function createAssociatedData(identity: LegacyTicketArchiveIdentity): Buffer {
	return Buffer.from(`dompis-v3:legacy-ticket-archive:v1:${identity.runId}:${identity.legacyTicketId}`, 'utf8');
}

function createCanonicalRowHashInput(row: Readonly<Record<string, unknown>>, identity: LegacyTicketArchiveIdentity): Buffer {
	const fieldValues = legacyTicketArchiveFields.map(([field]) => [field, row[field]]);
	return Buffer.from(JSON.stringify([identity.legacyTicketId, identity.runId, fieldValues]), 'utf8');
}

function createKeyedRowHash(
	row: Readonly<Record<string, unknown>>,
	masterKey: Uint8Array,
	keyId: string,
	identity: LegacyTicketArchiveIdentity
): Buffer {
	return createHmac('sha256', deriveKey(masterKey, keyId, 'row-hash'))
		.update(createCanonicalRowHashInput(row, identity))
		.digest();
}

function decodeCanonicalBase64Url(value: unknown, expectedLength?: number): Buffer {
	if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) {
		throw new Error('legacy_ticket_archive_envelope_invalid');
	}
	const decoded = Buffer.from(value, 'base64url');
	if (decoded.toString('base64url') !== value || (expectedLength !== undefined && decoded.byteLength !== expectedLength)) {
		throw new Error('legacy_ticket_archive_envelope_invalid');
	}
	return decoded;
}

function parseEnvelope(value: unknown): LegacyTicketArchiveEnvelope {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new Error('legacy_ticket_archive_envelope_invalid');
	}
	const envelope = value as Record<string, unknown>;
	if (Object.keys(envelope).length !== 6 || envelope.version !== 1 || envelope.algorithm !== 'A256GCM' ||
		typeof envelope.keyId !== 'string' || envelope.keyId.length === 0 ||
		envelope.keyId.length > maximumKeyIdentifierLength || !keyIdentifierPattern.test(envelope.keyId)) {
		throw new Error('legacy_ticket_archive_envelope_invalid');
	}
	decodeCanonicalBase64Url(envelope.nonce, nonceLengthBytes);
	decodeCanonicalBase64Url(envelope.ciphertext);
	decodeCanonicalBase64Url(envelope.authenticationTag, authenticationTagLengthBytes);
	return envelope as unknown as LegacyTicketArchiveEnvelope;
}

/** Encrypt the complete 84-field archive envelope; the caller owns key retrieval and never logs key bytes. */
export function encryptLegacyTicketArchive(
	row: Readonly<Record<string, unknown>>,
	masterKey: Uint8Array,
	keyId: string,
	identity: LegacyTicketArchiveIdentity
): EncryptedLegacyTicketArchive {
	validateKeyAndIdentity(masterKey, keyId, identity);
	const encoded = encodeLegacyTicketArchive(row);
	const nonce = randomBytes(nonceLengthBytes);
	const cipher = createCipheriv('aes-256-gcm', deriveKey(masterKey, keyId, 'encryption'), nonce);
	cipher.setAAD(createAssociatedData(identity));
	const plaintext = Buffer.from(JSON.stringify(encoded.payload), 'utf8');
	const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
	return {
		envelope: {
			version: 1,
			algorithm: 'A256GCM',
			keyId,
			nonce: nonce.toString('base64url'),
			ciphertext: ciphertext.toString('base64url'),
			authenticationTag: cipher.getAuthTag().toString('base64url')
		},
		rowHash: createKeyedRowHash(encoded.payload, masterKey, keyId, identity)
	};
}

/** Recovery-only primitive. Keep this out of API routes and inject keys from an operator-controlled key store. */
export function decryptLegacyTicketArchive(
	encryptedEnvelope: unknown,
	rowHash: Uint8Array,
	keysByIdentifier: ReadonlyMap<string, Uint8Array>,
	identity: LegacyTicketArchiveIdentity
): Readonly<Record<string, string | number | null>> {
	const envelope = parseEnvelope(encryptedEnvelope);
	const masterKey = keysByIdentifier.get(envelope.keyId);
	if (!masterKey) throw new Error('legacy_ticket_archive_key_unavailable');
	validateKeyAndIdentity(masterKey, envelope.keyId, identity);
	if (rowHash.byteLength !== 32) throw new Error('legacy_ticket_archive_row_hash_invalid');

	const decipher = createDecipheriv(
		'aes-256-gcm',
		deriveKey(masterKey, envelope.keyId, 'encryption'),
		decodeCanonicalBase64Url(envelope.nonce, nonceLengthBytes)
	);
	decipher.setAAD(createAssociatedData(identity));
	decipher.setAuthTag(decodeCanonicalBase64Url(envelope.authenticationTag, authenticationTagLengthBytes));
	let plaintext: Buffer;
	try {
		plaintext = Buffer.concat([
			decipher.update(decodeCanonicalBase64Url(envelope.ciphertext)),
			decipher.final()
		]);
	} catch (error: unknown) {
		throw new Error('legacy_ticket_archive_authentication_failed', { cause: error });
	}

	let row: unknown;
	try {
		row = JSON.parse(plaintext.toString('utf8')) as unknown;
	} catch (error: unknown) {
		throw new Error('legacy_ticket_archive_payload_invalid', { cause: error });
	}
	if (typeof row !== 'object' || row === null || Array.isArray(row)) {
		throw new Error('legacy_ticket_archive_payload_invalid');
	}
	const encoded = encodeLegacyTicketArchive(row as Record<string, unknown>);
	if (encoded.payload.id_ticket !== identity.legacyTicketId) {
		throw new Error('legacy_ticket_archive_identity_mismatch');
	}
	const actualRowHash = createKeyedRowHash(encoded.payload, masterKey, envelope.keyId, identity);
	if (!timingSafeEqual(actualRowHash, Buffer.from(rowHash))) {
		throw new Error('legacy_ticket_archive_row_hash_mismatch');
	}
	return encoded.payload;
}
