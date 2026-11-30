# Migration Validation — acceptance gate v1.3

## 1. Row accounting
Fixed snapshot manifest and same scope, asOf and business timezone for both systems. Use aggregate output and synthetic examples; no real incident/PII in logs. Every old ID must have exactly one archive row with its original scalar values; owner requires no automatic expiry. Counts: source rows = imported + merged + quarantined + excluded. `excluded` means excluded from canonical runtime tickets, never omitted from history; quarantined/excluded values remain archived with a reason. Count target canonical incident distinct for imported/merged groups; duplicate source IDs = 0, duplicate canonical incidents = 0, orphan mapped rows = 0. Merged groups need signed winner/reason; quarantine/exclusion reasons and counts reviewed; any unarchived source value is data loss and blocks release. Target count need not equal old row count due collision grouping, quarantine, or new live tickets; reconcile exact differences. Validate by old ID and normalized incident, not counts only. Compare typed values and hashes against expected transformed sample/full deterministic checks. Keep encrypted manifest and validation evidence.

The pure `validateLegacyTicketRowAccounting` helper checks aggregate source/archive equality and the disposition sum, and rejects invalid or overflowing counts. It does not prove per-ID uniqueness, archive content, canonical incident uniqueness, or that the counts came from the registered snapshot; those remain dry-run/reconciliation gates.

`validateLegacyTicketBatchIdentity` adds a bounded-batch identity check: each source legacy ID must have exactly one archive disposition, archive rows cannot be orphaned or duplicated, imported/merged rows must map to UUIDv7, and quarantine/exclusion rows must carry a reason without a target ticket. It returns sanitized reason codes and counts only. This is still a pure validator: it does not read the registered snapshot, validate ciphertext, resolve incident collisions, persist a checkpoint, or prove whole-snapshot completeness.

`fingerprintLegacyMigrationManifest` validates the registered source identity, capture timestamp with explicit timezone, schema fingerprint, ticket count, high-water ID, and exact 12-table allowlist. Its SHA-256 fingerprint is deterministic across table ordering and hex case. The fingerprint detects a changed manifest on resume; it is not a signature and does not prove the snapshot artifact's authenticity or integrity. Those properties still depend on the registered encrypted artifact and verified restore.

`validateLegacyMigrationCheckpointResume` checks that the persisted checkpoint fingerprint matches the current manifest, positions are safe and monotonic, and the proposed keyset batch stays within the snapshot high-water ID. A completed checkpoint is accepted only when its last committed ID reaches the high-water ID. This does not lock or read PostgreSQL, guarantee one writer, or atomically persist a batch; the database transaction/advisory-lock rehearsal remains mandatory for the runner.

`transformLegacyTicketBatch` is a non-writing batch harness for pages up to 500 rows. It validates each full 84-field archive scalar row, enforces increasing `id_ticket` values after a supplied checkpoint, runs the verified core projection, and returns only aggregate candidate/quarantine/quality counts plus the last ID. Invalid archive or projection rows fail the whole batch. It does not assign final import/merge/exclusion dispositions, detect duplicate normalized incidents across pages, encrypt or persist archive payloads, or prove that pages cover the registered snapshot.

## 2. Required checks
| ID | Check | Gate |
|---|---|---|
| MV01 | Source schema/manifest/checksum and backup restore | Exact match/verified |
| MV02 | Complete field disposition incl. production drift | 100%, approved |
| MV03 | Row accounting and old ID → UUID mapping | zero unaccounted rows; no orphans |
| MV04 | Normalized collisions/invalid IDs/manual rows | signed disposition, no silent merges |
| MV05 | Reported/status/booking/resolve/closed times incl. midnight WIB, zero date, timezone | compare, invalid quarantined/flagged |
| MV06 | Scope master and unknown zone | no cross-scope exposure |
| MV07 | Status/lifecycle/closed date, null vs zero | Owner status sets; keep timestamps independent, flag contradictory rows, quarantine invalid required values |
| MV08 | Historical KPI by month, day, branch/workzone, bucket, segment, SLA numerator/denominator, recurring | exact parity for unchanged semantics; approved deltas otherwise |
| MV09 | Semesta, Rekap WO, Detail WO HI, overview, drilldown/export | membership parity on same filters/revision |
| MV10 | Retry/restart + rerun same snapshot | stable UUID, no double events or increments, identical state |
| MV11 | Legacy-only then live sync, stale/equal conflict, reopen, missing/null, no historical deletion | deterministic, correct provenance |
| MV12 | Final delta incl. updates to earlier IDs and deletions | all changed rows reconciled |
| MV13 | Security: archive least privilege, IDOR, logs, exports | no critical findings |
| MV14 | Load (ingestion + ETL rehearsal), DB space, WAL, lock, query p95 | measured and signed |
| MV15 | Restore and rollback rehearsal | within agreed RPO/RTO or approved mitigation |

