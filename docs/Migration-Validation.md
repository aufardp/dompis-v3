# Migration Validation — acceptance gate v1.3

**Environment boundary:** the registered MySQL snapshot and all row-quality counts in this document come from the owner's local development copy of `dompis_db`, not production. The owner clarified that invalid booking values and Workzone mismatches may be artifacts of earlier v2 local ticket creation/import behavior. Do not treat their counts or values as production defects or expected production migration results. Production must be profiled separately if/when an approved production snapshot is available.

## 1. Row accounting
Fixed snapshot manifest and same scope, asOf and business timezone for both systems. Use aggregate output and synthetic examples; no real incident/PII in logs. Every old ID must have exactly one archive row with its original scalar values; owner requires no automatic expiry. Counts: source rows = imported + merged + quarantined + excluded. `excluded` means excluded from canonical runtime tickets, never omitted from history; quarantined/excluded values remain archived with a reason. Count target canonical incident distinct for imported/merged groups; duplicate source IDs = 0, duplicate canonical incidents = 0, orphan mapped rows = 0. Merged groups need signed winner/reason; quarantine/exclusion reasons and counts reviewed; any unarchived source value is data loss and blocks release. Target count need not equal old row count due collision grouping, quarantine, or new live tickets; reconcile exact differences. Validate by old ID and normalized incident, not counts only. Compare typed values and hashes against expected transformed sample/full deterministic checks. Keep encrypted manifest and validation evidence.

The pure `validateLegacyTicketRowAccounting` helper checks aggregate source/archive equality and the disposition sum, and rejects invalid or overflowing counts. It does not prove per-ID uniqueness, archive content, canonical incident uniqueness, or that the counts came from the registered snapshot; those remain dry-run/reconciliation gates.

`validateLegacyTicketBatchIdentity` adds a bounded-batch identity check: each source legacy ID must have exactly one archive disposition, archive rows cannot be orphaned or duplicated, imported/merged rows must map to UUIDv7, and quarantine/exclusion rows must carry a reason without a target ticket. It returns sanitized reason codes and counts only. This is still a pure validator: it does not read the registered snapshot, validate ciphertext, resolve incident collisions, persist a checkpoint, or prove whole-snapshot completeness.

The current transactional page importer writes manual rows (`is_manual=1`) as encrypted `quarantined` archive rows with reason `manual_ticket_pending_eligibility_review`; it does not create a canonical ticket for them. This is a reversible holding disposition, not a final business exclusion. If a future source snapshot contains such rows, report the count for review before closing MV04 and retain their old IDs/payloads until an approved canonical mapping or final disposition exists.

`fingerprintLegacyMigrationManifest` validates the registered source identity, capture timestamp with explicit timezone, schema fingerprint, ticket count, high-water ID, and exact 12-table allowlist. Its SHA-256 fingerprint is deterministic across table ordering and hex case. The fingerprint detects a changed manifest on resume; it is not a signature and does not prove the snapshot artifact's authenticity or integrity. Those properties still depend on the registered encrypted artifact and verified restore.

`validateLegacyMigrationCheckpointResume` checks that the persisted checkpoint fingerprint matches the current manifest, positions are safe and monotonic, and the proposed keyset batch stays within the snapshot high-water ID. A completed checkpoint is accepted only when its last committed ID reaches the high-water ID. This does not lock or read PostgreSQL, guarantee one writer, or atomically persist a batch; the database transaction/advisory-lock rehearsal remains mandatory for the runner.

`transformLegacyTicketBatch` is a non-writing batch harness for pages up to 500 rows. It validates each full 84-field archive scalar row, enforces increasing `id_ticket` values after a supplied checkpoint, runs the verified core projection, and returns only aggregate candidate/quarantine/quality counts plus the last ID. Invalid archive or projection rows fail the whole batch. It does not assign final import/merge/exclusion dispositions, detect duplicate normalized incidents across pages, encrypt or persist archive payloads, or prove that pages cover the registered snapshot.

