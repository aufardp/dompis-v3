export type LegacyLiveImportArgumentsResult =
	| { readonly ok: true; readonly mode: 'dry-run'; readonly manifestPath: string | null }
	| {
			readonly ok: true;
			readonly mode: 'apply';
			readonly manifestPath: string;
			readonly manifestFingerprint: string;
			readonly targetConfirmation: string;
	  }
	| {
			readonly ok: false;
			readonly error: 'legacy_live_cli_arguments_invalid' | 'legacy_live_apply_confirmation_required';
	  };

const hashPattern = /^[a-f0-9]{64}$/i;

export function parseLegacyLiveImportArguments(args: readonly string[]): LegacyLiveImportArgumentsResult {
	let apply = false;
	let manifestPath: string | null = null;
	let manifestFingerprint: string | null = null;
	let targetConfirmation: string | null = null;
	for (let index = 0; index < args.length; index += 1) {
		const arg = args[index];
		if (arg === '--apply') {
			if (apply) return { ok: false, error: 'legacy_live_cli_arguments_invalid' };
			apply = true;
			continue;
		}
		if (arg === '--manifest' || arg === '--fingerprint' || arg === '--confirm-target') {
			const value = args[index + 1];
			if (!value || value.startsWith('--')) return { ok: false, error: 'legacy_live_cli_arguments_invalid' };
			if (arg === '--manifest') {
				if (manifestPath !== null) return { ok: false, error: 'legacy_live_cli_arguments_invalid' };
				manifestPath = value;
			} else if (arg === '--fingerprint') {
				if (manifestFingerprint !== null || !hashPattern.test(value)) return { ok: false, error: 'legacy_live_cli_arguments_invalid' };
				manifestFingerprint = value.toLowerCase();
			} else {
				if (targetConfirmation !== null) return { ok: false, error: 'legacy_live_cli_arguments_invalid' };
				targetConfirmation = value;
			}
			index += 1;
			continue;
		}
		return { ok: false, error: 'legacy_live_cli_arguments_invalid' };
	}

	if (!apply) {
		if (manifestFingerprint !== null || targetConfirmation !== null) {
			return { ok: false, error: 'legacy_live_cli_arguments_invalid' };
		}
		return { ok: true, mode: 'dry-run', manifestPath };
	}
	if (!manifestPath || !manifestFingerprint || !targetConfirmation) {
		return { ok: false, error: 'legacy_live_apply_confirmation_required' };
	}
	return { ok: true, mode: 'apply', manifestPath, manifestFingerprint, targetConfirmation };
}

export function isLegacyMysqlGrantSetReadOnly(grants: readonly string[], database: string): boolean {
	if (!/^[A-Za-z0-9_-]{1,63}$/.test(database) || grants.length < 2) return false;
	const expectedDatabase = database.toLowerCase();
	let hasTicketSelect = false;
	let hasLookupSelect = false;
	for (const grantText of grants) {
		const normalized = grantText.toLowerCase().replaceAll('`', '').trim();
		if (/^grant usage on \*\.\* to /.test(normalized)) continue;
		const match = /^grant select on ([a-z0-9_-]+)\.(ticket|source_vlookup) to /.exec(normalized);
		if (!match || match[1] !== expectedDatabase) return false;
		if (match[2] === 'ticket') hasTicketSelect = true;
		if (match[2] === 'source_vlookup') hasLookupSelect = true;
	}
	return hasTicketSelect && hasLookupSelect;
}

export function areLegacyLivePostgresRolesSeparated(writerRole: string, controlRole: string): boolean {
	return writerRole.trim().length > 0 && controlRole.trim().length > 0 && writerRole !== controlRole;
}

export function getLegacyLivePostgresSqlOptions(connectionTimeoutSeconds = 5) {
	return { max: 1, connectionTimeout: connectionTimeoutSeconds, tls: 'require' as const };
}

export interface LegacyLiveSafeFailureDetails {
	readonly errorCode: string;
	readonly stage: string;
	readonly databaseErrorCode: string | null;
	readonly databaseErrorNumber: number | null;
	readonly driverErrorCode: string | null;
}

/** Extract only stable codes from a driver error; never return its message or query text. */
export function getLegacyLiveSafeFailureDetails(error: unknown, stage: string): LegacyLiveSafeFailureDetails {
	const root = typeof error === 'object' && error !== null && 'cause' in error ? error.cause : error;
	const record = typeof root === 'object' && root !== null ? root as Record<string, unknown> : null;
	const sqlState = [record?.sqlState, record?.sqlstate, record?.errno]
		.find((value): value is string => typeof value === 'string' && /^[A-Z0-9]{5}$/.test(value));
	const rawErrorNumber = record?.errno;
	const databaseErrorNumber = typeof rawErrorNumber === 'number' && Number.isSafeInteger(rawErrorNumber) && rawErrorNumber > 0
		? rawErrorNumber : typeof rawErrorNumber === 'string' && /^\d{1,6}$/.test(rawErrorNumber)
			? Number(rawErrorNumber) : null;
	const driverCode = typeof record?.code === 'string' ? record.code : null;
	const errorMessage = error instanceof Error ? error.message : '';
	return {
		errorCode: /^legacy_[a-z0-9_]+(?::[a-z0-9_,]+)?$/.test(errorMessage)
			? errorMessage.slice(0, 120) : 'legacy_live_import_failed',
		stage: /^[a-z_]{1,48}$/.test(stage) ? stage : 'unknown',
		databaseErrorCode: sqlState ?? null,
		databaseErrorNumber,
		driverErrorCode: driverCode && /^[A-Z0-9_]{2,48}$/.test(driverCode) ? driverCode : null
	};
}
