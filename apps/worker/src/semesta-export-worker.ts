import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, lstat, mkdir, rename, rm, stat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import archiver from 'archiver';
import ExcelJS from 'exceljs';
import type { SQL } from 'bun';
import { drizzle } from 'drizzle-orm/bun-sql';
import { loadActiveUserAuthorizationContext, getSemestaExportJobForCreator, listUnexpiredSemestaExportArtifactKeys, listSemestaExportRows, listSemestaSourceExportRows, claimSemestaExportJob, completeSemestaExportJob, expireSemestaExportJobs, failSemestaExportJob, reportSemestaExportProgress, schema, type SemestaExportFilters, type TicketListFilters } from '@dompis/db';
import { resolveSemestaFilters } from '../../api/src/semesta-filters';

const PAGE_SIZE = 1000;
const SOURCE_PAGE_SIZE = 100;
const POLL_MS = 1500;
const EXPORT_READER_PERMISSION = 'tickets.read';
const SOURCE_EXPORT_PERMISSION = 'sync.manage';
const headers = ['Ticket', 'Summary', 'Reported Date', 'Owner Group', 'Customer Segment', 'Service Type', 'Witel', 'Workzone', 'Status', 'Status Date', 'Ticket ID Gamas', 'Contact Phone', 'Contact Name', 'Booking Date', 'Source Ticket', 'Channel', 'Customer Type', 'Customer Name', 'Service No', 'Incident Domain', 'Symptom', 'Solution', 'Description Actual Solution', 'Description Solution Dompis', 'Device Name', 'Worklog Summary', 'Classification Flag', 'Realm', 'TSC Result', 'SCC Result', 'SN ONT', 'Tipe ONT', 'RK Information', 'Classification Path', 'LAPUL', 'GAUL', 'ONU RX', 'Pending Reason', 'Guarantee Status', 'Status Insera', 'Status Dompis', 'Jenis Tiket 1', 'Jenis Tiket 2', 'Address', 'Flagging Manja', 'Flagging', 'Pending Dompis', 'SQM Update Reason', 'RCA', 'Sub RCA', 'Technician', 'Technician User ID', 'Closed At', 'Age / SLA'];
const jakartaDateTime = new Intl.DateTimeFormat('id-ID', {
	timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const statusLabels: Record<string, string> = { open: 'Open', assigned: 'Assigned', on_progress: 'On Progress', pending: 'Pending', escalated: 'Escalated', cancelled: 'Cancelled', close: 'Close', closed: 'Closed' };
type Db = ReturnType<typeof drizzle<typeof schema>>;

function safeCell(value: string): string { return /^[\s\u0000-\u001f]*[=+@-]/.test(value) ? `'${value}` : value; }
function csvRow(values: readonly string[]): string {
	return `${values.map((value) => { const safe = safeCell(value); return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; }).join(',')}\r\n`;
}
function asRow(row: Awaited<ReturnType<typeof listSemestaExportRows>>[number], asOf: Date): string[] {
	const raw = row.sourcePayload && typeof row.sourcePayload === 'object' && !Array.isArray(row.sourcePayload)
		? row.sourcePayload as Record<string, unknown> : {};
	const get = (...keys: string[]): string => {
		for (const key of keys) {
			const value = raw[key];
			if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
		}
		return '';
	};
	const date = (value: Date | null): string => value ? jakartaDateTime.format(value) : '';
	const statusLabel = (value: string): string => statusLabels[value.trim().toLowerCase()] ?? value;
	const flaggingManja = row.flaggingManja ?? get('flagging_manja', 'Flagging_Manja');
	const manjaCode = flaggingManja.trim().toUpperCase();
	const gamas = (row.gamasIncident ?? get('Induk_gamas', 'Ticket_ID_Gamas')).trim().toLowerCase();
	const flagging = ['P1', 'P+', 'EXPIRED'].includes(manjaCode) ? manjaCode
		: row.guaranteeStatus?.trim().toLowerCase() === 'guarantee' ? 'FFG'
			: gamas && !['-', '--', 'null', 'undefined', 'n/a', 'na'].includes(gamas) ? 'GAMAS' : '';
	const ageEnd = row.lifecycle === 'closed' ? row.resolvedAt : asOf;
	const ageHours = row.reportedAt && ageEnd ? Math.max(0, Math.floor((ageEnd.getTime() - row.reportedAt.getTime()) / 3_600_000)) : null;
	const age = ageHours === null ? '' : ageHours >= 24 ? `${Math.floor(ageHours / 24)}d ${ageHours % 24}h` : `${ageHours}h`;
	const values = [row.incident, row.summary ?? get('Summary', 'summary'), date(row.reportedAt), row.ownerGroup ?? get('Owner_Group', 'Owner Group'),
		row.customerSegment ?? get('Customer_Segment', 'customer_segment'), row.serviceType ?? get('service_type', 'Service_Type'),
		row.sourceWitel ?? get('witel', 'Witel'), row.sourceWorkzone ?? row.workzoneName, statusLabel(row.status), date(row.statusAt),
		row.gamasIncident ?? get('Induk_gamas', 'Ticket_ID_Gamas'), get('Contact_Phone', 'contact_phone', 'Contact Phone'),
		get('Contact_Name', 'contact_name', 'Contact Name'), date(row.bookingAt), row.sourceTicket ?? get('Source', 'Source_Ticket'),
		row.channel ?? get('channel'), row.customerType ?? get('CUSTOMER_TYPE', 'Customer_Type'), get('Customer_Name', 'customer_name'),
		row.serviceNo ?? get('service_no'), get('Incident_Domain', 'incident_domain'), row.symptom ?? get('Symptom'),
		get('Solution', 'solution'), row.actualSolution ?? get('Actual_Solution', 'Description_Actual_Solution'),
		get('Description_Solution_Dompis', 'description_solution_dompis'), get('Device_Name', 'device_name'),
		get('Worklog_Summary', 'worklog_summary', 'last_updated_work_log'), row.classificationFlag ?? get('Classification_Flag'),
		row.realm ?? get('C_REALM', 'Realm'), get('TSC_Result', 'tsc_result'), get('SCC_Result', 'scc_result'),
		get('SN_ONT', 'sn_ont'), get('Tipe_ONT', 'tipe_ont'), get('RK_Information', 'rk_information'),
		get('Classification_Path', 'classification_path'), get('LAPUL'), get('GAUL'), get('ONU_RX', 'onu_rx'),
		row.pendingReason ?? get('Pending_Reason', 'pending_reason'), row.guaranteeStatus ?? get('C_GUARANTE_STATUS'),
		statusLabel(row.status), statusLabel(get('status_update', 'Status_Dompis')), row.jenisTiket1 ?? get('Jenis_Tiket_1'),
		row.jenisTiket2 ?? get('Jenis_Tiket_2'), get('Address', 'alamat'), row.flaggingManja ?? get('Flagging_Manja'),
		flagging, get('Pending_Dompis', 'pending_dompis'), row.sqmUpdateReason ?? get('sqm_update_reason'),
		get('RCA'), get('Sub_RCA', 'sub_rca'), '', '', date(row.closedAt), age];
	return values.map((value) => safeCell(String(value ?? '')));
}
function monthName(date: Date | null): string { return date ? date.toISOString().slice(0, 7) : 'Tanpa tanggal'; }
function safeDriverCode(error: unknown): string | undefined {
	return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code) ? error.code : undefined;
}
async function removeExportFile(path: string, jobId: string): Promise<void> {
	try { await rm(path, { force: true }); }
	catch (error: unknown) {
		console.error({ event: 'semesta_export_artifact_cleanup_failed', jobId, ...(safeDriverCode(error) ? { driverErrorCode: safeDriverCode(error) } : {}) });
	}
}
function decodeJobFilters(value: unknown): SemestaExportFilters {
	let parsed: unknown = value;
	if (typeof parsed === 'string') {
		try { parsed = JSON.parse(parsed) as unknown; }
		catch { throw new Error('export_filters_invalid'); }
	}
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('export_filters_invalid');
	const filters = parsed as Partial<SemestaExportFilters>;
	if (filters.report !== undefined && filters.report !== 'detail_wo_hi') throw new Error('export_filters_invalid');
	if (filters.report === 'detail_wo_hi') {
		if ((filters.operationalStatusDayVersion !== undefined && filters.operationalStatusDayVersion !== 1) ||
			typeof filters.resolvedAtFrom !== 'string' || typeof filters.resolvedAtBefore !== 'string' ||
			!Number.isSafeInteger(filters.expectedRows) || (filters.expectedRows ?? -1) < 0 ||
			!Number.isFinite(Date.parse(filters.resolvedAtFrom)) || !Number.isFinite(Date.parse(filters.resolvedAtBefore)) ||
			Date.parse(filters.resolvedAtBefore) - Date.parse(filters.resolvedAtFrom) !== 86_400_000) throw new Error('export_filters_invalid');
		return filters as SemestaExportFilters;
	}
	return filters as SemestaExportFilters;
}
function newMonthSheet(workbook: ExcelJS.stream.xlsx.WorkbookWriter, month: string, suffix: number): ExcelJS.Worksheet {
	const name = suffix === 1 ? month : `${month} (${suffix})`;
	const sheet = workbook.addWorksheet(name);
	sheet.addRow(headers).commit();
	return sheet;
}

function createZipEntry(tempPath: string, entryName: string) {
	const output = createWriteStream(tempPath, { mode: 0o600 });
	const archive = archiver('zip', { zlib: { level: 6 } });
	const entry = new PassThrough();
	const completion = once(output, 'close');
	let rejectFailure: (reason?: unknown) => void = () => undefined;
	const failure = new Promise<never>((_resolve, reject) => { rejectFailure = reject; });
	void completion.catch(() => undefined);
	void failure.catch(() => undefined);
	output.on('error', rejectFailure);
	entry.on('error', rejectFailure);
	archive.on('error', (error) => {
		rejectFailure(error);
		entry.destroy(error);
		output.destroy(error);
	});
	archive.pipe(output);
	archive.append(entry, { name: entryName });
	return { output, archive, entry, completion, failure, rejectFailure };
}

async function writeZipChunk(zip: ReturnType<typeof createZipEntry>, chunk: string): Promise<void> {
	if (!zip.entry.write(chunk)) await Promise.race([once(zip.entry, 'drain').then(() => undefined), zip.failure]);
}

async function finishZipEntry(zip: ReturnType<typeof createZipEntry>): Promise<void> {
	zip.entry.end();
	await zip.archive.finalize();
	await Promise.race([zip.completion.then(() => undefined), zip.failure]);
}

async function abortZipEntry(zip: ReturnType<typeof createZipEntry>, error: unknown): Promise<void> {
	zip.rejectFailure(error);
	zip.entry.destroy(error instanceof Error ? error : new Error('export_stream_failed'));
	zip.archive.destroy(error instanceof Error ? error : new Error('export_stream_failed'));
	zip.output.destroy(error instanceof Error ? error : new Error('export_stream_failed'));
	await zip.completion.catch(() => undefined);
}

async function writeCsvZip(db: Db, job: typeof schema.semestaExportJobs.$inferSelect, context: NonNullable<Awaited<ReturnType<typeof loadActiveUserAuthorizationContext>>>, filters: TicketListFilters, tempPath: string, workerId: string): Promise<number> {
	const entryName = job.filters.report === 'detail_wo_hi' ? 'detail-wo-hi.csv' : 'semesta.csv';
	const zip = createZipEntry(tempPath, entryName);
	let position: { reportedAt: string | null; incident: string } | undefined;
	let total = 0;
	const asOf = new Date();
	try {
		await writeZipChunk(zip, '\uFEFF' + csvRow(headers));
		for (;;) {
			const rows = await listSemestaExportRows(db, context, filters, position, PAGE_SIZE);
			const expectedRows = job.filters.report === 'detail_wo_hi' ? job.filters.expectedRows : undefined;
			if (expectedRows !== undefined && total + rows.length > expectedRows) throw new Error('detail_wo_hi_row_count_changed');
			for (const row of rows) {
				await writeZipChunk(zip, csvRow(asRow(row, asOf)));
				total += 1;
			}
			const last = rows.at(-1);
			if (!last || rows.length < PAGE_SIZE) break;
			position = { reportedAt: last.reportedAtCursor, incident: last.incident };
			if (!await reportSemestaExportProgress(db, job.id, workerId, total)) throw new Error('export_lease_lost');
		}
		await finishZipEntry(zip);
		return total;
	} catch (error) {
		await abortZipEntry(zip, error);
		throw error;
	}
}

async function writeXlsx(db: Db, job: typeof schema.semestaExportJobs.$inferSelect, context: NonNullable<Awaited<ReturnType<typeof loadActiveUserAuthorizationContext>>>, filters: TicketListFilters, tempPath: string, workerId: string): Promise<number> {
	const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: tempPath, useStyles: false, useSharedStrings: false, zip: { zlib: { level: 6 } } });
	let sheet: ExcelJS.Worksheet | undefined;
	let currentMonth = '';
	let sheetPart = 1;
	let rowsInSheet = 0;
	let total = 0;
	let position: { reportedAt: string | null; incident: string } | undefined;
	const asOf = new Date();
	for (;;) {
		const rows = await listSemestaExportRows(db, context, filters, position, PAGE_SIZE);
		for (const row of rows) {
			const month = monthName(row.reportedAt);
			if (!sheet || month !== currentMonth) { currentMonth = month; sheetPart = 1; rowsInSheet = 0; sheet = newMonthSheet(workbook, month, sheetPart); }
			if (rowsInSheet >= 1_048_575) { sheetPart += 1; rowsInSheet = 0; sheet = newMonthSheet(workbook, month, sheetPart); }
			sheet.addRow(asRow(row, asOf)).commit();
			rowsInSheet += 1;
			total += 1;
		}
		const last = rows.at(-1);
		if (!last || rows.length < PAGE_SIZE) break;
		position = { reportedAt: last.reportedAtCursor, incident: last.incident };
		if (!await reportSemestaExportProgress(db, job.id, workerId, total)) throw new Error('export_lease_lost');
	}
	if (!sheet) sheet = newMonthSheet(workbook, 'Tanpa tanggal', 1);
	await workbook.commit();
	return total;
}