`scripts/legacy-ticket-snapshot-dry-run.ts` and `bun run migration:legacy:dry-run` connect that harness to the registered encrypted snapshot. The runner verifies the snapshot manifest and SQL checksum, restores it into a disposable MySQL 8.0.46 container with networking and binary logging disabled, checks the registered schema/table inventory, then creates a temporary reader with SELECT grants limited to the 12 registered tables. It reads `ticket` by bounded `id_ticket` keyset pages (maximum 500), validates every archive row and core transform, and calculates normalized incident collision groups. It reads target Workzone names/UUIDs from local PostgreSQL `dompis_v3` inside a read-only transaction. It writes no source or target business rows. Output contains aggregate counts/reason codes only; a mode-0600 sanitized evidence file is saved next to the private snapshot artifact. The temporary reader/container are stopped and the in-memory snapshot key buffer is cleared on exit. This runner is a dry-run, not an importer: any normalized incident collision requires manual disposition, and aggregate candidate status does not authorize target writes.

The runner intentionally pins a registered snapshot ID, capture identity, row count, and schema fingerprint. A different snapshot requires an explicit registration and updated evidence rather than silently reading whichever backup happens to be present. The protected artifact, manifest, row payloads, and credentials must remain outside Git.

## 2. Required checks
| ID | Check | Gate |
|---|---|---|
| MV01 | Source schema/manifest/checksum and backup restore | Exact match/verified |
| MV02 | Complete field disposition incl. production drift | 100%, approved |
| MV03 | Row accounting and old ID → UUID mapping | zero unaccounted rows; no orphans |
| MV04 | Normalized collisions/invalid IDs/manual rows | signed disposition, no silent merges |
| MV05 | Reported/status/booking/resolve/closed times incl. midnight WIB, zero date, timezone | compare, invalid quarantined/flagged |
| MV06 | User scope policy and unknown zone | imported legacy users inactive/zero-scope; no cross-scope exposure; v3 grants are explicit |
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

### Clean PostgreSQL migration and database-test isolation rehearsal (2026-12-01)

A fresh local scratch database named `dompis_v3_test_phase3a_20261201` was created, all seven Drizzle migrations (`0000`–`0006`) were applied with `bun run db:migrate`, and the full workspace test suite ran against that database. Catalog checks found 20 public base tables, seven migration journal rows, native `uuidv7()` available, none of the three retired ticket columns, and 16 archive constraints. Database-backed API and DB tests used transactional synthetic fixtures. The scratch database was dropped after verification. Persistent development database `dompis_v3` was not used or changed.

Database-backed tests now share `getVerifiedTestDatabaseUrl`: they require an explicit `DOMPIS_TEST_DATABASE_NAME`, a local PostgreSQL host, an exact URL/database-name match, and the `dompis_v3_test_` prefix. This prevents accidental test runs against `dompis_v3` or a remote database. Four unit cases exercise acceptance and rejection paths. The guard does not create/reset databases and is not a substitute for role-specific migration/recovery testing.

Actual test result: after extending the guard to reject `host` and `hostaddr` connection overrides that could redirect a local-looking URL, `bun --no-env-file test` passed 145 tests / 600 assertions across 41 files with `DATABASE_URL` and `DOMPIS_TEST_DATABASE_NAME` explicitly set to the disposable scratch database. The guard has five unit cases. `bun run typecheck`, `bun run build`, and `git diff --check` passed afterward. The migration rehearsal ran as the local database owner; it does not prove the future least-privilege ETL login, archive-key recovery, checkpoint replay, or persistent writer behavior.

### Full key archive encoding probe

A separate disposable PostgreSQL 18.7 database applied migrations `0000`–`0004` and wrote one synthetic quarantine archive with all 84 keys. PostgreSQL JSONB preserved explicit nulls, empty strings, UTF-8 text, surrounding spaces, a leading-zero service number, an INT maximum, tinyint numerics, and a six-digit fractional timestamp string. Rebuilding the checksum over ordered key/value pairs from the retrieved JSONB matched the original SHA-256. Replacing empty text with null or shortening the fractional string changed the hash. This validates the proposed lossless representation on the synthetic payload. The production decoder and historical ETL remain separate checks.

On 2026-11-29 the v1 encoder passed a second synthetic round trip through PostgreSQL 18.7 JSONB over a private Unix socket. The bound parameter used serialized JSON cast from text to JSONB, and the return value was parsed from JSONB text before recomputing the checksum. The first attempt binding serialized JSON directly as JSONB failed the encoder's field count check. Use explicit serialization and verify the stored JSON value is an object when connecting the archive writer. This probe used a SELECT expression. The MySQL reader, archive writer transaction and migration checkpoints still require integration evidence.

