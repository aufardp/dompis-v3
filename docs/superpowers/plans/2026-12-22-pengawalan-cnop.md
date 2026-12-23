# Rencana implementasi Pengawalan dan KPI CNOP 3.0

**Tujuan** — Superadmin bisa menerbitkan topik pengawalan. Pengguna dengan izin bisa menemukan kegiatan dan membuka dashboard yang sesuai. Dashboard CNOP memperlihatkan capaian bulanan dan tiket pembentuknya sesuai cakupan pengguna.

**Arsitektur** — Gunakan AppShell SvelteKit, API Elysia, dan Drizzle/PostgreSQL yang sudah berjalan. Katalog menyimpan metadata kegiatan. Dashboard membaca proyeksi fakta NOSSA yang tervalidasi melalui jalur data DOMPIS. Spesifikasi awal ada di [Pengawalan.md](../../Pengawalan.md).

## 1. Pengalaman pengguna

| Halaman | Tata letak dan tindakan |
| --- | --- |
| `/pengawalan` | Judul **Pengawalan**, tombol **Kelola topik** untuk pengelola, lalu bagian **Sedang berlangsung**, **Akan datang**, dan **Sudah berakhir**. Tampilkan jumlah topik per bagian. Arsip kegiatan yang sudah berakhir dapat dimuat bertahap. |
| `/admin/pengawalan` | Daftar judul, wilayah, periode WIB, tujuan dan status publikasi. Tombol **Buat topik**, **Edit**, **Terbitkan**, dan **Arsipkan** sesuai status. |
| `/pengawalan/[slug]/cnop` | Navigasi kembali, judul kegiatan, pemilih bulan, filter wilayah bertingkat, waktu pembaruan data, ringkasan indikator, tabel wilayah dan panel daftar tiket. |

Kartu mengikuti hierarki referensi PNG. Tampilkan gambar bila ada, status, judul, periode, nama wilayah, ringkasan dan satu tautan **Buka dashboard**. Dengan satu tautan per kartu, urutan fokus tetap singkat. Tautan eksternal menampilkan nama domain. Gunakan grid yang mengikuti lebar konten, satu kolom di ponsel, serta tipografi, warna marun dan token tema DOMPIS. Warna status selalu disertai teks.

Form topik mengisi nama, ringkasan, wilayah dari master organisasi, tanggal mulai dan berakhir, aset sampul opsional dan tujuan dashboard. Pemilih tujuan menawarkan **Dashboard CNOP 3.0** atau **Tautan eksternal**. Pratinjau kartu memakai input lokal. Simpan sebagai draf, kemudian terbitkan dengan tindakan eksplisit. Saat konflik edit, pertahankan input dan tawarkan memuat versi terbaru. Setelah arsip, topik hilang dari katalog dan URL langsung hanya dapat dilihat lewat jalur admin.

Dashboard memuat bulan yang beririsan dengan periode topik. Pilihan awal adalah bulan berjalan WIB jika masih dalam periode, bulan awal untuk kegiatan mendatang, atau bulan terakhir untuk kegiatan berakhir. Hitung bulan kalender penuh dalam wilayah topik. Jika kegiatan hanya mencakup sebagian bulan, label form dan dashboard menjelaskan bahwa periode kegiatan dan periode pelaporan berbeda. Bulan berjalan diberi label **Bulan berjalan** dan memperlihatkan waktu pembaruan data.

Desktop menampilkan enam kelompok KPI dengan header bertingkat dan kolom wilayah tetap terlihat saat tabel digulir. Mobile menampilkan satu indikator terpilih dengan empat kolom ringkas. Navigasi Area → Region → Branch memakai nama unit. Pilih jumlah **Tidak memenuhi** untuk membuka panel tiket dengan konteks bulan, wilayah, indikator dan hasil penilaian. Jumlah nol tidak menjadi tautan. Desain memiliki keadaan memuat, kosong, data belum cukup, akses tidak tersedia dan gagal dimuat dengan tombol coba lagi.

## 2. Kontrak hitung dan bukti workbook

