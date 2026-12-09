# Database access and change control
Owner grants local agent MySQL and PostgreSQL read/write access. This is authorization, not a connection or credential. Register each target (engine, host, port, database, environment, allowed schemas, owner, role); verify identity before every write session using SELECT DATABASE(), @@hostname, @@port, CURRENT_USER() on MySQL or current_database(), inet_server_addr(), inet_server_port(), current_user on PG. Unknown target = stop writes. Never log DSN/password, commit secrets, export customer data to external services, or open public ports.

## Registered target — legacy local discovery only (2026-11-27)

| Attribute | Registration |
|---|---|
| Engine/address/database | MySQL 8.0.46, loopback `127.0.0.1:3306`, database `dompis_db`, container label `mysql_baru`; session identity was rechecked on 2026-11-27 |
| Environment/data provenance | Local legacy database; underlying row provenance is **unclassified** and may contain production-derived records. It is not disposable and is not an approved consistent migration snapshot. |
| Owner/authorization | DOMPIS application owner authorized local MySQL read/write access in the master engineering instruction; discovery task limits this registration to read-only. |
| Permitted scope | Metadata and bounded aggregate `SELECT` only on `ticket`, `source_vlookup`, `area`, `region`, `branch`, `service_area`, `users`, and `user_*` grant tables; read-only transaction, explicit statement timeout, no row-level PII output. For `source_vlookup`, output only aggregate counts/duplicate-conflict counts and column metadata; do not emit mapping values. |
| Role/credential | Effective principal observed as `root@%` on 2026-11-27; use existing local secret injection without displaying or recording credentials. This role is broader than discovery needs and was used only in explicit read-only transactions; no separate least-privilege migration role is registered. |
| Prohibited by this registration | DML/DDL, raw row exports, schema changes, migration, backup/cutover, ETL, or treating this live local database as a consistent snapshot. |

This registration authorizes only low-impact discovery queries described above. It does not satisfy Phase 0C/3A source snapshot, read-only migration-role, backup/restore, or retention gates.

The `source_vlookup` addition is a bounded Phase 0C/C0C-05 discovery allowance based on the application owner's standing database-access authorization. Its purpose is to compare deployed mapping-key integrity with the checked-in legacy seed. It does not authorize exporting mapping rows, executing the legacy seed, DML/DDL, or treating the live database as an approved migration snapshot. Record only sanitized aggregates in `Handover.md`.

## Registered capture — local MySQL migration snapshot (2026-11-28 WIB)

The owner authorized database access after the request for a consistent capture. The registered source `mysql_baru/dompis_db` was verified through loopback metadata and the container socket. The capture scope was limited to `ticket`, `source_vlookup`, `region`, `branch`, `area`, `service_area`, `users`, `user_area`, `user_branch`, `user_region`, and `user_sa`. All 11 tables are InnoDB. The earlier live source registration continues to govern routine discovery.

- Snapshot ID `dompis-v3-2026-11-27-e5e88062-0265-401e-93a8-99f91ebc4535`. UTC capture 2026-11-27 17:27:15–17:27:43 (2026-11-28 WIB).
- Single `mysqldump --single-transaction --quick --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --skip-triggers` run using the existing local backup principal. No source data or schema changes were made. Concurrent DDL during capture was not independently monitored.
- The 195,596,138-byte encrypted artifact and manifest are in the owner's private `~/Library/Application Support/DOMPIS v3/Snapshots/<snapshot ID>/` directory. SQL was streamed through gzip and AES-256-GCM. The macOS Keychain item uses service `DOMPIS v3 migration snapshot` and account equal to the snapshot ID. Key recovery and authenticated decryption matched SQL SHA-256 `bd384af3921a674a2259b083199d641d106eac87ac6c8ecf23a21a6740fe5af7`.
- This one-time capture used the existing administrative principal. A migration reader must be limited to the verified restore and the selected tables. Historical ETL into the persistent PostgreSQL database still requires its own registered role and target guard.
- MySQL restore completed in an isolated 8.0.46 container with networking and binary log disabled and the data directory on tmpfs. The restored counts were 1,108,814 tickets, 4,098 users, 135 lookup rows, 131 old areas, 16 branches, 3 regions, 393 old service areas and 15,853 scope rows across four tables. Ticket metadata contained 84 columns. Ordered column metadata SHA-256 `3203dc8eec45b67b2fcb8271901c58bbbcf1ee6dedf1fa45b3ae5da4203033ee`.
- On a second isolated restore, a fresh `snapshot_reader` account read the 11 captured tables through table-level SELECT grants. The reader reproduced the ticket and lookup counts. MySQL rejected an UPDATE probe with error 1142. The reader existed only in the disposable restore.
- The protected directory contains `manifest.json`, `restore-evidence.json`, and the local `verify-isolated-restore.cjs` helper. Run the helper with Node and Docker from the Mac account that owns the Keychain item. Treat transfer to a different host or recovery without this Keychain as a separate recovery exercise.

