import { SQL } from 'bun';
import { readNossaRuntimeConfig } from './nossa-runtime-config';
import { runNossaPollScheduler } from './nossa-poll-scheduler';
import { checkNossaWorkerDatabaseReadiness } from './nossa-worker-database-readiness';
import { evaluateNossaWorkerReadiness } from './nossa-worker-startup';

async function main(): Promise<void> {
	const config = readNossaRuntimeConfig(Bun.env);
	if (config.ok && !config.enabled) {
		console.info({ event: 'sync_worker_disabled' });
		return;
	}
	if (!config.ok || !config.enabled) {
		console.error({ event: 'sync_worker_configuration_invalid' });
		process.exitCode = 1;
		return;
	}

	const database = new SQL(config.databaseUrl, { max: 1, connectionTimeout: 5 });
	const databaseReadiness = await evaluateNossaWorkerReadiness(() => checkNossaWorkerDatabaseReadiness(database));
	if (!databaseReadiness.ok) {
		console.error({
			event: databaseReadiness.reason === 'worker_database_unavailable'
				? 'sync_worker_database_unavailable' : 'sync_worker_database_role_unsafe',
			...('errorCode' in databaseReadiness && databaseReadiness.errorCode
				? { error_code: databaseReadiness.errorCode } : {})
		});
		await database.close();
		process.exitCode = 1;
		return;
	}
	const abortController = new AbortController();
	const stop = () => abortController.abort();
	process.on('SIGINT', stop);
	process.on('SIGTERM', stop);
	try {
		await runNossaPollScheduler({ database, config, signal: abortController.signal });
	} catch {
		console.error({ event: 'sync_worker_stopped', error: 'worker_runtime_failed' });
		process.exitCode = 1;
	} finally {
		process.off('SIGINT', stop);
		process.off('SIGTERM', stop);
		await database.close();
	}
}

void main();
