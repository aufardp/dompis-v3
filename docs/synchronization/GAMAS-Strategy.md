# Strategi sinkronisasi GAMAS

## Bukti saat ini

Probe live agent sebelumnya hanya memperlihatkan exact incident match pada dua kandidat parent. Pada 2026-12-07 pemilik membagikan satu respons parent fallback dan mengonfirmasi pola itu berlaku ketika parameter incident dipakai di `/nossa` maupun `/nossa-closed`: `matched_by=induk_gamas`, `is_induk=true`, dan dua row anak membawa `Induk_gamas` yang sama dengan parent. Dua anak itu hanya ukuran sampel, bukan batas atau jumlah tipikal; jumlah anak dapat bervariasi. Contoh respons dapat menulis `resource=nossa` walaupun endpoint yang dipanggil `/nossa-closed`; client menyimpan `requestedResource` dan `observedResource` secara terpisah. Identitas dan payload asli tidak disimpan. Ini membuktikan fallback teramati di kedua jalur, bukan bahwa hasilnya lengkap. Pagination upstream, kelengkapan daftar anak, dan batas umur parent masih **belum diketahui**. Tes sintetis memverifikasi 1, 2, dan 5 anak dengan page size 2, termasuk halaman lanjutan. `meta.count` hanya divalidasi sebagai integer aman yang sekurangnya sama dengan banyaknya row pada page; nilainya tidak dipakai sebagai bukti jumlah total atau kelengkapan. Parser menolak metadata/relasi yang tidak cocok; pemindai juga menggagalkan scan jika mode lookup berubah di antara offset pages. Lihat [API behavior evidence](API-Behavior-Report.md).

## Aturan aman untuk implementasi berikutnya

- Incident anak yang benar menjadi identitas tiket kanonik dan harus unik.
- `gamas_incident` menyimpan referensi parent sebagai teks; parent yang tidak memiliki fakta tiket tidak dibuat sebagai tiket fiktif.
- Catat perbedaan exact match, child fallback, kosong, ambigu, gagal, dan hasil yang belum terbukti lengkap.
- Jangan mengubah lifecycle anak berdasarkan status parent, menghapus relasi karena hasil kosong, atau mengubah SLA/KPI sebelum aturan bisnis divalidasi.
- Lookup parent yang sama dikoaleskan dan diberi cooldown di bawah budget bersama. Anak yang dikembalikan tetap melalui validasi kontrak dan deduplikasi incident.
- Hasil GAMAS dengan batas page/window dianggap belum lengkap kecuali seluruh pagination dan window selesai tanpa kondisi overflow.

## Rencana verifikasi

Gunakan fixture tersanitasi atau respons yang diotorisasi untuk exact child, parent fallback, banyak anak, lebih dari satu halaman, parent lama, anak pada kedua endpoint, perubahan parent, orphan, dan response parsial. Verifikasi status `matched_by`, `is_induk`, `induk_gamas`, `meta`, incident tiap anak, dan konsistensi relasi. Jangan menambah endpoint hipotetis. Fitur ini tetap **PARTIAL** dan tidak menjadi dasar rollout.
