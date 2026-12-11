# Konfigurasi dan pemantauan worker NOSSA oleh superadmin

## Tujuan

Superadmin global dapat melihat kesehatan sinkronisasi NOSSA dan mengatur apakah polling aplikasi berjalan, tanpa mengakses shell VPS atau mengelola systemd. Ini membantu operator mengendalikan polling dari DOMPIS dengan jejak audit yang jelas.

## Temuan kondisi sekarang

- Worker membaca `SYNC_ENABLED`, `SYNC_DATABASE_URL`, `QOSMIC_BASE_URL`, dan `QOSMIC_API_KEY` dari environment saat startup. Nilai legacy `QOSMIC_RATE_PER_MIN` masih divalidasi untuk kompatibilitas, tetapi laju aktif berasal dari row kontrol PostgreSQL.
- Scheduler berjalan sebagai proses terpisah; systemd bertugas menjaga prosesnya tetap hidup. Jadwal open dan closed ditetapkan di kode: dua menit dan lima menit.
- `sync_runs`, `sync_checkpoints`, dan `sync_request_gate` sudah menyimpan hasil siklus, checkpoint, dan batas request. Worker belum mengirim heartbeat proses yang dapat dipakai membedakan “service mati” dari “tidak ada siklus baru”.
- Endpoint freshness yang ada untuk halaman ticket bukan panel administrasi worker. Halaman superadmin untuk konfigurasi/status worker belum ada.

## Pendekatan yang dipertimbangkan

1. **Monitoring saja.** Superadmin hanya melihat status dan hasil. Sederhana, tetapi jeda/lanjut dan pengaturan laju tetap memerlukan perubahan konfigurasi server.
2. **Panel kontrol polling dalam aplikasi — dipilih owner.** Superadmin global melihat kesehatan, jeda/lanjut polling, dan mengubah batas request yang tervalidasi. Konfigurasi runtime disimpan di PostgreSQL; worker memeriksanya secara berkala. systemd tetap mengelola proses; secret provider tetap di environment server.
3. **Panel mengelola seluruh server.** Aplikasi menyimpan key provider dan menjalankan/restart systemd. Ditolak: memperluas hak aplikasi sampai ke proses OS dan menambah risiko kebocoran credential.

## Rancangan

### Halaman superadmin

Buat halaman `/admin/sync` yang hanya dapat digunakan oleh akun aktif dengan role `superadmin`, global scope, dan permission `sync.manage`. API selalu memeriksa hak ini; menyembunyikan tautan di UI bukan kontrol akses.

```text
Sinkronisasi NOSSA                         Status: dijeda
Worker: terhubung · heartbeat 12 detik lalu
Polling: open tiap 2 menit · closed tiap 5 menit (jadwal tetap)
Batas request: 20 per menit

[Lanjutkan polling]      [Atur batas request]

Terakhir berjalan
Open    sukses  10:14 WIB   3 halaman · 1.240 data diproses
Closed  parsial 10:12 WIB   2 halaman · 0 data diproses
```

Tampilkan status koneksi proses dari heartbeat, status polling dari konfigurasi tersimpan, siklus terakhir per stream, waktu keberhasilan, pages/fetched/inserted/updated/unchanged/rejected, dan error code yang sudah disanitasi. Jangan tampilkan incident, payload, URL koneksi, key, atau stack trace. Tegaskan bahwa sinkronisasi adalah best-effort dan status `succeeded` tidak menjamin snapshot provider lengkap.

### Konfigurasi

- `polling_enabled`: tombol jeda/lanjut. Nilai awal setelah migrasi `false`.
- `requests_per_minute`: angka bulat 1–50; nilai awal 20. Batas maksimum 50 tetap dipaksakan server-side dan di worker. Setiap request tetap melewati durable shared request gate.
- Jadwal open 2 menit dan closed 5 menit ditampilkan sebagai informasi saja; pengubahan interval tidak termasuk fitur ini.
- Resume memerlukan konfirmasi password superadmin. Pause tidak memerlukan password ulang, tetapi tetap memerlukan sesi valid dan perlindungan CSRF.
- Resume ditolak jika heartbeat worker tidak fresh; kontrol dari UI tidak boleh menyimpan polling aktif untuk proses yang sedang mati.

