# Getting Started — DOMPIS v3 local development

This guide describes the current repository, not the original greenfield bootstrap. The workspace, SvelteKit web app, Elysia API, Drizzle schema, local PostgreSQL database, authentication foundation, and organization/user-management foundation already exist. **Do not rerun scaffold commands, recreate the database, or apply candidate setup instructions from old handovers.** Current phase gates are in [Execution Readiness](Execution-Readiness.md).

## Requirements

- Bun version pinned by the repository's `package.json`/lockfile.
- Local PostgreSQL 18 database `dompis_v3`, registered in pgAdmin against the same local PostgreSQL cluster.
- Local environment values in ignored `.env`; never paste credentials into docs, logs, fixtures, or Git.

The local application database was previously configured for this project. If the PostgreSQL server is stopped, start the existing local service and check it with `pg_isready`. Do not drop/recreate `dompis_v3`; it is the persistent development database. Use `Database-Access.md` and `Database.md` before any schema/data operation.

## Install and configure

From the repository root:

```sh
bun install --frozen-lockfile
```

Configure the ignored `.env` with the local PostgreSQL connection, optional bounded `DATABASE_POOL_MAX` (default 4; allowed 1–64), and `APP_ORIGIN=http://localhost:5173`. Keep the default until representative load testing supports a different pool size. A local API may use an ephemeral ticket-cursor key; production must set a stable `TICKET_CURSOR_SECRET` shared by every API instance and retained across restarts. Generate a 64-character hex value once with `openssl rand -hex 32`. Ordinary app startup keeps `SYNC_ENABLED=false`; the worker is separate from login/UI development. For the owner-approved local sync run, `.env` may set `SYNC_ENABLED=true` with `QOSMIC_API_KEY`, `QOSMIC_BASE_URL`, and the dedicated `SYNC_DATABASE_URL`; start it from `apps/worker` with `bun --env-file=../../.env src/index.ts`. The local cap is 20 requests/minute; open polls use a 15-minute overlap and closed polls use a rolling 24-hour window. Runs remain provisional without checkpoints. Do not run this worker against production. The API validates the database and authentication origin at readiness. See [Security](Security.md) for cookie/origin requirements.

`TICKET_CURRENT_ROLLUPS=false` keeps the established count queries active. On a disposable API benchmark, set it to `true` after applying the existing rollup migrations, granting the API test role SELECT on both rollup tables, and rebuilding the rollup with the database owner. Overview and Rekap matrix can then use open rollups with raw closed-today rows for supported filters. An unready rollup or a filter outside the supported set uses raw counts. See [Phase 6 measurements](Phase-6-Performance-Security.md).

`TICKET_CURRENT_PREFIX=false` keeps the established List query. On a disposable API benchmark, `true` tries the existing priority indexes for the first page of the current population with supported filters. If the bounded query cannot supply the full requested page and cursor lookahead, the API uses the complete query. Later cursor pages use the complete query.

## Run the application

Open two terminals in the repository root.

Terminal 1 — API:

```sh
bun run dev:api
```

Terminal 2 — web app:

```sh
bun run dev:web
```

Open `http://localhost:5173`. The web development server proxies authentication, ticket, health, and admin API requests to the API process. If API port 3000 is occupied, set the same `API_PORT` for the API process and the web process so the proxy targets the correct port.

After a user with `tickets.read` signs in, the application opens `/ticket-management`. The API stays at `/tickets`; the separate page path prevents the Vite API proxy from intercepting the SvelteKit page.

The worker is not needed for login/UI development. Keep it disabled unless you are running the separately approved local sync process. Local readiness endpoints are `/health/live` and `/health/ready`; readiness requires a valid local database connection and `APP_ORIGIN`.

## Local login

There is no default user or password. If the local database has not yet been bootstrapped, the guarded command is:

```sh
bun run auth:bootstrap
```

Run it interactively only against the verified local `dompis_v3` target. It creates the initial superadmin only when its safety preconditions pass. It does not reset or replace an existing user. Do not run it against production or use application bootstrap as a migration tool.

