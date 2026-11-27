# Phase 0D — Design Finalization Readiness

Tanggal: 2026-11-27 (status revalidated). Status: **candidate design reviewed; local migration compatibility probe passed; finalization/migration-data rehearsal belum dapat lulus**. Phase 0D review ini bukan persetujuan DDL atau izin perubahan bisnis.

## Candidate baseline yang sudah tersedia

`docs/Architecture.md`, `docs/Database.md`, `docs/Query-Standards.md`, `docs/Migration.md`, `docs/Security.md`, `docs/Organization-Scope.md`, `docs/Migration-Validation.md`, dan `docs/Implementation-Plan.md` sudah memuat candidate modular monolith, API/worker processes, ticket-first schema, UUIDv7, scopes, sync contract, migration safety, query patterns, test matrix dan rollback. Review awal tidak menjalankan DDL; compatibility probe lokal kemudian dijalankan dan dicatat pada addendum di bawah.

## Gap scaffold terhadap candidate blueprint

| Area | Scaffold saat ini (`packages/db/src/schema.ts`) | Candidate blueprint | Dampak / tindak lanjut |
|---|---|---|---|
| Master hierarchy | Legacy Prisma/actual metadata: `region → branch → area → service_area`; legacy `region` has no parent `area_id` | Owner mapping: `region → region`, `branch → branch`, `area → service_area`, `service_area → workzone`; target hierarchy remains `area → region → branch → service_area → workzone` | Table/level mapping is decided; no owner-supplied per-Region crosswalk is required. The new top Area is structural because the legacy hierarchy has no Area-above-Region relation; migration design must represent this explicitly and must not infer business groups from Region names or turn an Area grant into an implicit global scope. Unmatched ticket workzones stay preserved/NULL/out of ordinary scope; don't guess. |
| User scope | Legacy direct `users.region_id/branch_id/area_id` plus four junction tables (`user_region`, `user_branch`, `user_area`, `user_sa`) | One `user_scopes` row targets exactly one of five levels; union/deduplicate effective Workzones | Owner policy is set: Superadmin full/global; three middle roles equal with zero grants for now; helpdesk/teknisi deferred; imported users inactive until parity. Per-user scope comparison is migration validation, not a new owner decision. |
| User role | Scaffold awal membatasi role pada `superadmin/admin/helpdesk/viewer` (`:46-60`); Phase 2 kini menyimpan enam role target yang disetujui | Role target: `superadmin`, `team_leader`, `helpdesk`, `teknisi`, `senior_leader`, `officer`. Sepuluh capability hanya diberikan kepada `superadmin`; tiga role middle disetujui setara tetapi tetap tanpa grant sampai capability bersama ditentukan; `helpdesk`/`teknisi` ditunda | Role catalog lokal dan nama sudah diperbarui. Jangan migrasikan role/grant legacy atau mengaktifkan akun sebelum capability matrix, account policy, dan effective-scope parity disetujui; role bukan scope; jangan implementasikan assignment teknisi |
| Ticket | Satu `tickets` dengan unique incident, `workzone_id` dan provenance/current-state fields (`:84-170`) | Ticket-first kanonik sesuai tujuan | Pertahankan unique incident/UUID; validasi constraint lifecycle, field nullability dan classifier sebelum migration |
| GAUL / recurring | Candidate `gaul_count` typed column is present in Drizzle and candidate SQL | Owner deferred GAUL/recurring from the initial release; legacy `gaul` scalar remains preserved in archive | Mapping marks source `gaul` archive-only. Before freezing DDL, reconcile/drop the unused hot column through a reviewed migration after checking the registered target and rollback; do not calculate or expose GAUL in initial menus. |
| NOSSA reporter identity | Candidate `reported_by` typed column exists in Drizzle and SQL, but `Field-Mapping.md` now excludes NOSSA `ReportedBy` from initial v3 output/storage | F01–F04 have no reporter identity requirement; legacy user attribution/assignment is out of scope | Reconcile/remove the unused hot column before DDL freeze after confirming no code or database dependency; do not copy source `ReportedBy` into ticket/archive as a side channel. |
| Classification lookup | `source_vlookup` baru ditambahkan sebagai tabel mapping lokal dengan UUIDv7 PK dan field legacy lookup (`packages/db/src/schema.ts`) | Live legacy DB table adalah sumber mapping otoritatif owner untuk `jenis_tiket_1/2`; checked-in seed bukan pengganti jika berbeda; ticket rows menyimpan snapshot hasil. Former `RESELLER` output menjadi `INDIBIZ`. | Aggregate profile selesai; 135 row, no key duplicates detected under tested normalization. Snapshot/version and golden rule fixtures remain before import/runtime classifier. |
| Lifecycle/classification | `lifecycle`, `operational_bucket`, `kpi_seg` constraint dan field sudah ada (`:91-117,155-170`) | Rule registry masih candidate; source classifier punya precedence/conflicts | Constraint enum/NOT NULL dapat membekukan rule yang belum disahkan; jangan finalkan nilai/derivations sebelum 0B/0C sign-off |
| Archive | Scaffold mendefinisikan `ticket_legacy_archive` (`:219-236`) | Preserve every old ID and original scalar ticket value, including sensitive history, without automatic expiry; deny ordinary UI/API access and encrypt/restrict the archive | No-expiry history retention is owner-approved. Field transforms, archive implementation/security, reader authorization, source snapshot and restore evidence remain open; no source data copied |
| Operational detail JSONB | Candidate `tickets.detail` accepts arbitrary object keys; NOSSA mapping lists optional `detail.*` candidates | No detail key is approved for initial release; keep it empty by default and retain legacy-only values in the restricted archive | Keep customer/technician identifiers and unclassified free text out of this hot field. Enable any key only after PRD need, sensitivity/source-semantic review, explicit DTO allowlist and tests. Consider removing JSONB entirely if no initial menu uses it. |
| UUIDv7/driver | PK default memakai `uuidv7()` SQL; client menggunakan Bun SQL/Drizzle (`:1-20`) | PostgreSQL 18 native UUIDv7 candidate; supported driver/runtime compatibility harus dipastikan | Native UUIDv7 dan migration SQL terbukti pada PostgreSQL 18.7; Bun SQL runtime, restore, dan target selain local belum diuji |
| Indexes | 7 secondary ticket indexes plus user/session/other indexes (`:171-177` onward) | Seven is a starting budget, each index needs measured query-plan evidence | Do not add/copy indexes; no PostgreSQL EXPLAIN baseline, query plans unverified |

