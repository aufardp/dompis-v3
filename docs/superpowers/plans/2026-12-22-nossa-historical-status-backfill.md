# Pemeriksaan Status Historis NOSSA — Rencana Implementasi

> **Untuk pelaksana:** Gunakan skill `executing-plans` dan kerjakan tugas bertahap.

**Tujuan** — Segarkan status tiket Customer lama yang masih open di DOMPIS. Versi pertama mencakup tiket yang dilaporkan 1 Januari–30 November 2026 WIB.

**Arsitektur** — Admin membuat satu pekerjaan persisten melalui API. Worker NOSSA yang ada mencocokkan halaman sumber dengan tiket lokal dan menjalankan satu halaman ketika scheduler menyediakan waktu. Layar Sinkronisasi membaca progres dari database.

**Stack** — SvelteKit, Elysia, Bun, Drizzle, PostgreSQL dan gate NOSSA yang sudah digunakan polling.

**Spesifikasi rujukan** — [Data Contract](../../Data-Contract.md), [Sync Engine](../../Sync-Engine.md), [Security](../../Security.md), dan [rencana catch-up sebelumnya](2026-12-21-nossa-catch-up.md).

## Dua rentang tanggal

- **Bulan laporan** memilih tiket lokal dengan `operational_bucket = 'kpi_customer'`, `lifecycle = 'open'`, dan `reported_at` dalam rentang pilihan WIB, inklusif di awal dan eksklusif di akhir. Rentang awal 1 Januari hingga 1 Desember 2026 WIB (akhir eksklusif). Simpan snapshot ID kandidat secara bertahap, termasuk jumlah final setelah seleksi selesai. Rentang beberapa bulan membentuk satu pekerjaan dan satu pemindaian sumber.
- **Rentang perubahan status** menentukan halaman yang diminta ke `/nossa` dan `/nossa-closed`. Kontrak lokal menyatakan `date_from/date_to` memakai `Status_Date`. Misalnya tiket dilaporkan Agustus dan ditutup Desember dicari pada jendela Desember. Scan dari awal bulan laporan terawal (minimal 1 Januari 2026) sampai waktu batas yang dibekukan saat pekerjaan dibuat, dibulatkan ke detik WIB. Gunakan jendela bulanan administratif dengan posisi independen per endpoint. Jika provider kelak memverifikasi filter khusus `Reported_Date` pada kedua endpoint, ubah strategi di tahap desain agar bisa memindai langsung bulan laporan.
- Satu observasi valid dapat mengonfirmasi status. Kecocokan dilakukan lewat incident kanonis dan ID lokal kandidat. Endpoint, halaman kosong, atau akhir scan saja tidak menentukan lifecycle. Exit yang menemukan akhir halaman hanya berarti pemindaian berakhir berdasarkan respons yang diterima. Tiket tanpa observasi, versi konflik, dan subrentang yang tak bisa dipindai muncul di ringkasan. Antrean exact yang sudah ada tetap menangani pemeriksaan selanjutnya menggunakan anggaran bersama.
- Semua penulisan memakai proyeksi dan writer kanonis dengan pengaman versi untuk scan historis. Observasi lama tidak boleh menimpa perubahan yang lebih baru. Tie dengan status berbeda, timestamp tidak dapat diurutkan, atau status/tanggal yang tidak konsisten masuk kategori perlu verifikasi. Reopen berlaku hanya jika observasi lebih baru dan memenuhi aturan yang ada. Simpan dan tampilkan hasil agregat tanpa payload, rahasia, atau PII.

## 1. Kontrak sumber dan paginasi

**File** — Tambahkan `apps/worker/src/nossa-historical-window.ts` dan `nossa-historical-window.test.ts`. Gunakan `packages/contracts/src/nossa-window-request.ts`, scanner dan parser tanggal WIB yang ada.

- [ ] Tetapkan tipe jendela dengan resource, batas inklusif per detik WIB dan offset. `buildHistoricalWindows(from, cutoff)` membentuk jendela kalender per resource. Validasi floor Closed, maksimal 31 tanggal kalender, limit maksimal 1.000 dan offset terakhir 5.000.
- [ ] Buat fixture tiket Agustus dengan `Status_Date` Desember. Uji cutoff di tengah bulan, pergantian bulan, Januari sebelum floor, kedua resource, halaman penuh hingga offset 5.000, pengulangan incident, regresi urutan dan timestamp sama pada batas halaman.
- [ ] Pecah jendela padat atau tidak stabil menjadi dua interval berbatas detik yang berurutan, apabila batas presisi sumber mendukungnya. Jika tidak bisa dibagi atau bukti batas presisi tidak cukup, pertahankan jendela sebagai perlu verifikasi. Jangan menebak total dari `meta.count`. Simpan hasil yang valid dari halaman sebelumnya.
- [ ] Sebelum aktivasi produksi, pastikan semantik filter per endpoint lewat kontrak provider terbaru atau probe beranggaran yang disetujui. Gunakan contoh yang bulan laporan dan bulan perubahan statusnya berbeda serta observasi di batas WIB. Jika hasil bertentangan dengan kontrak, revisi window dan fixture sebelum mengaktifkan fitur.

