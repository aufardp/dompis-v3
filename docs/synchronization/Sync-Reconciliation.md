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

Simpan setiap window sebagai pending/running/observed/retryable/incomplete beserta run ID dan batasnya. Commit data dan kemajuan subwindow secara atomik. Error 401 mem-pause credential; 422 memerlukan koreksi parameter; 429 menghentikan semua kelas request pada key sampai `Retry-After`; 5xx/timeout memakai bounded exponential backoff dan jitter. Jangan mengulang request serentak setelah restart. Window yang mentok batas offset atau time precision dicatat sebagai unresolved, bukan complete.

## Kriteria coverage

Hasil query hanya menyatakan apa yang diamati. `verified` memerlukan bukti provider atau ground truth yang sesuai. Review dapat menurunkan jumlah anomali, tetapi hasil yang sama pada dua scan tidak membuktikan completeness bila sorting tidak stabil. Dashboard harus menunjukkan umur gap tertua, horizon yang telah direview, incomplete windows, serta terakhir commit per endpoint.