A follow-up probe applied migrations `0000`–`0005` to a fresh PostgreSQL 18.7 cluster and used the v1 encoder on one synthetic 84-field row. A parameterized transaction inserted one migration run and one quarantine archive record with a 32-byte checksum. The stored checksum and the checksum reconstructed from the returned JSONB both matched. The forced rollback left zero run and archive rows. The database owner ran the probe. The end-to-end migration service role, checkpoint handling and canonical ticket import still require separate validation.

### Encrypted archive envelope primitive (ADR-067)

The current pure TypeScript primitive serializes the complete 84-field archive record, encrypts it with AES-256-GCM, binds the tag to `run_id` and `legacy_ticket_id`, and derives a separate HMAC-SHA-256 replay digest using HKDF-SHA-256. Synthetic tests verify round-trip, 12-byte random nonces, stable keyed hash, wrong key/identity rejection, ciphertext tampering, malformed envelope rejection, and absence of plaintext in the envelope shape. The Drizzle JSONB type is the envelope; the physical database schema is unchanged.

On 2026-12-01, migration `0006_retire_unused_ticket_fields.sql` was rehearsed on a PostgreSQL TEMP `tickets` table inside a transaction on the registered `dompis_v3` connection. The fixture reproduced the three expected constraints and one empty-detail open row. The actual migration file completed; a catalog assertion confirmed the three retired columns and lifecycle/closed-at constraint were absent on the TEMP table, then the transaction rolled back. No persistent object or row changed. An initial fixture attempt failed because it omitted two constraints that the migration drops; this was a fixture defect, corrected before the successful run. This validates SQL behavior on a matching synthetic shape, not permission to apply the destructive migration to persistent `public.tickets`; explicit approval and verified backup remain required.

This is not a database recovery drill. No key was created or read from Keychain, no ciphertext was inserted into local `dompis_v3`, and the archive table remains empty. The owner defers operational key recovery while this Mac is used only for development. Before importing real historical archive rows or preparing production, stage a recoverable key through an operator-only provider, test authenticated restore and key recovery on an isolated PostgreSQL 18.7 cluster, and verify API/worker cannot read the envelope or key while a recovery operator can decrypt it. Synthetic development rehearsals may use disposable keys. Never deploy archive key material to the API or worker process.

The source-side probe restored the registered 12-table encrypted snapshot into network-isolated MySQL 8.0.46. Its SELECT-only reader extracted the first 512 and last 512 tickets by old ID, plus 64 with nonzero microseconds. The distinct sample contained 1,087 rows. With the connection timezone fixed to UTC, an explicit 84-column JSON projection returned temporal strings at their source precision and signed integers as numbers. The encoder accepted all sampled rows, including the 64 with fractional values. Only aggregate counts and failure categories were emitted. This validates a sample of archive serialization. Full row accounting, runtime field transforms and checkpoint reconciliation remain open.

### Historical closure and WIB day-boundary drill

An isolated PostgreSQL 18.7 database applied migration files `0000`–`0004`. The original lifecycle constraint rejected an open ticket with a canonical `closed_at`; Phase 0D removed that constraint because status and source timestamps are independent facts. The current core transform now preserves a valid `closed_at` for an open/reopened lifecycle and adds `open_with_legacy_closed_at`. The regression test passes. On 2026-12-01, migration 0006 removed the retired fields/constraints from local `dompis_v3` after a durable backup/restore rehearsal; this schema operation does not imply historical row accounting or ticket import completion.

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

### Legacy scope parity — superseded by the owner's explicit v3 grant policy

The comparison procedure below is historical design evidence, not a v3 migration requirement. Legacy profile and junction scopes are not imported. Keep migrated accounts inactive with zero grants; Superadmin assigns v3 scopes explicitly through User Management. Verify that migration created no `user_scopes` rows and that inactive or zero-scope accounts are denied. The normal login and runtime authorization tests cover explicit v3 grants.

Given resolved staging relations `expected_scope_pairs` and `observed_scope_pairs` with the two UUID columns below, validate both directions. Stage these relations in a restricted session and record only counts in shared logs.

```sql
SELECT target_user_id, target_workzone_id FROM observed_scope_pairs
EXCEPT
SELECT target_user_id, target_workzone_id FROM expected_scope_pairs;

SELECT target_user_id, target_workzone_id FROM expected_scope_pairs
EXCEPT
SELECT target_user_id, target_workzone_id FROM observed_scope_pairs;
```

The set-difference queries above may be used for legacy discovery only. Their results do not authorize copying legacy grants or delaying migration; the owner-approved account state remains inactive and unscoped.

