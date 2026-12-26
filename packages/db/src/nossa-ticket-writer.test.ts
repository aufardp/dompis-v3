import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createSourceVlookupResolver, deriveNossaTicketFields } from '../../contracts/src/index';
import { writeNossaTicketBatch } from './nossa-ticket-writer';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';

test.each([
	['incident_review', 'closed', 'nossa_closed', 'CLOSED'],
	['scheduled_poll', 'open', 'nossa', 'ANALYSIS'],
	['scheduled_poll', 'closed', 'nossa_closed', 'CLOSED']
] as const)('%s %s corrects imported dates once and protects later NOSSA observations', async (origin, stream, sourceEndpoint, status) => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const incident = `IMPORT-${randomUUID().slice(0, 8).toUpperCase()}`;
	const catalog = createSourceVlookupResolver([]);
	try {
		await database.begin(async tx => {
			const [ticket] = await tx`INSERT INTO tickets(incident,status,lifecycle,data_origin,migrated_at,status_at,
				reported_at,closed_at,operational_bucket,kpi_seg,rule_version)
				VALUES(${incident},'BACKEND','open','legacy',now(),'2026-12-08T00:00:00+07','2026-12-08T00:00:00+07',
					'2026-08-12T00:29:26+07','unknown','unknown','legacy-import-v1') RETURNING id`;
			const [run] = await tx`INSERT INTO sync_runs(stream,origin,status)
				VALUES(${stream},${origin},'running') RETURNING id`;
			const reportedAt = '2026-08-12T02:31:49Z';
			const statusAt = '2026-08-12T03:06:37Z';
			const input = {
				runId: run.id as string, stream, sourceEndpoint,
				...(origin === 'incident_review' ? { reportIncident: incident } : {}),
				derive: (state: Readonly<Record<string, unknown>>) => deriveNossaTicketFields(state, catalog),
				observations: [{ incident, status, fields: { status, reportedAt, statusAt, sourceUpdatedAt: statusAt } }]
			};
			expect(await writeNossaTicketBatch(database, input, tx)).toMatchObject({
				updated: 1, ...(origin === 'incident_review' ? { incidentDecision: { kind: 'updated' } } : {})
			});
			const [saved] = await tx`SELECT id,status,lifecycle,reported_at,status_at,first_source_seen_at FROM tickets WHERE incident=${incident}`;
			expect(saved).toMatchObject({ id: ticket.id, status, lifecycle: stream,
				reported_at: new Date(reportedAt), status_at: new Date(statusAt), first_source_seen_at: expect.any(Date) });
			expect(await writeNossaTicketBatch(database, {
				...input, observations: [{ incident, status: 'BACKEND', fields: { status: 'BACKEND', statusAt: reportedAt } }]
			}, tx)).toMatchObject({
				updated: 0, unchanged: 1, revisionAdvanced: false,
				...(origin === 'incident_review' ? { incidentDecision: { kind: 'rejected', reason: 'stale_status_date' } } : {})
			});
			await tx`DELETE FROM ticket_status_events WHERE ticket_id=${ticket.id}::uuid`;
			await tx`DELETE FROM tickets WHERE id=${ticket.id}::uuid`;
			await tx`DELETE FROM sync_runs WHERE id=${run.id}::uuid`;
		});
	} finally {
		await database.close();
	}
});

