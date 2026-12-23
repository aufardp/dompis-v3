# Pengawalan Pemenangan Balnus

Kajian awal untuk `/pengawalan/pemenangan-balnus` berdasarkan capture lokal `pengawalan1.png` dan `pengawalan2.png`. Populasi wajib adalah bucket Customer dengan `operational_bucket = 'kpi_customer'`. Kedua panel dan daftar rincian perlu menerapkan pembatasan itu serta cakupan organisasi pengguna di server. Tiket dari bucket lain tetap di luar hitungan meskipun nama kategori, jenis pelanggan atau relasi GAMAS cocok.

Untuk laporan Desember 2026, batas awal populasi adalah **Reported Date ≥ 1 Desember 2026 pukul 00.00 WIB**, termasuk tiket yang dilaporkan persis pada batas itu. Runrate tetap dikelompokkan berdasarkan tanggal penutupan setelah filter Reported Date diterapkan. Tiket yang dilaporkan sebelum batas itu berada di luar populasi utama. Perlakuan OSLA untuk tiket sebelum batas perlu dipastikan karena contoh capture memuat backlog bulan sebelumnya.

## Prognosa TTR

Capture menampilkan matriks Area → Regional → Branch → Service Area dan lima indikator. Angka di bawah berasal dari capture dan menjadi referensi yang perlu dikonfirmasi sebagai target resmi.

| Indikator | Ambang pemulihan | Target capaian |
| --- | ---: | ---: |
| HVC Platinum | 6 jam | 95,00% |
| HVC Gold | 12 jam | 83,00% |
| HVC Diamond | 3 jam | 95,25% |
| Reguler | 24 jam | 99,04% |
| MANJA | 3 jam | 94,79% |

Pemilihan sel wilayah dan indikator membuka ringkasan total yang dinilai, comply, not comply, dan rincian penyebab. Klik jumlah membuka tiket dengan filter identik. Capture memperlihatkan kategori NC yang eksklusif dengan prioritas OSLA → GAMAS → Open NWH → Open WH. OSLA dijelaskan sebagai NC dari tiket open di luar bulan berjalan. Open NWH dan Open WH dibedakan oleh waktu 17.01–07.59 dan 08.00–17.00. Sebelum implementasi, pastikan timestamp yang menentukan WH/NWH, batas detiknya, relasi GAMAS yang dihitung, syarat tiket open masuk NC, serta penanganan tiket closed terlambat atau data yang tidak cukup. Hasil yang tidak dapat dinilai perlu terlihat terpisah agar penyebut jelas.

Contoh Reguler Bali Nusra dari capture memenuhi `1.817 = 1.227 + 590` dan `590 = 60 + 19 + 160 + 351`. Capaian `1.227 / 1.817` adalah 67,53%. Angka **59.642** cocok dengan model tambahan tiket baru yang semuanya comply, yakni pembulatan ke atas dari `(target × total − comply) / (1 − target)` dengan target dalam pecahan. Tambahan tersebut menaikkan pembilang dan penyebut. Hitungan 59.641 masih di bawah target 99,04%, sedangkan 59.642 mencapainya.

## Runrate harian

Dua heatmap menampilkan tiket comply dan not comply per tanggal penutupan (label capture `DATE_CLOSE`), dengan pengelompokan Regional, Branch, atau Service Area. Pengguna bisa membuka daftar tiket dari angka sel. Tabel menampilkan total per hari dan wilayah serta ringkasan total, rata-rata, dan tanggal puncak. Contoh capture memakai 23 hari untuk rata-rata. Total 25.254 NC menghasilkan 1.098 per hari dan total 49.428 comply menghasilkan 2.149 per hari setelah pembulatan.

Usulan pemetaan `DATE_CLOSE` adalah `closed_at` dalam WIB, setelah semantiknya diverifikasi. Hari berikutnya dalam bulan tampil kosong. Hari yang sudah datang dan memiliki nol tiket tampil 0. Prognosa dapat melibatkan backlog open, sedangkan runrate memakai tanggal penutupan. Kedua bagian berpotensi memiliki populasi berbeda sesuai definisi tanggal dan status.

## Padanan data DOMPIS

