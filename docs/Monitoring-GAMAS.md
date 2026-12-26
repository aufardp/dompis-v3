# Rancangan Monitoring GAMAS

## Rilis bucket GAMAS

Bucket `gamas` berlaku untuk jenis GAMAS dan subjenis GAMAS, Feeder, GPON, Distribusi, serta ODP yang dikenali. Prioritas ini juga berlaku jika fakta tiket cocok dengan aturan SQM Update atau Obsolete. Tiket yang hanya terkait sebagai anak tetap memakai bucket sesuai jenisnya. Monitoring menampilkan tiket anak aktif, alasan pemeriksaan, dan total dampak NOSSA dalam cakupan yang diizinkan. Lihat [rencana Bucket dan Monitoring GAMAS](superpowers/plans/2026-12-26-bucket-dan-monitoring-gamas.md).

### Deploy dan backfill

1. Terapkan migrasi `0052_gamas_operational_bucket` dan `0053_gamas_bucket_backfill_journal`. Migrasi pertama mengganti constraint tiket dan rollup. Jadwalkan saat beban rendah karena validasi constraint membaca tabel. Rilis API dan web yang menerima nilai `gamas` sebelum menjalankan worker versi baru.
2. Dari host database, muat `NOSSA_BUCKET_BACKFILL_DATABASE_URL` melalui pengaturan rahasia yang tersedia. Skrip menerima koneksi PostgreSQL melalui socket lokal untuk `dompis_v3` atau database disposable `dompis_v3_test_*`. Gunakan role operator yang berwenang atas tiket, rollup, revisi, dan jurnal. Jurnal tidak memerlukan izin tambahan untuk role API atau worker.
3. Tinjau hasil preview per bucket asal dan lifecycle. Baris yang bucket asalnya `gamas` sudah benar.

```sh
bun scripts/backfill-gamas-buckets.ts preview
```

4. Jalankan pilot satu batch. Simpan UUID `run` dari output. Setiap transaksi memeriksa hingga 2.000 UUID berikutnya dan mengubah maksimal 200 tiket secara default. Jika `changed=0` dan `done=false`, cursor sudah bergerak melalui satu halaman tanpa kandidat yang perlu diubah. Bandingkan ringkasan bucket dan rollup dengan daftar tiket serta cek kesehatan polling.

```sh
bun scripts/backfill-gamas-buckets.ts apply --confirm=dompis_v3 --batch-size=200
bun scripts/backfill-gamas-buckets.ts apply --confirm=dompis_v3 --run=UUID_DARI_OUTPUT --batches=10
```

5. Lanjutkan dengan UUID yang sama sampai `done=true`, lalu jalankan preview ulang untuk mengukur kandidat tersisa. Tiap batch menyimpan cursor dan jurnal dalam transaksi yang sama dengan perubahan tiket. Jika proses berhenti, gunakan UUID tersebut untuk melanjutkan.

Untuk membatalkan perpindahan, gunakan `rollback` dengan UUID run yang sama. Apabila perubahan klasifikasi juga harus dibatalkan, rilis writer yang memakai aturan lama terlebih dahulu. Rollback memeriksa versi tiket pada jurnal dan melewati tiket yang sudah diperbarui setelah backfill. Tinjau jumlah `conflicts` pada output dan cocokkan jurnal dengan kondisi tiket. Run yang sudah memasuki rollback tidak bisa dilanjutkan lewat `apply`. Skema baru tetap kompatibel selama pemulihan.

```sh
bun scripts/backfill-gamas-buckets.ts rollback --confirm=dompis_v3 --run=UUID_DARI_OUTPUT --batches=10
```

## Penempatan

Tempatkan **Monitoring GAMAS** sebagai menu utama dengan rute usulan `/monitoring-gamas`. Dashboard dipakai untuk melihat gangguan aktif, tren insiden, durasi pemulihan yang tercatat, dan sebaran dampak. Sediakan tautan dari detail tiket di Ticket Management ke grup GAMAS yang dapat diakses pengguna.

## Susunan dashboard

