# Strategi benchmark sebelum dan sesudah

Benchmark before/after dengan workload produksi representatif belum tersedia. Baseline lokal hanya memberi ukuran tabel/statistik snapshot, tanpa polling aktif. [Benchmark existing](../Sync-Benchmark-Report.md) menyediakan harness dan hasil historis dengan batas yang dijelaskan di sana, termasuk perbandingan pool lama yang tidak valid dan hasil uji concurrency yang beragam. Jangan memindahkan angka lama ke kolom hasil baru.

Gunakan disposable PostgreSQL 18 atau staging terisolasi. Ambil snapshot fixture yang sama untuk setiap pengulangan, dengan skala mendekati 1,2 juta dan variasi terhadap skala produksi yang disetujui, variasi workzone/region, proporsi insert/update/unchanged, timestamp ties, payload sizes, dan window malformed/dense. Gunakan mock upstream yang mereplay durasi/ukuran dan distribusi yang disetujui. Pakai pool worker 2, API 4 kecuali baseline yang ada berbeda, jadwal/rate dan konfigurasi tetap. Satu warm-up dan minimal tiga run yang cukup untuk banyak siklus Closed, misalnya 45–60 menit per run. Rekam cold/warm secara terpisah dan ulang dengan urutan skenario bergantian.

| Skenario | Before | After | Status |
| --- | --- | --- | --- |
| 1. Normal tanpa recovery (flag off) | Belum diukur pada fixture matched | Belum diukur | Periksa parity throughput dan kueri |
| 2. Normal + recovery aman 1 req/min | Workload normal matched, tanpa lane recovery | Belum diukur | Ukur dampak incremental |
| 3. Normal + recovery + pengguna aktif + ekspor | API/poll/export mixed pada fixture sama | Belum diukur | Periksa latency dan headroom |

Ukur Open dan Closed start-to-finish, lateness terhadap deadline, freshness/backlog age, API p50/p95/p99 per route dan error, CPU/RSS DB dan worker, I/O read/write, koneksi, SQL/transaction p95, lock wait/timeouts, delta WAL/autovacuum/dead tuples, provider physical attempts per menit, insert/update per menit, persentase unchanged dan jendela per jam. Sinkronkan host clock, catat reset stats dan load yang sama. Gunakan telemetry existing, supervisor OS/Proxmox dan sampling PostgreSQL berinterval wajar. Ukur `pg_stat_statements` bila tersedia pada staging yang diizinkan. Probe live bukan bagian dari benchmark sintetis.

Harness yang dapat diadaptasi: [writer](../../../scripts/benchmark-sync-writer.ts), [API concurrent](../../../scripts/benchmark-sync-api-concurrent.ts), [gate](../../../scripts/benchmark-sync-request-gate.ts), [window strategies](../../../scripts/benchmark-sync-window-strategies.ts). Verifikasi DSN/guard sebelum eksekusi. EXPLAIN tanpa eksekusi terlebih dahulu, EXPLAIN ANALYZE dengan buffers/WAL hanya pada disposable yang dipulihkan untuk write workload.

### Usulan batas validasi, menunggu persetujuan

Usulkan tidak ada missed poll yang diatribusikan pada recovery, p95 lateness polling tidak bertambah lebih dari 2 detik dibanding kontrol matched, p95 API tidak bertambah lebih dari 10% dan p99 tidak bertambah lebih dari 15% dalam SLA operasi yang sudah disepakati. Tidak ada penambahan koneksi worker (≤2); tak ada deadlock; tidak ada kenaikan sustained error, 429, atau duplicate events. Bandingkan CPU, I/O, WAL dan RSS dengan headroom host yang benar-benar diketahui; sebagai usulan awal pertahankan ≥25% CPU/memori dan kapasitas disk sesuai staging, jangan jadikan cap ini nilai produksi sebelum pemilik menyetujui. Semua angka provisional. Jika regresi nyata, tahan rollout, kurangi limit/budget, identifikasi lock/query/parse hotspot dan ulangi skenario. Profil 2/4 req/min hanya setelah evidence sendiri dan persetujuan.

## Hasil lokal

- `bun --no-env-file scripts/benchmark-sync-pagination.ts` mereproduksi fixture dengan 6.001 baris pada satu detik. Pager existing membaca 6.000 dalam enam request dan meminta pemecahan. Fixture yang berpindah di antara dua halaman kehilangan satu dari empat baris meski akhir halaman teramati. Semua kasus melaporkan coverage tidak terbukti.
- Dua detik padat pada fixture yang sama menghasilkan 14 request dan 13.000 baris transfer melalui split reaktif. Pre-split menghasilkan 8 request dan 7.000 transfer, dengan 7.000 incident unik pada kedua kasus. Angka ini berlaku untuk harness existing dengan halaman 1.000, tanpa HTTP live dan tanpa PostgreSQL. Recovery baru memakai halaman 250.
- EXPLAIN tanpa eksekusi di PostgreSQL disposable memilih indeks parsial ready untuk klaim dan indeks parsial unresolved untuk daftar. Periksa pilihan planner saat volume metadata representatif. Pada fixture kecil terlihat pilihan index scan maupun sequential scan dengan sort. Query job terbaru menggunakan index-only scan setelah urutan SQL disamakan dengan definisi indeks. Index baru berada di tabel metadata. Tidak ada index pada tabel tiket.
- Uji integrasi recovery baru membuktikan kerja writer dan checkpoint pada data sintetis kecil. Hasil tersebut belum mengukur dampak p95/p99, CPU, I/O, WAL, SLA polling atau ekspor. Profil 2/4 dan rollout menunggu benchmark matched dengan workload representatif.
