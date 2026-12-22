# Rancangan halaman operasional Sinkronisasi NOSSA

Status: usulan untuk ditinjau. Rancangan mencakup lima perbaikan operasional setelah pemulihan gangguan 401.

## Halaman dan alur operator

Gunakan satu halaman **Admin → Sinkronisasi**. Pertahankan pengaturan, histori, inventory, dan rekonsiliasi yang sudah ada. Tambahkan ringkasan di atas dengan satu tindakan utama sesuai kondisi. Bantuan ditempatkan di dekat tindakan yang relevan. Riwayat dan metrik teknis berada di bagian detail.

```text
Sinkronisasi NOSSA                         Diperbarui 10.42 WIB

Autentikasi ditolak · Polling dijeda
NOSSA menolak akses pada 10.40 WIB.
Periksa kredensial worker, lalu buka kembali gate.
[Buka kembali gate]

Worker       Terhubung · heartbeat 8 detik lalu
Polling      Dijeda
Tiket open   Terakhir berhasil 10.38 WIB
Tiket closed Terakhir berhasil 10.35 WIB

Rekonsiliasi   Dijeda · 76.289 tiket jatuh tempo
Notifikasi     Telegram aktif
Server         [Panduan pemeriksaan server]
```

Gunakan badge dengan teks dan ikon. Susun kartu satu kolom di layar sempit. Dialog bisa dioperasikan dengan keyboard, mengembalikan fokus setelah ditutup, dan menampilkan hasil aksi di tempat yang sama. Tampilkan waktu WIB, umur data, dan pesan ketika status gagal diperbarui. Pertahankan isian dialog saat pembaruan berkala. Gunakan istilah “terakhir berhasil” per stream dan tampilkan bukti cakupan secara terpisah di detail.

## Lima perbaikan

| Poin | UI dan alur | Frontend dan backend |
| --- | --- | --- |
| 1. Alert gate saat polling dijeda | Banner “Autentikasi ditolak” tetap tampil. Bagian Telegram menunjukkan waktu pengiriman terakhir, kegagalan, dan tombol **Kirim pesan uji**. | Halaman membaca status gate aktual dari API. Watchdog mengevaluasi gate 401 terpisah dari polling, dengan pengingat sesuai konfigurasi dan notifikasi saat gate dibuka. Status pengiriman Telegram terpisah dari kondisi gate. Perubahan watchdog yang sudah disiapkan masuk paket deploy API. |
| 2. Satu pengelola proses | Bagian “Server dan worker” menunjukkan heartbeat dan tautan **Panduan pemeriksaan server**. Saat heartbeat hilang, tampilkan aksi yang harus dilakukan operator host. | Standarkan API dan worker di systemd, dengan aaPanel tetap mengelola Nginx. Pemeriksaan deploy di host memverifikasi pemilik proses, satu listener API dan satu worker per instalasi. Hasil yang belum diperiksa tampil sebagai “Perlu diperiksa di server”. Heartbeat hanya menandakan worker melapor. |
| 3. Pemulihan 401 yang terpandu | Dialog **Buka kembali gate** memberi checklist singkat tanpa kolom API key. Setelah konfirmasi Superadmin, tampilkan “Gate terbuka · Polling dijeda” jika polling dijeda. Tawarkan **Lanjutkan polling** sebagai aksi tersendiri. Tampilkan hasil verifikasi per stream. | Pakai endpoint pemulihan yang ada dengan izin, konfirmasi password, CSRF dan audit. Tolak aksi ketika lease masih aktif dan baca ulang status. Rekam waktu pemulihan dari audit dan gunakan hasil polling rutin setelah waktu itu sebagai verifikasi. Bedakan 401 dari provider dengan request yang tertahan gate. Jika 401 terulang, tampilkan gate terkunci dan hentikan verifikasi sampai operator menindaklanjuti. |
| 4. Kapasitas rekonsiliasi | Tampilkan jumlah jatuh tempo, keterlambatan tertua, jumlah selesai dan perubahan antrean selama 24 jam jika ada data pembanding. Tampilkan penyebab penundaan dominan dan tombol **Jeda rekonsiliasi** atau **Lanjutkan rekonsiliasi**. | Gunakan statistik rekonsiliasi dan histori sync yang ada. Jika diperlukan untuk tren antrean, simpan snapshot hitungan berkala dengan retensi terbatas. Penjadwal mengutamakan polling rutin dan memakai satu anggaran request bersama. Tahan rekonsiliasi ketika gate terkunci atau upstream meminta cooldown, lalu lanjutkan dari checkpoint yang tersimpan. |
| 5. Monitor dari luar server | Bagian “Pemantauan eksternal” menunjukkan panduan setup. Tampilkan hasil pemeriksaan terakhir hanya jika integrasi monitor mengirim atau menyediakan status yang dapat dibaca. | Monitor dari host terpisah memeriksa URL HTTPS frontend serta `/health/live` dan `/health/ready`, dengan ambang kegagalan berturut dan notifikasi pemulihan. Gunakan jalur notifikasi milik monitor yang tetap berfungsi saat DOMPIS mati. Endpoint publik mengembalikan status minimum. Browser hanya menerima ringkasan sanitasi melalui API admin bila integrasi diaktifkan. |

## Makna status dan transisi

- **Terhubung** berarti heartbeat worker masih segar. **Polling aktif** berarti penjadwalan diizinkan. **Terakhir berhasil** memakai hasil upstream yang berhasil per stream. Ketiganya tampil terpisah.
- **Gate terbuka** mencatat keberhasilan aksi operator. **Menunggu hasil polling** berlaku setelah polling dilanjutkan hingga ada hasil baru. **Pulih** tampil setelah open dan closed masing-masing mencatat keberhasilan setelah pemulihan. Jika hanya satu yang sukses, tampilkan status masing-masing. Cakupan pemindaian mengikuti bukti yang tercatat.
- **Dijeda oleh operator**, **menunggu cooldown**, dan **terkunci karena 401** memiliki pesan dan tindakan berbeda. Kegagalan memuat status tampil sebagai **Status belum dapat dipastikan**.
- Untuk status deploy, pemeriksaan pemilik proses berjalan di host oleh operator deploy. Browser memakai kontrak admin yang ada untuk heartbeat. API aplikasi tidak perlu akses shell, hak restart layanan, atau akses file kredensial worker.

## Urutan penerapan dan penerimaan

1. Satukan ringkasan gate, worker, polling, dan Telegram. Verifikasi 401 tetap terlihat saat polling dijeda, dan membuka gate dari UI tidak mengaktifkan polling.
2. Tambahkan langkah verifikasi setelah pemulihan. Uji hasil baru per stream, 401 berulang, lease aktif, status basi, dan navigasi keyboard.
3. Tambahkan panel rekonsiliasi dan pemeriksaan deploy. Uji bahwa kerja historis mengalah saat polling rutin membutuhkan anggaran dan antrean tetap tersimpan saat dijeda. Periksa listener ganda pada staging dan tampilkan hasil yang dapat ditindaklanjuti.
4. Aktifkan monitor eksternal melalui alat yang dikelola operator. Verifikasi alert saat frontend, API, atau kesiapan database gagal di staging, lalu cek notifikasi pemulihan. Verifikasi worker offline melalui watchdog saat API tetap hidup.

Pilihan rancangan: satu halaman supaya urutan diagnosis tetap terlihat. Pemeriksaan host dan pengiriman alert saat server mati ditempatkan di luar aplikasi sesuai sumber bukti masing-masing. Pemilihan layanan monitor eksternal dapat dilakukan saat implementasi.
