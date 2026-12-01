// Operator entry point for a restored, isolated PostgreSQL rehearsal database.
import { SQL } from 'bun';
import { openSync, readFileSync, closeSync, fstatSync, constants } from 'node:fs';
import { isAbsolute } from 'node:path';
import { runSnapshotTicketDryRun } from './legacy-ticket-snapshot-dry-run';
import { importLegacyTicketPage } from '../packages/db/src/legacy-ticket-import-page';

let currentStage = 'configuration';

export function parseRehearsalStopAfterRows(value: string | undefined, sourceRowCount: number): number | null {
	if (value === undefined || value.trim() === '') return null;
	const requestedRowLimit = Number(value);
	if (!Number.isSafeInteger(sourceRowCount) || sourceRowCount < 1 || !Number.isSafeInteger(requestedRowLimit) ||
		requestedRowLimit < 500 || requestedRowLimit > sourceRowCount || requestedRowLimit % 500 !== 0) {
		throw new Error('rehearsal_stop_after_rows_invalid');
	}
	return requestedRowLimit;
}

async function rehearseImport() {
	const databaseName = process.env.DOMPIS_TEST_DATABASE_NAME;
	const roleName = process.env.LEGACY_IMPORT_ROLE;
	const socketPath = process.env.LEGACY_IMPORT_SOCKET;
	const keyPath = process.env.LEGACY_ARCHIVE_KEY_FILE;
	if (!databaseName || !/^dompis_v3_test_[a-z0-9_]+$/.test(databaseName) || !roleName ||
		!/^dompis_migrate[a-z0-9_]*$/.test(roleName) || !socketPath || !isAbsolute(socketPath) ||
		!keyPath || !isAbsolute(keyPath)) throw new Error('rehearsal_configuration_missing');
	const keyFile = openSync(keyPath,constants.O_RDONLY | constants.O_NOFOLLOW);
	let archiveKey: Buffer;
	try {
		const metadata = fstatSync(keyFile);
		if (!metadata.isFile() || metadata.size !== 32 || (metadata.mode & 0o077) || metadata.uid !== process.getuid?.())
			throw new Error('rehearsal_key_permissions_invalid');
		archiveKey = readFileSync(keyFile);
	} finally { closeSync(keyFile); }
	const client = new SQL({url: 'postgresql://' + roleName + '@localhost/' + databaseName + '?host=' + encodeURIComponent(socketPath),max:1});
	try {
		currentStage = 'verify_database_role';
		const [identity] = await client`SELECT current_database() AS name,current_user AS role,rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls AS elevated,
			has_column_privilege(current_user,'public.ticket_legacy_archive','legacy_payload','SELECT') AS reads_payload
			FROM pg_roles WHERE rolname=current_user`;
		if (identity?.name !== databaseName || identity.role !== roleName || identity.elevated || identity.reads_payload)
			throw new Error('rehearsal_target_rejected');
		currentStage = 'restore_and_verify_snapshot';
		await runSnapshotTicketDryRun(async context=>{
			const stopAfterRows = parseRehearsalStopAfterRows(process.env.LEGACY_IMPORT_REHEARSAL_STOP_AFTER_ROWS,
				context.manifest.ticketRowCount);
			currentStage = 'verify_workzone_mapping';
			const targetWorkzones = await client`SELECT id::text, upper(btrim(name)) AS normalized FROM public.workzones`;
			if (targetWorkzones.length !== context.workzones.size ||
				targetWorkzones.some((row: { normalized: string; id: string }) => context.workzones.get(row.normalized) !== row.id))
				throw new Error('rehearsal_workzone_mapping_mismatch');
			currentStage = 'verify_migration_checkpoint';
			const stream = 'legacy_migration:' + context.manifest.snapshotId;
			const [checkpoint] = await client`SELECT state,last_run_id AS run FROM public.sync_checkpoints WHERE stream=${stream}`;
			if (!checkpoint?.run || checkpoint.state?.manifestFingerprint !== context.fingerprint)
				throw new Error('rehearsal_checkpoint_unregistered');
			// Read from the start on restart to verify all committed archive mappings and hashes.
			let previousId = 0;
			let processedRows = 0;
			while (previousId < context.manifest.highWaterLegacyTicketId) {
				currentStage = 'read_source_page';
				const page = await context.readPageAfter(previousId);
				if (!page.rows.length) throw new Error('rehearsal_source_incomplete');
				currentStage = 'write_target_page';
				const result = await importLegacyTicketPage(client,{stream, runId:checkpoint.run, archiveKey,keyId:'rehearsal-v1',
					manifestFingerprint:context.fingerprint,previousId,highWaterId:context.manifest.highWaterLegacyTicketId,
					sourceRows:page.rows,workzones:context.workzones,sourceVlookup:context.sourceVlookup});
				previousId = result.lastId;
				processedRows += page.rows.length;
				if (stopAfterRows !== null && processedRows >= stopAfterRows) {
					if (processedRows !== stopAfterRows) throw new Error('rehearsal_stop_boundary_missed');
					currentStage = 'verify_pause_checkpoint';
					const [archive] = await client`SELECT count(*)::int AS rows FROM public.ticket_legacy_archive WHERE run_id=${checkpoint.run}::uuid`;
					const [persistedCheckpoint] = await client`SELECT state FROM public.sync_checkpoints WHERE stream=${stream} AND last_run_id=${checkpoint.run}::uuid`;
					if (archive?.rows !== processedRows || persistedCheckpoint?.state?.lastCommittedLegacyTicketId !== previousId)
						throw new Error('rehearsal_pause_checkpoint_mismatch');
					console.log(JSON.stringify({event:'legacy_import_rehearsal_paused',processedRows,lastLegacyTicketId:previousId}));
					return;
				}
				if (processedRows % 50_000 === 0 || processedRows === context.manifest.ticketRowCount) {
					console.log(JSON.stringify({event:'legacy_import_rehearsal_progress',processedRows,lastLegacyTicketId:previousId}));
				}
			}
			currentStage = 'reconcile_archive_count';
			if (processedRows !== context.manifest.ticketRowCount) throw new Error('rehearsal_row_count_mismatch');
			const [archive] = await client`SELECT count(*)::int AS rows FROM public.ticket_legacy_archive WHERE run_id=${checkpoint.run}::uuid`;
			if (archive?.rows !== processedRows) throw new Error('rehearsal_archive_count_mismatch');
			console.log(JSON.stringify({event:'legacy_import_rehearsal_complete',processedRows}));
		});
	} finally {archiveKey.fill(0); await client.close();}
}
if(import.meta.main) rehearseImport().catch(error=>{
	const message = error instanceof Error ? error.message : '';
	const safeDomainCode = /^(?:rehearsal|migration|snapshot|ticket_writer)_[a-z_]+(?::[a-z_]+)*$/.test(message)
		? message : null;
	const databaseErrorCode = typeof error === 'object' && error !== null && 'code' in error &&
		typeof error.code === 'string' && /^[A-Z0-9_]{2,20}$/.test(error.code) ? error.code : null;
	console.error(JSON.stringify({event:'legacy_import_rehearsal_failed',stage:currentStage,
		errorName:error instanceof Error ? error.name : 'non_error_throwable',domainCode:safeDomainCode,
		databaseErrorCode}));
	process.exitCode=1;
});