## 3. Example validation queries (staging; no PII)
```sql
SELECT disposition,count(*) FROM ticket_legacy_archive GROUP BY disposition;
SELECT count(*) AS mapped_rows,count(DISTINCT ticket_id) AS mapped_tickets
FROM ticket_legacy_archive WHERE disposition IN ('imported','merged');
SELECT count(*) FROM ticket_legacy_archive a LEFT JOIN tickets t ON t.id=a.ticket_id
WHERE a.disposition IN ('imported','merged') AND t.id IS NULL;
SELECT count(*) FROM (SELECT incident FROM tickets GROUP BY incident HAVING count(*)>1) d;
SELECT data_origin,source_endpoint,lifecycle,count(*) FROM tickets GROUP BY 1,2,3;
SELECT date_trunc('month',reported_at AT TIME ZONE 'Asia/Jakarta') AS month_wib,
 workzone_id,operational_bucket,kpi_seg,count(*) FROM tickets GROUP BY 1,2,3,4;
```
Scope/manifest filter must be added for actual comparison: queries above are target aggregate examples before ongoing sync; once live, join approved mapping and compare asOf snapshot rather than all tickets. Compare actual source membership IDs with target UUID mapping in secured ETL; do not export customer information. Do not use generated_at or migrated_at as date-of-closure. Explain mismatches by missing source, mapping, changed rules, time range, local manual flag or true defect.

## 4. Test matrix
Use synthetic fixtures: legacy integer id, duplicate normalized incidents, blank/missing status, invalid date, differing reported_date/dt, leading-zero service, old >32-char incident, unknown scope, pre-2026 closed, legacy manual row, local-only field, valid old closure, closed→open, older live record, equal conflicting version, missing vs null. Simulate crash after PG commit before ack; checkpoint resume and same snapshot re-run; manifest mismatch and aborted write; final delta modifying old ID. Run Drizzle migration on clean disposable PG18; test constraint and grants. No production test writes.

### Phase 0 synthetic preflight evidence

A Bun exercise built five synthetic rows with all 84 documented scalar keys. Each row survived a JSON encode/decode comparison. This checks key presence and the representation of supplied synthetic values. MySQL driver decoding, source type fidelity, database archive persistence, and importer decisions need separate checks.

| Synthetic input | Observed or required result | Evidence |
|---|---|---|
| Two old IDs with ` inc-shared ` and `INC-SHARED` | Both normalize to one canonical key. Migration must account for both old IDs and preserve their original values. The winner policy comes from explicit collision disposition. | Normalized key and original JSON verified. Import disposition pending (MV03/MV04). |
| Embedded space, 100 characters, 101 characters | Invalid embedded space rejected, 100 characters accepted, 101 rejected. Archive the original with a reason when canonical ticket creation is blocked. | Incident outcomes verified. Archive disposition pending (MV04). |
| Service number with leading zeros, explicit null, empty reported date, offsetless companion and zero closure date | Preserve original scalar representations. Apply date policy separately from original-value preservation. | JSON round trip verified. Source decoding and date conversion pending (MV02/MV05). |
| Null or unmatched Workzone | Retain source values. Ticket remains unmapped and outside ordinary scoped views until a verified match exists. | JSON round trip verified. Scope enforcement pending migration parity (MV06). |

### Archive access and replay drill (PostgreSQL 18.7)

A disposable PostgreSQL cluster applied migrations `0000`–`0004` and exercised one synthetic quarantined archive row with four distinct roles. This drills the grant pattern and replay primitive.

| Role | Verified result |
|---|---|
| Archive writer | Could insert a row and select `legacy_ticket_id` and `row_hash`. Payload SELECT, UPDATE and DELETE were denied. |
| API and worker | Each could select from `tickets`. Archive payload SELECT was denied for both. |
| Recovery operator | Could read the original payload. TRUNCATE was denied. |