## Follow-up capture — include legacy role catalog (2026-11-29 WIB)

- The first ticket and scope snapshot remains available with its original ID. It omitted `roles`, while `users.role_id` references the catalog. The follow-up includes all 11 original tables plus `roles` in the same transactional capture.
- Snapshot ID `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7`. UTC capture ran 2026-11-29 02:19:33–02:19:58. The guarded source was the registered `mysql_baru/dompis_db`.
- The 195,596,149-byte encrypted artifact and manifest are in the same protected storage layout. The dedicated Keychain item and authenticated decryption were verified. SQL SHA-256 `39b621f52fd00e040676195047ebf0a9735273b7ffff531cf1ca92411f9411f8`. Use one snapshot ID for each migration pass and retain prior evidence under its original snapshot ID.
- Restore on isolated MySQL 8.0.46 passed with all 12 tables using InnoDB. The restricted reader could SELECT the captured tables and an UPDATE was rejected with error 1142. Exact counts were 1,108,814 tickets, 4,098 users, and six roles. Ordered column metadata SHA-256 `a5bc1b12b6c7301aacec9c830c987f815793fac13734926118214df2238481ca`. The restore helper and role aggregate evidence are stored beside the encrypted artifact. Use this snapshot for account and grant reconciliation.
- On 2026-11-30 the registered `verify-isolated-restore.cjs` helper was rerun for this exact snapshot ID. Authenticated decryption and SQL checksum matched; isolated MySQL 8.0.46 used `network=none`, tmpfs and disabled binary logging. All 12 table counts matched the manifest profile: `ticket` 1,108,814; `source_vlookup` 135; `roles` 6; all other captured master/user/scope tables were present. Ticket column count was 84 and ordered schema metadata hash matched `a5bc1b12b6c7301aacec9c830c987f815793fac13734926118214df2238481ca`. A temporary table-allowlisted reader passed SELECT/profile checks and UPDATE was denied; it was destroyed with the temporary restore. Sanitized `restore-evidence` was written beside the protected artifact. This verifies the exact source snapshot restore again; it does not register a PostgreSQL ticket ETL target or authorize bulk target writes.

## Registered target — local PostgreSQL development metadata (2026-11-27)

| Attribute | Registration |
|---|---|
| Engine/address/database | PostgreSQL 18.7, local Unix socket (configured port 5432), database `dompis_v3`; session identity checked on 2026-11-27 |
| Environment/data provenance | Local DOMPIS v3 development database. Treat as persistent/non-disposable; a bounded metadata check found 19 public tables (no business row counts queried). A separate `dompis_v3_dev` database is not present. |
| Owner/authorization | DOMPIS application owner; local metadata and bounded synthetic test access only. |
| Permitted scope | Metadata and rollback-only synthetic test transactions in `public`; no business-data migration or bulk operations under this registration. |
| Role | Effective session role observed as `pakbreng`; bounded `pg_roles` check found `SUPERUSER`, `CREATEDB`, `CREATEROLE`, and `REPLICATION`. This is an administrative role, not an application or migration least-privilege role. No role/privilege changes were made. |
| Prohibited by this registration | Reset/drop/truncate, production migration, bulk writes, legacy import, or assuming the database is empty/disposable. |

This registration confirms the current local development target identity and PostgreSQL version only. Native `uuidv7()` is available. It does not satisfy the isolated restore/rollback rehearsal or migration-role portion of C0C-06. Do not use the observed superuser as a runtime or ETL credential.

