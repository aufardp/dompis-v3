# DASE — Benchmark writer kanonik PostgreSQL

> **Correction 2026-12-08 — API pool historical.** Revisi API yang dipakai benchmark sebelumnya membuat Bun SQL dengan `max: 4` tetap, sedangkan harness hanya mengirim `DATABASE_POOL_MAX` tanpa dibaca oleh client. Karena itu seluruh label pool 16/32/48/64 pada eksperimen API lama adalah nilai konfigurasi yang diminta, bukan pool aktual. Perbandingan pool 200-VU dan 80-VU terdahulu tidak valid sebagai pool sweep; angka endpoint tetap characterization untuk source/runtime yang saat itu berjalan, tetapi session-count yang melebihi 4 tidak konsisten dengan source dan harus dianggap belum terjelaskan. Bagian screening terkoreksi 2026-12-08 di akhir dokumen memakai env override yang telah dihubungkan ke Bun SQL dan memverifikasi sesi aktual.

Eksperimen 10.000 tiket sintetis per tahap, tiga pengulangan per ukuran batch. Target disposable `dompis_v3_test_dase_writer` dibuat baru untuk tiap ukuran dan dimigrasikan menggunakan skema checkout main (0000–0007). Bun 1.4.5, PostgreSQL 18.7, Mac arm64, koneksi Unix socket tunggal. Worker normal tetap berjalan pada database berbeda di cluster yang sama. Semua target disposable dihapus setelah verifikasi.

Gunakan [benchmark writer](../../scripts/benchmark-sync-writer.ts) dengan argumen ukuran batch 1, 100, atau 500 dan pengulangan 3 untuk pengukuran baseline 10k. `DASE_BENCH_SAMPLE_SIZE` menerima hanya 10.000 (default), 100.000, 500.000, 1.200.000, atau 3.500.000. Konfigurasikan `MIGRATION_DATABASE_URL` dan `DASE_BENCH_DATABASE_URL` ke database disposable bernama tepat seperti di atas pada socket lokal. Contoh baseline:

```sh
createdb -h /tmp dompis_v3_test_dase_writer
bun --no-env-file packages/db/src/migrate.ts
bun --no-env-file scripts/benchmark-sync-writer.ts 500 3
dropdb -h /tmp dompis_v3_test_dase_writer
```

Harness mengukur writer aktual `writeNossaTicketBatch` dengan satu derived rule sintetis, tanpa HTTP, lookup wilayah, rollup worktree, atau traffic pengguna. Setiap pengulangan memakai key baru untuk insert lalu key yang sama untuk replay identik dan update ringkasan pada 10% row. Untuk ukuran 1, algoritma upsert sama, dipanggil sebagai satu transaksi per tiket. Ukuran 100 dan 500 memakai transaksi batch. Laporan berikut mengambil median tiga pengulangan untuk masing-masing statistik. Data per pengulangan tersedia di [CSV hasil](sync-writer-10k-measurements.csv).

| Batch | Tahap | Durasi 10k (s) | Tiket/s | p95 transaksi (ms) | p99 transaksi (ms) | CPU proses Bun (ms) |
|---:|---|---:|---:|---:|---:|---:|
| 1 | Insert | 6,81 | 1.469 | 1,02 | 1,34 | 2.020 |
| 1 | Replay | 5,14 | 1.946 | 0,67 | 0,89 | 1.397 |
| 1 | 10% berubah | 5,19 | 1.928 | 0,63 | 0,86 | 1.439 |
| 100 | Insert | 1,50 | 6.647 | 18,66 | 32,18 | 560 |
| 100 | Replay | 1,24 | 8.037 | 14,69 | 18,15 | 525 |
| 100 | 10% berubah | 1,29 | 7.757 | 14,44 | 15,05 | 561 |
| 500 | Insert | 1,14 | 8.800 | 63,24 | 64,20 | 402 |
| 500 | Replay | 0,99 | 10.094 | 54,46 | 63,39 | 323 |
| 500 | 10% berubah | 1,01 | 9.872 | 53,33 | 57,10 | 304 |

RSS proses Bun tersampel selama tahap sekitar 34–38 MiB untuk batch 1, 36–38 MiB untuk batch 100, dan 45–46 MiB untuk batch 500, dari median peak per tahap. Ini tidak mencakup PostgreSQL dan bukan puncak RAM seluruh sistem. p95/p99 batch 500 berasal dari hanya 20 transaksi per pengulangan, sehingga resolusi ekor terbatas. Durasi transaksi mencakup waktu di client dan database. Angka ini tidak mengisolasi waktu advisory lock.

Setiap grup ukuran memverifikasi **30.000 incident unik, 3.000 row versi 2, 30.000 status event awal**. Semua replay 10.000 row melaporkan nol perubahan tiket dan nol kenaikan revision. Penghitung run tetap ditulis. Pada batch 500, tahap campuran hanya memajukan revision 20 kali per 10.000 observasi, dibanding 100 pada batch 100 dan 1.000 pada batch 1.

**Keputusan sementara:** pertahankan 500 sebagai kandidat batch untuk pengujian berikutnya. Ia punya throughput insert sekitar 6× batch 1 dan 1,32× batch 100 pada eksperimen 10k. Batch 100 layak dibandingkan ketika latensi query pengguna atau lock wait lebih penting, karena p95 per transaksinya lebih pendek. Pengukuran 10k tidak mencakup WAL per tiket, I/O, lock wait, atau writer bersamaan dengan traffic pengguna. Angka WAL global cluster bersama sengaja tidak dipakai sebagai angka writer DASE. Benchmark writer skala 100k–3,5m di bawah mengisi sebagian celah volume, tetapi memakai satu pengulangan dan tidak mencakup pembacaan bersamaan.

### Writer kanonik pada volume sampai 3,5 juta

Harness menerima ukuran fixture terbatas melalui `DASE_BENCH_SAMPLE_SIZE` dan membangun hanya satu batch di memori. Setiap ukuran memakai DB disposable baru, schema dari migrasi checkout, satu koneksi writer, batch 500, dan satu pengulangan. Tiga tahap menjalankan insert, replay identik, lalu replay dengan 10% observasi berubah. Derivation sintetis tidak memetakan Workzone; benchmark tidak membuat rollup atau menjalankan query baca. Seluruh 12 tahap memverifikasi jumlah ticket unik, versi 2 setelah mixed, dan status event. Data rinci tersimpan di [CSV](sync-writer-scale-measurements.csv).

| Fixture | Insert (ticket/s) | Replay (ticket/s) | Mixed 10% (ticket/s) | p95 transaksi batch, rentang (ms) | Peak RSS Bun tersampel (MiB) | DB data dir maksimum yang diamati |
|---:|---:|---:|---:|---:|---:|---:|
| 100.000 | 11.726 | 11.228 | 10.869 | 46,0–47,7 | 41–48 | 295 MiB |
| 500.000 | 11.625 | 11.148 | 10.709 | 46,3–48,2 | 41–47 | 1,2 GiB |
| 1.200.000 | 11.560 | 11.065 | 10.657 | 45,1–48,7 | 42–49 | 2,8 GiB |
| 3.500.000 | 11.202 | 10.722 | 10.312 | 49,9–53,3 | 42–62 | sekitar 9,4 GiB |

Lingkungan: Bun 1.4.5 dan PostgreSQL 18.7 pada Mac arm64; klaster privat tanpa TCP, Unix socket port 55474, `max_wal_size=8GB`, `checkpoint_timeout=15min`, `checkpoint_completion_target=0.9`. Setiap DB baru dimigrasikan dan dihapus setelah run. Disk bebas terendah yang diamati 16 GiB; semua fixture/DB disposable dibersihkan dan klaster dihentikan. Data directory mencakup file PostgreSQL/WAL, bukan ukuran tabel saja.

Throughput writer pada eksperimen tunggal per ukuran berada di rentang 10.312–11.726 ticket/s. Ini menunjukkan jalur kanonik dan pengelolaan memori batch tetap berjalan pada fixture 3,5 juta dalam setup tersebut. Ini bukan proyeksi throughput produksi: tidak ada Workzone/rollup, HTTP, network upstream, writer lain, pembaca bersamaan, pengukuran WAL delta, I/O, CPU PostgreSQL/host, maupun pool wait. RSS adalah maksimum dari sampel periodik proses Bun, bukan puncak host. p95/p99 transaksi diukur atas ribuan batch tetapi setiap ukuran hanya satu run; variasi run-to-run belum diketahui. Hasil API baca di volume sama tetap gagal pada banyak route, jadi keberhasilan write-only ini tidak menutup performance gate aplikasi.

Reproduksi setiap ukuran pada DB kosong terpisah:

```sh
DASE_BENCH_SAMPLE_SIZE=3500000 bun --no-env-file scripts/benchmark-sync-writer.ts 500 1
```

Command memerlukan `DASE_BENCH_DATABASE_URL` dan DB `dompis_v3_test_dase_writer` yang sudah dimigrasikan. Harness menolak database non-disposable/nonlocal atau ticket table yang tidak kosong.

### Writer volume besar dengan pembaca database

Mode `DASE_BENCH_CONCURRENT_READ=true` menjalankan writer batch 500 dan satu koneksi reader bersamaan. Reader menghitung jumlah ticket per 32 Workzone dari `tickets`, mengambil daftar terbaru ≤51 ticket dari satu Workzone, lalu tidur 20 ms. Ini query langsung pada schema aktif; bukan endpoint API atau 20+ virtual users. Tiap ukuran memakai database disposable baru, konfigurasi PostgreSQL 18.7 privat yang sama seperti write-only, dan satu pengulangan. Tidak ada tabel rollup pada schema aktif; run pertama dengan guard lama ditolak sebelum menulis ticket. Guard lalu diperbaiki agar menerima hanya socket privat port 55473 tanpa TCP.

