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
import { loadActiveUserAuthorizationContext, listSemestaExportRows, claimSemestaExportJob, completeSemestaExportJob, expireSemestaExportJobs, failSemestaExportJob, reportSemestaExportProgress, schema, type SemestaExportFilters, type TicketListFilters } from '@dompis/db';
import { calculateTicketTtrView } from '../../api/src/ticket-ttr-view';
import { resolveSemestaFilters } from '../../api/src/semesta-filters';

const PAGE_SIZE = 1000;
const POLL_MS = 1500;
const EXPORT_READER_PERMISSION = 'tickets.read';
const headers = ['Incident', 'Status', 'Lifecycle', 'OperationalBucket', 'JenisTiket1', 'JenisTiket2', 'ReportedAt', 'BookingAt', 'ResolvedAt', 'ClosedAt', 'DisplayedMaxTtrAt', 'WorkzoneCode', 'WorkzoneName', 'ServiceArea', 'Branch'];
type Db = ReturnType<typeof drizzle<typeof schema>>;

function dateCell(value: Date | null): string { return value?.toISOString() ?? ''; }
function safeCell(value: string): string { return /^[\s\u0000-\u001f]*[=+@-]/.test(value) ? `'${value}` : value; }
function csvRow(values: readonly string[]): string {
	return `${values.map((value) => { const safe = safeCell(value); return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; }).join(',')}\r\n`;
}
function asRow(row: Awaited<ReturnType<typeof listSemestaExportRows>>[number], asOf: Date): string[] {
	const ttr = calculateTicketTtrView({ status: row.status, customerSegment: row.customerSegment, customerType: row.customerType,
		ticketTypeOne: row.jenisTiket1, ticketTypeTwo: row.jenisTiket2, ticketIdGamas: row.gamasIncident,
		bookingDateUtc: row.bookingAtTtr, reportedDateUtc: row.reportedAtCursor, resolveDateUtc: row.resolvedAtTtr,
		guaranteeStatus: row.guaranteeStatus, flaggingManja: row.flaggingManja }, asOf);
	return [row.incident, row.status, row.lifecycle, row.bucket, row.jenisTiket1 ?? '', row.jenisTiket2 ?? '',
		dateCell(row.reportedAt), dateCell(row.bookingAt), dateCell(row.resolvedAt), dateCell(row.closedAt),
		ttr.displayedMaxTtrAt ?? '', row.workzoneCode, row.workzoneName, row.serviceAreaName, row.branchName].map(safeCell);
}
function monthName(date: Date | null): string { return date ? date.toISOString().slice(0, 7) : 'Tanpa tanggal'; }
function newMonthSheet(workbook: ExcelJS.stream.xlsx.WorkbookWriter, month: string, suffix: number): ExcelJS.Worksheet {
	const name = suffix === 1 ? month : `${month} (${suffix})`;
	const sheet = workbook.addWorksheet(name);
	sheet.addRow(headers).commit();
	return sheet;
}

async function writeCsvZip(db: Db, job: typeof schema.semestaExportJobs.$inferSelect, context: NonNullable<Awaited<ReturnType<typeof loadActiveUserAuthorizationContext>>>, filters: TicketListFilters, tempPath: string, workerId: string): Promise<number> {
	const output = createWriteStream(tempPath, { mode: 0o600 });
	const archive = archiver('zip', { zlib: { level: 6 } });
	archive.on('error', (error) => output.destroy(error));
	archive.pipe(output);
	const csv = new PassThrough();
	archive.append(csv, { name: 'semesta.csv' });
	const finished = once(output, 'close');
	csv.write('\uFEFF' + csvRow(headers));
	let position: { reportedAt: string | null; incident: string } | undefined;
	let total = 0;
	const asOf = new Date();
	for (;;) {
		const rows = await listSemestaExportRows(db, context, filters, position, PAGE_SIZE);
		for (const row of rows) {
			if (!csv.write(csvRow(asRow(row, asOf)))) await once(csv, 'drain');
			total += 1;
		}
		const last = rows.at(-1);
		if (!last || rows.length < PAGE_SIZE) break;
		position = { reportedAt: last.reportedAtCursor, incident: last.incident };
		await reportSemestaExportProgress(db, job.id, workerId, total);
	}
	csv.end();
	await archive.finalize();
	await finished;
	return total;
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
		await reportSemestaExportProgress(db, job.id, workerId, total);
	}
	await workbook.commit();
	return total;
}

