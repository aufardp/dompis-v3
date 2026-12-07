import { SQL } from 'bun';
import { getVerifiedTestDatabaseUrl } from '../packages/db/src/test-database-guard';
import { writeNossaTicketBatch, type NossaTicketWriteBatchInput } from '../packages/db/src/nossa-ticket-writer';

const name = 'dompis_v3_test_dase_recovery';
const url = getVerifiedTestDatabaseUrl(Bun.env.DASE_RECOVERY_DATABASE_URL, name);
const database = new SQL({ url, max: 1 });
const incident = 'DASE-RECOVERY-FIXTURE';
const observation = { incident, status: 'BACKEND', fields: { status: 'BACKEND', summary: 'Synthetic recovery row' } };
const child = Bun.argv[2] === 'child';

async function validateTarget() {
	const [target] = await database`SELECT current_database() AS name, inet_server_addr() IS NULL AS local_socket,
		to_regclass('public.ticket_workzone_rollups') IS NOT NULL AS has_rollups`;
	if (target?.name !== name || target.local_socket !== true || target.has_rollups !== true) throw new Error('dase_recovery_target_rejected');
}

function batch(runId: string, workzoneId: string): NossaTicketWriteBatchInput {
	return { stream: 'open', sourceEndpoint: 'nossa', runId, observations: [observation],
		derive: () => ({ workzoneId, lifecycle: 'open', operationalBucket: 'unknown', kpiSeg: 'unknown', ruleVersion: 'dase-recovery-v1' }) };
}

function assert(condition: unknown, label: string): asserts condition {
	if (!condition) throw new Error(label);
}

async function snapshot(runId: string, workzoneId: string) {
	const [result] = await database`SELECT
		(SELECT id::text FROM public.tickets WHERE incident=${incident}) AS ticket_id,
		(SELECT version::int FROM public.tickets WHERE incident=${incident}) AS version,
		(SELECT count(*)::int FROM public.ticket_status_events e JOIN public.tickets t ON t.id=e.ticket_id WHERE t.incident=${incident}) AS status_events,
		(SELECT coalesce(sum(ticket_count),0)::int FROM public.ticket_workzone_rollups WHERE workzone_id=${workzoneId}::uuid) AS rollup_count,
		(SELECT coalesce(max(revision),0)::int FROM public.sync_revision) AS revision,
		(SELECT inserted::int FROM public.sync_runs WHERE id=${runId}::uuid) AS inserted,
		(SELECT unchanged::int FROM public.sync_runs WHERE id=${runId}::uuid) AS unchanged,
		(SELECT status FROM public.sync_runs WHERE id=${runId}::uuid) AS run_status,
		(SELECT count(*)::int FROM public.sync_checkpoints WHERE covered_until IS NOT NULL) AS covered_checkpoints`;
	assert(result, 'dase_recovery_snapshot_missing');
	return result;
}