| Temuan dari workbook | Keputusan rancangan |
| --- | --- |
| Monthly baris 38–57. Hitungan Area 3 memfilter `DY`, branch memfilter `ED`. `ED` diperoleh dari pencocokan Workzone ke tab STO. | Gunakan ID hierarki DOMPIS. Audit kesetaraan pemetaan branch dan cakupan historis sebelum membandingkan total. |
| `AW` Product_Name = METRO, `BC` Gangguan = DOWN, PARTIAL, atau PREMIUM_DOWN, `EC` HITUNG = INCLUDE, `CG` final_severity, `EB` Complience. | Buktikan pemetaan setiap input dari NOSSA. `service_type`, `Top_Priority` atau `ttr_comply_status` generik belum terbukti setara. |
| `EC2` mengecualikan `owner_rca` kosong, TELKOMSEL, Double Ticket, POWER, CANCEL TIKET dan CRA ACTIVITY. `EB2` membandingkan `TTR_Finale_simarvel <= Target TTR`. | Tetapkan sumber sebab, durasi dan unit, syarat tiket siap dinilai, serta normalisasi nilai. Durasi hilang atau tidak valid masuk hitungan **Belum dapat dinilai** bila tiket sudah diketahui eligible. |
| `EA2` memakai ambang durasi workbook 24, 12, 8, 4, 2. Header persentase Low/Minor/Major/Critical/Premium memakai 90/90/80/70/90. | Simpan ambang durasi dan target persentase sebagai aturan berversi yang berbeda. Angka durasi menunggu konfirmasi unit dan padanan NOSSA. |
| Sel Ach total AREA 3 membagi semua kategori dengan 70. `X41` dan `Y41` menghitung NOT COMPLY. Beberapa Real branch disimpan sebagai nilai tetap. | Usulan resmi memakai target header per kategori di semua tingkat dan menghitung ulang dari hasil tiket. Pisahkan Premium COMPLY dan NOT COMPLY. |
| Monthly tidak memiliki filter tanggal eksplisit di rumus yang diperiksa. Daily H-1 memakai Reported_Date pada `EE2`, dengan referensi AV/BB/CF yang header-nya berbeda dari Monthly. | Usulan cohort Monthly memakai Reported_Date WIB, menunggu keputusan bisnis. Daily H-1 perlu audit tersendiri dan berada di luar rilis Monthly. |
| Header Availability menyebut 99,95%. Kolom D:G baris Monthly 41–57 kosong. | Tampilkan **Data belum tersedia** sampai satuan layanan, waktu layanan yang memenuhi syarat, downtime, overlap dan sumber inventaris tervalidasi. |

Untuk populasi yang berhasil dinilai, `Real = comply × 100 / (comply + notComply)`. `Ach = Real × 100 / target`. Hitung parent dari jumlah tiket pada scope yang sama. Persentase dibulatkan dua desimal saat ditampilkan, dengan status pencapaian dari angka sebelum pembulatan. Usulan dashboard menampilkan **Belum ada sampel** untuk denominator nol dengan Real dan Ach bernilai null. Workbook menampilkan 100 pada kondisi tersebut. Tampilkan jumlah **Belum dapat dinilai** secara terpisah. Status metrik dibedakan menjadi `available`, `no_samples`, `insufficient_data`, dan `unavailable` agar angka nol dapat dibedakan dari ketiadaan data.

Keputusan bisnis yang diperlukan untuk merilis angka KPI mencakup tanggal cohort resmi, padanan field NOSSA, definisi status final, unit dan perhitungan TTR, target per level, perlakuan tanpa sampel serta organisasi efektif pada bulan laporan. Katalog dan tampilan dashboard dengan status ketersediaan dapat dikembangkan terpisah dari keputusan tersebut. Data workbook tetap lokal. Gunakan fixture sintetis untuk tes dan bandingkan agregat dengan hasil yang disetujui pemilik KPI.

## 3. Penyimpanan, izin dan API

