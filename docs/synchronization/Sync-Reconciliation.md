# Rekonsiliasi dan backfill

## Urutan kandidat

1. Poll perubahan terkini dengan overlap yang dapat dikonfigurasi.
2. Pulihkan posisi pekerjaan setelah restart tanpa menghapus gap lama.
3. Tinjau interval terkini secara periodik di bawah budget background bersama.
4. Refresh targeted untuk tiket stale/konflik yang sudah diketahui.
5. Reconcile relasi GAMAS setelah perilaku fallback/paginasi terbukti.
6. Lanjutkan historical gap/backfill bertahap; pertahankan arsip legacy sebelum batas bulk API.

Jadwal hourly/daily/weekly dalam master prompt adalah hipotesis. Uji cost, freshness dan fairness sebelum menjadikannya cron permanen. Backfill tidak boleh menghabiskan slot live; setiap kelas kerja mendapat kuota minimum dan antrean bounded.

## Penghentian dan pemulihan

Simpan setiap window sebagai pending/running/observed/retryable/incomplete beserta run ID terakhir dan batasnya. Writer mengomit data tiket terlebih dahulu; cursor window maju setelah writer berhasil. Jika proses mati di antara keduanya, window `running` dapat dicoba lagi setelah lima menit dan writer mengulang secara idempoten. Ini memberi pemulihan at-least-once tanpa melewati data yang belum ditulis; posisi window dan write tiket belum berada dalam satu transaksi database. Error 401 mem-pause credential; 422 memerlukan koreksi parameter; 429 menghentikan semua kelas request pada key sampai `Retry-After`; 5xx/timeout memakai bounded exponential backoff dan jitter. Jangan mengulang request serentak setelah restart. Window yang mentok batas offset atau time precision dicatat sebagai unresolved, bukan complete.

## Kriteria coverage

Hasil query hanya menyatakan apa yang diamati. `verified` memerlukan bukti provider atau ground truth yang sesuai. Review dapat menurunkan jumlah anomali, tetapi hasil yang sama pada dua scan tidak membuktikan completeness bila sorting tidak stabil. Dashboard harus menunjukkan umur gap tertua, horizon yang telah direview, incomplete windows, serta terakhir commit per endpoint.

## Rancangan 20 Desember 2026 — Pantau tiket sampai status CLOSED

Rancangan ini sudah diterapkan pada worker dan panel Sinkronisasi. Batch manual yang pernah diuji menunjukkan 42 dari 199 incident berhasil diperiksa dan 157 ditandai gagal. Rekonsiliasi persisten kini membedakan kegagalan request dari tiket yang masih menunggu retry.

### Aturan bisnis dan identitas tiket

- Mulai pantau tiket dengan lifecycle open. Setelah masuk pemantauan, tiket tetap dijadwalkan walaupun lifecycle lokal berubah. Hentikan pemeriksaan berkala hanya setelah writer menerima status sumber yang setelah normalisasi persis `CLOSED` untuk incident yang sama. `RESOLVED`, tanggal resolve, respons kosong, tiket hilang dari daftar open, atau endpoint tempat tiket ditemukan tidak cukup untuk menghentikan pemantauan.
- Saat inisialisasi, periksa juga ketidaksesuaian antara lifecycle dan status aktual. Tampilkan tiket berstatus tidak diketahui sebagai kelompok verifikasi. Jika polling menerima observasi sah yang lebih baru dan membuka kembali tiket, masukkan kembali ke jadwal.
- Semua observasi dari NOSSA dan NOSSA-closed melewati writer dan aturan konflik yang sama. Pada lookup per incident, cocokkan ID persis sebelum menerapkan data. Respons induk atau anak GAMAS tidak dapat mengonfirmasi status incident lain. Observasi lama tidak boleh menimpa status lebih baru. Konflik yang belum bisa diputuskan tetap menunggu verifikasi.

### Urutan kerja dan pemulihan gangguan

