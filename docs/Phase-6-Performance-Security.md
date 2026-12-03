# Phase 6 — Performance and security measurements

## Status — 2026-12-03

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
