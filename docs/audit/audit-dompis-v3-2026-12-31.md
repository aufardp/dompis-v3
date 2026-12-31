# Audit read-only sinkronisasi DOMPIS V3

31 Desember 2026 · Host dompis · Audit parsial

## Ringkasan

Risiko tertinggi adalah Recovery Window yang mencapai akhir rentang dengan status `incomplete`. Worker tidak bisa mengklaim ulang window tersebut melalui query yang diperiksa. Discovery juga dapat melewatkan gap yang sama karena sudah ada window yang mencakupnya.

Perilaku ini terverifikasi dalam kode. Jumlah tiket terlewat, backlog dan kesehatan produksi belum dapat dipastikan. Tidak ada P0 yang dapat dibuktikan dengan akses yang tersedia. Laporan ini bukan sertifikasi production-ready.

| ID | Severity | Temuan | Bukti |
|---|---|---|---|
| RW-01 | P1 | Cursor akhir menutup retry otomatis | Bug kode |
| RW-02 | P1 | Discovery mengecualikan gap yang belum pulih | Bug kode |
| HS-01 | P2 | Window cooldown menghambat Historical Scan | Bug kode |
| MON-01 | P2 | Dashboard dapat menyembunyikan backlog lama | Batas terverifikasi |
| ERR-01 | P2 | Exception database kehilangan klasifikasi | Batas terverifikasi |
| POLL-01 | P2 | Pekerjaan serial dapat menunda polling | Risiko potensial |
| QUEUE-01 | P2 | Item menunggu retry tetap processing | Risiko potensial |
| LEASE-01 | P2 | Lease dapat habis sebelum finalisasi | Risiko potensial |
| WATCH-01 | P3 | Batas kandidat dapat memperpanjang backlog | Risiko potensial |

## Lingkungan yang diperiksa

| Komponen | Hasil |
|---|---|
| Hostname | dompis |
| Waktu audit | 31 Desember 2026 sekitar 02.51–02.54 UTC atau 09.51–09.54 WIB |
| OS | Ubuntu 24.04.4 LTS |
| Checkout | /www/wwwroot/dompis-v3 |
| Branch | main |
| Commit | fb0e2a1c4343808dc72c18c1eabf8bcce73fce9b |
| Git status | main...origin/main, tanpa perubahan terlihat. Tidak dilakukan fetch |
| Bun | 1.5.0 |
| PostgreSQL | psql tersedia. Versi server, database dan role runtime belum terverifikasi |
| PID 1 | codex |
| API | Unit dompis-api.service ditemukan, user OS www, working directory sesuai checkout |
| Worker | dompis-worker.service tidak ditemukan di direktori unit lokal yang diperiksa |
| Status aktif | Tidak terverifikasi. Akses bus systemd ditolak |
| Environment | .env.example, dompis-api.env dan dompis-worker.env ada. Isi tidak ditampilkan |

Git diperiksa dengan --no-optional-locks. Proses Bun dan PostgreSQL tidak terlihat dalam namespace yang tersedia. Kondisi itu tidak membuktikan service berhenti. Commit proses aktif belum dikonfirmasi.

## Temuan terverifikasi dan risiko potensial

Referensi file relatif terhadap checkout. Temuan menggambarkan implementasi lokal saat audit. Kejadian dan dampak aktual di database produksi belum terukur untuk seluruh temuan.

### RW-01 · P1 · Recovery Window incomplete tidak dapat diklaim ulang otomatis

**Bug kode.** Bukti di apps/worker/src/nossa-reconciliation.ts baris 180–215 dan packages/db/drizzle/0034_supreme_maria_hill.sql baris 1–7.

Kondisi claim yang dibaca dari kode:

~~~sql
WHERE cursor_at < end_at
  AND (retry_at IS NULL OR retry_at <= clock_timestamp())
  AND (state <> 'running' OR updated_at < clock_timestamp() - interval '5 minutes')
~~~

Saat observasi ditolak atau rentang tidak dapat dipecah lebih lanjut, worker dapat mencatat unresolved sambil memajukan cursor ke stop. Jika cursor mencapai end_at dengan unresolved tersisa, state menjadi incomplete. Mengubah retry_at saja tidak memulihkan eligibility. Restart juga tidak mengatasi syarat cursor.