Replaying the same legacy ID with a different payload via `ON CONFLICT (legacy_ticket_id) DO NOTHING` preserved the first row and hash. The importer still needs to compare the incoming hash with the stored hash after a conflict and stop the batch on discrepancy before advancing its checkpoint. The test did not install service grants, exercise the imported-row path with a ticket FK, or establish production archive encryption and audit controls.

### Full key archive encoding probe

A separate disposable PostgreSQL 18.7 database applied migrations `0000`–`0004` and wrote one synthetic quarantine archive with all 84 keys. PostgreSQL JSONB preserved explicit nulls, empty strings, UTF-8 text, surrounding spaces, a leading-zero service number, an INT maximum, tinyint numerics, and a six-digit fractional timestamp string. Rebuilding the checksum over ordered key/value pairs from the retrieved JSONB matched the original SHA-256. Replacing empty text with null or shortening the fractional string changed the hash. This validates the proposed lossless representation on the synthetic payload. The production decoder and historical ETL remain separate checks.

On 2026-11-29 the v1 encoder passed a second synthetic round trip through PostgreSQL 18.7 JSONB over a private Unix socket. The bound parameter used serialized JSON cast from text to JSONB, and the return value was parsed from JSONB text before recomputing the checksum. The first attempt binding serialized JSON directly as JSONB failed the encoder's field count check. Use explicit serialization and verify the stored JSON value is an object when connecting the archive writer. This probe used a SELECT expression. The MySQL reader, archive writer transaction and migration checkpoints still require integration evidence.

A follow-up probe applied migrations `0000`–`0005` to a fresh PostgreSQL 18.7 cluster and used the v1 encoder on one synthetic 84-field row. A parameterized transaction inserted one migration run and one quarantine archive record with a 32-byte checksum. The stored checksum and the checksum reconstructed from the returned JSONB both matched. The forced rollback left zero run and archive rows. The database owner ran the probe. The end-to-end migration service role, checkpoint handling and canonical ticket import still require separate validation.

### Encrypted archive envelope primitive (ADR-067)

The current pure TypeScript primitive serializes the complete 84-field archive record, encrypts it with AES-256-GCM, binds the tag to `run_id` and `legacy_ticket_id`, and derives a separate HMAC-SHA-256 replay digest using HKDF-SHA-256. Synthetic tests verify round-trip, 12-byte random nonces, stable keyed hash, wrong key/identity rejection, ciphertext tampering, malformed envelope rejection, and absence of plaintext in the envelope shape. The Drizzle JSONB type is the envelope; the physical database schema is unchanged.

This is not a database recovery drill. No key was created or read from Keychain, no ciphertext was inserted into local `dompis_v3`, and the archive table remains empty. Before ETL, stage the key through an operator-only provider, test authenticated restore and key recovery on an isolated PostgreSQL 18.7 cluster, and verify API/worker cannot read the envelope or key while a recovery operator can decrypt it. Never deploy archive key material to the API or worker process.

The source-side probe restored the registered 12-table encrypted snapshot into network-isolated MySQL 8.0.46. Its SELECT-only reader extracted the first 512 and last 512 tickets by old ID, plus 64 with nonzero microseconds. The distinct sample contained 1,087 rows. With the connection timezone fixed to UTC, an explicit 84-column JSON projection returned temporal strings at their source precision and signed integers as numbers. The encoder accepted all sampled rows, including the 64 with fractional values. Only aggregate counts and failure categories were emitted. This validates a sample of archive serialization. Full row accounting, runtime field transforms and checkpoint reconciliation remain open.

### Historical closure and WIB day-boundary drill

An isolated PostgreSQL 18.7 database applied migration files `0000`–`0004`. The original lifecycle constraint rejected an open ticket with a canonical `closed_at`; Phase 0D removed that constraint because status and source timestamps are independent facts. The current core transform now preserves a valid `closed_at` for an open/reopened lifecycle and adds `open_with_legacy_closed_at`. The regression test passes. Migration 0006 removes the obsolete constraint from the persistent schema, but is not applied; the migration writer still needs full source-row accounting and import rehearsal.

