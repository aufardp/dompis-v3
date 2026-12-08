# Konfigurasi sync — baseline eksperimen

Nilai ini adalah baseline pengukuran, bukan konfigurasi rollout. Belum ada kombinasi final yang memenuhi seluruh quality gate.

| Parameter | Baseline untuk eksperimen | Catatan |
|---|---:|---|
| Budget GET per API key | 20/menit | Two-session disposable test observed >=2.9 s between requests (measured 3.15 s); rate budget applies to shared gate. Sustained fairness/capacity across all jobs still open |
| Poll open / closed | 120 dtk / 300 dtk | Dari konfigurasi aktif yang diaudit; bukan klaim freshness |
| Overlap open / closed | 900 dtk / 1.440 dtk | Kandidat; perlu distribusi late publication nyata |
| Safety delay | 60 dtk | Kandidat awal, belum disweep live |
| Limit / max offset | 1.000 / 5.000 | Kontrak yang dinyatakan; ceiling dapat membuat coverage incomplete |
| Concurrency | 1 request fisik | Gate DB menggunakan row lock + lease lintas worker; diuji dengan dua sesi PostgreSQL disposable, belum dijalankan oleh worker aktif |
| API PostgreSQL pool | Default 4; override 1–64 | Nilai actual `DATABASE_POOL_MAX` kini dibaca oleh Bun SQL. Screening 100k/393 Workzone/80 VU pool 4/16/32/48 seluruhnya gagal List/Detail p95 350 ms; pool16 repeated n=3 stabil di sekitar 0,8–0,9 dtk. Bukan rekomendasi production; CPU PostgreSQL/host dan disk I/O belum diukur. |
| Respons 401 | Pause persisten di row gate sampai reset operator | Dua sesi membuktikan request kedua tidak menyentuh transport; runbook reset dan alert runtime masih harus diverifikasi |
| Circuit transport/5xx | Buka setelah 3 kegagalan beruntun; cooldown 30 dtk; satu probe setelah cooldown | Persistent; tiga 502 diikuti failed probe diuji lintas dua sesi, dan contender kedua ditolak saat circuit terbuka kembali. Alert/runtime belum diuji |
| Lease gate | 30 dtk; hanya satu token pemilik | Melebihi timeout HTTP 15 dtk; abort tanpa request melepaskan lease. Child process SIGKILL + successor tested; admission pulih pada 30,08 dtk. Lease aktif sintetis 300 ms menahan GET hingga expired (325 ms); equality pada timestamp persis dan variasi clock lintas host belum disweep. |
| DB admission failure | Fail closed | Request tidak boleh mencapai provider jika claim/commit tidak dapat dipastikan; outage injection belum dijalankan |
| Writer batch | 500 | Median 8.800 tiket/s pada fixture 10k; batch 100 lebih cepat pada latency transaksi mixed tertentu |
| HTTP retry | 3 attempts default (dibatasi 1–5); base 500 ms, exponential full jitter dengan ceiling 30 dtk | `Retry-After` yang valid dihormati; jika >5 menit, delay dikembalikan ke limiter. Bukan pengukuran provider dan belum configurable lewat environment. |
| Minimum split | 1 detik | Jangan dipakai untuk verified coverage sebelum precision upper bound terbukti |

Tidak menetapkan konfigurasi production. Parameter final memerlukan beban request seluruh stream, latency provider, keterlambatan publikasi, dan kapasitas DB yang diukur bersama.