## PRD menu-to-field traceability

This is a static trace from PRD F01–F04 to the legacy field inventory and current candidate ticket schema. “Present” means a candidate field exists; it does not mean its source transform or rule is approved.

| Menu | PRD data contract | Candidate field families | Readiness / unresolved boundary |
|---|---|---|---|
| F01 Ticket Management | Incident search, status/freshness, workzone, ticket types, bucket overview/anomalies, SLA/aging | `incident`, `status`/`lifecycle`, `status_at`, `source_workzone`/`workzone_id`, `service_no` exact search, `jenis_tiket_1/2`, `customer_type`/`customer_segment`, `operational_bucket`, `kpi_seg`, report/resolve timestamps | Structural coverage exists. Bucket definition and precedence are not approved; do not publish disputed bucket counts. Exact `service_no` search is scoped and must not log input. Free-text output (summary/symptom/solution) needs an explicit DTO allowlist and sensitivity review. |
| F02 Semesta | Reported-date history, summary, B2C/B2B/netral breakdown, type/workzone trend, 30-day default, scoped export | `reported_at`, `customer_segment`, ticket types, `workzone_id` and source workzone | Date and default decisions are recorded. Historical source timestamp transformation and report membership/denominators still need validation. GAUL is deferred; source `gaul` is archive-only even though candidate schema still has `gaul_count`. |
| F03 Rekap Workorder | Workzone/SA/branch matrix, bucket, open/close, cell drilldown, hourly close | `workzone_id`, `lifecycle`, `closed_at`, `operational_bucket`, `kpi_seg` | Structural coverage exists. Bucket conflict and unknown/NULL bucket treatment block trustworthy matrix counts; no technician/assignment metrics are in scope. |
| F04 Detail WO HI | Daily operational list, reported/booking/resolve/closed dates, age, types, displayed Max TTR, scoped export | `reported_at`, `booking_at`, `resolved_at`, `closed_at`, `jenis_tiket_1/2`, `customer_type`, `guarantee_status`, `flagging_manja`, selected historical TTR flags | Owner has defined Max-TTR display as separate from compliance. `C_BOOKING_DATE` source timezone remains unverified if parsed as an instant. Preserve raw source value; no guessed timezone. |

Across all four menus, scope and the domain predicate must be shared by overview, list, drilldown and export as required by the PRD. This trace does not promote legacy-only fields or settle a KPI rule; it makes the remaining business/transform gates visible before DDL freeze. Detailed legacy route overexposure is recorded in `Phase-0C-Contract-Access-Discovery.md` §1C.

### F01 drawer/list DTO contract candidate

The PRD requires a local database-backed detail drawer but does not enumerate every output field. The following is a conservative candidate contract, not a signed-off UI field list:

| Field group | Candidate output | Gate |
|---|---|---|
| Identity/lifecycle | `incident`, approved `status`, canonical `lifecycle` | Owner lifecycle mapping is recorded; incident unique and query must still be scope-filtered. |
| Freshness/age | `status_at`, `source_updated_at`, `reported_at`, derived age | Source timestamp meaning/transform and null/invalid behavior must be validated. |
| Geography/classification | internal authorized Workzone label, `jenis_tiket_1/2`, segment/customer type | Workzone resolution must be verified; source_vlookup snapshot and classification rules required. |
| SLA | approved threshold, deadline, compliance result | Compute only for eligible closed rows using PRD AC09 and the approved rule version; do not substitute raw NOSSA TTR. |
| Bucket/KPI | `operational_bucket`, `kpi_seg` | Withhold final values/counts until F01/F03 bucket intent and overlap precedence are signed off. |
| Search-only identifier | exact `service_no` predicate | Must apply normal scope before returning matches; do not log or return the value unless the final DTO explicitly needs it. |
| Unreviewed text / restricted identity | `summary`, `symptom`, solution/diagnostic text, names, contacts, reporter/actor IDs, host identifiers, archive payload | Exclude from list/export and drawer until product need and field-specific sensitivity/output policy are approved. Archive is not a fallback reader. |

