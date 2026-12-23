# Pengawalan Pemenangan Balnus

Kajian awal untuk `/pengawalan/pemenangan-balnus` berdasarkan capture lokal `pengawalan1.png` dan `pengawalan2.png`. Populasi wajib adalah bucket Customer dengan `operational_bucket = 'kpi_customer'`. Kedua panel dan daftar rincian perlu menerapkan pembatasan itu serta cakupan organisasi pengguna di server. Tiket dari bucket lain tetap di luar hitungan meskipun nama kategori, jenis pelanggan atau relasi GAMAS cocok.

Untuk laporan Desember 2026, populasi utama memakai **Reported Date ≥ 1 Desember 2026 pukul 00.00 WIB**, termasuk tiket yang dilaporkan persis pada batas itu. Tiket open yang dilaporkan sebelum batas tersebut ikut dalam Prognosa agar backlog OSLA terlihat; tiket historis yang sudah selesai sebelum H-1 tidak ikut. Runrate hanya memakai tiket yang selesai pada bulan laporan.

## Prognosa TTR

Capture menampilkan matriks Area → Regional → Branch → Service Area dan lima indikator. Angka di bawah berasal dari capture dan menjadi referensi yang perlu dikonfirmasi sebagai target resmi.

| Indikator | Ambang pemulihan | Target capaian |
| --- | ---: | ---: |
| HVC Platinum | 6 jam | 95,00% |
| HVC Gold | 12 jam | 83,00% |
| HVC Diamond | 3 jam | 95,25% |
| Reguler | 24 jam | 99,04% |
| MANJA | 3 jam | 94,79% |

Pemilihan sel wilayah dan indikator membuka ringkasan **Comply MANJA**, **Comply**, dan **Not Comply**, beserta jumlah tiket yang diperlukan untuk mencapai target dan rincian alasan NC. Klik jumlah membuka tiket dengan filter yang sama. Penyebab NC bersifat eksklusif dengan prioritas OSLA → GAMAS → `C_WORKING_HOUR = NO` (NWH) → `C_WORKING_HOUR = YES` (WH). OSLA berlaku untuk tiket NC yang masih open dan dilaporkan sebelum bulan berjalan. Nilai WH/NWH diambil dari field NOSSA; tanggal laporan tidak dipakai untuk menebaknya. Nilai flag yang kosong atau berbeda dari YES/NO tetap dihitung NC dan ditampilkan sebagai belum terpetakan agar selisih tidak disembunyikan.

Contoh Reguler Bali Nusra dari capture memenuhi `1.817 = 1.227 + 590` dan `590 = 60 + 19 + 160 + 351`. Capaian `1.227 / 1.817` adalah 67,53%. Angka **59.642** cocok dengan model tambahan tiket baru yang semuanya comply, yakni pembulatan ke atas dari `(target × total − comply) / (1 − target)` dengan target dalam pecahan. Tambahan tersebut menaikkan pembilang dan penyebut. Hitungan 59.641 masih di bawah target 99,04%, sedangkan 59.642 mencapainya.

## Runrate harian

Dua heatmap menampilkan tiket comply dan not comply per Resolved Date dalam WIB, dengan pengelompokan Regional, Branch, atau Service Area. Pengguna bisa membuka daftar tiket dari angka sel. Tabel menampilkan total per hari dan wilayah serta ringkasan total, rata-rata, dan tanggal puncak. Contoh capture memakai 23 hari untuk rata-rata. Total 25.254 NC menghasilkan 1.098 per hari dan total 49.428 comply menghasilkan 2.149 per hari setelah pembulatan.

Runrate memakai `resolved_at` dalam WIB karena ingest NOSSA menyimpan `C_RESOLVE_DATE` pada kolom ini, sedangkan `closed_at` tidak diisi oleh alur ingest NOSSA. Hari berikutnya dalam bulan tampil kosong. Hari yang sudah datang dan memiliki nol tiket tampil 0. Prognosa dapat melibatkan backlog open, sedangkan runrate menghitung tiket berdasarkan tanggal penyelesaian.

## Padanan data DOMPIS

