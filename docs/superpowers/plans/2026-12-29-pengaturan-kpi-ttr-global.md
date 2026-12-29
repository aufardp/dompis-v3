# Rencana Implementasi Pengaturan KPI dan TTR Global

> **Untuk pelaksana** — Gunakan `executing-plans` saat implementasi disetujui. Kerjakan dan verifikasi per tahap.

**Tujuan** — Superadmin dapat meninjau, menyimulasikan, dan menerbitkan batas TTR serta target KPI untuk seluruh keluarga tiket DOMPIS melalui satu menu, sesuai cakupan dan periode setiap aturan.

**Arsitektur** — PostgreSQL menyimpan versi kebijakan per cakupan. API memilih versi berdasarkan periode yang relevan dan mengirim versi yang sama ke ringkasan, rincian, serta perhitungan terkait. Algoritme, klasifikasi tiket, kriteria penilaian, dan prioritas antaraturan berada di kode.

**Stack** — Bun, TypeScript, Elysia, PostgreSQL, Drizzle, SvelteKit, dan design system DOMPIS.

**Status** — Rancangan. Persetujuan atas cakupan umum sudah diberikan. Implementasi menunggu arahan terpisah. Nama file baru, tabel, dan endpoint di bawah adalah usulan.

## 1. Dasar aturan saat ini

| Kelas CNOP | Batas | Target Branch | Target Region | Target Area |
|---|---:|---:|---:|---:|
| Low | 24 jam | 90% | 90% | 70% |
| Minor | 12 jam | 90% | 90% | 70% |
| Major | 8 jam | 80% | 80% | 70% |
| Critical | 4 jam | 70% | 70% | 70% |
| Premium | 2 jam | 90% | 90% | 70% |
| CNQ | 6 jam | — | — | — |

CNQ tetap terdaftar dalam kebijakan internal. Tabel KPI utama, pemilih kelas, dan referensi target mempertahankan lima kelas yang sekarang ditampilkan. Jenis TSEL generik belum punya kelas KPI. Memberi target pada keluarga tiket baru memerlukan laporan yang mendefinisikan populasi dan penyebutnya.

| MTTR B2C | Batas | Target |
|---|---:|---:|
| Diamond | 3 jam | 95,25% |
| Platinum | 6 jam | 95,00% |
| Gold | 12 jam | 83,00% |
| Reguler | 24 jam | 99,04% |
| MANJA | 3 jam | 94,79% |

- CNOP menilai rentang Reported Date hingga Resolved Date yang valid. Batasnya berasal dari `packages/contracts/src/mttr-cnop.ts` dan dipakai di SQL `packages/db/src/pengawalan-mttr-cnop.ts`. API saat ini memberi versi algoritme, sedangkan tabel frontend mengambil target dari konstanta. Integrasi harus mengganti kedua sumber secara bersamaan.
- Compliance B2B memakai TSEL Minor **16 jam**. CNOP Minor memakai **12 jam**. TOP OLO membedakan kondisi terkait GAMAS, DATIN memakai tier, dan SQM-CCAN mempunyai kondisi jam laporan. Tiket netral tetap memiliki kebijakan eksplisit tanpa penilaian. Sumber utama `packages/contracts/src/ticket-b2b-ttr-compliance.ts` dan `packages/db/src/ticket-compliance.ts`.
- Max TTR mendahulukan Booking dan Guarantee yang memenuhi syarat. Countdown B2B Customer memakai deadline Max TTR, sedangkan countdown prioritas memakai resolver tersendiri. Nilai, basis waktu, fallback, dan aturan berhenti perlu ditelusuri sampai list, detail, serta ekspor sebelum diaktifkan. Sumber utama `apps/api/src/ticket-ttr-view.ts`, `packages/contracts/src/ticket-displayed-max-ttr.ts`, dan `packages/contracts/src/ticket-priority-countdown.ts`.
- Aturan B2C saat ini mencakup MANJA dan penilaian tiket aktif dalam laporan. Pisahkan pekerjaan pemindahan nilai dari perubahan populasi atau logika penilaian. `packages/db/src/pengawalan-pemenangan.ts` saat ini juga mempunyai periode laporan tetap. Jangan menggabungkan perluasan kalender B2C dengan perubahan nilai kebijakan.

## 2. Desain data dan validasi

