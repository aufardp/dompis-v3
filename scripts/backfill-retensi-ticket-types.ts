import { SQL } from 'bun';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { deriveNossaTicketFields } from '../packages/contracts/src/nossa-ticket-derived';
import { createSourceVlookupResolver } from '../packages/contracts/src/source-vlookup';
import { RETENSI_TICKET_TYPE_RULE_VERSION } from '../packages/contracts/src/ticket-type-candidate';

const batchSize = 200;
const candidateLimit = 10_000;
const [mode = 'preview', confirmation, expectedOption, ...extra] = Bun.argv.slice(2);
const expected = Number(expectedOption?.match(/^--expected=([0-9]+)$/)?.[1]);
const url = Bun.env.NOSSA_BUCKET_BACKFILL_DATABASE_URL;
if (!url) throw new Error('backfill_database_url_missing');
const target = new URL(url);
const databaseName = decodeURIComponent(target.pathname.slice(1));
if (!['postgresql:', 'postgres:'].includes(target.protocol) ||
	!['localhost', '127.0.0.1'].includes(target.hostname) || !target.searchParams.get('host')?.startsWith('/') ||
	!/^dompis_v3(?:_test_[a-z0-9_]+)?$/.test(databaseName)) {
	throw new Error('backfill_database_target_rejected');
}
if ((mode !== 'preview' && mode !== 'apply') || extra.length ||
	(mode === 'preview' && (confirmation || expectedOption)) ||
	(mode === 'apply' && (confirmation !== `--confirm=${databaseName}` ||
		!Number.isSafeInteger(expected) || expected < 1 || expected > candidateLimit))) {
	throw new Error('usage: preview | apply --confirm=<database> --expected=<preview count>');
}

type Candidate = {
	id: string; version: string; lifecycle: string; ownerGroup: string; bucket: string;
	jenisTiket1: string | null; jenisTiket2: string | null; kpiSeg: string; ruleVersion: string;
	sourceTicket: string | null; channel: string | null; customerSegment: string | null;
	classificationFlag: string | null; classificationPath: string | null;
	symptom: string | null; sqmUpdateReason: string | null;
};
const resolver = createSourceVlookupResolver([]);
const database = new SQL({ url, max: 1, connectionTimeout: 5 });
let updated = 0;

try {
	const [identity] = await database`SELECT current_database() AS name, inet_server_addr() IS NULL AS local`;
	if (identity?.name !== databaseName || identity.local !== true) throw new Error('backfill_database_target_rejected');
	const candidates = await database.begin(async (tx) => {
		await tx`SET TRANSACTION READ ONLY`;
		await tx`SET LOCAL statement_timeout = '60s'`;
		return tx<Candidate[]>`SELECT
			id::text, version::text, lifecycle, owner_group AS "ownerGroup",
			jenis_tiket_1 AS "jenisTiket1", jenis_tiket_2 AS "jenisTiket2",
			operational_bucket AS bucket, kpi_seg AS "kpiSeg", rule_version AS "ruleVersion",
			source_ticket AS "sourceTicket", channel, customer_segment AS "customerSegment",
			classification_flag AS "classificationFlag", classification_path AS "classificationPath",
			symptom, sqm_update_reason AS "sqmUpdateReason"
		FROM public.tickets
		WHERE upper(btrim(owner_group)) = 'ERM-RETENSI'
		  AND (jenis_tiket_1 IS DISTINCT FROM 'PERMINTAAN' OR jenis_tiket_2 IS DISTINCT FROM 'RETENSI')
		ORDER BY id LIMIT ${candidateLimit + 1}`;
	});
	if (candidates.length > candidateLimit) throw new Error('backfill_candidate_limit_exceeded');
	const transitions: Record<string, number> = {};
	const changes = candidates.map((before) => {
		const { jenisTiket1, jenisTiket2, kpiSeg, operationalBucket } = deriveNossaTicketFields(before, resolver);
		if (jenisTiket1 !== 'PERMINTAAN' || jenisTiket2 !== 'RETENSI') throw new Error('unexpected_retensi_classification');
		const transition = `${before.lifecycle}: ${before.bucket} -> ${operationalBucket}`;
		transitions[transition] = (transitions[transition] ?? 0) + 1;
		const ruleVersion = before.ruleVersion.split('+').includes(RETENSI_TICKET_TYPE_RULE_VERSION)
			? before.ruleVersion : `${before.ruleVersion}+${RETENSI_TICKET_TYPE_RULE_VERSION}`;
		return { before, after: { id: before.id, version: before.version, jenisTiket1, jenisTiket2, kpiSeg, operationalBucket, ruleVersion } };
	});
	console.log(JSON.stringify({ mode, database: databaseName, eligible: changes.length, transitions }));
	if (mode === 'apply') {
		if (expected !== changes.length) throw new Error('backfill_expected_count_mismatch');
		const journal = mkdtempSync(join(homedir(), '.dompis-retensi-backfill-'));
		console.log(JSON.stringify({ journal }));
		for (let offset = 0; offset < changes.length; offset += batchSize) {
			const batch = changes.slice(offset, offset + batchSize);
			const batchNumber = Math.floor(offset / batchSize) + 1;
			await database.begin(async (tx) => {
				await tx`SET LOCAL lock_timeout = '3s'`;
				await tx`SET LOCAL statement_timeout = '15s'`;
				const [lock] = await tx`SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer', 0)) AS acquired`;
				if (!lock?.acquired) throw new Error('ticket_writer_busy');
				const result = await tx`UPDATE public.tickets t
					SET jenis_tiket_1 = v."jenisTiket1", jenis_tiket_2 = v."jenisTiket2",
						operational_bucket = v."operationalBucket", kpi_seg = v."kpiSeg", rule_version = v."ruleVersion",
						version = t.version + 1, updated_at = transaction_timestamp()
					FROM jsonb_to_recordset(${JSON.stringify(batch.map(({ after }) => after))}::text::jsonb) AS v(
						id uuid, version bigint, "jenisTiket1" text, "jenisTiket2" text,
						"operationalBucket" text, "kpiSeg" text, "ruleVersion" text)
					WHERE t.id = v.id AND t.version = v.version AND upper(btrim(t.owner_group)) = 'ERM-RETENSI'
					RETURNING t.id`;
				if (result.length !== batch.length) throw new Error('backfill_ticket_changed');
				const [revision] = await tx`UPDATE public.sync_revision SET revision = revision + 1,
					updated_at = transaction_timestamp() WHERE singleton = true RETURNING revision::text`;
				if (!revision) throw new Error('sync_revision_missing');
				await tx`SELECT pg_notify('tickets_changed', ${revision.revision}::text)`;
				writeFileSync(join(journal, `batch-${batchNumber}.json`), JSON.stringify(batch.map(({ before, after }) => ({
					id: before.id, version: before.version, jenisTiket1: before.jenisTiket1, jenisTiket2: before.jenisTiket2,
					kpiSeg: before.kpiSeg, bucket: before.bucket, ruleVersion: before.ruleVersion, after
				}))), { mode: 0o600, flag: 'wx', flush: true });
			});
			updated += batch.length;
			console.log(JSON.stringify({ batch: batchNumber, updated }));
		}
	}
} finally {
	await database.close();
}
