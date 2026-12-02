import type { NossaWorkerDatabaseReadinessResult } from './nossa-worker-database-readiness';

export type NossaWorkerStartupReadinessResult = NossaWorkerDatabaseReadinessResult |
	{ readonly ok: false; readonly reason: 'worker_database_unavailable'; readonly errorCode?: string };

export async function evaluateNossaWorkerReadiness(
	check: () => Promise<NossaWorkerDatabaseReadinessResult>
): Promise<NossaWorkerStartupReadinessResult> {
	try {
		return await check();
	} catch (error) {
		const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
		return {
			ok: false,
			reason: 'worker_database_unavailable',
			...(typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code) ? { errorCode: code } : {})
		};
	}
}
