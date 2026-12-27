# Hapus permanen dari Tarik Incident NOSSA

## Alur operator

1. Jalankan batch baru di **Tarik Incident NOSSA**. Satu batch mencakup maksimal 200 incident dan tetap mengikuti Shared Request Gate serta jadwal polling.
2. Setelah batch selesai, buka **Tinjau penghapusan permanen**. Daftar menampilkan tiket lokal yang mendapat respons exact lookup kosong dan valid dari NOSSA Open dan NOSSA Closed dalam batch tersebut.
3. Periksa incident, status lokal, waktu pengecekan, dan jumlah riwayat terkait. Ketik frasa `HAPUS N TIKET` sesuai jumlah pada layar dan masukkan password superadmin.
4. Simpan referensi audit yang tampil setelah konfirmasi. Jika daftar berubah sebelum konfirmasi, muat pratinjau baru.

Kedua respons harus lulus validasi incident dan pagination. Metadata jumlah baris harus nol dan respons GAMAS fallback tidak memenuhi syarat. Timeout, gangguan upstream, hasil ambigu, dan batch yang dibatalkan tidak menghasilkan kandidat. Bukti dari batch berlaku sampai waktu kedaluwarsa yang ditampilkan pada hasil batch, yaitu 24 jam setelah batch manual dibuat. Jika batch sudah kedaluwarsa, jalankan batch baru. Tiket yang berubah atau sudah diverifikasi kembali dan tiket yang sedang dipakai pemeriksaan historis aktif dikeluarkan dari daftar.

## Mulai dari hasil Impor CSV

Pada job CSV yang selesai atau dibatalkan, pilih incident berstatus **Tidak ditemukan** di tabel hasil. Pilihan dapat dikumpulkan dari beberapa halaman, sampai 200 incident. **Siapkan verifikasi hapus** memindahkan pilihan ke **Input manual**. Tombol **Tarik incident** kemudian membuat batch verifikasi baru. Setelah batch selesai, buka **Tinjau penghapusan permanen** dan konfirmasi kandidat yang memenuhi syarat. Masa berlaku bukti mengikuti batch verifikasi baru.

Pemeriksaan ulang memakai antrean manual dan Shared Request Gate. Hasil CSV tetap berfungsi sebagai catatan penarikan sebelumnya. Aksi persiapan tampil bila fitur penghapusan permanen aktif.

## Jumlah hasil dan kandidat

Jumlah **Tidak ditemukan** merekam hasil akhir penarikan. Jumlah kandidat hapus dihitung ulang saat pratinjau dan saat konfirmasi berdasarkan bukti yang masih berlaku. Migrasi 0055 memakai batas kedaluwarsa batch yang sama untuk bukti dari awal dan akhir pemeriksaan. Dengan demikian, hasil dari awal batch tetap dapat ditinjau walaupun penarikan berlangsung lebih dari dua jam.

## Dampak dan otorisasi

Konfirmasi hanya dapat dilakukan superadmin bercakupan global yang membuat batch, memiliki izin `sync.manage`, dan lolos pemeriksaan sesi, akses halaman, origin, CSRF, serta password.

Satu transaksi memeriksa ulang daftar, menghapus tiket beserta riwayat status, arsip impor, Ticket Watch, dan kandidat pemeriksaan historis terkait, lalu mencatat audit dan mengirim revisi tiket. Hasil laporan historis dapat berubah. Ekspor yang sudah diterbitkan mengikuti kebijakan retensinya. Tiket dapat masuk lagi apabila muncul kembali sebagai observasi valid di NOSSA.

Runtime API hanya memperoleh hak menjalankan fungsi database yang dibatasi ke batch. Runtime worker hanya dapat menulis bukti hasil pemeriksaan. Hak DELETE langsung pada tabel tiket tetap dibatasi ke role pengelola database.

## Aktivasi

1. Verifikasi backup yang dapat dipulihkan. Terapkan migrasi `0051_nossa_incident_permanent_delete.sql` melalui prosedur migrasi yang berlaku. Migrasi membangun indeks `ticket_id` pada kandidat historis dan mengambil lock pembuatan indeks standar. Jadwalkan migrasi ketika aktivitas pemeriksaan historis rendah. Terapkan juga migrasi 0055 untuk menyelaraskan masa berlaku bukti dengan masa berlaku batch.
2. Rilis API, web, dan worker dari versi yang sama. Nilai awal `NOSSA_INCIDENT_PERMANENT_DELETE_ENABLED=false`.
3. Untuk aktivasi yang disetujui, set `NOSSA_INCIDENT_PERMANENT_DELETE_ENABLED=true` pada API dan worker. Batch sebelum aktivasi belum memiliki bukti penghapusan.
4. Periksa pratinjau batch kecil terlebih dahulu. Verifikasi audit dan revisi setelah penghapusan yang dikonfirmasi operator.

Untuk menghentikan fitur, kembalikan flag ke `false` pada API dan worker. Penonaktifan menghentikan pengumpulan bukti dan akses penghapusan. Tiket yang sudah dihapus hanya dapat dipulihkan dari backup atau observasi NOSSA valid yang muncul kembali.

## Dampak query dan pengujian

Snapshot tiket memakai indeks unik incident. Pada PostgreSQL 18 disposable dengan 50.000 kandidat historis sintetis, `EXPLAIN` pencarian kandidat lewat `ticket_id` berubah dari sequential scan dengan estimasi biaya 1.042 menjadi index-only scan dengan estimasi 8,31. Indeks sintetis berukuran sekitar 1,5 MiB. Biaya tulis indeks berlaku saat kandidat historis ditambah atau dihapus. Angka tersebut merupakan estimasi planner dan ukuran fixture.

API membatasi waktu eksekusi per pernyataan SQL. Saat writer sedang mengunci tiket atau ada lock yang bertentangan, transaksi dapat dibatalkan dan pratinjau bisa dimuat ulang. Uji integrasi menggunakan mock GET untuk kedua endpoint dan role runtime pada PostgreSQL disposable. Verifikasi respons kosong dari provider live masih diperlukan sebelum aktivasi pada lingkungan operasional.
