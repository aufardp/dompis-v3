# Phase 0D — Design Finalization Readiness

Tanggal: 2026-11-30 WIB. Status: **Phase 0D design finalization complete.** The approved local Drizzle schema and migration sequence are the implementation baseline. This is not permission to apply a destructive migration to any target, import history, enable runtime sync, or cut over.

### Addendum — handoff from completed Phase 0C (2026-11-30 WIB)

Phase 0C discovery and contract validation is closed under ADR-070. No historical ETL, runtime NOSSA worker, production migration, or cutover is claimed. Phase 0D has finalized the schema source of truth, direct Workzone policy, history/unknown handling, bounded lookup approach, and a fail-closed migration for unused hot columns. Phase 3A owns the archive key provider/recovery, typed ETL transforms, target migration login, row/scope reconciliation and rollback rehearsal. Phase 3B owns provider-backed pagination completeness; until it is proven, the worker must not advance coverage for uncertain windows. Phase 4 owns report list/summary/drilldown/export parity. These are execution gates, not open design decisions.

## Final design decisions and exit review — 2026-11-30

| Topic | Final design | Evidence / boundary |
|---|---|---|
| Schema authority | `packages/db/src/schema.ts` plus ordered SQL in `packages/db/drizzle/` is authoritative. `docs/schema-proposed.sql` is a historical conceptual proposal and is not applied as a second schema. Drizzle generation must show no unexplained drift. | Current PostgreSQL 18.7 `dompis_v3` has 20 public tables and six applied migrations; latest Drizzle generation is checked in this phase. |
| Ticket identity and refresh | One canonical `tickets` row per normalized `incident`; UUIDv7 is stable across upsert. Any changed accepted observation refreshes all mapped/derived columns in one write; same-value rows are no-op. Status transition events preserve changes. | ADR-068. Event ordering is serialized response-processing order; provider completeness/staleness is a Phase 3B risk, not a fabricated source-version guarantee. |
| Lifecycle and dates | Keep unknown status as `unknown`; preserve timestamps independently of lifecycle. Do not constrain an open ticket to have no historical `closed_at`: reopened or inconsistent historical rows must not be silently rejected or have dates erased. Mark data quality for review. | Owner status groups and reopen rule are recorded. Raw/invalid row reconciliation remains part of Phase 3A. |
| Organization scope | A grant targets exactly one selected level; its authorized data expands down descendants. A Workzone grant needs no parent selection. Match direct normalized Workzone keys only; unmatched or blank keys retain source text and have `workzone_id=NULL`, outside ordinary Workzone scopes. No alias table or guessed parent mapping. | Owner-approved hierarchy and matching decisions; 74 unmatched keys are preserved for later verified remediation. |
| Roles | `superadmin` receives current full/global authority; `team_leader`, `officer`, and `senior_leader` remain equivalent with no capabilities until later approval; `helpdesk` and `teknisi` are deferred. Role and geographic scope remain separate. | User policy already recorded; no new permission grant is created by schema finalization. |
| Classification | `source_vlookup` is the bounded authoritative reference catalog; load it as one in-memory map and reject duplicate normalized keys before activation. Ticket rows store resulting type values, not a mutable mapping FK. No lookup index is justified for the 135-row catalog. | Snapshot profiling and duplicate validation are in the Phase 0C evidence. Reconcile mapping snapshot/checksum during Phase 3A/3B setup. |
| Retired ticket fields | Remove unused `gaul_count`, `reported_by`, and untyped `detail` from the canonical hot-row schema. GAUL source history remains archive-only; `ReportedBy` is excluded; no generic JSON detail output is approved. Migration 0006 is guarded: it aborts if any target row has a value in these columns, requiring explicit reconciliation before dropping them. | Read-only `dompis_v3` check: 3 ticket rows; all three columns were empty (`gaul_count` non-null=0, `reported_by` non-null=0, nonempty `detail`=0). No physical migration was applied. Code search found no application references. |
| Archive/security | Preserve all eligible historical scalar fields indefinitely in the encrypted archive envelope; app list/detail/export has no archive reader. Key provider, recovery drill and protected target grants must pass before any archive write. | ADR-067; actual archive encryption primitive tested, operation remains Phase 3A. |
| Query/index policy | Keep the existing measured-shape indexes only; incident uniqueness uses the unique index. No new indexes until realistic data volume and `EXPLAIN (ANALYZE, BUFFERS)` demonstrate a bottleneck. Use scope predicate in every list/detail/summary/drilldown/export and keyset pagination. | Read-only current plan for open date list selected `tickets_open_global_reported` at the 3-row development scale; this is not a production performance claim. Phase 6 runs the 1.2m/3.5m profile. |
| Migration safety | Historical import is resumable/idempotent, stable UUID by incident, encrypted archive by legacy ID, exact source/target disposition counts, validated scope parity, fail-closed quarantine, backup/restore and tested rollback. | Full execution is Phase 3A. Phase 0D does not create an ETL login or write historical rows. |

