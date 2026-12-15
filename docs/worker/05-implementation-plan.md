# Detailed Implementation Plan (menunggu persetujuan)

**Status:** owner menyetujui implementasi awal pada 2026-12-15. Tahap pertama diterapkan dan diuji pada test DB disposable; production deployment, migration dan kenaikan rate tidak dilakukan.

## Tahap 0 — Baseline dan acceptance contract

- Ambil metrik production tersanitasi pada interval yang dicatat: query/API latency, PG connections/waits, CPU/I/O, worker RSS, rate gate, upstream RTT/status, queue age, run duration dan insert/update/unchanged.
- Tetapkan freshness objective per cohort dan trigger backpressure dari baseline aktual.
- Konfirmasi production rate gate aktif dan satu process owner; jangan ubah konfigurasi dulu.
- Acceptance: baseline reproducible; tidak ada PII/token; target disetujui owner.

## Tahap 1 — Instrumentasi bounded

- Catat durasi monotonic per request/run/job, HTTP outcome bucket dan retry count; tidak log URL token, body, incident/PII.
- Catat hasil existing batch (insert/update/unchanged), pages, rows rejected, queue age dan stale age pada satu event per run/job, bukan satu event/record.
- Pisahkan `gate_wait_ms`, `upstream_http_ms`, `db_write_ms`; ukur tanpa query metrics tambahan per ticket.
- Acceptance: log dapat membedakan gate wait dengan RTT dan menunjukkan progress tanpa membocorkan payload.

## Tahap 2 — Query sync health

- Tulis ulang `getTicketSyncHealth` agar latest run per stream dan last success dibaca dengan satu bounded scan/aggregate, menjaga output/semantik API.
- Tidak menambah index sebelum EXPLAIN pada dataset disposable menunjukkan perlu.
- Bandingkan response parity, `EXPLAIN (ANALYZE, BUFFERS)` pada disposable DB, serta API latency dengan workload pembaca sintetis.
- Acceptance: output sama, scan/loop berkurang, error tidak naik.

## Tahap 3 — Fair stale-ticket refresh

- Desain kandidat berprioritas untuk incident yang diketahui; cakup old-open dan old-closed. Uji bisa memakai table/index existing; jangan asumsi path seleksi murah pada 1.2m row.
- Persistenkan `last_checked`, endpoint/status percobaan, retry eligibility bila state existing tidak cukup. Jika migration diperlukan, additive, bounded, rollbackable; ajukan schema diff dan query plan sebelum implementasi.
- Reuse request gate, exact lookup, writer, quarantine. Satu request di satu waktu; record tiap ticket tidak boleh memicu query tulis per record.
- Jaga manual lookup dan open poll tetap fair. Backoff not-found/transient; not-found tidak berarti tiket harus dihapus atau ditutup.
- Acceptance: cursor/queue restart-safe, tidak starvation, tidak duplikasi, retries bounded, freshness counters akurat.

## Tahap 4 — Backpressure dan canary

- Terapkan state NORMAL/DEGRADED/CRITICAL/RECOVERY dengan nilai threshold dari production baseline. Hentikan stale/review dahulu, pertahankan satu lane current hanya bila aman; jangan menambah query DB monitor.
- Verifikasi abort/restart/lease/worker tunggal dan signal handling. Jalankan benchmark sintetis pada disposable PG; tidak memakai production load test.
- Canary setelah approval: stale lane kecil dan dibatasi, observasi aplikasi/PG/API; rollback bila trigger di dokumen 09 terjadi.

## Tahap 5 — Validasi dan rollout

- Unit + integration pada DB disposable, build/typecheck, golden source fixture parity, regression report/role scope, load test pembaca aplikasi dan writer bersamaan.
- Shadow mode hanya jika query/API budget disetujui; shadow memanggil upstream dan membebani DB, jadi bukan gratis.
- Release satu worker process; verifikasi deployment owner dan satu-instance guard. Schema migration hanya dengan backup/rollback plan dan approval terpisah.
- Deployment production menunggu persetujuan eksplisit.

## Gerbang go/no-go

No-go jika API semantics unknown untuk keputusan yang diperlukan, rejected rows tidak terselesaikan, coverage salah diklaim, stale queue tumbuh lebih cepat dari drain rate, duplicate worker, DB pressure meningkat, atau freshness target tidak tercapai dengan kuota. Rollback berarti pause lane baru/revert versi; jangan menghapus ticket atau checkpoint.

## Perubahan tahap pertama yang selesai

- Old incident review mencakup ticket lifecycle `open` dan `closed` dengan status age >7 hari atau `status_at IS NULL`; tetap satu kandidat per giliran dan lewat global request gate. Tidak membuat queue/migration baru.
- Endpoint exact dicoba sesuai lifecycle lokal terlebih dahulu (closed→`nossa_closed`, open→`nossa`), dengan fallback endpoint kedua. Ini menghindari request yang tidak perlu bila lifecycle lokal benar, tanpa menganggapnya selalu benar.
- Candidate selector tetap keyset berdasarkan `incident`, memakai index unik dan mengeluarkan maksimal satu incident per review turn; EXPLAIN lokal tidak menunjukkan sequential scan.
- Sync-health memakai window query untuk mengambil satu latest row per stream dan maximum successful finish time.
- Log `request_gate_admitted.wait_ms` kini ditemani akumulasi `gate_database_ms`; ditambah `request_http_finished.http_response_ms` dan status (null pada transport failure), `database_write_ms` agregat per sync run, serta `run_duration_ms`.
- Log run memuat `inserted`, `updated`, dan `unchanged` dari statement finalisasi yang sama. Queue exact lookup menggunakan counter itu tanpa SELECT sesudah sync.
- Run log juga mencatat snapshot `worker_rss_mb`, `worker_heap_used_mb`, dan `worker_external_mb` sekali per run. Ini observasi, belum menjadi backpressure threshold.
- `nossa_stale_review_finished` mencatat lifecycle cohort, umur `status_at`, jumlah endpoint, outcome dan counter hasil tanpa incident ID. `status_age_days` bukan umur sejak terakhir berhasil sync.
- Belum menyelesaikan instrumentasi queue age/oldest source age, adaptive DB pressure threshold, atau durasi body parse. Ini perlu production baseline dan review budget sebelum tahap berikut.
- Validasi: worker/API typecheck, build, unit test worker, dan dua integration test target di disposable DB. Satu suite API lebih luas berhenti pada assertion Rekap Workorder yang gagal sebelum sync-health; lihat `08-testing-report.md`.
- Validasi lanjutan: sync-run integration (termasuk counters), review closed-first, dan sync-health integration lulus bersama (3 pass, 40 assertions) pada disposable DB.
