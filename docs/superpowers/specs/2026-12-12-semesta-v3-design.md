# Semesta v3 — Rancangan

**Status:** Disetujui pemilik; implementasi dan migrations 0020–0022 sudah diterapkan ke database lokal `dompis_v3`, belum ke produksi
**Tanggal:** 12 Desember 2026

## Tujuan

Semesta menjadi penjelajah data historis ticket di PostgreSQL: pengguna dapat membaca ringkasan, melihat tren, mencari dan memfilter ticket dalam scope aksesnya, lalu mengunduh hasil besar sebagai Excel/CSV. Owner kemudian menyetujui format arsip sumber NOSSA terpisah untuk kebutuhan payload lengkap.

Halaman tidak memuat seluruh ticket sekaligus. Periode awal 30 hari menjaga tampilan analitik tetap ringan; pilihan **Semua data** membuka akses ke seluruh rentang historis melalui query server dan cursor pagination.

## Pendekatan yang dipertimbangkan

1. **Unduh langsung secara streaming.** Tidak memerlukan antrean, tetapi koneksi HTTP dan transaksi database harus tetap terbuka selama file besar dibuat dan dikirim. Berisiko terkena timeout proxy/browser.
2. **Antrean export PostgreSQL yang diproses worker — rekomendasi.** Permintaan segera mengembalikan ID job. Worker menghasilkan file bertahap; halaman menampilkan status dan tautan unduh ketika file siap. Tidak menambah layanan infrastruktur di luar dua proses aplikasi yang ada.
3. **Batas unduhan kecil saja.** Menjaga implementasi tetap ringan, tetapi tidak memenuhi kebutuhan unduh seluruh bank data.

## Bentuk halaman

- Periode awal: **30 hari terakhir**.
- Preset periode: **30 hari, 90 hari, tahun ini, Semua data**, dan rentang tanggal khusus.
- Filter tanggal laporan dan tanggal status berdiri sendiri, dengan label yang menjelaskan bahwa hasil harus cocok dengan keduanya bila keduanya diisi.
- Filter lain: status/lifecycle, jenis ticket 1/2, bucket operasional, segmen KPI, flag klasifikasi, pencarian incident, dan hierarki area/region/branch/service area/workzone.
- Ringkasan, grafik, tabel, dan file unduhan menggunakan filter dan scope akses yang sama.
- Ringkasan menampilkan total serta lifecycle dan segmen KPI. Tren jenis ticket dan B2C/B2B dikelompokkan per hari untuk rentang pendek dan per bulan untuk **Semua data**. Analisis workzone menampilkan jumlah per workzone pada periode terpilih.
- Tabel menggunakan server-side cursor pagination. Kolom hanya memakai allowlist v3 yang sudah disetujui; tidak menampilkan payload mentah atau kolom PII yang dibatasi.
- Pilihan filter dan periode tercermin di URL agar tampilan dapat dibagikan dan dibuka kembali.

## Export

- Tombol **Excel (.xlsx)** dan **CSV (.zip)** menjalankan export asinkron. ZIP berisi satu file `.csv` yang diekstrak pengguna; XLSX memakai kompresi bawaan formatnya.
- Export mempertahankan filter, urutan, allowlist kolom, dan scope yang sama dengan tabel. CSV tetap melindungi nilai dari formula injection.
- Atas ADR-104, akun global dengan `sync.manage` juga dapat mengantrekan **Payload NOSSA lengkap (ZIP JSONL)**. Arsip membawa setiap complete accepted `data[]` item yang tersimpan beserta endpoint sumber; payload nested/teks panjang dipertahankan tanpa dipaksa ke kolom Excel.
- File ditulis bertahap oleh worker ke direktori private yang dapat diakses API dan worker pada CT web; isi file tidak disimpan di tabel ticket atau di Git.
- Job menyimpan pemilik, filter, versi scope saat dibuat, status, jumlah baris, waktu mulai/selesai, dan masa kedaluwarsa. Hanya pemilik job yang masih aktif dan berizin `tickets.read` yang boleh melihat status/mengunduh. Scope diverifikasi ulang sebelum unduh; scope yang berubah membuat file ditolak atau dibuat ulang.
- File sementara kedaluwarsa setelah **24 jam**; job lama dan file-nya dihapus otomatis. Batasi job aktif per pengguna dan concurrency worker agar export tidak mengganggu sinkronisasi ticket. Nilai batas concurrency dan ukuran file ditetapkan saat implementasi berdasarkan kapasitas CT.
- Kedua format menggunakan sort deterministik `reportedAt` menaik, lalu `incident`, dengan tanggal kosong di akhir.
- Sheet XLSX dikelompokkan berdasarkan bulan `reportedAt`, urut lama ke baru. Header menempati satu baris, sehingga tiap sheet memuat paling banyak 1.048.575 ticket. Bulan yang melampaui batas dibagi menjadi bagian bernomor; contohnya `2026-12`, `2026-12 (2)`. Ticket tanpa tanggal laporan masuk sheet `Tanpa tanggal`.