## 2. Database dan penerapan observasi

**File** — `packages/db/src/schema.ts`, migrasi Drizzle baru, `packages/db/src/nossa-historical-scan.ts` beserta tes integrasi, dan adaptasi terbatas pada `packages/db/src/nossa-ticket-writer.ts`.

- [ ] Database menyimpan pekerjaan, kandidat unik per pekerjaan, dan jendela pemindaian. Pekerjaan menyimpan UUID, pembuat, batas laporan, cutoff, status, cursor seleksi kandidat, dan ringkasan. Jendela menyimpan resource, batas, offset, status, retry berikutnya, jumlah percobaan dan kode alasan aman. Tegakkan maksimal satu pekerjaan belum selesai. Klaim dengan lease yang kedaluwarsa dan token untuk menolak penyelesaian klaim lama setelah restart.
- [ ] Isi kandidat bertahap dengan keyset dan batas batch. Tiap kandidat menyimpan ID tiket dan hasil terakhir. `applyHistoricalPage` harus memeriksa token klaim, mencocokkan kandidat, dan menerapkan writer dalam transaksi yang sama dengan hasil kandidat serta checkpoint. Gunakan mode update-only dan pemeriksaan terbaru di dalam transaksi agar tiket yang tidak terdaftar atau berubah saat scan tidak tertimpa. Jika worker mati sebelum commit, halaman dapat diulang tanpa menggandakan event atau penghitung.
- [ ] Uji restart sesudah fetch/sebelum commit dan sesudah commit, perebutan klaim, retry, replay, kandidat di luar scope, CLOSED terbaru, reopen terbaru, versi lama, konflik dan halaman kosong. Lihat query plan seleksi kandidat dan matching pada volume representatif sebelum menambah indeks tiket. Batasi waktu query dan transaksi.
- [ ] Beri API grant minimum untuk kontrol dan agregat, serta worker grant minimum untuk seleksi dan progres. Migrasi additive. Audit menyimpan jenis aksi, ID pekerjaan, aktor dan waktu. Penulisan tiket tetap produksi melalui jalur NOSSA kanonis.

## 3. Scheduler dan perlindungan polling

**File** — `apps/worker/src/nossa-poll-scheduler.ts`, `apps/worker/src/nossa-historical-scan.ts`, tes unit dan integrasi scheduler, serta kontrak origin run bila origin `historical_review` diperlukan untuk telemetri.

- [ ] Jalankan kandidat dan halaman dalam giliran prioritas rendah setelah polling dan pekerjaan latar yang sudah jatuh tempo. Gunakan gate dan syarat sehat yang sama, termasuk lease, jarak request, cooldown, Retry-After dan auth pause. Hanya satu request sumber per giliran. Terapkan batas awal historis satu request per menit di dalam jatah latar bersama delapan per menit, yang juga termasuk dalam batas DOMPIS efektif maksimal 40 per menit. Simpan waktu eligibilitas historis supaya restart tidak menghapus jeda.
- [ ] Cek kembali slot sebelum fetch. Batasi HTTP dan baca body sesuai deadline, sisakan waktu untuk validasi dan commit, serta batasi operasi database. Saat slot habis, berhenti di checkpoint dan lanjutkan ketika tersedia. Saat 422, tandai kegagalan permanen rentang terkait. Untuk timeout, 429 atau 5xx gunakan backoff yang dibatasi dan lakukan probe ulang sesuai gate. Jeda ikut berlaku saat polling dijeda, terlambat atau tidak sehat.
- [ ] Uji simulasi open/closed yang jatuh tempo bersamaan, polling melebihi interval, slot sempit, pekerjaan latar lain aktif, timeout HTTP/DB, 429, 401, restart dan pemulihan. Buktikan polling mengambil slot pertama, giliran historis tidak melakukan burst, serta progres historis dapat nol ketika kapasitas habis. Risiko yang diuji meliputi latensi sisa request aktif, beban database dan kapasitas provider bersama.

## 4. API dan layar Sinkronisasi

**File** — `apps/api/src/nossa-historical-scan.ts`, registrasi di `apps/api/src/app.ts`, kontrak di `packages/contracts/src/nossa-historical-scan.ts`, `apps/web/src/routes/admin/sync/+page.svelte` dan komponen `HistoricalScanPanel.svelte` dalam direktori yang sama.