Tabel usulan `pengawalan_topics` memuat UUID, slug unik dan tetap, judul 1–120 karakter, ringkasan maksimal 500 karakter, FK area, tanggal mulai dan tanggal akhir lokal, kunci sampul opsional dari daftar aset aplikasi, tipe tujuan, URL eksternal opsional, status publikasi, versi, aktor dan timestamp. Tanggal akhir inklusif di form. Backend mengubah periode menjadi rentang WIB setengah terbuka saat menghitung status kalender. Draft → Published → Archived. Gunakan satu pernyataan update bersyarat dengan versi dan status yang diharapkan. Tulis audit pada transaksi yang sama. Pilihan awal desain memakai area sebagai cakupan topik. Filter dashboard dapat mempersempit wilayah sesuai hak pengguna.

Katalog memerlukan `pengawalan.read`, topik terbit dan irisan cakupan dengan area topik. Pengelolaan memerlukan `pengawalan.manage` serta superadmin aktif dengan global scope yang dicek pada mutasi. Dashboard internal juga memerlukan `tickets.read`. Gunakan predikat hierarki server yang dipakai laporan saat ini. Area topik, filter yang diminta dan scope aktif pengguna harus beririsan di kueri agregat dan drilldown. Usulan seed awal memberi kedua izin kepada superadmin global. Daftar peran viewer ditetapkan sebelum rollout ke operator. Untuk tujuan eksternal, validasi URL HTTPS terhadap daftar host dan jalur yang disetujui. Katalog mengirim tautan tervalidasi. Validasi skema, userinfo, host, port, jalur dan parameter yang diizinkan. Kontrol akses tujuan eksternal ditangani oleh sistem tujuan.

| Method dan path | Kontrak |
| --- | --- |
| GET `/api/pengawalan/topics` | Filter status kalender dan cursor. Default 20, maksimum 50. Hasil `items`, `nextCursor`, dan jumlah per kelompok dalam cakupan yang sama. |
| GET `/api/admin/pengawalan/topics` | Daftar pengelolaan dan pagination, termasuk draf serta arsip. |
| POST `/api/admin/pengawalan/topics` | Buat draf. UUID permintaan untuk replay aman. Muatan yang berbeda untuk UUID yang sama menghasilkan 409. |
| PATCH `/api/admin/pengawalan/topics/:id` | Perbarui metadata menggunakan `expectedVersion`. Simpan dan audit atomik. |
| POST `/api/admin/pengawalan/topics/:id/publish` dan `/archive` | Transisi dengan `expectedVersion`. Penerbitan memvalidasi tujuan yang siap dibuka dan area aktif. |
| GET `/api/pengawalan/topics/:slug/cnop` | Validasi `month=YYYY-MM` dan ID filter wilayah. Kembalikan versi aturan, waktu pengukuran, rentang bulan, summary, baris wilayah, status kelengkapan, dan revisi data. |
| GET `/api/pengawalan/topics/:slug/cnop/tickets` | Filter identik ditambah severity, hasil dan cursor. Maksimum 50. Pakai sorting stabil dengan UUID, DTO tiket minimum serta cursor yang terikat filter, versi aturan dan scope. |

Gunakan Origin/CSRF untuk mutasi, audit tanpa URL lengkap atau data tiket, dan respons privat. Kode respons utama 400 untuk input invalid, 401 untuk sesi invalid, 403 untuk izin fitur, 404 untuk topik tersembunyi/di luar cakupan, 409 untuk konflik versi dan 503 untuk gangguan sementara. Saat revisi data berubah sebelum pengguna membuka rincian, minta pengguna memperbarui ringkasan agar angka induk dan rincian memakai versi data yang sama.

## 4. Urutan implementasi dan pengetesan

### A. Katalog dan pengelolaan topik

- [ ] Tambahkan tipe dan validasi periode/tujuan di `packages/contracts/src/pengawalan.ts`. Buat `packages/db/src/pengawalan.ts`, tabel beserta migrasi dan izin minimum. Uji FK area, slug, tanggal terbalik, transisi, dua editor dan kesalahan audit yang membuat mutasi ikut rollback.
- [ ] Tambahkan `apps/api/src/pengawalan.ts` dan daftarkan di `apps/api/src/app.ts`. Uji draf/arsip dari URL langsung, scope Area 3 dibanding area lain, izin dicabut, mutasi tanpa CSRF, replay POST, URL eksternal di luar allowlist dan stable pagination.
- [ ] Tambahkan `apps/web/src/routes/pengawalan/+page.svelte`, `apps/web/src/routes/admin/pengawalan/+page.svelte` dan menu pada `AppShell.svelte`. Uji alur buat draf → pratinjau → terbit → buka tautan → arsip, keyboard, fokus, tema terang/gelap dan lebar 360/768/1440 px. Uji perpindahan tanggal WIB, kegiatan sehari dan lintas tahun.

