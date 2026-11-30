export interface LegacyMigrationCheckpointResumeInput {
	readonly expectedManifestFingerprint: string;
	readonly checkpointManifestFingerprint: string;
	readonly lastCommittedLegacyTicketId: number;
	readonly snapshotHighWaterLegacyTicketId: number;
	readonly nextBatchFirstLegacyTicketId: number | null;
	readonly nextBatchLastLegacyTicketId: number | null;
}

export type LegacyMigrationCheckpointResumeError =
	| 'invalid_manifest_fingerprint'
	| 'checkpoint_manifest_mismatch'
	| 'invalid_checkpoint_position'
	| 'batch_position_incomplete'
	| 'batch_position_out_of_range'
	| 'checkpoint_incomplete_without_batch';

export type LegacyMigrationCheckpointResumeResult =
	| { readonly ok: true; readonly complete: boolean }
	| { readonly ok: false; readonly errors: readonly LegacyMigrationCheckpointResumeError[] };

const fingerprintPattern = /^[0-9a-f]{64}$/i;

function isSafeNonnegativeId(value: number): boolean {
	return Number.isSafeInteger(value) && value >= 0;
}

/** Validate a proposed bounded keyset batch against the committed snapshot checkpoint. */
export function validateLegacyMigrationCheckpointResume(
	input: LegacyMigrationCheckpointResumeInput
): LegacyMigrationCheckpointResumeResult {
	const errors = new Set<LegacyMigrationCheckpointResumeError>();
	if (!fingerprintPattern.test(input.expectedManifestFingerprint) ||
		!fingerprintPattern.test(input.checkpointManifestFingerprint)) {
		errors.add('invalid_manifest_fingerprint');
	} else if (input.expectedManifestFingerprint.toLowerCase() !== input.checkpointManifestFingerprint.toLowerCase()) {
		errors.add('checkpoint_manifest_mismatch');
	}

	if (!isSafeNonnegativeId(input.lastCommittedLegacyTicketId) ||
		!isSafeNonnegativeId(input.snapshotHighWaterLegacyTicketId) ||
		input.lastCommittedLegacyTicketId > input.snapshotHighWaterLegacyTicketId) {
		errors.add('invalid_checkpoint_position');
	}

	const hasNextBatchFirstId = input.nextBatchFirstLegacyTicketId !== null;
	const hasNextBatchLastId = input.nextBatchLastLegacyTicketId !== null;
	if (hasNextBatchFirstId !== hasNextBatchLastId) {
		errors.add('batch_position_incomplete');
	} else if (hasNextBatchFirstId && hasNextBatchLastId) {
		const nextBatchFirstId = input.nextBatchFirstLegacyTicketId;
		const nextBatchLastId = input.nextBatchLastLegacyTicketId;
		if (nextBatchFirstId === null || nextBatchLastId === null ||
			!Number.isSafeInteger(nextBatchFirstId) || !Number.isSafeInteger(nextBatchLastId) ||
			nextBatchFirstId <= input.lastCommittedLegacyTicketId ||
			nextBatchLastId < nextBatchFirstId ||
			nextBatchLastId > input.snapshotHighWaterLegacyTicketId) {
			errors.add('batch_position_out_of_range');
		}
	}

	if (errors.size > 0) return { ok: false, errors: [...errors].sort() };

	const complete = input.nextBatchFirstLegacyTicketId === null &&
		input.nextBatchLastLegacyTicketId === null &&
		input.lastCommittedLegacyTicketId === input.snapshotHighWaterLegacyTicketId;
	if (!complete && input.nextBatchFirstLegacyTicketId === null) {
		return { ok: false, errors: ['checkpoint_incomplete_without_batch'] };
	}
	return { ok: true, complete };
}