| Tabel usulan | Isi dan proteksi |
|---|---|
| `kpi_policy_profiles` | Kunci cakupan stabil seperti `mttr_cnop`, `mttr_b2c`, `ticket_compliance`, `display_max_ttr`, dan `priority_countdown`. Satu baris dipakai untuk serialisasi penerbitan per cakupan. |
| `kpi_policy_versions` | UUID, profil, periode mulai, status, revisi draf, versi algoritme, pembuat, penerbit, waktu publikasi, dan alasan. Satu versi terjadwal atau terbit per profil dan periode. |
| `kpi_policy_values` | UUID versi, kunci aturan, tipe nilai, tingkat laporan, serta integer durasi detik atau target basis point. Kunci unik mencegah aturan ganda dalam satu versi. |

1. Daftar kelas, kombinasi aturan, tingkat wilayah yang didukung, dan strategi pemilihan aturan didefinisikan di TypeScript. Nilai operasional disimpan terpisah. Target seperti 95,25% disimpan sebagai `9525`. Durasi DATIN 7,2 jam harus tersimpan tepat sebagai `25920` detik.
2. Constraint database memastikan durasi positif, target berada dalam rentang 0,01%–100%, tanggal mulai versi bulanan berada pada tanggal satu, dan kombinasi kunci unik. `NULL` untuk target hanya boleh dipakai pada baris yang secara eksplisit belum ditetapkan. Server memvalidasi daftar kunci, tingkat laporan, dan kelengkapan versi sebelum publikasi.
3. Versi terbit menyimpan satu snapshot lengkap per profil. Ubah salinannya sebagai draf. Versi yang sudah berlaku hanya dibaca. Versi terjadwal bisa dibatalkan sebelum mulai berlaku dengan audit dan perlindungan terhadap update bersamaan.
4. Pilih versi terakhir yang efektif untuk tanggal kebijakan. Laporan CNOP memakai **bulan laporan WIB**. Fitur operasional di tahap berikutnya memakai **Reported Date WIB** sebagai usulan awal, dengan peninjauan khusus untuk jalur berbasis Booking. Versi berlaku mulai pukul 00.00 WIB. Aktivasi mengikuti pemilihan versi saat dibaca sehingga restart atau scheduler baru tidak diperlukan.
5. Buat baseline dari nilai kode yang sekarang. Tanpa konfigurasi terbit, periode lama mendapat baseline profil. Bedakan fallback yang disengaja dari kesalahan database atau versi terbit yang tidak lengkap. Pada kesalahan terakhir, tampilkan kegagalan yang bisa ditelusuri supaya operator tidak menerima angka dari aturan lain.
6. Prognosa memakai bilangan bulat. Target 100% dengan Not Comply lebih dari nol menghasilkan status **Tidak tercapai hanya dengan tambahan Comply**, karena jumlah tambahan berhingga tidak cukup. Kondisi Comply dan Not Comply sama-sama nol mempertahankan Real 100% dan label **Tercapai**. Kelas tanpa target memakai `—` untuk Ach dan prognosa.

## 3. API, akses, dan konsistensi

| Endpoint usulan | Tugas |
|---|---|
| `GET /api/admin/kpi-ttr/profiles` | Tampilkan profil, aturan aktif, jadwal, dan status kesiapan integrasi. |
| `GET /api/admin/kpi-ttr/profiles/:profile/versions` | Riwayat terbatas dengan cursor. |
| `POST /api/admin/kpi-ttr/profiles/:profile/drafts` | Buat draf dari versi asal. |
| `PATCH /api/admin/kpi-ttr/drafts/:id` | Simpan perubahan dengan `expectedRevision`. |
| `POST /api/admin/kpi-ttr/drafts/:id/preview` | Bandingkan nilai lama dan baru. Khusus CNOP, hitung dampak pada satu bulan dan cakupan yang divalidasi dengan batas waktu kueri serta rate limit. |
| `POST /api/admin/kpi-ttr/drafts/:id/publish` | Terbitkan revisi yang sudah dipratinjau dengan autentikasi ulang. |
| `POST /api/admin/kpi-ttr/versions/:id/cancel-scheduled` | Batalkan jadwal yang belum efektif dengan autentikasi ulang dan audit. |

