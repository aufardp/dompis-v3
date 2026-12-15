# Audit Arsitektur Worker DOMPIS V3

Tanggal audit: 2026-12-15. Audit read-only; tidak mengubah kode, schema, data, konfigurasi, atau deployment. Acuan proses: [`MASTER_PROMPT.md`](MASTER_PROMPT.md). Status workspace awal mencakup perubahan pengguna (`.DS_Store`, penghapusan collection di root, dan direktori `docs/worker/`); semua dipertahankan.

## Executive summary

DOMPIS sudah mempunyai satu worker Bun yang mengerjakan polling NOSSA dan ekspor Semesta secara bersamaan. Jalur utama memakai rate gate persisten di PostgreSQL, pembatasan retry, circuit breaker, batch upsert, dan tidak membuat checkpoint coverage yang belum terbukti. Rekomendasi audit adalah mengoptimalkan worker yang ada, bukan membuat proses/infrastruktur sinkronisasi baru. Kesempatan utamanya: penjadwalan yang lebih adil untuk refresh tiket lama, observabilitas durasi dan hasil DB, serta mengurangi query health API yang memindai `sync_runs` berulang.

## Komponen dan alur yang ditemukan

| Area | Implementasi aktual | Bukti |
|---|---|---|
| Runtime | `apps/worker/src/index.ts`, Bun SQL pool maksimum 2; worker sync dan ekspor Semesta berjalan bersamaan | `apps/worker/src/index.ts` |
| Penjadwal | Poll open setiap 2 menit dengan overlap 15 menit; closed setiap 5 menit untuk lookback 24 jam; serial, review dan batch manual mengisi slot sela | `apps/worker/src/nossa-poll-scheduler.ts` |
| NOSSA client | GET melalui URL builder kontrak; timeout maks 30 detik, default 15 detik; maksimal 3 percobaan, retry 429/5xx/transport, Retry-After | `apps/worker/src/nossa-client.ts` |
| Rate control | Rate gate DB dengan managed control, batas lokal/provider 50 request/menit; `sync_request_gate` menyimpan jadwal admission; gate gagal tertutup | `apps/worker/src/nossa-request-gate.ts`, `nossa-poll-scheduler.ts` |
| Scanning | Page size scheduler 1000; offset 0..5000; berhenti pada observed end, split jika batas; semua hasil tetap `coverageProven:false`, `checkpointEligible:false` | `apps/worker/src/nossa-window-driver.ts` |
| Proyeksi/penulisan | Catalog hierarchy dimuat per run; hasil diproyeksikan, ditulis per batch 500 melalui transaksi pendek dan advisory lock; no-op bisnis memakai kondisi distinct | `apps/worker/src/nossa-sync-cycle.ts`, `packages/db/src/nossa-ticket-writer.ts` |
| Review tiket lama | Satu incident lama berstatus lokal open pada satu waktu; `/nossa` lalu `/nossa_closed`; prioritas umur status >7 hari / null | `apps/worker/src/nossa-review.ts` |
| Batch manual | Queue durable superadmin, maksimal 200 incident per batch, lease 5 menit, hasil per item, expiry/purge setelah 24 jam | `apps/worker/src/nossa-incident-batch-queue.ts`, API ingestion routes |
| Export | Task Semesta memakai pool yang sama; berjalan paralel dengan scheduler NOSSA | `apps/worker/src/index.ts`, `apps/worker/src/semesta-export-worker.ts` |
| Aplikasi utama | API pool default 4 (konfigurabel); berbagi PostgreSQL dan menerima notifikasi perubahan tiket | `apps/api/src/index.ts`, `packages/db/src/nossa-ticket-writer.ts` |

## Temuan penting

