import { expect, test } from 'bun:test';
import { validateLegacyMigrationCheckpointResume } from './legacy-migration-checkpoint';

const manifestFingerprint = 'a'.repeat(64);

const validResumeInput = {
	expectedManifestFingerprint: manifestFingerprint,
	checkpointManifestFingerprint: manifestFingerprint,
	lastCommittedLegacyTicketId: 100,
	snapshotHighWaterLegacyTicketId: 200,
	nextBatchFirstLegacyTicketId: 104,
	nextBatchLastLegacyTicketId: 140
};

test('accepts a keyset batch after a sparse but valid checkpoint position', () => {
	expect(validateLegacyMigrationCheckpointResume(validResumeInput)).toEqual({ ok: true, complete: false });
});

test('rejects a checkpoint created from a different immutable manifest', () => {
	expect(validateLegacyMigrationCheckpointResume({
		...validResumeInput,
		checkpointManifestFingerprint: 'b'.repeat(64)
	})).toEqual({ ok: false, errors: ['checkpoint_manifest_mismatch'] });
});

test('rejects positions that move backward, extend beyond the snapshot, or have only one endpoint', () => {
	expect(validateLegacyMigrationCheckpointResume({
		...validResumeInput,
		nextBatchFirstLegacyTicketId: 90,
		nextBatchLastLegacyTicketId: 140
	})).toEqual({ ok: false, errors: ['batch_position_out_of_range'] });
	expect(validateLegacyMigrationCheckpointResume({
		...validResumeInput,
		nextBatchLastLegacyTicketId: 201
	})).toEqual({ ok: false, errors: ['batch_position_out_of_range'] });
	expect(validateLegacyMigrationCheckpointResume({
		...validResumeInput,
		nextBatchLastLegacyTicketId: null
	})).toEqual({ ok: false, errors: ['batch_position_incomplete'] });
});

test('accepts completion only when checkpoint reaches the snapshot high-water ID', () => {
	expect(validateLegacyMigrationCheckpointResume({
		...validResumeInput,
		lastCommittedLegacyTicketId: 200,
		nextBatchFirstLegacyTicketId: null,
		nextBatchLastLegacyTicketId: null
	})).toEqual({ ok: true, complete: true });
	expect(validateLegacyMigrationCheckpointResume({
		...validResumeInput,
		nextBatchFirstLegacyTicketId: null,
		nextBatchLastLegacyTicketId: null
	})).toEqual({ ok: false, errors: ['checkpoint_incomplete_without_batch'] });
});

test('rejects nonnumeric or unsafe checkpoint positions', () => {
	expect(validateLegacyMigrationCheckpointResume({
		...validResumeInput,
		lastCommittedLegacyTicketId: Number.MAX_SAFE_INTEGER + 1
	})).toEqual({ ok: false, errors: ['batch_position_out_of_range', 'invalid_checkpoint_position'] });
});
