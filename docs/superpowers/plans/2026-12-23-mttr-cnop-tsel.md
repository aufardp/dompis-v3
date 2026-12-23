# MTTR CNOP TSEL Implementation Plan

> **For agentic workers:** Use the executing-plans skill to implement the approved design task by task. Steps use checkbox syntax.

**Goal:** Sajikan KPI MTTR bulanan untuk keluarga tiket TSEL dengan ringkasan wilayah dan daftar tiket yang menjelaskan setiap angka.

**Architecture:** Satu halaman Pemenangan Balnus dengan dua tab. MTTR CNOP memakai kontrak, kueri baca, dan komponen sendiri. API membaca tiket dan hierarki organisasi PostgreSQL sesuai izin yang sudah berlaku.

**Tech Stack:** SvelteKit, Elysia, Bun, TypeScript, Drizzle, PostgreSQL.

**Spec:** Keputusan dan kriteria penerimaan di bawah, dengan referensi [rancangan Pengawalan sebelumnya](../../Pengawalan.md) dan workbook lokal `plan-image/Simulasi CNOP 3.0.xlsx`, sheet REPORT KPI baris 38–57 dan sheet TIKET.

## Desain dan navigasi

Gunakan `/pengawalan/pemenangan-balnus?tab=mttr-cnop`. URL lama membuka tab **Pemenangan Balnus**. Tab kedua bernama **MTTR CNOP** dan dapat dibagikan melalui URL. Pilihan di browser mengikuti tombol kembali/maju. Muat data tab yang sedang dibuka saja. Pertahankan aturan B2C, periode, dan endpoint tab lama. Halaman tersendiri lebih cocok jika publikasi, hak akses, atau audiens MTTR perlu dikelola terpisah.

Urutan tampilan tab MTTR CNOP: pemilih bulan WIB, filter Region dan Branch sesuai cakupan, pilihan tingkat Area/Region/Branch, lalu tabel. Default bulan berjalan dan tingkat Branch. Judul kelompok kolom **MTTR Low**, **MTTR Minor**, **MTTR Major**, **MTTR Critical**, **MTTR Premium**. Subkolom **Comply**, **Not Comply**, **Real**, **Ach (%)**. Desktop memakai kolom wilayah tetap saat tabel digulir. Ponsel memilih satu kelas untuk menampilkan empat metrik yang sama. Target tersedia di penjelasan Ach melalui tombol info yang dapat diakses dengan keyboard.

Angka jumlah yang positif membuka dialog daftar tiket dengan Incident, jenis, wilayah, Reported Date, waktu selesai jika tersedia, durasi yang dipakai, batas durasi dan hasil. Tampilkan **Belum dapat dinilai** jika data penilaian belum lengkap. Untuk sampel kosong, tampilkan teks **Tidak ada tiket dinilai** bersama hasil formula workbook sesuai aturan workbook. Siapkan keadaan memuat, kosong, gagal dan coba lagi. Transport Service Availability di luar ruang lingkup ini.

## Kontrak KPI

| Kelas | Jenis 2 DOMPIS | Ambang CNOP (jam) | Pembagi Ach Area 3 / Branch |
| --- | --- | ---: | ---: |
| Low | TSEL LOW | 24 | 70 / 90 |
| Minor | TSEL MINOR | 12 | 70 / 90 |
| Major | TSEL MAJOR | 8 | 70 / 80 |
| Critical | TSEL CRITICAL | 4 | 70 / 70 |
| Premium | TSEL PREMIUM SITE | 2 | 70 / 90 |

Populasi mencakup semua tiket dengan Jenis 1 `TSEL` pada bulan laporan, berdasarkan Reported Date WIB. Jenis 2 sesuai tabel menentukan kelas MTTR. Jenis TSEL tanpa kelas dikenali tampil sebagai data yang belum dapat dinilai. Asumsi dari jawaban poin 1: seluruh keluarga TSEL dipakai tanpa pembatas Service Type, Product Name, jenis gangguan, dan RCA.

Durasi dinilai dari `resolved_at - reported_at`. Resolved Date harus tersedia, tidak mendahului Reported Date, dan tidak melebihi waktu laporan. Tiket tanpa durasi valid tetap tercatat sebagai **Belum dapat dinilai** di luar penyebut Real. Durasi tepat pada ambang termasuk Comply. Minor memakai 12 jam khusus CNOP. Bulan WIB memakai batas awal inklusif dan awal bulan berikutnya eksklusif.

