# Monitoring GAMAS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Menampilkan induk GAMAS aktif yang baru dilaporkan di paling atas dan menyediakan detail dampak, penyebab, serta pemulihan yang dapat ditelusuri.

**Architecture:** Worker NOSSA meneruskan data melalui writer kanonis. PostgreSQL dan API membaca daftar serta detail dalam cakupan akun. SvelteKit menggunakan SSE revisi tiket untuk memuat ulang hasil yang terlihat.

**Tech Stack:** SvelteKit, Elysia, Bun, Drizzle, PostgreSQL.

**Spec:** [Monitoring GAMAS](../../Monitoring-GAMAS.md#rancangan-generasi-berikutnya).

## Global Constraints

- Gunakan proses API dan worker yang ada, satu gate NOSSA dan batas vendor 50 request per menit per API key. Polling rutin tetap mendapat prioritas.
- Pertahankan incident dan UUID tiket, aturan merge versi/status, serta perubahan status berbasis observasi sumber.
- Pertahankan klasifikasi KPI dan bucket operasional. GAMAS menggunakan jenis kanonis dan relasi yang tercatat.
- Terapkan `tickets.read` dan cakupan organisasi di server pada setiap endpoint. SSE membawa revisi tanpa incident, status, atau detail wilayah.
- Gunakan fixture sintetis. Pemeriksaan NOSSA secara live membutuhkan anggaran dan kredensial yang telah diotorisasi.

## Review Focus

- Tiket lama yang baru diimpor tetap memakai tanggal laporan NOSSA.
- Pengguna melihat perubahan di halaman pertama tanpa kehilangan fokus atau detail terbuka.
- Payload exact lookup dengan `is_induk=false` dapat berasal dari induk.
- Detail induk dan total anak NOSSA harus mengikuti batas akses.
- Bagian data yang kosong, metrik yang berbeda dan token perangkat ganda bisa terjadi pada satu gangguan.

### 1. Daftar terbaru dan baseline

- [ ] Rekam rencana kueri dashboard dan anak memakai `EXPLAIN (ANALYZE, BUFFERS)` pada data representatif dengan akun global dan scoped. Ukur latensi p50/p95, ukuran respons dan jumlah permintaan browser.
- [ ] Di `packages/db/src/gamas.test.ts`, tambahkan kasus laporan lama yang baru diimpor, dua laporan dengan waktu sama, tanggal kosong, cursor yang keluar dari hasil, dan induk terbaru di luar scope. Harapkan laporan paling baru yang terlihat ada di baris pertama.
- [ ] Tambahkan `sort?: 'newest' | 'oldest'` ke `GamasFilters`. Dalam `packages/db/src/gamas.ts`, gunakan `reported_at DESC NULLS LAST, id DESC` secara default. Opsi oldest memakai `ASC NULLS LAST, id ASC`. Samakan perbandingan cursor dengan urutan lengkap, termasuk tanggal null. Ikat cursor ke filter dan urutan. Jika posisi hilang atau cursor sudah tidak sesuai, berikan sinyal untuk memuat ulang halaman pertama. Validasi `sort` di `apps/api/src/gamas.ts`.
- [ ] Pastikan daftar awal memuat 25 grup. Jika agregasi memblokir target latensi, ukur pemisahan pembacaan daftar dari agregasi dengan predicate identik. Usulkan indeks urutan induk dan lookup referensi anak hanya jika baseline menunjukkan kebutuhan. Ulangi pengukuran setelah tiap perubahan.

### 2. Detail terstruktur dan kompatibilitas tiket lama

- [ ] Di `packages/contracts/src/nossa-ticket-projection.ts`, perluas `NossaTicketDisplayDetails` dengan properti GAMAS opsional. Alias jumlah tiket anak menggunakan normalisasi yang sudah ada. Normalisasi angka hitungan sebagai bilangan bulat aman dan nonnegatif. Audit mapping sampel open dan closed sebelum mengunci daftar alias. Data dampak yang tidak valid menghasilkan nilai kosong dan sinyal kualitas tanpa menolak pembaruan status yang valid.
- [ ] Uji kontrak projection dan merge dengan angka nol, angka tidak valid, field yang hilang dan field yang eksplisit null. Pertahankan nilai lama saat field tidak dikirim dan gunakan aturan writer kanonis saat sumber menyatakan perubahan. Verifikasi kompatibilitas JSON lama. Tambah kolom atau migrasi hanya bila pengukuran membuktikan kebutuhan.
- [ ] Tambah `projectGamasImpactDetails(input): GamasImpactDetails` di `packages/contracts/src/gamas-impact.ts`. Gunakan DTO bertipe untuk penyebab, pemulihan, perangkat dengan asal, angka dampak nullable, referensi alert, serta status kelengkapan. Parser hanya mengambil token ODC/ODP dengan batas token yang eksplisit. Normalisasi huruf, buang duplikat, batasi jumlah hasil dan tandai bila daftar terpotong. Jangan menebak hubungan perangkat atau menganggap potongan Summary sebagai RCA. Uji string kosong, delimiter akhir, variasi huruf, token palsu, pengulangan, sebab kosong, dan selisih antarangka sumber.
- [ ] Tambah `readGamasGroupDetail(db, context, filters, anchor): Promise<GamasGroupDetail | null>` di `packages/db/src/gamas.ts`. Gunakan predicate yang sama dengan daftar. Ambil field allowlist dari satu induk yang boleh dilihat. Tambahkan `GET /api/gamas/groups/:anchorId` di `apps/api/src/gamas.ts` dengan respons privat, validasi UUID, izin `tickets.read` dan 404 untuk grup yang tidak terlihat. Gunakan daftar anak yang sudah ada. Uji akun scope terbatas, perubahan scope, dukungan tiket lama, dan grup dengan induk tidak tersedia.
- [ ] Audit kelengkapan detail historis secara agregat. Untuk pengayaan tiket lama, pilih pilot kecil dari ingest incident yang sudah ada, gunakan gate bersama dan anggaran yang telah disetujui. Simpan hasil audit cakupan sebelum memperluas pilot.

### 3. UI dan kecepatan pembaruan

- [ ] Di `apps/web/src/routes/monitoring-gamas/+page.svelte`, letakkan daftar di atas analitik pada tab Aktif. Simpan filter dan urutan di URL. Tambah panel detail responsif dan muat anak per 25 baris. Gunakan skeleton, pesan kosong, tombol coba lagi dan waktu pembaruan yang dapat dibaca.
- [ ] Pakai `/api/tickets/events` sesuai pola Ticket Management. Gabungkan event dalam 1 detik. Refetch daftar dengan filter yang aktif, batalkan hasil lama saat filter berganti, dan pertahankan data lama dengan indikator saat fetch gagal. Saat SSE terputus gunakan refresh database setiap 60 detik selama tab terlihat, lalu ambil snapshot saat tersambung kembali. Di halaman lanjutan, cek perubahan hasil teratas dan tawarkan tombol menuju halaman pertama. Refresh detail yang terbuka hanya saat relevan dan pertahankan fokus.
- [ ] Uji browser pada desktop dan ponsel dengan fixture. Setelah commit tiket aktif dengan waktu laporan paling baru, baris pertama harus berganti tanpa reload halaman. Uji dua insert beruntun, reconnection, filter wilayah, sesi kedaluwarsa, perpindahan tab, posisi fokus keyboard, dan histori saat tiket berubah ke CLOSED.

### 4. Performa, penerimaan, dan rollout

- [ ] Catat waktu per tahap, dari HTTP NOSSA berhasil ke commit, dari commit ke SSE, dan dari SSE ke baris terlihat. Gunakan telemetri discovery yang ada untuk baseline. Ukur juga gap polling open/closed, 429 dan timeout sebelum serta selama pilot. Laporkan waktu dari NOSSA ke DOMPIS secara terpisah dari waktu tampil di browser.
- [ ] Gunakan sasaran pilot p95 API daftar/detail ≤ 500 ms pada data representatif, dan p95 commit ke baris pertama ≤ 5 detik untuk tab aktif dengan SSE sehat. Ini adalah target uji. Waktu sebelum commit bergantung pada jadwal polling dan urutan data yang disediakan NOSSA. Evaluasi discovery halaman teratas yang sudah ada sebelum mengusulkan request tambahan. Bandingkan interval polling dan 429 dengan baseline.
- [ ] Jalankan tes kontrak dan integrasi GAMAS pada database disposable, `bun run typecheck`, `bun run build`, dan `git diff --check`. Rekam hasil query plan dan verifikasi browser. Jalankan lint bila task tersedia pada checkout yang dipakai implementasi.
- [ ] Rilis berurutan dimulai dari API yang kompatibel lalu web. Jalankan pilot pada cakupan terbatas dan cek tiket aktif yang baru serta skenario banyak anak. Jika target latensi atau akses gagal, kembalikan versi web/API sebelumnya. Simpan data tambahan yang kompatibel untuk analisis. Pengaturan worker yang dipakai pilot dievaluasi terpisah dari rollout dashboard.
