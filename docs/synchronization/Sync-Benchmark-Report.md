# DASE — Bukti baseline

> **Koreksi 2026-12-08:** pool sweep API yang dicatat pada laporan terdahulu bukan perbandingan pool yang valid. API SQL client saat pengukuran menetapkan `max: 4` dan tidak membaca `DATABASE_POOL_MAX`, sementara harness hanya meneruskan nilai environment. Karena itu klaim historis pool 16/32/48/64 pada workload API adalah nilai yang diminta, bukan batas koneksi aktual, dan klaim ranking pool pada addendum di bawah dibatalkan. Nilai latency/error masih merupakan observasi workload source/runtime pada saat itu, tetapi bukan bukti efek perubahan pool. Verifikasi baru dengan pool yang benar-benar terhubung dijelaskan di [Sync Performance](Sync-Performance.md); seluruh ukuran pool baru tetap gagal target 80 VU.

Jalankan dari root:

```sh
for repetition in 1 2 3; do bun --no-env-file scripts/benchmark-sync-pagination.ts; done
bun --no-env-file test apps/worker/src/nossa-{adaptive-window,client,poll-scheduler,window-driver,sync-cycle,sync-run}.test.ts packages/contracts/src/nossa-{incident-response,ticket-refresh,window-scan,window-response,ticket-merge,ticket-derived}.test.ts
```

`benchmark-sync-pagination.ts` menggunakan driver v3 dengan fungsi fetch dalam proses dan fixture sintetis, tanpa credential, database, atau jaringan. Bun 1.4.5 pada Mac arm64. Tiga pengulangan menghasilkan angka deterministik yang sama. Data awal terurut menurun dengan tie yang stabil kecuali skenario shift. Script pagination ini tidak menguji pecahan detik; eksperimen fractional-window terpisah ditambahkan di bawah.

Recheck pada 2026-12-06 menjalankan script lengkap tiga kali secara independen: seluruh run exit 0, masing-masing 18 baris, dan stdout identik byte demi byte. Hasil ini mereproduksi harness saat ini; bukan replikasi independen provider atau bukti coverage live.

| Skenario | GET simulasi | Baris diterima | Unik | Hilang dari himpunan awal | Hasil driver |
|---|---:|---:|---:|---:|---|
| 999 per detik | 1 | 999 | 999 | 0 | observed_end |
| 1.000 per detik | 2 | 1.000 | 1.000 | 0 | observed_end |
| 1.001 per detik | 2 | 1.001 | 1.001 | 0 | observed_end |
| 3.500 per detik | 4 | 3.500 | 3.500 | 0 | observed_end |
| 5.999 per detik | 6 | 5.999 | 5.999 | 0 | observed_end |
| 6.000 per detik | 6 | 6.000 | 6.000 | 0 | split_required |
| 6.001 per detik | 6 | 6.000 | 6.000 | 1 | split_required |
| Baris pertama keluar setelah page 1 | 2 | 3 | 3 | 1 | observed_end |
| Dua detik padat × 3.500, baseline | 14 | 13.000 | 7.000 | 0 | observed_end |
| Dua detik padat × 3.500, dipisah sejak awal | 8 | 7.000 | 7.000 | 0 | observed_end pada keduanya |

Run shift menghasilkan short page dan tanpa duplikasi. Semua hasil memiliki `coverageProven=false`. Pada dua detik padat, pembagian awal mengurangi enam request dan enam ribu pembacaan ulang dalam fixture dengan batas yang sudah diketahui. Hasil ini mendukung uji prediksi densitas, belum membuktikan pembagian awal lebih baik pada distribusi tipis atau burst yang sukar diprediksi. Jika kedua detik hanya berisi total 999, baseline secara desain bisa selesai pada satu GET sementara pemisahan memerlukan minimal dua.