| Bagian | Isi dan tindakan |
| --- | --- |
| Ringkasan | Gangguan aktif saat ini, grup dalam periode, tiket anak dalam grup tersebut, dan median durasi pemulihan dari sampel yang valid. |
| Tren gangguan | Jumlah grup dengan induk dilaporkan per hari atau minggu. Klik periode untuk membuka daftar grup terkait. |
| Durasi pemulihan | Median, persentil 90, dan jumlah induk dengan durasi valid. Tampilkan jumlah yang belum bisa dihitung. |
| Dampak wilayah | Jumlah grup dan tiket anak per Region, Branch, Service Area, atau Workzone. Klik wilayah untuk menyaring grup dan membuka daftar anak yang cocok. |
| Daftar gangguan | Tabel grup induk–anak dengan pencarian incident dan tab **Aktif saat ini** serta **Riwayat**. |

Riwayat menggunakan rentang tanggal WIB, dengan usulan awal 30 hari. Tab Aktif saat ini mencakup gangguan aktif yang dilaporkan lebih lama. Filter jenis GAMAS, status, dan wilayah berlaku pada tampilan yang relevan, dengan label periode atau populasi di setiap bagian. Tampilkan waktu sinkronisasi terakhir dan keadaan data yang terlambat.

## Definisi angka

- Tren dihitung dari `reported_at` induk yang terlihat. Grup dengan detail induk tidak tersedia tetap bisa dibuka dari daftar anak yang terlihat dan diberi hitungan tersendiri. Grup tanpa tanggal induk yang terverifikasi tidak dimasukkan ke titik tren.
- Pemilik mengonfirmasi bahwa `resolve_at` tiket induk mewakili waktu pemulihan GAMAS. Di database DOMPIS, gunakan kolom `resolved_at`: durasi pemulihan dihitung dari `resolved_at - reported_at` pada induk dengan lifecycle closed dan waktu yang valid. Jika waktu kosong atau terbalik, tampilkan durasi sebagai tidak tersedia dan keluarkan tiket tersebut dari perhitungan median dan persentil 90.
- Gangguan aktif dihitung dari lifecycle open pada induk yang terlihat. Status induk dan status anak ditampilkan terpisah. Grup dengan status induk unknown atau tidak tersedia tidak dihitung sebagai aktif atau pulih berdasarkan status anak.
- Dampak wilayah berasal dari Workzone tiket anak yang dapat diakses. Satu grup bisa tercatat di beberapa wilayah. Total dashboard menghitung setiap grup sekali sehingga jumlah grup per wilayah dapat melebihi total. Tiket anak tanpa Workzone ditampilkan sebagai **Wilayah belum terpetakan** jika ruang lingkup akses mengizinkannya.

## Data dan aturan cakupan

- Tiket berjenis GAMAS menjadi kandidat untuk bucket GAMAS. Sebelum implementasi, validasi nilai jenis yang dipakai, urutan prioritas terhadap bucket yang ada, serta dampak pada data historis dan laporan KPI.
- Hubungkan tiket anak ke induk lewat `tickets.gamas_incident`, yang berasal dari `Induk_gamas`, dengan mencocokkannya ke `tickets.incident`. Anak dapat berasal dari jenis lain, termasuk Customer. Keanggotaan grup tidak mengubah bucket operasional anak atau perhitungan KPI-nya.
- Jika induk belum tersedia atau tidak dapat diakses, tiket anak yang boleh dilihat tetap muncul dalam grup. Gunakan pesan yang sama, **Detail induk tidak tersedia**, tanpa membuka identitas atau status induk yang tidak boleh dilihat.
- API menerapkan cakupan pengguna pada induk dan anak. Hitungan, hasil pencarian, dan daftar anak dihitung dari tiket yang dapat diakses. Referensi kosong atau mengarah ke tiket sendiri tidak membentuk relasi anak.

## Tampilan tabel

