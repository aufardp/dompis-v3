import { createHash } from 'node:crypto';

export interface LegacyLiveImportPageManifest {
	readonly firstLegacyTicketId: number;
	readonly lastLegacyTicketId: number;
	readonly rowCount: number;
	readonly sha256: string;
}

export interface LegacyLiveImportManifest {
	readonly format: 'dompis-live-mysql-ticket-v1';
	readonly snapshotId: string;
	readonly capturedAt: string;
	readonly source: {
		readonly host: string;
		readonly port: number;
		readonly database: string;
		readonly schemaSha256: string;
		readonly rowCount: number;
		readonly highWaterLegacyTicketId: number;
		readonly sourceVlookupSha256: string;
		readonly normalizedIncidentCollisionGroups: number;
	};
	readonly target: {
		readonly host: string;
		readonly port: number;
		readonly database: string;
		readonly workzoneMappingSha256: string;
	};
	readonly pages: readonly LegacyLiveImportPageManifest[];
}

export type LegacyLiveImportManifestError =
	| 'live_manifest_format_invalid'
	| 'live_manifest_source_invalid'
	| 'live_manifest_target_invalid'
	| 'live_manifest_hash_invalid'
	| 'live_manifest_page_order_invalid'
	| 'live_manifest_row_accounting_invalid';

export type LegacyLiveImportManifestResult =
	| { readonly ok: true; readonly fingerprint: string }
	| { readonly ok: false; readonly errors: readonly LegacyLiveImportManifestError[] };

const hashPattern = /^[a-f0-9]{64}$/i;
const identifierPattern = /^[a-zA-Z0-9_-]{1,63}$/;
const snapshotIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

function isHost(value: string): boolean {
	return value.length <= 253 && /^[a-zA-Z0-9.-]+$/.test(value) && !value.startsWith('.') && !value.endsWith('.');
}

function isPort(value: number): boolean {
	return Number.isSafeInteger(value) && value > 0 && value <= 65535;
}

/** Hashes only the bounded serialized page; the hash is safe to place in a manifest. */
export function createLegacyLivePageSha256(encodedRows: readonly string[]): string {
	return createHash('sha256').update(encodedRows.join('\n'), 'utf8').digest('hex');
}

/** Validates and fingerprints non-PII source/target metadata and page hashes. */
export function fingerprintLegacyLiveImportManifest(
	manifest: LegacyLiveImportManifest
): LegacyLiveImportManifestResult {
	const errors = new Set<LegacyLiveImportManifestError>();
	if (manifest.format !== 'dompis-live-mysql-ticket-v1' || !snapshotIdPattern.test(manifest.snapshotId) ||
		!Number.isFinite(Date.parse(manifest.capturedAt)) || !/[zZ]|[+-]\d{2}:\d{2}$/.test(manifest.capturedAt)) {
		errors.add('live_manifest_format_invalid');
	}
	if (!isHost(manifest.source.host) || !isPort(manifest.source.port) ||
		!identifierPattern.test(manifest.source.database) || !Number.isSafeInteger(manifest.source.rowCount) ||
		manifest.source.rowCount < 0 || !Number.isSafeInteger(manifest.source.highWaterLegacyTicketId) ||
		manifest.source.highWaterLegacyTicketId < 0 ||
		!Number.isSafeInteger(manifest.source.normalizedIncidentCollisionGroups) ||
		manifest.source.normalizedIncidentCollisionGroups < 0 ||
		(manifest.source.rowCount === 0) !== (manifest.source.highWaterLegacyTicketId === 0)) {
		errors.add('live_manifest_source_invalid');
	}
	if (!isHost(manifest.target.host) || !isPort(manifest.target.port) ||
		!/^dompis_v3(?:_test_[a-z0-9_]+)?$/.test(manifest.target.database) ||
		!hashPattern.test(manifest.target.workzoneMappingSha256)) {
		errors.add('live_manifest_target_invalid');
	}
	if (!hashPattern.test(manifest.source.schemaSha256) || !hashPattern.test(manifest.source.sourceVlookupSha256) ||
		manifest.pages.some((page) => !hashPattern.test(page.sha256))) {
		errors.add('live_manifest_hash_invalid');
	}

	let previousLastId = 0;
	let accountedRows = 0;
	for (const page of manifest.pages) {
		if (!Number.isSafeInteger(page.firstLegacyTicketId) || !Number.isSafeInteger(page.lastLegacyTicketId) ||
			!Number.isSafeInteger(page.rowCount) || page.rowCount < 1 || page.rowCount > 500 ||
			page.firstLegacyTicketId <= previousLastId || page.lastLegacyTicketId < page.firstLegacyTicketId ||
			page.lastLegacyTicketId > manifest.source.highWaterLegacyTicketId) {
			errors.add('live_manifest_page_order_invalid');
			break;
		}
		previousLastId = page.lastLegacyTicketId;
		accountedRows += page.rowCount;
	}
	if (accountedRows !== manifest.source.rowCount ||
		(manifest.source.rowCount > 0 && previousLastId !== manifest.source.highWaterLegacyTicketId) ||
		(manifest.source.rowCount === 0 && manifest.pages.length !== 0)) {
		errors.add('live_manifest_row_accounting_invalid');
	}

	if (errors.size > 0) return { ok: false, errors: [...errors].sort() };
	const fingerprint = createHash('sha256').update(JSON.stringify(manifest), 'utf8').digest('hex');
	return { ok: true, fingerprint };
}