- Evaluator B2C yang sudah ada memakai segmen DCS/PL-TSEL serta ambang 3/6/12/24 jam berdasarkan tipe pelanggan. Penilaian tiket closed memakai waktu laporan dan waktu penyelesaian. MANJA memakai evaluator khusus flag P1 dengan waktu booking dan waktu penyelesaian untuk ambang tiga jam.
- Untuk MANJA P1 yang sudah closed, batasnya adalah waktu booking ditambah tiga jam. Penyelesaian tepat pada batas termasuk comply. Lewat batas termasuk not comply. Evaluator saat ini mengembalikan null pada tiket yang masih open meskipun waktu berjalan telah melewati batas, atau bila tanggal booking atau waktu penyelesaian tidak dapat dibaca.
- `ttr_comply_status` ada di schema dan hasil pencarian kode menunjukkan proyeksi nilainya pada importer historis. Kelengkapan kolom untuk tiket terkini belum diukur. Sebelum mengandalkan kolom itu untuk dashboard, bandingkan hasilnya dengan evaluator pada tiket asal NOSSA dan hasil yang disetujui. Cakupan B2B di runrate masih perlu ditetapkan.

## Dua hasil kepatuhan untuk tiket MANJA

Untuk tiket Customer yang memenuhi syarat MANJA dan kelas pelanggan, tampilkan **kepatuhan MANJA** dan **kepatuhan TTR reguler menurut kelas pelanggan** secara terpisah. Batas MANJA dihitung dari Booking Date ditambah 3 jam. Batas TTR kelas dihitung dari Reported Date ditambah 3 jam untuk Diamond, 6 jam untuk Platinum, 12 jam untuk Gold, atau 24 jam untuk Reguler. Sesuai keputusan pemilik, waktu selesai untuk kedua penilaian adalah **Resolved Date** (`resolved_at`). Tepat pada batas dihitung Comply sesuai evaluator yang diperiksa.

Jika batas MANJA jatuh lebih dulu, hasilnya sebagai berikut:

| Waktu selesai | MANJA | TTR kelas pelanggan |
| --- | --- | --- |
| Sebelum atau tepat pada batas MANJA | Comply | Comply |
| Lewat batas MANJA dan masih dalam batas TTR kelas | Not Comply | Comply |
| Lewat kedua batas | Not Comply | Not Comply |

Satu tiket dapat berkontribusi sekali pada indikator kelas pelanggannya dan sekali pada indikator MANJA. Tampilan total tiket unik perlu menghindari penjumlahan dua indikator yang beririsan.

Kolom **Compliance** menampilkan satu label utama. **Comply MANJA** mendapat prioritas saat target MANJA tercapai. **Comply TTR** berlaku saat target TTR biasa tercapai dan MANJA tidak tercapai atau tidak berlaku. Status per indikator tetap tersedia untuk menghitung angka TTR kelas pelanggan dan MANJA.

Jika batas TTR kelas jatuh lebih dulu, rancangan menilai kedua batas secara mandiri. Hasil di antara batas dapat berupa Comply MANJA dan Not Comply TTR. Evaluator V3 telah menguji kombinasi ini. Tiket open tetap belum dinilai untuk hasil akhir dan penanganan keterlambatannya pada panel Prognosa dicatat dalam rencana implementasi. Lihat [rencana compliance V3](superpowers/plans/2026-12-23-ttr-manja-v3.md).
- Gunakan predikat bersama untuk ringkasan dan drilldown, dengan scope server dan zona waktu Asia/Jakarta. Nilai tanggal penutupan, periode penilaian prognosa, serta perlakuan terhadap kasus tanpa data perlu tervalidasi sebelum menerbitkan angka.

## Versi aplikasi

Route `/pengawalan/pemenangan-balnus` menampilkan matriks Prognosa per indikator dan runrate berdasarkan tanggal penutupan. Prognosa kumulatif H-1 dan posisi terbaru mengikuti Resolved Date; runrate tetap memakai tanggal penutupan. Aktifkan melalui topik terbit yang memakai path tersebut. Area topik dan cakupan tiket pengguna membatasi hasil melalui API. Klik angka pada matriks maupun runrate untuk membuka daftar tiket pembentuknya. Laporan versi awal memakai tiket dengan Reported Date pada Desember 2026. Runrate gabungan memakai kelas TTR B2C dan pilihan MANJA tersedia sendiri.

Filter wilayah menerima beberapa Region, Branch, dan Service Area sekaligus. Pilihan anak mengikuti induk yang dipilih. Pilihan kosong memakai semua wilayah pada tingkat tersebut yang diizinkan oleh induk dan cakupan akses. Tombol **Terapkan filter** memperbarui Prognosa, Runrate, dan daftar tiket. **Tampilkan per** mengatur tingkat pengelompokan tabel setelah filter diterapkan.

Belum dinilai ditampilkan terpisah dari Not Comply. Rincian sebab OSLA, GAMAS, Open WH dan Open NWH pada capture menunggu definisi kelayakan yang disepakati. Hasil status memakai Resolved Date, sedangkan tanggal penutupan yang tersedia dipakai sebagai hari pada heatmap.
