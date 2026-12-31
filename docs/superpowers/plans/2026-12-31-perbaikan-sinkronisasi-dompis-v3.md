# Rencana implementasi perbaikan sinkronisasi DOMPIS V3

**Tujuan.** Rentang yang bermasalah selalu punya status dan jalur tindak lanjut, polling rutin mendapat prioritas yang terukur, dan operator dapat mendiagnosis serta memulihkan pekerjaan dengan akses yang sesuai.

**Arsitektur.** Pertahankan scheduler dan request gate NOSSA yang sudah ada. Tambahkan penyimpanan tugas retry untuk subrentang Recovery Window, lalu gunakan status persistennya untuk discovery, pemantauan, dan tindakan operator. Perbaikan Historical Scan dan pelaporan kegagalan dapat dikirim terpisah setelah lulus pengujian masing-masing.

**Dasar.** [Audit VPS 31 Desember 2026](../../audit/audit-dompis-v3-2026-12-31.md) dan checkout `fb0e2a1`. Stack tetap Bun, TypeScript, Elysia, PostgreSQL, Drizzle, dan SvelteKit. Rencana ini mencakup sembilan temuan audit. Jumlah pekerjaan terdampak, ketepatan jadwal, versi proses aktif, dan latensi produksi masih perlu diukur. Kelengkapan snapshot QOSMIC berada di luar lingkup rencana.

## Urutan pengiriman

Migrasi `0060_nossa_recovery_retries.sql` dan flag `NOSSA_RECOVERY_RETRY_ENABLED` menyiapkan rollout bertahap. Daftar ringkas kini memprioritaskan window incomplete. Daftar `needs_review` mempunyai pagination tersendiri. Run lama ditampilkan untuk pemeriksaan selama kepemilikannya belum bisa dipastikan. [Panduan operasi retry](../../synchronization/Sync-Failure-Recovery.md)

| Tahap | Temuan | Hasil yang dapat diterima |
| --- | --- | --- |
| 0. Baseline | Semua | Ukuran backlog, umur gap, ketepatan polling, dan batas pengukuran tercatat per lingkungan. |
| 1. Pemulihan gap | RW-01, RW-02 | Subrentang gagal dapat diproses ulang setelah cursor utama selesai. Discovery berulang menghasilkan satu jalur pemulihan untuk subrentang yang sama. |
| 2. Historical Scan | HS-01 | Window siap jalan didahulukan. Job tetap menunggu ketika seluruh window pending dalam cooldown. |
| 3. Monitoring dan kontrol | MON-01, QUEUE-01 | Masalah lama tetap terlihat, status menunggu jelas, dan retry operator terlindungi. |
| 4. Diagnosis kegagalan | ERR-01 | Penyebab DB dibedakan dengan kode aman. Run lama tanpa kemajuan dapat ditelusuri. |
| 5. Polling dan pemerataan | POLL-01, LEASE-01, WATCH-01 | Data lateness, waktu commit, dan umur antrean mendasari keputusan penjadwalan, lease, serta fairness. |

## Keputusan lintas tahap

- Pertahankan prioritas Open dan Closed, kuota request bersama, ukuran pool, serta batas pekerjaan latar. Gunakan fixture upstream sintetis dan PostgreSQL disposable untuk uji perubahan. Audit produksi mengikuti batas baca-saja yang disepakati.
- `observed_end` berarti pemindaian mencapai akhir dan `coverage_unproven` tetap berlaku jika cakupan belum terbukti. Hasil pemindaian, hasil penyimpanan, dan status tindak lanjut memiliki indikator masing-masing. Kode error baru harus aman ditampilkan dan kompatibel dengan API lama.
- Tulis tiket melalui canonical writer dengan validasi, aturan konflik, dan upsert incident yang berlaku. Retry recovery tidak mengubah lifecycle berdasarkan respons kosong dan tidak memicu penghapusan tiket. Perubahan checkpoint harus terlindungi terhadap pekerja yang kehilangan claim.
- Request HTTP berjalan di luar transaksi PostgreSQL. Gunakan claim pendek, timeout yang dibatasi, dan transaksi penyelesaian yang memeriksa token. Indeks tambahan perlu bukti `EXPLAIN`, biaya tulis, dan rencana rollback.
- API pemantauan mengembalikan agregat dan metadata operasional yang telah diizinkan. Gunakan parameter terikat dan filter yang divalidasi. Payload tiket, SQL mentah, DSN, credential, serta `error.message` dari database tidak masuk log, audit event, atau respons.

## Tahap 0 — Tetapkan baseline

