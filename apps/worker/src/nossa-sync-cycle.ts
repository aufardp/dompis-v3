import { createHash } from 'node:crypto';
import { projectNossaTicketSourceFields } from '@dompis/contracts';
import type { NossaTicketSourceFields, NossaWindowResource } from '@dompis/contracts';
import type { SQL } from 'bun';
import { writeNossaRejections, writeNossaTicketBatch } from '@dompis/db';
import type { NossaRejection, NossaRejectionReason, NossaSyncStream, NossaTicketWriteObservation } from '@dompis/db';
import type { NossaPageFetchInput } from './nossa-client';
import { scanNossaAdaptiveWindowPages } from './nossa-adaptive-window';
import { scanNossaWindowPages, type NossaPageFetcher, type NossaWindowDriverResult } from './nossa-window-driver';

export interface NossaSyncCycleInput {
	readonly runId: string;
	readonly stream: NossaSyncStream;
	readonly sourceEndpoint: NossaWindowResource;
	readonly request: Omit<NossaPageFetchInput, 'offset'>;
	readonly fetchPage: NossaPageFetcher;
	readonly derive: (state: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>>;
	readonly writeBatch: (input: {
		readonly runId: string;
		readonly stream: NossaSyncStream;
		readonly sourceEndpoint: NossaWindowResource;
		readonly observations: readonly NossaTicketWriteObservation[];
		readonly countPage: false;
		readonly derive: NossaSyncCycleInput['derive'];
	}) => Promise<unknown>;
	readonly onRejected: (input: { readonly rejections: readonly NossaRejection[] }) => Promise<void>;
}

export interface NossaSyncCycleResult extends NossaWindowDriverResult {
	readonly projected: number;
	readonly rejected: number;
	readonly databaseWriteMs?: number;
}

const writeBatchSize = 500;

export type NossaSyncCycleDatabaseInput = Omit<NossaSyncCycleInput, 'writeBatch' | 'onRejected'> & {
	readonly database: SQL;
};

/** Bind the provisional scan cycle to the existing transactional ticket and redacted quarantine writers. */
export function runNossaSyncCycleWithDatabase(input: NossaSyncCycleDatabaseInput): Promise<NossaSyncCycleResult> {
	const { database, ...cycle } = input;
	return runNossaSyncCycle({
		...cycle,
		writeBatch: (batch) => writeNossaTicketBatch(database, batch),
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
	const scan = input.request.incident === undefined
		? await scanNossaAdaptiveWindowPages(input.request, input.fetchPage)
		: await scanNossaWindowPages(input.request, input.fetchPage);
	const observations: NossaTicketWriteObservation[] = [];
	const rejections: NossaRejection[] = scan.rejections.map(({ incident, reason, fingerprint }) => ({
		...(incident === null ? {} : { incident }), reason, fingerprint
	}));
	let databaseWriteMs = 0;
	for (const observation of scan.observations) {
		const projected = projectNossaTicketSourceFields(observation.sourceRow);
		if (!projected.ok) {
			const fingerprint = createHash('sha256').update(JSON.stringify(observation.sourceRow)).digest();
			rejections.push({ incident: observation.incident, reason: projected.reason, fingerprint });
			continue;
		}
		observations.push({
			incident: projected.incident, status: projected.status,
			fields: projected.fields as NossaTicketSourceFields,
			sourcePayload: observation.sourceRow
		});
	}
	for (let offset = 0; offset < observations.length; offset += writeBatchSize) {
		const writeStartedAt = performance.now();
		try {
			await input.writeBatch({
				runId: input.runId,
				stream: input.stream,
				sourceEndpoint: input.sourceEndpoint,
				observations: observations.slice(offset, offset + writeBatchSize),
				countPage: false,
				derive: input.derive
			});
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
	return { ...scan, projected: observations.length, rejected: rejections.length,
		databaseWriteMs: Math.max(0, Math.round(databaseWriteMs)) };
}
