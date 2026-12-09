import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createSourceVlookupResolver, deriveNossaTicketFields } from '../../contracts/src/index';
import { writeNossaTicketBatch } from './nossa-ticket-writer';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';

test('upserts changed canonical rows atomically, preserves identity, records lifecycle events, and skips exact replay', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const runStream = 'open';
	const incident = `SYNC-${randomUUID().toUpperCase()}`;
	const sourceFieldNames = [
		'Incident', 'Customer_Name', 'summary', 'Last_Work_Log_Date', 'last_updated_work_log', 'Source', 'Segment',
		'channel', 'customer_segment', 'service_id', 'service_no', 'service_type', 'Top_Priority', 'Slg', 'Datek', 'RK',
		'Technology', 'Induk_gamas', 'Reported_Date', 'TTR_Customer', 'TTR_Nasional', 'TTR_Regional', 'TTR_Witel',
		'TTR_Mitra', 'TTR_Agent', 'Status', 'OSM_Resolved_Code', 'Last_Update_Ticket', 'Status_Date', 'Closed/Reopen_By',
		'Resolved_By', 'Owner', 'Owner_Group', 'Workzone', 'witel', 'Regional', 'Symptom', 'Solution_Segment',
		'Actual_Solution', 'reportedpriority', 'AssignedOwnerGroup', 'Customer_ID', 'Classificationid', 'Impacted_Site',
		'RCA', 'ReportedBy', 'Name', 'Ttr_Pending', 'INCIDENT_DOMAIN', 'ASSIGN_TO', 'TKNODE', 'HOSTNAME',
		'CUSTOMER_TYPE', 'EXTERNALSYSTEM_TICKETID', 'ROOTCAUSE', 'RESOLUTION', 'GAUL', 'TICKET_DETAILS', 'C_PARENT_ID',
		'CONTACT_EMAIL', 'ISOBSOLETE', 'C_RESOLVE_DATE', 'C_PENDING_STATUS', 'C_DESCRIPTION_ASSIGMENT',
		'C_DESCRIPTION_SERVICEID', 'TTR_END_TO_END', 'C_MYCX_RESULT', 'C_HOSTNAME_OLT', 'C_GUARANTE_STATUS',
		'C_SERVICE_CATEGORY', 'SERVICE_IMPACT_GAMAS', 'C_BOOKING_DATE', 'C_SLG_TTR', 'C_PRIORITY', 'C_WORKING_HOUR',
		'C_PACKAGE', 'C_REALM', 'C_IBOOSTER_ALERT_ID', 'TOTAL_SERVICE_INDIBIZ', 'TOTAL_SERVICE_INDIHOME',
		'TOTAL_SERVICE_NODEB', 'TOTAL_ALL_SERVICE', 'TOTAL_LIS_INDIHOME', 'TOTAL_LIS_INDIBIZ', 'TOTAL_SERVICE_DATIN',
		'TOTAL_SERVICE_VULA', 'TOTAL_SERVICE_SDWAN', 'TOTAL_SERVICE_WIFI', 'C_SOLUTION_DESCRIPTION', 'C_AREA_TIF',
		'C_DISTRICT_TIF', 'C_REGIONAL_TIF', 'C_TSC_RESULT', 'C_SCC_RESULT', 'C_TSC_RESULT_CATEGORY', 'C_SLG_NCX',
		'inserted_date', 'C_CTS_CAUSE', 'C_CTS_RESOLUTION', 'JML_TIKET_ANAK_GAMAS', 'C_SOLUTION_CODE',
		'TOTAL_INTERNET_INDIHOME', 'C_DC_TYPE'
	] as const;
	const originalSourcePayload: Readonly<Record<string, unknown>> = {
		...Object.fromEntries(sourceFieldNames.map((key) => [key, null])),
		Incident: incident, summary: 'SYNTHETIC FULL SOURCE ROW', Last_Work_Log_Date: '2026-12-08T21:08:15+07:00',
		last_updated_work_log: 'Synthetic Tech Closed work log',
		Segment: 3, GAUL: 0, ISOBSOLETE: 0, JML_TIKET_ANAK_GAMAS: 0,
		unknown_future_field: { marker: 'preserved', values: [null, false, 0] }
	};
	const latestSourcePayload = { ...originalSourcePayload, Status: 'CLOSED', unknown_future_field: { latest: true } };
	let runId: string | undefined;
	const [revisionBefore] = await database`SELECT revision FROM sync_revision WHERE singleton=true`;
	try {
		const [run] = await database`INSERT INTO sync_runs(stream,status) VALUES(${runStream},'running') RETURNING id`;
		runId = run.id as string;
		const derive = (state: Readonly<Record<string, unknown>>) =>
			deriveNossaTicketFields(state, createSourceVlookupResolver([]));
		const first = await writeNossaTicketBatch(database, {
			runId, stream: runStream, sourceEndpoint: 'nossa',
			observations: [{ incident, status: 'BACKEND', fields: {
				status: 'BACKEND', summary: 'SYNTHETIC SUMMARY', lastWorkLogAt: '2026-12-08T14:08:15.000000Z',
				lastUpdatedWorkLog: 'Synthetic Tech Closed work log'
			}, sourcePayload: originalSourcePayload }],
			derive
		});
		expect(first).toMatchObject({ inserted: 1, updated: 0, unchanged: 0, revisionAdvanced: true });
		const [initial] = await database`SELECT id,version,first_source_seen_at,source_endpoint,summary,last_work_log_at,last_updated_work_log,source_payload FROM tickets WHERE incident=${incident}`;
		expect(initial.source_payload).toEqual(originalSourcePayload);
		expect(Object.keys(initial.source_payload as Record<string, unknown>)).toHaveLength(sourceFieldNames.length + 1);
		expect(initial.last_work_log_at).toEqual(new Date('2026-12-08T14:08:15.000Z'));
		expect(initial.last_updated_work_log).toBe('Synthetic Tech Closed work log');

		const second = await writeNossaTicketBatch(database, {
			runId, stream: runStream, sourceEndpoint: 'nossa_closed',
			observations: [{ incident, status: 'CLOSED', fields: {
				status: 'CLOSED', summary: null, lastWorkLogAt: null, lastUpdatedWorkLog: null
			}, sourcePayload: latestSourcePayload }], derive
		});
		expect(second).toMatchObject({ inserted: 0, updated: 1, unchanged: 0, revisionAdvanced: true });
		const [changed] = await database`SELECT id,version,first_source_seen_at,source_endpoint,source_hash,summary,last_work_log_at,last_updated_work_log,source_payload FROM tickets WHERE incident=${incident}`;
		expect(changed.id).toBe(initial.id);
		expect(changed.version).toBe('2');
		expect(changed.first_source_seen_at).toEqual(initial.first_source_seen_at);
		expect(changed.source_endpoint).toBe('nossa_closed');
		expect(changed.summary).toBeNull();
		expect(changed.last_work_log_at).toBeNull();
		expect(changed.last_updated_work_log).toBeNull();
		expect(changed.source_payload).toEqual(latestSourcePayload);

		const replay = await writeNossaTicketBatch(database, {
			runId, stream: runStream, sourceEndpoint: 'nossa_closed',
			observations: [{ incident, status: 'CLOSED', fields: {
				status: 'CLOSED', summary: null, lastWorkLogAt: null, lastUpdatedWorkLog: null
			}, sourcePayload: latestSourcePayload }], derive
		});
		expect(replay).toMatchObject({ inserted: 0, updated: 0, unchanged: 1, revisionAdvanced: false });
		const [eventCount] = await database`SELECT count(*)::int AS count FROM ticket_status_events WHERE ticket_id=${changed.id}`;
		const [revision] = await database`SELECT revision FROM sync_revision WHERE singleton=true`;
		const [runCounts] = await database`SELECT pages,fetched,inserted,updated,unchanged FROM sync_runs WHERE id=${runId}::uuid`;
		expect(eventCount.count).toBe(2);
		expect(Number(revision.revision)).toBe(2);
		expect(runCounts).toMatchObject({ pages: 3, fetched: '3', inserted: '1', updated: '1', unchanged: '1' });
	} finally {
		try {
			if (runId) await database.begin(async (transaction) => {
				await transaction`DELETE FROM ticket_status_events WHERE ticket_id IN (SELECT id FROM tickets WHERE incident=${incident})`;
				await transaction`DELETE FROM tickets WHERE incident=${incident}`;
				await transaction`DELETE FROM sync_runs WHERE id=${runId}::uuid`;
			});
			if (revisionBefore) await database`UPDATE sync_revision SET revision=${revisionBefore.revision} WHERE singleton=true`;
			else await database`DELETE FROM sync_revision WHERE singleton=true`;
		} finally {
			await database.close();
		}
	}
});