The currently registered local `dompis_v3` database already has an active global Superadmin account with `tickets.read`; the account's existing password is not stored in this repository. A fresh database still requires the guarded bootstrap above. The Ticket Management page reads local PostgreSQL only and does not call NOSSA.

## Filter Status Date

Di **Ticket Management → Filter tambahan** dan **Semesta → Periode dan tanggal tiket**, isi **Status Date dari** dan **Status Date sampai**, lalu pilih **Terapkan filter**. Kedua tanggal dihitung sebagai hari kalender WIB. Jika Reported Date juga diisi, daftar hanya memuat tiket yang memenuhi kedua rentang. Semesta menggunakan Status Date pada ringkasan, daftar, dan ekspor. Halaman lanjutan dan ekspor memakai rentang yang sudah diterapkan.

## Useful verified commands

```sh
bun run typecheck
bun run build
bun run db:generate
bun run db:migrate
```

`db:migrate` changes the configured database schema. For the registered local target, inject `MIGRATION_DATABASE_URL` securely with the schema owner's connection for the migration process. The runtime `DATABASE_URL` uses `dompis_api` and does not have schema migration privileges. Verify the target and migration plan first. Run integration or browser suites against an explicitly disposable target using the documented guards.

## Continue engineering work

Read the latest [Handover](Handover.md), [Implementation Plan](Implementation-Plan.md), and [Execution Readiness](Execution-Readiness.md) before choosing a task. Phase 3B is complete for best-effort sync under ADR-089. Runs remain partial and do not advance coverage checkpoints. Phase 6 performance/security acceptance and Phase 7 cutover requirements still apply to production.

The local `AGENTS.md`, agent prompts, and skills are excluded from Git by repository policy. They are optional local agent instructions; this guide and the tracked product documentation are the shared project reference. The legacy project remains read-only evidence at `/Users/pakbreng/Projects/dompis_v2`.

## Superadmin exact-incident queue
The `/admin/nossa-ingestion` page requires an active global superadmin with `sync.manage`. Apply the reviewed Drizzle migration `0018_superadmin_bulk_nossa_ingestion.sql` before deploying the API and worker revisions that use the queue. The existing worker must be deployed and enabled; manual requests remain queued while global polling is paused and scheduled open/closed polls keep priority. Manual mode performs exact incident refreshes in batches of up to 200. CSV import uses the same lookup pipeline through a separate job on this page. Do not enable production use until migration grants, worker role privileges, pause/rate behavior and retention are reviewed for the target deployment.

Migration `0044_nossa_incident_focus_mode.sql` adds the temporary **Fokus tarik incident** control to Sinkronisasi NOSSA. Apply it before deploying the API, worker and web revisions that expose the control. While active, it gives the manual queue every healthy background turn, up to 10 background requests per minute while Focus is active; it does not change the configured shared limit. Polling Open/Closed stays first. The mode auto-expires after its selected 15/30/60/120-minute window. Confirm `sync_control` column privileges, worker/API health, active queue order and polling latency before using it on a large batch.

### Impor CSV incident NOSSA

Migrasi `0054_nossa_incident_csv_import.sql` harus terpasang sebelum API dan worker versi ini berjalan. Terapkan migrasi dengan akun migrator, lalu rilis API, worker dan web dengan `NOSSA_INCIDENT_CSV_ENABLED=false`. Verifikasi login, tarik manual, serta polling Open dan Closed. Aktifkan flag di API dan worker hanya untuk canary yang disetujui. Set `NOSSA_INCIDENT_CSV_MAX_ROWS=1000` di API agar batas unggahan baru sesuai canary. Batas platform 200.000 incident, diproses dalam batch anak maksimal 200.

