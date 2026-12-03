import { getTicketOverview, listTickets, type AuthorizationContext, type TicketListFilters, type TicketListPosition } from '@dompis/db';
import type { database as applicationDatabase } from '@dompis/db';
import { calculateTicketTtrView } from './ticket-ttr-view';

type ReportDatabase = NonNullable<typeof applicationDatabase>;
const EXPORT_LIMIT = 50_000;
const BATCH_SIZE = 500;
const MAX_CONCURRENT_EXPORTS = 2;
const encoder = new TextEncoder();
let activeExports = 0;

export function protectCsvCell(value: string | null): string {
	if (value === null) return '';
	return /^[\s\u0000-\u001f]*[=+@-]/.test(value) ? `'${value}` : value;
}

function quoteCsvCell(value: string | null): string {
	const safeValue = protectCsvCell(value);
	return /[",\r\n]/.test(safeValue) ? `"${safeValue.replaceAll('"', '""')}"` : safeValue;
}

export function encodeCsvRow(values: ReadonlyArray<string | null>): string {
	return `${values.map(quoteCsvCell).join(',')}\r\n`;
}

interface CsvQueue {
	push(chunk: Uint8Array): Promise<boolean>;
	shift(): Promise<Uint8Array | null>;
	close(): void;
	fail(error: unknown): void;
}

function createCsvQueue(): CsvQueue {
	const chunks: Uint8Array[] = [];
	let waitingReader: ((chunk: Uint8Array | null) => void) | undefined;
	let waitingWriter: (() => void) | undefined;
	let closed = false;
	let failure: unknown;
	return {
		async push(chunk) {
			if (closed) return false;
			if (waitingReader) {
				const reader = waitingReader;
				waitingReader = undefined;
				reader(chunk);
				return true;
			}
			if (chunks.length > 0) await new Promise<void>((resolve) => { waitingWriter = resolve; });
			if (closed) return false;
			chunks.push(chunk);
			return true;
		},
		async shift() {
			const chunk = chunks.shift();
			if (chunk) {
				const writer = waitingWriter;
				waitingWriter = undefined;
				writer?.();
				return chunk;
			}
			if (failure !== undefined) throw failure;
			if (closed) return null;
			return await new Promise<Uint8Array | null>((resolve) => { waitingReader = resolve; });
		},
		close() {
			closed = true;
			const reader = waitingReader;
			waitingReader = undefined;
			reader?.(null);
			const writer = waitingWriter;
			waitingWriter = undefined;
			writer?.();
		},
		fail(error) {
			failure = error;
			closed = true;
			const reader = waitingReader;
			waitingReader = undefined;
			reader?.(null);
			const writer = waitingWriter;
			waitingWriter = undefined;
			writer?.();
		}
	};
}

function iso(value: Date | null): string | null {
	return value?.toISOString() ?? null;
}

function reportRow(row: Awaited<ReturnType<typeof listTickets>>[number], asOf: Date): string {
	const ttr = calculateTicketTtrView({
		status: row.status,
		customerSegment: row.customerSegment,
		customerType: row.customerType,
		ticketTypeOne: row.jenisTiket1,
		ticketTypeTwo: row.jenisTiket2,
		ticketIdGamas: row.gamasIncident,
		bookingDateUtc: row.bookingAtTtr,
		reportedDateUtc: row.reportedAtCursor,
		resolveDateUtc: row.resolvedAtTtr,
		guaranteeStatus: row.guaranteeStatus,
		flaggingManja: row.flaggingManja
	}, asOf);
	return encodeCsvRow([
		row.incident, row.status, row.lifecycle, row.operationalBucket,
		row.jenisTiket1, row.jenisTiket2, iso(row.reportedAt), iso(row.bookingAt),
		iso(row.resolvedAt), iso(row.closedAt), ttr.displayedMaxTtrAt, row.workzoneCode, row.workzoneName,
		row.serviceAreaName, row.branchName
	]);
}

export async function createTicketReportCsvResponse(
	database: ReportDatabase,
	context: AuthorizationContext,
	filters: TicketListFilters,
	filename: 'semesta.csv' | 'detail-wo-hi.csv'
): Promise<Response> {
	if (activeExports >= MAX_CONCURRENT_EXPORTS) {
		return Response.json({ error: 'export_concurrency_limit' }, {
			status: 429, headers: { 'cache-control': 'private, no-store', 'retry-after': '5' }
		});
	}
	activeExports += 1;
	const asOf = new Date();
	const queue = createCsvQueue();
	let announceReady!: (result: { readonly ok: true; readonly count: number } | { readonly ok: false; readonly status: 413 | 500 }) => void;
	let readySettled = false;
	const ready = new Promise<{ readonly ok: true; readonly count: number } | { readonly ok: false; readonly status: 413 | 500 }>((resolve) => {
		announceReady = resolve;
	});
	const announce = (result: { readonly ok: true; readonly count: number } | { readonly ok: false; readonly status: 413 | 500 }) => {
		if (readySettled) return;
		readySettled = true;
		announceReady(result);
	};
	const producer = database.transaction(async (tx) => {
		try {
			const { total } = await getTicketOverview(tx, context, filters);
			if (total > EXPORT_LIMIT) {
				announce({ ok: false, status: 413 });
				return;
			}
			announce({ ok: true, count: total });
			if (!await queue.push(encoder.encode(encodeCsvRow([
				'Incident', 'Status', 'Lifecycle', 'OperationalBucket', 'JenisTiket1', 'JenisTiket2',
				'ReportedAt', 'BookingAt', 'ResolvedAt', 'ClosedAt', 'DisplayedMaxTtrAt', 'WorkzoneCode', 'WorkzoneName', 'ServiceArea', 'Branch'
			])))) throw new Error('csv_export_cancelled');
			let position: TicketListPosition | undefined;
			for (;;) {
				const rows = await listTickets(tx, context, filters, BATCH_SIZE, position);
				if (rows.length === 0) break;
				const batch = rows.slice(0, BATCH_SIZE);
				const csv = batch.map((row) => reportRow(row, asOf)).join('');
				if (!await queue.push(encoder.encode(csv))) throw new Error('csv_export_cancelled');
				const last = batch.at(-1);
				if (!last || rows.length <= BATCH_SIZE) break;
				position = { priority: last.priority, reportedAt: last.reportedAtCursor, id: last.id };
			}
		} catch (error: unknown) {
			announce({ ok: false, status: 500 });
			throw error;
		}
	}, { isolationLevel: 'repeatable read', accessMode: 'read only' }).finally(() => { activeExports -= 1; });
	void producer.then(() => queue.close(), (error: unknown) => queue.fail(error));
	const result = await ready;
	if (!result.ok) {
		await producer.catch(() => undefined);
		return Response.json({ error: result.status === 413 ? 'export_limit_exceeded' : 'export_unavailable' }, {
			status: result.status, headers: { 'cache-control': 'private, no-store' }
		});
	}
	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			try {
				const chunk = await queue.shift();
				if (chunk === null) {
					controller.close();
					await producer;
					return;
				}
				controller.enqueue(chunk);
			} catch (error: unknown) {
				controller.error(error);
			}
		},
		cancel() {
			queue.close();
		}
	});
	return new Response(body, {
		status: 200,
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${filename}"`,
			'cache-control': 'private, no-store',
			'x-export-row-count': String(result.count)
		}
	});
}