- Satu baris per grup. Tampilkan incident, jenis GAMAS, dan status induk jika dapat diakses, serta jumlah anak yang dapat dilihat. Gunakan tombol untuk membuka atau menutup daftar anak.
- Setiap baris anak menampilkan incident, status, dan workzone. Pencarian berdasarkan incident anak dapat mengarahkan operator ke grupnya tanpa menampilkan tiket di luar cakupan.
- Paginasi tabel utama mengikuti grup. Untuk grup besar, muat anak bertahap di dalam baris tanpa memindahkan grup ke halaman lain.
- Tampilkan **Jumlah grup GAMAS** dan **Jumlah tiket anak** secara terpisah. Contoh: satu induk dengan 20 anak tampil sebagai **1 grup GAMAS** dan **20 tiket anak**.

## Urutan implementasi dan penerimaan

1. Audit data historis dengan kueri hanya baca untuk memeriksa jenis induk, kelengkapan referensi anak, distribusi ukuran grup, Workzone yang tersedia, dan kelengkapan serta validitas tanggal pemulihan. Validasi dampak bucket terhadap KPI sebelum menetapkan aturan klasifikasi.
2. Bangun satu dasar data dengan cakupan pengguna untuk daftar grup, daftar anak, dan ringkasan. Uji induk di luar cakupan, akses lintas wilayah, referensi kosong, dan kecocokan angka dashboard dengan detail saat filter diterapkan. Ukur kueri sebelum menambah indeks.
3. Bangun dashboard dan navigasi ke detail. Verifikasi bahwa grup lintas wilayah dihitung sekali pada total, satu grup tetap utuh saat pindah halaman, dan data tanpa waktu pemulihan tidak tercampur ke perhitungan durasi.

## Spesifikasi rilis pertama

Status: dashboard dan navigasi telah diimplementasikan. Audit data historis dibutuhkan sebelum menetapkan aturan permanen bucket dan menjalankan backfill. Kode saat ini menurunkan kandidat jenis GAMAS dari `source_ticket=GAMAS` dan mengenali tipe seperti FEEDER, GPON, DISTRIBUSI, dan ODP. Classifier bucket masih belum memiliki cabang GAMAS. Definisi awal keanggotaan dashboard adalah jenis kanonis `jenis_tiket_1 = GAMAS`. Gunakan `jenis_tiket_2` sebagai jenis rinci, dengan kategori “Belum terklasifikasi” jika kosong. Audit kesesuaian antara jenis kanonis, sumber, bucket saat ini, dan referensi induk sebelum menyetujui klasifikasi baru.

### Alur UI dan UX

1. Operator membuka **Monitoring GAMAS**. Tab awal **Aktif saat ini** menampilkan gangguan dengan induk open dari semua umur. Urutkan dari yang paling lama dilaporkan, dengan tanggal kosong di akhir. Header menampilkan waktu pembaruan data dari status sinkronisasi yang tersedia.
2. Operator memilih **Riwayat** untuk melihat tren, durasi pemulihan, dampak wilayah, dan tabel pada satu rentang laporan induk. Rentang awal 30 hari kalender WIB termasuk hari ini. Kontrol pembanding tren menggunakan hari atau minggu WIB dengan batas minggu Senin. Grup diurutkan dari laporan terbaru. Status induk memakai status terakhir yang diketahui, termasuk untuk grup di periode lampau.
3. Operator memilih wilayah, jenis, status, atau mencari incident secara persis. Filter wilayah memakai nama unit dan mempertahankan pilihan hierarki yang valid. Klik titik tren atau baris dampak mempersempit tabel, menampilkan filter aktif, dan menyediakan **Hapus filter**. Jika operator datang dari detail tiket, buka grup melalui tiket yang dirujuk dan perluas anak terkait.
4. Tabel utama menampilkan **Incident induk**, **Jenis**, **Status**, **Dilaporkan**, **Usia/Durasi pemulihan**, dan **Tiket anak**. Baris anak memuat **Incident**, **Status**, dan **Workzone** serta tautan detail tiket yang diizinkan. Di layar kecil, tampilkan ringkasan utama dan tombol **Lihat anak** terlebih dahulu. Kontrol buka/tutup bisa dipakai dengan keyboard dan menyampaikan status terbuka ke pembaca layar. Grafik menyediakan nilai teks atau tabel yang dapat dibaca tanpa mengandalkan warna.
5. Sediakan tab **Perlu verifikasi** untuk referensi anak dengan detail induk yang tidak tersedia dan induk terlihat dengan lifecycle unknown. Tab ini memakai populasi tersendiri tanpa filter tanggal laporan induk. Tampilkan loading, hasil kosong, gagal memuat, dan data terlambat sebagai keadaan berbeda. Hasil kosong pada filter tidak ditampilkan sebagai gangguan nol untuk seluruh cakupan.

