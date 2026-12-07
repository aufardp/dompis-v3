# DASE — Scheduler admission dan sinyal operasional

### Persisted request gate (kode baru, belum aktif di worker yang berjalan)

`sync_request_gate` menyimpan `next_allowed_at`, lease, auth pause, consecutive failures, dan circuit cooldown untuk satu key provider. Readiness worker kini mensyaratkan hak SELECT dan UPDATE kolom yang dibutuhkan; privilege test pada disposable database membuktikan worker tidak memiliki INSERT/DELETE. Kode mengeluarkan event tersanitasi `nossa_request_gate_failed` dengan phase admission/completion saat DB gate gagal. Metrics yang masih perlu ditambahkan sebelum rollout: `request_gate_wait_ms`, `request_gate_admitted`, `request_gate_lease_expired`, `request_gate_auth_paused`, `request_gate_circuit_open`, dan `request_gate_retry_after_seconds`. Jangan memasukkan URL, incident, API key, header, raw response, atau error database mentah ke event.

Health harus menjadi `degraded` ketika auth pause aktif atau admission database gagal; `delayed` ketika `next_allowed_at`/lease terus menahan request dan coverage lag melewati ambang; `recovering` selama circuit recovery probe; dan `failed` bila gate row hilang/tidak dapat dibaca. Status row gate sendiri belum dipublikasikan ke endpoint health dan belum memiliki alert integration, sehingga monitoring production readiness masih NOT TESTED.

## Snapshot runtime lokal dan metadata coverage

Snapshot read-only `dompis_v3` pada 2026-12-06 menunjukkan worker development aktif, dengan run NOSSA dan NOSSA Closed berstatus `partial`. Dalam agregat 24 jam yang diperiksa, tidak ada rejection; alasan partial yang terlihat mencakup `coverage_unproven`, `transport_exhausted`, `invalid_response`, `repeated_incident`, dan `review_page_budget`. Pada snapshot 24 jam berikutnya, 826 run memiliki `window_from`/`window_to` NULL, padahal kolom tersebut tersedia. Jumlah run berubah saat worker berjalan, jadi angka ini adalah snapshot, bukan total tetap.

Snapshot read-only berikutnya pada 17:55 WIB, lookback dua jam, mencatat stream `nossa_closed`: 88 run `coverage_unproven` (193 page, 140.243 observation) dengan p95 durasi 23,51 detik; 67 run `transport_exhausted` (tanpa page/observation) dengan rata-rata 45,68 detik dan p95 46,51 detik. Untuk stream `nossa`: 246 run `coverage_unproven` (432 page, 211.078 observation), serta 9 `transport_exhausted`. Semua run pada agregat itu memiliki bound window NULL; rejection count nol. Schema database runtime saat snapshot tidak mencatat job origin, sementara scheduler memakai stream yang sama untuk polling 24 jam, weekly review per jam, dan lookup incident. Karena itu angka tersebut tidak dapat diatribusikan ke satu job/window. Client mencoba maksimal tiga kali dengan timeout 15 detik per attempt; durasi gagal ~46 detik konsisten dengan timeout berulang, tetapi tidak membuktikan ukuran window sebagai penyebab.

Kesimpulan operasional terbatas: stream closed mengalami failure transport berulang yang mahal dan perlu investigasi per job origin. Kandidat eksperimen berikutnya membandingkan window dengan sub-window yang lebih kecil memakai fixture/mock terlebih dahulu; live probe hanya setelah request budget disetujui. Pemecahan saat timeout belum diterapkan karena bisa memperbesar konsumsi GET serta menunda open polling. Current scheduler dan worker tetap berjalan tanpa perubahan.