async function writeSourcePayloadZip(db: Db, job: typeof schema.semestaExportJobs.$inferSelect, context: NonNullable<Awaited<ReturnType<typeof loadActiveUserAuthorizationContext>>>, filters: TicketListFilters, tempPath: string, workerId: string, format: 'csv' | 'jsonl'): Promise<number> {
	const zip = createZipEntry(tempPath, `nossa-source.${format}`);
	let position: string | undefined;
	let total = 0;
	try {
		if (format === 'csv') await writeZipChunk(zip, '\uFEFF' + csvRow(['incident', 'source_endpoint', 'data_json']));
		for (;;) {
			const rows = await listSemestaSourceExportRows(db, context, filters, position, SOURCE_PAGE_SIZE);
			for (const row of rows) {
				const line = format === 'csv'
					? csvRow([row.incident, row.sourceEndpoint ?? '', JSON.stringify(row.sourcePayload)])
					: JSON.stringify({ incident: row.incident, sourceEndpoint: row.sourceEndpoint, data: row.sourcePayload }) + '\n';
				await writeZipChunk(zip, line);
				total += 1;
			}
			const last = rows.at(-1);
			if (!last || rows.length < SOURCE_PAGE_SIZE) break;
			position = last.id;
			if (!await reportSemestaExportProgress(db, job.id, workerId, total)) throw new Error('export_lease_lost');
		}
		zip.archive.append(JSON.stringify({ format: `dompis-nossa-source-${format}-v1`, rows: total, generatedAt: new Date().toISOString() }) + '\n', { name: 'manifest.json' });
		await finishZipEntry(zip);
		return total;
	} catch (error) {
		await abortZipEntry(zip, error);
		throw error;
	}
}

