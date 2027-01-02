# Desain dashboard IOFN di Pengawalan

Keputusan produk untuk pilot tercatat di bawah. Tahap pertama mencakup PI 12–16. PI lain tetap ada di katalog dan siap diberi target sambil menunggu definisi serta sumber perhitungannya.

## Keputusan produk

- **Pengawalan** membuka **IOFN** sebagai halaman utama dan menyediakan **Event** untuk Pemenangan Balnus serta topik yang diterbitkan oleh Superadmin. IOFN merupakan halaman bawaan dengan katalog 24 PI, Ringkasan, dan empat tab kelompok. Editor topik mengelola Event. Untuk IOFN, Superadmin hanya mengelola target.
- Target per PI berlaku sama pada Area, Region, Branch, Service Area, dan Workzone. IOFN memakai cakupan wilayah yang diizinkan untuk akun. Keberadaan event di wilayah tersebut tidak menjadi syarat akses IOFN.
- Untuk target tunggal, Real yang sama dengan atau melebihi target dianggap **Tercapai**. Untuk target rentang, Real yang mencapai batas bawah, berada dalam rentang, atau melampaui batas atas juga dianggap **Tercapai**. Rentang tetap tampil lengkap sebagai acuan.
- PI dengan sumber terverifikasi dan hasil evaluasi yang sah tetapi tanpa tiket yang dapat dinilai menampilkan **Real 100%** dan **Tercapai**, dengan jumlah tiket yang dinilai tetap nol. PI yang datanya belum tersedia atau gagal dimuat tidak memiliki nilai Real.
- PI 12–16 memakai definisi populasi dan penilaian TTR CNOP yang sudah ada. IOFN memakai hitungan dasarnya dan menerapkan target IOFN. Pemenangan Balnus muncul di Event dan laporan TTR CNOP tetap dapat dibuka dari sana.

## Pilihan arsitektur

| Pilihan | Konsekuensi |
| --- | --- |
| Menambah tampilan IOFN yang memakai mesin hitung bersama | Aturan kelas tiket, pengecualian, dan pengecekan Resolve Date tetap berada di satu tempat. Target serta tampilan tiap laporan dapat dikelola sesuai kebutuhannya. Ini pendekatan yang diusulkan. |
| Memindahkan halaman CNOP ke IOFN | Navigasi lebih ringkas setelah IOFN stabil. Perlu pengalihan tautan lama, penyesuaian akses halaman, dan verifikasi bahwa pengguna laporan lama masih memperoleh hasil yang sama. |
| Menjalankan salinan laporan CNOP khusus IOFN | Bisa menyesuaikan tampilan secara cepat. Setiap perubahan aturan penilaian membutuhkan pembaruan dan pengujian pada dua tempat. |

## Dashboard dan frontend

```text
Pengawalan  [IOFN]  [Event]                             [Bulan laporan]
Ringkasan   WHF   ENT   WHM   ONM
Wilayah  Area / Region / Branch / Service Area / Workzone

PI                       Branch A             Branch B
                         Real | Ach | Tren     Real | Ach | Tren
WHF
PI 1 Assurance Guarantee 96%    100%  ↑        95%    100%  =
```

Ringkasan memakai satu matriks dengan Branch sebagai tingkat awal. Kolom No. dan Performance Indicator tersusun di kiri dalam empat kelompok warna dan tetap terlihat saat tabel digeser. Header wilayah menaungi Real, Ach, dan Tren. Target efektif tampil di bawah nama indikator. PI 3 tampil sebagai satu baris dengan Real gabungan dari jumlah Comply dibagi jumlah tiket dinilai seluruh segmen PI 3. Tiket menunggu dan tanggal tidak valid tidak masuk penyebut. Rincian tetap menyediakan pemilihan tipe pelanggan. Tipe pelanggan WHF untuk PI lain tetap tampil sebagai subbaris jika tersedia. Sel di bawah target beraksen merah. Klik nama wilayah untuk turun tingkat.