## Keamanan, scope, dan kualitas data

- Semua hitungan, grafik, daftar, dan unduhan memakai predicate scope yang sama. Filter tidak dapat memperluas scope pengguna.
- API membuat job biasa hanya untuk pengguna aktif dengan `tickets.read`; source ZIP juga membutuhkan `sync.manage` dan global scope. Worker, status source job, dan unduhan memvalidasi ulang permission serta scope/version.
- Log/audit hanya menyimpan actor, job ID, filter kategori yang aman, jumlah baris, ukuran file, dan hasil. Jangan mencatat daftar incident, service number, isi ticket, atau path yang mengandung informasi pengguna.
- CSV/XLSX tetap memakai allowlist field Semesta. Source ZIP adalah pengecualian terpisah yang diaudit pada antrean dan unduhan; metadata audit tidak memuat nilai payload, incident, filter atau path.
- Pilihan **Semua data** tidak menaikkan batas maksimum tanggal karena tidak menerima rentang kalender; query tetap dibatasi scope dan worker. Tidak ada seluruh-row loading ke browser.

## Perubahan yang diperlukan

- Memperluas filter/query Semesta API dan DB agar mendukung lifecycle, bucket, jenis, KPI segment, klasifikasi, hierarki wilayah, pencarian, dan tanggal status.
- Menyamakan predicate summary, trend, paginated tickets, drilldown, dan CSV/XLSX.
- Membolehkan jendela waktu Semesta mencakup **Semua data** sambil mempertahankan validasi tanggal khusus.
- Menambah tabel antrean export dan state machine job (queued, running, succeeded, failed, expired), endpoint submit/status/download, serta worker generator CSV ZIP dan XLSX streaming.
- Menambah cleanup file expired dan konfigurasi direktori private pada CT web. Perubahan migration, role grant, dan deployment akan dirancang terpisah sebelum implementasi.

## Bukan bagian rancangan ini

- Mengubah klasifikasi, definisi lifecycle, SLA/Max TTR, atau sumber kebenaran ticket.
- Mengaktifkan GAUL/recurring analytics yang ditunda pada v3.
- Mengekspor archive legacy. Source ZIP hanya berisi accepted live NOSSA objects yang memang sudah tersimpan; tidak merekonstruksi response-level `meta`, rejected/quarantined rows, original HTTP whitespace/property order, atau payload history yang tidak disimpan.
- Menambahkan object storage atau layanan eksternal baru.

## Pertanyaan yang masih terbuka

- Daftar kolom final untuk file Semesta perlu mengikuti allowlist field dan schema response v3 yang disetujui. Titik awal adalah kolom report CSV v3 yang sudah tersedia; tidak menambahkan `serviceNo` ke export karena kebijakan saat ini membatasinya pada list Ticket Management.
- Kapasitas CT web dan ruang private export perlu diukur sebelum menetapkan ukuran maksimum file dan jumlah worker job bersamaan.

## Kriteria penerimaan

1. Periode awal 30 hari; seluruh sejarah dapat dipilih tanpa meminta browser memuat semua row.
2. Perubahan filter memberi hitungan yang konsisten pada summary, chart, table, dan export; semua hasil tetap scope-filtered.
3. CSV ZIP dapat diekstrak menjadi CSV lengkap tanpa kehilangan baris; XLSX mencakup seluruh hasil dengan pemisahan sheet bulanan dan pemecahan bulan yang terlalu besar.
4. Export besar berjalan asinkron, dapat dipantau, dibatasi concurrency, dan file sementara kedaluwarsa otomatis.
5. Pengguna yang dinonaktifkan, kehilangan permission, atau mengalami perubahan scope tidak dapat mengunduh file lama.
6. Audit/log tidak memuat payload, PII, raw service number, filter identifiers, atau raw ticket values; source payload hanya tersedia dalam ZIP kepada job owner dengan global scope + `sync.manage` dan masa simpan 24 jam.