State checkpoint review pada snapshot yang sama menunjukkan weekly review masih memproses stream open dengan horizon tersimpan hingga 17:09 WIB 4 Desember, sekitar dua hari sebelum waktu snapshot. Ini hanya posisi kerja review, bukan bukti bahwa seluruh sumber sebelum waktu tersebut telah tercakup. Catatan audit lama menyebut migration `0008_stale_corsair` sebagai entry ke-12; koreksi lineage pada 2026-12-07 memulihkan SQL/snapshot Phase 6 persis sebagai `0008`–`0010` dan menempatkan migration DASE origin sebagai `0011_stale_corsair`, mempertahankan hash dan timestamp database. Rangkaian `0000`–`0011` serta gate `0012_mixed_hawkeye` kini fresh-installed/replayed pada database disposable. Migration 0012 belum diterapkan ke persistent `dompis_v3`; worker masih berjalan dengan process image lama. Historical origin/window tidak diisi ulang karena tidak dapat dipastikan.

`runNossaSyncStream` kini menyimpan batas efektif request pada baris `sync_runs`: date-only mengubah batas akhir inklusif menjadi akhir hari, timestamp diparse sebagai waktu sumber WIB lalu disimpan sebagai UTC, dan exact incident lookup tetap tanpa window. Integrasi pada database disposable `dompis_v3_test_sync_window_20261206` membuktikan batas `2026-12-01 00:00:00`–`2026-12-02 00:00:00` tersimpan sebagai `2026-11-30T17:00:00Z`–`2026-12-01T17:00:00Z`. Run tetap `partial` (`coverage_unproven`); metadata ini tidak meningkatkan bukti completeness.

Worker lokal tidak direstart untuk memuat perubahan ini. Run yang dibuat oleh proses lama tetap tidak memiliki window/origin; kode baru akan mengisi keduanya setelah worker dimulai ulang. Tidak ada perubahan ticket, GET upstream, atau rollout pada pekerjaan metadata ini.

### Snapshot terbaru dan sebab transport tersanitasi

Snapshot read-only `dompis_v3` pukul 06:05 WIB, 2026-12-07, lookback dua jam: `closed` memiliki 71 `transport_exhausted` dan 33 `coverage_unproven`; `open` memiliki 131 `invalid_response` dan 176 `coverage_unproven`. Pada 12 run terakhir yang gagal/partial dalam 15 menit, semua `origin` masih NULL. Run terbaru `invalid_response` menyimpan nol page/fetched; sebagian run `coverage_unproven` berhasil memproses beberapa ribu row. Ini membuktikan error berulang pada snapshot runtime, tetapi tidak mengidentifikasi request/job penyebabnya. `invalid_response` berasal dari proses lama dan tidak memuat alasan validator; origin NULL konsisten dengan worker yang belum memuat kode metadata baru.

Client DASE yang belum dimuat oleh worker sekarang mengembalikan kategori transport aman (`transport_timeout`, `transport_dns`, `transport_connection`, `transport_tls`, atau fallback `transport_exhausted`) hanya setelah retry habis. Pesan exception, URL, header, dan payload tidak disimpan. Dua regression test memastikan timeout dan DNS tetap terklasifikasi tanpa membocorkan pesan. Kategori baru belum teramati pada runtime; perlu restart yang terkoordinasi dan request budget bersama sebelum menggunakannya untuk menyimpulkan akar masalah. Tidak ada upstream GET pada snapshot ini.

### Rincian validator untuk response gagal

Snapshot read-only sekitar 18:58 WIB, lookback satu jam: `nossa_closed` memiliki 13 run `coverage_unproven` (68 page, 62.920 fetched, p95 23,74 s) dan 35 `transport_exhausted` (0 page/fetched, mean 46,51 s). `nossa` memiliki 92 `coverage_unproven` (171 page, 87.276 fetched, p95 23,62 s) serta 64 `invalid_response` (0 page/fetched, mean 1,36 s, p95 2,99 s). Semua 204 run memiliki window bounds NULL dan rejection nol. Ini snapshot run, bukan request GET; sumber stream tidak menunjukkan job origin.

