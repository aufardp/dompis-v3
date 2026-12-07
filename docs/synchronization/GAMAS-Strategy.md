# Strategi sinkronisasi GAMAS

## Bukti saat ini

Probe API Phase B hanya memperlihatkan exact incident match. Dua sesi live (11 GET pada 2026-12-04 dan 20 GET pada 2026-12-07) menguji dua kode yang dirujuk sebagai parent oleh data lokal; pada kedua hasil yang tercatat, provider mengembalikan exact incident, tanpa `is_induk=true` atau bukti fallback ke anak. Jadi auto-fallback anak, paginasi anak, batas umur parent, dan kelengkapan hasil masih **belum diketahui**. Lihat [API behavior evidence](API-Behavior-Report.md).

## Aturan aman untuk implementasi berikutnya

- Incident anak yang benar menjadi identitas tiket kanonik dan harus unik.
- `gamas_incident` menyimpan referensi parent sebagai teks; parent yang tidak memiliki fakta tiket tidak dibuat sebagai tiket fiktif.
- Catat perbedaan exact match, child fallback, kosong, ambigu, gagal, dan hasil yang belum terbukti lengkap.
- Jangan mengubah lifecycle anak berdasarkan status parent, menghapus relasi karena hasil kosong, atau mengubah SLA/KPI sebelum aturan bisnis divalidasi.
- Lookup parent yang sama dikoaleskan dan diberi cooldown di bawah budget bersama. Anak yang dikembalikan tetap melalui validasi kontrak dan deduplikasi incident.
- Hasil GAMAS dengan batas page/window dianggap belum lengkap kecuali seluruh pagination dan window selesai tanpa kondisi overflow.

## Rencana verifikasi

Gunakan fixture tersanitasi atau respons yang diotorisasi untuk exact child, parent fallback, banyak anak, lebih dari satu halaman, parent lama, anak pada kedua endpoint, perubahan parent, orphan, dan response parsial. Verifikasi status `matched_by`, `is_induk`, `induk_gamas`, `meta`, incident tiap anak, dan konsistensi relasi. Jangan menambah endpoint hipotetis. Fitur ini tetap **PARTIAL** dan tidak menjadi dasar rollout.
