import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { importLegacyTicketPage } from './legacy-ticket-import-page';
import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';
import { decryptLegacyTicketArchive } from './legacy-ticket-archive-encryption';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';
import { createSourceVlookupResolver } from '../../contracts/src/source-vlookup';

test('commits linked and quarantined tickets together, verifies replay and rolls back a collision', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const archiveKey = randomBytes(32);
	const stream = 'legacy_migration:' + crypto.randomUUID();
	const incident = 'TEST-' + crypto.randomUUID().toUpperCase();
	const firstId = randomBytes(4).readUInt32BE() % 2_000_000_000 + 1;
	const manifestFingerprint = 'a'.repeat(64);
	const source = { ...Object.fromEntries(legacyTicketArchiveFields.map(([name]) => [name,null])),
		incident, id_ticket:firstId, needs_validation:0,is_manual:0,status:'CLOSED',service_no:'00001',
		reported_date:'2026-11-29T10:00:00+07:00',reported_date_dt:'2026-11-29 03:00:00.000000',
		resolve_date:'2026-11-29 04:00:00.000000',customer_segment:'DCS',customer_type:'Diamond',
		description_actual_solution:'SYNTHETIC ACTUAL SOLUTION' };
	let runId: string | undefined;
	try {
		const [run] = await database`INSERT INTO sync_runs(stream,status) VALUES('legacy_migration','running') RETURNING id`;
		runId = run.id as string;
		await database`INSERT INTO sync_checkpoints(stream,last_run_id,state) VALUES(${stream},${runId}::uuid,
			${JSON.stringify({manifestFingerprint,lastCommittedLegacyTicketId:0})}::text::jsonb)`;
		const manualLegacyTicketId = firstId + 2;
		const page = {sourceRows:[source,{...source,id_ticket:firstId+1,incident:'BAD/INC'},
			{...source,id_ticket:manualLegacyTicketId,incident:'MANUAL-' + crypto.randomUUID().toUpperCase(),is_manual:1}],archiveKey,keyId:'test',
			workzones:new Map<string,string>(),sourceVlookup:createSourceVlookupResolver([]),stream,runId,manifestFingerprint,previousId:0,highWaterId:firstId+3};
		expect((await importLegacyTicketPage(database,page)).replay).toBe(false);
		expect((await importLegacyTicketPage(database,page)).replay).toBe(true);
		await expect(importLegacyTicketPage(database,{...page,sourceRows:[{...source,service_no:'00002'}]})).rejects.toThrow('migration_replay_conflict');
		await expect(importLegacyTicketPage(database,{...page,previousId:firstId+1,sourceRows:[{...source,id_ticket:firstId+2}]})).rejects.toThrow();
		const archives = await database`SELECT legacy_ticket_id, ticket_id, disposition, reason_code,legacy_payload,row_hash FROM ticket_legacy_archive WHERE run_id=${runId}::uuid ORDER BY legacy_ticket_id`;
		expect(archives.map((row: { disposition: string }) => row.disposition)).toEqual(['imported','quarantined','quarantined']);
		expect(archives[0].ticket_id).toMatch(/^[a-f0-9-]{14}7/);
		expect(archives[1].ticket_id).toBeNull();
		expect(archives[2].ticket_id).toBeNull();
		expect(archives[2].reason_code).toBe('manual_ticket_pending_eligibility_review');
		expect(decryptLegacyTicketArchive(archives[2].legacy_payload,archives[2].row_hash,new Map([['test',archiveKey]]),{runId,legacyTicketId:manualLegacyTicketId}).is_manual).toBe(1);
		expect(decryptLegacyTicketArchive(archives[0].legacy_payload,archives[0].row_hash,new Map([['test',archiveKey]]),{runId,legacyTicketId:firstId}).service_no).toBe('00001');
		const [compliance] = await database`SELECT sla_seconds,ttr_deadline_at,ttr_comply_status FROM tickets WHERE incident=${incident}`;
		const [ticketFieldMapping] = await database`SELECT actual_solution,c_description_serviceid FROM tickets WHERE incident=${incident}`;
		expect(ticketFieldMapping.actual_solution).toBe('SYNTHETIC ACTUAL SOLUTION');
		expect(ticketFieldMapping.c_description_serviceid).toBeNull();
		expect(compliance.sla_seconds).toBe(10800);
		expect((compliance.ttr_deadline_at as Date).toISOString()).toBe('2026-11-29T06:00:00.000Z');
		expect(compliance.ttr_comply_status).toBe('comply');
		const [checkpoint] = await database`SELECT state FROM sync_checkpoints WHERE stream=${stream}`;
		expect(checkpoint.state.lastCommittedLegacyTicketId).toBe(manualLegacyTicketId);
	} finally {
		try {
			if(runId) await database.begin(async transaction=>{
				await transaction`DELETE FROM ticket_legacy_archive WHERE run_id=${runId}::uuid`;
				await transaction`DELETE FROM tickets WHERE incident=${incident}`;
				await transaction`DELETE FROM sync_checkpoints WHERE stream=${stream}`;
				await transaction`DELETE FROM sync_runs WHERE id=${runId}::uuid`;
			});
		} finally { archiveKey.fill(0); await database.close(); }
	}
});
