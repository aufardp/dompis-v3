# Strategi Perlindungan PostgreSQL

## Prinsip untuk desain berikutnya

- Satu worker owner dan pool kecil; semua request melewati global request gate; hindari concurrency untuk menutup backlog.
- Ambil batch dalam satu read dan tulis batch; HTTP dilakukan sebelum transaksi. Pertahankan transaksi pendek, advisory lock, dan no-op suppression.
- Hindari operasi/query/write satu per tiket. Simpan metrik agregat per run; jangan polling health table setiap detik.
- Historical/stale lane prioritas paling rendah; hentikan ketika aplikasi/DB tertekan.
- Jangan menambah index, table, cache, atau pool sebelum measured plan/benefit dan rollback ditinjau.

## Backpressure state (threshold belum ditetapkan)

`NORMAL`: current poll dan stale slot beranggaran rendah. `DEGRADED`: pause stale/review, kurangi rate, biarkan antrean durable. `CRITICAL`: pause semua sync yang menulis, kecuali operator-approved recovery; jangan restart DB. `RECOVERY`: lanjutkan current lane dulu lalu stale secara gradual setelah periode stabil. Sumber sinyal: API request/write latency, PG connections/pool wait, lock wait, disk/CPU pressure, worker memory, upstream timeout/429, queue age. Angka ambang harus diambil dari production; audit lokal bukan dasar threshold.

## Beban penulisan dan konsistensi

Writer saat ini memiliki satu transaksi per batch (500), advisory xact lock, sorted multirow upsert, conditional update. Pertahankan desain. Jangan memegang transaksi selama HTTP. Quarantine hanya fingerprint/reason redacted. Pastikan expiry queue dilakukan batch terbatas dan tidak bersaing dengan polling utama.

## Pengukuran sebelum perubahan DB

1. Query plan dan jumlah rows aktual pada disposable DB berukuran realistis.
2. Pool wait, lock wait, WAL delta, dead tuple/autovacuum trend selama interval terdefinisi.
3. Pembaca ticket/API bersamaan dengan write batch sintetis.
4. Bandingkan baseline dan kandidat; ukur median/p95, total runtime, CPU/I/O dan write amplification.
5. Production hanya observasi read-only terlebih dahulu; tidak ada `VACUUM FULL`, `REINDEX`, global config, restart, atau load test agresif.

## Kriteria rollback

Pause stale lane jika API p95, application p95, connection wait, lock wait, CPU/I/O, RSS, rejected/upstream errors, atau backlog melampaui threshold yang disetujui; stop writer bila integrity/canonical output berubah; pastikan satu worker. Simpan checkpoint valid, jangan hapus record untuk rollback.
