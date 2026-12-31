# Panduan Deploy DOMPIS V3 di Proxmox dan aaPanel

Panduan ini memakai alamat yang diberikan pemilik server pada 2026-12-10. Ganti placeholder password, IP publik, dan nama database sesuai hasil provisioning. Jangan simpan kredensial di Git atau kirim melalui chat.

## Topologi server

| Komponen | Host/IP | Port | Fungsi |
|---|---|---:|---|
| Container database | `pga-dompis.telkomakses-area3.id` / `192.168.88.7` | `5432/TCP` | PostgreSQL |
| pgAdmin | `pga-dompis.telkomakses-area3.id` / `192.168.88.7` | `8080/HTTP` | Panel administrasi database |
| Container web | `dops.telkomakses-area3.id` / `192.168.88.4` | `9020/HTTP` | Website aaPanel/aplikasi |
| API DOMPIS | `127.0.0.1` di container web | `3000/TCP` | API Bun di belakang Nginx |

Port `8080` adalah pgAdmin. Aplikasi harus memakai PostgreSQL di `192.168.88.7:5432`, bukan URL HTTP pgAdmin. Alamat `192.168.88.x` adalah jaringan privat; akses dari luar jaringan perlu routing/NAT/VPN dan DNS yang sesuai.

## Gerbang kesiapan sebelum produksi

Status produksi diperbarui 2026-12-11 berdasarkan pemeriksaan pemilik di CT PostgreSQL: migrasi satu kali berhasil, dengan `tickets=2,516,815`, `ticket_legacy_archive=2,516,857`, terdiri dari `2,516,815 imported` dan `42 quarantined`; run berstatus `succeeded`. Ini membuktikan data sudah masuk, tetapi belum membuktikan seluruh klasifikasi/laporan telah disetujui untuk keputusan bisnis.

Worker NOSSA tetap best-effort dengan cakupan provider yang belum terbukti lengkap. Jangan aktifkan worker produksi sebelum review reliability, role worker terpisah, monitoring, dan persetujuan operasional. Prosedur bootstrap superadmin produksi serta review paritas klasifikasi/laporan juga masih harus diselesaikan. Script provisioning role yang ada ditujukan untuk database lokal; jangan jalankan terhadap database server.

Konfigurasi di repo ini menyiapkan service API dan unit worker terpisah. Unit worker sengaja tidak diaktifkan. Deploy aplikasi tidak mengubah atau mengulang impor historis.

Rujukan status: [Execution Readiness](Execution-Readiness.md), [Migration Validation](Migration-Validation.md), [Getting Started](Getting-Started.md), dan [Security](Security.md).

## 1. Siapkan jaringan Proxmox

1. Pastikan container web (`192.168.88.4`) dapat merutekan ke container database (`192.168.88.7`).
2. Batasi inbound PostgreSQL: izinkan hanya `192.168.88.4` menuju `192.168.88.7:5432/TCP`.
3. Jangan expose port `5432` ke internet. Batasi pgAdmin port `8080` ke jaringan admin/VPN.
4. Batasi SSH dan panel aaPanel ke jaringan admin/VPN. Untuk pengguna, arahkan domain ke HTTPS melalui Nginx/aaPanel pada port publik yang memang tersedia.
5. Pastikan nama domain menyelesaikan ke alamat yang benar dari jaringan tempat pengguna mengaksesnya. IP privat tidak dapat dirutekan langsung dari internet.

## 2. Siapkan PostgreSQL untuk koneksi dari web container

Di container database, konfigurasi saat ini telah diverifikasi:

```text
port = 5432
listen_addresses = localhost,192.168.88.7
```

Nilai tersebut memungkinkan PostgreSQL menerima koneksi pada alamat privatnya. Periksa file aturan akses dan versi server:

```bash
sudo -u postgres psql -tAc "SHOW hba_file;"
sudo -u postgres psql -tAc "SHOW server_version;"
sudo -u postgres psql -tAc "SHOW port;"
```

DBA perlu membuat database dan role terpisah sesuai [Database Access](Database-Access.md): runtime API tidak boleh superuser atau pemilik schema; migrator harus terpisah dan hanya dipakai untuk migrasi yang sudah disetujui. Tambahkan aturan `pg_hba.conf` yang membatasi database/user aplikasi ke sumber `192.168.88.4/32` dengan `scram-sha-256`, lalu reload PostgreSQL. Jangan memakai aturan `0.0.0.0/0`.