The isolated PostgreSQL 18.7 probe applied migrations `0000`–`0005`, exercising four inactive synthetic users and two Workzones below a structural Area. Two mapped expected and two observed pairs matched in count, while the set comparisons found one added pair and one removed pair. The manifest translation also caught one unmapped pair. Overlapping Region and Workzone grants produced one observed pair, and a stored structural Area grant yielded none. The probe did not import legacy user accounts. This result is historical evidence and does not supersede the owner's later decision to assign v3 scopes explicitly.

### 2026-12-01 registered snapshot dry-run

`bun run migration:legacy:dry-run` completed against the registered snapshot ID `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7`. It restored the artifact to isolated MySQL 8.0.46, verified its authenticated SQL checksum, all 12 source table counts, 84 ticket columns and schema SHA-256 `a5bc1b12b6c7301aacec9c830c987f815793fac13734926118214df2238481ca`, then streamed 500-row maximum keyset pages through the SELECT-only reader.

| Reconciliation | Actual result |
|---|---:|
| Registered source ticket rows | 1,108,814 |
| Rows processed / archive scalar rows validated | 1,108,814 / 1,108,814 |
| Final source high-water ID | 114,851,586 |
| Normalized core candidates | 1,108,772 |
| Invalid incident rows | 42 (`invalid_characters`) |
| Normalized incident collision groups | 0 |
| Unmapped Workzone rows / blank Workzone rows | 7,171 / 16 |
| PostgreSQL ticket writes | 0 |

The corrected aggregate evidence is stored mode 0600 beside the protected snapshot artifact and is not committed. It validates the bounded snapshot reader, source/archive shape, incident normalization disposition count, and core Workzone/lifecycle flags. It does **not** validate the final target field projection, `source_vlookup` classification, a persistent 84-field encrypted archive, legacy ID→UUIDv7 mapping, PostgreSQL row writes/checkpoints, or user-scope parity. Thus MV01 source restore and the read-only portions of MV02/MV03/MV04 pass for this snapshot; their full migration gates remain open until persistent row-level dispositions and target reconciliation exist.

### Latest full transform rerun — 2026-12-01

The snapshot-backed dry-run was rerun after integrating legacy typed attributes, WIB parsing for offsetless status/booking text, and the snapshot-authoritative type/KPI projections. It exited successfully with `processedRows=archiveValidatedRows=1,108,814`, `candidateRows=1,108,772`, `invalidIncidentRows=42`, 0 normalized incident collision groups, 135 lookup rows, and high-water ID 114,851,586. Latest quality flags include `invalid_booking_date=7,329`, `unmapped_workzone=7,171`, `missing_workzone=16`, `closed_before_reported=409`, `closed_without_closed_at=9,975`, `missing_reported_at=8`, `open_with_legacy_closed_at=10,057`, `resolved_before_reported=7`, and `unknown_status=9`. Unsupported booking formats are not guessed: `booking_at` remains null with a quality flag, and the complete raw row remains covered by the encrypted archive contract. Historical row writes remain zero. This is all-row transform evidence, not acceptance of a full canonical field map, final manual/collision disposition plan, restricted writer, or persistent row reconciliation.

After ADR-076/077 and migration 0007, the local snapshot dry-run was repeated and again completed all 1,108,814 rows, validating 1,108,814 archive shapes, 1,108,772 canonical candidates, 42 invalid incidents and 0 normalized-incident collision groups. The PostgreSQL importer integration test against a separate disposable database migrated through 0007 passed (1 test, 17 assertions), including the `description_actual_solution` → `actual_solution` stored value and NULL `c_description_serviceid` for historical input. No ticket/archive rows were written to persistent `dompis_v3` or to the registered MySQL source. These results describe the owner's local development snapshot only.

### 2026-12-01 source_vlookup candidate-to-history audit

The snapshot dry-run reads all 135 `source_vlookup` rows through the temporary SELECT-only MySQL reader and builds the existing shared resolver. It evaluates the shared v3 candidate classifier for every one of the 1,108,814 ticket rows and compares type 1/type 2 candidates to the stored legacy fields. Results are aggregate-only; no labels, ticket values, IDs, or customer data were printed or written. Candidate-vs-stored differences are a reconciliation baseline, not a source-validation failure; `sourceValidationStatus` is tied to complete source row accounting and normalized incident collisions. ADR-072 now defines the v3 canonical type projection while the archive retains exact old values.