A read-only follow-up on 2026-11-28 confirmed that `public.ticket_legacy_archive` is owned by the local `root` database role and has zero explicit PUBLIC ACL entries. The five candidate service/operations role names checked (`dompis_migrate`, `dompis_api`, `dompis_worker`, `dompis_archive_writer`, `dompis_backup_operator`) were absent in the cluster. Effective application denial must be verified with actual service roles. See the isolated grant probe in [Migration Validation](Migration-Validation.md#archive-access-and-replay-drill-postgresql-187).

### Local execution target preflight

On 2026-11-29 the registered Unix socket returned PostgreSQL 18.7 and `dompis_v3`. Drizzle reports four migration entries through `0003`. Both `source_vlookup` and `areas.is_scope_grantable` are absent. The local runtime connection points to this database and uses `root`, which owns the archive and can read its payload. A lack of PUBLIC grants does not restrict the owner. The expected dedicated API, worker, archive writer and recovery roles are absent.

Reproduce the catalog checks with `psql -X -h /tmp -d dompis_v3 -f scripts/audit-archive-access.sql`. The script returns metadata and effective privileges. Keep database credentials out of command arguments.

The proposed change to the persistent development target requires its change scope to be approved under this runbook. Before any changes, confirm the target is still local development, verify a backup and restore, and compare the four journal entries to the migration files. Apply `0004` and `0005` with the schema owner. Configure separate credentials for the API, worker, archive writer and recovery operator using their reviewed query permissions. Restrict the API and worker from reading or inserting archive payloads. Restrict the archive writer to inserts and reconciliation metadata, with checkpoint writes scoped to the migration stream if the final importer requires them. Restrict payload reads to authorized recovery operators and the administrative owner. Verify effective privileges using the actual logins before enabling either historical writes or runtime use. Preserve a rollback path through the verified backup or a reviewed forward fix. Keep service roles inactive if privilege or schema checks fail.

### Approved local development rollout

The owner approved the local rollout. The protected backup identified as `dompis-v3-pg-ff8175b8-868d-42f4-89d9-6977805872a4` uses AES-256-GCM with a Keychain key. It restored successfully to a private PostgreSQL 18 cluster. All 20 table counts, including the migration journal, matched. That restore excluded ownership and ACLs. The protected directory also contains the encrypted previous runtime configuration. The configuration envelope contains the 12-byte nonce, 16-byte authentication tag, and ciphertext in that order, with the backup ID followed by `:local-env` as associated data.

The schema owner applied migrations `0004` and `0005`. The journal contains six entries. The local role script provisions four separate roles. `dompis_api` is the only enabled service login and is now the local runtime principal. Direct login, current API readiness, unauthenticated denial, admin lock permission and archive read/insert denial were verified. The local owner remains available for administration through pgAdmin and schema tasks. Keep owner credentials separate from the runtime configuration.

The worker, archive writer and recovery roles remain NOLOGIN. The writer has the exercised column-level insert and reconciliation grants. The recovery role has SELECT on the archive. Production role grants, checkpoint access and service authentication require validation when those paths are enabled. The provision script is a one-time local operation. Repeat checks with the read-only preflight.

On 2026-11-30 the read-only `scripts/audit-archive-access.sql` preflight confirmed effective column privileges on the persistent local target: `dompis_api` and `dompis_worker` cannot SELECT or INSERT the archive payload; `dompis_archive_writer` can INSERT but cannot SELECT it; `dompis_backup_operator` can SELECT but cannot INSERT. Both operator roles remain NOLOGIN. The `root` login has SELECT and INSERT on the archive payload, and the interactive `pakbreng` session is SUPERUSER. The operator role login path remains open.

The PostgreSQL data path was checked read-only with `df -h` and `diskutil info /System/Volumes/Data` on 2026-11-30. It resides on the APFS Data volume and reports `FileVault: No`. A bounded `SELECT count(*)` found zero rows in `ticket_legacy_archive`. ADR-067 now specifies an application-side encrypted JSONB envelope, but only the pure synthetic primitive exists; no key source, persisted ciphertext, or operator recovery has been verified. Do not import sensitive historical archive data to this target until the key is held outside PostgreSQL/runtime API, a protected backup/recovery path is tested, and live writes are verified to contain only ciphertext. Encrypted backup/restore does not encrypt live JSONB by itself. The handover excludes volume UUID, device ID, and filesystem identifiers.

The owner subsequently authorized a preview on the persistent local development database. This allowed one bounded synthetic seed after checking that the user, ticket and hierarchy tables were empty. The seed contains one demo account, five linked demo hierarchy nodes, three demo tickets and one audit record. The ordinary API login, ticket list, ticket detail and logout were exercised using the staged data. Keep full integration suites on disposable targets. Account and fixture cleanup must select only the recorded demo username, incident identifiers, and demo hierarchy. Confirm that each node has no real dependents before cleanup.

The owner subsequently requested a local import of legacy user identities and the organization hierarchy. The scope includes the Branch parent required by the approved hierarchy. Use the registered 12-table encrypted source snapshot and a SELECT-only reader on a network-isolated restore. Verify an encrypted backup of the current PostgreSQL local target and rehearse with the same source projection before commit. Only new hierarchy rows, inactive user identities and a migration audit event may be written. Carry no legacy password material, sessions, technician assignments or global scope into the destination. Scope grants, tickets and runtime synchronization remain separate execution paths. Keep the encrypted source-to-target ID mapping with the verified backup.

The owner separately authorized importing the 135-row `source_vlookup` reference catalog into local `dompis_v3`. The approved source is the registered MySQL snapshot. Confirm the empty catalog baseline, verify the rehearsal checksum before and after insertion, and record one audit event in the same transaction. A matching committed checksum and audit permit a no-op replay. Other pre-existing data or a checksum mismatch abort the transaction. The catalog import excludes ticket updates, user scope and service role changes outside the scoped transaction.

## Registered rehearsal pattern — PostgreSQL ticket ETL role (2026-11-28 WIB)

- Target was a disposable PostgreSQL 18.7 cluster over a private Unix socket. The rehearsal database owner applied the schema and the operator created one synthetic migration run. The separate `rehearsal_ticket_etl` login had no ownership, inherited membership, superuser, CREATEROLE, CREATEDB, REPLICATION or BYPASSRLS attribute.
- Candidate grant scope covers ticket insert and identity read, archive insert and identity/hash read, and run ID/stream lookup. PostgreSQL rejected archive payload and password hash reads, updates to tickets and sync runs, archive deletion, and schema DDL. Replay after restore preserved the ticket UUID and archive hash. See [Migration Validation](Migration-Validation.md#restricted-ticket-etl-login-and-restore).
- Register and verify the execution target, role, authentication and final grants before enabling real ETL. Define separate privileges for schema deployment, master/user/scope migration and ticket import. Keep the ticket importer credential free of session, credential and global-scope changes. Review any additional grants against the actual importer statements.

| Operation | Dev / isolated restore / staging | Production |
|---|---|---|
| Metadata, bounded SELECT, EXPLAIN | Allowed | Allowed, time/row budget |
| DML INSERT/UPDATE/DELETE | Allowed within task | Routine scoped reversible writes allowed within registered runbook; preview count and predicate, audit |
| CREATE/ALTER/index/migration | Allowed on registered targets | Approved change runbook required |
| Bulk repair, DROP/TRUNCATE, privilege changes, cutover | Isolated disposable targets only with explicit target guard | Specific owner confirmation and tested restore |

Use separate LEGACY_MYSQL_READ_URL, LEGACY_MYSQL_WRITE_URL, DATABASE_URL, WORKER_DATABASE_URL, MIGRATION_DATABASE_URL, PG_ADMIN_URL only where needed; env ignored by git, secrets injected locally. No superuser for runtime. MySQL write role restricted to approved schema/tables; legacy application code remains read-only. Do not use production as test fixture. Routine production write means a known business operation or bounded reversible correction with documented target and max affected rows, not arbitrary exploratory DML. Discovery is read-only for business records; create scratch objects only in designated isolated DB. No approval per ordinary bounded query. If runbook scope or row count exceeded, rollback and stop.

Before writes: identify target, inspect schema and dependencies, preview matching rows, capture rollback evidence (encrypted if sensitive), set lock/statement budgets, verify backup/restore for risky changes, document expected count. Use parameterized queries, explicit transaction, check affected rows before commit; rollback on discrepancy. MySQL DDL can implicitly commit; do not rely on rollback for it. PG concurrent index creation has transaction restrictions; use reviewed engine-specific migration. Never EXPLAIN ANALYZE write statements in production; it executes them. Use plain EXPLAIN and isolated restore for expensive analysis. No disabling FK/checks or killing processes without specific authorization. Monitor lock waits, I/O, replication and latency; stop on abnormal load. Record target label, SQL template (no sensitive values), counts, timing, result and rollback in Handover. Revoke temporary migration roles after completion. Existing live MySQL remains source of historical snapshot, not permanent runtime dependency. No automatic writes to legacy from new worker.

## 2026-12-01 — Durable local PostgreSQL rollback backup and migration 0006

- Target: local PostgreSQL 18.7 database `dompis_v3`; no production database.
- Backup identifier: `dompis-v3-pg-dev-2026-12-01`.
- Encrypted artifact: `~/Library/Application Support/DOMPIS v3/PostgreSQL Backups/dompis-v3-pg-dev-2026-12-01/database.dump.gcm`; AES-256-GCM, file mode 0600. The 32-byte recovery key is in macOS Keychain under service `DOMPIS v3 PostgreSQL backup`, account `dompis-v3-pg-dev-2026-12-01`. No key material or plaintext dump is stored in the repository.
- The backup manifest records SHA-256 `062dc2ae04328346d2350eaabe1b2331fa8822974e5cde39b91f2760dbcacab2`, encrypted size 929,687 bytes, capture timestamp and target database. Restore deliberately uses `--no-owner --no-privileges`; it does not preserve ownership or ACLs and is a data/schema rollback source, not a role restore.
- The Keychain key was retrieved in a separate process, AES-GCM authentication and plaintext SHA-256 passed, and restore to `dompis_v3_test_backup_restore_20261201` matched 20 public tables, 3 tickets, 4,099 users and six migration entries. Scratch was deleted.
- After backup verification, migration 0006 was applied to `dompis_v3`. Read-only post-check: seven migration entries; zero retired ticket columns/constraints; 3 tickets, 0 archives, 4,099 users, 394 workzones, 0 user scopes. No business row changed.
- Rollback for this schema change: restore the encrypted backup into an isolated PostgreSQL 18 database and validate before considering restoration of `dompis_v3`. Never overwrite the persistent target as an automatic response. Because restore excludes owners/ACLs, re-provision reviewed roles separately if a full rollback is approved.
- Historical ticket import remains prohibited until the separate archive-recovery key is recoverable and canonical field dispositions are resolved. This backup key is for PostgreSQL backup only and must not be reused as the archive key.

## 2026-12-02 — Read-only Phase 3B runtime preflight

- Target identity rechecked as the persistent local PostgreSQL 18.7 database `dompis_v3`; session was read-only with a 5-second statement timeout. No row values, credentials, or business payloads were emitted.
- Aggregate catalog profile: `source_vlookup` 135 rows; `workzones` 394 rows; `regions` 4 rows; demo tickets 3. The catalog count matches the registered source snapshot count but does not establish content/hash parity.
- Using only the 26 distinct Workzone codes present in the owner-provided API sample, each code matched exactly one local `workzones.code`. The bridge documentation labels its fixed upstream Area-3 filter as `REG-4`/`REG-5`; those labels are not application region identifiers and the comparison is not an application hierarchy or scope gate.
- `dompis_worker` exists but is NOLOGIN, non-superuser, and has no effective INSERT on `tickets`/`sync_runs` or SELECT on `source_vlookup`. No grants or hierarchy data were changed. The protected persistent target must not be made writable by this task.
- Runtime consequence: worker startup now validates the connected role and required grants before any upstream request. It refuses unsafe identities, role memberships, sync-table ownership, RLS bypass, or missing privileges. Role credentials/grants still require a reviewed local provisioning step under this access policy; bridge scope labels do not require application hierarchy changes.

## Registered transient PostgreSQL migration test target (2026-12-07 WIB)

| Attribute | Registration |
|---|---|
| Engine/address/database | PostgreSQL 18.7 local Unix socket on port 5432; `dompis_v3_test_migration_reconcile` |
| Environment/data | New empty disposable database for full Drizzle migration-chain rehearsal only; confirmed absent before creation. No customer/ticket fixture data. |
| Authorization | Owner's standing local-development read/write authorization plus this named disposable test target. |
| Principal and scope | Local `pakbreng` administrative session, only for create, run migrations, aggregate schema verification, then drop this database. No business rows from `dompis_v3` are copied. |
| Rollback | Drop only `dompis_v3_test_migration_reconcile` after evidence capture. Do not drop or reset any other database. |

## Task-specific local schema approval — source payload migration (2026-12-08 WIB)

The owner explicitly authorized applying the source-payload migration to persistent local development database `dompis_v3` and testing complete ticket-payload persistence. Drizzle applied pending migrations `0012_mixed_hawkeye.sql` and `0013_parallel_human_robot.sql`; the former creates/seeds `sync_request_gate`, and the latter adds nullable `tickets.source_payload jsonb`. Post-migration checks confirmed 1,221,480 ticket rows unchanged, all source payloads NULL, and 14 migration records. Readback tests ran only in a separately created disposable database, which was dropped afterward. In a subsequent explicit authorization, the owner approved the local API grant restriction. `dompis_api` table-wide SELECT was revoked and typed-column SELECT restored; effective checks confirmed payload denial and typed-column access. `dompis_worker` retains payload SELECT. No ticket rows, sync worker, live endpoint, or production target were changed. See `docs/runbooks/2026-12-08-source-payload-local-migration.md`.
