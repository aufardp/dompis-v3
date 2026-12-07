# DASE — Kandidat strategi, arsitektur, dan rollout

Dokumen ini menggabungkan deliverable Sync-Architecture dan Sync-Algorithm: diagram alur/sequence, state window, urutan scheduler, commit/checkpoint, dan pemulihan ditulis bersama agar satu keputusan tidak tersebar di beberapa spesifikasi yang berpotensi berbeda.

Status rancangan sementara setelah audit Phase A dan eksperimen pagination. Keputusan deployment menunggu quality gate dan persetujuan rollout.

## Perbandingan strategi

| Metode | Nilai yang bisa diuji | Kegagalan yang perlu ditangani |
|---|---|---|
| A Full scan | Baseline biaya request, peluang menerima koreksi lama | Live offset dan tie dapat melewatkan record; ceiling 5.000 |
| B Interval tetap | Jadwal murah dan mudah dipahami | Downtime dan publikasi yang melewati interval dapat meninggalkan gap |
| C Sliding overlap | Menangkap ulang perubahan yang masih masuk overlap | Pekerjaan ulang, batas horizon, biaya closed window |
| D Durable watermark | Commit dan recovery yang bisa diaudit | Watermark kontinu hanya valid bila ada bukti coverage; posisi review bukan coverage |
| E Split adaptif | Fixture padat menunjukkan potensi menurunkan pembacaan ulang | Fractional seconds, saturated second, eksplosi request dan scan ulang parent |
| F Estimasi densitas | Kandidat untuk memilih ukuran window awal | EMA bisa tertinggal saat burst; ukur sebelum menambah state atau konkurensi |
| G Rekonsiliasi berkala | Menangkap publikasi terlambat dan mengaudit gap | Biaya review, fairness dan duplikasi antar horizon |
| H Lookup incident | Refresh stale dan investigasi konflik yang sudah diketahui | Tidak menemukan tiket tak dikenal, fallback GAMAS harus dibedakan |
| I Hybrid minimum | Gunakan overlap, split terukur, pencatatan gap dan review terbatas | Uji kemajuan tiap jalur di bawah budget bersama sebelum menambah job |

Pertahankan baseline saat ini sebagai pembanding. Hipotesis pertama adalah I dengan set fitur minimum, tanpa prediksi densitas pada tahap awal. Untuk precision yang belum terbukti, uji overlap pada batas interval dan deduplikasi dengan fixture fractional. Nilai tambah E atau F harus terlihat pada data padat yang tidak diketahui sebelumnya, sambil mengukur penalty pada window tipis. Skor weighted belum diisi karena pengukuran lintas strategi masih terbatas. Lihat [baseline eksperimen](Sync-Benchmark-Report.md).

## Arsitektur kandidat

```mermaid
flowchart LR
  L[Poll terbaru] --> S[Scheduler bersama]
  R[Review gap dan lookup] --> S
  S --> N[NOSSA dan NOSSA Closed]
  N --> V[Validasi dan klasifikasi]
  V --> D[Transaksi batch kanonik]
  D --> T[(Tickets dan status events)]
  D --> M[(Run, observasi, gap dan revision)]
  T --> Q[API query dengan scope]
  M --> E[SSE revision]
  E --> U[Refresh query frontend]
  M --> R
```

```mermaid
sequenceDiagram
  participant S as Scheduler
  participant P as Provider
  participant W as Writer
  participant D as PostgreSQL
  S->>P: GET saat budget tersedia
  P-->>S: Page atau error
  S->>W: Observasi tervalidasi dan identitas pekerjaan
  W->>D: BEGIN, lock, merge, upsert dan state durabel
  D-->>W: COMMIT
  W-->>S: Hasil dan posisi kerja
  S->>S: Lanjutkan, jadwalkan retry atau catat gap
```

