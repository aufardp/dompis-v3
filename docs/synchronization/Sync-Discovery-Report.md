# DASE — Phase A audit

Audit pada 2026-12-04 WIB. Checkout resmi `dompis-v3` adalah `main@bbbc26a`. Worktree lokal `rekap-query-optimization` berisi perubahan sebelumnya, termasuk migrasi 0008–0010, rollup report, katalog Workzone, dan persiapan koreksi ADR-087. Audit membandingkan keduanya. Main melacak migrasi sampai 0007. Commit c57ec21 berisi dokumen rollup, sedangkan commit bbbc26a hanya mengubah .DS_Store; judul commit tidak dapat dipakai sebagai bukti implementasi atau bukti import. PostgreSQL lokal sudah berada pada 11 migrasi. Hasil database tersebut tidak dapat diatribusikan ke skema checkout main saja. `dompis_v2` diperiksa baca saja.

Baca bersama [kontrak](../Data-Contract.md), [aturan bisnis](../Business-Rules.md), [audit legacy](../Technical-Debt-Audit.md), [pemetaan](../Field-Mapping.md), dan [akses database](../Database-Access.md). Handover worktree memuat hasil Phase 6 lanjut dan import Phase 7. ADR-086 mencatat import lokal selesai. Audit ini tidak menjalankan import ulang atau koreksi ADR-087.

## Peta komponen dan temuan