### Aturan filter dan hitungan

- Cakupan akun diterapkan pada induk dan anak sebelum membuat respons. Pada tiap tab, filter jenis dan status memakai data induk yang dapat dilihat. Pilihan tanggal hanya berlaku untuk Riwayat dan memakai interval awal hari inklusif sampai awal hari sesudah tanggal akhir eksklusif.
- Saat filter wilayah dipilih, grup masuk hasil jika induk yang dapat dilihat berada di wilayah tersebut atau ada anak yang dapat dilihat di wilayah tersebut. Hitungan tiket anak, rincian anak, dan tabel dampak hanya memakai anak yang cocok dengan wilayah terpilih. Induk yang cocok dengan wilayah tanpa anak yang cocok dapat memiliki hitungan anak nol. Filter jenis, status dan tanggal membatasi grup, bukan status atau tanggal masing-masing anak.
- Ringkasan, grafik, dan tabel berbagi populasi dan filter pada tab yang sama. Grafik tren memakai tanggal laporan induk. Median dan P90 berlaku pada induk dari populasi terpilih yang closed dan punya durasi valid. Label metrik menjelaskan bahwa pemulihan dihitung untuk gangguan **yang dilaporkan dalam periode**, dan menampilkan ukuran sampel. Jika sampel nol, tampilkan **Tidak tersedia**.
- Untuk pencarian, cocokkan incident terhadap tiket yang dapat diakses. Jika yang cocok adalah anak, tampilkan grupnya dan sorot tiket anak tersebut tanpa menyembunyikan anak lain yang sesuai filter. Hasil di luar filter saat ini diberi cara yang jelas untuk mereset filter. Jangan mengalihkan data orang lain ketika hanya nomor induknya yang cocok.
- Setiap grup memiliki satu kunci pengelompokan dan setiap anak dihitung sekali. Gunakan hubungan langsung dari referensi NOSSA dan perlakukan nilai kosong, placeholder yang terbukti, referensi ke dirinya sendiri, siklus, serta hubungan yang bertentangan sebagai data yang harus diperiksa. Gunakan bukti aktual untuk aturan normalisasi. Jumlah anak dashboard berasal dari baris anak di DOMPIS dalam cakupan pengguna.

### Frontend, API, dan database

| Lapisan | Rencana |
| --- | --- |
| Frontend | Tambah halaman SvelteKit `/monitoring-gamas` dan menu di AppShell. Simpan tab dan filter non-cursor di URL. Reset paginasi saat filter berubah. Gunakan komponen grafik, tabel, dan status sinkronisasi yang sudah ada bila sesuai. Muat daftar anak saat baris dibuka. |
| API | `GET /api/gamas/dashboard` mengembalikan kartu, tren, dampak, dan satu halaman grup dari snapshot satu kueri. `GET /api/gamas/groups/:anchorId/children` memuat anak dan `GET /api/gamas/organization` memuat opsi wilayah yang boleh diakses. Gunakan UUID induk atau UUID anak yang dapat diakses sebagai titik masuk dan validasi ulang pada setiap permintaan. Jangan tampilkan referensi induk tersembunyi sebagai ID eksternal grup. Terapkan `tickets.read`, respons privat, dan kontrak filter yang sama pada ketiga rute. |
| Kontrak respons | Sertakan waktu acuan, jumlah grup, jumlah anak, dan jumlah sampel durasi yang dipakai. DTO grup memisahkan induk yang tersedia dari informasi agregat anak. DTO anak hanya membawa nama wilayah, status, incident dan ID yang diizinkan. Endpoint daftar mengembalikan cursor dan urutan stabil dengan pemecah seri. |
| Basis data | Gunakan tabel tiket dan hierarki Workzone yang ada. Pakai predicate akses bersama, gabungkan referensi anak dengan incident induk, lalu lakukan agregasi per grup. Periksa rencana kueri dan ukur beban sebelum memutuskan indeks untuk lookup referensi GAMAS. Batasi halaman awal 25 grup dan 25 anak serta rentang historis maksimum 90 hari sebagai nilai awal untuk pengukuran. |
| Sinkronisasi | Baca hasil writer NOSSA yang sudah ada. Saat data berubah, muat ulang ringkasan dan daftar dengan filter yang sama. Batalkan permintaan UI lama saat filter berubah. Pertahankan tabel saat refresh gagal dengan penanda data lama. |