| Fixture | Tahap | Run | Writer (ticket/s), median [rentang] | p95 agregasi (ms), median [rentang] | p95 daftar (ms), median [rentang] | WAL delta klaster (MB), rentang |
|---:|---|---:|---:|---:|---:|---:|
| 100.000 | Insert | 1 | 11.557 | 33,9 | 11,8 | 140,2 |
| 100.000 | Replay | 1 | 11.321 | 43,9 | 19,7 | 5,7 |
| 100.000 | Mixed 10% | 1 | 10.984 | 40,6 | 20,4 | 14,6 |
| 500.000 | Insert | 4 | 11.389 [10.084–11.517] | 160,4 [52,8–164,5] | 79,9 [11,3–81,3] | 702,9–703,4 |
| 500.000 | Replay | 4 | 8.801 [8.268–8.884] | 176,2 [65,9–184,2] | 101,2 [13,4–113,2] | 29,5–30,3 |
| 500.000 | Mixed 10% | 4 | 8.014 [7.977–8.063] | 68,6 [68,1–69,3] | 22,8 [22,6–23,4] | 73,1–73,2 |

Seluruh tahap memverifikasi incident unik, status event, dan 32 Workzone. Data per-run tersedia di [CSV mixed reader](sync-writer-mixed-read-measurements.csv). Fixture 100k diuji sekali; fixture 500k diuji empat kali dengan DB baru pada tiap run. Pada 500k, median replay dan mixed turun dari 11.148/10.709 ticket/s write-only menjadi 8.801/8.014 dengan reader aktif. Variasi writer throughput: 10.084–11.517 insert/s, 8.268–8.884 replay/s, dan 7.977–8.063 mixed/s. Ini menunjukkan dampak baca pada setup ini, tetapi tidak mengisolasi penyebab dan tidak mewakili API atau banyak pengguna. p95 agregasi insert/replay 500k bervariasi lebar (52,8–164,5 ms dan 65,9–184,2 ms); cache/host membuat median saja tidak cukup. Mixed lebih stabil setelah data sudah ada (68,1–69,3 ms agregasi; 22,6–23,4 ms daftar). WAL adalah selisih LSN level cluster selama tahap, bukan atribusi WAL per ticket. Query agregasi reader memindai tabel; ia bukan eksekusi report API lengkap.

Kesimpulan tetap terbatas: fixture 500k memiliki n=4, tetapi uji ini menjalankan writer dan reader pada satu koneksi per sisi, bukan API acceptance. Perlu workload API/VU yang setara dan pembuktian CPU PostgreSQL/host, wait events, serta pool acquisition sebelum menyimpulkan kapasitas atau mengubah batch size. Volume 1.2M dan 3.5M belum diuji dengan reader. Tidak ada perubahan tabel, index, atau runtime aplikasi.

## Skema worktree, WAL dan pembacaan bersamaan

Klaster PostgreSQL 18.7 baru dengan TCP dinonaktifkan memakai socket privat port 55473. Migrasi 0000–0010 dari worktree. Dua koneksi, masing-masing satu untuk writer dan satu untuk loop pembaca. Fixture punya 32 Workzone, ticket open dibagi merata, dan trigger rollup aktif. Pembaca mengambil satu agregat rollup per Workzone dan daftar ≤51 ticket open pada salah satu Workzone, lalu menunggu 20 ms. Query ini mengukur lapisan PostgreSQL secara langsung. Tidak ada HTTP, autentikasi, atau skenario 20/80/200 VU. Batch 100 dan 500 masing-masing diuji tiga kali dengan 10.000 observasi per tahap dan database segar per ukuran. Jalankan pada klaster privat menggunakan `DASE_BENCH_CONCURRENT_READ=true` dan perintah benchmark di atas. Opsi ini memeriksa TCP dinonaktifkan, port 55473, dan tabel rollup tersedia.

Median tiga pengulangan. WAL adalah selisih posisi insert WAL klaster privat selama tahap, dalam byte desimal. Nilainya mencakup semua WAL klaster dalam interval tersebut. Angkanya bisa mencakup perawatan internal dan full page image. [CSV hasil per pengulangan](sync-writer-concurrent-10k-measurements.csv)

| Batch | Tahap | Tiket/s | p95 transaksi writer (ms) | WAL (MB) | Sampel per jenis query | p95 daftar (ms) | p95 rollup (ms) |
|---:|---|---:|---:|---:|---:|---:|---:|
| 100 | Insert | 2.457 | 51,87 | 19,07 | 191 | 0,709 | 0,410 |
| 100 | Replay | 2.249 | 48,61 | 0,58 | 209 | 0,729 | 0,318 |
| 100 | 10% berubah | 2.210 | 50,00 | 1,76 | 212 | 0,755 | 0,302 |
| 500 | Insert | 7.639 | 69,59 | 19,45 | 60 | 0,780 | 0,356 |
| 500 | Replay | 11.034 | 46,81 | 0,57 | 41 | 0,785 | 0,269 |
| 500 | 10% berubah | 10.453 | 50,44 | 1,76 | 41 | 1,230 | 0,395 |

Kedua ukuran memproses fixture yang sama, menghasilkan 30.000 ticket unik, 3.000 version=2, 30.000 event awal, dan nol selisih raw versus rollup per Workzone. Replay menghasilkan nol perubahan ticket/revision dengan WAL sekitar 0,57–0,58 MB per 10.000 observasi karena jalur pemeriksaan tetap mengambil lock dan menulis counter run. Angka tersebut agregat eksperimen. Ia tidak mengukur kontribusi masing-masing statement.

Batch 500 tetap kandidat default untuk uji berikutnya. Median insert 3,1× throughput batch 100 pada klaster ini dengan biaya WAL hampir sama. Daftar saat mixed naik dari p95 0,755 ms ke 1,230 ms, sementara waktu transaksi writer saat insert lebih panjang. Replay dan mixed berjalan lebih cepat dengan batch 500, sehingga jumlah sampel query lebih sedikit. Lock wait terpisah belum diukur. Perbedaan angka dengan benchmark sebelumnya mencakup perubahan skema, fixture Workzone, klaster, dan pembaca. Desain eksperimen ini tidak mengisolasi dampak trigger, satu pembaca, atau ukuran batch terhadap latensi API. Volume jutaan row, storage throughput dan konkurensi pengguna tetap perlu dibuktikan.

## API loopback dan ingestion nyata, 100 ribu tiket

API worktree dijalankan pada loopback port 39891 dengan pool 32. PostgreSQL memakai klaster privat dan migrasi 0000–0010. Setiap run menyiapkan 100.000 tiket sintetis, satu area yang mencakup semua tiket, 32 Workzone, satu sesi sintetis berizin global, dan rollup siap. User virtual membagi giliran merata pada enam route yang diuji, satu transaksi HTTP aktif per user dan target satu request per detik per user. Writer kanonik menulis lima tiket per 200 ms, sekitar 25/s. Api dan simulator berbagi satu host. Ini characterization 15 detik per tier dan bukan acceptance produksi.

Setelah verifikasi schema pada database disposable `dompis_v3_test_dase_api` dalam klaster privat port 55473, set `DASE_API_BENCH_DATABASE_URL` dan jalankan:

```sh
bun --no-env-file scripts/benchmark-sync-api-concurrent.ts /private/tmp/dompis-v3-rekap-optimization/apps/api/src/index.ts aligned
# Gunakan database disposable baru dan schema yang sama untuk varian berikut.
bun --no-env-file scripts/benchmark-sync-api-concurrent.ts /private/tmp/dompis-v3-rekap-optimization/apps/api/src/index.ts staggered
```

`aligned` memulai user hampir bersamaan. `staggered` menyebarnya selama detik pertama. Keduanya menggunakan API, autentikasi, scope area, dan writer aktif. Ini tidak mengulang workload Phase 6 terdahulu, yang mencampur scope lebih sempit dan bobot endpoint berbeda. Threshold p95 ditetapkan sebelum run mengikuti sasaran Phase 6. [CSV pengukuran](sync-api-concurrent-100k-measurements.csv)

| Pola | VU | HTTP / gagal | List p95 (ms) | Detail p95 (ms) | Overview p95 (ms) | Rekap p95 (ms) | Semesta p95 (ms) | WO HI p95 (ms) | Writer p95 (ms) | Hasil |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Serentak | 20 | 300 / 0 | 267 | 84 | 96 | 178 | 320 | 281 | 58,44 | PASS |
| Tersebar | 20 | 300 / 0 | 105 | 4 | 6 | 10 | 140 | 105 | 3,25 | PASS |
| Serentak | 80 | 1.191 / 0 | 1.073 | 676 | 806 | 979 | 1.770 | 1.389 | 21,79 | FAIL |
| Tersebar | 80 | 1.186 / 0 | 1.002 | 282 | 542 | 680 | 1.165 | 1.198 | 13,12 | FAIL |

Pada 80 VU, daftar melewati 350 ms dan WO HI melewati 1.000 ms pada kedua pola. Detail juga melewati 350 ms saat serentak. Total insert writer 375–380 per tier. Nol mismatch raw terhadap rollup per Workzone/lifecycle sesudah kedua run. Tier 200 dihentikan oleh aturan stop-on-fail. Status 200 VU **NOT TESTED** untuk eksperimen ini.

Pola awal request penting, tetapi daftar dan WO HI masih membutuhkan profiling. Jalankan pembanding endpoint secara terpisah, rekam waktu menunggu pool dan query DB serta rencana eksekusi pada scope area, lalu ulangi beban campuran. Data belum mengisolasi query lambat, antrean pool, atau kontensi CPU. Jangan mengubah batch writer, menambah indeks, atau menetapkan kapasitas deployment dari angka ini.

### Profil SQL saat 80 VU