Suite baseline main: **55 lulus, 167 assertion**. Worktree aktual: **56 lulus, 174 assertion**, termasuk satu uji ulang offset shift. Bukti PostgreSQL serta batas pengukuran di [Discovery](Sync-Discovery-Report.md). Phase 6 historis worktree menggunakan beban pengguna sintetis, sehingga bukan benchmark perbandingan DASE.

## Matriks yang harus diisi dari pengukuran

Skor per metode 0–10 untuk correctness/coverage 30%, recovery 20%, freshness 15%, efisiensi API 10%, efisiensi database 10%, simplicity 10%, observability 5%. Nilai total adalah jumlah hasil kali skor dan bobot. Jika satu dimensi belum diuji, tandai NT dan jangan menghitung total seolah nilainya nol. Gugurkan kandidat production bila gagal security, integritas, atau pelaporan coverage. Saat ini belum ada kandidat dengan semua tujuh nilai terukur.

Writer aktual `writeNossaTicketBatch` kini memiliki satu synthetic run per fixture 100k, 500k, 1,2m, dan 3,5m dengan batch 500; insert, replay, dan perubahan 10% memverifikasi unique ticket dan event counts. Lihat [Sync Performance](Sync-Performance.md) dan [CSV hasil](sync-writer-scale-measurements.csv). Run write-only tersebut tidak memiliki Workzone rollup atau pembaca. Run mixed memasangkan writer dengan satu query summary/list DB: 100k n=1 dan 500k n=4 pada DB baru; hasil seluruh run ada di [CSV mixed reader](sync-writer-mixed-read-measurements.csv). Ini bukan API/VU load. Pekerjaan benchmark berikutnya: campurkan workload API pada 20 VU lalu lanjut ke 80/200 jika aman, ukur WAL/I/O/lock waits/CPU DB, dan bandingkan batch 100 versus 500 pada volume besar. Staging/COPY hanya layak dibandingkan jika pengukuran menunjukkan writer sebagai bottleneck. Jangan substitusi stats lifetime database lokal untuk metrik eksperimen. Benchmark API read pada volume yang sama tetap dicatat terpisah dan gagal pada banyak route; throughput writer yang terukur tidak menyelesaikan kegagalan API read.

## Model keterlambatan dan downtime

Script yang sama menjalankan model peristiwa terpisah. Tujuh row diterbitkan 0–70 menit setelah waktu event. Poll dua menit, blackout pada menit model ke-114 sampai sebelum 128. Filter menggunakan jam event dan row baru terlihat setelah waktu publikasi. Semua varian memiliki fixture dan rangkaian waktu identik. Model ini tidak menjalankan scheduler produksi dan menggunakan interval half-open dengan batas kiri eksklusif.

| Metode pada fixture | GET | Baris diterima | Unik dari 7 |
|---|---:|---:|---:|
| Incremental 2 menit | 44 | 0 | 0 |
| Overlap 5 menit | 44 | 3 | 2 |
| Overlap 10 menit | 44 | 9 | 3 |
| Overlap 15 menit | 44 | 12 | 4 |
| Overlap 30 menit | 44 | 38 | 5 |
| Overlap 60 menit | 44 | 127 | 6 |
| Incremental + pemulihan dari posisi poll sebelum blackout | 44 | 2 | 2 |
| Overlap 5 menit + posisi pemulihan + dua review panjang | 46 | 16 | 7 |

Pemulihan posisi membantu menangkap row dalam blackout, tetapi posisi waktu poll sendiri tidak membantu publikasi terlambat yang event-nya sudah berada di belakang posisi itu. Overlap 60 menit pun melewatkan row dengan publikasi tertunda 70 menit. Dua review terjadwal memberi cakupan terbaik pada fixture kecil ini, dengan asumsi setiap query dapat membaca seluruh window. Ulangi skenario dengan pagination dan limit, cutoff presisi dan distribusi publikasi nyata sebelum memilih overlap produksi.

Perbandingan tujuh pola kepadatan dan perubahan source tersedia pada [matriks Phase C](Sync-Decision-Matrix.md).

