# Audit Testing dan Validation

## Status

Audit awal tidak menjalankan tes. Setelah owner menyetujui implementasi, validasi berikut dilakukan untuk perubahan tahap pertama.

## Evidence test yang tersedia dari repository

Ada integration test untuk client parser, gate, scheduler, window driver, sync run, ticket writer, review, request queue, worker readiness dan export. Contoh relevan: `apps/worker/src/nossa-review.integration.test.ts`, `nossa-sync-run.integration.test.ts`, `packages/db/src/nossa-ticket-writer.test.ts`. Test inventory tidak membuktikan current run pass; status saat audit belum diketahui.

Dokumen `docs/synchronization/Sync-Test-Plan.md` dan `Sync-Performance.md` berisi hasil/plan historis. Hasil tersebut tidak dianggap sebagai pengujian kandidat perubahan yang belum dibuat.

## Rencana regresi sebelum implementasi dianggap selesai

1. Client: schema/nullability/oversized/invalid JSON, 401, 422, 429 Retry-After, 5xx, timeout, redirect, exact incident dan GAMAS fallback.
2. Driver: offset cap, duplicate/tie ordering, repeated incident, rejected row, short page, split windows, `coverageProven` tetap false bila bukti tidak cukup.
3. Scheduler: open/current fairness, old open/closed fairness, rate budget global, pause/resume, no overlap, circuit/auth pause, restart-safe lease/cursor.
4. Writer: idempotent replay tidak menghasilkan update bisnis; changed observation update sekali; history hanya untuk transisi yang benar; duplicate UUID/ticket tidak dibuat; transaction/advisory lock rollback.
5. Ordering: response lama setelah response baru, reopened/closed transitions, source timestamp null/invalid; tidak mengubah canonical priority tanpa keputusan kontrak.
6. DB: disposable PG dengan volume realistis, concurrency reader, query plan; measurable backpressure and bounded queue; no production load test.
7. End-to-end: stale ticket becomes fresh from exact lookup, data/report scope unchanged, no status change on absence, logs redact payload/token.

## Gate

Run targeted tests, typecheck, lint/build per repo instructions on disposable/safe local setup. Migrations (if any) must be tested apply/rollback and query plan reviewed. Golden fixture parity is required before mapping/classification changes. Jangan mengklaim lengkap sampai coverage evidence/decision mencukupi.

## Hasil aktual tahap pertama

- `bun run typecheck`: lulus (web Svelte check 0 error/0 warning; API dan worker TypeScript).
- `bun run build`: lulus (web static build dan API bundle).
- `bun test apps/worker/src/nossa-client.test.ts apps/worker/src/nossa-sync-cycle.test.ts apps/worker/src/nossa-poll-scheduler.test.ts apps/worker/src/nossa-window-driver.test.ts`: 44 pass, 0 fail.
- `DATABASE_URL=...dompis_v3_test_worker_opt_20261215... DOMPIS_TEST_DATABASE_NAME=dompis_v3_test_worker_opt_20261215 bun test packages/db/src/ticket-sync-health.test.ts apps/worker/src/nossa-review.integration.test.ts`: 2 pass, 0 fail, 31 assertions. Database disposable dibuat khusus untuk suite, dimigrasikan dan hanya berisi schema/test fixtures.
- `apps/api/src/auth.test.ts` dicoba pada disposable DB namun gagal sebelum assertion sync-health, pada assertion existing Rekap Workorder di line 273 (`workzoneCode` tidak seluruhnya sama dengan fixture). Tidak diperbaiki karena di luar perubahan worker/query ini. Query sync-health sendiri diverifikasi test database khusus di atas.
- Integration test request gate yang dimodifikasi untuk event HTTP belum dijalankan karena test harness-nya memerlukan role `dompis_worker`; perlu provisioning role test khusus atau isolasi test lebih lanjut.
- Setelah counter hasil run dipakai langsung oleh queue, tiga integration tests (`nossa-sync-run`, `nossa-review`, `ticket-sync-health`) dijalankan ulang pada disposable PG: 3 pass, 0 fail, 40 assertions. `nossa-sync-run` memverifikasi insert `(1,0,0)` dan update `(0,1,0)`.
- Unit tests baru untuk ringkasan stale-review log dan memory snapshots lulus bersama scheduler tests: 11 pass, 0 fail, 37 assertions. Log test memverifikasi outcome `updated`, `not_found`, `failed`, dan tidak ada incident/payload/token.
- Setelah ringkasan stale-review dipasang ke alur DB, integration tests stale review/sync-run/sync-health dijalankan ulang: 3 pass, 0 fail, 40 assertions. Output memisahkan transport failure dan `not_found`; fixture tanpa `status_at` menghasilkan `status_age_days:null`.
- Plain `EXPLAIN (COSTS, VERBOSE)` untuk query sebelum/sesudah dijalankan di local `dompis_v3` dalam transaksi `READ ONLY` dan timeout 5 detik. Tidak memakai `ANALYZE`; estimated cost berubah dari `1,574,381.16` menjadi `973.27`, dengan plan baru satu Seq Scan dan sort/window. Ini bukan benchmark latency.
- Tidak ada live API call, production query, production test, schema change di database persisten, atau deployment.
