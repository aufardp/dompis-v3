# Phase 6 — Performance and security measurements

## Status — 2026-12-08

**In progress.** The current branch passed a 20 VU mixed screen on 100,000 synthetic tickets and failed the 80 VU screen. PostgreSQL profiling identified substantial read work across priority pages and report aggregates. The mixed workload still needs a mitigation that preserves scope and report parity before measuring higher concurrency. The original 3.5m measurement remains below for comparison.

## Current branch screen — 2026-12-08

Used the API from commit `06914f0`, a private PostgreSQL socket on port 55473, a fresh migrated disposable database, 393 Workzones under one Area, an Area grant, pool size 16, aligned pacing, and 15 seconds per tier. Each tier inserted 375 synthetic observations concurrently and finished with zero rollup discrepancies. The harness now seeds recent closures relative to the run and enforces the 200 ms Detail target from [Performance Standards](Performance-Standards.md). The 100k fixture had 420 tickets closed on the run's WIB date.

| VU | Requests / errors | List p95 | Detail p95 | Overview p95 | Rekap p95 | Semesta p95 | Detail WO HI p95 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 20 | 300 / 0 | 318 ms | 186 ms | 368 ms | 281 ms | 597 ms | 524 ms |
| 80 | 667 / 93 | 2,772 ms | 2,313 ms | 2,756 ms | 3,001 ms | 3,001 ms | 3,001 ms |

At 80 VU, `pg_stat_statements` attributed 189.4 seconds of cumulative execution to other ticket reads, including report aggregation, and 75.8 seconds to the priority page query family. The writer upsert used 79 ms across 75 calls. These read families reported zero shared buffer reads during the tier. That observation applies to a warm run and does not measure host I/O or connection acquisition time.

The same mixed screen at **1.2m tickets and 20 VU** failed with 98 errors in 110 requests. All six route p95s reached the approximately 3-second client deadline. The fixture was 886 MB on PostgreSQL 18.7 with 128 MB shared buffers, with 5,010 closed-today tickets and zero rollup discrepancies after 375 writer rows. The priority page and other ticket read families reported 191,791 and 765,371 shared buffer reads, respectively. Shared buffer reads can be served by the OS page cache and do not establish physical I/O latency. The active-session sampler included parallel workers and observed up to 24 active processes and 10 waiters. Host `ps` samples of scratch backends reached approximately 586% aggregate CPU during the transition into load, a point observation on this shared host. Pool acquisition and I/O attribution remain unmeasured. The failed 20 VU run stopped escalation for this dataset.

### Priority page diagnosis

A separate List/Detail run on the 100k fixture before the closed-today correction reproduced the 80 VU failure with p95 952/874 ms and zero request errors. Priority pages averaged 284 ms of database execution, while the Detail query averaged 0.07 ms. `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)` on the captured List SQL showed a sequential scan that emitted about 71k tickets and a top-N sort for 51 results (116.4 ms). A global ordering index alone kept the same scan (111.6 ms). Splitting open and closed-today used the existing lifecycle indexes, but still read approximately 180 open rows per Workzone before sorting (101.5 ms).

Selecting ordered IDs before joining the display projection used the experimental index and finished in 4.0 ms for the Area grant on the corrected fixture. For a single Workzone outside the writer's scope, the same query rejected 29,124 rows before filling the page and took 116.7 ms. These were individual SQL plans. API load, order and cursor parity, all scope levels, and index write cost were not verified for this candidate. The index and grant changes were rolled back in the scratch database.

At 1.2m, the narrower ID projection took 0.9 ms for the Area grant and 183.0 ms for the single Workzone grant, rejecting 20,565 rows in the narrow case. This supports evaluating a bounded candidate scan followed by the existing query when the prefix supplies too few scoped results. Report aggregates need their own mitigation. No runtime query or schema change was shipped.

### Mitigation experiments on a two-Area fixture

On a separate 1.2m fixture with 786 Workzones across two Areas, each result below is a single `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)` measurement. The SQL prototypes use synthetic grants and do not exercise API permission loading, filters, or concurrency.