| Komponen | Alur dan lokasi | Temuan yang dapat ditelusuri | Tindak lanjut |
|---|---|---|---|
| Ingestion dan bridge v2 | `worker-ingestion.ts` → `lib/ingestion` → MySQL `ticket_raw`; `worker-bridge.ts` → scheduler/window planner/client di `lib/external-db/qosmic-bridge` → antrean dan writer | Banyak jalur bisa memperebutkan writer. Catatan v2 mendokumentasikan retry sekitar 120 detik dan transaksi projection >50 detik pada sampel operasional. Bukti lama, belum diukur ulang. | Pertahankan satu jalur kanonik di v3. |
| Projection dan snapshot v2 | `worker-projection.ts` → `lib/projection` → batch kanonik dan efek dengan sinyal Redis serta `projection_request`; `worker-snapshot.ts` → `summary-snapshot.ts` | Ada jeda antara raw, projection, dan ringkasan. Full scan dan incremental berbagi sumber daya. | Uji query kanonik saat ingestion dan pakai rollup transaksional yang sudah dibuktikan di worktree bila relevan. |
| Refresh dan cron v2 | `worker-active-refresh.ts`, `worker-status-refresh.ts`, `worker.ts` → modul refresh dan task runner, lock, timeout, cron dan maintenance | State, retry, dan konflik tersebar antartugas. Kebijakan timestamp legacy tercatat di audit technical debt. | Pertahankan maksud bisnis, sederhanakan penjadwalan. |
| HTTP v3 | `apps/worker/src/nossa-client.ts` → validator envelope dan request di `packages/contracts/src/nossa-*` | Default tiga attempts (bounded configurable 1–5); transient network/5xx memakai exponential full jitter dengan ceiling 30 s. Valid `Retry-After` dihormati; delay >5 menit dikembalikan ke limiter shared. 401 menghentikan request dan mem-pause seluruh lane dalam proses sampai restart. Timeout 15 s mulai setelah rate slot tersedia. Validasi list mengikat limit, offset, row count ke payload; filter envelope masih membutuhkan korelasi nilai bounds. Malformed array rows kini dikarantina per row, offset memakai upstream `data.length`, hash dibuat di memori, dan hanya metadata aman disimpan. Coverage tetap provisional. Error reasons statis dan tersanitasi. | Uji full request-adapter dengan provider lokal, pause credential lintas proses, serta korelasi batas filter/date dengan kontrak aktual. |
| Scheduler v3 | `nossa-poll-scheduler.ts` dan `index.ts`, satu connection pool worker berkapasitas 1 | Default 20/min via jarak antarapermintaan, serial dan dalam memori tiap proses. 2 menit untuk NOSSA dengan overlap 15 menit, 5 menit untuk NOSSA Closed dengan lookback 24 jam, jam berikutnya dihitung setelah selesai. Review interval minimum 10 detik, bergantian saat live belum jatuh tempo. Job panjang menghalangi job lain. Tidak terlihat fencing antarscheduler dengan key sama. | Ukur queue delay terpisah dari waktu respons dan uji fairness, restart, dan single-owner scheduler sebelum menaikkan konkurensi. |
| Pagination v3 | `nossa-window-driver.ts`, `nossa-adaptive-window.ts`, `nossa-window-scan.ts` | Ketika offset habis, split sampai 16 window default. Seluruh hasil provisional. Satu scan nominal hingga 96 halaman termasuk parent, di luar retry. Hasil tertahan di memori sampai scanner selesai. Model membuktikan short page bisa melewatkan incident tanpa duplikasi. | Uji page-at-a-time persistence dan split lebih awal. Tambahkan batas byte dan waktu run bila profiling mendukung. |
| Recovery v3 | `nossa-review.ts`, `nossa-sync-run.ts`, `nossa-sync-cycle.ts`, `sync_runs` dan `sync_checkpoints` | Cursor incident dan minggu adalah posisi kerja, `covered_until` tidak maju. Audit menemukan cursor incident dapat maju setelah kegagalan; DASE diff kini mempertahankan cursor sampai lookup observed-end tanpa rejection atau incident ditemukan, dengan integration regression test. Weekly menunggu hasil observed_end, sehingga satu window gagal berulang bisa menahan window berikutnya. Run metadata kini punya job-origin candidate untuk membedakan jalur baru setelah migrasi/restart; histori tidak dapat direkonstruksi. Crash sebelum write dapat kehilangan observasi yang baru hidup di RAM. Setelah commit, hasil batch bertahan dan replay identik aman. Kill paksa berpotensi menyisakan run running. | Rekonsiliasi nomor migrasi antar-worktree, pastikan fix termuat setelah restart yang disetujui; bedakan retry dan hasil lengkap, uji recovery run terbengkalai. |
| Upsert v3 | `packages/db/src/nossa-ticket-writer.ts` → advisory lock transaksional → baca row via JSON → merge/derive → upsert per 500 → status event, revision dan NOTIFY | Incident unik, UUID stabil dan event terkait perubahan status. Replay identik tidak me-rewrite ticket, tetapi tetap memerlukan pembacaan/lock, re-derive, percobaan upsert, dan counter run. Provenance termasuk bahan perbandingan, sehingga pergantian endpoint dapat memicu UPDATE walaupun status sama. | Ukur biaya replay dan perubahan provenance sebelum mengubah hash, kolom perbandingan atau strategi staging. |
| Conflict dan lifecycle v3 | `nossa-ticket-merge.ts`, `nossa-ticket-derived.ts`, ADR-068/079/081 | Implementasi lama menerima perubahan sesuai urutan proses, termasuk payload berjam lebih tua. Absence tidak menutup tiket. Omitted mempertahankan nilai, explicit null memakai aturan yang berlaku. Endpoint tidak menentukan lifecycle. | Untuk rancangan DASE, uji kebijakan konflik baru dari instruksi terbaru dalam shadow mode. Perubahan perilaku runtime harus masuk ADR dan melewati gate. |
| GAMAS | v2 `prisma/schema.prisma` dan `app/libs/services/daily-ticket-*`; v3 `nossa-incident-response.ts`, projection, `tickets.gamas_incident` | v2 menyimpan referensi `ticket_id_gamas` dan memakainya pada filter/agregat. v3 parser membedakan exact dan parent fallback, tetapi client membuang hasil terstruktur dan meneruskan list page. Review exact berhenti ketika menemukan target di endpoint pertama. Tidak ada review parent khusus, coalescing atau bukti live cakupan anak dalam audit ini. | Pertahankan incident aktual anak, bedakan mode lookup hingga scheduler, verifikasi parent lawas dan batas paging sebelum menyatakan lengkap. |
| Workzone dan klasifikasi | `nossa-catalog.ts`, `nossa-ticket-derived.ts`, `operational-bucket.ts`, `ticket-ttr-compliance-projection.ts` | Derivasi inline dan shared logic menghindari query per tiket. Worktree membaca Workzone aktif per run, tetapi belum memeriksa seluruh ancestry pada query katalog worker. Helper ADR-087 mensyaratkan semua ancestor aktif. Risiko perbedaan eligibility; query scope masih punya pengecekan hierarki terpisah. | Satukan invariants setelah uji ancestor nonaktif dan kode ambigu. Validasi Customer, Proactive, Unspec, Non Technical, SQM, Obsolete serta B2B/B2C, GAUL, Guarantee, Booking, KPI dan SLA/TTR lewat fixture dan aturan bisnis yang berlaku. |
| API dan realtime | `apps/api/src/tickets.ts`, `ticket-revision-stream.ts`, `packages/db/src/tickets.ts`, Ticket Management | SSE menyampaikan revision dan membaca ulang scope pada jalur data. Health mengirim status run terbaru dan `lastSuccessfulAt` sebagai field berbeda; UI juga menampilkannya terpisah (`Terbatas` dan `data segar`). Freshness hanya berarti ada run `succeeded` dalam ambang waktunya, bukan bukti coverage. Tidak ada field durable `coverage_verified_at`, sehingga UI belum dapat menunjukkan coverage terverifikasi secara eksplisit. Review dan live kini memiliki origin pada code baru; additive migration metadata sudah diterapkan di DB development, tetapi proses worker belum direstart dan origin historis tidak di-backfill karena tidak dapat dipastikan. | Pertahankan pemisahan status/freshness dan tambahkan status coverage hanya bila ada bukti per-window yang durable; ukur reconnect dan query ingestion secara terpisah. |
| Migrasi dan laporan | `legacy-ticket-import-page.ts`; worktree `reports.ts` dan migrasi 0010 | Import satu kali menjaga overlap yang sudah kanonik dan menyimpan arsip. Rollup transaksional menangani jalur report berat. | Jangan download ulang tahun historis untuk meniru baseline v2. Uji parity report dan biaya WAL/index dengan fixture terisolasi. |

