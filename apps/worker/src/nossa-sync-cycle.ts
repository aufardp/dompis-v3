import { createHash } from 'node:crypto';
import { inspectNossaWindowScan, projectNossaTicketSourceFields } from '@dompis/contracts';
import type { NossaTicketSourceFields, NossaWindowObservation, NossaWindowResource } from '@dompis/contracts';
import type { SQL, TransactionSQL } from 'bun';
import { writeNossaRejections, writeNossaTicketBatch } from '@dompis/db';
import type { NossaRejection, NossaSyncStream, NossaTicketWriteBatchResult, NossaTicketWriteObservation } from '@dompis/db';
import type { NossaPageFetchInput, NossaPageFetchResult } from './nossa-client';
import { scanNossaAdaptiveWindowPages } from './nossa-adaptive-window';
import { describeNossaPage, scanNossaWindowPages, type NossaPageFetcher, type NossaWindowDriverResult } from './nossa-window-driver';

export interface NossaSyncCycleInput {
	readonly runId: string;
	readonly stream: NossaSyncStream;
	readonly sourceEndpoint: NossaWindowResource;
	readonly request: Omit<NossaPageFetchInput, 'offset'>;
	readonly fetchPage: NossaPageFetcher;
	readonly exactIncidentOnly?: boolean;
	readonly discovery?: {
		readonly mode: 'shadow' | 'canary';
		readonly fetch: () => Promise<NossaPageFetchResult>;
	};
	readonly derive: (state: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>>;
	readonly writeBatch: (input: {
		readonly runId: string;
		readonly stream: NossaSyncStream;
		readonly sourceEndpoint: NossaWindowResource;
		readonly observations: readonly NossaTicketWriteObservation[];
		readonly countPage: false;
		readonly reportIncident?: string;
		readonly derive: NossaSyncCycleInput['derive'];
	}) => Promise<Pick<NossaTicketWriteBatchResult, 'inserted' | 'incidentDecision'>>;
	readonly onRejected: (input: { readonly rejections: readonly NossaRejection[] }) => Promise<void>;
}

export interface NossaSyncCycleResult extends NossaWindowDriverResult {
	readonly projected: number;
	readonly incidentDecision?: NossaTicketWriteBatchResult['incidentDecision'];
	readonly rejected: number;
	readonly databaseWriteMs?: number;
	readonly discovery?: {
		readonly mode: 'shadow' | 'canary';
		readonly failure: string | null;
		readonly valid: number;
		readonly outsideScan: number;
		readonly rejected: number;
		readonly committed: number;
		readonly fetchToCommitMs: number | null;
		readonly inserted: number;
		readonly fetchToFirstInsertMs: number | null;
	};
	readonly firstPageToCommitMs?: number | null;
}

const writeBatchSize = 500;

export type PersistNossaIncidentDecision = (transaction: TransactionSQL, runId: string,
	decision: NonNullable<NossaTicketWriteBatchResult['incidentDecision']>, upstreamAttempts: number) => Promise<void>;

export class NossaIncidentCsvDatabaseBusy extends Error {
	constructor(readonly upstreamAttempts: number) { super('csv_database_busy'); }
}

export type NossaSyncCycleDatabaseInput = Omit<NossaSyncCycleInput, 'writeBatch' | 'onRejected'> & {
	readonly database: SQL;
	readonly persistIncidentDecision?: PersistNossaIncidentDecision;
	readonly exactAttemptCount?: () => number;
};

/** Bind the provisional scan cycle to the existing transactional ticket and redacted quarantine writers. */
export function runNossaSyncCycleWithDatabase(input: NossaSyncCycleDatabaseInput): Promise<NossaSyncCycleResult> {
	const { database, persistIncidentDecision, exactAttemptCount, ...cycle } = input;
	return runNossaSyncCycle({
		...cycle,
		writeBatch: batch => {
			if (!persistIncidentDecision) return writeNossaTicketBatch(database, batch);
			return database.begin(async transaction => {
				await transaction`SET LOCAL lock_timeout='250ms'`;
				await transaction`SET LOCAL statement_timeout='2500ms'`;
				const result = await writeNossaTicketBatch(database, batch, transaction);
				if (result.incidentDecision) await persistIncidentDecision(transaction, batch.runId,
					result.incidentDecision, exactAttemptCount?.() ?? 0);
				return result;
			}).catch((error: unknown) => {
				const code = error && typeof error === 'object' && 'errno' in error ? String(error.errno) : '';
				if ((error instanceof Error && error.message === 'ticket_writer_busy') ||
					['55P03','57014','40P01','40001'].includes(code)) throw new NossaIncidentCsvDatabaseBusy(exactAttemptCount?.() ?? 0);
				throw error;
			});
		},
		onRejected: ({ rejections }) => writeNossaRejections(database, {
			runId: input.runId,
			stream: input.stream,
			rejections
		}).then(() => undefined)
	});
}

/** Writes typed projections plus the full source row snapshot. Scan outcomes remain provisional and never advance checkpoints. */
export async function runNossaSyncCycle(input: NossaSyncCycleInput): Promise<NossaSyncCycleResult> {
	if (input.request.resource !== input.sourceEndpoint || input.stream !== (input.sourceEndpoint === 'nossa' ? 'open' : 'closed')) {
		throw new Error('nossa_sync_stream_resource_mismatch');
	}
	if (input.discovery && (input.stream !== 'open' || input.request.incident !== undefined)) {
		throw new Error('invalid_nossa_discovery_stream');
	}
	let databaseWriteMs = 0;
	let firstPageAt: number | undefined;
	const write = async (rows: readonly NossaWindowObservation[], rejections: NossaRejection[], persist: boolean) => {
		let firstCommitAt: number | undefined;
		let firstInsertAt: number | undefined;
		let inserted = 0;
		let incidentDecision: NossaTicketWriteBatchResult['incidentDecision'];
		const observations: NossaTicketWriteObservation[] = [];
		for (const observation of rows) {
			const projected = projectNossaTicketSourceFields(observation.sourceRow);
			if (!projected.ok) {
				const fingerprint = createHash('sha256').update(JSON.stringify(observation.sourceRow)).digest();
				rejections.push({ incident: observation.incident, reason: projected.reason, fingerprint });
				continue;
			}
			observations.push({
				incident: projected.incident, status: projected.status,
				fields: projected.fields as NossaTicketSourceFields,
				displayDetails: projected.displayDetails,
				sourcePayload: observation.sourceRow
			});
		}
		if (!persist) return { observations, firstCommitAt, firstInsertAt, inserted, incidentDecision };
		for (let offset = 0; offset < observations.length; offset += writeBatchSize) {
			const writeStartedAt = performance.now();
			try {
				const result = await input.writeBatch({
					runId: input.runId,
					stream: input.stream,
					sourceEndpoint: input.sourceEndpoint,
					observations: observations.slice(offset, offset + writeBatchSize),
					countPage: false,
					...(input.request.incident ? { reportIncident: input.request.incident } : {}),
					derive: input.derive
				});
				const committedAt = performance.now();
				firstCommitAt ??= committedAt;
				if (result.inserted > 0) firstInsertAt ??= committedAt;
				inserted += result.inserted;
				incidentDecision ??= result.incidentDecision;
			} finally {
				databaseWriteMs += performance.now() - writeStartedAt;
			}
		}
		for (let offset = 0; offset < rejections.length; offset += writeBatchSize) {
			const writeStartedAt = performance.now();
			try {
				await input.onRejected({ rejections: rejections.slice(offset, offset + writeBatchSize) });
			} finally {
				databaseWriteMs += performance.now() - writeStartedAt;
			}
		}
		return { observations, firstCommitAt, firstInsertAt, inserted, incidentDecision };
	};

	const headIncidents = new Set<string>();
	let head: NossaSyncCycleResult['discovery'];
	let headPages = 0;
	if (input.discovery) {
		const { mode } = input.discovery;
		const response = await input.discovery.fetch();
		const receivedAt = performance.now();
		let failure: string | null = response.ok ? null : response.reason;
		let rejected = 0;
		let committed = 0;
		let fetchToCommitMs: number | null = null;
		let inserted = 0;
		let fetchToFirstInsertMs: number | null = null;
		if (response.ok) {
			headPages = 1;
			const page = response.page;
			const inspected = inspectNossaWindowScan(100, [describeNossaPage(page)]);
			if (inspected.kind === 'continue' || inspected.kind === 'observed_end') {
				const rejections = page.rejections.map(({ incident, reason, sourceRow }) => ({
					...(incident === null ? {} : { incident }), reason,
					fingerprint: createHash('sha256').update(JSON.stringify(sourceRow)).digest()
				}));
				const batch = await write(page.observations, rejections, mode === 'canary');
				rejected = rejections.length;
				inserted = batch.inserted;
				if (batch.firstInsertAt !== undefined) {
					fetchToFirstInsertMs = Math.round(batch.firstInsertAt - receivedAt);
				}
				for (const row of batch.observations) headIncidents.add(row.incident);
				if (batch.firstCommitAt !== undefined) {
					committed = batch.observations.length;
					fetchToCommitMs = Math.round(batch.firstCommitAt - receivedAt);
				}
			} else {
				failure = inspected.kind;
			}
		}
		head = { mode, failure, valid: headIncidents.size, rejected, committed, outsideScan: 0,
			fetchToCommitMs, inserted, fetchToFirstInsertMs };
	}

	const fetchPage: NossaPageFetcher = async request => {
		const response = await input.fetchPage(request);
		if (response.ok) firstPageAt ??= performance.now();
		return response;
	};
	const scan = input.request.incident === undefined
		? await scanNossaAdaptiveWindowPages(input.request, fetchPage)
		: await scanNossaWindowPages(input.request, fetchPage);
	const rejections = scan.rejections.map(({ incident, reason, fingerprint }) => ({
		...(incident === null ? {} : { incident }), reason, fingerprint
	}));
	const observations = input.exactIncidentOnly
		? scan.observations.filter(row => row.incident === input.request.incident)
		: scan.observations;
	const batch = await write(observations, rejections, true);
	for (const row of batch.observations) headIncidents.delete(row.incident);
	return { ...scan, observations, incidentDecision: batch.incidentDecision, pagesFetched: scan.pagesFetched + headPages, projected: batch.observations.length + (head?.committed ?? 0),
		...(rejections.length > 0 && !scan.failureReason ? { failureReason: 'row_rejected' } : {}),
		rejected: rejections.length + (head?.mode === 'canary' ? head.rejected : 0),
		...(head ? { discovery: { ...head, outsideScan: headIncidents.size } } : {}),
		firstPageToCommitMs: firstPageAt === undefined || batch.firstCommitAt === undefined ? null : Math.round(batch.firstCommitAt - firstPageAt),
		databaseWriteMs: Math.max(0, Math.round(databaseWriteMs)) };
}