test('maps unique active workzones and leaves ambiguous or inactive codes outside ticket scope', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const key = `MAP-${randomUUID().slice(0, 8).toUpperCase()}`;
	const incidents = [`${key}-UNIQUE`, `${key}-NEW`, `${key}-AMBIGUOUS`, `${key}-INACTIVE`] as const;
	const catalog = createSourceVlookupResolver([]);
	const [revisionBefore] = await database`SELECT revision FROM sync_revision WHERE singleton=true`;
	let runId: string | undefined;
	try {
		const [area] = await database`INSERT INTO areas(code,name) VALUES(${key},${key}) RETURNING id`;
		const [region] = await database`INSERT INTO regions(area_id,code,name) VALUES(${area.id},${key},${key}) RETURNING id`;
		const [branch] = await database`INSERT INTO branches(region_id,code,name) VALUES(${region.id},${key},${key}) RETURNING id`;
		const [active] = await database`INSERT INTO service_areas(branch_id,code,name)
			VALUES(${branch.id},${key},${key}) RETURNING id`;
		const [inactive] = await database`INSERT INTO service_areas(branch_id,code,name,active)
			VALUES(${branch.id},${key + '-OFF'},${key},false) RETURNING id`;
		const uniqueCode = `${key}-A`;
		const ambiguousCode = `${key}-B`;
		const inactiveCode = `${key}-C`;
		const [unique] = await database`INSERT INTO workzones(service_area_id,code,name)
			VALUES(${active.id},${uniqueCode},${key}) RETURNING id`;
		await database`INSERT INTO workzones(service_area_id,code,name) VALUES
			(${active.id},${ambiguousCode},${key}),
			(${inactive.id},${ambiguousCode.toLowerCase()},${key}),
			(${inactive.id},${inactiveCode},${key})`;
		const [run] = await database`INSERT INTO sync_runs(stream,status) VALUES('open','running') RETURNING id`;
		runId = run.id as string;
		const [existing] = await database`INSERT INTO tickets(incident,status,lifecycle,data_origin,migrated_at,
			source_workzone,operational_bucket,kpi_seg,rule_version)
			VALUES(${incidents[0]},'BACKEND','open','legacy',clock_timestamp(),${uniqueCode},'unknown','unknown','synthetic')
			RETURNING id`;

		const observe = (incident: string, sourceWorkzone?: string | null) => ({
			incident, status: 'BACKEND',
			fields: { status: 'BACKEND', ...(sourceWorkzone === undefined ? {} : { sourceWorkzone }) }
		});
		const write = (observations: ReturnType<typeof observe>[]) => writeNossaTicketBatch(database, {
			runId: run.id as string, stream: 'open', sourceEndpoint: 'nossa', observations,
			derive: state => deriveNossaTicketFields(state, catalog)
		});
		const observations = [
			observe(incidents[0], ` ${uniqueCode.toLowerCase()} `),
			observe(incidents[1], uniqueCode),
			observe(incidents[2], ambiguousCode),
			observe(incidents[3], inactiveCode)
		];
		const result = await write(observations);
		expect(result).toMatchObject({ inserted: 3, updated: 1, revisionAdvanced: true });
		const rows = await database`SELECT id, workzone_id, quality_flags FROM tickets
			WHERE incident = ANY(${incidents}::text[]) ORDER BY array_position(${incidents}::text[], incident)`;
		expect(rows[0]).toMatchObject({ id: existing.id, workzone_id: unique.id, quality_flags: [] });
		expect(rows[1]).toMatchObject({ workzone_id: unique.id, quality_flags: [] });
		for (const row of rows.slice(2)) {
			expect(row).toMatchObject({ workzone_id: null, quality_flags: ['unmapped_workzone'] });
		}
		expect(await write(observations)).toMatchObject({ unchanged: 4, revisionAdvanced: false });
		await write([observe(incidents[0])]);
		const [preserved] = await database`SELECT id, workzone_id FROM tickets WHERE incident=${incidents[0]}`;
		expect(preserved).toEqual({ id: existing.id, workzone_id: unique.id });
		expect(await write([observe(incidents[0], null)])).toMatchObject({ updated: 1 });
		const [cleared] = await database`SELECT id, workzone_id FROM tickets WHERE incident=${incidents[0]}`;
		expect(cleared).toEqual({ id: existing.id, workzone_id: null });
	} finally {
		try {
			await database`DELETE FROM ticket_status_events WHERE ticket_id IN (
				SELECT id FROM tickets WHERE incident=ANY(${incidents}::text[]))`;
			await database`DELETE FROM tickets WHERE incident=ANY(${incidents}::text[])`;
			if (runId) await database`DELETE FROM sync_runs WHERE id=${runId}::uuid`;
			await database`DELETE FROM workzones WHERE name=${key}`;
			await database`DELETE FROM service_areas WHERE name=${key}`;
			await database`DELETE FROM branches WHERE name=${key}`;
			await database`DELETE FROM regions WHERE name=${key}`;
			await database`DELETE FROM areas WHERE name=${key}`;
			if (revisionBefore) await database`UPDATE sync_revision SET revision=${revisionBefore.revision} WHERE singleton=true`;
			else await database`DELETE FROM sync_revision WHERE singleton=true`;
		} finally {
			await database.close();
		}
	}
});

test.each(['scheduled_poll', 'incident_review'] as const)('%s prefers NOSSA Closed on a status tie and skips exact replay', async (origin) => {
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
		const [run] = await database`INSERT INTO sync_runs(stream,origin,status) VALUES(${runStream},${origin},'running') RETURNING id`;
		runId = run.id as string;
		const derive = (state: Readonly<Record<string, unknown>>) =>
			deriveNossaTicketFields(state, createSourceVlookupResolver([]));
		const first = await writeNossaTicketBatch(database, {
			runId, stream: runStream, sourceEndpoint: 'nossa',
			observations: [{ incident, status: 'BACKEND', fields: {
				status: 'BACKEND', statusAt: '2026-12-08T15:00:00Z', summary: 'SYNTHETIC SUMMARY', lastWorkLogAt: '2026-12-08T14:08:15.000000Z',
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
			...(origin === 'incident_review' ? { reportIncident: incident } : {}),
			observations: [{ incident, status: 'CLOSED', fields: {
				status: 'CLOSED', statusAt: '2026-12-08T15:00:00Z', summary: null, lastWorkLogAt: null, lastUpdatedWorkLog: null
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
				status: 'CLOSED', statusAt: '2026-12-08T15:00:00Z', summary: null, lastWorkLogAt: null, lastUpdatedWorkLog: null
			}, sourcePayload: latestSourcePayload }], derive
		});
		expect(replay).toMatchObject({ inserted: 0, updated: 0, unchanged: 1, revisionAdvanced: false });
		const [eventCount] = await database`SELECT count(*)::int AS count FROM ticket_status_events WHERE ticket_id=${changed.id}`;
		const [revision] = await database`SELECT revision FROM sync_revision WHERE singleton=true`;
		const [runCounts] = await database`SELECT pages,fetched,inserted,updated,unchanged FROM sync_runs WHERE id=${runId}::uuid`;
		expect(eventCount.count).toBe(2);
		expect(Number(revision.revision)).toBe(Number(revisionBefore?.revision ?? 0) + 2);
		expect(runCounts).toMatchObject({ pages: 3, fetched: '3', inserted: '1', updated: '1', unchanged: '1' });
		const conflict = await writeNossaTicketBatch(database, {
			runId, stream: runStream, sourceEndpoint: 'nossa', reportIncident: incident,
			observations: [{ incident, status: 'BACKEND', fields: { status: 'BACKEND', statusAt: '2026-12-08T15:00:00Z' } }],
			derive
		});
		expect(conflict.incidentDecision).toEqual({ kind: 'rejected', reason: 'conflicting_status_date' });
		expect(conflict.revisionAdvanced).toBe(false);
		const [preserved] = await database`SELECT status,version FROM tickets WHERE id=${changed.id}::uuid`;
		expect(preserved).toEqual({ status: 'CLOSED', version: '2' });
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