| Comparison | Matches | Differences / notes |
|---|---:|---:|
| Type 1 against stored field | 1,042,569 | 66,245; 36,124 stored values missing |
| Type 2 against stored field | 968,203 | 140,611; 56 stored values missing |
| Type 1 + type 2 pair | 965,364 | 143,450 |
| Candidate decision reason | catalog 591,164 | catalog miss 157,652; override 320,863; unsupported route 39,135 |
| Rows containing a stored `RESELLER` → candidate `INDIBIZ` difference | — | 9,363 (may overlap another field difference; not a partition) |

This is a candidate-versus-stored-history comparison. It is different from the Phase 0C candidate-versus-legacy-evaluator parity result (1,097,734/1,108,814 agreement with only the approved 11,080 label consolidation). Stored historical values may reflect manual edits, old rule versions, or missing inputs; these differences are not permission to alter MySQL history. Under ADR-072 the v3 canonical projection uses the snapshot-pinned mapping/classifier, while the encrypted archive retains exact source values. The legacy snapshot omits `C_DESCRIPTION_SERVICEID`, so classification supplies `NULL` for the DATIN tier input, as in the prior snapshot evaluator. The dry-run remains non-writing; repeated runs produced identical row counts, type counts, reason counts, collision results, and `sourceValidationStatus=validated`, with different private `verifiedAt` timestamps.

### 2026-12-01 KPI segment projection reconciliation

`classifyTicketKpiSegment` (ADR-073) derives the v3 candidate from the snapshot-pinned type 2 output and uses `customer_segment` only for `PERMINTAAN`. The second full-snapshot dry-run ran with the final alias list. It processed 1,108,814/1,108,814 rows and all 135 lookup rows, found zero normalized incident collision groups, and produced no MySQL or PostgreSQL business writes.

| Candidate `kpi_seg` | Candidate rows | Stored legacy rows |
|---|---:|---:|
| `b2c` | 780,770 | 433,462 |
| `b2b` | 128,825 | 441,932 |
| `netral` | 199,219 | 233,420 |
| `unknown` | 0 | 0 |
| Missing/invalid stored value | — | 0 |

Candidate and stored values match for 690,545 rows and differ for 418,269. These are alternative rule outputs: the old stored column is generated from a simpler SQL expression, while v3 uses the observed v2 report classifier and the selected snapshot mapping. The exact legacy value remains in the protected archive; this delta does not authorize correction of MySQL history. Validate report population and scope parity before publishing segment metrics, and complete row-level archive/target reconciliation before any migration write.

### 2026-12-01 compliance TTR projection audit

The full dry-run now invokes the same type projection, legacy core timestamp transform, and shared compliance evaluator used by the importer. It emits aggregate counts only. The audit does not compare old `ttr_deadline_at`/`ttr_comply_status` values because their historical rule version and timestamp semantics are not a safe v3 input. `manualRows` is a subset of valid incident candidates and is excluded from TTR threshold/evaluation counts pending its quarantine review; invalid incidents have no canonical TTR projection.

| Projection outcome | Rows |
|---|---:|
| Snapshot rows | 1,108,814 |
| Valid incident candidates | 1,108,772 |
| Invalid incident quarantine | 42 |
| Manual candidates | 0 |
| Applicable threshold known | 780,712 |
| Threshold unknown / neutral / ineligible type | 328,060 |
| Closed eligible compliance evaluated | 328,722 |
| Comply | 214,568 |
| Not comply | 114,154 |
| Not evaluated (open, unknown, missing/invalid required input, or ineligible) | 780,050 |

The full accounting invariants pass: threshold-known + threshold-unknown equals non-manual candidates; comply + not-comply equals evaluated; evaluated + not-evaluated equals all valid incident candidates. These are candidate-derived historical counts, not a published KPI or a validation of legacy stored results. In particular, the open/unknown/ineligible denominator remains unavailable rather than being counted as compliant. The projection preserves the six-decimal timestamp computation and only uses the UTC `reported_date_dt` companion already validated in the snapshot evidence. No historical target rows were written.

### 2026-12-01 canonical ticket column contract

