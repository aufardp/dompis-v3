# Full Open Inventory Recovery Implementation Plan

> **Untuk pelaksana:** gunakan skill executing-plans setelah pemilik menyetujui dokumen ini. Urutan tugas menggunakan kotak centang.

**Tujuan:** mencari dan menyimpan observasi historis NOSSA yang valid, termasuk incident yang belum ada di DOMPIS, dengan recovery yang bisa dilanjutkan.

**Arsitektur:** satu jalur latar di scheduler existing. State job/window terpisah, writer dan gate bersama. [Desain dan state machine](05-Proposed-Architecture.md).

**Stack:** Bun, strict TypeScript, PostgreSQL 18, Drizzle, Elysia, SvelteKit, systemd.

**Spesifikasi:** [Batas provider](03-Upstream-Contract-Analysis.md), [proteksi DB](07-Database-Protection-Strategy.md), [tes](08-Testing-Report.md), [rollout](10-Deployment-and-Rollback.md).

## Batas global dan fokus review

Flag default off pada API dan worker. Satu instance scheduler, pool 2, satu logical request per giliran, tanpa sumber tiket paralel. Tidak ada produksi sampai izin baru. Pastikan path flag off tidak menambah query scheduler, page shift tidak mengklaim coverage, crash sebelum/sesudah commit tidak menggandakan event, auth pause tidak membuat status selesai, dan debit recovery masuk plafon latar bersama. Klaim tanpa tenaga kerja yang lease-nya sudah habis harus tidak dapat commit.

## 1. Kontrak, migrasi, keamanan

Status implementasi parsial untuk butir yang masih memerlukan integrasi lebih luas, verifikasi browser, atau pilot. Matriks bukti ada di [laporan pengujian](08-Testing-Report.md).

- [x] Buat `packages/contracts/src/nossa-full-open-recovery.ts` dan export melalui index. Tipe `FullOpenRecoveryProfile` (`safe`, `balanced`, `accelerated`), `FullOpenRecoveryStatus` sesuai diagram, kode wait/retry, query keyset dan DTO aggregate. Pastikan range WIB eksklusif, limit, dan profil capability divalidasi server.
- [x] Tambahkan dua tabel `nossa_full_open_recovery_jobs` dan `nossa_full_open_recovery_windows` di `packages/db/src/schema.ts`. Migration additive berikutnya (0047), snapshot/journal konsisten. Tambahkan origin `full_open_recovery` pada union run, constraint, mapping label/audit. Jika perlu mengganti check constraint tabel run, pasang constraint baru `NOT VALID` dalam migrasi atomik, validasi terjadwal setelah sizing. Operasi untuk row baru tetap enforce. Sediakan flag readiness yang mensyaratkan grants dan timeout hanya pada lane tersebut.
- [ ] Uji role API vs worker dan indeks awal dengan disposable PG18. Session API role hanya baca metadata dan kolom kontrol yang disetujui, tanpa hak update tiket atau mengaktifkan worker. Worker tidak memiliki privilege administrasi. Pertahankan privilege lama. Migration memakai role migrator terpisah.

## 2. Recovery per halaman dan writer

- [x] Buat `apps/worker/src/nossa-full-open-recovery.ts`. Interface `processNossaFullOpenRecoverySlot(database, slot): Promise<RecoverySlotOutcome>` menerima `canStart`, deadline, fetch melalui gate dan snapshot telemetry. Klaim satu leaf siap atau buat satu leaf kecil. Jika tiada claim, kembalikan `idle` tanpa HTTP; jika deferral, pertahankan posisi.
- [x] Tambahkan opsi baca body streaming dengan cap byte dan deadline hanya untuk recovery di `nossa-client.ts`. Usulan pilot 8 MiB decoded, ditetapkan akhir dari distribusi staging; abort ketika cap tercapai dan split/retry bila sesuai. Adaptasi fungsi inspeksi `nossa-window-scan` / `describeNossaPage` sebagai pemrosesan per halaman, menggunakan fingerprint persistensi, bukan mengubah default parser existing. Dalam attempt simpan page fingerprint, fingerprint incident dan timestamp terakhir dengan format serialisasinya dibatasi. Simpan fingerprint hanya untuk attempt aktif, buang pada terminal. Pilih bounded blob/JSON setara paling banyak sekitar 170 KiB untuk 5.250 × 32 bytes atau batas eksplisit bila menggunakan enkode yang lebih besar; ukur WAL. Jangan simpan identifier mentah tambahan.
- [x] Tambah kebijakan writer eksplisit `fullOpenRecovery` di `packages/db/src/nossa-ticket-writer.ts` dengan hasil `inserted`, `updated`, `unchanged`, `staleSkipped`, `conflictSkipped`. Reuse proyeksi/merge, event, revisi, mapping dan proteksi Watch. Kondisional hanya di recovery. Parameter transaksi opsional pada karantina jika dibutuhkan. Pastikan raw source tetap satu snapshot kanonis; rejections menyimpan alasan/hash sesuai kebijakan saat ini.
- [ ] Tambah tes fixture Januari/Februari valid, incident reopened, CLOSED dari Open, pergeseran offset, page ceiling, malformed, range fractional, dan replay. Buktikan writer/checkpoint commit menjadi satu unit.