**Exit:** Phase 0D design finalization is complete. There is no remaining owner decision that blocks beginning the next planned implementation phase. Operational requirements remain assigned to Phases 3A, 3B, 4 and 6 and must pass before the affected action/release. No DDL was applied to `dompis_v3`; the generated 0006 migration is deliberately not run in this phase.

## Candidate baseline yang sudah tersedia

`docs/Architecture.md`, `docs/Database.md`, `docs/Query-Standards.md`, `docs/Migration.md`, `docs/Security.md`, `docs/Organization-Scope.md`, `docs/Migration-Validation.md`, dan `docs/Implementation-Plan.md` sudah memuat candidate modular monolith, API/worker processes, ticket-first schema, UUIDv7, scopes, sync contract, migration safety, query patterns, test matrix dan rollback. Review awal tidak menjalankan DDL; compatibility probe lokal kemudian dijalankan dan dicatat pada addendum di bawah.

## Original gap scaffold review (historical; final dispositions above)

| Area | Scaffold saat ini (`packages/db/src/schema.ts`) | Candidate blueprint | Dampak / tindak lanjut |
|---|---|---|---|
| Master hierarchy | Legacy Prisma/actual metadata: `region → branch → area → service_area`; legacy `region` has no parent `area_id` | Owner mapping: `region → region`, `branch → branch`, `area → service_area`, `service_area → workzone`; target hierarchy remains `area → region → branch → service_area → workzone` | Table/level mapping is decided; no owner-supplied per-Region crosswalk is required. The new top Area is structural because the legacy hierarchy has no Area-above-Region relation; migration design must represent this explicitly and must not infer business groups from Region names or turn an Area grant into an implicit global scope. Unmatched ticket workzones stay preserved/NULL/out of ordinary scope; don't guess. |
| User scope | Legacy direct `users.region_id/branch_id/area_id` plus four junction tables (`user_region`, `user_branch`, `user_area`, `user_sa`) | One `user_scopes` row targets exactly one of five levels; union/deduplicate effective Workzones | Owner policy is set: Superadmin full/global; three middle roles equal with zero grants for now; helpdesk/teknisi deferred; imported users inactive until parity. Per-user scope comparison is migration validation, not a new owner decision. |
| User role | Scaffold awal membatasi role pada `superadmin/admin/helpdesk/viewer` (`:46-60`); Phase 2 kini menyimpan enam role target yang disetujui | Role target: `superadmin`, `team_leader`, `helpdesk`, `teknisi`, `senior_leader`, `officer`. Sepuluh capability hanya diberikan kepada `superadmin`; tiga role middle disetujui setara tetapi tetap tanpa grant sampai capability bersama ditentukan; `helpdesk`/`teknisi` ditunda | Role catalog lokal dan nama sudah diperbarui. Jangan migrasikan role/grant legacy atau mengaktifkan akun sebelum capability matrix, account policy, dan effective-scope parity disetujui; role bukan scope; jangan implementasikan assignment teknisi |
| Ticket | One `tickets` with unique incident, `workzone_id` and provenance/current-state fields (`packages/db/src/schema.ts`) | Ticket-first canonical design; stable UUIDv7 across refresh | Unknown lifecycle is explicit; independent timestamps are preserved; malformed/colliding source identities fail closed. |
| GAUL / recurring | `gaul_count` removed from the Drizzle hot-row contract by migration 0006 | Owner deferred GAUL/recurring from initial release; legacy `gaul` scalar remains preserved in encrypted archive | Migration 0006 refuses to apply if any target row has a GAUL value. No GAUL calculation/output in initial menus. |
| NOSSA reporter identity | `reported_by` removed from the Drizzle hot-row contract by migration 0006 | F01–F04 have no reporter identity requirement; legacy user attribution/assignment is out of scope | Migration 0006 refuses to apply if any target row has a reporter value; NOSSA `ReportedBy` is not copied to archive as a side channel. |
| Classification lookup | `source_vlookup` baru ditambahkan sebagai tabel mapping lokal dengan UUIDv7 PK dan field legacy lookup (`packages/db/src/schema.ts`) | Live legacy DB table adalah sumber mapping otoritatif owner untuk `jenis_tiket_1/2`; checked-in seed bukan pengganti jika berbeda; ticket rows menyimpan snapshot hasil. Former `RESELLER` output menjadi `INDIBIZ`. | Aggregate profile selesai; 135 row, no key duplicates detected under tested normalization. Snapshot/version and golden rule fixtures remain before import/runtime classifier. |
| Lifecycle/classification | `lifecycle`, `operational_bucket`, and `kpi_seg` fields/checks are in Drizzle | Lifecycle, bucket rules and precedence are owner-approved (ADR-048/050/057/069) | Keep unknown values explicit. Reconcile historical candidate-vs-stored bucket counts before publishing reports or reclassifying history; preserve approved rule version with derived values. |
| Archive | Drizzle `ticket_legacy_archive` stores a concrete encrypted envelope in JSONB | Preserve every eligible legacy ID and scalar without automatic expiry; deny ordinary UI/API access | Encoder/encryption primitive tested. Key provider, recovery drill, source transform, row accounting and target role are Phase 3A gates. |
| Operational detail JSONB | Removed from Drizzle `tickets` by migration 0006 | No generic JSON detail field is approved for initial release | Local target has no nonempty values and application code has no references. Migration aborts if another target contains data. |
| Operational detail JSONB | Candidate `tickets.detail` accepts arbitrary object keys; NOSSA mapping lists optional `detail.*` candidates | No detail key is approved for initial release; keep it empty by default and retain legacy-only values in the restricted archive | Keep customer/technician identifiers and unclassified free text out of this hot field. Enable any key only after PRD need, sensitivity/source-semantic review, explicit DTO allowlist and tests. Consider removing JSONB entirely if no initial menu uses it. |
| UUIDv7/driver | PK default memakai `uuidv7()` SQL; client menggunakan Bun SQL/Drizzle (`:1-20`) | PostgreSQL 18 native UUIDv7 candidate; supported driver/runtime compatibility harus dipastikan | Native UUIDv7 dan migration SQL terbukti pada PostgreSQL 18.7; Bun SQL runtime, restore, dan target selain local belum diuji |
| Indexes | 7 secondary ticket indexes plus user/session/other indexes (`:171-177` onward) | Seven is a starting budget, each index needs measured query-plan evidence | Do not add/copy indexes; no PostgreSQL EXPLAIN baseline, query plans unverified |