Jadwalkan dengan biaya per GET, bukan per job. Runtime process image yang berjalan masih memakai limiter in-memory, sehingga satu 401 mem-pause lane proses sampai restart dan belum ada shared key-state/alert yang aktif. Worktree menambahkan gate PostgreSQL dengan satu lease per key, persisted Retry-After/circuit/auth pause, serta limiter lokal sebagai guard kedua. Disposable tests membuktikan dua sesi dan child Bun SIGKILL/restart: successor mendapat admission sesudah lease 30 detik. Burst empat sesi mendapatkan satu slot per sesi tanpa overlap; lease sintetis 300 ms menahan request sampai expiry. Scheduler integration menguji scheduled open/closed, exact incident review pada kedua endpoint, dan weekly review memakai row gate yang sama. Gate belum aktif pada worker berjalan karena migration `0012` belum diterapkan ke DB aplikasi dan process tidak direstart. 422 mengakhiri retry request itu; 429 menyimpan Retry-After lintas sesi. HTTP default tiga attempts, base 500 ms, jitter ceiling 30 detik; valid `Retry-After` tidak dijitter. Masih perlu uji sustained multi-instance fairness/pool capacity, equality pada timestamp expiry persis, outage server PostgreSQL/commit ambiguity, serta metrics/alerts sebelum rollout.

Window `pending → running → observed | retryable | incomplete`. `observed` menunjukkan pengambilan yang berakhir sesuai kontrak halaman. `verified` membutuhkan bukti independen dari provider atau soal ground truth fixture yang bisa direkonsiliasi. Commit batch dan identitas replay di transaksi yang sama. Jika satu detik masih penuh pada offset maksimum, simpan gap dan jadwalkan tinjau ulang terbatas. Restart dari batas kerja yang tercatat, dengan replay idempotent. Watermark hanya maju melewati interval verified berturut-turut; pekerjaan live tetap berjalan saat gap lama tertahan.

## Konflik dan GAMAS

Baseline ADR-068 masih sesuai source code. Spesifikasi DASE terbaru meminta menahan overwrite bila versi sumber tidak bisa dibandingkan. Rancangan shadow membandingkan kedua kebijakan pada input sama. Terapkan otomatis hanya faktanya punya versi yang semantiknya terbukti atau observasi identik. Untuk payload berbeda dan versi tidak meyakinkan, simpan canonical state, bukti minimum yang tersanitasi, status anomaly dan jadwalkan verifikasi kedua endpoint. Definisikan penyelesaian ketika dua endpoint memberi bukti bertentangan terus menerus. Uji late payload, status berubah tanpa clock, reopen, dan jam NULL atau mundur. Pertahankan `generated_at` sebagai jam envelope serta aturan field omitted/null sesuai ADR-079. Perubahan writer aktif membutuhkan keputusan rollout baru.

Simpan parent GAMAS sebagai referensi teks `gamas_incident`, gunakan incident aktual setiap anak. Untuk lookup berparameter incident, bedakan exact match, parent fallback, empty, mismatch dan incomplete; fallback tidak membuktikan bahwa ticket parent ditemukan. Respons yang diberikan pemilik menunjukkan fallback melalui kedua endpoint; `resource` pada body dapat menyebut `nossa` walaupun endpoint yang diminta `nossa_closed`, jadi simpan requested dan observed resource terpisah. Validasi `matched_by`, marker parent dan `Induk_gamas` setiap anak; mode lookup harus konsisten di seluruh halaman. Pertahankan scope dan KPI per anak. Jadwalkan parent lookup yang dibagi antar referensi dengan cooldown setelah budget review terukur. Jangan buat row parent fiktif atau menyimpulkan status anak dari status parent. Bukti perilaku provider dicatat di [API Behavior](API-Behavior-Report.md).

## Konfigurasi, monitoring, dan acceptance

Benchmark awal mempertahankan baseline 20 request/min per proses, concurrency 1, dua menit open/15 menit overlap, lima menit closed/24 jam lookback, 1.000 baris per GET dan 500 per batch. Ini konfigurasi pembanding, bukan final. Sediakan sweep overlap 5/10/15/30/60 menit, safety delay 0/30/60/120 detik, limit sampai 1.000, serta berbagai kepadatan. Beban aktual per menit memasukkan retries, review, GAMAS dan manual. Pada 20/min, 96 request menghabiskan setidaknya 285 detik antar awal request pertama dan terakhir sebelum latency. Jika kebutuhan melebihi kapasitas, waktu drain backlog adalah backlog dibagi kapasitas tersisa setelah traffic baru; jika kapasitas tersisa nol, backlog tidak akan habis.