Jalankan harness dalam klaster privat dengan `shared_preload_libraries=pg_stat_statements` dan `DASE_API_PROFILE=true`. Statistik di-reset sebelum tiap tier. Ini run profiling terpisah. Sebelum 80 VU, 20 lulus dengan 300/300 request dan 375 insert. Pada 80, profiling menghasilkan 1.040 request, satu error, dan 375 insert. Karena profiler dapat memengaruhi run, angka ini dipakai untuk atribusi kerja SQL, bukan untuk menggantikan angka acceptance tanpa profiler.

| Keluarga query, 80 VU | Calls | Akumulasi eksekusi (ms) | Mean (ms) | Buffer hit |
|---|---:|---:|---:|---:|
| Ticket priority page | 686 | 240.796 | 351,02 | 2.205.158 |
| Other ticket reads | 1.399 | 175.966 | 125,78 | 21.719.466 |
| Workzone rollup | 870 | 852 | 0,98 | 544.216 |
| Session lookup | 1.040 | 141 | 0,14 | 29.120 |
| Writer upsert | 75 | 90 | 1,20 | 16.617 |

Akumulasi eksekusi merupakan jumlah waktu query yang berjalan paralel, bukan durasi wall clock atau waktu CPU. Klasifikasi memakai bentuk statement terparametrisasi, tanpa menyimpan teks query. Query list dan WO HI berbagi `listTickets`; WO HI juga mengambil summary total. Keluarga query baca yang dominan menyentuh buffer cache, dengan zero shared reads pada sampel. Ini memprioritaskan perbaikan jumlah row dan kerja query sebelum tuning disk atau ukuran batch writer. Angka pg_stat_statements tidak mengukur pool wait.

Run auto_explain terpisah mengambil sampel 5%, minimum 20 ms, ANALYZE dengan timing per node dimatikan dan buffer diaktifkan. Contoh plan aktual untuk open priority page area menunjukkan `Limit → top-N heapsort → nested loops`. Indeks `tickets_open_scope_matrix` mengembalikan sekitar 2.205 row pada masing-masing 32 loop Workzone, sekitar 70.570 kandidat sebelum limit 51. Plan mengambil 2.642 shared buffer hits. Sampel query baca historis lain memakai `tickets_history_scope_date`, sekitar 2.466 row per Workzone pada 32 loop dan 73.553 hits pada node scan. Ini contoh plan aktual saat load, bukan estimasi dari struktur indeks saja.

### Kandidat SQL: batasi kandidat per Workzone

`scripts/dase/benchmark-priority-topn.ts` membandingkan ranking global terhadap `LATERAL` top 51 per Workzone dalam scope area yang sama, lalu mengambil top 51 global. Kedua sisi memakai urutan priority, reported_at menurun dengan NULL terakhir, lalu UUID menurun. Halaman kedua menerapkan keyset yang sama sebelum limit lokal. ID dan urutan setiap 51 baris diverifikasi pada setiap pengulangan. Semantik top-N terjaga untuk fixture ini karena baris di luar top N pada Workzone sendiri sudah didahului N baris dalam scope. Pembuktian operasional masih perlu mencakup semua filter, validasi scope, dan union closed-today.

Mode `DASE_PRIORITY_PLAN_ONLY=true` pada harness API memproses dataset tanpa memulai HTTP. Set `DASE_API_FIXTURE_ROWS=500000` untuk ukuran kedua. Median lima `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)` per varian:

| Fixture | Halaman | Global top-N (ms) | Top-N per Workzone (ms) | Buffer hit global / per Workzone |
|---|---|---:|---:|---:|
| 100.000 | Pertama | 18,768 | 0,785 | 2.556 / 1.675 |
| 500.000 | Pertama | 146,965 | 1,099 | 12.238 / 1.670 |
| 500.000 | Kedua, keyset | 185,895 | 1,211 | 12.237 / 1.718 |

Kandidat memakai indeks yang sudah ada. Pengukuran ini hanya mengambil key dan menjalankan komponen open. API harus mengambil detail kandidat, menggabungkan closed-today, dan menegakkan seluruh aturan scope. Biaya lateral meningkat dengan jumlah Workzone, sehingga hasil 32 Workzone belum mewakili global scope. Jangan menyamakan p95 API dengan angka plan SQL.

Pengulangan plan-only pada 100k ticket/Area/32 Workzone menjalankan lima `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)` per varian dan memverifikasi 51 ID pada tiap halaman. Median aktual kali ini: page 1 global 30,209 ms/2.556 hits vs LATERAL 1,027 ms/1.675 hits; page 2 global 34,559 ms/2.556 hits vs LATERAL 1,119 ms/1.725 hits. Angka berbeda dari pengukuran 100k sebelumnya (18,768→0,785 ms); keduanya pengukuran terpisah dan menunjukkan variasi baseline, bukan jaminan API. Plan masih key-only open, bukan query lengkap dengan filter dan authorization.

### Adapter API scratch: parity lulus, beban 80 VU belum memenuhi ambang

Prototipe opt-in diuji di salinan `/private/tmp/dompis-v3-dase-topn-api`, bukan checkout aplikasi aktif. Dataset sintetis 100k menggunakan 32 Workzone; pengguna sintetis hanya memiliki grant untuk Area tersebut. Shadow mode membandingkan query LATERAL dan baseline pada endpoint list untuk open, current, closed-today, bucket, status, dan Workzone, termasuk halaman cursor. Query ini tidak menyentuh API NOSSA.

Kesalahan parity awal berasal dari kandidat LATERAL yang belum menerapkan keyset cursor sebelum `LIMIT` per Workzone. Tahap proyeksi kandidat kemudian menerapkan cursor sehingga hanya satu dari 51 ID tersisa. Setelah predicate cursor yang sama diterapkan di tahap LATERAL, shadow parity lulus pada enam variasi filter, halaman pertama dan halaman cursor, serta current/open/closed-today union yang diuji harness. Tidak ada kebocoran akses pada Area grant fixture. Ini belum mencakup seluruh variasi hierarki dan scope.

Perbandingan load memakai fixture, route dan durasi yang sama; masing-masing run membuat ulang 100k ticket sintetis, 32 Workzone, dan 375 write selama tiap tier. Tidak ada API upstream yang dipanggil.

| Tier | Mode | Total request / error | List p95 | Overview p95 | Detail p95 | Rekap p95 | Semesta p95 | WO HI p95 | Hasil |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| 20 VU | Baseline | 300 / 0 | 189 ms | 95 ms | 69 ms | 137 ms | 244 ms | 207 ms | PASS |
| 20 VU | LATERAL | 300 / 0 | 126 ms | 94 ms | 66 ms | 114 ms | 222 ms | 135 ms | PASS |
| 80 VU | Baseline, run 1 | 1.155 / 0 | 1.294 ms | 928 ms | 815 ms | 1.137 ms | 1.882 ms | 1.440 ms | FAIL: list, detail, rekap, WO HI |
| 80 VU | Baseline, run 2 | 1.150 / 0 | 1.277 ms | 944 ms | 732 ms | 1.252 ms | 2.010 ms | 1.584 ms | FAIL: list, detail, rekap, semesta, WO HI |
| 80 VU | Baseline, run 3 | 1.137 / 0 | 1.451 ms | 867 ms | 753 ms | 1.373 ms | 1.949 ms | 1.821 ms | FAIL: list, detail, rekap, WO HI |
| 80 VU | LATERAL, run 1 | 1.200 / 0 | 476 ms | 366 ms | 336 ms | 422 ms | 647 ms | 503 ms | FAIL: list |
| 80 VU | LATERAL, run 2 | 1.200 / 0 | 561 ms | 442 ms | 325 ms | 416 ms | 750 ms | 594 ms | FAIL: list |
| 80 VU | LATERAL, run 3 | 1.200 / 0 | 712 ms | 558 ms | 490 ms | 591 ms | 853 ms | 714 ms | FAIL: list, detail |

Rata-rata dari tiga nilai p95 per mode (bukan p95 gabungan): baseline → LATERAL adalah list 1.341→583 ms, overview 913→456 ms, detail 767→384 ms, rekap 1.254→476 ms, semesta 1.947→750 ms, dan WO HI 1.615→604 ms. Penurunan rata-rata antar-run sekitar 50–63% per route. Semua tiga run kandidat masih gagal batas list 350 ms; satu run juga gagal detail. Tidak ada error HTTP pada enam run 80 VU. Benchmark memakai Mac lokal dan 100k rows, sehingga bukan klaim kapasitas produksi. Beban 200 VU sengaja tidak dijalankan karena tier 80 kandidat belum lulus.

Setelah seluruh run, database disposable `dompis_v3_test_dase_api` dihapus dan klaster privat dihentikan. Database aktif, migrasi, schema, index, dan worker aplikasi tidak disentuh. Perbaikan cursor hanya ada di scratch candidate; harness tier dapat dipilih melalui `DASE_API_VU_TIERS` untuk pengulangan terarah. Tiga run per mode kini lengkap untuk enam route. Berikutnya: benchmark scope lebih luas, cari biaya sisa list p95 sebelum mempertimbangkan 200 VU.

### Atribusi query kandidat dengan pg_stat_statements

Run profiling terpisah pada kandidat, 80 VU, 100k fixture, memakai cluster privat dengan `shared_preload_libraries=pg_stat_statements`. Pengukuran p95 dari run ini **tidak** dibandingkan dengan acceptance tanpa profiler: list p95 783 ms dan route lain juga melambat. Query statistics digunakan hanya untuk mencari keluarga biaya.

