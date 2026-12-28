export const nossaIncidentCsvFlag = 'NOSSA_INCIDENT_CSV_ENABLED';
export const nossaIncidentCsvFocusDurations = [120, 240, 480, 1440] as const;
export const maxNossaIncidentCsvRows = 200_000;
export const maxNossaIncidentCsvFileBytes = 16 * 1024 * 1024;
export const maxNossaIncidentCsvChunkItems = 250;
export const maxNossaIncidentCsvChunkBytes = 12 * 1024;
export const nossaIncidentCsvActions = ['start', 'pause', 'resume', 'cancel', 'retry-failed'] as const;
export type NossaIncidentCsvAction = typeof nossaIncidentCsvActions[number];
export const nossaIncidentCsvItemStatuses = ['queued', 'succeeded', 'not_found', 'failed'] as const;
export type NossaIncidentCsvItemStatus = typeof nossaIncidentCsvItemStatuses[number];
export type NossaIncidentCsvStatus = 'uploading' | 'ready' | 'queued' | 'running' | 'paused' | 'cancelling' | 'cancelled' | 'completed';

export interface NossaIncidentCsvSummary {
	readonly id: string;
	readonly fileDigest: string;
	readonly expectedRows: number;
	readonly uploadedRows: number;
	readonly uniqueRows: number;
	readonly nextChunk: number;
	readonly status: NossaIncidentCsvStatus;
	readonly retrying: boolean;
	readonly succeeded: number;
	readonly notFound: number;
	readonly failed: number;
	readonly requests: number;
	readonly activeBatchTotal: number | null;
	readonly activeBatchCompleted: number | null;
	readonly waitingReason: 'polling_paused' | 'upstream_auth' | 'upstream_cooldown' | 'request_gate' | 'incident_focus_active' | 'database_pressure' | 'background_slot' | null;
	readonly startedAt: string | null;
}
export interface NossaIncidentCsvItem {
	readonly position: number;
	readonly incident: string;
	readonly status: NossaIncidentCsvItemStatus;
	readonly attempts: number;
	readonly sourceEndpoint: string | null;
	readonly outcome: string | null;
	readonly errorCode: string | null;
}

export function normalizeNossaIncidentCsvChunk(items: readonly string[]): string[] | null {
	if (!items.length || items.length > maxNossaIncidentCsvChunkItems) return null;
	const incidents = items.map(value => value.trim());
	return incidents.every(value => /^[A-Za-z0-9_-]{1,32}$/.test(value)) ? incidents.map(value => value.toUpperCase()) : null;
}

export interface NossaIncidentCsvPreview {
	readonly incidents: readonly string[];
	readonly duplicateCount: number;
	readonly invalidCount: number;
	readonly invalidRows: readonly number[];
}

/** Parse UTF-8 text incrementally without keeping the original CSV or other columns in memory. */
export async function parseNossaIncidentCsv(chunks: AsyncIterable<string>, maxRows = maxNossaIncidentCsvRows): Promise<NossaIncidentCsvPreview> {
	const incidents = new Set<string>();
	const invalidRows: number[] = [];
	let invalidCount = 0;
	let duplicateCount = 0;
	let dataRows = 0;
	let line = 1;
	let recordLine = 1;
	let row: string[] = [];
	let field = '';
	let column = -1;
	let columnCount = 0;
	let mode = 0; // 0: unquoted, 1: inside quotes, 2: closing quote or escaped quote.
	let skipLf = false;
	let first = true;
	let recordHasField = false;

	function addField() {
		if (row.length >= 100) throw new Error('csv_column_limit');
		row.push(field);
		field = '';
	}
	function endRecord() {
		addField();
		if (recordHasField || row.length > 1 || row[0]?.trim()) {
			if (column < 0) {
				const header = row.map(value => value.trim().toLowerCase());
				column = header.indexOf('incident');
				columnCount = header.length;
				if (column < 0 || column !== header.lastIndexOf('incident')) throw new Error('csv_header');
			} else {
				if (++dataRows > maxRows) throw new Error('csv_row_limit');
				const value = row.length === columnCount ? row[column]?.trim() ?? '' : '';
				if (!/^[A-Za-z0-9_-]{1,32}$/.test(value)) {
					invalidCount++;
					if (invalidRows.length < 20) invalidRows.push(recordLine);
				} else {
					const id = value.toUpperCase();
					if (incidents.has(id)) duplicateCount++;
					incidents.add(id);
				}
			}
		}
		row = [];
		mode = 0;
		recordHasField = false;
	}
	for await (const chunk of chunks) {
		for (const char of chunk) {
			if (first) {
				first = false;
				if (char === '\uFEFF') continue;
			}
			if (skipLf) {
				skipLf = false;
				if (char === '\n') continue;
			}
			if (char === '\r' || char === '\n') {
				if (mode === 1) field += '\n';
				else endRecord();
				line++;
				if (mode !== 1) recordLine = line;
				skipLf = char === '\r';
			} else if (mode === 1) {
				if (char === '"') mode = 2;
				else field += char;
			} else if (mode === 2 && char === '"') {
				field += '"';
				mode = 1;
			} else if (char === ',') {
				addField();
				mode = 0;
			} else if (char === '"' && mode === 0 && !field) {
				mode = 1;
				recordHasField = true;
			} else if (mode === 2 || char === '"') {
				throw new Error('csv_malformed');
			} else {
				field += char;
			}
			if (field.length > 8192) throw new Error('csv_field_limit');
		}
	}
	if (mode === 1) throw new Error('csv_malformed');
	endRecord();
	if (column < 0) throw new Error('csv_header');
	return { incidents: [...incidents], duplicateCount, invalidCount, invalidRows };
}