**Dampak.** Subrentang bermasalah bisa berhenti diproses walau heartbeat tetap aktif.

**Rekomendasi.** Pisahkan retry unresolved dari cursor utama. Simpan batas subrentang, reason, attempts, retry berikutnya, lease, token dan status penyelesaian. Jangan nyatakan recovery lengkap selama unresolved masih tersisa.

**Uji staging.** Tolak satu observasi di tengah rentang, lanjutkan hingga akhir, lalu kembalikan observasi valid. Pastikan subrentang diklaim ulang dan unresolved terselesaikan.

### RW-02 · P1 · Discovery mengecualikan gap yang sudah memiliki window bermasalah

**Bug kode.** Bukti di apps/worker/src/nossa-reconciliation.ts baris 155–173 dan packages/db/drizzle/0032_jazzy_the_spike.sql baris 36.

Discovery mengabaikan kandidat bila window dengan stream yang sama sudah mencakup seluruh rentang. Predikat itu tidak memeriksa state, unresolved, atau kemampuan window lama untuk diklaim. Migration mendefinisikan unique index (stream, end_at). Penerapannya di produksi belum diverifikasi.

**Dampak.** Window pada RW-01 dapat memblokir pembuatan pekerjaan pengganti. Discovery berkala belum tentu memulihkan gap tersebut.

**Rekomendasi.** Pertimbangkan hasil recovery dan ketersediaan pekerjaan retry saat deduplikasi. Pertahankan perlindungan terhadap duplikasi.

**Uji staging.** Jalankan discovery berulang pada gap dengan window incomplete di ujung cursor. Pastikan tepat satu jalur pemulihan dapat diklaim.

### HS-01 · P2 · Historical Scan tertahan oleh kandidat pertama

**Bug kode.** Bukti di apps/worker/src/nossa-historical-scan.ts baris 82–99.

Worker memilih satu window pending menurut month, start_at, depth, resource dan id. Pemeriksaan retry_at baru dilakukan setelah pemilihan. Bila kandidat pertama masih cooldown, kandidat berikutnya yang sudah siap tidak dipilih pada giliran tersebut.

**Dampak.** Job dapat tampak running tanpa kemajuan selama cooldown.

**Rekomendasi.** Filter retry_at sebelum LIMIT 1. Bedakan tidak ada pending, seluruh pending sedang cooldown, dan ada pending siap.

**Uji staging.** Buat A menunggu sepuluh menit serta B dan C sudah due. Pastikan B atau C diproses dan job tidak selesai prematur saat hanya A tersisa.

### MON-01 · P2 · Dashboard dapat menyembunyikan recovery lama

**Batas terverifikasi.** Bukti di apps/api/src/sync-alerts.ts baris 71–76 dan apps/web/src/routes/admin/sync/+page.svelte baris 126–132 serta 683–697.

API mengurutkan endAt terbaru dan membatasi daftar hingga 20 window. UI memberi label “Perlu tindak lanjut” untuk incomplete atau unresolved di akhir rentang jika window masuk daftar.

**Dampak.** Masalah lama dapat hilang dari daftar meskipun belum selesai.

**Rekomendasi.** Tampilkan total incomplete, unresolved aktif, usia unresolved tertua, running tanpa kemajuan, retry overdue dan cursor di akhir dengan unresolved. Prioritaskan masalah aktif dan sediakan pagination.

**Uji staging.** Buat lebih dari 20 window selesai yang lebih baru daripada satu incomplete. Pastikan masalah lama tetap terlihat.

### ERR-01 · P2 · Exception database dapat kehilangan klasifikasi

**Batas terverifikasi.** Bukti di apps/worker/src/nossa-sync-run.ts baris 103–118.

Jalur exception membedakan csv_database_busy dan sync_cycle_failed. Kegagalan non-CSV seperti putus koneksi, lock timeout, deadlock, constraint atau kegagalan finalisasi dapat tergabung. Telemetry HTTP dan gate tersedia.

**Dampak.** Diagnosis lebih sulit. Jika pencatatan gagal juga mengalami gangguan database, run berpotensi tertinggal running.