function filtersForJob(filters: SemestaExportFilters): TicketListFilters {
	const period = filters.dateFrom && filters.dateTo ? 'custom' : 'all';
	const resolved = resolveSemestaFilters({ period,
		...(filters.dateFrom && filters.dateTo ? { dateFrom: filters.dateFrom, dateTo: filters.dateTo } : {}),
		...(filters.statusDateFrom && filters.statusDateTo ? { statusDateFrom: filters.statusDateFrom, statusDateTo: filters.statusDateTo } : {}),
		...(filters.lifecycle ? { lifecycle: filters.lifecycle } : {}), ...(filters.status ? { status: filters.status } : {}),
		...(filters.bucket ? { bucket: filters.bucket as TicketListFilters['bucket'] } : {}), ...(filters.kpiSeg ? { kpiSeg: filters.kpiSeg } : {}),
		...(filters.jenisTiket1 ? { jenisTiket1: filters.jenisTiket1 } : {}), ...(filters.jenisTiket2 ? { jenisTiket2: filters.jenisTiket2 } : {}),
		...(filters.classificationFlag ? { classificationFlag: filters.classificationFlag } : {}), ...(filters.incident ? { incident: filters.incident } : {}),
		...(filters.areaId ? { areaId: filters.areaId } : {}), ...(filters.regionId ? { regionId: filters.regionId } : {}),
		...(filters.branchId ? { branchId: filters.branchId } : {}), ...(filters.serviceAreaId ? { serviceAreaId: filters.serviceAreaId } : {}),
		...(filters.workzoneId ? { workzoneId: filters.workzoneId } : {}) });
	return resolved.filters;
}

async function processJob(db: Db, job: typeof schema.semestaExportJobs.$inferSelect, workerId: string, directory: string): Promise<void> {
	const tempPath = join(directory, `${job.id}.${workerId}.partial`);
	const artifactKey = `${job.id}.${workerId}.${job.format === 'xlsx' ? 'xlsx' : 'csv.zip'}`;
	try {
		const authorization = await loadActiveUserAuthorizationContext(db, job.createdBy);
		if (!authorization || !authorization.permissions.has(EXPORT_READER_PERMISSION) || authorization.scopeVersion !== job.scopeVersion) throw new Error('authorization_changed');
		const filters = filtersForJob(job.filters);
		const count = job.format === 'xlsx'
			? await writeXlsx(db, job, authorization, filters, tempPath, workerId)
			: await writeCsvZip(db, job, authorization, filters, tempPath, workerId);
		const fileInfo = await stat(tempPath);
		await rename(tempPath, join(directory, artifactKey));
		const saved = await completeSemestaExportJob(db, { id: job.id, workerId, artifactKey, fileSize: fileInfo.size, rowsWritten: count });
		if (!saved) await rm(join(directory, artifactKey), { force: true });
	} catch (error) {
		await rm(tempPath, { force: true });
		await failSemestaExportJob(db, job.id, workerId, error instanceof Error && error.message === 'authorization_changed' ? 'authorization_changed' : 'export_failed');
		console.error({ event: 'semesta_export_job_failed', jobId: job.id });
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
			for (const key of artifactKeys) if (/^[0-9a-f-]{36}\.[0-9a-f-]{36}\.(xlsx|csv\.zip)$/.test(key)) await rm(join(directory, key), { force: true });
			const staleBefore = Date.now() - 24 * 60 * 60 * 1000;
			for (const entry of await readdir(directory, { withFileTypes: true })) {
				if (!entry.isFile() || !/^[0-9a-f-]{36}\.[0-9a-f-]{36}\.partial$/.test(entry.name)) continue;
				const entryStat = await stat(join(directory, entry.name));
				if (entryStat.mtimeMs < staleBefore) await rm(join(directory, entry.name), { force: true });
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