### B. Dashboard Monthly

- [ ] Tambahkan kontrak versi KPI dan fungsi hitung murni di `packages/contracts/src/cnop-kpi.ts`. Uji equality pada ambang durasi, null/negatif, lima kategori, denominator nol, penyebut target dan pembulatan. Fixture agregasi harus membuktikan bahwa kelompok 9/10 dan 1/2 menghasilkan gabungan 10/12 atau 83,33%, serta 92,59% Ach untuk target 90. Fixture Premium dengan satu sukses dan satu gagal menghasilkan Real 50%, Ach 55,56%.
- [ ] Setelah pemetaan disetujui, gunakan ulang ingestion/writer untuk menyimpan proyeksi terverifikasi dan versi aturan. Audit coverage per kolom serta tiket yang belum bisa dinilai. Transformasi historis mengambil hanya fakta NOSSA yang sudah tersimpan, bertahap dan dapat dilanjutkan. Hasil parsial dilabeli sampai data mencukupi.
- [ ] Tambahkan `packages/db/src/cnop-kpi.ts` untuk kueri agregat dan drilldown dari predikat yang sama. Filter dahulu dengan bulan WIB, scope dan area topik. Hitung SQL per wilayah/severity dalam satu agregasi. Uji tiket pada detik awal bulan dan awal bulan berikutnya, branch tak terpetakan, scope yang overlap, koreksi tiket, dan perubahan scope/revisi antara summary dan drilldown.
- [ ] Buat `apps/web/src/routes/pengawalan/[slug]/cnop/+page.svelte` dan komponen tabel/detail. Uji pergantian filter cepat agar respons lama tidak menimpa pilihan, label metrik kosong dan tidak tersedia, navigasi Area → Branch → tiket serta tema/ukuran layar yang sama dengan katalog.

### C. Verifikasi rilis

- [ ] Jalankan tes unit dan integrasi bertarget dengan DB disposable, `bun run typecheck`, `bun run build`, dan `git diff --check`. Uji migrasi dari schema saat ini dan API dengan role database runtime.
- [ ] Ukur query plan dan latensi pada dataset sintetis setara volume produksi. Target awal p95 respons katalog ≤300 ms, dashboard bulanan ≤1,5 detik dan drilldown ≤500 ms, untuk 5 pengguna paralel pada staging. Pastikan indeks mengikuti hasil ukur dan tidak ada kueri per baris. Bandingkan angka DB, API dan UI pada fixture yang sama.
- [ ] Terapkan migrasi aditif di staging sebelum kode baru. Lakukan pilot lewat grant terbatas dan cek jalur pemulihan dengan menarik izin viewer, mengarsipkan topik atau kembali ke versi aplikasi sebelumnya. Simpan data konfigurasi dan histori audit.

## 5. Bukti pada tahap perencanaan

Pemeriksaan Python terhadap XML workbook lulus 6 pemeriksaan struktur/formula, termasuk dua anomali AREA 3, kolom Availability kosong, referensi Monthly dan Daily, serta rasio Low AREA 3. Dua puluh perbandingan nilai Real yang tersimpan terhadap perhitungan ulang pada empat branch juga lulus. Pemeriksaan membaca nilai tersimpan dan formula, tanpa menjalankan ulang mesin kalkulasi Excel. Tes aplikasi dan sasaran latensi di atas berlaku setelah implementasi.

Baseline `bun test apps/api/src/report-time.test.ts` lulus 3 tes dengan 10 assertion untuk helper tanggal laporan yang sudah tersedia. Pengujian tersebut mencakup batas hari WIB dan input tanggal invalid. Perilaku khusus CNOP tercakup dalam rencana uji tahap B.