### Peluncuran dan validasi bucket

- Langkah pertama mengaktifkan dashboard setelah daftar dan agregasinya cocok dengan fixture, kueri lokal, dan cakupan pengguna. Audit memerlukan distribusi jenis sumber/kanonis dan bucket, jumlah hubungan valid atau bermasalah, jumlah anak per induk, serta persentase waktu pemulihan valid. Baseline juga harus mencakup latensi daftar, ringkasan, dan ekspansi anak pada cakupan sempit serta global.
- Perubahan `operational_bucket` menjadi tahap tersendiri setelah pemilik menyetujui predicate dan prioritas berdasarkan hasil audit. Siapkan versi aturan, fixture persilangan dengan Obsolete dan SQM Update, daftar konsumen kontrak bucket, pratinjau perpindahan bucket, serta backfill bertahap yang bisa dilanjutkan dan dibatalkan lewat jurnal perubahan. Cocokkan sebelum/sesudah untuk Rekap Workorder, Detail WO HI, dan KPI. Saat audit masih terbuka, dashboard bisa disiapkan dari jenis kanonis.
- Penerimaan minimal mencakup tabel dan ringkasan yang cocok saat filter berubah, grup lintas wilayah tanpa penghitungan ganda, induk tersembunyi dengan anak terlihat, anak tersembunyi dengan induk terlihat, tanggal kosong/terbalik, status unknown, pengurutan dan paginasi konsisten, serta keyboard dan layar kecil. Jika status tiket berubah saat pengguna membaca, tampilkan waktu acuan baru pada refresh dan hindari melompat ke halaman pertama.


## Batas versi awal

- Pencarian incident berjalan lintas tab dan rentang laporan, dengan filter jenis, status dan wilayah yang masih dipilih. Ketika hasilnya satu grup dengan anak, tabel membuka grup dan mengutamakan incident anak yang dicari.
- Untuk relasi langsung, tiket dengan referensi valid ke incident lain ditampilkan sebagai anak, termasuk tiket berjenis GAMAS. Calon induk berjenis GAMAS tanpa referensi tersebut menjadi baris induk. Referensi berantai atau melingkar tidak ditelusuri. Ketika tidak ada induk yang dapat ditampilkan, grup masuk Perlu verifikasi.
- Akses mengikuti aturan tiket yang ada. Tiket tanpa Workzone dalam jalur organisasi aktif tidak dapat masuk ringkasan atau daftar pada rilis ini.
- Dashboard memperbarui data setiap 60 detik saat tab browser terlihat. Riwayat menunjukkan status terakhir untuk cohort menurut tanggal laporan induk. Audit populasi nyata dan pengukuran beban diperlukan sebelum rollout dan keputusan indeks.

## Rancangan generasi berikutnya

Bagian ini menggantikan urutan default dan interval refresh versi awal. Detail pelaksanaan ada di [Rencana implementasi Monitoring GAMAS](superpowers/plans/2026-12-22-monitoring-gamas-operasional.md).

### Layar operator