Gunakan kolom `incident` dalam CSV UTF-8. Tinjau file, unggah ID valid, lalu pilih **Mulai**. Jika unggahan terputus, buka unggahan yang sama dan pilih kembali file asli. Operasi CSV mengikuti kapasitas polling rutin dan menunggu selama fokus manual aktif. Satu job CSV dapat berstatus aktif secara global, termasuk saat dijeda. Bila job berstatus dibatalkan, hasil yang sudah terkonfirmasi bisa diunduh bersama daftar yang belum diproses.

Setelah migrasi `0056_nossa_incident_csv_focus.sql` diterapkan dan API, worker, serta web diperbarui, buka **Sinkronisasi → Tarik Incident → Mode fokus → Impor CSV**. Fokus tersedia bagi superadmin pemilik job CSV yang sudah dimulai. Pilih 2, 4, 8, atau 24 jam dan konfirmasi dengan password. Satu mode fokus berlaku pada satu waktu. Beralih ke fokus CSV menggantikan fokus manual. Polling Open dan Closed tetap diprioritaskan. Fokus CSV memakai batas background reguler dan memberi giliran kepada antrean lain. Fokus berakhir saat durasi habis, job selesai, dijeda, atau dibatalkan. Menghentikan fokus dari Sinkronisasi mengembalikan job ke rotasi biasa.

Hasil job CSV disimpan terpisah dari antrean manual. File mentah tidak disimpan. Retensi metadata CSV belum diotomatisasi. Saat canary, pantau pertumbuhan metadata dan tetapkan retensi sebelum menaikkan batas. Muat status untuk memantau alasan tunggu. Untuk menghentikan CSV, pilih **Jeda** atau **Batalkan**. Jika diperlukan, nonaktifkan flag dan restart API serta worker versi ini sesuai prosedur deployment. Sebelum rollback ke versi sebelum migrasi 0054, batalkan job dan tunggu batch anak aktif selesai diarsipkan oleh worker versi ini. Simpan tabel metadata dan tiket yang sudah diperbarui.

[Rencana, simulasi, dan pemeriksaan rollout](superpowers/plans/2026-12-27-impor-csv-incident-nossa.md)

## Pilot Pengawalan IOFN

IOFN menggunakan migrasi `0062_iofn_targets` dan `0063_iofn_daily_snapshots`. Terapkan migrasi dengan akun migrasi sebelum memperbarui API, web, dan worker. API memuat `PENGAWALAN_IOFN_ENABLED=true`. Untuk mengaktifkan snapshot tren, setel flag yang sama pada worker NOSSA yang berjalan memakai role `dompis_worker`. Mulai ulang melalui pengelola layanan yang sedang dipakai.

Worker mengambil pembanding pada menit terakhir WIB untuk bulan berjalan dan bulan sebelumnya. Tren mulai tersedia setelah snapshot pertama dan pergantian tanggal WIB. Bulan lain, hari yang terlewat, dan perbandingan tanpa tiket yang dinilai tetap tampil —. Jika role dibuat sesudah migrasi, terapkan grant IOFN dari provisioning yang sesuai dengan lingkungan. Database menyimpan dua slot berputar per bulan laporan dan wilayah untuk membatasi ruang penyimpanan snapshot.

Buka **Pengawalan → IOFN** untuk melihat rincian PI 12–16 per Branch. Pilihan **Tampilkan per** dapat beralih ke Area, Region, Service Area, Workzone, atau **Ringkasan saja**. Klik nama wilayah untuk mempersempit laporan dan pilih **Semua wilayah** untuk kembali ke rincian Branch dalam cakupan akun. Topik yang diterbitkan tersedia di **Pengawalan → Event**. Akun Superadmin dengan scope global dapat membuka **Kelola Pengawalan → Target PI IOFN** untuk mengatur bulan efektif dan menerbitkan revisi. Panel riwayat menyediakan sumber untuk menyalin target lama ke draf.

Untuk menarik kembali pilot, ubah `PENGAWALAN_IOFN_ENABLED=false` dan muat ulang API. Konfigurasi dan histori yang tersimpan dapat digunakan saat pilot diaktifkan kembali. Migrasi menambahkan tabel konfigurasi IOFN.