| Bentuk query | Calls | Mean per call |
|---|---:|---:|
| Agregasi Semesta dengan GROUPING | 199 | 382,15 ms |
| Agregasi harian per Workzone | 199 | 169,83 ms |
| Ranking LATERAL per Workzone | 399 | 107,03 ms |
| Query `getReportWorkzonePage` untuk mencocokkan tiket ke Workzone (Semesta/Rekap) | 399 | 104,47 ms |
| Proyeksi detail kandidat, dua bentuk | 399 per bentuk | 19,32 / 16,81 ms |

Sebagai agregat keluarga, `other_ticket_read` mencatat 1.598 calls, total 131.998 ms, mean 82,60 ms, dan 37.805.220 buffer hits; `ticket_priority_page` mencatat 1.596 calls, total 62.126 ms, mean 38,93 ms, dan 4.840.868 hits. Masing-masing query shape pada tabel merupakan subset family tersebut, sehingga hit tidak boleh dianggap metrik shape. Dua keluarga itu mencatat nol shared read; keluarga `other` mencatat satu. Ini mengarah pada biaya CPU/query work dan cache pressure, bukan bukti bottleneck disk. Bentuk `select workzone_id from tickets ... group by workzone_id` cocok dengan `getReportWorkzonePage` yang dipanggil dari `/reports/semesta` dan `/reports/rekap-workorder`; statistik tidak memisahkan route, sehingga mean 104,47 ms adalah campuran pemanggilan tersebut.

Prioritas investigasi berikutnya: pisahkan endpoint Semesta dari beban list untuk mengetahui pengaruh kontensi; ukur scope query sampai route; lalu uji apakah ranking dapat memakai set Workzone yang telah diotorisasi tanpa menghitung ulang ACL dan filter hierarki per tiket. Perubahan tersebut harus dibuktikan dengan parity dan test akses sebelum patch runtime. Profil saat ini belum membuktikan bahwa penghapusan predicate aman atau lebih cepat.

### Beban per-route dan kontensi Semesta

Untuk mengisolasi beban, `DASE_API_ROUTE_SET` memilih route benchmark dan `DASE_API_VU_TIERS` menerima 1–200 VU; default acceptance tetap 20/80/200 VU pada enam route. Setiap diagnostic run membuat ulang fixture 100k/32 Workzone dan menjalankan writer yang sama.

| Kandidat, 15 detik | VU | Request / error | Route p95 |
|---|---:|---:|---:|
| List saja | 14 | 210 / 0 | 128 ms |
| Semesta saja | 14 | 210 / 0 | 376 ms |
| Semua enam route, LATERAL | 80 | 1.200 / 0 per run | List 476 / 561 / 712 ms pada tiga run |
| Semua enam route, baseline | 80 | 1.137–1.155 / 0 per run | List 1.294 / 1.277 / 1.451 ms pada tiga run |
| LATERAL lima route tanpa Semesta, run 1 | 80 | 1.200 / 0 | List 330 ms; overview 278 ms; detail 164 ms; rekap 301 ms; WO HI 361 ms |
| LATERAL lima route tanpa Semesta, run 2 | 80 | 1.200 / 0 | List 336 ms; overview 246 ms; detail 172 ms; rekap 284 ms; WO HI 424 ms |
| LATERAL lima route tanpa Semesta, run 3 | 80 | 1.200 / 0 | List 369 ms; overview 247 ms; detail 164 ms; rekap 325 ms; WO HI 389 ms |
| Baseline lima route tanpa Semesta, run 1 | 80 | 1.155 / 4 | List 1.681 ms; overview 1.137 ms; detail 859 ms; rekap 1.596 ms; WO HI 1.884 ms |
| Baseline lima route tanpa Semesta, run 2 | 80 | 1.200 / 0 | List 850 ms; overview 693 ms; detail 670 ms; rekap 726 ms; WO HI 853 ms |
| Baseline lima route tanpa Semesta, run 3 | 80 | 1.200 / 0 | List 885 ms; overview 775 ms; detail 763 ms; rekap 745 ms; WO HI 891 ms |
| List saja (stress terkonsentrasi) | 80 | 1.198 / 0 | 1.306 ms |

Pada lima route tanpa Semesta, mean-of-run-p95 list adalah 345 ms dengan LATERAL (dua run di bawah 350 ms, satu sedikit di atas) dibanding 1.139 ms baseline (ketiga run gagal). Ini penurunan sekitar 70% pada fixture ini. Pada enam-route mix, mean list kandidat 583 ms dan baseline 1.341 ms (turun 57%); kandidat tetap gagal threshold di setiap run. Semesta-only 14 VU p95 376 ms dan query GROUPING mean 382 ms menunjukkan kerja Semesta cukup berat. Hasil ini mendukung Semesta sebagai kontributor kontensi, tetapi bukan penyebab tunggal: tanpa Semesta pun kandidat list sesekali meleset dari threshold. List-only 80 VU mengirim hampir enam kali request ke route itu daripada skenario campuran, jadi hasil 1.306 ms adalah stress berbeda, bukan pembanding p95 campuran.

Langkah berikut: lima dan enam route kini punya tiga run per mode. Ukur query list lengkap dengan `EXPLAIN (ANALYZE, BUFFERS)` pada scope lebih luas; kandidat saat ini tetap scratch. Bila pola Semesta berulang, evaluasi memisahkan summary dari tabel tren per Workzone. UI sudah meminta scope dan tanggal sebelum fetch, jadi jangan menambah filter redundan; opsi UX yang tersisa adalah menunda query tren sampai pengguna membuka tabel.

### Spike menunda breakdown Workzone Semesta

Untuk mengurangi kerja pada halaman awal, salinan eksperimen mengubah `/reports/semesta` agar hanya menghitung ringkasan dan tren jenis tiket. Daftar tren per Workzone sekarang dimuat lewat `/reports/semesta/workzones` setelah pengguna menekan tombol. Perubahan ini hanya berada di `/private/tmp/dompis-v3-dase-topn-api`; belum diterapkan ke aplikasi aktif.

Tiga pengulangan mixed workload memakai fixture yang sama (100k tiket/32 Workzone/Area grant), 80 VU, 15 detik, enam route standar, dan 375 write per run. Route Semesta tidak menghitung tren Workzone sebelum klik. Semua run mendapat 1.200 request, nol error HTTP, dan nol mismatch rollup.

| Run | List p95 | Overview p95 | Detail p95 | Rekap p95 | Semesta awal p95 | WO HI p95 | Hasil ambang |
|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 450 ms | 307 ms | 252 ms | 336 ms | 410 ms | 469 ms | FAIL: list |
| 2 | 406 ms | 359 ms | 248 ms | 352 ms | 430 ms | 407 ms | FAIL: list |
| 3 | 312 ms | 273 ms | 243 ms | 284 ms | 396 ms | 376 ms | PASS |

Mean dari p95 per run untuk Semesta awal 412 ms, sekitar 31% lebih rendah daripada 597 ms pada tiga run enam-route kandidat sebelum penundaan breakdown. List turun dari mean 411 ke 389 ms, tetapi tetap gagal pada dua dari tiga run. Variasi antar-run masih cukup besar untuk menahan kesimpulan bahwa keseluruhan API telah memenuhi target.

Pemeriksaan endpoint breakdown terpisah pada 80 VU menghasilkan 799 request, nol error HTTP, rollup mismatch 0, dan p95 2.077 ms dibanding threshold 2.000 ms. Beban ini membuat semua virtual users mengulang route breakdown; itu lebih berat daripada pola pengguna yang menekan tombol satu kali, tetapi menunjukkan biaya query masih ada dan endpoint tetap perlu dioptimalkan jika sering dibuka. Deferred loading memindahkan kerja mahal keluar dari tampilan awal; ia tidak menghilangkan kerja tersebut.

Prototype menampilkan keadaan belum dimuat dengan teks ajakan memuat, lalu memakai cursor yang sama untuk halaman selanjutnya. Strict API typecheck scratch lulus. Svelte check pada halaman scratch lulus tanpa `+layout.svelte`; full typecheck scratch masih terhambat resolusi generated `./$types` di layout pada environment worktree terisolasi. Typecheck web pada checkout aktif lulus, tetapi bukan verifikasi file scratch. Implementasi frontend production belum berubah.

**Keputusan:** pertahankan pola deferred breakdown sebagai opsi UX yang menjanjikan untuk diuji lebih lanjut setelah parity, UX, serta scope/access tests lengkap; jangan roll out sekarang. Prioritas performa tetap list p95 80 VU yang belum stabil di bawah 350 ms dan query breakdown yang melewati 2 detik pada diagnostic load. Tidak ada request ke API live.

### Reuse scope Workzone untuk populasi current

Diagnosis pada candidate LATERAL menunjukkan dua pemilihan scope Workzone identik dijalankan untuk `current`: satu sebelum query open dan satu lagi sebelum query closed-today. Prototype scratch sekarang menghitung himpunan authorized Workzone sekali dan memakainya untuk keduanya. Candidate tetap melakukan authorization dan hierarchy predicate ulang pada proyeksi akhir tiap ticket; daftar ID Workzone hanya membatasi pencarian kandidat.

Shadow parity pada enam kombinasi population/filter serta cursor masih lulus untuk Area grant fixture, rollup mismatch 0. Tiga mixed run 80 VU pada fixture 100k/32 Workzone memberi 1.200 request/0 error setiap run dan semua route memenuhi threshold:

| Run | List | Overview | Detail | Rekap | Semesta | WO HI | Writer p95 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 338 ms | 272 ms | 251 ms | 285 ms | 368 ms | 364 ms | 8,0 ms |
| 2 | 300 ms | 281 ms | 239 ms | 313 ms | 353 ms | 314 ms | 7,8 ms |
| 3 | 346 ms | 295 ms | 242 ms | 272 ms | 382 ms | 328 ms | 8,4 ms |

