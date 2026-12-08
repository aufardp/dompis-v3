# Strategi sinkronisasi GAMAS

## Bukti saat ini

Probe live agent sebelumnya hanya memperlihatkan exact incident match pada dua kandidat parent. Pada 2026-12-07 pemilik membagikan satu respons parent fallback dan mengonfirmasi pola itu berlaku ketika parameter incident dipakai di `/nossa` maupun `/nossa-closed`: `matched_by=induk_gamas`, `is_induk=true`, dan dua row anak membawa `Induk_gamas` yang sama dengan parent. Dua anak itu hanya ukuran sampel, bukan batas atau jumlah tipikal; jumlah anak dapat bervariasi. Contoh respons dapat menulis `resource=nossa` walaupun endpoint yang dipanggil `/nossa-closed`; client menyimpan `requestedResource` dan `observedResource` secara terpisah. Identitas dan payload asli tidak disimpan. Ini membuktikan fallback teramati di kedua jalur, bukan bahwa hasilnya lengkap. Pagination upstream, kelengkapan daftar anak, dan batas umur parent masih **belum diketahui**. Tes sintetis memverifikasi 1, 2, dan 5 anak dengan page size 2, termasuk halaman lanjutan. `meta.count` hanya divalidasi sebagai integer aman yang sekurangnya sama dengan banyaknya row pada page; nilainya tidak dipakai sebagai bukti jumlah total atau kelengkapan. Parser menolak metadata/relasi yang tidak cocok; pemindai juga menggagalkan scan jika mode lookup berubah di antara offset pages. Lihat [API behavior evidence](API-Behavior-Report.md).

Probe live dengan path contract yang benar (budget baru 8 GET) menerima HTTP 200 pada dua offset (`limit=1`, offsets 0/1) dan satu pengulangan untuk setiap endpoint. Offset pages berbeda dan tiap page hash identik terhadap pengulangannya. `meta.count=1` pada tiap page mengonfirmasi nilainya tidak dapat diperlakukan sebagai jumlah total anak. Pada NOSSA Closed, verifikasi relasi probe sementara hanya memeriksa casing `Induk_gamas`, bukan alias `Induk_Gamas`; karenanya relasi anak closed belum dibuktikan atau dibantah dari sesi itu. Offset 2 dan keseluruhan child set belum diperiksa. Response resource live tertulis `nossa_closed`; bentuk `resource=nossa` tetap teramati pada contoh pemilik. Status GAMAS tetap **PARTIAL**.

Probe lanjutan alias-aware pada 2026-12-08 (4 GET) memeriksa NOSSA Closed offset 0/1 beserta pengulangan. Semua page memakai alias `Induk_Gamas`; parent match dan `is_induk` terverifikasi tanpa mencatat nilai relasi. Dua page berbeda dan repeatable. Parser alias yang ada mendukung casing ini, jadi tidak perlu code change. Offset 2 dan jumlah anak total tetap belum terverifikasi; GAMAS masih **PARTIAL**.

## Aturan aman untuk implementasi berikutnya

- Incident anak yang benar menjadi identitas tiket kanonik dan harus unik.
- `gamas_incident` menyimpan referensi parent sebagai teks; parent yang tidak memiliki fakta tiket tidak dibuat sebagai tiket fiktif.
- Catat perbedaan exact match, child fallback, kosong, ambigu, gagal, dan hasil yang belum terbukti lengkap.
- Jangan mengubah lifecycle anak berdasarkan status parent, menghapus relasi karena hasil kosong, atau mengubah SLA/KPI sebelum aturan bisnis divalidasi.
- Lookup parent yang sama dikoaleskan dan diberi cooldown di bawah budget bersama. Anak yang dikembalikan tetap melalui validasi kontrak dan deduplikasi incident.
- Hasil GAMAS dengan batas page/window dianggap belum lengkap kecuali seluruh pagination dan window selesai tanpa kondisi overflow.

## Rencana verifikasi

Gunakan fixture tersanitasi atau respons yang diotorisasi untuk exact child, parent fallback, banyak anak, lebih dari satu halaman, parent lama, anak pada kedua endpoint, perubahan parent, orphan, dan response parsial. Verifikasi status `matched_by`, `is_induk`, `induk_gamas`, `meta`, incident tiap anak, dan konsistensi relasi. Jangan menambah endpoint hipotetis. Fitur ini tetap **PARTIAL** dan tidak menjadi dasar rollout.