Script [provision-local-database-roles.sql](../scripts/provision-local-database-roles.sql) adalah khusus target lokal dan **bukan** script provisioning VPS. Jangan menjalankan `db:migrate` terhadap database produksi sebelum ada backup teruji, target identity check, dan persetujuan runbook migrasi.

## 3. Uji jaringan dari web container

Masuk ke container web lalu jalankan:

```bash
nc -vz 192.168.88.7 5432
```

Jika `nc` belum terpasang, gunakan `psql` dari host web setelah DBA menyediakan akun uji terbatas:

```bash
psql "host=192.168.88.7 port=5432 dbname=dompis_v3 user=dompis_api sslmode=prefer" -c "select current_database(), current_user, inet_server_addr(), inet_server_port();"
```

Masukkan password pada prompt, bukan di command line. Hasil koneksi harus menunjukkan database dan role yang benar. Jika gagal, periksa firewall Proxmox/OS, `pg_hba.conf`, alamat listen, dan routing sebelum lanjut.

## 4. Siapkan container web

Pada CT web, proses API yang diamati berjalan sebagai `www` dengan Bun di `/usr/local/bin/bun`, checkout `/www/wwwroot/dompis-v3`, dan environment `/etc/dompis/dompis-api.env`. Unit yang disiapkan di [dompis-api.service](../ops/systemd/dompis-api.service) mencerminkan nilai tersebut. Pastikan versi Bun tetap `1.4.5` dan path binary sesuai sebelum memasangnya. [Panduan systemd Bun](https://github.com/oven-sh/bun/blob/main/docs/guides/ecosystem/systemd.mdx)

Gunakan checkout release `/www/wwwroot/dompis-v3`, lalu sebagai user deploy:

```bash
cd /www/wwwroot/dompis-v3
bun install --frozen-lockfile
bun run build
```

Perintah build menghasilkan API bundle di `apps/api/dist/index.js` dan static site di `apps/web/build`. Pastikan file `apps/web/build/200.html` ada sebelum memasang Nginx document root.

Jangan salin `.env.example` sebagai file produksi. Buat file environment API di luar repo, misalnya `/etc/dompis/dompis-api.env`, dengan owner/group dan mode yang membatasi baca ke service. Nilai minimum:

```env
NODE_ENV=production
DATABASE_URL=postgresql://dompis_api:PASSWORD@192.168.88.7:5432/dompis_v3
APP_ORIGIN=https://dops.telkomakses-area3.id
API_HOST=127.0.0.1
API_PORT=3000
DATABASE_POOL_MAX=4
SEMESTA_EXPORT_DIR=/var/lib/dompis/semesta-exports
# TICKET_CURSOR_SECRET=<stable 64-character hex value from openssl rand -hex 32>
# TELEGRAM_BOT_TOKEN=<token bot DOMPIS; secret, hanya dibaca proses API>
```

Gunakan password acak dari password manager/secret manager. Jangan menambahkan `MIGRATION_DATABASE_URL`, kredensial pgAdmin, atau `QOSMIC_API_KEY` ke service API. `TELEGRAM_BOT_TOKEN` memakai token bot DOMPIS yang telah ada; jangan menaruhnya pada UI, database, Git, atau log. Chat ID dan ambang alert disimpan dan dikelola oleh superadmin di Admin → Sinkronisasi. Jika bot V2 memakai token yang sama, endpoint V3 hanya mengirim `sendMessage` dan tidak mengambil updates. `DATABASE_POOL_MAX=4` mempertahankan default konservatif; kapasitas produksi perlu diukur pada VPS.

Migration `0031_fuzzy_khan.sql` menambahkan konfigurasi/state watchdog dan grant kolom gate minimum yang diperlukan untuk monitoring serta pemulihan 401 dari UI. Terapkan dengan migrator hanya sesudah backup dan identity check database sesuai prosedur migrasi. Setelah build/deploy dan restart API, buka Admin → Sinkronisasi, isi Chat ID, tentukan ambang, uji pesan, lalu aktifkan alert. Worker tidak memerlukan token Telegram dan tidak perlu runtime tambahan.

`TICKET_CURSOR_SECRET` wajib di production. Buat sekali dengan `openssl rand -hex 32`, simpan di secret manager atau file environment API dengan mode terbatas, lalu gunakan nilai yang sama untuk semua instance API. Pertahankan nilainya saat restart dan deploy; menggantinya membatalkan cursor halaman yang sedang aktif. Readiness mengembalikan `ticket_cursor_secret_not_configured` atau `ticket_cursor_secret_invalid` jika key belum disetel dengan benar.

Semesta menulis file sementara di direktori private bersama API dan worker. Sebelum memasang unit baru, buat direktori itu sebagai `www:www` dengan mode `700`; worker memakai `SEMESTA_EXPORT_DIR` yang sama. API hanya membaca file. Job dan file dibersihkan setelah 24 jam. Pantau ruang disk CT web; kebutuhan disk mengikuti jumlah unduhan yang sedang dibuat dan ukuran hasilnya.

### Service API systemd

Unit API yang disiapkan di repo dapat dipasang setelah proses API saat ini diketahui dan dihentikan dengan benar. Jangan menjalankan unit baru bersamaan dengan PID Bun yang sudah ada karena keduanya akan berebut port 3000. Periksa dahulu pemilik PID dan cgroup/service yang mengelolanya; unit ini memakai user `www` dan path produksi yang sudah dilaporkan:

Salin file unit ke `/etc/systemd/system/dompis-api.service`, lalu:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now dompis-api
sudo systemctl status dompis-api
```

API mendengarkan hanya di loopback container web. Jangan bind API ke `0.0.0.0` bila Nginx berada di container yang sama.

## 5. Atur website dan proxy aaPanel

Tambahkan website `dops.telkomakses-area3.id` di aaPanel dan aktifkan HTTPS. Pertahankan port listener yang digunakan aaPanel/container; `9020` adalah alamat web yang Anda berikan, tetapi pengguna sebaiknya memakai URL domain HTTPS tanpa port jika reverse proxy/firewall Anda menyediakan port 443.

Set document root website ke `/www/wwwroot/dompis-v3/apps/web/build`. Di konfigurasi Nginx website aaPanel, tambahkan lokasi API berikut di dalam `server` block yang sudah dibuat aaPanel. Jangan membuat `server` block kedua dengan port yang sama.

Di level `server`, tambahkan `absolute_redirect off;`. Origin aplikasi menerima HTTP pada port 9020; saat Nginx membuat redirect direktori seperti `/reports` → `/reports/`, redirect relatif menjaga browser pada HTTPS publik dan tidak membocorkan alamat origin.

```nginx
location = /api/tickets/events {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
}

location ^~ /api/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_read_timeout 3600s;
}