1. **Freshness old closed belum dilayani otomatis.** Review incident lama mengambil hanya lifecycle lokal `open`; polling closed hanya lookback 24 jam. Tiket lama yang sudah closed dapat tidak diperiksa ulang otomatis. Queue incident yang ada adalah jalur manual, bukan refresh otomatis seluruh histori.
2. **Pekerjaan serial menjaga beban, tetapi satu scan panjang menahan kerja lain.** Karena urutan scan, durasi endpoint dan jumlah halaman menentukan jeda sampai review berikutnya. Scheduler menetapkan jadwal berikutnya setelah pekerjaan selesai.
3. **Tidak ada bukti snapshot/coverage penuh.** `observed_end` berarti halaman pendek teramati; driver secara eksplisit tidak mengklaim coverage dan run menjadi partial. Ini mencegah checkpoint palsu, tetapi batas offset/provider dapat menyisakan baris.
4. **Perubahan source yang tidak mengubah Status_Date dapat luput dari polling window.** Filter polling didasarkan pada waktu/status sumber yang didokumentasikan, bukan cursor perubahan yang tervalidasi. Exact incident lookup untuk incident yang sudah diketahui menjadi kemampuan penting.
5. **Source freshness ordering belum dapat dijamin.** `Last_Update_Ticket` belum terbukti sebagai versi monoton yang lengkap. Upsert mengaplikasikan observasi yang diproses; response tertunda dapat berpotensi menimpa state lebih baru. Jangan menerapkan aturan timestamp baru tanpa kontrak dan keputusan business.
6. **Log belum cukup untuk mengukur hasil bisnis/performa.** Event run yang diberikan operator berisi halaman, projected, rejected, failure, dan coverage; tidak ada run duration, request HTTP RTT, rows inserted/updated/unchanged, oldest refresh age, atau queue age. `wait_ms` adalah waktu admission gate, bukan RTT QOSMIC.
7. **Deployment aktual berbeda dari unit systemd repository.** Berdasarkan output operator, proses Bun worker/API berada di cgroup `btpanel.service`, worker stdout ke `/www/wwwlogs/nodejs/dompis_v3_worker.log`; repository menyertakan `ops/systemd/dompis-worker.service`. Audit tidak memverifikasi host dan tidak mengubah process manager.

## Dampak utama dan keputusan

Prioritas proposal: (P1) fairness refresh tanpa concurrency tambahan; (P1) instrumentasi durasi/API/DB/backlog yang murah; (P1) perbaikan query `GET /tickets/sync-health`; (P2) mekanisme stale-ticket eligibility yang bounded, setelah desain data-state disetujui. Jangan melakukan historical full scan, parallel worker, menaikkan rate limit, membuat index, atau mengklaim coverage lengkap.

## Batas audit

Codebase dan database lokal dapat diperiksa. Production PostgreSQL, metrik host production, konfigurasi gate aktif, credentials, dan log lengkap tidak tersedia secara independen. Endpoint live tidak dipanggil dalam audit ini. Data API hanya dari dokumentasi/hasil probe historis owner yang tercatat di dokumen repo.

## Status setelah persetujuan implementasi

Perubahan pertama menambah refresh incident lama berstatus `closed` ke pemilih yang sudah ada; tidak ada endpoint atau frekuensi polling baru. Ditambahkan instrumentasi agregat per run dan per HTTP response. Belum ada migration, deployment, atau perubahan checkpoint.

Perubahan lanjutan memilih exact endpoint pertama dari lifecycle lokal (tetap fallback ke endpoint satunya), serta memakai counter dari statement finalisasi run. Queue tidak lagi membaca ulang `sync_runs` setelah exact lookup untuk menentukan hasil item.

## Referensi kode

- `apps/worker/src/index.ts`, `nossa-poll-scheduler.ts`, `nossa-client.ts`, `nossa-request-gate.ts`, `nossa-window-driver.ts`, `nossa-sync-run.ts`, `nossa-review.ts`, `nossa-incident-batch-queue.ts`, `nossa-sync-cycle.ts`, `semesta-export-worker.ts`
- `packages/db/src/nossa-ticket-writer.ts`, `packages/db/src/schema.ts`, migrations `0000`–`0025`
- `apps/api/src/tickets.ts`, `packages/db/src/tickets.ts`
