import { createHash } from 'node:crypto';
import { doesNossaStatusMatchStream, projectNossaTicketSourceFields } from '@dompis/contracts';
import type { NossaTicketSourceFields, NossaWindowResource } from '@dompis/contracts';
import type { SQL } from 'bun';
import { writeNossaRejections, writeNossaTicketBatch } from '@dompis/db';
import type { NossaRejectionReason, NossaSyncStream, NossaTicketWriteObservation } from '@dompis/db';
import type { NossaPageFetchInput } from './nossa-client';
import { scanNossaAdaptiveWindowPages } from './nossa-adaptive-window';
import type { NossaPageFetcher, NossaWindowDriverResult } from './nossa-window-driver';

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
	readonly onRejected: (input: { readonly incident: string | null; readonly reason: NossaRejectionReason; readonly fingerprint: Uint8Array }) => Promise<void>;
}

export interface NossaSyncCycleResult extends NossaWindowDriverResult {
	readonly projected: number;
	readonly rejected: number;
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
		onRejected: ({ incident, reason, fingerprint }) => writeNossaRejections(database, {
			runId: input.runId,
			stream: input.stream,
			rejections: [{ ...(incident === null ? {} : { incident }), reason, fingerprint }]
		}).then(() => undefined)
	});
}

/** Writes only allowlisted projections. Scan outcomes remain provisional and never advance checkpoints. */
export async function runNossaSyncCycle(input: NossaSyncCycleInput): Promise<NossaSyncCycleResult> {
	if (input.request.resource !== input.sourceEndpoint || input.stream !== (input.sourceEndpoint === 'nossa' ? 'open' : 'closed')) {
		throw new Error('nossa_sync_stream_resource_mismatch');
	}
	const scan = await scanNossaAdaptiveWindowPages(input.request, input.fetchPage);
	const observations: NossaTicketWriteObservation[] = [];
	let rejected = 0;
	for (const observation of scan.observations) {
		const projected = projectNossaTicketSourceFields(observation.sourceRow);
		if (!projected.ok) {
			rejected += 1;
			const fingerprint = createHash('sha256').update(JSON.stringify(observation.sourceRow)).digest();
			await input.onRejected({ incident: observation.incident, reason: projected.reason, fingerprint });
			continue;
		}
		if (!doesNossaStatusMatchStream(projected.status, input.stream)) {
			rejected += 1;
			const fingerprint = createHash('sha256').update(JSON.stringify(observation.sourceRow)).digest();
			await input.onRejected({ incident: observation.incident, reason: 'stream_lifecycle_mismatch', fingerprint });
			continue;
		}
		observations.push({ incident: projected.incident, status: projected.status, fields: projected.fields as NossaTicketSourceFields });
	}
	for (let offset = 0; offset < observations.length; offset += writeBatchSize) {
		await input.writeBatch({
			runId: input.runId,
			stream: input.stream,
			sourceEndpoint: input.sourceEndpoint,
			observations: observations.slice(offset, offset + writeBatchSize),
			countPage: false,
			derive: input.derive
		});
	}
	return { ...scan, projected: observations.length, rejected };
}