Before F01 API implementation, turn this candidate into an exact DTO schema and acceptance fixture. A generic `detail` JSON object is not the drawer contract; remove it from the candidate schema if no approved key remains after this exercise.

## Candidate design decisions to resolve before DDL is frozen

1. **Workzone identity:** actual legacy names match uniquely after trim+uppercase, but official code status is unknown and 74 ticket keys do not match. Keep direct matching where verified; do not create aliases/fuzzy mappings from unmatched names. `workzone_source_aliases` remains conditional on an approved crosswalk proving real aliases.
2. **Incident canonicalization:** actual legacy scan found 28 noncanonical values and zero collisions after trim+uppercase. Blueprint check requires canonical incident. Migration must preserve original source key and map normalized value deterministically; exact transform and archive evidence still require reviewed migration fixture/policy.
3. **Lifecycle checks:** candidate `CHECK(lifecycle<>'open' OR closed_at IS NULL)` may reject contradictory legacy rows that must be preserved for reconciliation. Hold this constraint until lifecycle/legacy disposition is approved; do not clear a historical date automatically.
4. **Delete behavior:** candidate `user_scopes.user_id` FK uses `ON DELETE CASCADE`, while security/org policy disables physical user deletion and retains grants/audit history. Prefer soft-disable and consider `NO ACTION` unless an approved purge/retention process requires cascade; test cascade effect before choosing.
5. **Archive contract:** DDL draft has a JSONB legacy payload, currently `$type<Record<string, unknown>>()` in Drizzle. Owner requires all historical scalar values to be retained without automatic expiry. Define a concrete typed payload for all 84 fields, validate source representation/transforms, encrypt and restrict archive access; no reader UI/API/export is in the initial release. Typed/runtime promotion is separate from preserving history.
6. **SLA/classifier storage:** `tickets.operational_bucket`/`kpi_seg` are NOT NULL and constrained in scaffold. Actual MySQL generated `operational_bucket` expression has an `ELSE NULL`; some source rows can therefore lack a bucket, while v3 candidate currently requires one of the enumerated values. Do not silently map this to `unknown` or change historical rules: owner must settle bucket definition/precedence, then migration must explicitly map or quarantine unsupported values. `kpi_seg` has its own generated expression and must not be conflated with the operational bucket.
7. **Index set:** candidate partial indexes and service-number index need exact list/summary/drilldown query shapes, scope selectivity, EXPLAIN, write/WAL/storage measurements on registered PG; MySQL index layout is not ported.

## Migration/test plan readiness

- Source profiling has a verified exact row count of 1,108,814 and a separate full keyset incident scan with no normalized duplicates, useful as a future baseline. It is not a snapshot ID, consistent export, backup, eligibility count or migration rehearsal.
- Existing acceptance matrix `Migration-Validation.md` covers complete ID accounting, stable UUID/checkpoint, invalid fields, normalized collisions, scope parity, KPI/report parity, restart/idempotency, security, load and restore/rollback. It remains a plan only; no fixtures, PostgreSQL migrations, ETL or restore tests were run.
- Phase0C decisions C0C-01–06 are prerequisites to freeze contract-dependent fields/constraints, identity mappings, user grant migration and archive retention. PG18 dev target and verified backup/restore are prerequisites for DDL and migration rehearsal.
- A local PG18.7 disposable target has since been created; the existing candidate migration was applied successfully in a transaction and Drizzle generation reported no drift. This is a syntax/compatibility probe only, not approval of the candidate DDL or a restore/migration-data rehearsal.
- No production action is authorized by this candidate review. Do not connect runtime to MySQL, use the local placeholder PG URL, create schema on an unidentified server, or execute cutover.

## Phase 0D status

Static readiness review is complete. Isolated PostgreSQL schema and synthetic data restore passed (see latest addendum). **Final DDL/Drizzle design gate remains open** until contract/access/retention evidence and migration data acceptance are available. The local Phase 1 foundation gate has since been completed, as recorded in `Phase-1-Foundation.md`; this does not close Phase 0C/0D or imply production readiness. The local target and migration probe are detailed below; next, resolve the remaining technical/policy gates, then review candidate DDL with synthetic acceptance and restore/rollback evidence before starting historical ETL.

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
- The restore used the SQL files directly. The Drizzle migration journal, deployed service roles, archive encryption and a real MySQL snapshot restore still require separate evidence.
- Static audit found 84 distinct inventory rows and 36 distinct explicit `tickets.*` destinations, all present in Drizzle. Both `reported_date` and `reported_date_dt` point to `reported_at`. The source timezone and conflict handling still need value-level verification. This count covers explicit destinations only, including candidates.