1. Dahulukan polling rutin dan discovery tiket baru. Setiap observasi valid dari polling yang sudah memeriksa tiket juga memperbarui waktu verifikasi tiket tersebut, termasuk saat isinya sama.
2. Untuk gangguan beberapa hari, simpan interval yang terlewat per stream, dari scan terakhir sebelum gangguan hingga scan pemulihan dengan overlap. Gunakan pemindaian berdasarkan waktu perubahan yang didukung kontrak sumber, termasuk untuk tiket yang dilaporkan jauh sebelum gangguan. Pecah jendela yang terlalu padat. Simpan batas yang belum terverifikasi saat paginasi tidak membuktikan cakupan. Exact lookup tidak memajukan checkpoint window.
3. Pakai exact lookup untuk sisa tiket yang jatuh tempo. Prioritaskan konflik dan tiket yang paling lama belum diverifikasi, dengan jatah untuk tiket lama agar terus mendapat giliran. Periksa NOSSA lalu jadwalkan NOSSA-closed pada giliran berikutnya jika hasil Open valid dan belum mengonfirmasi tiket. Jika keduanya kosong, catat waktu percobaan dan jadwalkan verifikasi berikutnya.
4. Simpan satu pekerjaan aktif per incident dengan waktu jatuh tempo, verifikasi sukses terakhir, jumlah percobaan HTTP, alasan penundaan, dan lease yang dapat dipulihkan. Perubahan tiket dan penyelesaian pekerjaan harus konsisten saat proses mati atau pekerjaan diputar ulang. Kedaluwarsa tampilan batch manual tidak membatalkan kewajiban pemantauan tiket.
5. Semua jalur berbagi request gate dan anggaran upstream. Saat circuit terbuka, hentikan pengambilan pekerjaan berikutnya sampai cooldown berakhir. Tandai item tertunda dan pertahankan hitungan percobaan bila belum ada HTTP. Timeout/5xx dijadwalkan ulang dengan backoff terbatas dan jitter. Hormati Retry-After untuk 429. Pada 401, jeda bersama, tampilkan alasan, dan kirim alert. Pertahankan antrean selama jeda, lalu lanjutkan bertahap setelah pulih.

### Kendali superadmin dan kriteria penerimaan

Halaman Sinkronisasi menampilkan usia verifikasi sukses tertua, jumlah tiket jatuh tempo, jumlah tertunda menurut sebab, progres/status gap per stream, run terakhir, laju exact lookup, dan jumlah tiket yang terkonfirmasi CLOSED. Estimasi antrean menggunakan laju exact lookup, bukan jumlah tiket yang hanya tersentuh polling rutin. Estimasi tetap kasar dan hanya ditampilkan setelah ada laju satu jam. Sediakan jeda/lanjut khusus rekonsiliasi. Gunakan watchdog dan Telegram yang sudah ada untuk backlog yang terus menua, jeda autentikasi, dan pemberitahuan pemulihan.

Sebelum mengaktifkan pemantauan penuh, uji dengan fixture sintetis dan sekelompok kecil tiket. Buktikan bahwa restart di tengah batch dapat dilanjutkan, timeout satu tiket tidak menggagalkan antrean, hasil kosong tetap dijadwalkan, CLOSED yang sah menghentikan pemeriksaan, dan reopen lebih baru menjadwalkannya kembali. Bandingkan p95 jeda polling live, umur verifikasi, throughput, dan 429 sebelum/sesudah. Tentukan kuota dan target waktu dari hasil pengukuran. Untuk rollback, jeda rekonsiliasi latar dan pertahankan posisi pekerjaan serta observasi yang sudah dikomit.

### Operasi worker dan rollout

Terapkan migrasi 0032 dan 0033 sebelum menjalankan versi API dan worker ini. Migrasi membuat antrean kosong dan rekonsiliasi awalnya dijeda. Aktifkan lewat **Admin → Sinkronisasi → Rekonsiliasi tiket NOSSA** menggunakan password superadmin. Polling biasa perlu aktif agar worker menjalankan rekonsiliasi. Jeda rekonsiliasi dari panel yang sama untuk menghentikan pemeriksaan otomatis dan pemindaian gap baru sambil mempertahankan posisi. Polling dapat tetap mengonfirmasi tiket saat rekonsiliasi dijeda.