Deadlock, memory leak, saturasi I/O dan kapasitas produksi belum diukur pada audit ini. Ukuran payload per respons, alokasi puncak scanner, waktu lock per batch dan causal breakdown kegagalan transport perlu eksperimen terpisah.

## PostgreSQL lokal

Snapshot read-only setelah migration metadata (2026-12-06): database `dompis_v3`, PostgreSQL 18.7, Unix socket lokal, 12 migration rows, ukuran 6.184 MB dan satu sesi `dompis_worker`. Statistik PostgreSQL memperkirakan `tickets` 1.211.541 row (1.507 MB total: heap 962 MB, index 545 MB, 12 indeks) serta `ticket_legacy_archive` 1.108.814 row (4.631 MB). Nilai `n_live_tup` adalah estimasi statistik, bukan hitungan exact. Snapshot sebelumnya mencatat 11 migrations dan ukuran 6.018 MB; angka lama dipertahankan dalam handover historis, tetapi tidak mewakili kondisi terbaru. Ukuran dan row estimate dapat berubah saat worker aktif.

| Origin | Open | Closed | Unknown | Workzone kosong |
|---|---:|---:|---:|---:|
| legacy | 109.502 | 993.929 | 9 | 7.118 |
| nossa | 11.955 | 1.736 | 0 | 3.661 |
| nossa_closed | 0 | 63.123 | 0 | 26.478 |

Total **1.180.254** tiket. Dalam satu jam snapshot ada 137 run open dan 47 run closed dengan `coverage_unproven`, serta 10 run closed `transport_exhausted`. Satu open sedang berjalan. Stream adalah label endpoint dan mencampur job live/review. Dari run provisional tersebut tersimpan 32.529 pembaruan, 171.075 observasi tidak berubah, dan 524 halaman tercatat. Halaman tercatat tidak menghitung semua percobaan HTTP. Kedua posisi review tidak memiliki `covered_until`. Pada snapshot terpisah, tidak ada run running berusia lebih dari 15 menit.

Statistik kumulatif `tickets`: 295.989 update dan 190.361 HOT update, sekitar 64%; estimasi 8.591 dead tuples dan 18 autovacuum. Ini bukan ukuran bloat, WAL per ticket, atau biaya ingestion DASE.

Query reproduksi, jalankan via `psql -X -h /tmp -d dompis_v3 -v ON_ERROR_STOP=1`:

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout='10s';
SELECT data_origin,lifecycle,count(*),
       count(*) FILTER (WHERE workzone_id IS NULL) AS unmapped
FROM public.tickets GROUP BY 1,2 ORDER BY 1,2;
SELECT stream,status,error_code,count(*),sum(pages),sum(updated),sum(unchanged)
FROM public.sync_runs WHERE started_at>now()-interval '1 hour' GROUP BY 1,2,3;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT incident FROM public.tickets
WHERE lifecycle='open' AND (status_at IS NULL OR status_at < now()-interval '7 days')
  AND incident>'' AND incident ~ '^[A-Z0-9_-]{1,32}$'
ORDER BY incident LIMIT 1;
ROLLBACK;
```

Rencana cursor awal: `Limit → Index Scan using tickets_incident_unique`, 1 row, 3 shared hits dan 1 read, execution 0,232 ms. Ini satu titik awal cursor; distribusi cursor lanjutan dan p95 belum diukur. Tidak ada alasan menambah indeks berdasarkan sampel ini.

## MySQL legacy

Target terverifikasi `dompis_db`, 8.0.46, loopback port 3306. Metadata `information_schema.tables` dan `statistics` (transaksi baca saja, budget SQL 5 detik) menunjukkan InnoDB. Estimasi `TABLE_ROWS` untuk `ticket` 1.008.964, `ticket_raw` 363.439, dan `projection_request` 9.113. `ticket` memiliki 36 indeks dengan estimasi 1.598.767.104 byte indeks; `ticket_raw` memiliki 10 indeks dengan estimasi 688.390.144 byte indeks. Nilai `TABLE_ROWS` InnoDB adalah estimasi, sehingga tidak digunakan untuk membandingkan jumlah kanonik dengan snapshot impor.

## Status discovery

**Gate 1 PARTIAL.** Alur utama kedua checkout, metadata database aktual, perbedaan schema/runtime, dan risiko utama telah diperiksa. Profil lock, I/O dan memori di bawah beban, pemeriksaan rule parity per bucket, serta komposisi deployment aktif belum ditutup. Gate ini adalah audit DASE, terpisah dari keberhasilan import lokal Phase 7.