- Mutasi memerlukan **Superadmin aktif**, scope global, dan izin khusus `kpi_policy.manage`. Ikuti permission guard existing, validasi origin, CSRF, serta pola autentikasi ulang yang dipakai Incident Focus. Terapkan juga kontrol halaman di `role-page-access.ts`, `page-access-policy.ts`, sidebar, dan constraint katalog halaman jika menu dijadikan entri baru.
- Publikasi mengambil lock baris profil dalam transaksi singkat, memeriksa revisi draf dan versi dasar, memeriksa bahwa `previewId` masih cocok dengan revisi dan cakupan, serta menulis versi dan audit secara atomik. Gunakan idempotency key per mutasi. Percobaan ganda tidak membuat versi baru. Simpan final state dan audit dalam transaksi yang sama, tanpa network call.
- Preview mengembalikan ringkasan perubahan dan konteks `asOf`, tanpa PII atau daftar tiket mentah. Snapshot preview menjelaskan hasil atas data saat itu. Data bisa berubah setelah preview.
- Respons CNOP mencantumkan `policyVersionId`, `formulaVersion`, dan nilai efektif. Rincian membawa ID versi dan `asOf` yang sama. Server memvalidasi bahwa ID boleh dipakai untuk profil dan bulan tersebut, lalu menerapkan kembali scope tiket. Perbedaan versi saat penyegaran harus menghasilkan permintaan muat ulang. Versi mengunci aturan perhitungan, sementara observasi tiket tetap bisa diperbarui oleh NOSSA.
- Ambil konfigurasi satu kali per permintaan laporan CNOP. Teruskan nilai efektif sebagai parameter pada SQL ringkasan/rincian. Untuk fitur yang mengambil beberapa bulan sekaligus, evaluasi versi dari relasi kecil dan bounded query, bukan satu pembacaan per tiket. Ukur rencana kueri sebelum menambah indeks di tabel tiket.

```mermaid
flowchart LR
    A[Superadmin] --> B[Ubah draf]
    B --> C[Preview dan bandingkan]
    C --> D[Konfirmasi dan terbitkan]
    D --> E[(Versi kebijakan dan audit)]
    F[Permintaan laporan dan bulan WIB] --> G[API cek scope dan pilih versi]
    E --> G
    G --> H[Ringkasan, warna Ach dan prognosa]
    G --> I[Rincian tiket pada versi yang sama]
```

## 4. Frontend

Menu **Superadmin → Pengaturan KPI & TTR**, dengan pemilih profil. Pada tahap awal **MTTR CNOP** dapat diedit. Profil lain dapat ditambahkan setelah baseline dan integrasi masing-masing diverifikasi.

- **Aturan aktif.** Tampilkan mulai berlaku, versi, serta jadwal berikutnya. Tabel CNOP memakai kolom `Kelas`, `Batas waktu`, `Target Branch`, `Target Region`, `Target Area`. Durasi menerima jam dan menit. Target mendukung dua angka desimal. Setiap sel memiliki label yang dapat dibaca pembaca layar dan pesan validasi di dekat input.
- **Draf.** Pilih bulan berlaku, edit aturan, dan masukkan alasan. Aksi utama **Simpan draf → Tinjau perubahan → Terbitkan**. Tinjauan membandingkan nilai sebelumnya, nilai baru, serta jumlah Comply/Not Comply dan Real/Ach yang berubah di preview. Tampilkan pesan konflik jika revisi berubah saat draf terbuka.
- **Riwayat.** Tampilkan periode, status, cakupan, penerbit, dan alasan. Versi lama dapat dibuka dan disalin ke draf. Pisahkan tombol batalkan jadwal dari tindakan simpan.
- Gunakan komponen dan token tema DOMPIS. Di ponsel, editor menampilkan satu kelas pada satu waktu dengan label dan nilai tetap terbaca. Pastikan fokus keyboard, status operasi, dan kesalahan dapat dipahami tanpa mengandalkan warna.
- Pengguna laporan melihat nilai efektif di referensi bawah tabel CNOP. Akses baca laporan mengikuti izin dan cakupan yang sudah berlaku.

## 5. Tahapan implementasi dan kelulusan

### Tahap A — Katalog, database, dan API konfigurasi