## 3. Admission, backpressure, dan kelangsungan

- [x] Integrasikan slot pada `apps/worker/src/nossa-poll-scheduler.ts`, sesuaikan `nossa-runtime-config.ts` dan readiness. Jika ada recovery siap, pertahankan lima giliran lama dan satu tambahan. Cache hasil pemeriksaan job kosong minimal 30 detik saat flag aktif. Jangan mengambil slot tambahan bila tidak ada kerja siap. Setelah gate tersangkut, keluar tanpa spin.
- [ ] Gunakan telemetry run/gate yang tersedia. Rekam wait reason berfrekuensi rendah dan hanya ketika berubah atau cooldown. Uji waktu palsu untuk urgent polling, focus, semua lane lain, backpressure DB, dan flag off.
- [ ] Tambah audit bergulir opt-in setelah pilot satu job dan demonstrasi fairness. Pilih rentang historis kecil. Prioritaskan job manual, satu job aktif/jeda per cakupan provider, dan audit tidak auto-start pada rollout awal.

## 4. API dan frontend

- [x] Tambah `apps/api/src/nossa-full-open-recovery.ts` dan registrasi di `apps/api/src/app.ts`. Prefix `/api/admin/sync-control/full-open-recovery` mengikuti kebijakan halaman Sinkronisasi. `POST /jobs`, `GET /jobs/current`, `GET /jobs/:id/windows?after=...`, `PATCH /jobs/:id` dengan action pause/resume/cancel/retry. Kembalikan job ringkas atau cursor daftar maksimum 50. Status GET membaca row job + satu window aktif, tanpa scan tiket atau agregat window setiap refresh.
- [x] Gunakan `sync.manage`, helper current global superadmin, CSRF, password untuk mutasi, rate limit per actor, audit log atomik. Create idempotent melalui UUID request unik dan payload normalized, mengembalikan job yang sudah ada untuk key/payload sama, 409 untuk konflik. Mutasi memakai expected revision, token expire/invalidated dan repeat action yang aman. Allowlist error codes. Flag off memberi status disabled dan menolak mutasi.
- [ ] Tambah `FullOpenInventoryRecoveryPanel.svelte` di tab **Pemeriksaan Tiket** di `apps/web/src/routes/admin/sync/+page.svelte`. Form start menampilkan tanggal awal/akhir, cutoff tetap setelah Start, profil yang eligible, dan password. Tampilkan state, window berjalan, counter commit, fetched/changed/unchanged/rejected/stale, request/retry, unresolved, alasan menunggu, last commit, dan polling health. ETA hanya setelah sampel cukup, dengan rentang perkiraan dan tidak saat tertahan. Progress persentase berdasarkan durasi leaf yang sudah diamati, dilabeli provisional. Refresh sekitar 15 detik saat tab dan dokumen terlihat, satu fetch aktif, abort saat unmount. Uji light/dark, keyboard, mobile, status 401/403/409/503.
- [x] Tinjau label origin pada control, Telegram, monitor dan UI. V1 memakai alert polling/gate existing serta log recovery. Sinyal recovery Telegram opsional setelah false-positive dan dedup dibuktikan.

## 5. Verifikasi dan handoff

- [ ] Jalankan grid tes [08](08-Testing-Report.md) dan benchmark [09](09-Performance-Benchmark.md). Review output dan reviewer memastikan flag off behavior parity, SLA DB dan keamanan.
- [x] Isi dokumen rollout dan hasil aktual. Hentikan tahap berikut bila hasil tidak memenuhi target yang disepakati. Deployment dan probe live memerlukan persetujuan tersendiri.

### Kriteria penerimaan

Jan/Feb fixture upstream ditemukan dan masuk melalui writer yang sama, termasuk yang tidak ada pada DB. Status lama tidak membuat rollback data. Replay tidak menambah versi atau event tanpa perubahan. Watch menerima tiket yang eligible dan tidak menutup berdasarkan absence. Error/crash tidak kehilangan posisi. Semua unsplittable/rejected/conflicting window dapat dilihat dan diulang sesuai kondisi. Polling dan seluruh rotasi existing memenuhi regresi serta anggaran performa. UI membedakan progres dari coverage, dan rollback recovery tidak mengganggu Open/Closed. Ambang dan kemampuan provider yang belum diukur tidak dianggap lulus.