Tabel kontrol berisi baris singleton yang dimutasi atomik. Tabel status proses terpisah mencatat `worker_id`, heartbeat, dan versi konfigurasi terakhir yang dibaca. API dapat membaca/memperbarui konfigurasi; worker membaca konfigurasi dan memperbarui heartbeat. Hak DB harus dibatasi per kolom/operasi sesuai role produksi, tanpa memakai role importer.

### Batas deployment dan secret

- systemd tetap menjadi pengelola proses worker. Panel tidak mengirim perintah shell, restart service, atau menulis file environment.
- `QOSMIC_API_KEY`, `QOSMIC_BASE_URL`, dan `SYNC_DATABASE_URL` tetap hanya berada pada environment file worker di CT web. Key tidak dapat dibaca atau diubah dari API maupun UI.
- `SYNC_ENABLED` tetap menjadi gerbang deployment/operator. Jika gerbang ini false atau service tidak berjalan, tidak ada heartbeat baru. Panel hanya menyatakan worker tidak terhubung berdasarkan heartbeat stale; panel tidak menebak penyebabnya dan superadmin tidak dapat melewati gerbang tersebut.
- Saat database menyatakan polling dijeda, worker tetap hidup, memperbarui heartbeat, dan tidak memulai request provider baru. Request yang sedang berlangsung boleh selesai; setelah itu worker berhenti memulai siklus/request baru.
- Nilai konfigurasi diperiksa ulang sebelum admission request supaya perubahan batas laju berlaku tanpa restart service. Jika database kontrol tidak tersedia atau invalid, worker fail-closed: tidak memulai request baru.

### API, izin, dan audit

- `GET /api/admin/sync-control`: konfigurasi nonsecret, heartbeat, dan ringkasan run terbaru.
- `PATCH /api/admin/sync-control`: hanya menerima `pollingEnabled` dan/atau `requestsPerMinute`; validasi, recheck role/scope dalam transaksi, dan penolakan field ekstra.
- Tambahkan permission `sync.manage`, diberikan hanya kepada role superadmin.
- Perubahan konfigurasi dan audit event tersimpan dalam transaksi yang sama. Metadata audit hanya berisi perubahan enabled/rate sebelum dan sesudah, actor, request ID, dan waktu; tidak ada secret atau payload.
- Semua respons ber-cache `no-store`; mutasi memakai autentikasi cookie, CSRF, validasi Origin, dan verifikasi password untuk resume.

## Batas lingkup

- Tidak mengaktifkan worker produksi, tidak membuat role/grant di database VPS, dan tidak melakukan deploy.
- Tidak menyimpan secret di PostgreSQL, memperlihatkan payload ticket/quarantine, mengubah jadwal interval, menjalankan manual backfill/replay, atau mengelola systemd dari UI.
- Tidak mengklaim data NOSSA lengkap. Kelayakan produksi provider tetap menjadi gate operasional terpisah.

## Kriteria penerimaan

- Hanya superadmin global dapat membaca dan mengubah kontrol; user lain ditolak oleh API.
- Nilai awal polling nonaktif dan batas rate 20; nilai invalid, di atas 50, dan field lain ditolak.
- Pause mencegah request baru setelah request aktif selesai; resume melanjutkan berdasarkan jadwal yang sudah ada tanpa restart proses.
- Rate baru diterapkan pada admission request berikutnya dan tetap dihormati oleh gate durable.
- UI membedakan proses worker tidak terhubung, polling dijeda, polling berjalan, dan siklus stale/parsial/gagal.
- Setiap perubahan tercatat atomik di audit tanpa secret atau PII.
- Kehilangan/kerusakan konfigurasi DB membuat worker fail-closed.

## Keputusan yang sudah disetujui

Owner menyetujui pendekatan 2: panel superadmin mengendalikan polling di aplikasi; systemd tetap mengelola proses; key provider tidak masuk aplikasi. Default field, batas interval, format halaman, permission, skema heartbeat, re-autentikasi resume, dan perilaku fail-closed di atas adalah rincian rancangan yang diajukan untuk ditinjau sebelum rencana implementasi.