Four synthetic tickets exercised the start and end of a WIB business day, missing resolve time, and missing local close time. The hourly predicate included the close exactly at the start and excluded the close exactly at the next start. A closed ticket with a resolve time but without `closed_at` contributed no hourly close. Closed tickets with no resolve time retained NULL compliance. This test covers schema acceptance and the documented predicates. It does not establish how many source conflicts can be promoted or validate the reporting implementation.

### Snapshot incident reconciliation baseline

The registered MySQL snapshot has 1,108,814 old ticket IDs. Of these, 1,108,772 pass the canonical-key shape check and 42 require full-row retention with an invalid-character reason. The canonical normalization scan reported zero collision groups among valid keys. The valid-key count is the starting population for further eligibility validation. The dry-run must reconcile every old ID to exactly one final disposition and verify that quarantined original values remain retrievable through the restricted recovery path.

### Restricted ticket ETL login and restore

Two disposable PostgreSQL 18.7 databases ran on a private socket. The operator applied schema migrations as the object owner, and a separate login with no administrative role attributes performed the ticket/archive writes. The login received column-level INSERT and SELECT grants for the tested ticket and archive fields, plus SELECT on sync-run ID and stream. The operator precreated the synthetic legacy migration run.

The first transaction wrote one ticket and one linked archive row. A replay and a replay after custom-format dump/restore preserved the ticket UUID and original archive hash. Each login session was denied archive payload SELECT, user password hash SELECT, ticket UPDATE, archive DELETE, sync-run UPDATE and CREATE TABLE in the application schema. The login used the private rehearsal socket. Production login authentication, organization/user imports, checkpoints and live upserts require separate proof and grants on the registered target.

A follow-up on PostgreSQL 18.7 ran the actual v1 archive encoder and core transform on a synthetic open ticket with old closure time and unmapped Workzone. The restricted login inserted the candidate and its 84-field archive atomically using column-level grants. Replay preserved the same ticket UUID, legacy ID and checksum. The recovery-side check verified the original closure value in the archive, an empty canonical closure and Workzone, and the corresponding quality flag. The writer was denied archive payload reads, password hash reads, ticket updates and checkpoint updates with SQLSTATE 42501. This probe leaves checkpoint grants to the separate checkpoint rehearsal and uses a disposable role and database.

### Transaction, disconnect and checkpoint race drills

Two isolated PostgreSQL 18.7 clusters used synthetic checkpoint data. The transaction drill applied migrations `0000`–`0004`, connected as a restricted ETL role, inserted a ticket and linked archive, and advanced its checkpoint inside one transaction.

- Closing the session without COMMIT left zero tickets, zero archive rows and checkpoint position zero.
- A committed run produced one ticket, one linked archive row and checkpoint position one. Replaying the batch from a fresh connection preserved the UUID, hash and position. This exercises ignored client acknowledgement through replay. It does not inject a transport failure after COMMIT.
- A wrong manifest and a changed archive hash both failed without changing the committed rows or position. The rehearsal RLS policy prevented an UPDATE from reaching the upstream closed checkpoint.
- In the race drill, a second connection trying to lock the same checkpoint was rejected with SQLSTATE `55P03` after a 250 ms lock timeout. After the first connection committed position one, a stale update expecting position zero affected zero rows.

These results validate the primitives for MV10. The production importer, live-sync coordination, actual manifests, service grants and full historical rehearsal remain separate checks.

A follow-up in PostgreSQL 18.7 used a disposable NOLOGIN writer role via `SET ROLE`. The synthetic transaction acquired the writer lock, checked its manifest and checkpoint, wrote a ticket and linked archive, and advanced the checkpoint. Replay retained the same UUID and position without another row. An archive hash or UUID mismatch failed after a candidate insert and rolled that insert back. A wrong manifest failed before any insert. A second prepared batch forced to roll back preserved the first committed position and row counts. The writer could update only the state column on its exact rehearsal stream under row-level security. Both the NOSSA Closed checkpoint and another migration snapshot checkpoint were unchanged. The writer was denied archive payload SELECT. These grants are evidence for the isolated role and were kept out of the persistent target. The importer must reproduce this behavior when its registration, connection and actual snapshot checkpoint are available.

### Lost COMMIT acknowledgement and shared writer guard

