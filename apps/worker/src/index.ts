import { randomUUID } from 'node:crypto';
import { SQL } from 'bun';
import { readNossaRuntimeConfig } from './nossa-runtime-config';
import { runNossaPollScheduler } from './nossa-poll-scheduler';
import { checkNossaWorkerDatabaseReadiness } from './nossa-worker-database-readiness';
import { evaluateNossaWorkerReadiness } from './nossa-worker-startup';
import { readNossaSyncControl, writeNossaSyncHeartbeat } from './nossa-sync-control';
import { superviseWorkerTasks, type WorkerTask } from './worker-task-supervisor';
import { runSemestaExportWorker } from './semesta-export-worker';
import { runIofnDailySnapshots } from './iofn-daily-snapshot';

async function main(): Promise<void> {
	const syncConfig = readNossaRuntimeConfig(Bun.env);
	const exportEnabled = Boolean(Bun.env.SEMESTA_EXPORT_DIR?.trim());
	const iofnEnabled = Bun.env.PENGAWALAN_IOFN_ENABLED === 'true';
	if (!exportEnabled && (!syncConfig.ok || !syncConfig.enabled)) {
		console.info({ event: syncConfig.ok ? 'sync_worker_disabled' : 'sync_worker_configuration_invalid' });
		if (!syncConfig.ok) process.exitCode = 1;
		return;
	}
	const databaseUrl = syncConfig.ok && syncConfig.enabled
		? syncConfig.databaseUrl
		: Bun.env.SEMESTA_EXPORT_DATABASE_URL ?? Bun.env.SYNC_DATABASE_URL ?? Bun.env.DATABASE_URL;
	if (!databaseUrl) { console.error({ event: 'worker_database_url_missing' }); process.exitCode = 1; return; }
	const database = new SQL(databaseUrl, { max: 2, connectionTimeout: 5 });
	const abortController = new AbortController();
	const stop = () => abortController.abort();
	process.on('SIGINT', stop);
	process.on('SIGTERM', stop);
	const tasks: WorkerTask[] = [];
	if (exportEnabled) tasks.push({ name: 'semesta_export', run: () => runSemestaExportWorker(database, abortController.signal) });
	if (syncConfig.ok && syncConfig.enabled) {
		const readiness = await evaluateNossaWorkerReadiness(() => checkNossaWorkerDatabaseReadiness(database));
		if (!readiness.ok) {
			console.error({ event: readiness.reason === 'worker_database_unavailable' ? 'sync_worker_database_unavailable' : 'sync_worker_database_role_unsafe' });
			abortController.abort(); await database.close(); process.exitCode = 1; return;
		}
		if (iofnEnabled) tasks.push({ name: 'iofn_daily_snapshot', run: () => runIofnDailySnapshots(database, abortController.signal) });
		const workerId = randomUUID();
		let heartbeatInProgress = false;
		const publishHeartbeat = async () => {
			if (heartbeatInProgress || abortController.signal.aborted) return;
			heartbeatInProgress = true;
			try { const control = await readNossaSyncControl(database); await writeNossaSyncHeartbeat(database, workerId, control.revision); }
			catch { console.error({ event: 'sync_worker_heartbeat_failed' }); }
			finally { heartbeatInProgress = false; }
		};
		try { const control = await readNossaSyncControl(database); await writeNossaSyncHeartbeat(database, workerId, control.revision); }
		catch { console.error({ event: 'sync_worker_control_unavailable' }); abortController.abort(); await database.close(); process.exitCode = 1; return; }
		const heartbeatInterval = setInterval(() => { void publishHeartbeat(); }, 15_000);
		tasks.push({ name: 'nossa_scheduler', run: () =>
			runNossaPollScheduler({ database, workerId, config: syncConfig, signal: abortController.signal })
				.finally(() => clearInterval(heartbeatInterval))
		});
	}
	let timedOut = false;
	try {
		const result = await superviseWorkerTasks(tasks, abortController, 45_000, task => {
			console.error({ event: 'worker_task_stopped', task });
		});
		timedOut = result.timedOut;
		if (result.failed || timedOut) process.exitCode = 1;
	} finally {
		abortController.abort();
		process.off('SIGINT', stop);
		process.off('SIGTERM', stop);
		try { await database.close({ timeout: 5 }); }
		finally { if (timedOut) process.exit(1); }
	}
}

void main();
