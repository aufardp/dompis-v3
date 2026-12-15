# Baseline Performa dan Benchmark

## Hasil audit aktual

Tidak dilakukan benchmark baru pada task ini. Tidak ada load test production. Angka berikut berasal dari dokumen benchmark repo dan log yang dibagikan operator; bukan jaminan kapasitas production.

### Benchmark repository terdahulu

`docs/synchronization/Sync-Performance.md` melaporkan benchmark PostgreSQL 18 sintetis pada Mac/disposable: writer batch 500 sekitar 8.8k insert/s dan 10.1k replay/s pada fixture 10k, RSS Bun sekitar 45–46 MiB; variasi dengan reader menunjukkan sekitar 7.6k insert/s dan 11k replay/s replay. Fixture besar 100k–3.5m dilaporkan sekitar 10.3–11.7k/s untuk writer-only. Beberapa hasil tidak menyertakan rollup penuh; lingkungan tidak sama dengan host production. Angka ini hanya pembanding historis.

### Log production yang diberikan operator

Sample event memuat `request_gate_admitted.wait_ms` umumnya 0–1,180 ms, scan sukses 14–28 halaman, 6.6k–8.2k projected; closed 15 halaman, 7.8k–8.0k projected. Ada satu `row_rejected`, satu `transport_timeout`, circuit open 30 detik lalu recovered. Run yang ditampilkan menyatakan `coverage_proven:false`.

`wait_ms` dihitung sejak mulai menunggu hingga request memperoleh admission dari DB rate gate. Ini **bukan** durasi HTTP QOSMIC, bukan end-to-end page latency, bukan DB commit latency, dan bukan kualitas freshness. Sample tidak mencakup timestamp/durasi penuh/inserted-updated counters; tidak cukup untuk p95 atau throughput valid.

## Benchmark yang direncanakan setelah approval

- Disposable PostgreSQL dengan volume dan distribusi realistis; benchmark minimal 3 siklus warm/cold yang identik.
- Ukur upstream mock terkontrol (latency/429/timeout) agar tidak menghabiskan quota vendor.
- Ukur request RTT, gate wait, scan/run duration, DB batch read/write latency, WAL delta, pool wait, p50/p95, RSS, rows unchanged/changed, stale queue drain rate dan API reader latency.
- Fixture: no-op replay, changed row, rejection, GAMAS parent-child, timeout/retry, offset overlap, 1.2m row synthetic candidate selection; tidak memakai PII/customer payload.
- A/B satu perubahan pada satu waktu dan bandingkan hasil terhadap baseline. Tidak menjalankan benchmark agresif production.

## Kesimpulan

Data saat ini menunjukkan rate gate kadang memberi wait sekitar satu detik dan upstream timeout pernah terjadi, tetapi tidak menentukan bottleneck utama. Hindari klaim bahwa worker sudah cepat atau lambat berdasarkan log ini saja.

## Validasi implementasi tahap pertama

Typecheck dan build lulus; targeted worker unit tests lulus. Dua integration test pada disposable PostgreSQL memverifikasi seleksi stale closed dan sync-health window semantics. Benchmark before/after dan `EXPLAIN ANALYZE` tidak dijalankan, sehingga belum ada klaim pengurangan CPU/latency atau percepatan refresh. Event log baru dapat menghasilkan baseline terpisah setelah artifact ini dipasang dan worker berjalan.

Plain EXPLAIN pada selector stale di local DB menunjukkan `tickets_incident_unique` index scan dengan keyset `incident > cursor` dan `LIMIT 1`; planner memperkirakan 462,668 row cocok sebagai kandidat, bukan hasil yang dikembalikan. Ini menghindari sequential scan dan membatasi output; waktu index traversal tidak diukur.

Run logs kini menyimpan RSS, heap-used, dan external-memory snapshot. Nilai ini baru dapat menjadi baseline setelah worker deployment; belum ada pengukuran operasional baru.

Event admission gate sekarang menyertakan total durasi transaksi claim PostgreSQL (`gate_database_ms`) terpisah dari `wait_ms`, yang juga mencakup interval polling/sleep karena lease atau request spacing. Ini mengukur gate path, bukan seluruh DB query workload.

Stale review juga mengeluarkan satu event ringkas per kandidat dengan umur `status_at`, jumlah endpoint yang dipanggil, outcome dan writer counters tanpa incident ID. `not_found` dipisahkan dari transport/parser failure. Ini memungkinkan mengukur drain/freshness dari log setelah rollout tanpa query monitoring tambahan.