function filtersForJob(filters: SemestaExportFilters): TicketListFilters {
	if (filters.report === 'detail_wo_hi') {
		if (!filters.resolvedAtFrom || !filters.resolvedAtBefore) throw new Error('export_filters_invalid');
		const from = new Date(filters.resolvedAtFrom);
		const before = new Date(filters.resolvedAtBefore);
		return {
			population: 'current', resolvedAtFrom: from, resolvedAtBefore: before,
			...(filters.operationalStatusDayVersion === 1 ? { operationalStatusDay: { from, before } } : {})
		};
	}
	const reportedDateFrom = filters.reportedDateFrom ?? filters.dateFrom;
	const reportedDateTo = filters.reportedDateTo ?? filters.dateTo;
	return resolveSemestaFilters({ period: 'all',
		...(reportedDateFrom && reportedDateTo ? { reportedDateFrom, reportedDateTo } : {}),
		...(filters.statusDateFrom && filters.statusDateTo ? { statusDateFrom: filters.statusDateFrom, statusDateTo: filters.statusDateTo } : {}),
		...(filters.lifecycle ? { lifecycle: filters.lifecycle } : {}), ...(filters.status ? { status: filters.status } : {}),
		...(filters.bucket ? { bucket: filters.bucket as TicketListFilters['bucket'] } : {}), ...(filters.kpiSeg ? { kpiSeg: filters.kpiSeg } : {}),
		...(filters.jenisTiket1 ? { jenisTiket1: filters.jenisTiket1 } : {}), ...(filters.jenisTiket2 ? { jenisTiket2: filters.jenisTiket2 } : {}),
		...(filters.classificationFlag ? { classificationFlag: filters.classificationFlag } : {}), ...(filters.incident ? { incident: filters.incident } : {}),
		...(filters.areaId ? { areaId: filters.areaId } : {}), ...(filters.regionId ? { regionId: filters.regionId } : {}),
		...(filters.branchId ? { branchId: filters.branchId } : {}), ...(filters.serviceAreaId ? { serviceAreaId: filters.serviceAreaId } : {}),
		...(filters.workzoneId ? { workzoneId: filters.workzoneId } : {}) }).filters;
}

