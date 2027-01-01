# Implementasi pilot IOFN

**Tujuan** Pengawalan menampilkan IOFN dan Event. IOFN menghitung PI 12–16 dan menyediakan pengelolaan target untuk 24 PI.

**Arsitektur** Kueri memakai kandidat TTR CNOP dengan cakupan IOFN tersendiri dan membaca revisi target bulanan. Antarmuka dan API memakai kontrak yang sama. Spesifikasi ada di [rancangan IOFN](../specs/2027-01-01-iofn-dashboard-design.md).

## 1. Kontrak dan penyimpanan

- [x] Definisikan katalog PI, target dalam basis point, level wilayah, dan perhitungan capaian dalam `packages/contracts/src/iofn.ts`. Uji nol sampel, nilai dekat batas dan di atas rentang, serta kelengkapan target.
- [x] Tambah revisi dan 24 target per revisi di `packages/db/src/schema.ts` dan migrasi 0062. Gunakan UUID, FK, nilai persen valid, seed resmi, serta hak SELECT dan INSERT terbatas bagi API.
- [x] Simpan konfigurasi lewat transaksi singkat dengan cek revisi, reautentikasi, dan audit. Pilih revisi terbaru dengan bulan efektif yang berlaku. Uji publikasi bersaing dan pemilihan target antarperiode.

## 2. Kueri dan API

- [x] Gunakan kandidat CNOP untuk agregasi dan rincian IOFN. Pertahankan predikat Event di jalur lama. Scope baru memakai hierarki tiket aktif dan izin akun. Gunakan cursor dan batas waktu kueri.
- [x] Tambah endpoint Ringkasan, Kelompok, Organisasi, Rincian, Konfigurasi, Riwayat, Pratinjau, dan Publikasi. Uji akses peran, wilayah di luar scope, perubahan revisi, kondisi tanpa tiket, dan kecocokan ringkasan dan rincian. Pisahkan data PI belum terverifikasi dari laporan berhasil tanpa tiket.
- [x] Aktifkan antarmuka dan endpoint melalui `PENGAWALAN_IOFN_ENABLED`. Saat flag aktif, readiness memeriksa akses baca pada tabel konfigurasi. Ketika flag masih nonaktif, halaman Pengawalan tetap menampilkan katalog kegiatan.

## 3. Frontend

- [x] Sajikan IOFN sebagai tab utama dan Event sebagai katalog kegiatan. Pertahankan URL publik event. Pertahankan bulan, kelompok, dan posisi wilayah dari URL.
- [x] Sajikan tabel hasil, filter, navigasi wilayah, dan rincian tiket berhalaman. Gunakan aksesibilitas keyboard dan fokus, tampilan sempit, dan penanganan kesalahan.
- [x] Tambah Target PI IOFN di Kelola Pengawalan. Draf sementara disimpan pada sesi halaman, dengan pratinjau server, konfirmasi kata sandi, dan histori revisi. Publikasi menghasilkan satu versi lengkap untuk 24 PI.

## 4. Verifikasi

- [x] Jalankan tes kontrak, integrasi PostgreSQL disposable, pemeriksaan migrasi, typecheck, dan build.
- [x] Periksa alur browser IOFN dan Event, izin akses, dan editor target. Catat biaya kueri dari lingkungan yang diuji dan batas verifikasi.