Worker mengambil snapshot pada menit terakhir hari dalam WIB untuk bulan berjalan dan bulan sebelumnya. Tren membandingkan Real pada presisi tampilan dengan snapshot kemarin untuk bulan, wilayah, PI, dan segmen yang sama. Nilai tanpa tiket yang dinilai tidak memiliki pembanding. Akun dengan cakupan wilayah parsial melihat tanda —. Repeat Faults hanya dibandingkan untuk akun dengan cakupan histori global, dan WHM memerlukan revisi pengecualian yang sama. Jika jadwal terlewat atau kueri dibatasi, hasil yang tidak tersedia tetap tampil —.

Tren PI 3 menggunakan Real gabungan dari snapshot. Snapshot lama yang hanya memiliki nilai per segmen tidak menyediakan pembanding gabungan.

Di tab kelompok, operator memilih satu PI atau semua PI dalam kelompok tersebut untuk melihat tabel per wilayah. Baris dapat dibuka satu tingkat pada hierarki **Area → Region → Branch → Service Area → Workzone**. Tab WHM menampilkan `Comply`, `Not Comply`, `Real`, dan status pada setiap wilayah. Target bersama tersedia di tabel indikator di atasnya. Pada layar sempit, tampilan satu PI tetap tersedia dan status dapat dibaca dari teks. Daftar rincian mempertahankan filter dan fokus saat pengguna kembali.

Status yang ditampilkan terdiri dari **Tercapai**, **Belum tercapai**, **Belum tersedia**, dan **Data gagal dimuat**. Untuk target rentang, **Belum tercapai** berarti Real lebih kecil dari batas bawah. Baris dengan nol tiket yang dapat dinilai tetap dapat dibedakan dari hasil yang berbasis sampel melalui jumlah tiket pada rincian. Skor gabungan memerlukan bobot resmi.

Frontend mengikuti AppShell, filter wilayah, tabel padat, dan drawer yang sudah digunakan DOMPIS. Rancangan route adalah `/pengawalan/iofn`, `/pengawalan/event`, dan `/admin/pengawalan/target-iofn`. Daftar Event memakai katalog topik, publikasi, dan akses yang sudah ada. Tautan langsung Pemenangan Balnus dan topik lain tetap dapat dibuka. Pilihan tab, bulan, dan wilayah IOFN disimpan di URL sesuai scope. Rincian dimuat saat dibuka. Tampilan menyajikan waktu perhitungan WIB, dan panel konfigurasi menjadi tempat meninjau revisi serta histori target.

## Katalog PI dan kesiapan data

| PI | Kelompok | Indikator | Target | Dasar yang ditemukan dan hal yang perlu dipastikan |
| --- | --- | --- | --- | --- |
| 1 | WHF | Assurance Guarantee | 91,71% | GAUL dihitung saat incident baru untuk Service No yang sama dibuat dalam 30 hari sejak Reported Date tiket awal, setelah tiket awal ditutup. Bulan laporan mengikuti Reported Date incident kedua dalam WIB. Tiket eligible berikutnya setelah jendela habis memulai jendela baru. LAPUL dihitung terpisah. Tiket anak GAMAS masuk cakupan. Jumlah GAUL langsung tampil. Real tampil — dengan status Menunggu data jika tiket closed belum ada atau jumlahnya masih lebih kecil daripada jumlah Service No dengan GAUL. |
| 2 | WHF | Service Availability | 98,52% | Ditunda sampai sumber data dan rumus tersedia. |
| 3 | WHF | TTR Comply 36 jam (non-HVC) | 98,50%–99,60% | Stage 1 memakai 24 jam untuk Reguler dan Silver jika tersedia, serta 12 jam untuk Gold. Hasil ditampilkan per Customer Type yang memiliki tiket eligible. Real dihitung dari Comply dan Not Comply. Jika semua tiket masih menunggu, Real tampil — dengan status Menunggu Dinilai. |
| 4 | WHF | TTR Comply 3 jam (D,V) | 95,25% | Tahap awal memakai Stage 1 selama 3 jam untuk Diamond dan VVIP. Ambang Stage 2 yang dicatat adalah 48 jam. |
| 5 | WHF | TTR Comply 6 jam (P) | 95% | Tahap awal memakai Stage 1 selama 6 jam untuk Platinum. Ambang Stage 2 yang dicatat adalah 48 jam. |

