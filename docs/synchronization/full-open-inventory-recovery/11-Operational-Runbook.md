# Runbook operator

1. Admin → Sinkronisasi → Pemeriksaan Tiket → Pemulihan historis → **Full Open Inventory Recovery**. Periksa heartbeat, gate terbuka, dan Open/Closed segar. Pilih sumber, rentang Status Date (WIB) dan profil Aman, lalu mulai dengan konfirmasi password. Cutoff tetap sejak job dibuat.
2. **Menunggu slot** berarti polling, fokus incident, batas rate, retry, atau backpressure sedang didahulukan. Lihat alasannya, window aktif dan waktu commit terakhir. Pantau latency dan umur polling terlebih dahulu; job historis dapat berjalan lama.
3. **Jeda** menghentikan commit yang masih belum menang lock kontrol, dan **Lanjutkan** memakai posisi tersimpan. **Batalkan** mengakhiri job tanpa membatalkan tiket yang sudah commit. Request yang sudah mencapai provider dapat selesai di jaringan walaupun hasilnya tidak lagi memiliki lease valid.
4. **Selesai sebagian** menampilkan window unresolved. Jalankan retry ketika penyebab transient sudah pulih. Untuk window satu detik yang terus penuh, waktu tanpa bukti, atau scope provider tidak lengkap, simpan bukti agregat dan minta bantuan provider. Jangan mengecilkan data dengan mengabaikan baris bermasalah.
5. Untuk 401, ikuti pemulihan gate existing. Untuk 429/5xx, biarkan cooldown dan verifikasi kuota bersama. Untuk lock/latensi DB, pertahankan polling dan turunkan ke Aman atau pause recovery. Bila 422 menetap pada window lama, selidiki kontrak/filter sebelum retry.
6. Saat selesai, baca tiket inserted/updated/unchanged/stale/rejected, rentang unresolved, dan status **Cakupan belum terverifikasi** secara terpisah. Audit ulang bisa dijalankan manual untuk rentang hingga tujuh hari.

Log yang diusulkan: job UUID, bounds, offset/count agregat, outcome, wait reason, durasi read/write dan HTTP status. Tidak ada identitas ticket, raw payload, nomor layanan atau rahasia. Telegram existing menangani health/401. Usulan alert recovery tahap berikutnya: stalled selama jam aktif yang cukup (bukan paused/cooldown terencana), auth pause dari sinyal existing, gagal permanen, selesai parsial, atau dampak polling. Dedup berdasarkan job + jenis kondisi, notifikasi perubahan state dan cooldown minimal 30 menit; kirim HTTP setelah transaksi, dari watchdog API. Jangan mengirim alert setiap window.


## Memilih sumber untuk memperbarui tiket

- **NOSSA Open** menemukan incident baru dan memperbarui data tiket yang lolos pemeriksaan versi sumber.
- **NOSSA Closed** memperbaiki tiket yang masih terbuka di DOMPIS jika NOSSA mengirim status CLOSED dengan tanggal sumber yang lolos pemeriksaan. Observasi di luar populasi tersebut tampil sebagai **Di luar target pemulihan**.
- Gunakan rentang tanggal perubahan status di NOSSA. Tiket yang dilaporkan 1 Desember dan ditutup 24 Desember perlu dicari pada rentang yang memuat 24 Desember. Untuk beberapa incident yang nomornya sudah diketahui, gunakan **Tarik Incident NOSSA**.

Terapkan migrasi 0048 sebelum menjalankan API dan worker baru. Pastikan worker lama sudah berhenti sebelum membuat job NOSSA Closed. Untuk rollback ke worker sebelum 0048, batalkan dahulu job Closed yang masih aktif melalui API baru. Riwayat job dan tiket yang sudah tersimpan dapat dipertahankan.