Pisahkan indikator heartbeat, transport berhasil per endpoint/job, request per minute/queue delay, p50/p95/p99, retry/429/circuit, commit terakhir dan revisi, latest source time, serta coverage confirmed per interval. Tambahkan pending gaps, saturated second, stale open, perubahan/unchanged/quarantine, konflik, GAMAS pending/incomplete, Workzone unmapped dan lock/WAL. `Healthy` membutuhkan freshness dan coverage yang sesuai scope dinilai; tampilkan `Incomplete` bersama informasi commit terbaru jika cakupan belum dapat dibuktikan. Tambahkan threshold yang diukur untuk delayed, degraded, recovering, failed dan paused. SSE hanya membawa revision dan resume melalui pembacaan ulang scoped.

| Gate | Status | Acceptance berikutnya |
|---|---|---|
| Discovery | PARTIAL | Profil runtime, rule parity dan biaya query saat writer aktif. |
| API | PARTIAL | Probe terkontrol, date/time, GAMAS historis, dan batas tertulis provider. Snapshot runtime lokal terbaru menunjukkan 67 run stream `nossa_closed` transport-exhausted dalam dua jam (mean 45,68 s); job origin tidak tersimpan, sehingga penyebab window lebar versus jaringan/provider belum dibedakan. |
| Strategy | PARTIAL | Bandingkan A–I dengan workload sama, beri weighted score sesudah ukur. |
| Integrity | PARTIAL | Jalankan ground truth dengan perubahan halaman, fractional bounds, reject, reopen, konflik, GAMAS dan invariants ticket/rollup. |
| Reliability | PARTIAL | Rollback pada commit dan replay setelah proses mati lulus. Gate disposable membuktikan slot atomik, 429 lintas sesi, 401 pause, lease fencing, process kill/restart, dan fail-closed ketika koneksi DB untuk admission/completion gagal. Scheduler integration mencakup scheduled open/closed, exact incident review pada kedua endpoint, dan weekly review. Incident cursor serta weekly window dipertahankan saat failure/rejection; backoff dan pemulihan diuji. Masih uji sustained multi-instance fairness/pool wait, PostgreSQL server outage dan commit ambiguity, Retry-After dari provider, checkpoint corruption, split restart, dan alert integration. Jalankan chaos hanya di isolasi. |
| Performance | PARTIAL/FAIL by scale | Pada fixture 100k, kandidat lulus 20/80 VU n=3; satu run 200 VU gagal. Untuk 500k, 3 run historis 20 VU gagal, sedangkan benchmark ulang pada fingerprint candidate Phase 6 saat ini lulus n=3 dengan profiler dan n=3 tanpa profiler (0 error, 0 rollup mismatch). Sweep unprofiled 20→80 VU kembali lulus pada 20; pada 80 menerima 1.200 request tanpa error tetapi List 946 ms dan Detail 594 ms gagal target 350 ms. Perbedaan dari hasil lama belum dapat direkonsiliasi karena source/config/cache versi lama tidak tercatat. Profil satu run memisahkan biaya Semesta: summary 105,5 ms, trend Workzone 52,7 ms, query Workzone 15,0 ms. API-read skala 1,2M/3,5M tetap gagal. | Optimalkan List/Detail untuk 80 VU, ukur CPU/I/O PostgreSQL/host, wait types serta pool acquisition, dan ulangi benchmark setelah perubahan; jangan mengklaim kapasitas 200 VU. Candidate tetap scratch. |
| Operational readiness | NOT TESTED | Dashboard/alert, failover lease, prosedur rollout dan rollback, security/freshness sign-off. |

Urutan rollout kandidat: observability dan dry-run conflict → test fairness/timeout dan state review → benchmark sweep dengan satu writer → shadow tanpa mutasi kanonik, bandingkan coverage/konflik → canary yang disetujui. Kembalikan scheduler dan writer pada baseline bila quality gate gagal. Simpan state shadow dan evidence untuk diagnosis. Jangan menandai window verified saat rollback. Tidak ada rekomendasi schema atau index tambahan sebelum benchmark membuktikan kebutuhan.