- **Lost acknowledgement.** A local proxy on a private Unix socket withheld PostgreSQL's actual `CommandComplete(COMMIT)` frame and closed the connection. The client returned an error without seeing an acknowledgement. A fresh direct connection found the committed ticket, its archive row and checkpoint position one. The next batch started from position one and advanced to two. The first UUID, archive hash and upstream closed checkpoint stayed unchanged. This verifies a real transport interruption in the synthetic SQL exercise.
- **Shared writer guard.** A synthetic worker session held a session-level advisory lock and wrote one uncommitted row on the same connection. A separate session on the same database failed to acquire a transaction-level advisory lock with the same key. Closing the worker connection rolled back the pending row and released its lock. The migration session then acquired the lock, inserted one row and committed. The transaction lock was released on commit. A separate database accepted the same key during the worker's lock, confirming that the guard is database-local.

The drills prove PostgreSQL behavior on disposable clusters. The importer and runtime worker must still prove that they use the same database and key, respect a failed acquisition, bind guarded writes to the owning connection, and stop cleanly after connection failure.

### Exact Workzone membership reconciliation before account activation

Compare the approved legacy effective set after translating both old IDs to UUIDs through the same registered manifest. Retain an internal record for each expected pair whose user or Workzone cannot be mapped. Expand prospective target grants through active hierarchy paths, deduplicate them and ignore a direct grant to the structural Area. Evaluate the proposed scope while the candidate accounts remain inactive. The normal login and runtime authorization gates continue to enforce account activation and capability. Reconcile authorized global access separately.

Given resolved staging relations `expected_scope_pairs` and `observed_scope_pairs` with the two UUID columns below, validate both directions. Stage these relations in a restricted session and record only counts in shared logs.

```sql
SELECT target_user_id, target_workzone_id FROM observed_scope_pairs
EXCEPT
SELECT target_user_id, target_workzone_id FROM expected_scope_pairs;

SELECT target_user_id, target_workzone_id FROM expected_scope_pairs
EXCEPT
SELECT target_user_id, target_workzone_id FROM observed_scope_pairs;
```

Do not activate an account with an unmapped or unapproved difference. Keep authorization of the prospective role separate from Workzone membership review. Roll back activation if the approved snapshot, active path or grants changed after comparison.

The isolated PostgreSQL 18.7 probe applied migrations `0000`–`0005`, exercising four inactive synthetic users and two Workzones below a structural Area. Two mapped expected and two observed pairs matched in count, while the set comparisons found one added pair and one removed pair. The manifest translation also caught one unmapped pair. Overlapping Region and Workzone grants produced one observed pair, and a stored structural Area grant yielded none. The probe did not import legacy user accounts.

## 5. Sign-off record
Snapshot ID/schema hash: ___; source/target counts: ___; exception counts and decision IDs: ___; rules version: ___; asOf/timezone: ___; tests/results: ___; performance: ___; rollback/restore proof: ___; business owner: ___; DBA: ___; security: ___; release decision: GO / NO-GO. Record actual outcome in Handover; never fill with assumed success.

## v1.3 additional master and authorization acceptance gates
| Gate | Required evidence |
|---|---|
| ORG-M01 | every eligible old region/branch/area/service_area ID accounted for in target or approved exception; one deterministic structural Area parent is persisted in the manifest, is not inferred as a business grouping, and cannot be granted to ordinary users; admin API and import reject ordinary grants to this Area, scope queries ignore injected grants to it, and impact previews and pickers apply the same exclusion; exact descendant and explicit global grants stay valid; no Region-by-Region owner crosswalk required |
| ORG-M02 | zero orphan active masters; exact parent chain and parent-scoped uniqueness; no ambiguous alias accepted |
| ORG-M03 | every eligible user mapped; username collisions handled; password rehash/reset and role disposition approved; sessions not migrated |
| ORG-M04 | each old direct/junction grant accounted for, duplicate/null/orphan/conflict recorded; per-user old vs new effective workzone set difference approved; zero unapproved privilege expansions |
| ORG-M05 | per-level rollups reconcile (current hierarchy), distinct ticket counts across overlapping grants, unknown scope separately counted by privileged operator |
| ORG-M06 | revoke and reparent tests invalidate cursor/SSE/export; no out-of-scope access across all endpoints; rollback rehearsal with master mapping preserved |
Do not count an unmapped legacy row as successfully scoped. Compare source/target by fixed snapshot and approved old→new ID mapping, record accepted exclusions separately.
