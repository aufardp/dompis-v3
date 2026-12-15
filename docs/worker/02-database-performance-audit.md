# Audit Performa PostgreSQL

Tanggal 2026-12-15. Data di bawah adalah metadata dan statistik **database lokal development** `dompis_v3`, bukan production. Pengambilan hanya read-only dalam transaksi READ ONLY dengan statement timeout 5 detik. Tidak ada query business-row atau perubahan DB.

## Executive summary

Database lokal menunjukkan tabel `tickets` besar dan aktif, sedangkan `sync_runs` kecil tetapi statistik mencatat puluhan juta sequential scans. `EXPLAIN` query sync-health mengonfirmasi beberapa scan `sync_runs` untuk satu respons. Ini kandidat perbaikan terukur yang tidak memerlukan index/schema. Statistik lokal kumulatif tanpa periode reset, sehingga tidak bisa mengatribusikan beban ke worker. Production load, p95, CPU/I/O, koneksi, dan lock pressure tidak diketahui.

## Baseline yang teramati

| Ukuran | Hasil lokal | Batas interpretasi |
|---|---:|---|
| PostgreSQL | 18.7, database `dompis_v3` | Homebrew/macOS Apple Silicon; bukan server production |
| Ukuran database | sekitar 6,270 MB | Seluruh database, semua workload |
| `tickets` | estimasi 1,218,534 live rows; total 1,587 MB, heap 1,030 MB, index 557 MB | `n_live_tup` estimasi statistik |
| `tickets` churn | 7,387 seq scans; 12,409,263 index scans; 1,474,355 updates; 215,493 estimated dead tuples | Counters kumulatif; autovacuum terakhir teramati 4 Des dan autoanalyze 8 Des 2026 |
| `sync_runs` | estimasi 6,364 rows; 1.7 MB; 41,429,053 seq scans dan 1,152,414 index scans | Belum dapat dipastikan siapa query caller; statistik tidak punya reset window jelas |
| WAL | 75 GB sejak stats yang tersedia; 130,738,786 records | Cluster-wide/cumulative, tidak dapat diatribusikan kepada worker |
| Temp I/O | 562 temp files, sekitar 2,013 MB | Database-wide/cumulative |
| Wait/deadlock snapshot | 0 active sessions dengan wait-event saat snapshot; deadlocks 0 | Snapshot sesaat, tidak menjamin periode lain |
| Query stats | `pg_stat_statements` tidak terpasang | Tidak ada attribution/latency query per statement |

## Temuan query yang dapat ditindaklanjuti

`EXPLAIN (COSTS, VERBOSE)` untuk fungsi `getTicketSyncHealth` menunjukkan outer sequential scan `sync_runs`, subplan `MAX(success.finished_at)` yang memindai lagi `sync_runs`, serta subplan latest-run yang memindai dan sort. Estimasi planner total cost sekitar 1,574,381.08. Endpoint `/tickets/sync-health` dipanggil saat Ticket Management dibuka dan setiap 30 detik. Walau tabel lokal sekitar 6 ribu baris, pengulangan subquery dan counter 41.4 juta seq scans menjadikan ini peluang optimasi yang bukti query-plan-nya nyata. Belum ada bukti bahwa endpoint ini sendiri menyebabkan seluruh counter.

**Rekomendasi:** setelah approval implementasi, sederhanakan menjadi satu scan/aggregate terbatas untuk status per stream sambil menjaga semantik `lastSuccessAt` dan `lastRun`; bandingkan `EXPLAIN (ANALYZE, BUFFERS)` pada disposable DB berukuran realistis serta respons API. Jangan menambah index dulu.

**Hasil implementasi tahap awal:** query kini memakai satu window query atas baris `open`/`closed`, memilih run terbaru dengan urutan `started_at DESC, id DESC` dan menghitung waktu sukses terakhir per stream. Integration test pada disposable PG memverifikasi run partial terbaru tetap menjadi status terbaru, sementara `lastSuccessfulAt` tetap menunjuk run sukses terdahulu. Belum ada perbandingan query plan/latency pada volume production; klaim pengurangan beban aktual belum dibuat.