- Buka tab **Aktif saat ini** dengan filter wilayah dan jenis yang mudah dijangkau. Ringkasan menampilkan jumlah gangguan aktif dan tiket anak yang terlihat. Baris pertama adalah induk aktif dengan waktu laporan NOSSA terbaru dalam hasil. Tampilkan incident, jenis, status NOSSA, waktu laporan WIB, usia, wilayah induk, dan jumlah anak yang terlihat. Jam kosong berada di akhir. Sediakan pilihan **Terlama** untuk triase gangguan yang belum pulih.
- Pada halaman pertama dengan urutan default, data baru langsung memperbarui urutan. Pertahankan fokus pada baris atau panel yang sedang dibaca. Pada halaman lanjutan tampilkan tombol **Lihat gangguan terbaru** ketika hasil teratas yang boleh dilihat berubah. Tombol mengembalikan pengguna ke halaman pertama. Induk yang langsung masuk dalam status closed muncul pada **Riwayat** menurut waktu laporan dan periode yang dipilih.
- Gunakan panel detail yang dibuka dari incident induk. Isi panel dengan **Penyebab dan pemulihan**, **Perangkat terdampak**, **Dampak layanan**, dan **Tiket anak**. Di ponsel gunakan panel layar penuh. Muat isi detail saat dibuka, dengan penanda waktu data dan tombol coba lagi.
- Riwayat memuat tren, median/P90, dan dampak per wilayah. Tab **Perlu verifikasi** memuat grup dengan induk yang tidak tersedia atau status tidak diketahui sesuai cakupan. Tampilkan waktu data dimuat dan kesehatan polling sebagai dua indikator berbeda.

### Makna data

| Informasi | Rancangan |
| --- | --- |
| Status dan waktu | Status NOSSA pada induk. Durasi pemulihan berasal dari `C_RESOLVE_DATE − Reported_Date` untuk induk closed dengan waktu valid. Waktu penutupan ditampilkan terpisah bila tersedia. |
| Penyebab | Tampilkan kategori dari `INCIDENT_DOMAIN` dan teks RCA dari `RCA`, `ROOTCAUSE` atau `C_CTS_CAUSE` dengan label sumber masing-masing. Summary dan worklog memberi konteks yang dibaca operator. |
| Pemulihan | Tampilkan `Actual_Solution`, keterangan solusi dan worklog terakhir sebagai informasi dari NOSSA. |
| ODC dan ODP | Ambil token ODC/ODP yang bentuknya dikenali dari Summary dan `TKNODE`. Normalisasi, hilangkan duplikat, dan simpan label sumber untuk setiap token. Tampilkan daftar ODC dan ODP. Hubungan perangkat membutuhkan data topologi yang tervalidasi. |
| Dampak layanan | Tampilkan `SERVICE_IMPACT_GAMAS` dan gunakan `TOTAL_ALL_SERVICE` sebagai cadangan berlabel saat angka pertama tidak tersedia. Saat keduanya tersedia dan berbeda, tampilkan perbedaan. Tampilkan hitungan per layanan sesuai nama field. Angka LIS ditampilkan sebagai metrik tersendiri sesuai label sumber. Nilai kosong atau tidak valid ditampilkan sebagai **Belum tersedia**. Nol eksplisit tetap nol. |
| Tiket anak | Jumlah utama berasal dari relasi anak dalam cakupan pengguna dan filter. Angka `JML_TIKET_ANAK_GAMAS` dari NOSSA adalah total sumber terpisah dan hanya tersedia bagi akun dengan akses global saat filter wilayah tidak aktif. |
| Referensi | `C_IBOOSTER_ALERT_ID` ditampilkan sebagai ID referensi pada detail induk yang berhak dibaca. Nilai `is_induk=false` pada hasil exact match tetap dapat menyertai baris induk. Gunakan jenis kanonis dan relasi anak sebagai dasar pengelompokan. |

Contoh yang diberikan memuat 5 ODC di Summary, 17 ODP unik di TKNODE, dan 3 ODP di Summary yang juga muncul di TKNODE. Angka dampak 894 dan jumlah aritmetis tujuh field layanan 889 ditampilkan sebagai angka sumber. Makna selisih 5 memerlukan konfirmasi hubungan dan cakupan kategori layanan. Grafik dampak lintas gangguan memakai hitungan grup atau hitungan tiket anak dalam cakupan. Jumlah dampak layanan beberapa gangguan tidak bisa dipakai sebagai jumlah pelanggan unik tanpa identitas dan aturan deduplikasi.