- [ ] Catat commit checkout dan proses aktif, versi Bun/PostgreSQL, status worker, skema recovery, dan runtime role. Ambil snapshot baca-saja yang terbatas waktu dengan identitas koneksi terverifikasi. Jika koneksi produksi belum tersedia, tandai kolomnya belum terukur dan lanjutkan pengembangan dengan fixture.
- [ ] Ambil agregat per stream untuk window pending, retryable, incomplete di akhir cursor, dan umur unresolved tertua. Ambil aktivitas Open/Closed dan error code dalam jendela terbaru. Gunakan katalog untuk estimasi tabel besar dan hindari pemindaian berulang. Dari data yang tersedia, pisahkan volume backlog dari jumlah tiket terdampak yang belum diketahui.
- [ ] Simpan baseline staging untuk durasi polling, lateness, error, request per menit, backlog age, write latency, aktivasi gate, dan API p95. Jalankan fixture yang sama untuk kandidat. Target awal yang diusulkan adalah tidak ada tambahan missed poll akibat recovery dan regresi p95 API serta durasi polling maksimal 5% pada workload sebanding. Nilai ambang ini harus ditinjau terhadap variasi baseline sebelum dipakai sebagai gate produksi.

## Tahap 1 — Perbaiki Recovery Window dan discovery

**File utama.** `apps/worker/src/nossa-reconciliation.ts`, `apps/worker/src/nossa-poll-scheduler.ts`, `apps/worker/src/nossa-runtime-config.ts`, `packages/db/src/schema.ts`, migration Drizzle additive, `scripts/provision-local-database-roles.sql`, dan `apps/worker/src/nossa-reconciliation.integration.test.ts`.

- [ ] Tambah tabel tugas retry subrentang dengan UUID, FK ke window, batas setengah terbuka `[start_at, end_at)`, reason terkontrol, attempts, `retry_at`, `lease_token`, `lease_until`, `last_run_id`, dan status `queued`, `running`, `split`, `resolved`, atau `needs_review`. Gunakan identitas unik `(window_id, start_at, end_at)`. Pertahankan unique key window `(stream, end_at)`. Role worker memperoleh izin sesuai operasi yang dipakai. Jalankan skenario migrasi maju dan rollback versi aplikasi pada database disposable.
- [ ] Saat scan utama menemukan subrentang bermasalah, simpan tugas dan kemajuan cursor dalam transaksi metadata yang sama dengan finalisasi claim. Retry memakai jatah Recovery Window yang ada dan dapat diklaim meski cursor induk sudah di akhir. Satu giliran tetap satu slot latar. Beri kesempatan terbatas pada antrean lama dan scan baru saat keduanya memiliki pekerjaan siap.
- [ ] Untuk hasil yang masih perlu dipecah, ubah status tugas menjadi `split` dan antrekan dua subrentang anak dalam transaksi yang sama. Hanya tugas ujung percabangan yang dapat diklaim dan dihitung sebagai unresolved. Untuk kegagalan yang bisa dipulihkan, usulkan tiga retry otomatis pada jeda 1, 5, dan 15 menit sejak kegagalan sebelumnya. Setelah retry ketiga gagal atau rentang jenuh sudah di batas minimum, tandai `needs_review`. Hormati `Retry-After` atau cooldown global yang lebih lama. Penundaan karena gate, auth, atau jadwal polling tidak memakai anggaran retry. Hasil tanpa penolakan dapat menutup pekerjaan tindak lanjut lokal dengan status pemindaian `observed`.
- [ ] Terapkan claim atomik dengan `SKIP LOCKED` dan token. Penyelesaian hanya sah dengan token pemilik aktif. Transaksi writer dan checkpoint yang terpisah harus aman direplay, termasuk saat restart sesudah write commit. Perubahan observasi identik tidak menambah versi atau status event. Jika dua anak masih punya pekerjaan aktif, status induknya tetap menunjukkan tindak lanjut.
- [ ] Alihkan unresolved lama dari JSON ke tugas retry secara bertahap dan idempotent, termasuk window yang cursor-nya sudah habis. Mulai dengan usulan 50 window per putaran maintenance. Jika batas historis tidak valid, tampilkan untuk tinjauan operator. Jaga metadata lama tetap terbaca selama perpindahan dan hitung satu kali per subrentang. Aktivasi pemrosesan dapat dinonaktifkan secara terpisah agar rekaman dan checkpoint tetap tersimpan saat rollout dihentikan.
- [ ] Perbarui discovery agar rentang yang sudah dimiliki window bermasalah mengaktifkan atau memastikan tugas retry yang sah, termasuk window lama. Window dengan tindak lanjut yang sudah mencapai batas tetap terlihat sebagai `needs_review`. Untuk gap baru yang hanya sebagian tumpang tindih, buat pekerjaan untuk sisa rentang yang belum dimiliki dan tangani konflik `ON CONFLICT` tanpa membuang bagian yang belum terdaftar. Validasi juga jalur legacy saat mode gap discovery baru tidak aktif. Jangan menggunakan retry discovery untuk memulai ulang pekerjaan yang sudah mencapai batas percobaan.
- [ ] Uji satu rejected row di tengah window, window `incomplete` lama, import ulang, gap yang berbagi `end_at` tetapi lebih lebar, overlap parsial, split minimum, gate cooldown, restart, claim bersamaan, dan hasil dari token kedaluwarsa. Kriteria lulus adalah setiap subrentang tercatat sebagai antrean aktif, hasil pemindaian yang ditangani, atau pekerjaan untuk operator. Tidak ada penggandaan retry, versi tiket, dan event status.

