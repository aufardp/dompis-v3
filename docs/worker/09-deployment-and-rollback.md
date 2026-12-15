# Deployment dan Rollback (Proposal)

## Kondisi yang diketahui

Repository menyediakan unit `ops/systemd/dompis-worker.service`. Output yang disampaikan operator menunjukkan proses worker dan API berjalan di cgroup `btpanel.service`, dengan worker stdout `/www/wwwlogs/nodejs/dompis_v3_worker.log`. Ini mengindikasikan perbedaan antara deployment docs dan host; tidak diverifikasi langsung oleh audit. Sebelum perubahan deploy, tetapkan satu process owner agar tidak menjalankan worker duplikat.

## Urutan rollout sesudah approval

1. Dapatkan backup dan snapshot config/versi sebelumnya; verifikasi satu worker, versi Bun, env names tanpa mencetak secret, dan log target.
2. Deploy code ke staging/synthetic DB; jalankan build/typecheck/tests. Validasi output ticket/report dan pool.
3. Jika ada migration: review additive/lock behavior/rollback, backup, approval terpisah, apply pada target yang tepat, verify schema sebelum worker start.
4. Deploy worker tunggal dengan stale lane disabled; cek readiness/heartbeat/logs.
5. Aktifkan canary stale lane kecil dengan request/DB budget eksplisit, monitor API, DB, freshness, error, queue dan RSS.
6. Tingkatkan bertahap hanya setelah interval stabil memenuhi acceptance target.

## Rollback triggers

- API atau database p95/CPU/I/O/connection waits melampaui threshold yang disetujui.
- Lock contention, WAL/write rate atau memory growth tidak terkendali.
- Source data regression, duplicate, false lifecycle/status, unauthorized scope, atau rejected rows bertambah.
- QOSMIC 429/timeout/error meningkat, circuit berulang, stale queue tumbuh tanpa drain.
- Dua worker aktif atau process owner tidak jelas.

## Cara rollback

Pause stale/review lane lewat control yang ada; pertahankan current lane hanya jika aman. Kembalikan artifact versi sebelumnya dan satu process owner, cek worker heartbeat dan ticket output. Jika migration additive telah disetujui, tentukan rollback forward-compatible berdasarkan penggunaan state; jangan drop table/data saat darurat tanpa analisis dan approval. Jangan menghapus ticket/checkpoint untuk rollback. Deployment belum dilakukan dalam audit ini.