Hitung Real = Comply / (Comply + Not Comply) × 100. Jika penyebut nol, Real = 100 sesuai workbook dan tampilkan label **Tidak ada tiket dinilai**. Ach = Real / pembagi × 100, tanpa plafon dan dibulatkan saat ditampilkan. Area memakai 70 untuk seluruh kelas. Region dan Branch memakai pembagi per kelas pada tabel. Hitung total dari jumlah tiket sesuai scope. Premium Comply menghitung hasil Comply dan Premium Not Comply menghitung hasil Not Comply.

Pemeriksaan PostgreSQL lokal menemukan 12.284 tiket Jenis 1 TSEL, semuanya memiliki `service_type = SITE`. Pada seluruh tiket, nilai yang mengandung METRO adalah METRO-E (2.702) dan MM_METRO_ETHERNET (284). Keduanya berada di luar Jenis 1 TSEL pada snapshot lokal.

## Global Constraints

- Fakta tiket bersumber dari NOSSA lewat data kanonis DOMPIS.
- Ringkasan dan drilldown memakai irisan topik yang terbit, filter, serta scope pengguna. Wajib izin pengawalan.read dan tickets.read.
- Gunakan komponen, token tema, dan UUID organisasi yang sudah ada. Bulan, level, ID filter dan cursor divalidasi server.
- Gunakan data sintetis untuk tes. Workbook tetap lokal. Tidak ada migrasi atau indeks yang diasumsikan sebelum audit sumber dan rencana kueri.

## Review Focus

- Minor tepat 12 jam, tepat di atas 12 jam, durasi kosong dan tiket masih terbuka.
- Premium campuran Comply dan Not Comply memastikan kedua penghitung berbeda.
- Bulan kosong, perubahan hari WIB dan pembagi Ach Area/Branch.
- Scope parsial, filter di luar scope dan topik yang belum terbit.
- Hitungan ringkasan sama dengan drilldown untuk filter yang sama pada data tetap. Tiket yang berubah setelah ringkasan memerlukan penyegaran kedua tampilan.

### 1. Verifikasi sumber data dan aturan

- [ ] Cocokkan sampel agregat dan fakta per tiket yang disetujui dengan klasifikasi TSEL, Reported Date, Resolved Date, dan cabang DOMPIS. Catat sel workbook dan padanan sumber yang terbukti. Gunakan pemetaan Workzone DOMPIS dan catat selisih terhadap ED/NEW REG workbook.
- [ ] Buat kebijakan dalam `packages/contracts/src/mttr-cnop.ts` dengan kelas, versi dan target yang disepakati. Tambahkan tes batas durasi, hasil nol dan pembagi per level di `packages/contracts/src/mttr-cnop.test.ts`.

### 2. Sajikan laporan dari backend

- [ ] Buat `packages/db/src/pengawalan-mttr-cnop.ts` dan ekspor melalui paket DB. `readMttrCnopGroups(db, auth, query)` mengembalikan agregat per unit dan kelas. `readMttrCnopTickets(db, auth, query)` mengembalikan tiket dari kandidat yang sama menggunakan cursor ID dan limit 50. Pakai predikat akses dan publikasi Pemenangan Balnus yang sudah ada serta batas bulan dan filter wilayah yang identik di kedua kueri. Cek rencana kueri pada volume representatif.
- [ ] Daftarkan GET `/api/pengawalan/pemenangan-balnus/mttr-cnop` dan turunannya `/tickets` di `apps/api/src/pengawalan.ts`. Ringkasan menerima month, level, regionIds, branchIds dan mengembalikan month, policyVersion, generatedAt, rows. Drilldown menambah unitId, metric, result dan after, mengembalikan items dan nextCursor. Gunakan /organization yang sudah tersedia untuk opsi filter.
- [ ] Tambah skenario di `apps/api/src/pengawalan.integration.test.ts` untuk izin, scope parsial, filter, batas bulan, Premium campuran dan agregat yang cocok dengan daftar. Jalankan pada database disposable sesuai guard repo.

### 3. Tambahkan tab, tabel dan dialog

- [ ] Ubah route `apps/web/src/routes/pengawalan/pemenangan-balnus/+page.svelte` untuk navigasi tab dan pemuatan aktif. Gunakan `MttrCnop.svelte` di direktori route yang sama untuk menu periode, filter, KPI dan dialog. Cantumkan bulan serta cakupan aktif pada dialog.
- [ ] Verifikasi URL lama, tautan langsung, kembali/maju, pemuatan tab aktif, tabel desktop/ponsel, fokus dialog, serta scope kosong. Jalankan `bun test packages/contracts/src/mttr-cnop.test.ts`, integrasi API terarah, `bun run typecheck`, `bun run build` dan `git diff --check`. Bandingkan angka dengan sampel yang telah disetujui berdasarkan kebijakan CNOP yang sama.