| Read | Baseline | Candidate | Parity and decision |
|---|---:|---:|---|
| Current aggregate, Area | 509.5 ms | 14.0 ms | Existing open rollup plus raw closed-today grouping matched every group for Area, Workzone, global, denied scope and an inactive ancestor. Evaluate this candidate first for current summary and Rekap. |
| Current first page, Area | 371.1 ms | 7.2 ms | A prefix of at most 1,024 open candidates plus a closed-today branch returned the same ordered 51 IDs. It used the existing priority index. |
| Current first page, one Workzone | 390.5 ms | 5.1 ms | Constraining the open prefix before the limit used the existing Workzone priority index. Ordered IDs matched for Area, Workzone, global, and denied cases. The first attempt without the Workzone constraint fell back and took 487.5 ms against its 477.0 ms baseline. |
| Semesta grouped summaries, Area | 317.4 ms | 342.7 ms materialized, 555.1 ms grouping sets | Both matched the normalized summary groups, but neither improved latency. Grouping sets spilled to temporary storage. Keep the existing query until there is a measured improvement. |

For current aggregates, use the open rollup only for filters covered by its dimensions and only after a verified rebuild. Keep the raw closed-today branch and the raw query fallback. Check the rollup readiness flag and read both branches under one statement snapshot. Reuse the same permission and active hierarchy checks and verify the effective API role can read only the necessary rollup tables. Confirm parity with mixed grants, changed/revoked scopes, status and bucket filters, midnight WIB, reopens and concurrent writes before selecting that path.

For List and Detail WO HI, use the bounded prefix only when the scope and keyset predicates can be applied with the same ordering as the current query. If it cannot prove the requested number of scoped open keys or that the scoped open population is exhausted, use the existing query. Fetch the closed-today keys separately and merge over the same priority, timestamp and UUID order. Check keyset pages including null timestamps, priority ties and mixed open/closed results. Compare candidate and baseline API workloads before changing the runtime path. These SQL results are insufficient for Phase 6 acceptance, and the latest mixed workload failure remains the release evidence.

## Original 3.5m measurements — 2026-12-03

**In progress; no application/schema change approved or applied.** Measurements found concrete query bottlenecks and the first k6 run crossed the project stop threshold at 20 VU. Do not run 80/200 VU until a measured mitigation is implemented and the 20 VU level is stable. The user is choosing between two query-mitigation approaches before product code changes.

All new measurements used a PostgreSQL 18.7 cluster in `/private/tmp/dompis-pgphase6`, database `dompis_phase6`, port 55440, with synthetic organization and ticket values only. The persistent `dompis_v3`, the legacy MySQL database, and NOSSA were not accessed. The scratch cluster used `max_connections=220`, `shared_buffers=1GB`, and `work_mem=16MB`; `fsync` and `synchronous_commit` remained on. Host: arm64, 10 CPU cores, 16 GiB RAM, APFS solid-state Data volume; FileVault is off on this local volume, so it is not evidence of production storage protection.

The synthetic hierarchy contains 20 areas, 100 regions, 400 branches, 2,000 service areas, and 10,000 workzones. The ticket generator produced 3,500,000 rows with 70% open, 29% closed, 1% unknown, dates across 1,095 days, and synthetic ticket/workzone/type/bucket values. At the intermediate 1,200,000-row point, `tickets` plus indexes occupied 979 MB and the database 991 MB. At 3,500,000 rows, `tickets` plus indexes occupied 2,573 MB and the database 2,585 MB.

## Measured query plans

Plans used `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)` on SELECT statements. Results are local observations, not production guarantees.

| Query shape | Baseline | Scratch experiment | Notes |
|---|---:|---:|---|
| Global current ticket list, limit 51 | 1,144 ms; parallel sequential scan of 3.5m rows and top-N sort | 3.2 ms with rank/report expression index | Candidate index size: 166 MB. |
| One-workzone open list, limit 51 | 324 ms; parallel sequential scan of 3.5m rows | 1.9 ms with workzone+rank/report expression index | Candidate index size: 226 MB. |
| Current Rekap matrix grouping | 1,868 ms; sequential scan of 3.5m rows and 49,000 groups | 1,721 ms with an open-only index but unchanged OR query; 671 ms with a `UNION ALL` scratch query using an explicit open lifecycle constant | Candidate open matrix index size: 18 MB. This query rewrite has not been implemented in the app. |
| Global current overview aggregate | 583 ms; parallel sequential scan of 3.5m rows | Not optimized | Exceeds the 1s initial overview target before API/session overhead. |
| Semesta by ticket type, 31-day range | 173 ms; date index and 94,009 qualifying rows | Not optimized | API summary also runs headline and workzone trend queries. |