- [ ] Tambah `GET /api/admin/sync-control/historical-scans` untuk ringkasan pekerjaan terakhir dan progres bulanan. `POST` pada path yang sama menerima `{ fromMonth, toMonth }` (`YYYY-MM`, WIB, bulan yang sudah berakhir, floor Januari 2026) dan mengembalikan 202 dengan ID dan status. `PATCH /api/admin/sync-control/historical-scans/:id` menerima `{ action: 'pause' | 'resume' }`. Kembalikan 409 untuk pekerjaan ganda atau transisi tidak sah. Start dan resume memakai guard `sync.manage`, syarat superadmin dan pola origin, CSRF, reauth serta audit kontrol yang ada. Read dan pause juga memakai `sync.manage`, syarat superadmin, dan kontrol keamanan yang berlaku untuk aksi tersebut.
- [ ] Tambah panel **Periksa tiket lama** dengan bulan awal/akhir, konfirmasi dan tindakan Mulai/Jeda/Lanjutkan. Tampilkan bulan laporan dan jumlah kandidat, posisi perubahan status Open/Closed, terakhir berjalan, dan alasan sedang menunggu. Ringkasan kandidat menghitung kategori yang saling lepas dari hasil terakhir — terkonfirmasi ditutup, terkonfirmasi masih aktif, perlu verifikasi, dan belum ditemukan. Tampilkan gagal/parsial berdasarkan jendela secara terpisah dari hasil tiket. Gunakan komponen admin yang ada dan interval refresh status yang sudah tersedia.
- [ ] Uji 401/403, CSRF, validasi rentang, konflik request bersamaan, pause/resume serta konsistensi hitungan. Uji antarmuka keyboard dan mobile, termasuk muat ulang saat pekerjaan berjalan, pause ketika halaman aktif, dan keadaan menunggu polling.

## 5. Pengujian dan rollout

- [ ] Jalankan tes baru dengan source sintetis dan database disposable yang sudah dimigrasi. Sertakan E2E dari membuat pekerjaan sampai reload UI, restart worker, retry dan selesai parsial. Jalankan typecheck dan build API/web setelah implementasi.
- [ ] Ambil baseline fase polling saja dan bandingkan dengan pilot satu bulan laporan di beban sebanding. Ukur per stream p95 dan maksimum jarak siklus, durasi, keterlambatan terhadap waktu jatuh tempo, 429 provider, umur tiket baru serta tekanan DB. Ambang pilot awal yang diusulkan adalah kenaikan p95 jarak polling maksimal 15 detik per stream, nol 429 provider yang muncul saat pilot, dan jumlah sampel minimal 20 siklus per stream. Jeda lebih awal jika keterlambatan atau error berulang. Jangan menaikkan laju hingga ada hasil pilot yang memenuhi ambang.
- [ ] Perluas bertahap setelah pilot. Jika ingin mundur, jeda pekerjaan dan pertahankan checkpoint serta hasil yang sudah ditulis. Pekerjaan baru hanya mulai atas tindakan admin. Ukur jumlah request, jendela selesai parsial, kandidat terkonfirmasi dan sisa tanpa observasi sebelum mengestimasi penyelesaian backlog.

**Pengujian baseline yang sudah dilakukan** — 72 tes unit yang mencakup kontrak window, paginasi, merge, scheduler, gate, review, client, driver dan run lulus (242 assertion). Matriks pengujian fitur di atas disiapkan untuk tahap implementasi.

**Pengujian integrasi baseline** — Pada PostgreSQL sementara yang dimigrasikan, `nossa-poll-scheduler.integration.test.ts` dan `nossa-ticket-writer.test.ts` lulus (4 tes, 60 assertion). Sumber sintetis membuktikan polling Open/Closed berjalan sebelum review incident, respons 429 mengikuti gate bersama, dan replay writer tidak menggandakan perubahan. Pengujian ini belum mengukur dampak pekerjaan historis baru atau perilaku provider live.

## Catatan implementasi

- Implementasi menempatkan pengolahan halaman historis di worker, memakai writer kanonis yang menerima transaksi milik pemroses halaman. Skema, migrasi dan grant ada di paket database. Ini menjaga satu transaksi tanpa menambah proses atau pemetaan tiket baru.
- Satu giliran historis disediakan di rotasi pekerjaan latar agar antrean exact yang selalu terisi tidak membuat scan historis berhenti permanen. Polling tetap dijalankan lebih dulu. Slot waktu dan gate bersama membatasi semua request historis.
- Pengaman tambahan membatasi pemecahan menjadi 512 jendela per bulan per resource. Respons dengan Status_Date di luar jendela tidak diterapkan, dan subrentang ditandai perlu diperiksa. Tanggal lengkap tetap berbasis kontrak lokal dan kelengkapan offset bersifat best effort.
- Pilot NOSSA live, pengukuran baseline produksi, dan penerapan migrasi di database operasional masih menjadi langkah rollout.
