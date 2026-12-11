import { SQL } from 'bun';
import { randomUUID } from 'node:crypto';
import { readNossaRuntimeConfig } from './nossa-runtime-config';
import { runNossaPollScheduler } from './nossa-poll-scheduler';
import { checkNossaWorkerDatabaseReadiness } from './nossa-worker-database-readiness';
import { evaluateNossaWorkerReadiness } from './nossa-worker-startup';
import { readNossaSyncControl, writeNossaSyncHeartbeat } from './nossa-sync-control';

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
	const workerId = randomUUID();
	let heartbeatInProgress = false;
	const publishHeartbeat = async (): Promise<void> => {
		if (heartbeatInProgress) return;
		heartbeatInProgress = true;
		try {
			const control = await readNossaSyncControl(database);
			await writeNossaSyncHeartbeat(database, workerId, control.revision);
		} catch {
			console.error({ event: 'sync_worker_heartbeat_failed' });
		} finally {
			heartbeatInProgress = false;
		}
	};
	try {
		const control = await readNossaSyncControl(database);
		await writeNossaSyncHeartbeat(database, workerId, control.revision);
	} catch {
		console.error({ event: 'sync_worker_control_unavailable' });
		await database.close();
		process.exitCode = 1;
		return;
	}
	const heartbeatInterval = setInterval(() => { void publishHeartbeat(); }, 15_000);
	const abortController = new AbortController();
	const stop = () => abortController.abort();
	process.on('SIGINT', stop);
	process.on('SIGTERM', stop);
	try {
		await runNossaPollScheduler({ database, workerId, config, signal: abortController.signal });
	} catch {
		console.error({ event: 'sync_worker_stopped', error: 'worker_runtime_failed' });
		process.exitCode = 1;
	} finally {
		clearInterval(heartbeatInterval);
		process.off('SIGINT', stop);
		process.off('SIGTERM', stop);
		await database.close();
	}
}

void main();