try {
	await validateTarget();
	if (child) {
		const runId = Bun.env.DASE_FIXTURE_RUN;
		const workzoneId = Bun.env.DASE_FIXTURE_WORKZONE;
		assert(runId && workzoneId, 'dase_recovery_child_config_missing');
		await writeNossaTicketBatch(database, batch(runId, workzoneId));
		// Commit returned to this process. Kill before returning any task result to the parent.
		process.kill(process.pid, 'SIGKILL');
	} else {
		const [empty] = await database`SELECT count(*)::int AS tickets FROM public.tickets`;
		assert(empty?.tickets === 0, 'dase_recovery_requires_empty_tickets');
		const [zone] = await database`WITH a AS (
			INSERT INTO public.areas(code,name) VALUES ('DASE-A','DASE synthetic') RETURNING id
		), r AS (
			INSERT INTO public.regions(area_id,code,name) SELECT id,'DASE-R','DASE synthetic' FROM a RETURNING id
		), b AS (
			INSERT INTO public.branches(region_id,code,name) SELECT id,'DASE-B','DASE synthetic' FROM r RETURNING id
		), sa AS (
			INSERT INTO public.service_areas(branch_id,code,name) SELECT id,'DASE-SA','DASE synthetic' FROM b RETURNING id
		) INSERT INTO public.workzones(service_area_id,code,name) SELECT id,'DASE-W','DASE synthetic' FROM sa RETURNING id`;
		assert(typeof zone?.id === 'string', 'dase_recovery_workzone_missing');
		const [run] = await database`INSERT INTO public.sync_runs(stream,status,error_code)
			VALUES ('open','running','dase_inject_failure') RETURNING id`;
		assert(typeof run?.id === 'string', 'dase_recovery_run_missing');
		await database`CREATE FUNCTION public.dase_fail_deferred_commit() RETURNS trigger LANGUAGE plpgsql AS $$
			BEGIN IF NEW.error_code='dase_inject_failure' THEN RAISE EXCEPTION 'dase_injected_commit_failure'; END IF;
			RETURN NEW; END $$`;
		await database`CREATE CONSTRAINT TRIGGER dase_commit_failure AFTER UPDATE ON public.sync_runs
			DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.dase_fail_deferred_commit()`;
		const before = await snapshot(run.id, zone.id);
		let expectedFailure = false;
		try {
			await writeNossaTicketBatch(database, batch(run.id, zone.id));
		} catch (error) {
			expectedFailure = error instanceof Error && error.message.includes('dase_injected_commit_failure');
			if (!expectedFailure) throw error;
		}
		assert(expectedFailure, 'dase_recovery_expected_commit_failure');
		const afterRollback = await snapshot(run.id, zone.id);
		assert(JSON.stringify(afterRollback) === JSON.stringify(before), 'dase_recovery_rollback_drift');
		console.log(JSON.stringify({ scenario: 'deferred_commit_failure', rollbackVerified: true, ticket: false,
			events: afterRollback.status_events, rollup: afterRollback.rollup_count, revisionDelta: 0, coverageAdvanced: false }));
		await database`UPDATE public.sync_runs SET error_code=NULL WHERE id=${run.id}::uuid`;

		const crashed = Bun.spawn([process.execPath, '--no-env-file', import.meta.path, 'child'], {
			env: { DASE_RECOVERY_DATABASE_URL: url, DASE_FIXTURE_RUN: run.id, DASE_FIXTURE_WORKZONE: zone.id },
			stdout: 'ignore', stderr: 'ignore',
		});
		const exit = await crashed.exited;
		assert(exit === 137 || crashed.signalCode === 'SIGKILL', 'dase_recovery_child_did_not_crash');
		const committed = await snapshot(run.id, zone.id);
		assert(committed.ticket_id && committed.version === 1 && committed.status_events === 1 && committed.rollup_count === 1 &&
			committed.revision === before.revision + 1 && committed.inserted === 1 &&
			committed.covered_checkpoints === before.covered_checkpoints && committed.run_status === 'running', 'dase_recovery_commit_drift');
		const replay = await writeNossaTicketBatch(database, batch(run.id, zone.id));
		assert(replay.inserted === 0 && replay.updated === 0 && replay.unchanged === 1 && !replay.revisionAdvanced,
			'dase_recovery_replay_counts_mismatch');
		const afterReplay = await snapshot(run.id, zone.id);
		assert(JSON.stringify(afterReplay) === JSON.stringify({ ...committed, unchanged: 1 }), 'dase_recovery_replay_drift');
		console.log(JSON.stringify({ scenario: 'process_killed_after_commit', committedVerified: true, ticket: true,
			version: afterReplay.version, events: afterReplay.status_events, rollup: afterReplay.rollup_count,
			revisionDelta: afterReplay.revision - before.revision, replayUnchanged: replay.unchanged,
			runStatusAfterCrash: afterReplay.run_status, coverageAdvanced: false }));
	}
} finally {
	await database.close();
}
