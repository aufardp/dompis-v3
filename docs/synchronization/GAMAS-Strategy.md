# Strategi sinkronisasi GAMAS

## Bukti saat ini

Probe live agent sebelumnya hanya memperlihatkan exact incident match pada dua kandidat parent. Pada 2026-12-07 pemilik membagikan satu respons parent fallback: `matched_by=induk_gamas`, `is_induk=true`, parent envelope konsisten, dan dua row anak masing-masing membawa `Induk_gamas` yang sama dengan parent. Identitas dan payload asli tidak disimpan. Ini membuktikan jalur fallback muncul pada setidaknya satu respons, bukan bahwa hasilnya lengkap. Paginasi anak, keberadaan anak tambahan, batas umur parent, dan perilaku kedua endpoint masih **belum diketahui**. Parser kontrak dan client kini menolak fallback yang metadata atau hubungan row-to-parent-nya tidak cocok. Lihat [API behavior evidence](API-Behavior-Report.md).

## Aturan aman untuk implementasi berikutnya

- Incident anak yang benar menjadi identitas tiket kanonik dan harus unik.
- `gamas_incident` menyimpan referensi parent sebagai teks; parent yang tidak memiliki fakta tiket tidak dibuat sebagai tiket fiktif.
- Catat perbedaan exact match, child fallback, kosong, ambigu, gagal, dan hasil yang belum terbukti lengkap.
- Jangan mengubah lifecycle anak berdasarkan status parent, menghapus relasi karena hasil kosong, atau mengubah SLA/KPI sebelum aturan bisnis divalidasi.
- Lookup parent yang sama dikoaleskan dan diberi cooldown di bawah budget bersama. Anak yang dikembalikan tetap melalui validasi kontrak dan deduplikasi incident.
- Hasil GAMAS dengan batas page/window dianggap belum lengkap kecuali seluruh pagination dan window selesai tanpa kondisi overflow.

## Rencana verifikasi

Gunakan fixture tersanitasi atau respons yang diotorisasi untuk exact child, parent fallback, banyak anak, lebih dari satu halaman, parent lama, anak pada kedua endpoint, perubahan parent, orphan, dan response parsial. Verifikasi status `matched_by`, `is_induk`, `induk_gamas`, `meta`, incident tiap anak, dan konsistensi relasi. Jangan menambah endpoint hipotetis. Fitur ini tetap **PARTIAL** dan tidak menjadi dasar rollout.