## Prasyarat integrasi migration lintas worktree

DB development lokal telah diaudit memiliki 12 migration rows sebelum durable request gate. Pembandingan timestamp dan SHA-256 memetakan rows 1–8 ke `0000`–`0007`, rows 9–11 ke Phase 6 (`0008_futuristic_skaar`, `0009_open_ticket_priority_indexes`, `0010_dizzy_inertia`), dan row 12 ke DASE origin SQL. Source lineage sudah direkonsiliasi di worktree: DASE origin berada sebagai `0011_stale_corsair`; fresh install dan replay `0000`–`0011` lulus pada PostgreSQL disposable. Migration request gate `0012_mixed_hawkeye` juga fresh-installed dan replay-checked di disposable `dompis_v3_test_migration_reconcile`. Ini memperbaiki ketidakmampuan journal main yang disebutkan pada snapshot audit sebelumnya. Persistent `dompis_v3` tidak menerima migration 0012.

Saat perubahan phase-6 digabung dengan DASE pada satu branch, pertahankan SQL dan timestamp phase-6 pada tag `0008`–`0010`, pindahkan DASE origin ke tag `0011` dengan byte SQL dan timestamp tidak berubah, lalu selaraskan snapshot sesuai urutan dan buat snapshot akhir dari schema gabungan. Urutan fresh install dan pemeriksaan schema/hash telah lulus di disposable PostgreSQL. Dalam scratch gabungan, `drizzle-kit check` lulus, `generate` menyatakan tidak ada perubahan schema tersisa, dan SQL 0011 hasil generate identik byte-for-byte dengan DASE SQL yang telah dipindah. Integrasi ke main, pengujian journal pada main, dan pemeriksaan migrasi terhadap setiap baseline deployment masih terbuka karena schema/runtime Phase 6 belum digabung ke main. Jangan menjalankan journal setengah gabungan pada DB yang sudah ada atau menganggap migration tag tersimpan di PostgreSQL; Drizzle mencatat hash dan timestamp.

## Addendum scope Area 393 Workzone

Profil read-only database menemukan satu Area dengan 393 Workzone aktif. Kandidat LATERAL scratch dinaikkan dari dukungan 64 menjadi 512 Workzone; fixture 100k/393 lulus shadow parity dan rollup check. Pada mixed API+writer, kandidat lulus seluruh threshold 20 VU (300 request, 0 error) tetapi gagal 80 VU (1.077 request, 54 error; p95 List/Overview/Detail/Rekap/Semesta/WO HI 2.358/1.813/475/2.570/3.001/1.922 ms). Karena workload gagal pada 100k/393 di 80 VU, jangan eskalasi ke 500k/393 atau 200 VU sebelum optimasi dan pengulangan 80 VU berhasil. Perubahan masih di scratch dan belum layak diintegrasikan ke runtime.

## Retest broad scope setelah optimasi Semesta dan pool

Prototype scratch menghindari subquery Workzone set yang redundan pada Semesta dengan memfilter hierarchy langsung pada join yang sudah dipakai untuk authorization. Unit SQL-shape test, API summary oracle (total, lifecycle, KPI segment), filter/cursor parity dan rollup check lulus. Tiga profiled Semesta 20 VU run memberi median p95 1.939 ms, dibanding 2.749 ms pada tiga baseline; query mean median turun 13,9%. Hasil masih punya varians dan margin kecil ke ambang, jadi query belum siap dipromosikan.

Mixed API+writer unprofiled 80 VU pada 100k/393 membaik menjadi 1.161 request/7 error dengan p95 List/Overview/Detail/Rekap/Semesta/WO HI 485/913/807/1.315/2.338/1.342 ms, namun tetap gagal lima route. Pool 32 mengungguli 16 dan 48 pada eksperimen ini; pertahankan 32 sebagai benchmark baseline, bukan klaim production optimum. Jangan lanjut ke 200 VU atau 500k/393 sampai 80 VU lulus pada route set penuh dan parity hierarchy lengkap.