**Plan comparison lokal, plain EXPLAIN (tanpa ANALYZE):** dijalankan dalam transaksi `READ ONLY`, statement timeout 5 detik. Query lama memperlihatkan outer Seq Scan dan dua correlated subplan (keduanya Seq Scan, satu juga Sort), planner cost `0..1,574,381.16`. Query baru memperlihatkan satu Seq Scan atas `sync_runs`, Sort, dua WindowAgg dan filter `run_rank=1`, planner cost `707.30..973.27` untuk estimasi 6,383 baris. Ini pengurangan *estimated planner cost*, bukan runtime/CPU yang terukur; belum diuji `EXPLAIN ANALYZE`, pool contention atau workload aplikasi. Tidak ada data row yang dibaca/ditampilkan selain output plan.

**Selector refresh stale:** plain EXPLAIN read-only pada query kandidat di local `dompis_v3` memakai `Index Scan using tickets_incident_unique` dengan `Index Cond: incident > cursor`, urutan dari index dan `LIMIT 1`; lifecycle, status age dan validasi incident menjadi filter. Estimasi planner 462,668 kandidat, tetapi query mengembalikan paling banyak satu row. Tidak ada sequential scan. Jika banyak record setelah cursor gagal filter, index scan dapat melangkahi banyak key; tidak ada durasi aktual diukur. Closed-first endpoint selection mengurangi kemungkinan request silang berdasarkan lifecycle lokal tanpa menambah kerja database.

## Penilaian jalur write worker

- Batch 500; satu transaksi per batch, advisory xact lock global, tidak ada HTTP di dalam transaksi.
- Per batch membaca ticket existing untuk incident-IDs dan payload sebelum upsert. Pembacaan/row lock terjadi juga pada replay yang akhirnya unchanged; ini biaya DB nyata walau tidak menghasilkan UPDATE bisnis.
- Upsert multirow diurutkan deterministik; `IS DISTINCT FROM` menghindari update bisnis yang tidak berubah. Run counters tetap diperbarui per batch.
- Statement finalisasi mengembalikan counter akhir yang sudah tersimpan. Exact batch queue menggunakannya untuk menentukan outcome item dan menghindari satu SELECT tambahan ke `sync_runs` per incident lookup.
- `tickets.source_payload` menyimpan payload source; ukuran payload/TOAST lokal dan WAL worker tidak terukur secara terpisah.
- Pool worker max 2; API default 4. Angka ini bukan jaminan total koneksi karena konfigurasi production dan proses lain tidak diperiksa.

Kesimpulan: desain menghindari query per ticket dan no-op writes, tetapi beban replay tetap mencakup source HTTP, pembacaan batch/lock, dan counter run. Optimasi harus mengejar perubahan bermakna dan menghindari paralelisme atau status-row write berfrekuensi tinggi.

## Risiko dan batas

- 215k dead tuples adalah estimasi katalog, bukan bukti bloat; tidak menjalankan VACUUM/REINDEX.
- Cumulative WAL/temp/counters tanpa reset window tidak bisa dibandingkan dengan laju worker.
- Tidak tersedia production `pg_stat_activity`, `pg_stat_statements`, host CPU/RAM/disk, pool wait, lock wait, atau top query.
- Local persistent dev DB tidak dipakai untuk load test; tidak membaca ticket content.

## Production read-only evidence dibutuhkan sebelum target ditetapkan

Operator dapat pada jendela aman mengambil snapshot tersanitasi: `pg_stat_database`, `pg_stat_user_tables`, `pg_stat_user_indexes`, `pg_stat_activity` agregat tanpa query text/PII, `pg_stat_wal`, `pg_stat_bgwriter`/versi setara, pool active/wait, process RSS/CPU, disk latency, API latency, dan worker logs dengan timestamp. Harus mencatat `stats_reset`, interval snapshot, PostgreSQL versi, dan workload. Jangan menjalankan `EXPLAIN ANALYZE` atas query berat di production tanpa approval/budget.
