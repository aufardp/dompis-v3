# Laporan pengujian recovery

## Sudah dijalankan pada HEAD 30f88e3

Satu run tanpa `.env`, tanpa PostgreSQL dan tanpa akses jaringan provider. **63 tes lulus, 0 gagal, 215 asersi**. Pengujian ini memeriksa kontrak existing. Fitur recovery baru belum ada.

```bash
bun --no-env-file test   packages/contracts/src/nossa-window-request.test.ts   packages/contracts/src/nossa-window-response.test.ts   packages/contracts/src/nossa-window-scan.test.ts   packages/contracts/src/nossa-incident-response.test.ts   packages/contracts/src/nossa-ticket-merge.test.ts   apps/worker/src/nossa-window-driver.test.ts   apps/worker/src/nossa-adaptive-window.test.ts   apps/worker/src/nossa-poll-scheduler.test.ts   apps/worker/src/nossa-runtime-config.test.ts   apps/worker/src/nossa-request-gate.test.ts   apps/worker/src/nossa-incident-focus-priority.test.ts
```

Bukti yang tercakup antara lain fixture sanitasi exact, mode fallback GAMAS, mismatch response metadata, rejection, ceiling, halaman bergerak yang tidak terdeteksi, sticky auth, Retry-After dan deadline polling. Baseline PostgreSQL berupa read-only aggregate dan dua EXPLAIN tanpa eksekusi, bukan integrasi atau benchmark baru.

## Matriks setelah persetujuan

| Lapisan | Kasus, bukti yang harus dikumpulkan |
| --- | --- |
| Fungsional | Jan dan Feb incident baru, old open/closed dan reopen. Reported Date Jan dengan Status Date Des. Lifecycle outcome dari business rules. GAMAS parent/child, duplicate identitas, invalid payload/clock dan quarantine, empty page, scope region dengan workzone aktif dan unmapped, Watch due dan eligibility. |
| Pagination | Fixture 999/1.000/1.001/>6.000 pada kontrak max tidak melebihi offset 5.000. Fixture limit pilot 249/250/251/>5.250. Repeated page/incident, order regression, timestamp ties dan microsecond, tepi WIB midnight, batas provider date_from/date_to, halaman bergerak dengan dan tanpa duplikasi, cap byte dan unsplittable satu detik. Observed terminal tetap unverified. |
| Job reliability | Restart/crash saat claim, fetch, sebelum commit, saat commit gagal, dan setelah commit ketika caller gagal menerima hasil. Duplicate submit, dua lease/worker, stale lease, pause/resume/cancel race, manual retry unresolved, 401/429/5xx/422/timeout, disconnect, lock/statement/transaction timeout. |
| Scheduler | Clock sintetis dan gate mock; flag off tidak mengubah request/urutan dan tidak menambah DB read. Open/Closed dan Discovery Head tetap jalan. Mode fokus memenangi slot siap. Historical Scan, Weekly Review, Inventory 90 hari, Ticket Watch dan Recovery Window punya giliran saat syarat terpenuhi. Skenario export aktif dan worker heartbeat/monitor nyata pada staging. |
| Database | Batch upsert, proteksi clock, local-managed fields, no duplicate/version/event pada replay, quarantine dan checkpoint atomik, no extra pool, grant API/worker minimal, audit, keyset, sizing indeks, EXPLAIN yang representatif. Sertakan pengguna API yang tidak berhak, CSRF, password salah, unauthenticated, dan grant minimum PostgreSQL. |
| Frontend | Tab Pemeriksaan Tiket, role yang tidak berhak, light/dark, keyboard, mobile, resume tanpa hilang posisi, status menunggu gate, progress terminal dengan unresolved, refresh visibility dan tanpa request overlap. |

Perintah repo yang tersedia: `bun run typecheck`, `bun run build`, `bun run db:generate`, `bun --no-env-file test <path>` dan migrator `bun --no-env-file packages/db/src/migrate.ts` terhadap URL disposable yang sudah diverifikasi. Root belum memiliki script lint, test:e2e atau test:integration agregat. Jalankan integration per file dengan guard database disposable `DOMPIS_TEST_DATABASE_NAME`; pakai role runtime sesungguhnya untuk pemeriksaan ACL. Build, typecheck, integration baru, regresi lengkap dan QA visual belum dijalankan pada fase audit karena perubahan implementasi belum dimulai.

## Pengujian setelah persetujuan implementasi

| Pemeriksaan | Hasil |
| --- | --- |
| Kontrak dan worker NOSSA offline | 162 lulus, 0 gagal, 484 asersi dalam 25 berkas. Meliputi fixture existing untuk GAMAS/clock/pagination/429, dan tes baru untuk cap body serta echo rentang. |
| Integrasi PostgreSQL 18.7 disposable | 6 lulus, 0 gagal, 75 asersi pada suite API, worker, dan scheduler. Uji worker diulang setelah menambahkan kasus CLOSED dari endpoint Open. Ulangannya lulus 2 tes dengan 27 asersi. |
| Perilaku yang diuji | API meliputi flag off, sesi, cakupan global, CSRF, password, create idempotent, revisi, pause dan cancel. Worker meliputi discovery Januari/Februari, WIB dan fraksi, Ticket Watch, status CLOSED dari Open, replay versi/event, stale, pause saat HTTP, lock writer, timeout/retry, quarantine, lease usang dan ceiling unresolved. Scheduler menguji Open dan Closed lebih dahulu, pemulihan setelah 429, dan satu request recovery melalui gate yang sama setelah rotasi existing. |
| Migrasi dan snapshot | Rantai termasuk 0047 berhasil pada database disposable. `bun run db:generate` melaporkan tidak ada perubahan schema baru. Uji API memakai `SET ROLE dompis_api` dengan grant runtime. |
| Build dan typecheck | `bun run typecheck`, `bun run build` dan `git diff --check` lulus. Svelte melaporkan satu peringatan CSS existing di halaman login. Root tidak mempunyai skrip lint. |

Uji integrasi menemukan dua cacat yang diperbaiki sebelum verifikasi ulang. Bun SQL harus menerima teks JSON sebelum cast ke `jsonb` agar checkpoint tetap array atau objek. PostgreSQL menegakkan izin INSERT untuk semua kolom yang tercantum, sehingga pembuatan job memakai daftar kolom eksplisit dan mempertahankan grant tingkat kolom.

Matriks lengkap crash dan rotasi semua lane dengan flag aktif, QA browser desktop/mobile dan benchmark dengan pengguna serta ekspor belum tervalidasi. Pengujian di atas memakai transport fixture tanpa request live NOSSA.