`packages/db/src/legacy-ticket-target-contract.ts` gives each Drizzle `tickets` column exactly one historical-import disposition. Its test introspects `getTableConfig(tickets)` so a schema column addition or rename fails until the disposition is updated. Before inserting each ticket page, the importer also checks the projected row's column names against the reviewed `legacy_core_projection`, `legacy_field_projection`, and `derived_rule_projection` set; a missing or unexpected name aborts the transaction with a sanitized error. Test evidence: 3 contract tests/12 assertions passed, and the full PostgreSQL scratch suite passed 158 tests/638 assertions. This is schema/row-shape completeness evidence, not proof that every legacy field has a verified typed transform or that the entire source has been imported.

## 5. Sign-off record
Snapshot ID/schema hash: ___; source/target counts: ___; exception counts and decision IDs: ___; rules version: ___; asOf/timezone: ___; tests/results: ___; performance: ___; rollback/restore proof: ___; business owner: ___; DBA: ___; security: ___; release decision: GO / NO-GO. Record actual outcome in Handover; never fill with assumed success.

## v1.3 additional master and authorization acceptance gates
| Gate | Required evidence |
|---|---|
| ORG-M01 | every eligible old region/branch/area/service_area ID accounted for in target or approved exception; one deterministic structural Area parent is persisted in the manifest, is not inferred as a business grouping, and cannot be granted to ordinary users; admin API and import reject ordinary grants to this Area, scope queries ignore injected grants to it, and impact previews and pickers apply the same exclusion; exact descendant and explicit global grants stay valid; no Region-by-Region owner crosswalk required |
| ORG-M02 | zero orphan active masters; exact parent chain and parent-scoped uniqueness; no ambiguous alias accepted |
| ORG-M03 | every eligible user mapped; username collisions handled; password rehash/reset and role disposition approved; sessions not migrated |
| ORG-M04 | legacy direct/junction grants are not imported under the owner-approved v3 policy; imported accounts are inactive with zero grants; User Management tests verify explicit v3 scope assignment and no implicit ancestor expansion |
| ORG-M05 | per-level rollups reconcile (current hierarchy), distinct ticket counts across overlapping grants, unknown scope separately counted by privileged operator |
| ORG-M06 | revoke and reparent tests invalidate cursor/SSE/export; no out-of-scope access across all endpoints; rollback rehearsal with master mapping preserved |
Do not count an unmapped legacy row as successfully scoped. Legacy grant aggregates are discovery evidence only, not a migration target. Validate only the approved inactive/zero-scope import state here; Superadmin's later v3 assignments are tested through User Management.

### Rehearsal writer for a registered ticket snapshot

Run `bun --no-env-file scripts/legacy-ticket-import-rehearsal.ts` against an isolated PostgreSQL restore containing the verified organization UUIDs and migration 0006. The operator supplies the local socket in `LEGACY_IMPORT_SOCKET`, the disposable database in `DOMPIS_TEST_DATABASE_NAME`, a restricted login in `LEGACY_IMPORT_ROLE` and an owner-only 32-byte binary key file in `LEGACY_ARCHIVE_KEY_FILE`. Keep the key and its recovery copy outside the repository and application runtime. A repeat rehearsal must use the same snapshot, key and run UUID.

Provision one `sync_runs` row for `legacy_migration` and one `sync_checkpoints` row for `legacy_migration:<snapshotId>` pointing to that run. Initialize checkpoint state with the fingerprint from the registered dry-run and numeric `lastCommittedLegacyTicketId` zero. Grant the importer read access to Workzone identity, migration run/checkpoint identity and archive reconciliation metadata, insert access for projected ticket and archive columns, and update access only to its checkpoint state. Scope the run/checkpoint grants to the rehearsal. The writer verifies the source before making batch writes. Restart verifies earlier batches against their original archive hashes. A conflicting existing incident aborts the transaction for reconciliation. No unreviewed overlap is merged.

### 2026-12-01 full restricted-role snapshot execution

The registered 1,108,814-row snapshot was written to an isolated PostgreSQL 18 scratch database after copying the exact five organization tables from `dompis_v3` read-only. The temporary migration role was non-elevated, had only column-level ticket INSERT privileges (no table-level INSERT), and had no SELECT privilege on the encrypted archive payload. The runner completed the initial import and then a second replay from source ID zero against the same run/checkpoint. Final query evidence: 1,108,772 tickets; 1,108,814 archive rows (1,108,772 imported and 42 quarantined as `invalid_characters`); 0 duplicate incidents; 0 imported archive mappings without a canonical ticket; 0 invalid quarantine mappings; checkpoint high-water `114851586`; no ticket version changed during replay. Target persistent `dompis_v3` remained unchanged at 3 demo tickets and 0 archives. Scratch, temporary role and key were removed.