## Tahap 2 — Perbaiki pemilihan Historical Scan

**File utama.** `apps/worker/src/nossa-historical-scan.ts` dan `apps/api/src/nossa-historical-scan.integration.test.ts` atau fixture worker historis jika diperluas untuk menguji claim.

- [ ] Pilih window `pending` yang `retry_at`-nya kosong atau sudah due sebelum `ORDER BY ... LIMIT 1`. Jika tidak ada kandidat siap, cek apakah masih ada window pending. Jika masih ada, kembalikan kondisi menunggu dan jadwalkan setelah waktu due paling awal sesuai pembatas job. Finalisasi `partial` atau `finished` hanya jika seluruh window sudah mencapai state terminal.
- [ ] Uji A cooldown dengan B dan C siap, semua pending cooldown, dan job berisi kombinasi observed serta unresolved. Sertakan kondisi pause dan lease lama. Lulus jika B atau C berjalan tanpa menunggu A dan job tidak selesai prematur.

## Tahap 3 — Perjelas backlog dan amankan retry operator

**File utama.** `apps/api/src/sync-alerts.ts`, `apps/api/src/nossa-full-open-recovery.ts` sebagai pola kontrol, `apps/web/src/routes/admin/sync/+page.svelte`, `packages/db/src/sync-ingestion-batches.ts`, `apps/api/src/nossa-incident-batches.ts`, dan `apps/web/src/routes/admin/nossa-ingestion/+page.svelte`.

- [ ] Tambahkan total tugas recovery per status, oldest unresolved, overdue retry, dan jumlah pekerjaan yang perlu operator. Tampilkan daftar prioritas `needs_review` lalu overdue, dengan keyset cursor yang stabil hingga window lama tetap bisa dijangkau. Pertahankan daftar penghujung terbaru untuk histori. Hitung agregat dari metadata recovery menggunakan query terbatas dan ukur biaya refresh pada interval dashboard saat ini.
- [ ] Sediakan retry untuk satu tugas yang `needs_review` pada tiap permintaan. Terapkan `sync.manage`, Superadmin aktif dan scope global, akses halaman, pemeriksaan Origin/CSRF, serta verifikasi kata sandi mengikuti pola endpoint yang ada. Periksa ulang otorisasi dan kepemilikan state di transaksi mutasi. Gunakan revision atau compare-and-set, audit atomik, dan respons idempotent terhadap request yang diputar ulang. Aksi ini hanya mengantrekan pekerjaan dengan jatah yang sudah ada.
- [ ] Perluas label incident yang saat ini sudah menunjukkan “Menunggu retry” pada detail. Paparkan waktu kesiapan dan alasan aman dari backend saat item ditunda. Gunakan proyeksi status `menunggu polling`, `menunggu retry`, atau `sedang diproses` pada ringkasan dan item. Pertahankan kontrak status tersimpan terlebih dahulu, karena claim, cancel, expiry, dan CSV memakai field yang sama.
- [ ] Uji satu window bermasalah yang lebih lama daripada 20 window terbaru, pagination stabil, dan statistik tanpa penghitungan ganda saat impor backlog. Uji 403 untuk role/scope, sesi atau CSRF yang tidak sah, konflik state, replay dua request, serta rollback apabila audit gagal. Untuk incident, uji gate, timeout, expiry, pembatalan, dan fase Closed yang harus bertahan pada percobaan berikutnya.

## Tahap 4 — Klasifikasikan error dan identifikasi run yatim

**File utama.** `apps/worker/src/nossa-sync-run.ts`, `apps/worker/src/nossa-poll-scheduler.ts`, `apps/worker/src/nossa-run-telemetry.ts`, `apps/api/src/sync-control.ts`, dan fixture pengujian sync run yang sudah ada.