Kode lama mencampur malformed JSON dan seluruh validator failure sebagai `invalid_response`, jadi akar 64 run tak bisa dipastikan retrospektif. API client kini mengembalikan reason code statis tersanitasi dari validator (contoh `invalid_json`, `invalid_metadata`, `invalid_row_alias`, `exact_incident_row_mismatch`) tanpa menyimpan body, header, atau row. Worker development kemudian direstart untuk memuat kode baru. Snapshot read-only 07:07 WIB menunjukkan `weekly_review` open berstatus partial dengan `error_code=row_rejected`, `pages=1`, `fetched=1`, `rejected=1`; agregat karantina memiliki satu `invalid_source_field` dan `payload IS NULL`. Ini membuktikan kategori dan redaksi payload pada runtime untuk satu row, tetapi tidak membuktikan satu halaman live yang memuat row valid sekaligus invalid. Integration test disposable membuktikan skenario campuran secara terpisah. Pada snapshot yang sama, request `nossa_closed` incident review timeout tanpa page, dan polling lain tetap `coverage_unproven`. Angka merupakan snapshot run, bukan hitungan GET atau bukti kelengkapan upstream.

Snapshot PostgreSQL terpisah setelah migration metadata: `dompis_v3` memiliki 12 migration rows, ukuran 6.184 MB, satu sesi `dompis_worker`, perkiraan 1.211.541 row `tickets` dan 3.633 row `sync_runs` dari statistik tabel. Row estimates dapat tertinggal dan bukan ukuran akurat ingest; migration row count dan sesi worker dihitung langsung. Proses worker lama masih berjalan sehingga run baru belum mengisi origin.

## Prototype request admission

`scripts/dase/request-admission.ts` memodelkan satu state per key. Simpan state secara atomik sebelum request keluar. Prototype menguji slot 3 detik, timeout transport 15 detik dan satu attempt aktif. Pengujian memakai clock buatan. Saat dua antrean terus siap, 3 dari 10 giliran diberikan ke review dan 7 ke live. Slot kosong dapat dipakai lane lainnya. Angka ini adalah konfigurasi fixture, bukan penetapan budget per lane untuk produksi.

- 429 menyimpan batas tunggu per key dalam jam absolut. Setelah state dimuat ulang, kedua lane masih harus menunggu. 401 menyimpan status paused. Perubahan credential atau pemulihan manual perlu otorisasi operasional untuk membuka kembali key.
- 422 selesai sebagai error job tanpa loop retry pada request itu. Setelah tiga timeout/5xx berturut-turut, gate membuka waktu tunggu 30 detik. Setelah itu hanya satu recovery probe bisa berjalan. Respons berhasil mereset hitungan.
- Timeout dimulai setelah hak kirim diperoleh. Penyelesaian transport untuk attempt yang masih memiliki token boleh dicatat setelah deadline. Hasil terlambat dari attempt yang sudah diganti ditolak. State rusak ditolak sebelum admission.

```sh
bun --no-env-file test scripts/dase/request-admission.test.ts
```

Enam tes dan 34 assertion lulus. Tes batas timeout mula-mula gagal karena callback transport tepat pada deadline ditolak sebagai stale. Prototype sekarang menerima hasil transport untuk attempt yang tokennya masih aktif.

## Sinyal dan tindakan operator