| 6 | ENT | Assurance Guarantee DATIN | 91% | Ikuti Repeat Faults WHF untuk cakupan DATIN. Gunakan Service No dan jendela 30 hari. Anak GAMAS masuk cakupan. |
| 7 | ENT | TTR Indibiz Reguler 24 jam | 95% | Semua jenis tiket Indibiz masuk cakupan. |
| 8 | ENT | TTR K1 DATIN 43 menit | 90% | Real dan Ach 100% jika tidak ada DATIN K1. Penilaian tiket K1 menunggu penanda kedua jalur mati. |
| 9 | ENT | TTR K2/K1 Repair DATIN 3,6 jam | 96% | Real dan Ach 100% jika tidak ada DATIN K1, termasuk jika ada K2. Jika ada K1, fase awal menilai K2 sampai K1 Repair dapat dikenali. |
| 10 | ENT | TTR K3 DATIN 7,2 jam | 92% | Berlaku untuk semua DATIN K3. |
| 11 | ENT | TTR Compliance WiFi | 95% | Ikuti aturan DOMPIS untuk `WIFI-ID` dengan batas 24 jam. |
| 12 | WHM | MTTRi Critical | 73% | Pakai penilaian CNOP Critical, 4 jam. |
| 13 | WHM | MTTRi Low | 91% | Pakai penilaian CNOP Low, 24 jam. |
| 14 | WHM | MTTRi Major | 82% | Pakai penilaian CNOP Major, 8 jam. |
| 15 | WHM | MTTRi Minor | 91% | Pakai penilaian CNOP Minor, 12 jam. |
| 16 | WHM | MTTRi Premium Site | 91% | Pakai penilaian CNOP Premium, 2 jam. Alias Premium dan Premium Site mengikuti CNOP. |
| 17 | WHM | Transport Service Availability Access* | 99,70%–99,96% | Katalog CNOP menyebut Transport Availability, tetapi angka itu masih ditandai tidak tersedia oleh endpoint katalog. Perlu sumber uptime dan downtime Access, unit ukur, dan arti `*`. |
| 18 | ONM | % Closed SQM EBIS DATIN | 92% | Klasifikasi SQM, keluarga DATIN, dan lifecycle tersedia. Perlu pemetaan EBIS DATIN, penyebut resmi, periode, dan perlakuan backlog. |
| 19 | ONM | % Closed SQM HSI | 79% | Klasifikasi SQM dan lifecycle tersedia. Perlu pemetaan SQM HSI dan definisi penyebut, tanggal, serta backlog. |
| 20 | ONM | Underspec DATIN | 90% | Perlu definisi indikator, data pengukuran atau jenis tiket, hasil yang memenuhi syarat, penyebut, dan arah pencapaian. |
| 21 | ONM | Underspec HSI EBIS | 90% | Perlu definisi indikator dan pemetaan layanan HSI EBIS. Kategori `UNSPEC` di DOMPIS belum dapat diasumsikan mewakili PI ini. |
| 22 | ONM | MTTRq RAN to Core Critical* | 88,30%–91,30% | Perlu sumber event dari RAN ke Core, sumber severity Critical, jam awal/akhir, definisi persen, dan arti `*`. |
| 23 | ONM | MTTRq RAN to Core Major* | 88,30%–91,30% | Perlu definisi MTTRq dan pemetaan severity Major dari sumber resminya. |
| 24 | ONM | MTTRq RAN to Core Minor* | 93,50%–94,90% | Perlu definisi MTTRq dan pemetaan severity Minor dari sumber resminya. |

Untuk PI 3–5 WHF, durasi tetap `Resolved Date − Reported Date`. Tiket selesai dengan Resolved Date valid masuk ke bulan Resolved Date dalam WIB. Tiket Open atau yang tanggal resolusinya belum valid tetap tampil di bulan Reported Date sebagai Menunggu Dinilai atau perlu pemeriksaan.

Metodologi WHF, target kuartalan sumber, serta pemetaan kandidat INSERA/NOSSA tercatat di [Fixed Broadband (WHF)](../../fixed-broadband-whf.md). Kolom target pada tabel katalog di atas menunjukkan konfigurasi IOFN.

ENT hanya menghitung tiket dari bucket Customer. PI TTR yang aktif mengikuti WHF untuk nilai Real dan Ach saat cakupan kosong atau belum ada tiket yang bisa dinilai. Rincian waktu penilaian dan pemetaan K1 tercatat di [Enterprise (ENT)](../../enterprise-ent.md).