- [ ] Catat fase `fetch`, `writer`, atau `finalize` dan klasifikasi exception dari allowlist, termasuk putus koneksi, statement timeout, lock timeout, deadlock, constraint, writer busy, dan kegagalan internal. Pertahankan perlakuan `csv_database_busy` dan error upstream. Catat run ID dan kode aman jika pencatatan terminal ke database gagal.
- [ ] Tampilkan run yang masih `running` melewati anggaran waktu sebagai perlu diperiksa. Ubah run menjadi abandoned hanya setelah ada bukti kepemilikan berakhir, misalnya lease atau identitas worker yang sudah digantikan. Jika mekanisme kepemilikan belum cukup, pertahankan deteksi baca-saja. Recovery run tidak boleh mengubah tiket yang sudah berhasil commit atau memajukan coverage.
- [ ] Uji setiap kategori error dengan fault injection. Sertakan putus koneksi setelah commit dan sebelum finalisasi. Verifikasi bahwa kasus dapat dibedakan tanpa kebocoran data dan bahwa run yang masih dimiliki tidak ditandai abandoned.

## Tahap 5 — Tingkatkan performa dengan data

**File utama.** `apps/worker/src/nossa-poll-scheduler.ts`, `apps/worker/src/nossa-request-gate.ts`, `apps/worker/src/nossa-full-open-recovery.ts`, `apps/worker/src/nossa-historical-scan.ts`, `apps/worker/src/nossa-reconciliation.ts`, dan harness di `scripts/benchmark-sync-*` sesuai skenario.

- [ ] Catat waktu jadwal Open/Closed, waktu mulai, lateness, durasi fetch, gate wait, durasi write dan finalisasi, serta overrun pekerjaan latar. Pisahkan startup dari polling reguler. Gunakan log agregat atau counter yang sudah ada agar pengukuran tidak menulis row untuk setiap metrik. Bandingkan Open lambat, Closed lambat, gate tertahan, DB lock, RSS, dan HTTP 401/429/5xx pada workload yang sama.
- [ ] Ukur sisa lease saat komit, claim hilang dan jumlah replay. Generator latensi pada fixture harus membuktikan bahwa pekerja lama tidak dapat menyelesaikan checkpoint setelah claim diambil ulang. Sesuaikan deadline total dan margin commit hanya jika sampel menunjukkan overrun. Mulai dari pengurangan jatah recovery atau timeout per tahap sebelum mempertimbangkan perubahan durasi lease atau concurrency.
- [ ] Kelompokkan umur backlog Ticket Watch berdasarkan fase, reason, dan status verifikasi. Uji lebih dari 64 kandidat, termasuk kandidat yang terus gagal dan Closed yang tertunda. Ubah pemerataan claim hanya jika terjadi starvation yang terukur. Bandingkan umur p95, usia pekerjaan tertua, request per hasil, dan biaya query sebelum menentukan model fairness.
- [ ] Bandingkan normal operation, operasi dengan retry, serta retry bersama trafik API dan Semesta Export. Ulangi minimal tiga kali dalam lingkungan yang sama, bergantian baseline dan kandidat. Laporkan p50/p95/p99, ukuran sampel, error, polling terlambat, throughput, koneksi, WAL, lock wait, dan biaya query dashboard. Bun 1.5.0 dapat diuji sebagai dimensi terpisah dengan source, dataset, dan konfigurasi identik. Benchmark query baca lokal terdahulu belum mewakili beban retry ini.

## Kriteria rilis dan rollback

- [ ] Jalankan fixture relevan terhadap PostgreSQL disposable dengan mock NOSSA. Jalankan `bun run typecheck`, `bun run build`, serta pemeriksaan migration dan grant untuk tahap yang memakai schema baru. Pastikan count audit, revisi tiket, dan event status setelah replay sesuai fixture. Catat hasil aktual per tahap.
- [ ] Terapkan migrasi additive sebagai langkah terpisah pada rollout yang disetujui. Validasi versi lama masih dapat berjalan dengan schema tambahan. Mulai dengan jalur retry nonaktif, konfirmasi jadwal Open/Closed, lalu canary dengan jatah satu request recovery per menit di dalam budget latar yang berlaku. Tinjau ukuran backlog lama sebelum aktivasi bertahap.
- [ ] Hentikan canary jika muncul missed poll akibat recovery, error writer yang meningkat, regresi melampaui anggaran yang disepakati, backlog membesar tanpa kemajuan, atau checkpoint tidak konsisten. Matikan jalur retry tambahan dan, jika perlu, pulihkan versi aplikasi. Pertahankan tabel baru, tugas retry, histori, dan tiket yang sudah ditulis. Saat fitur kembali aktif, lanjutkan dari state persisten yang sama.