- Evaluator B2C yang sudah ada memakai segmen DCS/PL-TSEL serta ambang 3/6/12/24 jam berdasarkan tipe pelanggan. Penilaian tiket closed memakai waktu laporan dan waktu penyelesaian. MANJA memakai evaluator khusus flag P1 dengan waktu booking dan waktu penyelesaian untuk ambang tiga jam.
- Untuk MANJA P1 yang sudah closed, batasnya adalah waktu booking ditambah tiga jam. Penyelesaian tepat pada batas termasuk comply. Lewat batas termasuk not comply. Evaluator saat ini mengembalikan null pada tiket yang masih open meskipun waktu berjalan telah melewati batas, atau bila tanggal booking atau waktu penyelesaian tidak dapat dibaca.
- `ttr_comply_status` ada di schema dan hasil pencarian kode menunjukkan proyeksi nilainya pada importer historis. Kelengkapan kolom untuk tiket terkini belum diukur. Sebelum mengandalkan kolom itu untuk dashboard, bandingkan hasilnya dengan evaluator pada tiket asal NOSSA dan hasil yang disetujui. Cakupan B2B di runrate masih perlu ditetapkan.

## Aturan penilaian yang disepakati

Satu tiket mendapat tepat satu hasil:

Jika batas MANJA jatuh lebih dulu, hasilnya sebagai berikut:

| Kondisi tiket | Hasil |
| --- | --- |
| Tiket memiliki MANJA dan selesai paling lambat Booking Date + 3 jam | Comply MANJA |
| Selesai sebelum atau tepat pada batas TTR kelas pelanggan, tetapi bukan Comply MANJA | Comply |
| Selesai setelah batas TTR kelas pelanggan | Not Comply |
| Masih open dan batas TTR belum lewat pada waktu snapshot | Comply |
| Masih open dan batas TTR sudah lewat pada waktu snapshot | Not Comply |

Ambang TTR berdasarkan Reported Date: Diamond 3 jam, Platinum 6 jam, Gold 12 jam, Reguler 24 jam. Batas MANJA P1 adalah Booking Date + 3 jam. Perbandingan batas bersifat inklusif; tiket tepat pada deadline masih comply.

Untuk persentase, Comply MANJA dan Comply sama-sama masuk pembilang Comply. Tiket open dinilai terhadap waktu snapshot; tidak ada label “Belum Dinilai” untuk tiket yang masih berada dalam batas TTR. Data yang tidak cukup untuk menentukan TTR (misalnya jenis pelanggan tidak dikenali atau closed tanpa Resolved Date) dikeluarkan dari persentase dan jumlahnya ditampilkan sebagai kualitas data terpisah. Total yang dinilai tetap `Comply + Total NC`; Total NC mencakup OSLA, GAMAS, NWH, WH, dan bila perlu kategori belum terpetakan.
- Gunakan predikat bersama untuk ringkasan dan drilldown, dengan scope server dan zona waktu Asia/Jakarta. Prognosa dan Runrate memakai Resolved Date (`resolved_at`); tanggal tanpa data tetap perlu ditampilkan terpisah dari hari yang belum berjalan.

## Versi aplikasi

Route `/pengawalan/pemenangan-balnus` menampilkan matriks Prognosa per indikator dan runrate berdasarkan Resolved Date. Prognosa kumulatif H-1, posisi terbaru, dan Runrate memakai `resolved_at`. Aktifkan melalui topik terbit yang memakai path tersebut. Area topik dan cakupan tiket pengguna membatasi hasil melalui API. Klik angka pada matriks maupun runrate untuk membuka daftar tiket pembentuknya. Laporan versi awal memakai tiket dengan Reported Date pada Desember 2026. Runrate gabungan memakai kelas TTR B2C dan pilihan MANJA tersedia sendiri.

Filter wilayah menerima beberapa Region, Branch, dan Service Area sekaligus. Pilihan anak mengikuti induk yang dipilih. Pilihan kosong memakai semua wilayah pada tingkat tersebut yang diizinkan oleh induk dan cakupan akses. Tombol **Terapkan filter** memperbarui Prognosa, Runrate, dan daftar tiket. **Tampilkan per** mengatur tingkat pengelompokan tabel setelah filter diterapkan.

Rincian Prognosa menampilkan Comply MANJA, Comply, Total NC, serta penyebab NC yang dapat diklik untuk melihat tiketnya. `C_WORKING_HOUR` menjadi sumber pembeda WH/NWH. Tidak tersedia migrasi database; field tersebut sudah disimpan pada allowlist `display_details` untuk tiket NOSSA yang sudah tersinkron. Data lama tanpa field itu ditampilkan sebagai belum terpetakan, bukan ditebak dari jam.