This closes full-snapshot first-pass accounting, encrypted archive persistence, resume from a committed mid-snapshot checkpoint, complete replay/idempotency on disposable PostgreSQL, and a one-row process-kill immediately after commit but before acknowledgment followed by successful replay. The `dompis_v3` schema-specific backup/restore gate for migration 0006 is also verified and applied; the durable artifact and Keychain recovery reference are recorded in `Database-Access.md`. It does not close MV02 canonical-field semantic parity, MV04 final invalid/manual-row disposition, MV08/09 report parity, MV14 signed load acceptance, or MV15 agreed RPO/RTO and complete rollback acceptance. MV06/ORG-M04 use the owner-approved v3 policy: migrated identities remain inactive and unscoped, and no legacy grant parity/import is required. Do not treat scratch evidence as permission to write historical data into `dompis_v3`; retaining real historical ciphertext still requires its separate recoverable archive key and verified operator grants.

## Phase 7 preflight — 2026-12-08

Phase 6 load acceptance is complete for the owner-approved limited rollout envelope under ADR-090. Production release remains **NO-GO** until the Phase 7 cutover prerequisites are met. Phase 3B closed with best-effort sync under ADR-089. The isolated import rehearsal remains the starting evidence for runbook preparation. Before scheduling the freeze, attach the approved production source snapshot and target identity, encrypted backup and archive recovery evidence, measured target storage capacity, and RPO/RTO and rollback rehearsal results. Reconcile canonical fields, quarantine dispositions, and historical reports at a fixed snapshot and `asOf`. Record the owner, DBA, and security approvals in the sign-off template above before executing the production switch.

The 1.2m synthetic run failed and remains in the evidence record; ADR-090 accepts only the measured limited rollout envelope, not unrestricted load. The local rehearsal target is the only target identified in the reviewed evidence. The production target and snapshot references are still needed to complete the release preflight.

### Current Phase 7 gate inventory — 2026-12-08

The following is an evidence inventory, not a cutover authorization. “Missing” means no approved production evidence is recorded in this repository; local/scratch rehearsal results do not substitute for it.

| Gate | Current evidence | Required before production execution |
|---|---|---|
| Source snapshot and target identity | Registered encrypted snapshot is from the owner's local `dompis_db`; it is explicitly not production. No production target is registered. | Owner-approved consistent production snapshot, manifest/checksum, capture identity and target registration with permitted actions. |
| Backup and archive recovery | Local database backup/restore is verified; historical archive rehearsal used a disposable key. No recoverable production archive key is provisioned. | Encrypted target backup with successful restore proof and separate recovery-only archive key with tested decrypt/restore and operator grants. |
| Capacity and workload | Synthetic import rehearsal completed on scratch; production target storage/WAL/lock behavior is not measured or signed. Phase 6 acceptance covers only its approved limited envelope. | Target capacity measurement and signed workload evidence on the intended target/profile, including migration ingestion and required API p95 checks. |
| Data and report reconciliation | Full local-snapshot scratch import/replay passed row accounting. Canonical semantics, final invalid/manual dispositions, and historical report parity remain open (MV02/MV04/MV08/MV09). | Fixed approved source snapshot and `asOf`; disposition for every row and exception; reconciled target counts, canonical fields, KPIs, drilldowns and exports, with signed deltas. |
| Live sync and final delta | Scratch ETL replay/recovery is verified; no production freeze/delta evidence exists. Phase 3B best-effort acceptance does not prove production cutover reconciliation. | Approved writer coordination/freeze or validated delta procedure; reconcile updates and deletions explicitly without deleting history on source absence. |
| Security, restore and rollback | Synthetic least-privilege role tests passed; production-role grants and agreed recovery objectives are not recorded. | Production least-privilege verification, no critical access/log/export findings, agreed RPO/RTO, and restore/rollback rehearsal meeting those objectives or an explicitly approved mitigation (MV13/MV15). |
| Approvals | No completed production sign-off record is present. | Named owner, DBA and security sign-offs; completed section 5 record; explicit production freeze/cutover authorization. |

Until the required evidence is attached and reviewed, keep release decision **NO-GO**. No production write, freeze, DDL/DML, role grant, key provisioning, or source endpoint call is authorized by this preflight inventory.