Hasil transaksi writer kanonik pada PostgreSQL disposable, termasuk CPU proses, RSS dan pemeriksaan ulang incident, tersedia di [Sync Performance](Sync-Performance.md).

## Reference engineering guidance

These references support design reasoning, not claims about NOSSA provider behavior. PostgreSQL documents that `LIMIT`/`OFFSET` needs a predictable unique order and that different bounds can yield inconsistent subsets without it ([PostgreSQL 18 `SELECT`](https://www.postgresql.org/docs/18/sql-select.html#SQL-LIMIT)). Under PostgreSQL `READ COMMITTED`, each command takes its own snapshot; separate page requests therefore do not share a stable snapshot ([PostgreSQL 18 transaction isolation](https://www.postgresql.org/docs/18/transaction-iso.html#XACT-READ-COMMITTED)). These facts explain why deterministic tie-breaking helps ordering but cannot by itself prevent changes between pages.

Microsoft's REST API implementation guidance recommends filtering and pagination in the data store, deterministic ordering, continuation links that preserve filters and sort order, and evaluation of cursors for large or frequently changing collections; it also recommends bounding concurrency, retries, and execution time ([Azure Architecture Center: API pagination](https://learn.microsoft.com/en-us/azure/architecture/best-practices/api-implementation#support-pagination-for-requests-that-might-return-large-numbers-of-objects), [responsiveness and throttling](https://learn.microsoft.com/en-us/azure/architecture/best-practices/api-implementation#maintaining-responsiveness-scalability-and-availability)). These are general design recommendations and do not prove that an upstream cursor exists.

The worker honors provider throttling through HTTP `Retry-After` semantics: RFC 9110 allows either an HTTP date or a non-negative delay in seconds ([RFC 9110 §10.2.3](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3)); RFC 6585 says a 429 response may include that header, so the client still needs bounded backoff when it is absent ([RFC 6585 §4](https://www.rfc-editor.org/rfc/rfc6585.html#section-4)). Azure's API implementation guidance recommends considering cursor pagination for large or frequently changing collections, but that is general design guidance, not evidence that NOSSA provides a cursor ([Microsoft Azure Architecture Center](https://learn.microsoft.com/en-us/azure/architecture/best-practices/api-implementation#support-pagination-for-requests-that-might-return-large-numbers-of-objects)). Provider-specific support and observed behavior remain subject to the API budget and evidence in [API Behavior](API-Behavior-Report.md).

## Repeated API + writer measurement at 500k

The matched API+ingestion workload was subsequently run three times on separate fresh disposable databases. Each run used 500,000 synthetic tickets/32 Workzones, Area scope, six API routes, 20 VU for 15 seconds, API pool 32, and a writer batch of 375 rows. All three runs completed 255–261 requests with zero HTTP errors and zero rollup mismatch. They consistently exceeded p95 thresholds on List (1.486–1.610 s), Semesta (2.231–2.459 s), and WO HI (1.502–1.645 s); Overview, Detail, and Rekap passed. The harness stopped after the 20 VU tier failed, so no 80/200 VU run was attempted. Full measurements and instrumentation limits are in [Sync Performance](Sync-Performance.md).

This closes the earlier gap of having no matched API+writer run at 500k, but it does not pass the performance gate. CPU/RSS were measured for the API process only; PostgreSQL/host CPU, disk I/O, wait-event classes and API pool acquisition latency remain unmeasured. Optimize the three failing routes, add those measurements, and repeat the exact workload before scaling concurrency. No provider API, application database, or production runtime was used.

## Addendum: 500k matched load pada snapshot kandidat terbaru

Benchmark sebelumnya pernah menghasilkan 3/3 kegagalan pada 500k/20 VU. Pengulangan berikutnya pada snapshot Phase 6 kandidat yang fingerprint file-nya dicatat di [Sync Performance](Sync-Performance.md) memberi 3/3 pass untuk enam route pada 20 VU baik dengan maupun tanpa `pg_stat_statements`, semuanya 0 HTTP error dan 0 rollup mismatch. Karena source fingerprint dan kondisi cache untuk run gagal terdahulu tidak tercatat, perbedaan hasil belum terjelaskan; kedua seri tetap bagian dari evidence dan bukan dirata-ratakan.

Sweep 500k 20→80 VU pada snapshot terbaru lulus tier 20 dan mencapai tier 80 dengan 1.200 request/0 error. Pada 80 VU, List p95 946 ms dan Detail p95 594 ms melewati threshold 350 ms; empat route lain lulus. Harness stop-on-fail tidak menjalankan 200 VU. Satu profil query mixed mengukur summary Semesta 105,5 ms, tren per Workzone 52,7 ms, Workzone matching 15,0 ms dan List/WO HI priority pages 123,9 ms mean dalam satu run; seluruhnya statistik pg_stat_statements, bukan plan node atau p95 route.

Ini memperbaiki bukti acceptance 20 VU, tetapi performance gate tetap PARTIAL/FAIL karena 80 VU belum lulus, skala 1,2M/3,5M sebelumnya gagal, dan hasil gagal-lalu-lulus 500k belum direkonsiliasi. Semua workload memakai synthetic fixtures dan disposable database; tidak ada API provider yang dipanggil.

### Query profiling 80 VU

Pada satu run diagnostik dengan pg_stat_statements, enam route menerima 1.154 request tanpa error, writer menyelesaikan 375 row, dan rollup mismatch 0. Profil SQL menunjukkan mean elapsed 601,8 ms untuk priority-page shape (383 calls), 514,0 ms untuk Semesta summary/type (194), 373,3 ms untuk Semesta per-Workzone trend (194), dan 171,0 ms untuk pencarian Workzone (194). Pool mencapai 32 active connections; 11 dari 14 sampel melihat setidaknya satu backend menunggu, maksimum tiga. Profil tersebut lebih lambat daripada acceptance unprofiled dan diperlakukan sebagai diagnostic overhead/load, bukan acceptance latency. Rincian buffer, interpretasi, dan kekurangan CPU/I/O/pool-acquisition telemetry ada di [Sync Performance](Sync-Performance.md).

## Broad Area fixture: 393 Workzone

Profiling database lokal read-only menemukan sebuah Area dengan 393 Workzone aktif. Harness API kini menerima jumlah workzone sintetis melalui `DASE_API_FIXTURE_WORKZONES` (default 32; valid 1–512). Kandidat scratch dibatasi hingga 512 workzone. Pada 100k ticket/393 Workzone, shadow parity terhadap baseline lulus pada enam kombinasi population/filter dan cursor; rollup mismatch 0. Uji ini dijalankan tanpa writer agar dua query shadow tidak membandingkan snapshot yang berubah.

Mixed API+writer kemudian dijalankan pada database disposable fresh dengan kandidat mode aktif, Area grant, enam route, pool 32, 375 row writer, 15 detik per tier:

| VU | Request / error | p95 ms: List / Overview / Detail / Rekap / Semesta / WO HI | CPU API p95 | RSS max | DB active max / waiting max | Rollup mismatch |
|---:|---:|---|---:|---:|---:|---:|
| 20 | 300 / 0 | 143 / 63 / 51 / 110 / 191 / 138 | 74,59% | 61,2 MiB | 10 / 3 | 0 |
| 80 | 1.077 / 54 | 2.358 / 1.813 / 475 / 2.570 / 3.001 / 1.922 | 30,76% | 105,6 MiB | 26 / 16 | 0 |

Ambang 20 VU lulus seluruh route; 80 VU gagal pada List, Detail, Rekap, Semesta dan WO HI serta mencatat 54 error. Uji berhenti pada tier tersebut; tidak ada 200 VU atau 500k/393 dijalankan. Ini menunjukkan optimasi LATERAL belum menuntaskan beban scope Area sangat luas pada concurrency 80, walaupun mengurangi kandidat per Workzone dan menjaga parity. Statistik wait hanya snapshot `pg_stat_activity`, bukan pool-acquisition latency atau diagnosis wait-event. Tidak ada perubahan query kandidat yang dipromosikan ke runtime.

## Addendum 2026-12-07: filter Semesta dan pool sweep

Candidate scratch Semesta memakai filter langsung terhadap tabel hierarchy yang sudah di-join, menghilangkan satu subquery pencarian Workzone scope. Pada tiga profiled route-only run (100k ticket/393 Workzone, Area grant, 20 VU, 15 detik, writer 375) median p95 berubah 2.749→1.939 ms; median mean SQL 1.254→1.080 ms, shared-buffer hits per call 394.710→244.891. Semesta oracle parity (total/lifecycle/KPI), enam list/filter/cursor checks dan rollup mismatch 0. Seluruh run memakai database fresh sequential dalam satu cluster, sehingga perubahan cache/plan tetap mungkin; p95 hasil optimized 1.828–1.971 ms dan marginnya kecil ke batas 2.000 ms.

Mixed unprofiled 100k/393 dengan candidate LATERAL + direct hierarchy filter: 20 VU lulus 300 request/0 error dan seluruh p95. Pada 80 VU, 1.161 request/7 error; p95 List/Overview/Detail/Rekap/Semesta/WO HI 485/913/807/1.315/2.338/1.342 ms, rollup mismatch 0. Ini meningkatkan hasil candidate tanpa direct filter (1.101/16; p95 1.881/1.563/498/1.877/3.001/1.564 ms), tetapi masih gagal lima ambang.

Pool 80-VU sweep historis (nilai pool tidak benar-benar diterapkan): pool16 menghasilkan 1.092/10 error, pool32 1.161/7, pool48 751/105. Angka request/error ini tidak dapat dipakai untuk meranking ukuran pool; klaim pool32 terbaik dibatalkan. Tidak dilakukan 200 VU atau 500k/393. Perubahan query tetap scratch; performance gate masih PARTIAL/FAIL.

## Recheck scanner strategies 2026-12-07

Perintah:

```sh
bun --no-env-file scripts/benchmark-sync-window-strategies.ts
bun --no-env-file scripts/benchmark-sync-pagination.ts
```

Kedua script adalah deterministic in-process simulations memakai row sintetis dan mock fetch; tidak menggunakan database, credential, atau jaringan. Keduanya awalnya gagal karena mock page belum menyediakan field kontrak `rowCount` dan `rejections` yang diperkenalkan bersama row quarantine. Fixture harness diperbaiki agar `rowCount=observations.length` dan `rejections=[]`; kedua command lalu exit 0. Hasil ini juga menunjukkan benchmark harness harus ikut berevolusi bersama runtime response type.

| Skenario dan strategi | Request | Unik | Missing | Interpretasi |
|---|---:|---:|---:|---|
| Sparse (220 rows), offset | 1 | 220 | 0 | Baseline termurah pada populasi tipis. |
| Medium (1.200), offset / split-on-full | 2 / 3 | 1.200 / 1.200 | 0 / 0 | Early split menambah satu request tanpa manfaat pada fixture ini. |
| Uniform dense (11.200), offset / split-at-ceiling | 6 / 18 | 6.000 / 11.200 | 5.200 / 0 | Split mengambil lebih banyak unik tetapi menambah request dan transfer; semua hasil tetap coverage unverified. |
| Burst (7.000), offset / split-on-full | 6 / 13 | 6.000 / 7.000 | 1.000 / 0 | Split memperbaiki burst pada fixture stabil dengan 7 request tambahan. |
| Satu detik jenuh (6.100), seluruh strategi | 6–27 | 6.000 | 100 | Semua strategi tetap incomplete; interval waktu tidak dapat membagi satu detik yang melampaui offset ceiling. |
| Source bergeser antar-page, offset / split-on-full | 2 / 7 | 1.199 / 1.200 | 1 / 0 | Offset memberi `observed_end` meski kehilangan row; split menerima biaya tambahan dan tetap tidak membuktikan source snapshot. |
| Fractional timestamp, offset / split-at-ceiling / split-on-full / boundary-overlap | 3 / 3 / 7 / 7 | 2.800 / 2.800 / 2.400 / 3.200 | 400 / 400 / 800 / 0 | Hasil sangat tergantung pada batas waktu, overlap dan dedup. Provider belum mendokumentasikan presisi/inklusivitas pecahan detik, jadi boundary-overlap tidak dapat dipromosikan atas fixture ini. |

Replay model densitas mengevaluasi rangkaian 24 window per workload dengan satu slot setiap 3 detik. Pada clustered-stable, baseline butuh 672 request dengan model lag p95 612 detik, sedangkan `early_always` 312 request/39 detik dan EMA-volume 342/87 detik; ini menunjukkan potensi jika konsentrasi stabil. Pada uniform-stable, baseline 432/54 detik mengungguli early-always 552/267 dan EMA-volume 547/258. Pada isolated bursts, EMA tidak bereaksi ke burst yang belum terlihat sebelumnya (132/84 vs early-always 72/39). Pada mixed-dense, seluruh kebijakan kehilangan 600 row akibat detik jenuh; EMA-volume+skew menghabiskan 571 request/318 detik p95 dibanding baseline 546/249 tanpa mengurangi missing. Karena itu prediksi densitas belum layak dipakai sebagai correctness mechanism; ia hanya dapat menjadi heuristik biaya di atas unresolved-coverage detector.

**Keputusan diperbarui:** pertahankan scanner konservatif yang eksplisit menandai batas offset dan row ambiguity sebagai incomplete. Split adaptif dapat menjadi strategi biaya untuk kepadatan yang masih bisa dipisah dengan filter waktu, tetapi belum menjamin data lengkap. Jangan klaim `observed_end` setara coverage. Hasil sepenuhnya sintetis dan tidak mengubah API contract gate, budget upstream, ataupun keputusan rollout.

## PostgreSQL request-gate microbenchmark 2026-12-07

Perintah: `DATABASE_URL=... DOMPIS_TEST_DATABASE_NAME=dompis_v3_test_migration_reconcile bun --no-env-file scripts/benchmark-sync-request-gate.ts`. Harness memakai PostgreSQL disposable lokal, satu koneksi worker, fetch stub `https://synthetic.invalid`, 5 warm-up + 50 sampel per metode, dan nol GET provider. Rate 60.000/menit sengaja digunakan untuk mengisolasi overhead transaksi, bukan untuk mengklaim performa pada konfigurasi 20/menit.

| Metode | Sampel | p50 | p95 | p99 |
|---|---:|---:|---:|---:|
| Admission + completion PostgreSQL | 50 | 1,10 ms | 1,27 ms | 1,36 ms |
| Limiter proses saja | 50 | 0,0014 ms | 0,0031 ms | 0,0054 ms |

`EXPLAIN (ANALYZE, BUFFERS)` pada disposable DB untuk `SELECT gate_key ... FOR UPDATE`: LockRows di atas Seq Scan singleton, actual 0,044–0,046 ms, shared buffers hit 2, execution 0,093 ms, planning 0,555 ms. Seq Scan dipilih karena tabel hanya berisi satu baris dan key constrained; tidak ada index tambahan yang diperlukan. Angka microbenchmark tidak mencakup pool contention, dua proses nyata, worker scheduling, API, TLS, atau 20-request/minute spacing. Ia hanya mengukur local serial round-trip biaya claim+completion dan baseline in-process. Tidak cukup untuk menetapkan production latency SLO.