## PRD menu-to-field traceability

This is a static trace from PRD F01–F04 to the legacy field inventory and current candidate ticket schema. “Present” means a candidate field exists; it does not mean its source transform or rule is approved.

| Menu | PRD data contract | Candidate field families | Readiness / unresolved boundary |
|---|---|---|---|
| F01 Ticket Management | Incident search, status/freshness, workzone, ticket types, bucket overview/anomalies, SLA/aging | `incident`, `status`/`lifecycle`, `status_at`, `source_workzone`/`workzone_id`, `service_no` exact search, `jenis_tiket_1/2`, `customer_type`/`customer_segment`, `operational_bucket`, `kpi_seg`, report/resolve timestamps | Structural coverage exists. Bucket definition and precedence are owner-approved in ADR-057; the 325,328-row historical-label difference still needs report-scope reconciliation before counts are published or history is reclassified. Exact `service_no` search is scoped and must not log input. Free-text output (summary/symptom/solution) needs an explicit DTO allowlist and sensitivity review. |
| F02 Semesta | Reported-date history, summary, B2C/B2B/netral breakdown, type/workzone trend, 30-day default, scoped export | `reported_at`, `customer_segment`, ticket types, `workzone_id` and source workzone | Date and default decisions are recorded. Historical source timestamp transformation and report membership/denominators still need validation. GAUL is deferred and its source value is archive-only; `gaul_count` is removed by migration 0006. |
| F03 Rekap Workorder | Workzone/SA/branch matrix, bucket, open/close, cell drilldown, hourly close | `workzone_id`, `lifecycle`, `closed_at`, `operational_bucket`, `kpi_seg` | Structural coverage exists and bucket/unknown precedence is owner-approved. Reconcile historical bucket deltas using identical report/scope predicates before publication; no technician/assignment metrics are in scope. |
| F04 Detail WO HI | Daily operational list, reported/booking/resolve/closed dates, age, types, displayed Max TTR, scoped export | `reported_at`, `booking_at`, `resolved_at`, `closed_at`, `jenis_tiket_1/2`, `customer_type`, `guarantee_status`, `flagging_manja`, selected historical TTR flags | Owner has defined Max-TTR display separately from compliance. Per ADR-066, interpret offsetless `C_BOOKING_DATE` as WIB (`Asia/Jakarta`) for v2 compatibility, honor explicit offsets, reject malformed input, and preserve the raw archive value. The formal upstream timezone specification remains undocumented; no host-timezone fallback is allowed. |

