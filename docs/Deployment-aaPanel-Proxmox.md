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

Status repo saat panduan ini ditulis: implementasi Ticket Management lokal tersedia, tetapi Phase 7 cutover belum disetujui atau dijalankan. Beberapa kebutuhan produksi masih terbuka:

- Belum ada snapshot produksi NOSSA/legacy yang disetujui dan direkonsiliasi dengan target.
- Migrasi historis memerlukan kunci arsip yang dapat dipulihkan, kapasitas disk yang dibuktikan, uji restore, dan rekonsiliasi data/laporan.
- Worker NOSSA lokal bersifat best-effort dan dokumentasi melarang menjalankannya ke produksi saat ini; kelengkapan provider belum terbukti.
- Belum ada prosedur bootstrap superadmin produksi. `bun run auth:bootstrap` sengaja menolak target produksi.
- Script provisioning role yang ada ditujukan untuk database lokal; jangan jalankan terhadap database server.

Karena itu, langkah di bawah membantu menyiapkan jaringan dan deployment untuk preflight/staging. **Jangan lakukan cutover, migrasi schema/data, aktifkan worker produksi, atau umumkan tabel ticket siap sampai gate Phase 7 dan prosedur akun awal diselesaikan.** Deploy aplikasi saja tidak mengisi tabel ticket.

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

Gunakan user Linux khusus, misalnya `dompis`, untuk menjalankan aplikasi. Pasang Bun versi repo, `1.4.5`, pada user tersebut. Bun menyediakan panduan instalasi Linux dan service `systemd`; gunakan path Bun absolut pada service. [Panduan systemd Bun](https://github.com/oven-sh/bun/blob/main/docs/guides/ecosystem/systemd.mdx)

Tempatkan checkout release di direktori seperti `/srv/dompis-v3`, lalu sebagai user deploy:

```bash
cd /srv/dompis-v3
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
```

Gunakan password acak dari password manager/secret manager. Jangan menambahkan `MIGRATION_DATABASE_URL`, kredensial pgAdmin, atau `QOSMIC_API_KEY` ke service API. `DATABASE_POOL_MAX=4` mempertahankan default konservatif; kapasitas produksi perlu diukur pada VPS.

### Service API systemd

Setelah migrasi dan role produksi mendapat persetujuan, service API dapat mengikuti pola ini. Sesuaikan path Bun dan direktori checkout:

```ini
[Unit]
Description=DOMPIS V3 API
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=dompis
Group=dompis
WorkingDirectory=/srv/dompis-v3
EnvironmentFile=/etc/dompis/dompis-api.env
ExecStart=/usr/local/bin/bun /srv/dompis-v3/apps/api/dist/index.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=read-only

[Install]
WantedBy=multi-user.target
```

Simpan sebagai `/etc/systemd/system/dompis-api.service`, pastikan `/usr/local/bin/bun` adalah executable Bun `1.4.5` yang sudah dipasang untuk service, lalu setelah environment dan target database diverifikasi:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now dompis-api
sudo systemctl status dompis-api
```

API mendengarkan hanya di loopback container web. Jangan bind API ke `0.0.0.0` bila Nginx berada di container yang sama.

## 5. Atur website dan proxy aaPanel

Tambahkan website `dops.telkomakses-area3.id` di aaPanel dan aktifkan HTTPS. Pertahankan port listener yang digunakan aaPanel/container; `9020` adalah alamat web yang Anda berikan, tetapi pengguna sebaiknya memakai URL domain HTTPS tanpa port jika reverse proxy/firewall Anda menyediakan port 443.

Set document root website ke `/srv/dompis-v3/apps/web/build`. Di konfigurasi Nginx website aaPanel, tambahkan lokasi API berikut di dalam `server` block yang sudah dibuat aaPanel. Jangan membuat `server` block kedua dengan port yang sama.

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

location ~ ^/(auth|tickets|health)(/|$) {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 60s;
}

location / {
    try_files $uri $uri/ /200.html;
}
```

Urutan ini menjaga `/api/...` dan `/tickets` dari fallback frontend. Endpoint events memakai SSE, jadi proxy buffering harus mati. Setelah mengubah konfigurasi, gunakan tombol Test/Reload Nginx aaPanel dan pastikan syntax valid. Dokumentasi aaPanel mencakup pengelolaan website dan reverse proxy: [Website](https://www.aapanel.com/docs/SubaaPanel/Website.html), [Proxy Project](https://www.aapanel.com/docs/Function/proxy.html).

## 6. Migrations, akun awal, dan pengisian ticket

Jangan lanjutkan langkah ini di produksi sampai semua gate di bagian awal ditutup.

- **Schema:** jalankan migrasi hanya dengan prosedur produksi yang menunjuk tepat ke `dompis_v3`, memakai akun migrator terpisah dan backup yang sudah diuji restore. Akun migrator tidak boleh tersedia pada service API/worker.
- **Akun superadmin pertama:** `bun run auth:bootstrap` menolak `NODE_ENV=production`. Jangan menghapus guard, memasukkan hash password manual, atau memakai akun demo. Buat dan review prosedur bootstrap produksi yang diaudit sebelum login pertama.
- **Ticket historis:** tidak otomatis tersalin saat deploy. Migrasi memerlukan snapshot sumber produksi yang disetujui, archive recovery key, kapasitas, restore rehearsal, serta rekonsiliasi.
- **Sinkronisasi berjalan:** jangan set `SYNC_ENABLED=true` pada VPS saat ini. Worker lokal belum disetujui untuk produksi dan belum membuktikan kelengkapan data provider. Aktivasi memerlukan review reliability, batas request, role worker khusus, monitoring, dan persetujuan operasional.

Jika database kosong dan proses migrasi/sync belum dijalankan, Ticket Management tidak akan menampilkan data ticket. Lihat gate terkini sebelum cutover di [Execution Readiness](Execution-Readiness.md) dan [Migration Validation](Migration-Validation.md).

## 7. Pemeriksaan setelah preflight deployment

Pemeriksaan ini membuktikan proses dan routing, bukan kelengkapan atau kebenaran data:

```bash
sudo systemctl status dompis-api
sudo journalctl -u dompis-api -n 100 --no-pager
curl -fsS http://127.0.0.1:3000/health/live
curl -fsS https://dops.telkomakses-area3.id/health/ready
```

`/health/ready` harus mengembalikan `{"status":"ready"}` setelah database dan `APP_ORIGIN` valid. Lalu buka domain HTTPS, login melalui akun bootstrap resmi, dan periksa browser Network bahwa request `/auth`, `/tickets`, dan `/api/tickets/events` memakai origin HTTPS domain yang sama. `health/live` saja tidak membuktikan database siap.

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
