# Ringkasan Full Open Inventory Recovery

**Status — Fase 0–3 selesai untuk ditinjau. Persetujuan pemilik diperlukan sebelum perubahan source code.** Audit mencakup `main` lokal pada `30f88e3a1479dc2c7c2e9ee92d7ea15a32689747` tanggal 24 Desember 2026 WIB. Referensi lokal `origin/main` sama saat diperiksa. Tidak ada fetch Git, GET NOSSA, perubahan runtime, atau migrasi produksi.

Open Inventory bisa memasukkan incident baru, tetapi hanya menyapu Status Date 90 hari terakhir. Ticket Watch, Historical Scan Customer, dan permintaan incident yang sudah diketahui memiliki batas berbeda. Snapshot lokal menunjukkan 69.066 tiket open dengan Status Date lebih tua dari 90 hari dan 105.267 tiket open tanpa penanda observasi NOSSA pertama. Angka ini mengukur kondisi lokal, sedangkan jumlah incident upstream yang hilang masih belum diketahui.

**Usulan:** tambah satu giliran recovery di worker yang sama. Sapu `/nossa` dari 1 Januari 2026 WIB sampai cutoff tetap, simpan posisi per rentang, dan gunakan writer kanonis dengan pemeriksaan kebaruan yang hanya berlaku pada jalur recovery. Mulai dari satu request per menit di dalam kuota latar bersama. Tiap giliran mengambil maksimal satu halaman. Polling Open dan Closed tetap mendapat prioritas.

**Keputusan yang diminta:** setujui arsitektur B dan batas awal pilot di [rencana implementasi](06-Implementation-Plan.md). Pengaktifan produksi serta probe upstream memiliki persetujuan masing-masing. Ketidakpastian utama adalah histori bulk Open, batas detik fraksional, dan halaman offset yang dapat bergeser. UI akan menunjukkan rentang yang terbaca, tiket yang disimpan, dan masalah yang masih terbuka secara terpisah.

| Dokumen | Isi |
| --- | --- |
| [01](01-Current-Implementation-Audit.md), [02](02-Root-Cause-Analysis.md), [03](03-Upstream-Contract-Analysis.md), [04](04-Database-Impact-Assessment.md) | Bukti source, penyebab, kontrak, dan baseline lokal |
| [05](05-Proposed-Architecture.md), [06](06-Implementation-Plan.md), [07](07-Database-Protection-Strategy.md) | Pilihan arsitektur, prioritas, checkpoint, API, UI, dan perlindungan database |
| [08](08-Testing-Report.md), [09](09-Performance-Benchmark.md), [10](10-Deployment-and-Rollback.md), [11](11-Operational-Runbook.md) | Tes yang sudah dijalankan, rancangan benchmark, deployment, dan operasi |
| [12](12-Coverage-and-Known-Limitations.md), [13](13-Final-Handover.md) | Bukti coverage yang masih dibutuhkan dan status handover |
