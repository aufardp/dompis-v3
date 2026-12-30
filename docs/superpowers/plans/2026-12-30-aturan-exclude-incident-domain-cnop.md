# Rencana aturan Exclude TTR CNOP dari Incident Domain

> Untuk pelaksana — Gunakan `executing-plans` setelah pemilik menyetujui rencana ini.

**Tujuan** — Tentukan Include dan Exclude tiket TSEL dari `INCIDENT_DOMAIN` dan sediakan pengaturan kata atau frasa di menu Superadmin.

**Arsitektur** — Gunakan proyeksi tiket yang sudah tersedia di PostgreSQL. Simpan daftar penanda sebagai revisi konfigurasi dan baca revisi aktif dari API saat laporan atau detail tiket diminta.

**Stack** — Bun, Elysia, SvelteKit, Drizzle, dan PostgreSQL.

**Spesifikasi** — Ralat pemilik pada 30 Desember 2026. Rencana ini menggantikan sumber dan cara pengelolaan penanda dalam [rencana awal](2026-12-30-flagging-include-exclude-tsel-cnop.md).

## Bukti dan batas cakupan

- `packages/contracts/src/nossa-ticket-projection.ts` memetakan `INCIDENT_DOMAIN` ke `displayDetails.incidentDomain`. `packages/db/src/schema.ts` menyimpannya di `tickets.display_details` sebagai JSONB. Migrasi `0039_abnormal_night_thrasher.sql` sudah memberikan akses baca kolom tersebut ke role API.
- `packages/db/src/tsel-cnop-eligibility.ts`, `pengawalan-mttr-cnop.ts`, dan `tickets.ts` saat ini menghitung keputusan dari `actual_solution`. Ketiga jalur harus beralih bersama agar badge, ringkasan, dan rincian konsisten.
- Aturan berlaku untuk Jenis Tiket 1 TSEL. Populasi KPI tetap lima kelas CNOP, termasuk kedua alias Premium. Akses tiket, scope laporan, topik terbit, batas periode, dan perhitungan TTR mengikuti kontrak existing. Tabel pengecualian tetap khusus Superadmin.
- Nilai Incident Domain kosong, penanda tidak cocok, atau domain yang belum tersedia dari proyeksi menghasilkan Include. Actual Solution, Summary, dan arsip mentah tidak menjadi sumber cadangan. Ukur kekosongan proyeksi pada data representatif sebelum aktivasi. Pemulihan field historis, jika diperlukan, harus ditelusuri ke sumber NOSSA dan direncanakan terpisah.
- Daftar awal mengusulkan lima penanda sebelumnya, yaitu TELKOMSEL, DOUBLE TICKET, POWER, CANCEL TIKET, dan CRA ACTIVITY. Verifikasi kecocokannya terhadap distribusi Incident Domain sebelum publikasi. Hasil pencocokan bersifat kata atau frasa utuh dan mengabaikan kapitalisasi. Antar kata menerima spasi berulang, tab, tanda hubung, dan underscore. Semua alasan yang cocok ditampilkan sekali, dan tiket dihitung sekali. Frasa seperti `BUKAN POWER` tetap cocok dengan penanda `POWER`.

## Rancangan menu

Tambahkan tab **Aturan Exclude TTR CNOP** di **Superadmin → Kelola Pengawalan**. Gunakan komponen tab, tabel, formulir, dan pesan status yang mengikuti halaman pengelolaan existing.

| Bagian | Isi dan tindakan |
| --- | --- |
| Aturan aktif | Kata atau frasa, status aktif, revisi, waktu perubahan |
| Edit draf | Tambah penanda, ubah, atau nonaktifkan. Tampilkan sumber **Incident Domain** pada formulir. |
| Pratinjau | Uji satu contoh teks tanpa menyimpannya. Pilih satu bulan dan filter wilayah untuk melihat jumlah berubah dari Include ke Exclude dan sebaliknya, serta jumlah domain kosong. |
| Publikasi | Tampilkan perubahan yang akan aktif, minta konfirmasi dan kata sandi saat menyimpan, lalu muat ulang revisi. |
| Riwayat | Sajikan revisi berhalaman. Pemulihan menyalin isi revisi lama ke draf agar dapat diperiksa sebelum dipublikasikan sebagai revisi baru. |

Di detail Ticket Management, pindahkan badge ke dekat **Incident Domain**. Tampilkan penanda yang cocok dari API sebagai teks. Daftar pengecualian CNOP menggunakan label yang sama.

## Rancangan database dan API