async function processJob(db: Db, job: typeof schema.semestaExportJobs.$inferSelect, workerId: string, directory: string): Promise<void> {
	const tempPath = join(directory, `${job.id}.${workerId}.partial`);
	const extension = job.format === 'xlsx' ? 'xlsx' : job.format === 'source_zip' ? 'source.zip' : 'csv.zip';
	const artifactKey = `${job.id}.${workerId}.${extension}`;
	let artifactPath: string | null = null;
	let stage = 'authorization_preflight';
	try {
		const authorization = await loadActiveUserAuthorizationContext(db, job.createdBy);
		if (!authorization || !authorization.permissions.has(EXPORT_READER_PERMISSION) || authorization.scopeVersion !== job.scopeVersion ||
			!authorization.globalScope || !authorization.permissions.has(SOURCE_EXPORT_PERMISSION)) throw new Error('authorization_changed');
		stage = 'filter_validation';
		const storedFilters = decodeJobFilters(job.filters);
		if (storedFilters.report === 'detail_wo_hi' && job.format !== 'csv_zip') throw new Error('export_filters_invalid');
		if (storedFilters.sourceFileFormat !== undefined && (job.format !== 'source_zip' ||
			(storedFilters.sourceFileFormat !== 'csv' && storedFilters.sourceFileFormat !== 'jsonl'))) throw new Error('export_filters_invalid');
		const filters = filtersForJob(storedFilters);
		stage = 'file_generation';
		const count = job.format === 'xlsx'
			? await writeXlsx(db, job, authorization, filters, tempPath, workerId)
			: job.format === 'source_zip'
				? await writeSourcePayloadZip(db, job, authorization, filters, tempPath, workerId, storedFilters.sourceFileFormat ?? 'jsonl')
				: await writeCsvZip(db, job, authorization, filters, tempPath, workerId);
		if (storedFilters.report === 'detail_wo_hi' && count !== storedFilters.expectedRows) throw new Error('detail_wo_hi_row_count_changed');
		stage = 'file_finalize';
		const fileInfo = await stat(tempPath);
		artifactPath = join(directory, artifactKey);
		await rename(tempPath, artifactPath);
		stage = 'job_completion';
		const saved = await completeSemestaExportJob(db, { id: job.id, workerId, artifactKey, fileSize: fileInfo.size, rowsWritten: count });
		if (!saved) { await removeExportFile(artifactPath, job.id); artifactPath = null; }
	} catch (error) {
		await removeExportFile(tempPath, job.id);
		if (artifactPath) {
			let persisted = false;
			try {
				const latest = await getSemestaExportJobForCreator(db, job.id, job.createdBy);
				persisted = latest?.status === 'succeeded' && latest.artifactKey === artifactKey;
			} catch (reconcileError: unknown) {
				console.error({ event: 'semesta_export_completion_reconcile_failed', jobId: job.id, ...(safeDriverCode(reconcileError) ? { driverErrorCode: safeDriverCode(reconcileError) } : {}) });
			}
			if (!persisted) await removeExportFile(artifactPath, job.id);
		}
		try {
			const failureCode = error instanceof Error && error.message === 'authorization_changed' ? 'authorization_changed'
				: error instanceof Error && error.message === 'detail_wo_hi_row_count_changed' ? 'row_count_changed' : 'export_failed';
			await failSemestaExportJob(db, job.id, workerId, failureCode);
		} catch (failureError: unknown) {
			console.error({ event: 'semesta_export_job_failure_record_failed', jobId: job.id, ...(safeDriverCode(failureError) ? { driverErrorCode: safeDriverCode(failureError) } : {}) });
		}
		const driverCode = safeDriverCode(error);
		console.error({ event: 'semesta_export_job_failed', jobId: job.id, stage, ...(driverCode ? { driverErrorCode: driverCode } : {}) });
	}
}

