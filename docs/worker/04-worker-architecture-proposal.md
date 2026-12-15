# Rekomendasi Arsitektur Worker

## Rekomendasi

Pilih **Option A: optimasi bertahap worker yang sudah ada**. Pertahankan satu proses Bun, API NOSSA yang sudah dipakai, PostgreSQL sebagai queue/gate/checkpoint store, pool worker max2, batch writer, dan perubahan status yang ada. Tidak perlu broker, service kedua, Redis, atau parallel worker.

## Mengapa

- `apps/worker/src/index.ts` sudah mengelola NOSSA dan export dengan lifecycle graceful.
- Gate bersama di PostgreSQL menjaga satu rate budget lintas job dan fail-closed.
- Writer batch dan advisory lock mencegah write per record dan penulisan bersamaan yang tidak terkoordinasi.
- Dua runtime process (API dan worker) sesuai arsitektur repository; proses tambahan meningkatkan connection budget dan kompleksitas operasional.
- API tidak memberi bulk-refresh/versioned feed yang memungkinkan histori diambil sekaligus secara aman.

## Model scheduling yang diusulkan (belum implementasi)

1. **Urgent/current:** pertahankan poll open 2 menit dan recent closed 5 menit sesuai konfigurasi aktif saat ini. Jangan tumpuk scan bersamaan.
2. **Stale known incidents:** feed kandidat old open dan old closed yang sudah tersimpan, urutkan berdasarkan `last_checked_at`/umur prioritas, lalu panggil exact incident endpoint. Maksimum satu request admission tiap slot sesuai gate. Utamakan kasus baru berubah, bukan round robin tanpa batas.
3. **Manual batch:** antrean superadmin tetap berbagi budget dan mendapat batas fairness agar tidak menahan polling current.
4. **Coverage repair:** review window terbatas tetap best-effort; never mark complete/advance checkpoint dari observed end semata.
5. **Backpressure:** saat tekanan, hentikan stale/review dahulu; turunkan rate/stop scan jika API atau DB memburuk; jangan menambah antrean tak terbatas.

Satu exact lookup per stale ticket adalah satu request jika endpoint yang dicari langsung diketahui. Validasi GAMAS dapat membuat lookup silang `/nossa`/`/nossa-closed`, sehingga dapat memerlukan dua. Antrean harus menyimpan endpoint/progress agar tidak mengulang call sukses dan menghindari starvation. Kebijakan itu butuh design/test dan mungkin state persisten additive; tidak dibuat pada fase audit.

## Urutan kerja

P0: pertahankan stabilitas dan instrumentasi kecil. P1: fairness/adaptive scheduling dan exact stale lookup bertahap. P1 terpisah: sederhanakan query API sync-health. P2: keputusan source-version/stale response setelah bukti kontrak. P3: tingkatkan kuota hanya dengan metrik validasi upstream dan production DB.

## Yang tidak direkomendasikan berdasarkan bukti sekarang

- Parallel scan / banyak worker (menambah API burst, pool contention, advisory-lock wait).
- Full historical offset scan; max offset dan non-snapshot sorting tidak menjamin coverage.
- Menggunakan `/ticket-by-service` tanpa kontrak dan persetujuan scope.
- Menaikkan rate di atas kontrol saat ini tanpa latency/API quota/DB headroom production.
- Membuat index/cache/tabel baru sebelum query plan dan candidate selection diukur.
- Menandai “succeeded/coverage complete” pada observed_end.

## Keputusan yang masih diperlukan

Freshness target p95 per kelompok (open/current, closed baru, stale closed); prioritas cohort (status/tanggal terakhir/perubahan bisnis); ambang DB pressure di production; budget rate khusus stale lookup; nilai bisnis ketika dua endpoint exact berbeda; penanganan not-found tanpa mengubah lifecycle; izin migration jika diperlukan state `last_checked` persisten. Tetapkan hanya setelah baseline production tersedia.

## Status implementasi awal

Dengan persetujuan owner, tahap pertama sudah diterapkan di worker existing: review stale mencakup `lifecycle IN ('open','closed')`, masih memproses satu incident setiap giliran, memilih endpoint exact sesuai lifecycle sebagai percobaan pertama lalu fallback ke endpoint kedua; query sync-health diubah menjadi window query; logging memisahkan gate wait, waktu respons sampai headers, batch write DB dan durasi run. Tidak dibuat migration maupun index. Refresh tiket lama tetap best-effort dan kapasitas/sweep time belum terukur.