- [ ] Inventarisasi pemakaian aturan pada list, detail, filter compliance, ekspor, dan proyeksi impor. Kelompokkan per kegunaan dan catat presedensi. Cocokkan aturan yang belum tercakup dengan sumber dan pemilik sebelum dijadikan editable.
- [ ] Tambahkan `packages/contracts/src/kpi-policy.ts` untuk tipe nilai, katalog aturan, validasi, dan fungsi pemilihan versi. Tambahkan integrasi Drizzle di `packages/db/src/kpi-policy.ts`, `packages/db/src/schema.ts`, dan migration additive. Tes nilai awal, representasi persen/durasi, kunci tak dikenal, versi bulanan, dan fallback baseline.
- [ ] Tambahkan `apps/api/src/kpi-policy.ts` dan registrasikan rute di API. Tes role, global scope, CSRF, validasi revisi dan preview, idempotency, transaksi rollback, dan dua penerbitan bersamaan.

### Tahap B — Integrasi CNOP dan UI

- [ ] Ganti batas SQL dan target browser di `packages/db/src/pengawalan-mttr-cnop.ts`, `apps/api/src/pengawalan.ts`, dan `apps/web/src/routes/pengawalan/pemenangan-balnus/MttrCnop.svelte` dengan konfigurasi efektif. Gunakan satu query penilaian bersama untuk ringkasan dan rincian. Perbarui `packages/contracts/src/mttr-cnop.ts` untuk memakai nilai efektif dan menangani target 100%.
- [ ] Buat `apps/web/src/routes/admin/kpi-ttr/+page.svelte`. Sambungkan daftar aktif, editor draf, preview, publikasi, dan riwayat. Verifikasi keyboard, desktop, ponsel, tema terang/gelap, error server, serta klik kirim ganda.
- [ ] Lulus uji parity kode lama dan baseline konfigurasi pada tiket sintetis. Uji batas tepat 12 jam serta 1 detik lebih, detik terakhir bulan WIB, versi baru, data sumber berubah setelah preview, target 70/80/90/100, CNQ tanpa target, data nol, dan kecocokan jumlah ringkasan dengan rincian.

### Tahap C — Perluasan global

- [ ] Integrasikan MTTR B2C. Cocokkan agregat, rincian, prognosa, MANJA, dan H-1 sebelum dan sesudah memakai baseline. Verifikasi periode laporan B2C yang masih terkunci di source. Jika kalender perlu diperluas, kerjakan sebagai keputusan tersendiri.
- [ ] Integrasikan compliance, Max TTR, serta countdown. Selaraskan TS dan SQL pada konsumen yang memakai aturan yang sama. Tes TOP OLO terkait GAMAS, DATIN tiap tier, SQM-CCAN dalam/luar jam kerja, Booking, Guarantee, status yang menghentikan countdown, dan kategori netral. Sebelum aktivasi, audit pembaca `sla_seconds`, `ttr_deadline_at`, dan `ttr_comply_status` agar perhitungan runtime maupun proyeksi tersimpan punya aturan versi yang jelas.
- [ ] Evaluasi rencana kueri dan perbandingan latensi pada PostgreSQL disposable dengan data representatif. Hilangkan N+1 dan verifikasi kompatibilitas izin database. Backfill historis, jika akhirnya dibutuhkan oleh pembaca kolom tersimpan, menjadi pekerjaan terpisah dengan preview, batch terbatas, dan rekonsiliasi.

## 6. Rollout dan pemulihan

1. Rilis migration additive dan baseline dengan publikasi nonaktif. Jalankan perbandingan read-only di staging atau disposable. Mulai tahap CNOP setelah angka baseline cocok dan tidak ditemukan efek pada sinkronisasi reguler.
2. Aktifkan baca dan preview untuk Superadmin. Uji publikasi di lingkungan uji, lalu jadwalkan perubahan pertama dengan periode dan cakupan yang disetujui. Pantau kegagalan pemilihan versi, p95 laporan, konflik revisi, dan kesesuaian ringkasan/rincian.
3. Sebelum versi kustom efektif, rollback dapat mengembalikan pembaca ke baseline. Setelah versi kustom efektif, hentikan publikasi jika ada masalah dan pertahankan pembaca versi yang sudah dipakai. Batalkan jadwal yang belum berlaku atau pulihkan nilai lewat versi baru yang diaudit untuk periode berikutnya. Perbaikan terhadap periode yang sudah berlaku memerlukan prosedur koreksi tersendiri.

Kriteria siap rollout mencakup seluruh pengujian terkait tahap yang akan dirilis, hasil parity yang tercatat, migration disposable, rencana kueri, dan verifikasi izin. Audit saat ini didasarkan pada source lokal. Rancangan ini belum menjalankan migrasi, implementasi, atau benchmark.