Across all four menus, scope and the domain predicate must be shared by overview, list, drilldown and export as required by the PRD. This trace does not promote legacy-only fields or settle a KPI rule; it makes the remaining business/transform gates visible before DDL freeze. Detailed legacy route overexposure is recorded in `Phase-0C-Contract-Access-Discovery.md` §1C.

### F01 drawer/list DTO contract candidate

The PRD requires a local database-backed detail drawer but does not enumerate every output field. The following is a conservative candidate contract, not a signed-off UI field list:

| Field group | Candidate output | Gate |
|---|---|---|
| Identity/lifecycle | `incident`, approved `status`, canonical `lifecycle` | Owner lifecycle mapping is recorded; incident unique and query must still be scope-filtered. |
| Freshness/age | `status_at`, `source_updated_at`, `reported_at`, derived age | Source timestamp meaning/transform and null/invalid behavior must be validated. |
| Geography/classification | internal authorized Workzone label, `jenis_tiket_1/2`, segment/customer type | Workzone resolution must be verified; source_vlookup snapshot and classification rules required. |
| SLA | approved threshold, deadline, compliance result | Compute only for eligible closed rows using PRD AC09 and the approved rule version; do not substitute raw NOSSA TTR. |
| Bucket/KPI | `operational_bucket`, `kpi_seg` | Owner-approved rules/precedence are in ADR-057; reconcile the report population before publishing counts. |
| Search-only identifier | exact `service_no` predicate | Must apply normal scope before returning matches; do not log or return the value unless the final DTO explicitly needs it. |
| Unreviewed text / restricted identity | `summary`, `symptom`, solution/diagnostic text, names, contacts, reporter/actor IDs, host identifiers, archive payload | Exclude from list/export and drawer until product need and field-specific sensitivity/output policy are approved. Archive is not a fallback reader. |