export async function runSemestaExportWorker(sqlClient: SQL, signal: AbortSignal): Promise<void> {
	const directory = Bun.env.SEMESTA_EXPORT_DIR;
	if (!directory) throw new Error('semesta_export_dir_missing');
	await mkdir(directory, { recursive: true, mode: 0o700 });
	const linkInfo = await lstat(directory);
	if (!linkInfo.isDirectory() || linkInfo.isSymbolicLink()) throw new Error('semesta_export_dir_permissions_invalid');
	await chmod(directory, 0o700);
	const directoryStat = await stat(directory);
	const runnerUid = process.getuid?.();
	if (!directoryStat.isDirectory() || (directoryStat.mode & 0o077) !== 0 || (runnerUid !== undefined && directoryStat.uid !== runnerUid)) throw new Error('semesta_export_dir_permissions_invalid');
	const db = drizzle({ client: sqlClient, schema });
	const workerId = randomUUID();
	while (!signal.aborted) {
		try {
			const artifactKeys = await expireSemestaExportJobs(db);
			for (const key of artifactKeys) if (/^[0-9a-f-]{36}\.[0-9a-f-]{36}\.(xlsx|csv\.zip|source\.zip)$/.test(key)) await removeExportFile(join(directory, key), key.slice(0, 36));
			const referencedArtifacts = new Set(await listUnexpiredSemestaExportArtifactKeys(db));
			const staleBefore = Date.now() - 24 * 60 * 60 * 1000;
			const orphanBefore = Date.now() - 60 * 60 * 1000;
			for (const entry of await readdir(directory, { withFileTypes: true })) {
				if (!entry.isFile()) continue;
				const entryStat = await stat(join(directory, entry.name));
				const isPartial = /^[0-9a-f-]{36}\.[0-9a-f-]{36}\.partial$/.test(entry.name);
				const isArtifact = /^[0-9a-f-]{36}\.[0-9a-f-]{36}\.(xlsx|csv\.zip|source\.zip)$/.test(entry.name);
				if ((isPartial && entryStat.mtimeMs < staleBefore) || (isArtifact && (entryStat.mtimeMs < staleBefore || (!referencedArtifacts.has(entry.name) && entryStat.mtimeMs < orphanBefore)))) {
					await removeExportFile(join(directory, entry.name), entry.name.slice(0, 36));
				}
			}
			const job = await claimSemestaExportJob(db, workerId);
			if (job) await processJob(db, job, workerId, directory);
			else await new Promise<void>((resolve) => {
				const timer = setTimeout(resolve, POLL_MS);
				signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
			});
		} catch {
			console.error({ event: 'semesta_export_worker_iteration_failed' });
			await new Promise<void>((resolve) => setTimeout(resolve, 5000));
		}
	}
}
