# Validasi awal dan bukti PostgreSQL

| Pemeriksaan | Status | Hasil |
| --- | --- | --- |
| Typecheck repo | **PASSED** | `bun run typecheck` berhasil untuk API, web, worker. Peringatan CSS login `.caption-rule` sudah ada pada baseline. |
| Unit kontrak NOSSA, poll scheduler, Fokus, SQLSTATE | **PASSED** | 93 tes, 256 asersi. Perintah `bun --no-env-file test packages/contracts/src/nossa-*.test.ts apps/worker/src/nossa-poll-scheduler.test.ts apps/worker/src/nossa-incident-focus-priority.test.ts apps/api/src/nossa-full-open-recovery.test.ts`. |
| Driver, adaptive, katalog, runtime, request gate, SSE dan Full Open | **PASSED** | 27 tes, 143 asersi, termasuk integrasi SSE dan recovery API/worker. `bun --no-env-file test apps/worker/src/nossa-{window-driver,adaptive-window,catalog,runtime-config,request-gate}.test.ts apps/api/src/ticket-revision-{events,stream}.test.ts packages/db/src/ticket-revision-listener.test.ts apps/{api,worker}/src/nossa-full-open-recovery.integration.test.ts`. Dua file SSE awal tertolak guard ketika grup dicoba tanpa DSN disposable. Hasil di atas adalah pengulangan dengan target benar. |
| Migrasi existing | **PASSED** | 49 entri melalui migrator existing pada cluster PostgreSQL 18.7 disposable, termasuk 0047/0048. Role API uji menggunakan grant terbatas yang ditambahkan untuk fixture integrasi. Worker recovery test menggunakan owner fixture. Aplikasi pengujian belum menyimulasikan semua grant worker produksi. |
| Harness pagination sintetis | **PASSED** | `bun --no-env-file scripts/benchmark-sync-pagination.ts`. Pergeseran offset menghasilkan akhir teramati walau kehilangan 1 dari 4 baris. Window 6.001 satu detik membaca 6.000 lalu meminta split. Pada fixture dua detik padat, split reaktif 14 request/13.000 observasi melawan pre-split 8 request/7.000, keduanya 7.000 unik. Tidak ada HTTP live, SQL writer atau klaim p95 dari angka ini. |
| Build, browser, suite regresi penuh, fault injection baru | **NOT RUN** | Audit hanya menjalankan subset dasar. Build dan tes desain baru dilaksanakan setelah persetujuan. Tidak ada root script lint/e2e agregat yang didefinisikan saat audit. |
| Probe baru QOSMIC / production profiling | **BLOCKED** | Belum ada persetujuan request live dan pengukuran production. |
| Benchmark before/after | **NOT RUN** | Belum ada implementasi disetujui atau workload matched untuk pengukuran setelah perubahan. Laporan terdahulu dan angka produksi operator adalah konteks. |

## EXPLAIN disposable

Cluster lokal socket-only PostgreSQL 18.7, migrasi penuh, data sintetis 20.000 tiket legacy berprovenance sah, 2.000 Watch open, 12.000 run, `ANALYZE`, lalu `EXPLAIN (COSTS OFF)` di transaksi read-only. Percobaan fixture awal ditolak constraint provenance dan migrasi legacy, lalu fixture diberi field yang sah. Scope query plan merupakan bentuk representatif, beberapa disederhanakan dengan proyeksi kecil dan tanpa klaim lock. Tabel job/antrean/gap/katalog kecil atau kosong. Ini cukup menunjukkan pilihan planner pada fixture, belum model kapasitas produksi. PostgreSQL disposable dihentikan setelah pengukuran.

| Bentuk query | Before pada fixture | After | Interpretasi |
| --- | --- | --- | --- |
| Last scheduled HTTP success per stream, urut finished_at | Seq Scan + Sort | NOT RUN | Kandidat revisi semantik dan plan dengan distribusi run nyata. |
| Agregat runtime 24 jam per started_at | Bitmap Heap/Index Scan `sync_runs_stream_started` | NOT RUN | Predikat waktu dapat memakai indeks existing pada fixture. |
| Recent global 50 | Seq Scan + Sort | NOT RUN | Pertimbangkan index urutan global hanya setelah hit measured. |
| Watch due top 64 | Index Scan `nossa_ticket_watch_due_idx`, filter completed | NOT RUN | Reuse indeks. Uji rasio terminal sebelum partial index. |
| Watch aggregate | Seq Scan | NOT RUN | Kurangi frekuensi/query full aggregate sebelum membuat index. |
| Gap pending | Seq Scan + Sort | NOT RUN | Tabel fixture kosong/kecil. |
| Historical active | Seq Scan | NOT RUN | Tabel fixture kosong/kecil. |
| Full Open latest | Seq Scan + Sort | NOT RUN | Tabel fixture kecil. Audit terdahulu juga menunjukkan penggunaan index pada ukuran berbeda. |
| Antrean incident FIFO, OR expired | Nested Loop dan Seq Scan + Sort pada bentuk sederhana | NOT RUN | Tabel fixture kosong/kecil. Uji klaim locking dan mix 90% terminal. |
| Seleksi kandidat reported_at | Bitmap scan `tickets_open_scope_matrix` + filter tanggal/sort | NOT RUN | Ulang dengan keyset, cutoff dan distribusi laporan realistis. |
| Metadata incident / ticket lookup | Index Scan `tickets_incident_unique` | NOT RUN | Reuse equality/batch indexed. |
| Katalog sort + cap | Seq Scan + Sort | NOT RUN | Katalog fixture kecil. Ukur frekuensi reads sebelum cache. |

Ukuran indeks existing pada fixture: tickets 4.000 kB, sync_runs 776 kB, Watch 176 kB. Belum ada ukuran indeks baru, EXPLAIN ANALYZE, latency, WAL, CPU, atau I/O before/after. Review query ratio dan regression 5% memakai [rencana benchmark](02-Rencana-Implementasi.md#database-dan-benchmark).