**Rekomendasi.** Simpan kode aman terpisah untuk koneksi, statement timeout, lock timeout, deadlock, constraint, writer, finalisasi dan exception internal. Hindari SQL mentah, parameter, credential atau payload.

**Uji staging.** Simulasikan tiap kelas exception pada database disposable. Pastikan kode dapat dibedakan dan run yatim dapat direkonsiliasi.

### POLL-01 · P2 · Prioritas polling belum menjamin ketepatan waktu

**Risiko potensial.** Bukti di apps/worker/src/nossa-poll-scheduler.ts baris 514–545 dan 554–622.

Scheduler menunggu Open, kemudian Closed, maintenance dan pekerjaan background. Ada pemeriksaan waktu menuju polling, timeout background dan pembagian giliran. Operasi yang sudah berjalan dapat menahan iterasi berikutnya.

**Dampak.** Open lambat dapat menunda Closed. Gate atau writer lambat dapat menggeser jadwal berikutnya.

**Rekomendasi.** Ukur scheduled_at, started_at, finished_at, lateness_ms, gate_wait_ms, database_write_ms dan background_overrun_ms. Gunakan deadline yang mencakup finalisasi.

**Uji staging.** Simulasikan Open, Closed, gate dan writer lambat secara terpisah. Bandingkan waktu mulai aktual dengan jadwal.

### QUEUE-01 · P2 · Item cooldown tetap processing

**Risiko potensial.** Bukti di apps/worker/src/nossa-incident-batch-queue.ts baris 44–54 dan 174–190.

Retry menunda lease_until tanpa mengganti status processing. waiting_for_poll_slot memakai delay khusus. Circuit, unauthorized, 429, rate limit, gate unavailable dan CSV database busy dapat dijadwalkan ulang. Transport tertentu dapat diulang bila attempts positif dan akumulasi masih di bawah tiga.

**Dampak.** Operator sulit membedakan pekerjaan aktif dan tertunda. Batch manual dapat mencapai masa berlaku sebelum retry.

**Rekomendasi.** Pisahkan waktu retry dari lease atau tampilkan status turunan dari reason, lease dan waktu percobaan.

**Uji staging.** Simulasikan 429, timeout, gate unavailable, pembatalan dan restart. Pastikan retry sesuai aturan dan finalisasi tidak ganda.

### LEASE-01 · P2 · Lease dapat habis sebelum finalisasi

**Risiko potensial.** Bukti di apps/worker/src/nossa-full-open-recovery.ts baris 92–95 dan 145–159, nossa-historical-scan.ts baris 92–99 dan 235–241, nossa-request-gate.ts baris 68 dan 98–150, serta nossa-reconciliation.ts baris 63–93.

Full Open dan Historical menggunakan 30 detik, request gate default 30 detik, Ticket Watch dan incident lima menit. Recovery Window menggunakan updated_at dengan ambang lima menit. Token dan pemeriksaan masa berlaku melindungi jalur finalisasi tertentu.

**Dampak.** Request dan transaksi lambat dapat memicu replay, kegagalan finalisasi atau tambahan beban upstream.

**Rekomendasi.** Sesuaikan lease dengan deadline total dan margin commit. Ukur lease expired, lease lost, page replay, waktu claim hingga commit serta sisa lease saat commit.

**Uji staging.** Gunakan dua worker dan fixture latensi melebihi lease. Pastikan hanya pemilik sah dapat memajukan checkpoint.

### WATCH-01 · P3 · Kandidat Ticket Watch terbatas

**Risiko potensial.** Bukti di apps/worker/src/nossa-reconciliation.ts baris 51–93.

Worker memilih maksimal 64 kandidat berdasarkan due_at lalu satu kandidat dengan preferensi verifikasi. Kandidat harus belum selesai, due, lease tersedia, tahap Closed diizinkan dan format identifier valid.

**Dampak.** Kandidat unverified di luar kelompok awal dapat menunggu lebih lama.

**Rekomendasi.** Pantau jumlah dan umur backlog berdasarkan tahap, reason dan lease. Evaluasi pemerataan kesempatan claim.

**Uji staging.** Siapkan lebih dari 64 kandidat dengan kombinasi overdue, unverified, Closed pending dan timeout. Periksa kesempatan pemrosesan setiap kelompok.