# SPA route root; exact matches must win over the /reports/ API prefix.
location = /reports {
    rewrite ^ /200.html last;
}

location = /reports/ {
    rewrite ^ /200.html last;
}

location ~ ^/(auth|tickets|reports|health)(/|$) {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 60s;
}

location / {
    try_files $uri /200.html;
}
```

Exact `/reports` dan `/reports/` diarahkan internal ke shell SPA; tanpa exact match, request `/reports/` jatuh ke prefix proxy `^~ /reports/` dan API membalas `not_found`. Request API seperti `/reports/rekap-workorder` tetap diproxy ke API. `absolute_redirect off;` menjaga redirect direktori lain tetap relatif karena origin memakai HTTP port 9020. Endpoint events memakai SSE, jadi proxy buffering harus mati. Setelah mengubah konfigurasi, gunakan tombol Test/Reload Nginx aaPanel dan pastikan syntax valid. Dokumentasi aaPanel mencakup pengelolaan website dan reverse proxy: [Website](https://www.aapanel.com/docs/SubaaPanel/Website.html), [Proxy Project](https://www.aapanel.com/docs/Function/proxy.html).

## 6. Role database, akun awal, dan worker

- **Schema:** migrasi historis sudah selesai; jangan jalankan ulang importer. Untuk perubahan schema berikutnya, gunakan prosedur produksi yang menunjuk tepat ke `dompis_v3`, memakai akun migrator terpisah dan backup yang sudah diuji restore. Akun migrator tidak boleh tersedia pada service API/worker.
- **Organization Management:** sebelum mengaktifkan aksi nonaktif dan hapus permanen, terapkan migration `0029_organization_admin_mutations.sql` dengan prosedur migrasi produksi. Migration ini memberi `dompis_api` UPDATE hanya untuk kolom `active`/`updated_at` dan DELETE pada master hierarki; endpoint tetap menegakkan autentikasi superadmin, password reauth, dependency checks, audit dan FK. Setelah migration, verifikasi `has_column_privilege`/`has_table_privilege`, lalu deploy/restart API dan web dari rilis yang sama. Jangan menjalankan provisioning role lokal pada VPS.
- **Semesta export:** rilis ini mencakup migration `0020_jazzy_imperial_guard.sql` sampai `0024_yellow_captain_midlands.sql`; semua sudah diterapkan ke database lokal, belum ke produksi. Jalankan hanya melalui prosedur migrasi produksi dengan role migrator setelah backup terbaru diverifikasi. Pastikan grant API (SELECT/INSERT antrean) dan worker (SELECT/UPDATE antrean, kolom minimum permission/scope/hierarki, serta `tickets.source_payload`) sesuai migration. `dompis_api` harus tetap tidak dapat membaca `source_payload`.
- **Direktori export:** API dan worker harus berjalan sebagai user/group `www` yang sama. Buat `/var/lib/dompis/semesta-exports` dimiliki `www:www`, mode `700`; atur `SEMESTA_EXPORT_DIR` di kedua environment. Worker memerlukan URL database role `dompis_worker` (`SEMESTA_EXPORT_DATABASE_URL`, atau `SYNC_DATABASE_URL` yang sudah ada) dan grant baca tiket, permission, scope, hierarki, serta antrean. Service worker punya izin tulis direktori; API hanya baca.
- **Kontrol worker:** migration `0017_superadmin_sync_control.sql` membuat kontrol polling dengan default `polling_enabled=false` dan rate 20, serta permission `sync.manage`. Migration memberi grant kontrol minimum ke role `dompis_api`/`dompis_worker` bila role sudah ada saat migrasi, termasuk SELECT terbatas pada kolom ringkasan `sync_runs` untuk monitor API; verifikasi grant setelah migrasi. Jangan memakai role importer untuk salah satu service.
- **Akun superadmin pertama:** `bun run auth:bootstrap` menolak `NODE_ENV=production`. Jangan menghapus guard, memasukkan hash password manual, atau memakai akun demo. Buat dan review prosedur bootstrap produksi yang diaudit sebelum login pertama.
- **Ticket historis:** sudah dimuat satu kali. Runbook dan hasil verifikasi dicatat di handover; jangan mengulang `--apply` untuk manifest yang sudah sukses.
- **Worker:** unit [dompis-worker.service](../ops/systemd/dompis-worker.service) memproses ekspor Semesta walau polling NOSSA tidak aktif, selama `SEMESTA_EXPORT_DIR` dan `SEMESTA_EXPORT_DATABASE_URL` tersedia. Ekspor payload penuh hanya tersedia bagi global superadmin dengan `sync.manage`; arsip membawa data sensitif dan kedaluwarsa setelah 24 jam. Jangan set `SYNC_ENABLED=true` kecuali rollout sync NOSSA telah disetujui; ekspor tidak memakai API key atau rate gate NOSSA. Jangan memakai kredensial importer (`dompis_legacy_writer`/`dompis_legacy_control`) sebagai role worker.

### Panel kontrol sinkronisasi

Migration `0017_superadmin_sync_control.sql` menambahkan dua tabel kontrol/heartbeat dan permission `sync.manage`. Nilai awal polling adalah **jeda** dengan batas 20 request/menit. Migration memberikan grant minimal hanya bila role `dompis_api` atau `dompis_worker` sudah ada; bila role worker belum ada ketika migration dijalankan, grant worker harus dimasukkan ke prosedur provisioning role tersendiri. Jangan menggunakan akun migrasi/import sebagai runtime.

Sesudah rilis aplikasi yang memuat migration ini dipasang dan migrasinya diterapkan memakai prosedur migration produksi, login menggunakan superadmin aktif bercakupan global lalu buka `/admin/sync`. Pastikan proses worker belum diaktifkan sebelum seluruh gate rollout disetujui. Saat worker nanti disetujui dan aktif, halaman menampilkan heartbeat dan run terbaru, lalu superadmin dapat mengatur batas 1–50 request/menit atau melanjutkan polling. Resume meminta password saat ini dan hanya berhasil jika heartbeat worker berumur paling lama 45 detik. Pause mencegah admission request NOSSA berikutnya; request yang sudah berjalan boleh selesai.

Halaman ini hanya mengendalikan polling di database. Ia tidak menyalakan/mematikan unit systemd, mengubah `SYNC_ENABLED`, ataupun membaca/mengubah API key. Jika worker offline, statusnya ditampilkan terputus dan resume ditolak. Rahasia tetap dikelola operator pada environment service worker.

Ticket Management seharusnya membaca baseline historis yang telah dimuat setelah API memakai role dengan grant yang sesuai. Lihat [Execution Readiness](Execution-Readiness.md) dan [Migration Validation](Migration-Validation.md) untuk batasan kualitas data yang masih terbuka.

## 7. Pemeriksaan setelah preflight deployment

Pemeriksaan ini membuktikan proses dan routing, bukan kelengkapan atau kebenaran data:

```bash
sudo systemctl status dompis-api
sudo journalctl -u dompis-api -n 100 --no-pager
curl -fsS http://127.0.0.1:3000/health/live
curl -fsS https://dops.telkomakses-area3.id/health/ready
```

`/health/ready` harus mengembalikan `{"status":"ready"}` setelah database, `APP_ORIGIN`, dan `TICKET_CURSOR_SECRET` valid. Lalu buka domain HTTPS, login melalui akun bootstrap resmi, dan periksa browser Network bahwa request `/auth`, `/tickets`, dan `/api/tickets/events` memakai origin HTTPS domain yang sama. `health/live` saja tidak membuktikan database siap.

HTTP 503 dengan `database_schema_unavailable` berarti role API belum dapat membaca view `nossa_cnop_ticket_facts` atau tabel `nossa_recovery_retries`. Periksa jurnal `0059` dan `0060` serta grant SELECT untuk role API sebelum melanjutkan deploy.

Pantau `journalctl -u dompis-api` dan log Nginx aaPanel. Log aplikasi menyimpan request ID dan metadata error yang disanitasi; jangan aktifkan logging body request atau payload ticket.

## Checklist sebelum diumumkan live

- [ ] DNS, TLS, akses admin, dan firewall telah diverifikasi.
- [ ] Hanya container web (`192.168.88.4`) dapat mengakses PostgreSQL `192.168.88.7:5432`.
- [ ] Backup dan uji restore database produksi berhasil.
- [ ] Role API, migrator, worker, dan backup mengikuti least privilege.
- [ ] Migration/cutover lolos rekonsiliasi dan rollback rehearsal.
- [ ] Prosedur bootstrap superadmin produksi telah direview dan diuji.
- [ ] Worker, bila akan dipakai, mendapat persetujuan produksi dan monitoring.
- [ ] Cohort/performa, alert, serta rencana rollback sesuai gate Phase 6/7.
- [ ] Handover dan keputusan owner/DBA/security mencatat bukti cutover.

Jangan tandai deployment sebagai production-ready hanya karena frontend bisa dibuka atau `/health/live` mengembalikan sukses.

## Pemeriksaan operasional Sinkronisasi NOSSA

Di host aplikasi, gunakan systemd sebagai pengelola proses API dan worker. Sebelum memindahkan proses dari aaPanel, jadwalkan waktu pemeliharaan dan hentikan entri API atau worker di aaPanel sesuai prosedur host. Pertahankan konfigurasi situs dan proxy Nginx. Setelah kedua unit systemd aktif, jalankan dari checkout deploy:

```sh
sudo bash ops/check-sync-host.sh
```

Pemeriksaan gagal jika proses cocok lebih dari satu, PID berbeda dari MainPID unit, atau listener API dimiliki proses lain. Set `DOMPIS_APP_ROOT` dan `DOMPIS_API_PORT` untuk instalasi dengan path atau port berbeda. Halaman admin menampilkan heartbeat. Pemeriksaan asal proses tetap dilakukan di host.

Siapkan monitor pada host terpisah dengan akses ke HTTPS publik. Jadwalkan pemeriksaan berikut setiap menit. Atur peringatan setelah tiga pemeriksaan berturut-turut gagal, dan notifikasi saat pemeriksaan berhasil kembali. Gunakan kanal notifikasi layanan monitor.

```sh
bash ops/check-public-health.sh https://dops.telkomakses-area3.id
```

Skrip memeriksa halaman HTML frontend, respons API hidup, dan respons API siap. Exit 0 berarti ketiganya sesuai. Exit 1 berarti setidaknya satu gagal. Status eksekusi disimpan di layanan monitor, sedangkan halaman Sinkronisasi menyediakan panduan pemasangannya. Di staging, verifikasi kegagalan proxy, API dan database secara terpisah, lalu konfirmasi alert pulih.

Untuk 401, pastikan environment proses worker sudah benar, buka gate dari Admin → Sinkronisasi, lalu lanjutkan polling bila dijeda. Tunggu hasil polling open dan closed setelah waktu pemulihan. Jika 401 terulang, catat jam dan stream untuk penelusuran provider. Verifikasi dua stream membuktikan polling kembali diterima, sementara catatan cakupan menjelaskan apakah seluruh data berhasil dipindai.