Mean dari p95 per run untuk list 328 ms; ketiganya di bawah 350 ms. Dibanding spike deferred sebelumnya (450/406/312 ms), pengulangan baru lebih konsisten, tetapi perbandingan tiga run kecil ini bukan bukti jaminan kapasitas. Hasil ini mendukung hipotesis bahwa menghilangkan satu query scope serial membantu API; belum ada profiling statement khusus yang mengisolasi besarnya penghematan.

Satu run 200 VU memberi 2.985 request/0 error dan rollup mismatch 0, namun gagal threshold: list 1.170 ms, detail 748 ms, Rekap 1.310 ms, dan WO HI 1.711 ms. Overview 984 ms serta Semesta 980 ms lolos threshold masing-masing. Stop-on-fail mencegah run tambahan. Kandidat belum memenuhi kapasitas 200 VU pada host dan fixture ini.

Perubahan query tetap hanya di scratch candidate. Tiga run 80 VU memakai satu Area grant; global grant, Region/Branch/Service Area/Workzone grant, hierarchy inactive, serta mixed multi-area belum dibuktikan. Jangan salin perubahan ke runtime sebelum parity dan isolation check tersebut selesai.

Follow-up authorization fixture kini menjalankan `listTickets` dalam shadow mode untuk Area, Region, Branch, Service Area, Workzone, no-grant, explicit global, dan area hierarchy yang dinonaktifkan. Expected Workzone set cocok dan query kandidat sama dengan baseline pada semua kasus fixture (23 assertions); test memakai transaction rollback dan bukan data aplikasi. Satu run 20 VU pada enam route mendapat 300 request/0 error, rollup mismatch 0, dan p95 84 ms list, 62 ms overview, 46 ms detail, 86 ms Rekap, 127 ms Semesta, 92 ms WO HI. Ini satu characterization run, bukan repetisi tiga kali.

Pengulangan 20 VU berikutnya melengkapi n=3 pada enam route; tiap run mendapat 300 request/0 error/rollup mismatch 0 dan semua threshold lulus. List p95 84/76/78 ms, overview 60/56/62 ms, detail 47/45/54 ms, Rekap 83/75/79 ms, Semesta 135/119/121 ms, WO HI 92/77/83 ms. Hasil low-load candidate stabil pada fixture ini.

Dengan demikian, sementara ini ada bukti scoped Area pada 20 VU n=3 dan 80 VU n=3 serta coverage grant level pada fixture kecil. Belum ada benchmark full-mix terpisah untuk tiap grant, multi-Area/global volume, atau hierarchy inactive pada 100k rows.

### Pool-size diagnostic pada 200 VU

Karena tier 200 VU gagal pada pool 32, satu run per variasi membandingkan pool API 16 dan 64 pada fixture 100k yang sama. Pengujian ini mengubah pool hanya pada process scratch; bukan rekomendasi konfigurasi production.

| Pool max | Request / error | List p95 | Overview p95 | Detail p95 | Rekap p95 | Semesta p95 | WO HI p95 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 16 | 2.970 / 5 | 1.279 ms | 1.040 ms | 963 ms | 1.375 ms | 1.074 ms | 1.560 ms |
| 32 | 2.985 / 0 | 1.170 ms | 984 ms | 748 ms | 1.310 ms | 980 ms | 1.711 ms |
| 64 | 2.079 / 59 | 2.508 ms | 1.847 ms | 1.353 ms | 3.000 ms | 1.507 ms | 3.000 ms |

Seluruh variasi gagal setidaknya satu threshold. **Invalidated as a pool comparison:** the API client at the tested source hard-coded `max: 4` and did not consume the pool value passed by the harness. These runs cannot support conclusions about pool 16/32/64; see the correction above.

### Perbandingan HTTP pada fixture 500 ribu

Satu run kandidat dan satu run baseline memakai 500.000 ticket sintetis/32 Workzone, Area grant, pool 32, 80 VU, enam route, writer 375 row, dan durasi 15 detik. Pembuatan fixture lambat karena seluruh row melewati trigger rollup; data cluster disposable memakan sekitar 1,1 GB pada run tersebut.

| Mode | Total request / error | List p95 | Overview p95 | Detail p95 | Rekap p95 | Semesta p95 | WO HI p95 | Rollup mismatch |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| LATERAL + shared scope | 1.017 / 6 | 1.876 ms | 1.302 ms | 1.462 ms | 1.725 ms | 2.741 ms | 1.849 ms | 0 |
| Baseline query | 476 / 325 | 3.006 ms | 3.011 ms | 3.002 ms | 3.011 ms | 3.001 ms | 3.002 ms | 0 |

LATERAL meningkatkan throughput dan p95 relatif terhadap baseline pada uji tunggal ini, tetapi tetap gagal threshold semua route dan memiliki enam error. Baseline mencapai timeout sekitar tiga detik pada banyak request. Pada pembandingan 500k terdahulu itu tidak ada CPU/RSS/pool-wait telemetry atau pengujian disk alternatif. Saat laporan tersebut ditulis volume 1,2 juta dan 3,5 juta belum dijalankan; hasil run volume itu dicatat pada bagian instrumentasi terbaru. Jangan menganggap perubahan relatif sebagai acceptance.

### Instrumentasi resource untuk benchmark API

Harness `scripts/benchmark-sync-api-concurrent.ts` kini menjalankan API scratch melalui `scripts/dase/api-resource-runner.ts`. Runner mengambil delta `process.cpuUsage()` per detik dan RSS dari `process.memoryUsage()`; harness menggabungkannya dengan sampel `pg_stat_activity` untuk jumlah backend aktif dan backend aktif yang sedang menunggu database. Ringkasan melaporkan p95/maksimum CPU sampel, maksimum RSS, maksimum sesi aktif, serta jumlah dan maksimum sampel yang melihat backend menunggu.

Verifikasi wrapper sintetis pada 2026-12-04 menghasilkan dua sampel CPU/RSS dan keluar normal. Unit parser/summary lulus 2 test/5 assertion dan strict TypeScript harness lulus. Sebelum run workload yang dirangkum berikutnya, instrumentasi belum digunakan pada load API. Sampel `pg_stat_activity` bukan waktu antre pool Bun; diagnosis pool wait masih membutuhkan metrik dari pool atau instrumentasi query acquisition. Sampling database menambah query periodik dan dapat sedikit memengaruhi run, jadi bandingkan hanya antar-run yang menggunakan cara sampling yang sama. CPU adalah persentase satu core dan dapat melewati 100% bila proses memakai beberapa core.

#### Run instrumentasi pertama

Semua angka berikut berasal dari satu run per tier, Area grant, pool API 32, fixture bersih, enam route, writer sekitar 25/s, durasi 15 detik, dan API candidate scratch. Metrik CPU adalah proses API saja; sampel database mengecualikan koneksi sampler sendiri.

| Fixture / VU | Request / error | P95 route (ms): list / overview / detail / Rekap / Semesta / WO HI | CPU proses p95/max | RSS max | Backend aktif max | Sampel dengan backend menunggu / max |
|---|---:|---|---:|---:|---:|---:|
| 100k / 20 | 300 / 0 | 78 / 60 / 45 / 80 / 128 / 85 | 76,76% | 51,9 MiB | 12 | 7/14 / 4 |
| 100k / 200 | 3.000 / 0 | 1.013 / 866 / 735 / 988 / 937 / 1.048 | 104,33% | 93,6 MiB | 22 | 8/14 / 7 |
| 500k / 80 | 1.016 / 11 | 1.695 / 1.617 / 1.255 / 1.740 / 2.972 / 1.955 | 47,04% | 56,6 MiB | 32 | 1/14 / 1 |
| 1.2M / 80 | 564 / 343 | 3.002 / 3.002 / 3.002 / 3.002 / 3.002 / 3.002 | 43,24% | 56,2 MiB | 32 | 14/14 / 18 |
| 3.5M / 20 | 189 / 70 | 3.003 / 3.002 / 40 / 3.002 / 3.003 / 3.003 | 29,81% | 52,7 MiB | 30 | 14/14 / 22 |

Run 20 VU/100k memenuhi threshold seluruh route; run 200 VU/100k gagal pada list, detail, dan WO HI; run 500k gagal semua route dengan 11 error (Rekap 1, Semesta 8, WO HI 2); 1.2M/80 VU sebagian besar timeout; 3.5M/20 VU mencatat 70 error, dengan lima route timeout sementara detail tetap cepat. Semua run menghasilkan nol mismatch rollup. Pada 1.2M, backend aktif maksimum 32 pada pool 32 dan waiting sessions mencapai 18; pada 3.5M waiting sessions mencapai 22. Ini menunjukkan tekanan serius pada layer database dalam sampel, tetapi bukan pengukuran waktu antre pool dan tidak membuktikan akar tunggal. Sampel `wait_event_type` hanya dihitung, belum dikelompokkan menurut jenis. CPU proses API yang lebih rendah pada 1.2M/3.5M ketika latency buruk tidak membuktikan CPU host rendah atau mengisolasi CPU/I/O PostgreSQL; CPU proses PostgreSQL dan CPU host tidak dicatat.

