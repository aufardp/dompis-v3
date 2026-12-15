# Runbook Operasi Worker

Runbook ini mendokumentasikan jalur yang diketahui; perintah produksi hanya panduan untuk operator host dan belum dijalankan oleh audit.

## Melihat log live

Berdasarkan output host yang diberikan operator:

```sh
sudo tail -n 100 -F /www/wwwlogs/nodejs/dompis_v3_worker.log
```

Worker diketahui berada di cgroup `btpanel.service`; `journalctl -u dompis-worker` mungkin kosong jika unit systemd repository tidak mengelola proses itu. Verifikasi process owner sebelum restart agar tidak meninggalkan worker ganda. Jangan membagikan env/token atau log payload pelanggan.

## Membaca event

- `request_gate_admitted.wait_ms`: total waktu menunggu admission, termasuk polling/sleep untuk lease dan spacing; bukan waktu respons endpoint.
- `request_gate_admitted.gate_database_ms`: akumulasi durasi panggilan claim transaction PostgreSQL selama admission loop; tidak mewakili seluruh aktivitas DB worker.
- `request_http_finished.http_response_ms`: durasi `fetch` sampai response headers; tidak mencakup body read/JSON parsing. `status:null` berarti transport exception, bukan HTTP status.
- `nossa_sync_run_finished`: `pages_fetched`, `projected`, `rejected`, `failure_reason`, `scan_state`; `coverage_proven:false` artinya scan tidak menyatakan coverage lengkap.
- `database_write_ms`: total durasi panggilan writer ticket/quarantine dalam run; tidak mencakup catalog read, run creation/finalization, atau API.
- `run_duration_ms`: total wall duration run dari awal wrapper hingga selesai, mencakup API waits, DB operations dan transformasi.
- `inserted`, `updated`, `unchanged`: counter akhir dari row `sync_runs` saat finalisasi; bukan estimasi berdasarkan payload.
- `worker_rss_mb`, `worker_heap_used_mb`, `worker_external_mb`: snapshot memori proses setelah run. Bandingkan dengan timestamp/run duration; satu titik tidak membuktikan memory leak atau peak usage.
- `nossa_stale_review_finished`: progres refresh satu kandidat lama, tanpa incident identifier. `status_age_days` dihitung dari `status_at`; outcome membedakan `inserted`, `updated`, `unchanged`, `not_found`, dan `failed`. `not_found` adalah hasil dua endpoint terkonfirmasi kosong; failure bukan absence.
- `nossa_sync_circuit_open` / `recovered`: pause sementara dan probe pemulihan; jangan membuat worker tambahan untuk melewati circuit.
- `row_rejected`: record tidak diproyeksikan normal; cari fingerprint/reason via prosedur admin berizin, jangan menaruh payload ke log.
- `transport_timeout`: endpoint tidak merespons sebelum batas; retry terbatas lalu circuit policy. Periksa pola pada interval, bukan satu kejadian.

## Triage aman

1. Catat timestamp dan event agregat, lalu periksa apakah masalah API, gate, parser, atau DB. Bedakan `gate_wait_ms` dan upstream RTT setelah instrumentasi tersedia.
2. Periksa `sync_control`/status dari UI admin; jangan menaikkan rate atau mengubah control tanpa persetujuan operator.
3. Jika circuit sering terbuka/429, jangan restart loop atau menambah proses; tunggu cooldown dan cek provider status/credentials di secret store secara lokal.
4. Jika backlog bertambah, jangan jalankan full historical scan. Utamakan current feed; hentikan stale/manual lane sesuai control dan ukur drain rate.
5. Jika DB pressure terjadi, pause lane historical dan ikuti threshold/incident process production yang disetujui. Jangan VACUUM FULL, REINDEX, kill query, atau restart DB sebagai respons awal.
6. Bila ada data aneh, pertahankan bukti run IDs yang aman dan minta review sebelum reprocess; jangan mengubah lifecycle karena endpoint not-found.

## Batas observabilitas sekarang

Log yang terlihat tidak memiliki timestamp per request pada contoh user, upstream duration, DB duration, counts per hasil write, atau queue age. Karena itu status “cepat/stabil/akurat” belum dapat dibuktikan dari log tersebut saja. Tambahkan agregasi pada tahap instrumentasi setelah disetujui.
