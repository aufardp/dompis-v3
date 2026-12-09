import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { SQL } from 'bun';

const expectedDatabase = 'dompis_v3';
const expectedRows = 3989;
const backupAccount = 'dompis-v3-pg-dev-2026-12-01';
const backupService = 'DOMPIS v3 PostgreSQL backup';
const databaseUrl = Bun.env.DATABASE_URL;
if (!databaseUrl) throw new Error('database_url_missing');
const parsedUrl = new URL(databaseUrl);
if (decodeURIComponent(parsedUrl.pathname.slice(1)) !== expectedDatabase ||
	!['localhost', '127.0.0.1'].includes(parsedUrl.hostname)) throw new Error('database_target_rejected');
if (Bun.env.DOMPIS_BACKFILL_PREMAN !== 'dompis_v3:3989') throw new Error('backfill_confirmation_missing');

const keyResult = Bun.spawnSync(['security', 'find-generic-password', '-w', '-s', backupService, '-a', backupAccount]);
if (keyResult.exitCode !== 0) throw new Error('backup_keychain_key_unavailable');
const key = Buffer.from(keyResult.stdout.toString().trim(), 'hex');
if (key.length !== 32) throw new Error('backup_key_invalid');

const client = new SQL({ url: databaseUrl, max: 1, connectionTimeout: 5 });
type TicketBackupRow = { id: string; operational_bucket: string; rule_version: string; version: string; updated_at: string };
const cohortSql = `SELECT id::text, operational_bucket, rule_version, version::text,
	to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS updated_at
	FROM public.tickets
	WHERE upper(btrim(jenis_tiket_1))='PREMAN' AND upper(btrim(jenis_tiket_2))='PREMAN'
	ORDER BY id`;

try {
	const [identity] = await client`SELECT current_database() AS database_name, current_user AS role_name,
		coalesce(inet_server_addr()::text, 'local_socket') AS server_address,
		coalesce(inet_server_port()::text, 'local_socket') AS server_port`;
	if (!identity || identity.database_name !== expectedDatabase || identity.role_name !== 'pakbreng' ||
		identity.server_address !== 'local_socket' || identity.server_port !== 'local_socket') {
		throw new Error(`database_identity_rejected:${JSON.stringify(identity ?? null)}`);
	}
	const before = await client.unsafe(cohortSql) as TicketBackupRow[];
	if (before.length !== expectedRows || before.some((row) => row.operational_bucket !== 'unknown' ||
		!(row.rule_version === 'legacy-import-v1' || row.rule_version.startsWith('nossa-derived-v2+')))) {
		throw new Error('backfill_preview_mismatch');
	}
	const plaintext = Buffer.from(JSON.stringify(before));
	const backupId = `dompis-v3-preman-backfill-${new Date().toISOString().replaceAll(':', '').replaceAll('.', '-')}`;
	const nonce = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', key, nonce);
	cipher.setAAD(Buffer.from(backupId));
	const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
	const tag = cipher.getAuthTag();
	const backupDirectory = join(homedir(), 'Library', 'Application Support', 'DOMPIS v3', 'PostgreSQL Backups', backupId);
	mkdirSync(backupDirectory, { recursive: true, mode: 0o700 });
	const artifactPath = join(backupDirectory, 'preman-cohort.json.gcm');
	const manifestPath = join(backupDirectory, 'manifest.json');
	writeFileSync(artifactPath, Buffer.concat([nonce, tag, ciphertext]), { mode: 0o600, flag: 'wx' });
	const manifest = {
		backupId, database: expectedDatabase, capturedAt: new Date().toISOString(), rows: before.length,
		format: 'AES-256-GCM; nonce(12)||tag(16)||ciphertext; AAD=backupId',
		sha256Plaintext: createHash('sha256').update(plaintext).digest('hex'), artifact: 'preman-cohort.json.gcm'
	};
	writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
	chmodSync(backupDirectory, 0o700);

	const encryptedArtifact = await Bun.file(artifactPath).arrayBuffer();
	const stored = Buffer.from(encryptedArtifact);
	const decipher = createDecipheriv('aes-256-gcm', key, stored.subarray(0, 12));
	decipher.setAAD(Buffer.from(backupId));
	decipher.setAuthTag(stored.subarray(12, 28));
	const restoredPlaintext = Buffer.concat([decipher.update(stored.subarray(28)), decipher.final()]);
	if (createHash('sha256').update(restoredPlaintext).digest('hex') !== manifest.sha256Plaintext ||
		JSON.parse(restoredPlaintext.toString()).length !== expectedRows) throw new Error('rollback_snapshot_verification_failed');

	const result = await client.begin(async (transaction) => {
		const [lock] = await transaction`SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
		if (!lock?.acquired) throw new Error('ticket_writer_busy');
		const locked = await transaction.unsafe(`${cohortSql} FOR UPDATE`) as TicketBackupRow[];
		if (JSON.stringify(locked) !== JSON.stringify(before)) throw new Error('backfill_cohort_changed');
		const updated = await transaction`
			UPDATE public.tickets
			SET operational_bucket='kpi_proactive',
				rule_version=replace(replace(rule_version, 'nossa-derived-v2', 'nossa-derived-v3'), 'operational-bucket-v2', 'operational-bucket-v3'),
				version=version+1,
				updated_at=transaction_timestamp()
			WHERE upper(btrim(jenis_tiket_1))='PREMAN' AND upper(btrim(jenis_tiket_2))='PREMAN'
				AND operational_bucket='unknown'
			RETURNING id`;
		if (updated.length !== expectedRows) throw new Error('backfill_update_count_mismatch');
		const [revision] = await transaction`UPDATE public.sync_revision
			SET revision=revision+1, updated_at=transaction_timestamp() WHERE singleton=true RETURNING revision`;
		if (!revision) throw new Error('sync_revision_missing');
		await transaction`SELECT pg_notify('tickets_changed', ${String(revision.revision)})`;
		const [verification] = await transaction`SELECT count(*)::int AS total,
			count(*) FILTER (WHERE operational_bucket='kpi_proactive')::int AS proactive,
			count(*) FILTER (WHERE rule_version LIKE 'nossa-derived-v2%')::int AS stale_rule_versions
			FROM public.tickets WHERE upper(btrim(jenis_tiket_1))='PREMAN' AND upper(btrim(jenis_tiket_2))='PREMAN'`;
		if (verification.total !== expectedRows || verification.proactive !== expectedRows || verification.stale_rule_versions !== 0) {
			throw new Error('backfill_postcondition_failed');
		}
		return { updated: updated.length, revision: Number(revision.revision), proactive: verification.proactive };
	});
	console.log(JSON.stringify({ event: 'preman_proactive_backfill_complete', ...result,
		backupId, backupRows: before.length, rollbackSnapshotVerified: true }));
} finally {
	key.fill(0);
	await client.close();
}