Run 500k diverifikasi 500.375 tiket/32 Workzone dengan nol mismatch rollup; run 1.2M menghasilkan 1.200.375 tiket. Run 3.5M memakai klaster disposable yang dikonfigurasi `max_wal_size=8GB`, `checkpoint_timeout=15min`, dan `checkpoint_completion_target=0.9`; konfigurasi itu hanya mengurangi frekuensi checkpoint setelah log run awal memperingatkan checkpoint terlalu rapat. Run tersebut menghasilkan 3.500.375 tiket/32 Workzone/64 rollup groups dengan nol mismatch. Konfigurasi 3.5M berbeda dari run 1.2M sehingga angka keduanya bukan perbandingan setara. [Panduan PostgreSQL 18 menjelaskan bahwa menaikkan `max_wal_size` sementara dapat mempercepat bulk load](https://www.postgresql.org/docs/18/populate.html), dan checkpoint berulang akibat WAL menunjukkan ukuran itu mungkin perlu dinaikkan ([WAL configuration](https://www.postgresql.org/docs/18/wal-configuration.html)). Database disposable dihapus, server dihentikan, dan data directory temporary dibersihkan sesudah run. Tidak ada data aplikasi atau upstream disentuh. Hasil satu run per tier merupakan diagnosis awal; perlu pengulangan dan pengukuran jenis wait/pool acquisition sebelum menetapkan penyebab atau konfigurasi.

#### API dan ingestion bersamaan pada fixture 500k — tiga run

Untuk menutup gap workload API+writer sebelumnya, benchmark `scripts/benchmark-sync-api-concurrent.ts` dijalankan terhadap tiga database PostgreSQL disposable yang masing-masing baru dimigrasikan dan diisi 500.000 tiket sintetis/32 Workzone. Setiap run memakai Area grant, enam route standar, pool API 32, 20 VU selama 15 detik, dan writer 375 tiket sintetis. Tidak ada request provider/upstream; proses API scratch dan database berada di cluster socket-only sementara. Ketiga run memiliki konfigurasi yang sama.

| Run | Request / HTTP error | Writer row / p95 batch | List p95 | Overview p95 | Detail p95 | Rekap p95 | Semesta p95 | WO HI p95 | API CPU p95 / RSS max | Backend aktif max / sesi menunggu max | Rollup mismatch |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 260 / 0 | 375 / 61,44 ms | 1.610 ms | 71 ms | 53 ms | 82 ms | 2.271 ms | 1.645 ms | 15,51% / 50,5 MiB | 20 / 1 | 0 |
| 2 | 261 / 0 | 375 / 57,30 ms | 1.486 ms | 89 ms | 58 ms | 132 ms | 2.231 ms | 1.502 ms | 15,23% / 51,9 MiB | 20 / 1 | 0 |
| 3 | 255 / 0 | 375 / 54,12 ms | 1.523 ms | 68 ms | 66 ms | 123 ms | 2.459 ms | 1.555 ms | 14,89% / 56,7 MiB | 19 / 2 | 0 |

Mean dari p95 per run: List 1.540 ms, Overview 76 ms, Detail 59 ms, Rekap 112 ms, Semesta 2.320 ms, dan WO HI 1.567 ms. Semua tiga run gagal threshold List 350 ms, Semesta 2.000 ms, serta WO HI 1.000 ms; route lain lolos. Tidak ada HTTP error, writer menyelesaikan seluruh 375 row, dan mismatch rollup tetap nol. Pola kegagalan route yang sama pada tiga database segar membuat hasil ini lebih kuat daripada satu run, tetapi masih hanya satu workload 20 VU dan satu host development.

API CPU dan RSS yang terukur rendah tidak membuktikan database atau host tidak sibuk: CPU PostgreSQL/host, storage I/O, waktu antre koneksi pool, serta jenis `wait_event` tidak dicatat. Sampel sesi database tidak menggantikan pengukuran tersebut. Karena 20 VU sudah gagal, harness berhenti sesuai stop-on-fail; 80/200 VU tidak dijalankan. Langkah berikutnya adalah mengoptimalkan tiga route yang gagal, melengkapi instrumentasi resource, lalu mengulang workload identik sebelum menaikkan concurrency. Ini bukan bukti kesiapan production maupun kapasitas maksimum.

#### Temuan penelusuran struktur query kandidat

Review source API candidate Phase 6 (bukan profiling query plan) menemukan:

- `/reports/detail-wo-hi` memanggil `listTickets(...)`, menunggu hasilnya, kemudian memanggil `getTicketOverview(...)` dengan population dan scope yang sama untuk mengirim `total`. Kedua pembacaan tersebut berurutan. Artinya request mengerjakan halaman ticket dan agregat populasi secara terpisah; ini peluang investigasi pengurangan kerja atau overlap aman, bukan bukti bahwa hitungan total sendirian menyebabkan p95 1,50–1,64 detik.
- `/reports/semesta` memulai summary/type trends dan pemilihan halaman Workzone dengan `Promise.all`, kemudian menunggu `getSemestaWorkzoneTrends(...)`. Jadi ada dua tahap query, dengan query trend sesudah dua pekerjaan awal selesai. P95 route 2,23–2,46 detik belum dipecah menjadi durasi tiap fungsi.
- `listTickets` untuk population `current` meminta halaman open dan closed-today bersamaan, masing-masing `limit + 1`, lalu menggabungkan dan mengurutkan hasil di proses API. Pola ini disengaja agar partial index open dapat dipakai, namun biaya actual dan rencana kedua query perlu diukur pada scope benchmark.

Profil disposable 500k kemudian memberi timing statistik per bentuk query untuk Semesta; query summary, tren per Workzone, dan pemilihan Workzone masing-masing terukur. Karena semua itu diambil dari satu profil API+writer 20 VU, bukan plan node per statement, atribusi telah menyempit tetapi belum menjelaskan mengapa benchmark 500k terdahulu gagal dan pengulangan pada fingerprint kandidat saat ini lulus. Rincian dan batas bukti dicatat pada bagian pengulangan matched workload di bawah. Jangan menganggapnya sebagai akar universal atau mengubah index tanpa plan yang sesuai.

#### Pengulangan matched workload 500k pada snapshot kandidat berikutnya

Tiga run sebelumnya yang dicatat pada bagian instrumentasi pertama menunjukkan p95 tinggi dan gagal pada 20 VU. Untuk memeriksa perbedaan itu, workload dibuat ulang pada snapshot kandidat Phase 6 yang sekarang tersedia di worktree, pada cluster socket-only fresh dengan `shared_buffers=128MB`, enam route, Area grant, API pool 32, 500.000 ticket sintetis/32 Workzone, writer 375 row/tier, dan 15 detik per tier. Database di-drop/dibuat ulang di antara setiap pengulangan; source tidak diubah di antara run. Fingerprint checkout dan file yang diuji dicatat di Handover.

Tiga run unprofiled menghasilkan hasil berikut:

| Run | Request / error | Writer p95 | List | Overview | Detail | Rekap | Semesta | WO HI | CPU API p95 | RSS max | Backend aktif max / waiting max | Rollup mismatch |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 300 / 0 | 20,05 ms | 222 ms | 107 ms | 107 ms | 129 ms | 266 ms | 239 ms | 22,67% | 48,8 MiB | 15 / 1 | 0 |
| 2 | 300 / 0 | 34,33 ms | 190 ms | 122 ms | 52 ms | 149 ms | 238 ms | 194 ms | 23,04% | 46,5 MiB | 14 / 0 | 0 |
| 3 | 300 / 0 | 19,94 ms | 213 ms | 112 ms | 63 ms | 118 ms | 262 ms | 225 ms | 22,73% | 51,7 MiB | 12 / 0 | 0 |

Semua route lulus threshold di ketiga run. Mean dari p95 per-run adalah List 208 ms, Overview 113 ms, Detail 74 ms, Rekap 132 ms, Semesta 255 ms, dan WO HI 220 ms. Ini membuktikan snapshot kandidat dan konfigurasi ini dapat memenuhi acceptance 20 VU pada fixture 500k, tetapi tidak menghapus hasil gagal yang lebih lama: fingerprint source/config dan status warm-cache dari seri lama tidak tersimpan, sehingga selisih penyebab belum ditemukan. Run memakai cluster yang sama dengan database fresh berturut-turut, bukan cold-cache host independen.

Satu rangkaian profiler dan satu rangkaian kontrol unprofiled, masing-masing tiga run, juga lulus pada enam route. Profiling statistics tidak dipakai sebagai acceptance latency. Sweep berikutnya pada DB disposable yang sama untuk fixture 500k menguji 20 lalu 80 VU: tier 20 lulus (List 227 ms, Overview 114 ms, Detail 72 ms, Rekap 131 ms, Semesta 264 ms, WO HI 212 ms); tier 80 menerima 1.200 request tanpa HTTP error, tetapi List 946 ms dan Detail 594 ms melampaui target 350 ms. Overview 858 ms, Rekap 898 ms, Semesta 1.118 ms, dan WO HI 935 ms lulus target. Mismatch rollup 0. Stop-on-fail menghentikan sweep sehingga 200 VU tidak dijalankan.

Pada satu mixed profile 20 VU, `pg_stat_statements` mencatat: Semesta summary/type aggregation 49 calls, mean 105,5 ms, 3.607.127 shared-buffer hits; tren per Workzone 49 calls, mean 52,7 ms, 34.465 hits; `getReportWorkzonePage` shape 49 calls, mean 15,0 ms, 42.818 hits. Semesta memiliki p95 262 ms pada run ini. Query List/WO HI priority page tercatat 99 calls, mean 123,9 ms, 254.344 hits. Tidak ada shared-buffer reads pada empat query shape tersebut. Writer upsert mean 1,4 ms/call. Ini statistik satu run saja dan menambah query-family attribution, bukan per-node `EXPLAIN ANALYZE`; zero shared reads tidak meniadakan CPU, lock, cache churn, atau OS I/O pada run lain.

Diagnostic route-only pada fixture dan writer yang sama: List p95 346 ms; WO HI 316 ms; Semesta 645 ms. Statistik query pada run Semesta-only (300 request ke Semesta) memberi mean summary 261 ms, trend Workzone 173 ms, dan Workzone matching 89 ms. Karena route-only memiliki enam kali request route daripada mixed 20 VU, angka ini menunjukkan biaya naik ketika route yang sama menerima rate lebih tinggi; ia bukan pembanding satu-ke-satu bagi mixed mix.

Perbedaan hasil lama dan baru wajib dipertahankan sebagai unresolved reproducibility discrepancy. Sebelum menyatakan performa stabil atau menaikkan kapasitas lebih jauh, cocokkan source fingerprint lama (tidak tersedia), konfigurasi cluster, cold/warm cache dan fixture. Pada snapshot saat ini, 80 VU tetap gagal List/Detail; query optimization dan instrumentasi DB/host masih diperlukan.

#### Atribusi query diagnostik pada 80 VU

Satu run `pg_stat_statements` pada snapshot/fixture 500k mengirim 1.154 request/0 HTTP error dan 375 writer row. P95 profiled: List 1.300 ms, Overview 822 ms, Detail 632 ms, Rekap 1.053 ms, Semesta 1.886 ms, WO HI 1.508 ms. Perbandingan dengan acceptance unprofiled tidak setara karena profiling menambah overhead; gunakan statistik statement untuk menunjukkan shape dominan, bukan sebagai nilai lulus/gagal.

| Bentuk query teridentifikasi dari fingerprint | Calls | Mean elapsed SQL | Total elapsed | Shared-buffer hits / reads |
|---|---:|---:|---:|---:|
| Ticket priority page (`listTickets`, open/closed branches) | 383 | 601,8 ms | 230.493 ms | 983.848 / 0 |
| Semesta summary dan tren jenis | 194 | 514,0 ms | 99.714 ms | 14.281.369 / 0 |
| Semesta tren harian per Workzone | 194 | 373,3 ms | 72.422 ms | 11.179.909 / 0 |
| Pemilihan Workzone dari populasi ticket | 194 | 171,0 ms | 33.169 ms | 14.279.669 / 0 |

Query priority page 383 kali konsisten dengan dua cabang per request List dan WO HI. Atribusi exact antara List dan WO HI tidak dapat dipisahkan oleh `pg_stat_statements` karena keduanya menggunakan SQL shape `listTickets` yang sama; count tersebut menggabungkan kedua route. Semua query tersebut mengalami elapsed yang jauh lebih tinggi dibanding mixed 20 VU profile (priority page 123,9 ms mean; Semesta shapes 105,5/52,7/15,0 ms). Profil mencatat maksimum 32 backend aktif (pool max 32), 11 dari 14 sampel mendeteksi setidaknya satu sesi dengan `wait_event_type`, maksimum 3 sesi menunggu. Ini menunjukkan pool/DB berada di bawah tekanan saat 80 VU, tetapi belum mengidentifikasi apakah dominan lock, CPU scheduling, memory/cache, atau pool acquisition. Shared-buffer reads nol pada fingerprints utama sehingga tidak ada bukti physical read dari buffer pool pada sampel itu.

#### Cakupan Area dengan 393 Workzone

Pemetaan lokal read-only menemukan satu Area dengan 393 Workzone aktif. Karena batas kandidat LATERAL sebelumnya hanya menangani hingga 64 Workzone, benchmark diperluas dengan `DASE_API_FIXTURE_WORKZONES` (default 32, maksimum 512) dan kandidat scratch dinaikkan ke batas 512. Pada fixture sintetis 100k/393, shadow parity untuk enam variasi filter dan cursor lulus; rollup mismatch 0. Uji parity harus dijalankan tanpa writer bersamaan: shadow membandingkan dua query pada snapshot terpisah, sehingga mutasi di antaranya dapat menghasilkan mismatch semu dan respons gagal.

Uji kandidat API+writer terpisah memakai mode kandidat saja, Area grant, enam route, 375 ticket writer, 15 detik per tier, pool 32:

| VU | Request / error | List p95 | Overview p95 | Detail p95 | Rekap p95 | Semesta p95 | WO HI p95 | Rollup mismatch |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 20 | 300 / 0 | 143 ms | 63 ms | 51 ms | 110 ms | 191 ms | 138 ms | 0 |
| 80 | 1.077 / 54 | 2.358 ms | 1.813 ms | 475 ms | 2.570 ms | 3.001 ms | 1.922 ms | 0 |

Tier 20 lulus semua ambang. Tier 80 gagal beberapa ambang dan mengalami 54 error; Semesta sendiri 39 error. CPU proses API p95 tercatat 30,76%, RSS maksimum 105,6 MiB, backend aktif maksimum 26 dan maksimum 16 sesi menunggu pada sampel. Sampel ini menandakan tekanan concurrency di database, tetapi tidak mengisolasi akar tunggal; CPU host/PostgreSQL, disk I/O, wait-event classes dan waktu antre pool tidak diukur. Karena 80 VU pada fixture 100k/393 gagal, tier 500k/393 dan 200 VU dihentikan sesuai stop-on-fail. Kandidat tetap scratch, belum diuji pada global grant atau setiap level hierarki.

#### Prototype filter hierarchy Semesta dan pool

Pada kandidat Phase 6 scratch, query Semesta menggabungkan tiket dengan seluruh tabel hierarchy dan authorization, tetapi `buildTicketPredicates` juga membuat subquery kedua untuk menyaring daftar Workzone scope. Prototype mengubah filter Area/Region/Branch/Service Area/Workzone menjadi predicate langsung pada join hierarchy yang sudah ada, tanpa menghapus pemeriksaan grant dan status aktif. Unit shape test memastikan tidak ada subquery `scope_wz`; API oracle membandingkan total/lifecycle/KPI dengan aggregate SQL terpisah. Pada fixture 100k/393, oracle parity lulus dan rollup mismatch 0.

Tiga run route-only Semesta, 20 VU/15 detik, pool 32, writer 375, API `DASE_API_PROFILE=true`, dibandingkan pada DB fresh di satu cluster `pg_stat_statements`:

| Variant | P95 Semesta per run (ms) | Median p95 | SQL mean per run (ms) | Median shared hits/call | HTTP errors |
|---|---|---:|---|---:|---:|
| `workzone_set` | 2.258 / 2.770 / 2.749 | 2.749 | 1.169 / 1.275 / 1.254 | 394.710 | 0 |
| Direct joined hierarchy | 1.971 / 1.828 / 1.939 | 1.939 | 1.098 / 1.050 / 1.080 | 244.891 | 0 |

Perbandingan median menunjukkan p95 route sekitar 29,5% lebih rendah, mean SQL sekitar 13,9% lebih rendah, dan buffer hits per query turun sekitar 38%. Ini satu rangkaian profiling sequential pada cluster yang sama, bukan cold-cache host independen; hasil baseline pertama lebih cepat dari dua baseline berikutnya, sehingga varians/cache tetap berpengaruh. Ketiga prototype run berada di bawah threshold 2.000 ms, tetapi dua hanya memiliki margin 61–172 ms. Perubahan masih scratch dan tidak diterapkan pada runtime DOMPIS V3.

Pada mixed workload tanpa profiler, fixture 100k/393, kandidat query LATERAL + direct filter menjalankan 20 VU 300 request/0 error dengan semua route lulus; 80 VU menghasilkan 1.161 request/7 error, p95 List/Overview/Detail/Rekap/Semesta/WO HI 485/913/807/1.315/2.338/1.342 ms, mismatch rollup 0. Ini membaik dari kandidat LATERAL tanpa direct filter pada cluster dan fixture yang sama (1.101 request/16 error; p95 1.881/1.563/498/1.877/3.001/1.564 ms), namun tetap gagal 80 VU.

Pool sweep historis pada workload 80 VU/direct filter semula dilaporkan pool 16/32/48. **Invalidated as a pool comparison:** the tested client had a fixed pool max of 4, so requested values were not applied. Do not use its pool ranking; see the verified 2026-12-08 experiment below.

Kesimpulan operasional: bottleneck 80 VU bukan writer trigger (writer query mean sekitar 1 ms/call), melainkan query read yang mengulang ranking/aggregate pada concurrent load. Prioritas kerja berikutnya adalah mengurangi jumlah scan atau mempersempit kandidat dan membuktikan dengan EXPLAIN/query-plan pada workload yang sama; ukur CPU PostgreSQL/host dan instrumentasikan pool acquisition sebelum menyebut CPU atau pool sebagai akar tunggal. Jangan menambahkan index baru sebelum plan menunjukkan scan path yang harus diperbaiki.

## Verified API pool configuration and 80-VU screening — 2026-12-08

Source review found that the API client always used Bun SQL `max: 4` while `benchmark-sync-api-concurrent.ts` forwarded a `DATABASE_POOL_MAX` value that the client ignored. Bun's current SQL documentation defines `max` as the maximum number of pooled connections. The API now reads a bounded optional `DATABASE_POOL_MAX` (1–64), default 4; the benchmark preflights only selected routes, allowing the List/Detail route set on the current API. No production default was increased.

Screening used identical fresh migrated disposable databases, 100,000 synthetic tickets, 393 Workzones, Area grant, 80 VU, aligned pacing, 15 seconds, List and Detail routes, and a 375-row writer. Each DB was dropped after checking that the fixture contained 100,375 tickets and one run (no residue after drop); rollup mismatch was zero. Actual maximum backend sessions observed were 4, 16, 29, and 37 for requested pools 4, 16, 32, and 48 respectively, confirming the setting took effect. Resource sampling measured the API process and `pg_stat_activity`, not PostgreSQL/host CPU or disk I/O.

| Pool max | Requests / errors | List p95 (ms) | Detail p95 (ms) | API CPU p95 | RSS max (MiB) | DB active max | DB waiting max | Writer p95 (ms) | Threshold |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 4 | 811 / 1 | 2,591 | 2,456 | 24.60% | 81.5 | 4 | 0 | 44.4 | FAIL |
| 16 screen | 1,200 / 0 | 921 | 830 | 26.14% | 46.5 | 16 | 1 | 23.4 | FAIL |
| 32 | 1,200 / 0 | 882 | 811 | 25.95% | 52.1 | 29 | 0 | 110.1 | FAIL |
| 48 | 1,199 / 0 | 1,450 | 851 | 25.38% | 66.4 | 37 | 3 | 8.0 | FAIL |

Pool 16 was then repeated three times under the same screening protocol: 1,200/0 each; List p95 874/930/912 ms; Detail p95 838/835/846 ms; API CPU p95 25.59/26.06/27.47%; RSS max 65.8/56.0/51.8 MiB; DB active max 16 each; DB waiting max 3/0/1; writer p95 97.5/24.8/22.2 ms. All three failed the 350 ms List/Detail threshold. The repeated results confirm the pool configuration is honored but do not make pool 16 production-ready. Pool 32 was only marginally faster on the one screen and had slower writer p95; pool 48 regressed List and showed waiters. Keep the default at 4 until environment-specific capacity approval; pool 16 remains a controlled tuning option, not a production recommendation.

This experiment does not resolve the read-query bottleneck: with pool 16, List/Detail p95 remained about 0.8–0.9 seconds and all errors were zero. Pool 4 coincided with much worse latency and only four active DB sessions; because per-request pool acquisition time was not measured, the run does not prove that pool queuing alone caused the difference. Concurrency above 16 did not produce reliable improvement. Root cause beyond the pool ceiling remains unresolved because PostgreSQL/host CPU, storage I/O, and wait-event categories were not measured. Performance gate remains **FAIL** at 80 VU.

## Eksperimen tambahan priority top-N, 2026-12-07 WIB

Eksperimen SQL-only membandingkan query global top-51 dengan kandidat `CROSS JOIN LATERAL` yang mengambil top-51 per Workzone lalu mengurutkan hasil gabungannya. Kedua halaman pertama dan kedua menghasilkan 51 ID dengan urutan identik. Fixture terdiri dari 500.000 ticket sintetis open dan satu Area; query memakai urutan priority, `reported_at DESC NULLS LAST`, lalu UUID DESC. Masing-masing query dijalankan lima kali memakai `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)`.

| Workzone dalam scope | Halaman | Global top-N median (ms) | LATERAL per Workzone median (ms) | Shared hits global / LATERAL | Hasil ID dan urutan |
|---:|---:|---:|---:|---:|---|
| 32 | 1 | 152,9 | 1,3 | 12.238 / 1.670 | Sama |
| 32 | 2 | 173,8 | 1,2 | 12.237 / 1.718 | Sama |
| 393 | 1 | 152,9 | 21,0 | 14.281 / 22.116 | Sama |
| 393 | 2 | 178,3 | 20,5 | 14.281 / 22.165 | Sama |

Pada query terisolasi, kandidat tetap lebih cepat saat scope melebar ke 393 Workzone, tetapi memakai lebih banyak buffer hits pada scope tersebut. Ini menunjukkan biaya kandidat ikut bertambah terhadap cardinality scope; hasil 32 Workzone tidak boleh dipakai sebagai proyeksi untuk semua Area. Eksperimen belum melibatkan closed-today union, seluruh filter, grant pada setiap tingkat hierarchy, dan beban pengguna bersamaan. Karena itu kandidat belum diaktifkan pada `listTickets` dan tidak dianggap lolos parity aplikasi.

Untuk endpoint penuh, baseline Phase 6 pada 100.000 ticket/393 Workzone, Area grant, pool 32, writer 375 ticket per tier, dan route set `list,detail` memberi hasil berikut:

| VU | Request / error | List p95 (ms) | Detail p95 (ms) | Maksimum backend aktif / menunggu | Rollup mismatch |
|---:|---:|---:|---:|---:|---:|
| 20 | 300 / 0 | 228,1 | 57,7 | 11 / 0 | 0 |
| 80 | 1.200 / 0 | 725,3 | 614,9 | 26 / 1 | 0 |

## Candidate implementation follow-up, 2026-12-07 WIB

An isolated worktree (`/private/tmp/dompis-v3-dase-priority-current`) implemented a guarded area-scoped LATERAL candidate. The subquery returns ticket ID and ordering fields per Workzone; the outer query fetches the full projection. PostgreSQL integration compared open/current populations, first and keyset pages, and shadow mode: 3 tests passed, 12 assertions. API shadow parity passed six filter/cursor variants on 100k synthetic tickets/393 Workzones; rollup mismatch was 0.

Matched API+writer measurements used Area grant, pool 32, 100k synthetic tickets/393 Workzones, 375 writer rows, 15 seconds and 20 VU, routes List and Detail:

| Mode | Requests / errors | List p95 | Detail p95 | API CPU p95 | RSS max | Rollup mismatch |
|---|---:|---:|---:|---:|---:|---:|
| Baseline | 300 / 0 | 391 ms | 366 ms | 15.2% | 47.9 MiB | 0 |
| Candidate | 139 / 39 | 3,001 ms | 3,001 ms | 8.16% | 43.8 MiB | 0 |

Pengulangan diagnostik kandidat dengan pengelompokan jenis error menghasilkan 148 request/43 error: List 75/28 error dan Detail 73/15 error. Seluruh 43 error adalah `TimeoutError` dari batas 3 detik pada client benchmark; p95 kedua route 3.001 ms. Writer tetap menyelesaikan 375 row, CPU API p95 9,53%, RSS maksimum 46,7 MiB, maksimum empat backend aktif dan tidak ada sampel backend menunggu, rollup mismatch 0. Ini memastikan kegagalan yang terlihat merupakan request timeout, bukan HTTP 5xx yang teramati. Penyebab query/pool/API di balik timeout masih belum diketahui; sampel backend sesaat tidak cukup mengesampingkan wait yang lebih singkat atau query execution yang mahal.

Each run started from a freshly migrated disposable DB. Baseline exceeded the 350 ms threshold but had no request errors. Candidate performed worse and the harness stopped before 80 VU. Initial benchmark output only counted errors; the later classified run confirmed all 43 candidate errors were `TimeoutError`. Profiling localized the initial regression to the priority query family and source review found repeated per-Workzone hierarchy checks; removing those checks brought the candidate back to baseline cost without a meaningful gain. The baseline's broader 80-VU bottleneck remains unresolved. Candidate performance is **FAIL/no improvement** and must not be integrated or enabled. Full authorization-scope parity and DB/host CPU, I/O, and pool-acquisition measurements remain NOT TESTED. The runtime prototype exists only in the scratch worktree, not `main`.

The first parity-only run had a harness preflight issue: it required Semesta summary although the selected routes were only List and Detail. The scratch harness was corrected to condition summary parity on the Semesta route being selected; the repeated parity run passed. This failed attempt is excluded from benchmark results.

#### Profiling and predicate-reduction follow-up

`pg_stat_statements` on matched fresh 100k/393 fixtures isolated the initial candidate regression to the ticket priority query family. At 20 VU with `DASE_API_PROFILE=true`, baseline completed 300 requests/0 errors; the priority query ran 150 times at 110.62 ms mean and 479,715 shared-buffer hits total. The initial LATERAL implementation completed 147 requests/45 timeouts; its priority family ran 71 times at 946.62 ms mean and 96,815,607 shared-buffer hits total. Both had zero shared-buffer reads for the family. Writer upsert means were 1.16 ms baseline and 0.99 ms initial candidate. This identifies repeated priority-query work as the dominant measured regression; it does not establish host CPU, I/O, or pool acquisition as the cause.

Inspection found the LATERAL branch re-evaluated the full correlated access/hierarchy predicate and repeated hierarchy joins inside every Workzone. A scratch-only hypothesis removed those redundant predicates only when `context.globalScope` is true and `tickets.read` is present; active hierarchy and Area membership remain enforced by the scoped Workzone relation. Non-global readers remain on the baseline query. A follow-up integration test caught that rebuilding predicates had dropped the keyset cursor; the cursor predicate was restored and the open/current first and next page parity test then passed (1 test, 5 assertions). This is a correctness fix confined to scratch.

On a new matched profiled run, optimized candidate completed 300 requests/0 errors, priority query mean 110.87 ms and 488,683 shared-buffer hits total. Baseline in the same protocol was 300/0, 110.62 ms and 479,715 hits. Route p95 was List/Detail 456.9/353.9 ms for candidate versus 448.4/351.7 ms baseline; all exceed the 350 ms threshold, with negligible SQL-family difference. The optimization removes the severe regression but shows no material performance improvement over baseline. It remains scratch and is not a reason to enable the candidate.

The profile run that first attempted `pg_stat_statements_reset()` failed because the disposable cluster had not loaded the extension through `shared_preload_libraries`; it was excluded. The cluster was restarted with the extension loaded before matched profiles. No provider requests or application database were used.

Ambang kedua route adalah 350 ms. Tier 20 lulus; tier 80 gagal latency meski tidak mengembalikan HTTP error. Sampling `pg_stat_activity` menemukan setidaknya satu sesi menunggu pada 3 dari 14 sampel, maksimum satu; ini bukan pengukuran waktu antre connection pool. RSS API maksimum 72,7 MiB dan CPU proses API p95 18,71% pada tier 80; CPU PostgreSQL/host dan disk I/O tetap tidak diukur. Hasil endpoint baseline ini menegaskan masalah pada beban yang diuji, tetapi belum membuktikan LATERAL menyelesaikannya.

Harness benchmark mengharuskan seluruh preflight route ada pada candidate API. Percobaan pada worktree `main` berhenti sebelum load karena route Phase 6 `/reports/semesta/workzones` tidak tersedia; fixture disposable dibuang. Percobaan SQL-only pada worktree baru tanpa migration rollup juga dihentikan sebelum query karena fungsi rebuild belum tersedia; database disposable itu dibuang. Pengukuran yang dicatat berasal dari worktree Phase 6 yang memuat route dan schema yang sesuai. Tidak ada endpoint provider atau database aplikasi yang digunakan.