Before F01 API implementation, turn this candidate into an exact DTO schema and acceptance fixture. A generic `detail` JSON object is not the drawer contract; remove it from the candidate schema if no approved key remains after this exercise.

## Decisions superseded by the final design above (historical review notes)

1. **Workzone identity:** direct normalized matching only. No alias/fuzzy table; unmatched values retain source text and have no internal Workzone grant match.
2. **Incident canonicalization:** trim+uppercase is the migration key transform; preserve the original key in the encrypted 84-field archive, and abort/quarantine any normalized collision before insert.
3. **Lifecycle/date checks:** lifecycle is independent from preserved source timestamps. The former open-without-closed-date check is removed so historical values are not rejected or erased.
4. **Delete behavior:** users are soft-disabled; scope/audit retention is protected. No physical user deletion is a product operation, so the user-scope FK remains restrictive (NO ACTION).
5. **Archive contract:** typed encoder covers all 84 values; AES-256-GCM envelope/HMAC primitive is implemented and tested. No app reader. Key provider/recovery and ETL-scale checks are Phase 3A.
6. **Classifier storage:** owner-approved F01/F03 rule/precedence is implemented in shared domain code; `unknown` is the explicit no-match bucket and KPI segment. Preserve the exact legacy classification in the encrypted archive; no owner decision is pending.
7. **Index set:** keep current indexes as the baseline; the open-ticket sample plan selects the global date index at 3 rows. Do not add or remove indexes based on this tiny dataset; Phase 6 owns realistic query-plan and write-cost measurement.

## Migration/test plan readiness

- Source profiling has a verified exact row count of 1,108,814 and a separate full keyset incident scan with no normalized duplicates, useful as a future baseline. It is not a snapshot ID, consistent export, backup, eligibility count or migration rehearsal.
- Existing acceptance matrix `Migration-Validation.md` covers complete ID accounting, stable UUID/checkpoint, invalid fields, normalized collisions, scope parity, KPI/report parity, restart/idempotency, security, load and restore/rollback. It remains a plan only; no fixtures, PostgreSQL migrations, ETL or restore tests were run.
- Phase 0C decisions C0C-01–06 are complete for discovery. Their operation-level acceptance remains assigned to the execution phases listed above.
- A local PG18.7 disposable target has since been created; the existing candidate migration was applied successfully in a transaction and Drizzle generation reported no drift. This is a syntax/compatibility probe only, not approval of the candidate DDL or a restore/migration-data rehearsal.
- No production action is authorized by this candidate review. Do not connect runtime to MySQL, use the local placeholder PG URL, create schema on an unidentified server, or execute cutover.

## Phase 0D status

**Complete as design finalization on 2026-11-30.** The schema decision, organization/access behavior, source lookup strategy, history handling, index policy, migration safety plan, and tests/acceptance matrix have explicit owners and phase assignments. Previous addenda below are historical evidence from their dated checkpoints; older statements that Phase 0C/0D or Phase 1 are open are superseded by the latest status and ADR-071. This phase did not apply migration 0006 or perform historical ETL. The next planned phase is implementation according to `Implementation-Plan.md`.

## Addendum — local migration compatibility probe (2026-11-26)

A new empty local database `dompis_v3_dev` was created on PostgreSQL 18.7 and verified before any DDL. The checked-in candidate migration `packages/db/drizzle/0000_vengeful_redwing.sql` was applied with `psql --single-transaction` to that database only.