- Inisialisasi mendaftarkan setiap tiket valid yang statusnya belum persis `CLOSED`, termasuk tiket ber-lifecycle closed seperti `RESOLVED`, `SALAMSIM`, `MEDIACARE`, dan `FINALCHECK`. Worker membaca paling banyak 10.000 baris per tahap melalui keyset UUID. Setelah seed selesai, setiap observasi valid baru yang berstatus selain `CLOSED` juga langsung didaftarkan tanpa bergantung pada lifecycle, sehingga tiket yang baru ditemukan atau diperbarui tidak terlewat. Tiket yang pernah didaftarkan tetap dipantau saat lifecycle berubah. Semua status sumber tepat `CLOSED` hanya dapat dilepas oleh observasi yang diterima writer.
- Status_Date dipakai sebagai pembanding waktu status untuk menahan observasi yang terbukti lebih tua dan konflik status pada detik yang sama. Status CLOSED tanpa waktu sumber yang valid tidak mengeluarkan tiket dari antrean. Status_Date dan Last_Update_Ticket tidak dianggap sebagai sequence provider. Pada verifikasi yang berhasil, pemeriksaan exact berikutnya dijadwalkan satu hari kemudian. Hasil Close yang belum mengonfirmasi tiket dicoba kembali setelah satu jam, sementara gangguan sementara mempunyai jeda tersendiri. Riwayat baris watch CLOSED dipertahankan dengan `completed_at` agar metrik penyelesaian tidak hilang; tiket yang dibuka kembali mengosongkan waktu selesai dan masuk antrean lagi.
- Observasi ditahan writer diberi sebab spesifik: tanggal status lebih lama, konflik pada waktu sama, tanggal status kosong, waktu update sumber lebih lama, atau konflik umum. Ini memisahkan masalah urutan data dari `transport_timeout`, `circuit_open`, dan hasil kosong.
- Penemuan gap otomatis memeriksa awal run yang sukses dalam tujuh hari terakhir beserta satu run pendahulu per stream. Jeda satu jam atau lebih menjadi pekerjaan pemulihan yang disimpan, dengan overlap 15 menit. Pemindaian memecah rentang sampai batas satu detik dan menampilkan jumlah subrentang bermasalah. Posisi selesai pindai tetap berarti observasi parsial. Review mingguan dan inventory lama berjalan terpisah.
- Polling yang jatuh tempo diproses lebih dulu. Batch manual dan review mingguan memakai jeda minimal 35 detik. Pemulihan gap dan verifikasi per incident memakai slot pendek dengan satu request per giliran. Hitungan percobaan mengikuti request fisik yang terekam.
- Alert Telegram mengikuti pengaturan watchdog yang sama. Kondisi tambahan muncul bila suatu tiket sudah melewati jadwal verifikasi lebih dari 24 jam selama polling dan rekonsiliasi aktif. Timestamp tertua dan jumlah tiket yang diverifikasi satu jam terakhir dihitung dari tiket yang masih dalam antrean, sehingga angka berubah saat tiket dikonfirmasi CLOSED.
- Untuk rollout produksi, aktifkan setelah migrasi dan restart, lalu bandingkan jarak polling, 429, verifikasi per jam dan umur backlog dengan baseline. Kecepatan catch-up tergantung volume antrean, pola perubahan, dan ruang yang tersisa di request gate. Pemindaian rentang perubahan membantu mengurangi exact lookup untuk puluhan ribu tiket lama.

### Penjadwalan verifikasi

Scheduler menjalankan polling, pemulihan rentang, dan verifikasi per incident secara serial. Catch-up memakai gate PostgreSQL yang sama serta batas lokal 20 request per menit. Scheduler menyisakan dua detik sebelum jadwal polling dan memerlukan slot minimal lima detik serta ruang untuk spacing gate. Timeout catch-up mengikuti slot hingga batas 15 detik. Jika slot terlalu pendek, pekerjaan tetap menunggu. Jeda ini mengurangi persaingan gate, tetapi waktu tulis dan respons produksi tetap perlu diukur.

Pemulihan rentang mengambil gap terbaru yang masih siap dipindai, satu halaman per giliran. Filter tanggal bridge memakai `Status_Date`. Tiket dengan tanggal lapor lama bisa ditemukan jika waktu statusnya jatuh dalam gap tersebut. Lookup per incident melengkapi tiket yang belum terverifikasi, termasuk yang berada di luar gap. Window selesai menunjukkan posisi pemindaian yang tercatat. Bukti cakupan tetap mengikuti kontrak provider.

Tahap fallback Closed tersimpan di watch setelah Open selesai tanpa konfirmasi. Scheduler dapat melanjutkannya setelah restart. Tiga timeout fisik exact Closed berturut-turut memicu jeda lokal dua menit. Setelah jeda, jalur itu mencoba satu lookup Closed dan memperpanjang jeda jika probe timeout. Selama jeda, tiket yang menunggu Closed disisihkan dari pemilihan agar lookup Open masih bisa berjalan. Di antara kandidat tertua yang jatuh tempo, tiga dari empat giliran exact mendahulukan tiket yang belum pernah diverifikasi.

Lihat [rencana implementasi](../superpowers/plans/2026-12-21-nossa-catch-up.md) untuk kriteria penerimaan dan pengukuran produksi.

Jadwal verifikasi tiket, status selesai, dan perubahan canonical dikomit dalam transaksi writer yang sama. Posisi gap disimpan setelah writer selesai. Jika proses berhenti di antara kedua langkah, window berstatus running dipulihkan setelah lima menit dan data diputar ulang melalui writer idempoten. Setiap rentang ambigu menyimpan waktu, run ID, dan sebabnya; parent window berstatus incomplete setelah rentang habis. Panel rekonsiliasi menampilkan progres/status/run ID per stream, sedangkan retry batch per incident tetap tersedia di **Tarik incident NOSSA**. Metrik exact lookup dipisahkan dari observasi polling agar ETA tidak memakai angka polling sebagai laju rekonsiliasi.

### Retry lookup incident manual

Batch manual menyimpan endpoint berikutnya untuk setiap incident. Jika `/nossa` memberi respons valid tanpa incident, antrean memajukan tahap ke `/nossa-closed` sebelum request berikutnya. Timeout atau kegagalan Closed mempertahankan tahap tersebut agar retry tidak mengulang request Open yang sudah dipastikan kosong. “Tidak ditemukan” tetap terminal hanya setelah kedua endpoint memberi respons valid tanpa hasil. Halaman batch menampilkan endpoint yang sedang diperiksa untuk incident yang sedang diproses.