| Sinyal | Makna | Tindakan |
|---|---|---|
| Heartbeat dan lease age | Proses atau pemilik jadwal masih terlihat | Pisahkan proses mati dari run yang lama. Periksa token pemilik sebelum mengambil alih. |
| Queue delay vs request RTT | Waktu menunggu slot berbeda dari waktu transport | Jika delay tinggi dan RTT stabil, tinjau prioritas atau biaya retry. |
| 401 / auth paused | Client berhenti retry request; production scheduler mem-pause semua lane dalam proses tersebut setelah satu 401 dan mengeluarkan satu structured error. Pause bertahan sampai worker direstart. | Perbaiki credential melalui prosedur operasional, lalu restart worker terkoordinasi. Pastikan tidak ada restart loop yang mengulang credential invalid. Dynamic unpause dan integrasi alert belum tersedia. |
| 429 / next allowed time | Provider membatasi request. Unit test limiter produksi membuktikan `Retry-After` dari resource satu menunda request resource lain melalui instance limiter yang sama; cooldown in-memory dan per proses. | Tunda request lewat limiter bersama. Pantau cooldown berulang; fencing lintas proses dan durability saat restart masih belum ada. |
| Circuit dan recovery attempt | Process-local limiter lama membuka circuit setelah 3 kegagalan selama 30 detik. Adapter worktree kini juga menyimpan kegagalan/cooldown pada shared PostgreSQL gate. Disposable integration membuktikan setelah tiga 502 hanya satu session menjalankan recovery probe; saat probe gagal, contender sesi lain mendapat synthetic circuit response tanpa transport. | Worker runtime belum memakai migration/adaptor baru. Tidak ada metric/alert health integration; recovery pada cooldown 30 detik default belum diuji (cross-process exclusivity fixture memakai cooldown 2 detik). Pastikan run tetap partial saat circuit menutup request. |
| Last successful HTTP, last commit, coverage verified | Tiga jam dengan arti berbeda | Tampilkan freshness dan gap secara terpisah. HTTP 200 tidak membuktikan semua data tersimpan. |
| Unresolved window, reason, age dan oldest gap | Bagian source belum bisa dipastikan lengkap | Jalankan review terjadwal dengan budget terbatas. Satu detik jenuh perlu bukti provider atau jalur audit lain. |
| Conflict, quarantine, unmapped Workzone, GAMAS pending | Masalah kualitas data | Pakai agregat dan reason yang diizinkan. Jangan tampilkan credential atau payload. |

API health saat ini memisahkan status run terakhir dari `lastSuccessfulAt`, dan UI menampilkan keduanya. Label “data segar” hanya mengacu pada run sukses terakhir dalam ambang waktu; ia bukan klaim coverage. Belum ada waktu/interval coverage terverifikasi yang disimpan, jadi operator tidak boleh menurunkan status lengkap dari label freshness. Sampai bukti per-window dibuat durable, `partial` dan coverage tidak terverifikasi harus tetap diperlakukan sebagai kondisi berbeda dari freshness.

Implementasi produksi masih perlu pengukuran fairness saat recovery dan job panjang, konfigurasi key pause, time source konsisten lintas proses, dan lease pengiriman. Row lock dapat mengamankan pemilihan slot. Untuk membuktikan tidak terjadi request overlap ketika proses terhenti di antara commit claim dan pengiriman, perlu uji terhadap lease kedaluwarsa, proses yang hidup lagi, dan provider yang terus memproses setelah timeout. Prototipe tidak menjalankan jaringan dan tidak mengubah scheduler aktif.

## Uji slot atomik pada PostgreSQL

`scripts/check-sync-request-admission.ts` memakai dua koneksi pada database disposable `dompis_v3_test_dase_admission` di klaster privat port 55473. Kedua koneksi mencoba mengambil slot key fixture pada jam model yang sama. Transaksi mengunci satu row state dengan `SELECT … FOR UPDATE` dan menyimpan state sebelum commit. Satu koneksi memperoleh slot dan satu menunggu. Respons model 429 menulis cooldown 120 detik. Setelah kedua koneksi ditutup dan dibuat koneksi baru, admission masih ditolak pada milidetik sebelum batas dan kembali diizinkan tepat pada batas.

```sh
bun --no-env-file scripts/check-sync-request-admission.ts
```

Set `DASE_ADMISSION_DATABASE_URL` ke database disposable pada socket privat. Percobaan pertama menemukan JSON yang tersimpan sebagai string. Setelah binding eksplisit dari text ke JSONB dan assertion bentuk object, uji lulus. Database fixture dihapus. Eksperimen ini membuktikan serialisasi state dan reconnect pada klaster yang sama. Belum menguji restart PostgreSQL atau fencing proses pada request sungguhan.