## Checklist recovery

| Lane | Claim, checkpoint dan restart | Retry dan hasil akhir |
|---|---|---|
| Polling | Open lalu Closed berdasarkan jadwal, request gate global, pekerjaan background dibatasi waktu | Circuit dan auth pause. Ketepatan jadwal dan restart aktual belum terverifikasi |
| Recovery Window | Discovery gap, cursor sebelum akhir, retry due, end_at terbaru dahulu, SKIP LOCKED, fencing updated_at, reclaim setelah lima menit | Split adaptif, retryable 60 detik pada jalur tertentu, observed atau incomplete. Cursor akhir menghalangi claim |
| Full Open | Job queued/running, lease dan next_request_at due, window pending due. UUID 30 detik, frontier dan page offset | Backoff, provider delay, jitter. Empat kegagalan non-shared tertentu atau reason terminal dapat menjadi unresolved. Job partial atau finished |
| Ticket Watch | Seed dan observasi writer, due dan lease tersedia, UUID lima menit. Tahap Closed dipertahankan saat deferral tanpa request | Tanpa slot 30 detik pada jalur terkait, backoff dengan jitter hingga 900 detik, observasi Closed dapat dijadwalkan 900 atau 3.600 detik |
| Incident | Batch queued/processing tanpa pembatalan, item queued atau processing kedaluwarsa, batch manual belum expired. Worker UUID lima menit | Retry sesuai error. Terminal succeeded, failed, not_found atau cancelled. Failed tidak diklaim otomatis |
| Historical | Seed bertahap memakai seed_after_id, pending berdasarkan bulan, UUID 30 detik, page offset | Backoff dan provider delay, database write failure dapat diulang setelah satu menit, unresolved berujung partial, selain itu finished |

### Polling dan arti partial

apps/worker/src/nossa-window-driver.ts baris 15–16 menetapkan coverageProven dan checkpointEligible bernilai false. apps/worker/src/nossa-sync-run.ts baris 25–32 membutuhkan keduanya benar untuk succeeded. Pada jalur ini observed_end dapat menghasilkan partial dengan coverage_unproven. apps/worker/src/nossa-sync-cycle.ts baris 219–220 juga mencatat penolakan observasi.

Partial tidak otomatis berarti request gagal atau tiket tidak tersimpan. Observed_end juga tidak membuktikan cakupan lengkap. Bedakan coverage_unproven, row_rejected, transport_timeout, rate_limited dan sync_cycle_failed pada dashboard. Konsistensi snapshot QOSMIC tetap batas eksternal.

### Verifikasi retry manual

- Full Open. apps/api/src/nossa-full-open-recovery.ts baris 185–204 dan packages/contracts/src/nossa-full-open-recovery.ts baris 44–51. Retry memerlukan job partial, window unresolved, revision sesuai dan tidak ada job aktif lain. Window menjadi pending, offset dan failures kembali nol, retry_at sekarang, job queued dan lease dibersihkan. Syarat dasar claim terpenuhi. next_request_at, konfigurasi, scheduler dan gate masih berlaku. Pause menjadi paused, resume menjadi queued, cancel menjadi cancelled. Tidak ada transisi retry dari cancelled pada kontrak ini.
- CSV. packages/db/src/nossa-incident-csv.ts baris 79–103 dan apps/worker/src/nossa-incident-csv.ts. Retry-failed mengubah job completed dengan kegagalan positif menjadi queued dan mereset posisi retry. Pembentukan ulang item belum diuji end-to-end.
- Recovery Window. Jalur retry manual unresolved belum ditemukan pada API yang diperiksa. Mengubah retry_at saja tidak mengatasi cursor akhir.
- Incident manual biasa. Item failed tidak termasuk predikat claim otomatis yang diperiksa.

### Writer dan revision

packages/db/src/nossa-ticket-writer.ts baris 182–233 dan 401–414 memeriksa stale status date, source update, work log serta konflik. Writer mengunci run running dan row tiket terkait. Perubahan tiket, event, revision, notifikasi dan counter berada dalam jalur transaksi writer. Belum ada bukti produksi mengenai contention singleton sync_revision, lock wait, deadlock, replay setelah commit sebelum finalisasi run atau konsistensi seluruh counter retry.

