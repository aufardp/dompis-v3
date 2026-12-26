import { Buffer } from 'node:buffer';
import type { SQL, TransactionSQL } from 'bun';
import { normalizeIncident } from '../../contracts/src/incident';

export type NossaRejectionReason = 'invalid_source_field' | 'invalid_incident' | 'invalid_alias' | 'stream_lifecycle_mismatch' | 'conflicting_observation';

export interface NossaRejection {
	readonly incident?: string;
	readonly reason: NossaRejectionReason;
	/** SHA-256 digest of the in-memory source observation; raw source data is never persisted. */
	readonly fingerprint: Uint8Array;
}

const maximumRejectionBatchSize = 500;

/** Persist only a reason, optional canonical incident, and digest. This never stores payload or advances coverage. */
export async function writeNossaRejections(
	database: SQL,
	input: { readonly runId: string; readonly stream: 'open' | 'closed' | 'backfill' | 'lookup'; readonly rejections: readonly NossaRejection[] },
	outerTransaction?: TransactionSQL
): Promise<{ readonly inserted: number }> {
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.runId) ||
		!['open', 'closed', 'backfill', 'lookup'].includes(input.stream) || input.rejections.length < 1 ||
		input.rejections.length > maximumRejectionBatchSize) throw new Error('invalid_nossa_rejection_batch');
	for (const rejection of input.rejections) {
		if (!['invalid_source_field', 'invalid_incident', 'invalid_alias', 'stream_lifecycle_mismatch', 'conflicting_observation'].includes(rejection.reason) ||
			!(rejection.fingerprint instanceof Uint8Array) || rejection.fingerprint.byteLength !== 32 ||
			(rejection.incident !== undefined && !normalizeIncident(rejection.incident).ok)) {
			throw new Error('invalid_nossa_rejection');
		}
	}
	const apply = async (transaction: TransactionSQL) => {
		const [lock] = await transaction`SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
		if (!lock?.acquired) throw new Error('ticket_writer_busy');
		const [run] = await transaction`SELECT id FROM public.sync_runs WHERE id=${input.runId}::uuid AND stream=${input.stream} AND status='running' FOR UPDATE`;
		if (!run) throw new Error('nossa_sync_run_not_running');
		const rows = input.rejections.map((entry) => ({
			run_id: input.runId,
			incident: entry.incident ?? null,
			reason: entry.reason,
			fingerprint: `\\x${Buffer.from(entry.fingerprint).toString('hex')}`
		}));
		const inserted = await transaction.unsafe(`INSERT INTO public.sync_quarantine(run_id,incident,reason,fingerprint,payload) SELECT run_id::uuid,incident,reason,fingerprint,payload FROM jsonb_to_recordset($1::jsonb) AS q(run_id text,incident text,reason text,fingerprint bytea,payload jsonb) ON CONFLICT(run_id,fingerprint,reason) DO NOTHING RETURNING id`, [rows]);
		const updated = await transaction`UPDATE public.sync_runs SET fetched=fetched+${input.rejections.length},rejected=rejected+${inserted.length} WHERE id=${input.runId}::uuid AND stream=${input.stream} AND status='running' RETURNING id`;
		if (updated.length !== 1) throw new Error('nossa_sync_run_changed');
		return { inserted: inserted.length };
	};
	return outerTransaction ? apply(outerTransaction) : database.begin(apply);
}