- Satu tabel baru `cnop_exclusion_rule_revisions` menyimpan UUID, nomor revisi unik, daftar aturan JSONB berukuran terbatas, pembuat, dan waktu publikasi. Setiap revisi berupa snapshot yang tetap. Revisi terbesar adalah konfigurasi aktif. Usulan awal maksimal 32 penanda, masing-masing maksimal 64 karakter. Normalisasi huruf dan pemisah, tolak duplikat, nilai kosong, dan karakter yang tidak didukung. Daftar aktif kosong perlu konfirmasi karena seluruh tiket TSEL menjadi Include menurut aturan ini.
- Gunakan satu pembacaan revisi per permintaan terkait. Evaluasi `display_details →> 'incidentDomain'` pada kandidat TSEL yang sudah dibatasi periode, kelas, dan scope. Bangun pola hanya dari istilah literal yang divalidasi dan kirim sebagai parameter SQL. Ringkasan cukup memakai satu pola gabungan. Hitung alasan individual hanya di halaman rincian atau saat membuka satu tiket. Simpan revisi di respons ringkasan dan teruskan pada permintaan rincian agar perubahan aturan memicu muat ulang laporan. Gunakan 409 bila revisi berubah di tengah penggunaan. Gunakan status data tidak tersedia jika konfigurasi hilang atau tidak valid.
- Di bawah `/api/admin/pengawalan/cnop-exclusion-rules`, usulkan GET untuk konfigurasi aktif dan riwayat berhalaman, POST `/preview` untuk pratinjau, dan POST untuk publikasi. Ketiganya memerlukan sesi aktif, role Superadmin, akses global, dan `pengawalan.manage`. Pakai validasi asal dan CSRF pada POST. Publikasi juga memerlukan autentikasi ulang, `expectedRevision`, dan audit transaksional.
- Batasi pratinjau agregat pada satu bulan dengan filter laporan existing, batas waktu, dan pembatasan frekuensi. Pratinjau melaporkan perubahan pada data saat diperiksa. Publikasi memvalidasi ulang izin dan revisi, menyerialkan penulisan konfigurasi secara singkat, dan menyimpan revisi serta audit secara atomik. Audit mencatat aktor, waktu, ID revisi dan jumlah penanda tanpa teks tiket atau kredensial.
- Migrasi bersifat aditif. Role API mendapat akses baca dan insert hanya pada tabel revisi, sedangkan worker tetap memakai proyeksi existing. Tidak ada kolom baru pada tiket, perhitungan ulang massal, indeks tiket, perubahan pool, atau panggilan ke NOSSA.

## Urutan implementasi dan pengujian

### 1. Konfigurasi dan kontrak

- [ ] Tambah skema dan migrasi di `packages/db`, serta validasi penanda, DTO revisi, dan alasan dinamis di `packages/contracts/src/tsel-cnop-eligibility.ts`.
- [ ] Uji migrasi dan role DB pada PostgreSQL disposable. Uji huruf, pemisah, panjang, duplikat, karakter pola, aturan nonaktif, daftar kosong, dan kegagalan audit. Pastikan publikasi serentak dari revisi awal yang sama menghasilkan satu sukses dan satu 409.

### 2. Mesin keputusan dan laporan

- [ ] Ubah ekspresi bersama serta pemanggil di `packages/db/src/pengawalan-mttr-cnop.ts` dan `packages/db/src/tickets.ts`. Hubungkan revisi aktif ke laporan dan badge tanpa mengubah definisi kelas.
- [ ] Uji bahwa penanda pada Actual Solution saja menghasilkan Include. Uji Incident Domain yang cocok, kosong, berisi beberapa penanda, dan mengandung `POWERLINK` sebagai kata berbeda. Uji perubahan aturan langsung terlihat, CNQ tetap di luar KPI, dan detail menolak revisi lama. Jalankan `EXPLAIN` dan bandingkan latensi laporan terhadap versi sebelumnya pada data representatif.

### 3. API dan menu

- [ ] Tambah endpoint admin di `apps/api/src/pengawalan.ts` dengan pola izin dan audit existing. Integrasikan tab pada `apps/web/src/routes/admin/pengawalan/+page.svelte` serta sesuaikan `MttrCnop.svelte` dan `TicketManagementPage.svelte`.
- [ ] Uji Superadmin global, role lain, sesi tanpa scope global, CSRF, kata sandi salah, revisi kedaluwarsa, dan pemulihan. Verifikasi angka pratinjau dengan laporan pada fixture yang sama. Jalankan typecheck, build, dan uji browser desktop serta ponsel.

### 4. Aktivasi dan verifikasi

- [ ] Di staging, bandingkan sistem lama yang membaca Actual Solution dengan kandidat yang membaca Incident Domain, khususnya jumlah per wilayah, jenis penanda, dan domain kosong. Seed revisi pertama hasil persetujuan pemilik. Terapkan migrasi sebelum versi API dan web yang membaca aturan baru.
- [ ] Setelah publikasi, cek bulan aktif dan salah satu bulan terdahulu. Laporan menggunakan aturan aktif untuk setiap periode yang dibuka, sehingga angka historis dapat berubah. Pemulihan aturan dilakukan dengan menerbitkan revisi sebelumnya sebagai revisi baru. Untuk kembali ke implementasi Actual Solution saat cutover, gunakan build aplikasi sebelumnya dan pertahankan tabel revisi.