WHF PI 1 dan PI 3–5 tersedia di ringkasan, kelompok wilayah, serta pratinjau target. Tab WHF dibuka pada tampilan **TTR Comply** dengan PI 3–5 dalam satu tabel per wilayah. Setiap Customer Type memakai ambang dan target PI masing-masing. **Assurance Guarantee** dan **Service Availability** memiliki tampilan tersendiri. Detail tiket individual yang berhalaman pada pilot tetap tersedia untuk PI 12–16. Bila perhitungan WHF mencapai batas waktu, kapasitas baris, atau dua kueri WHF bersamaan per proses API, respons menampilkan **Perhitungan dibatasi** pada indikator yang terdampak. Batas waktu WHF empat detik berlaku di dalam snapshot baca dan kegagalannya dipulihkan dengan savepoint agar hasil WHM tetap tersedia.

Untuk PI 12–16, gunakan `Real = Comply ÷ (Comply + Not Comply) × 100`, setelah pengecualian Incident Domain aktif dan validasi Resolve Date terhadap Reported Date serta waktu laporan. Periode memakai Reported Date dalam bulan laporan WIB. Pada tingkat induk, gabungkan hitungan tiket dalam scope lalu hitung ulang rasionya. Terapkan aturan Real 100% jika kueri berhasil dan penyebut nol. Rumus availability dan indikator eksternal mengikuti definisi sumber yang disetujui, termasuk bobot agregasinya.

## Editor target dan kendali perubahan

**Kelola Pengawalan → Target PI IOFN** menampilkan revisi yang berlaku pada bulan berjalan, editor draf, dan riwayat. Form dikelompokkan per WHF, ENT, WHM, dan ONM. Indikator bertarget tunggal memiliki satu input persen. Indikator rentang memiliki input batas bawah dan batas atas. Pratinjau menampilkan nilai lama dan baru serta perubahan status jika sumber PI sudah siap, dengan filter bulan sampel dan wilayah. Draf sementara berada di halaman editor sampai dipublikasikan.

Publikasi memerlukan Superadmin aktif dengan scope global, izin Kelola Pengawalan, pemeriksaan Origin dan CSRF, konfirmasi kata sandi, dan revisi draf yang cocok. Transaksi singkat menyimpan revisi dan audit secara atomik. Revisinya lengkap untuk 24 PI dan versi terbit hanya dibaca. Pemulihan dilakukan dengan menyalin versi lama ke draf dan menerbitkan revisi baru. Pembaruan bersamaan menghasilkan konflik yang dapat dimuat ulang.

Skema usulan terdiri dari `iofn_target_revisions` dan `iofn_targets`. Setiap PI mempunyai satu baris dalam satu revisi. Persen disimpan sebagai basis point bilangan bulat, sehingga 91,71% disimpan sebagai `9171`. Validasi memeriksa tipe target, nilai 0%–100%, urutan batas, kunci 1–24, dan kelengkapan revisi. Definisi sumber, formula, serta populasi terpisah dari editor target. Superadmin menentukan bulan efektif dalam WIB. Usulan perilaku editor adalah bulan berjalan sebagai pilihan awal dan bulan mendatang dapat dipilih. Periode sebelum bulan efektif memakai target sebelumnya. Setelah publikasi, laporan bulan efektif dan setelahnya memakai revisi yang berlaku untuk bulan masing-masing. Publikasi baru dengan bulan efektif yang sama memakai revisi terbit terakhir untuk bulan tersebut. Katalog awal menyediakan target dasar sebelum ada revisi.

## API dan backend

