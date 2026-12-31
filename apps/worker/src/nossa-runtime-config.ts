import { fullOpenRecoveryFlag, fullOpenRecoveryProfileCap, fullOpenRecoveryRateFlag, nossaIncidentCsvFlag } from '@dompis/contracts';

export type NossaRuntimeConfigResult =
	| { readonly ok: true; readonly enabled: false }
	| {
			readonly ok: true;
			readonly enabled: true;
			readonly databaseUrl: string;
			readonly baseUrl: string;
			readonly apiKey: string;
			readonly apiKeyHeader: 'Authorization';
			readonly apiKeyPrefix: 'Bearer ';
			readonly requestsPerMinute: number;
			readonly fullOpenRecovery?: true;
			readonly coverageGapRecovery?: true;
			readonly recoveryRetry?: true;
			readonly incidentPermanentDelete?: true;
			readonly incidentCsv?: true;
			readonly fullOpenRecoveryRate?: 1 | 2 | 4;
			readonly discoveryMode?: 'off' | 'shadow' | 'canary';
		}
	| { readonly ok: false; readonly reason: 'runtime_config_invalid' };

type RuntimeEnvironment = Readonly<Record<string, string | undefined>>;

function isValidDatabaseUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (url.protocol === 'postgres:' || url.protocol === 'postgresql:') &&
			url.hostname.length > 0 && url.pathname.length > 1;
	} catch {
		return false;
	}
}

function isValidBaseUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === 'https:' && url.username.length === 0 && url.password.length === 0 &&
			url.search.length === 0 && url.hash.length === 0;
	} catch {
		return false;
	}
}

function validHeader(value: string): boolean {
	try {
		const headers = new Headers();
		headers.set('Authorization', value);
		return true;
	} catch {
		return false;
	}
}

/** Read only the sync configuration needed to run; errors never include environment values. */
export function readNossaRuntimeConfig(environment: RuntimeEnvironment): NossaRuntimeConfigResult {
	if (environment.SYNC_ENABLED !== 'true') return { ok: true, enabled: false };
	const databaseUrl = environment.SYNC_DATABASE_URL?.trim() ?? '';
	const baseUrl = environment.QOSMIC_BASE_URL?.trim() ?? '';
	const apiKey = environment.QOSMIC_API_KEY ?? '';
	const apiKeyHeader = 'Authorization' as const;
	const apiKeyPrefix = 'Bearer ' as const;
	// Keep validating the legacy env setting for compatibility; the admin DB control is the live rate source.
	const rateText = environment.QOSMIC_RATE_PER_MIN?.trim() ?? '20';
	if (!isValidDatabaseUrl(databaseUrl) || !isValidBaseUrl(baseUrl) || apiKey.length === 0 ||
		!validHeader(`${apiKeyPrefix}${apiKey}`) ||
		!/^[1-9][0-9]*$/.test(rateText)) return { ok: false, reason: 'runtime_config_invalid' };
	const discoveryMode = environment.NOSSA_DISCOVERY_MODE ?? 'off';
	if (discoveryMode !== 'off' && discoveryMode !== 'shadow' && discoveryMode !== 'canary') {
		return { ok: false, reason: 'runtime_config_invalid' };
	}
	const requestsPerMinute = Number(rateText);
	if (!Number.isSafeInteger(requestsPerMinute) || requestsPerMinute > 50) {
		return { ok: false, reason: 'runtime_config_invalid' };
	}
	return {
		ok: true,
		enabled: true,
		databaseUrl,
		baseUrl,
		apiKey,
		apiKeyHeader,
		apiKeyPrefix,
		discoveryMode,
		...(environment[nossaIncidentCsvFlag] === 'true' ? { incidentCsv: true as const } : {}),
		...(environment.NOSSA_INCIDENT_PERMANENT_DELETE_ENABLED === 'true' ? { incidentPermanentDelete: true as const } : {}),
		...(environment.NOSSA_COVERAGE_GAP_RECOVERY_ENABLED === 'true' ? { coverageGapRecovery: true as const } : {}),
		...(environment.NOSSA_RECOVERY_RETRY_ENABLED === 'true' ? { recoveryRetry: true as const } : {}),
		...(environment[fullOpenRecoveryFlag] === 'true' ? { fullOpenRecovery: true as const, fullOpenRecoveryRate: fullOpenRecoveryProfileCap(environment[fullOpenRecoveryRateFlag]) } : {}),
		requestsPerMinute
	};
}