The three temporary candidate indexes total 410 MB on this 3.5m fixture. A rolled-back 1,000-row INSERT measured 19,849,957 WAL bytes with candidates removed and 9,208,757 bytes with them present, but different full-page-image/cache behavior makes this comparison inconclusive. Do not use those figures to claim a write-cost benefit or regression; repeat a controlled comparison before deciding on migration.

## k6 results

Installed k6 2.4.0 and used a temporary mixed HTTP scenario (ticket list, overview, detail, Rekap, Semesta 30-day summary, and Detail WO HI). One quarter of VUs used a synthetic single-workzone user; the rest used a synthetic global user. One request per VU iteration, followed by a one-second sleep. Requests timed out at 15 seconds.

| Load | Index state | Requests | Error rate | p95 | Outcome |
|---:|---|---:|---:|---:|---|
| 1 VU, 60s | Three candidate indexes present | 33 | 0% | 3.07s | Serial baseline; p95 dominated by report aggregates. |
| 20 VU, 60s | Baseline indexes | 89 | 74.15% | 15.0s | Failed threshold; most requests timed out. |
| 20 VU, 60s | Three candidate indexes | 137 | 21.16% | 15.0s | Failed threshold; timeout rate remained unacceptable. |

The two 20 VU tests crossed the 1% failed-request threshold and the response timeout limit. Do not increase load until after query mitigation and a successful 20 VU retest. No ingestion writer ran concurrently, so the ingestion-concurrency part of the plan remains open. These runs do not establish cold OS-cache behavior; PostgreSQL shared buffers were configured but the host page cache was not flushed.

At 1 VU, one-request endpoint timings after the index experiment were: list 8 ms, overview 1.215 s, detail 4.9 ms, Rekap 3.890 s, Semesta 31-day 527 ms, Detail WO HI 927 ms. Each value is one sample, not a percentile. The mixed one-VU p95 was 3.07 s.

## Security regression evidence

- Created a scratch-only `phase6_api` LOGIN role with no superuser, database-creation, role-creation, inheritance, replication, or RLS-bypass attributes. It can SELECT tickets and authorization hierarchy tables.
- The role read all 3,500,000 synthetic tickets. A direct `SELECT legacy_payload FROM ticket_legacy_archive` was rejected with `permission denied for table ticket_legacy_archive`.
- Auth and organization-scope integration tests passed on a separate empty disposable PostgreSQL clone with the required database-name guard: 2 tests, 167 expectations. The first attempt against the 3.5m benchmark clone timed out at the test harness's 5-second fixture limit; it passed on the clean disposable test DB, so benchmark data and test fixtures were kept separate.
- Existing local restore evidence remains documented in [Migration Validation](Migration-Validation.md). This task did not restore a backup or verify production key recovery.
- Static inspection confirmed scoped list/overview/report guards, parameterized Drizzle predicates, and bounded CSV behavior. Static inspection is not a security certification. TLS/CSP/HSTS deployment settings, production dependency scanning, production restore/key custody, and storage-at-rest controls remain outside this local scratch measurement.

## Next steps and limits

1. After the user selects a mitigation, write the short design and implementation plan before changing application code or migrations.
2. Implement the smallest approved query optimization, add parity tests, generate a migration, and test only against disposable PostgreSQL first. Do not apply candidate indexes to persistent `dompis_v3` until their write/storage tradeoff and migration plan are reviewed.
3. Re-run query plans, controlled index write-cost measurement, serial endpoint checks, and 20 VU k6 with the same synthetic workload. Only continue to 80 and 200 VU if the prior level meets the failure threshold and shows no abnormal resource impact.
4. Add a rate-limited synthetic ingestion writer alongside load only after 20 VU is stable. Record WAL, locks, pool behavior, CPU, and memory.
5. Keep Phase 7 cutover separate. Production snapshot, recoverable archive key, capacity, reconciliation, and signed cutover approval remain its gates.