| Endpoint usulan | Kegunaan |
| --- | --- |
| `GET /api/pengawalan/iofn/summary` | Mengembalikan 24 PI untuk bulan dan wilayah yang dipilih, termasuk status data dan target efektif. |
| `GET /api/pengawalan/iofn/groups/:group` | Membaca PI di kelompok tertentu dan anak wilayah pada tingkat berikutnya. |
| `GET /api/pengawalan/iofn/groups/all` | Membaca seluruh PI per wilayah dalam satu snapshot berhalaman. Default Branch untuk cakupan tanpa lokasi. Respons juga memuat target efektif dan metadata lingkup laporan. |
| `GET /api/pengawalan/iofn/organization` | Menampilkan pilihan hierarki wilayah dalam scope pengguna. |
| `GET /api/pengawalan/iofn/metrics/:pi/details` | Rincian berhalaman untuk Comply dan Not Comply pada PI 3–5, 7, dan 9–16. WHF memerlukan segmen pelanggan. WHM juga mendukung hasil belum dinilai dan pengecualian sesuai izin. |
| `GET /api/admin/pengawalan/iofn-targets` dan `/history` | Membaca target terbaru, target menurut bulan atau revisi, serta riwayat berhalaman. |
| `POST /api/admin/pengawalan/iofn-targets/preview` | Membandingkan draf dengan target yang berlaku pada bulan efektif memakai sampel tiket. |
| `POST /api/admin/pengawalan/iofn-targets` | Menerbitkan perubahan dengan audit setelah verifikasi ulang kata sandi. |

Elysia memeriksa akses halaman IOFN, `pengawalan.read`, `tickets.read` untuk data tiket, dan scope wilayah sebelum agregasi atau rincian. Predikat publikasi CNOP saat ini mengunci path Pemenangan Balnus. Ekstraksi logika hitung bersama perlu mempertahankan batas tersebut pada endpoint CNOP di Event. Endpoint IOFN menerapkan scope tiket dan hierarki yang diizinkan untuk akun secara langsung.

Backend membaca konfigurasi efektif sekali per permintaan. PI 12–16 berbagi predikat TSEL, pengecualian, waktu resolve, dan kelompok hitung CNOP dalam satu agregasi berbasis himpunan. Server mengembalikan `asOf`, revisi data, versi definisi, versi target, nilai aktual, target, hitungan pendukung, dan status. Filter yang sama mengikat ringkasan dan cursor rincian. Penyegaran diminta bila revisi atau cakupan berubah. Perbandingan target memakai nilai sebelum pembulatan tampilan.

Ringkasan memuat 24 kolom PI tanpa satu kueri per PI. Tampilan per wilayah membaca satu halaman unit melalui endpoint gabungan dan memakai agregasi WHF, ENT, serta CNOP dalam snapshot yang sama. Turun tingkat memuat wilayah yang dibuka saja. Daftar tiket berhalaman dan mengikuti scope yang sama. KPI tanpa sumber terverifikasi tetap terlihat dengan status datanya.

## Tahapan dan kriteria penerimaan

1. Bangun katalog, navigasi IOFN dan Event, ringkasan, tab kelompok, kontrol akses, dan target berversi. Uji akses Event dan tautan lama, bulan efektif WIB, konflik publikasi, dan akses di luar wilayah.
2. Hubungkan PI 12–16 pada lima tingkat wilayah. Bandingkan Comply, Not Comply, Exclude, data belum valid, dan Real dengan CNOP menggunakan bulan serta scope identik. Uji penyebut kosong, data belum tersedia, kegagalan kueri, nilai di bawah dan tepat pada batas bawah, serta nilai di atas batas atas. Capaian IOFN mengikuti target IOFN.
3. Hubungkan PI tiket WHF, ENT, dan ONM setelah pemilik mengesahkan pemetaan serta file contoh perhitungan. Hubungkan availability dan MTTRq setelah sumber, jenis unit, dan aturan agregasi diperoleh. Gunakan fixture tanpa data pelanggan.
4. Uji responsif, keyboard, kualitas data, rincian sesuai ringkasan, dan biaya kueri. Rilis pilot secara terpisah melalui flag IOFN setelah kesiapan akses, migrasi konfigurasi, dan performa diverifikasi.

## Definisi untuk PI lanjutan

Tahap pertama dapat memakai sumber dan aturan TTR CNOP yang sudah terverifikasi dari kode. Untuk PI selanjutnya, Excel atau SOP IOFN perlu menjelaskan pembilang, penyebut, filter jenis tiket, tanggal awal dan akhir, periode, perlakuan pending dan GAMAS, serta contoh angka per wilayah. Prioritas klarifikasi mencakup `D,V`, `P`, K1 Repair, Assurance Guarantee, SQM EBIS/HSI, Underspec, dan tanda `*`. Availability dan MTTRq memerlukan sumber yang dapat dipetakan ke master wilayah beserta contoh hasil.