## Schema dan database

Definisi lokal ditemukan untuk sync_runs, nossa_recovery_windows, nossa_ticket_watch, nossa_full_open_recovery_jobs, nossa_full_open_recovery_windows, sync_ingestion_batches, sync_ingestion_batch_items, nossa_historical_scans, nossa_historical_windows, nossa_historical_candidates, sync_request_gate, sync_control dan sync_revision.

- packages/db/src/schema.ts baris 777 dan migration 0032 serta 0034 mendefinisikan Recovery Window, unique (stream, end_at), validasi stream dan state pending, running, retryable, observed, incomplete.
- Migration 0047 mendefinisikan satu Full Open job aktif melalui unique partial index, index pending (job_id, retry_at, start_at, id), index unresolved dan root window.
- Penerapan migration, kolom, constraint, index dan estimasi baris aktual belum dikonfirmasi.

**Tidak ada query SQL yang dijalankan.** Socket standar tidak terlihat dan identitas koneksi runtime belum dapat dipastikan dengan aman. User dan nama database tidak diasumsikan. Query identitas berikut hanya dicantumkan untuk dokumentasi.

~~~sql
SELECT current_database(), current_user, current_setting('server_version');
~~~

## Log dan operasional

Journal dibaca dalam rentang 60 menit dengan batas hasil dan filter agregat. Sampel API berisi 18 baris, tanpa kecocokan nossa_. Unit dompis-worker.service menghasilkan nol baris. Filter global yang diperiksa tidak menemukan event sinkronisasi terkait. Hasil ini tidak membuktikan worker berhenti atau upstream sehat. Unit, host, supervisor atau tujuan logging mungkin berbeda.

## Hal yang belum bisa dipastikan

- Identitas database, versi server, role runtime, schema dan estimasi jumlah baris.
- Jumlah pending, retryable, incomplete, unresolved di akhir cursor, running lama dan lease expired.
- Backlog Ticket Watch per reason, incident failed atau overdue, dan recovery tanpa kemajuan saat heartbeat aktif.
- Poll terakhir, lateness, partial berulang per error, gate wait, timeout, 401, 429, 5xx, gangguan database, restart, crash dan selisih waktu antar-host.
- Kesesuaian antrean, run terakhir, revision dan tampilan UI produksi.
- Commit proses aktif, konfigurasi runtime, lokasi worker dan efektivitas retry manual end-to-end.
- Jumlah tiket terlewat, kapasitas writer dan konsistensi pagination provider.

## Urutan rekomendasi

1. Sediakan retry unresolved independen dan koreksi deduplikasi discovery.
2. Tampilkan backlog kritis di luar daftar 20 window terbaru.
3. Filter eligibility Historical Scan sebelum pemilihan kandidat.
4. Pisahkan klasifikasi error database dan status cooldown incident.
5. Ukur lateness, usia backlog, kehilangan lease dan replay.
6. Validasi restart, fencing, retry dan konsistensi checkpoint pada staging disposable.

## Perintah yang tidak dijalankan

| Tindakan | Alasan |
|---|---|
| Git fetch, pull, checkout, reset, clean dan edit aplikasi | Menjaga checkout |
| Membuka isi environment atau mencoba role asumsi | Melindungi credential dan menghindari target salah |
| Bun install, build, integration test | Dapat menulis file atau data |
| Migration, seed, backfill, SQL mutatif | Mengubah database |
| Query identitas, information_schema, pg_catalog, to_regclass dan agregasi | Koneksi runtime aman belum terverifikasi |
| EXPLAIN ANALYZE, benchmark dan load test | Risiko beban |
| Start, stop, restart, reload service, worker, container atau tunnel | Mengubah runtime |
| HTTP probe NOSSA/QOSMIC | Dilarang dalam audit |
| Retry manual, replay, perbaikan atau perubahan konfigurasi | Mengubah state |

Audit asli dilakukan secara read-only tanpa perubahan aplikasi atau database. File Markdown ini dibuat setelah audit atas permintaan pengguna. Tidak ada pemeriksaan ulang runtime saat penyusunan file.