- Actual result: migration committed successfully; 14 public base tables, 12 foreign keys and 40 indexes were present. Native `uuidv7()` returned a value. `bun run db:generate` completed and reported “No schema changes, nothing to migrate”.
- This confirms syntax/application on this local PG18 version and current Drizzle-schema synchronization. It does not validate approved business semantics, production plans, legacy data, archive retention, restore, Bun SQL runtime connectivity, or reapplication/idempotency.
- The database contains schema only and remains disposable development infrastructure. No business rows, secrets, production target or legacy data were involved.
- PG18 satisfies only the PostgreSQL target part of C0C-06. The legacy audit previously identified local `dompis_db` in container `mysql_baru`, but its environment/owner is unclassified and it is not registered as an approved consistent migration snapshot/read-only source. Contract fixtures and owner decisions remain blockers; final DDL and Phase 1 gates remain open.

## Addendum — current PostgreSQL target identity (2026-11-27)

The earlier `dompis_v3_dev` compatibility-probe database is no longer present. Current local identity was checked with a read-only `psql` query: PostgreSQL 18.7 database `dompis_v3`, reached over the local Unix socket, effective role `pakbreng`. Current business-table row counts and role privilege attributes were not queried. Register `dompis_v3` as a persistent development target; do not infer that it is empty or disposable from the earlier probe. No DDL/DML was run in this recheck. Dedicated migration-role and isolated restore/rollback evidence remain open.

## Addendum — isolated restore and field inventory (2026-11-28)

- PostgreSQL 18.7 ran in a disposable cluster under a private Unix socket with TCP disabled. A non-superuser owner applied the five SQL migrations `0000`–`0004` through `psql` and restored a custom-format `pg_dump` into a second database using `pg_restore --exit-on-error --single-transaction --no-owner --role=rehearsal_owner`.
- Source and restore matched for 20 public tables, 210 catalog constraint entries, 50 indexes, UUID version 7, and the SHA-256 of one joined synthetic ticket, archive row and sync run. The archive retained its explicit JSON null and string with leading zero. The synthetic app role retained ticket SELECT and lacked archive SELECT. The cluster was stopped after verification.
- The restore used the SQL files directly. A separate exercise below validates the Drizzle migration journal. Deployed service roles, PostgreSQL archive encryption and historical ETL reconciliation still require separate evidence. The encrypted source snapshot has since been restored separately to MySQL.
- Static audit found 84 distinct inventory rows and 36 distinct explicit `tickets.*` destinations, all present in Drizzle. Both `reported_date` and `reported_date_dt` point to `reported_at`. The subsequent source audit matched all 1,108,775 nonempty report-date values to the UTC companion using the observed legacy format rules. ISO comparison used second precision. Slash comparison verified the legacy minute-level representation. See Legacy-Field-Mapping.md. This count covers explicit destinations only, including candidates.

### Bun/Drizzle migration journal and restore

A separate PostgreSQL 18.7 cluster with authenticated loopback connections ran the existing Bun migration entry point against an empty disposable database owned by a non-superuser. A second migration invocation, a custom-format dump and restore into another empty database, and a third migration invocation on the restore produced the same ordered journal hash, five distinct migration entries, 20 public tables, six roles and ten role-permission rows. Both database copies were isolated from `dompis_v3`. This exercises schema and seed migrations with the application's driver and migration journal. Historical ticket ETL retries, deployed service-role grants, startup performance and snapshot restore remain separate checks.

### Archive authorization and replay probe

In an isolated PostgreSQL 18.7 cluster with one synthetic quarantined record, separate roles proved that the migration writer can insert payloads and compare legacy IDs/hashes while ordinary app and worker roles cannot read the archive. The recovery operator can read the payload with no TRUNCATE grant. Duplicate insert preserved the original. See [Migration Validation](Migration-Validation.md#archive-access-and-replay-drill-postgresql-187) for the tested grants and remaining checkpoint and deployment checks.

### Structural Area grant guard candidate

A disposable schema probe validated separate active and direct-grant eligibility flags on the Area. It ignored injected structural grants while preserving child scopes, ordinary business Areas and explicit global access. Keep the structural Area browsable to reach Region descendants. See [Organization Scope](Organization-Scope.md#structural-area-migration-guard) for the code paths and remaining API/UI acceptance.
