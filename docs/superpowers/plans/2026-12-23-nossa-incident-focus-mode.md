# Mode Fokus Tarik Incident NOSSA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tambahkan mode sementara yang memprioritaskan antrean tarik incident manual pada slot kapasitas worker yang tersisa setelah polling rutin Open dan Closed.

**Architecture:** Simpan masa aktif mode sebagai kontrol operator di `sync_control`. API superadmin mengaktifkan atau menghentikannya dengan durasi terbatas dan audit. Scheduler tetap menjalankan polling lebih dahulu, menahan seluruh pekerjaan background saat polling terlambat/tidak sehat atau gate tidak mengizinkan request, lalu mendahulukan antrean incident saat mode fokus aktif. Semua request tetap melewati gate NOSSA yang sama.

**Tech Stack:** SvelteKit, Elysia, Bun, strict TypeScript, Drizzle, PostgreSQL, worker scheduler dan gate NOSSA yang sudah tersedia.

**Spec:** Rancangan ini mengikuti `docs/Sync-Engine.md` (prioritas dan kuota), `docs/Security.md`, `docs/Database.md`, dan kontrol Sinkronisasi NOSSA yang sudah ada.

## Global Constraints

- Polling Open dan Closed tetap prioritas tertinggi dan menggunakan jadwal saat ini.
- Mode fokus hanya menggunakan kapasitas background yang tersedia; tidak menaikkan `requests_per_minute` dan tidak membuat worker atau kredensial provider baru.
- Semua request `/nossa` dan `/nossa-closed` tetap melalui shared request gate, cooldown, circuit breaker, dan batas request yang ada.
- Lookup incident tetap mencoba `/nossa`, lalu `/nossa-closed` hanya setelah miss tervalidasi; writer kanonis, idempotensi dan aturan tanpa perubahan saat miss tetap berlaku.
- Hanya superadmin global dengan `sync.manage` yang dapat mengubah mode. Mutasi memakai Origin/CSRF, reautentikasi password, transaksi dan audit.
- Mode berakhir otomatis. Polling yang terlambat/tidak sehat, auth pause, cooldown, atau gate yang belum siap menahan mode fokus.
- Tidak ada perubahan data ticket, klasifikasi, KPI, scope, maupun kontrak autentikasi.

## Review Focus

- Poll jatuh tempo saat antrean manual siap → polling tetap berjalan lebih dahulu.
- Gate 401, cooldown, circuit, 429 atau unavailable → tidak ada bypass atau retry rapat; mode tetap tercatat dan UI menjelaskan penahanan.
- Waktu fokus lewat, worker restart, atau beberapa admin mengubah kontrol bersamaan → keadaan berakhir/terbarui konsisten dari database.
- Batch lama atau dibatalkan → urutan FIFO dan semantik cancellation tetap konsisten; tidak ada item yang diambil dua worker.
- Hasil NOSSA kosong, timeout Open, lalu Closed, atau timeout Closed → simpan endpoint berikutnya dan retry sesuai backoff; jangan menyatakan not found sebelum dua miss tervalidasi.

## File dan tanggung jawab

- `packages/db/src/schema.ts`: kolom waktu fokus dan aktor/perubahan pada kontrol singleton.
- `packages/db/drizzle/0044_nossa_incident_focus_mode.sql`, metadata Drizzle: migration additive beserta hak akses API/worker yang terbatas.
- `apps/api/src/nossa-incident-focus.ts`: route baca, aktifkan dan hentikan mode.
- `apps/api/src/app.ts`: registrasi route.
- `apps/worker/src/nossa-poll-scheduler.ts`: pemilihan giliran background berdasarkan mode fokus.
- `apps/worker/src/nossa-poll-scheduler.test.ts` dan/atau tes integrasi scheduler yang sudah ada: fairness, prioritas polling dan penghentian aman.
- `apps/api/src/nossa-incident-focus.integration.test.ts`: otorisasi, reautentikasi, CSRF, durasi, audit dan concurrency.
- `apps/web/src/routes/admin/sync/+page.svelte`: kartu kontrol fokus dan status worker/gate.
- `apps/web/src/routes/admin/nossa-ingestion/+page.svelte`: status antrean tetap menjadi sumber progres per batch; tambahkan tautan konteks ke halaman Sinkronisasi jika sesuai pola UI.
- `docs/Sync-Engine.md`, `docs/Security.md`, `docs/Database.md`, `docs/Migration.md`, `docs/Handover.md`: operasi, kontrol akses, migration dan catatan implementasi.

## Keputusan perilaku

- Durasi yang dapat dipilih: 15, 30, 60 atau 120 menit; default 60 menit. Backend menerima hanya nilai enum tersebut. Pengaktifan ulang mengganti masa berakhir (tidak menambahkannya tanpa batas). Superadmin dapat menghentikan lebih awal.
- Saat mode aktif, setiap giliran background yang lolos `backgroundReady()` dan shared gate mencoba satu item antrean manual sebelum historical scan, rekonsiliasi, weekly review atau inventory. Jika tidak ada item manual, scheduler melanjutkan rotasi pekerjaan lain.
- Polling tetap didahulukan pada setiap iterasi. Jika open/closed telat, tidak sehat, atau request berikutnya sudah dekat sehingga tidak tersedia timeout background, tidak ada lookup manual.
- `sync_control` menyimpan `incident_focus_until`, `incident_focus_updated_by`, dan `incident_focus_updated_at`. Worker menghitung aktif berdasarkan waktu database; waktu habis tidak memerlukan job cleanup.
- Batch incident tetap FIFO. Mode fokus berlaku untuk seluruh antrean global; UI menampilkan total antrean aktif dan memperingatkan jika ada batch lama di depannya. Pembatalan tetap melalui kontrol batch yang sudah ada.
- UI menunjukkan waktu akhir, status polling, status gate yang aman untuk ditampilkan, jumlah queued/processing/completed dan batch aktif pengguna. Tidak menampilkan ID batch milik pengguna lain, payload provider, credential, atau detail error yang sensitif.

## Implementasi

### Task 1: Persistenkan kontrol mode fokus

**Files:** `packages/db/src/schema.ts`, `packages/db/drizzle/0044_nossa_incident_focus_mode.sql`, metadata Drizzle, tes migrasi yang sesuai.

- [ ] Tambahkan tiga kolom nullable/terkontrol pada `sync_control`: waktu berakhir, aktor terakhir, dan waktu perubahan.
- [ ] Buat migration additive dengan FK `ON DELETE SET NULL`, tanpa default yang mengaktifkan mode. Batasi grant API pada kolom yang diperlukan; worker hanya memerlukan SELECT.
- [ ] Tambahkan pemeriksaan untuk nilai `incident_focus_until` nullable dan timestamp yang valid secara database-native.
- [ ] Uji migration pada database disposable, verifikasi row singleton lama tetap fokus nonaktif dan role API/worker memiliki hanya privilege yang diperlukan.

### Task 2: Tambahkan API kontrol superadmin

**Files:** `apps/api/src/nossa-incident-focus.ts`, `apps/api/src/app.ts`, tes integrasi route.

- [ ] Implementasikan `GET /api/admin/nossa/incident-focus`, `POST /api/admin/nossa/incident-focus/activate` dan `POST /api/admin/nossa/incident-focus/stop`.
- [ ] Respons baca memuat `active`, `endsAt`, `updatedAt`, `updatedBy`, dan `asOf`; UI mengambil ringkasan antrean dari endpoint aggregate yang sudah ada. Gunakan `private, no-store`.
- [ ] Validasi durasi tepat dari enum `15 | 30 | 60 | 120`; hitung waktu berakhir di server. Gunakan transaksi/row lock agar aktivasi bersamaan dan audit tidak kehilangan perubahan.
- [ ] Terapkan `sync.manage`, superadmin global aktif, Origin/CSRF, password reauth untuk aktivasi dan penghentian, rate limit kecil untuk mutasi, error code terstruktur dan audit `sync.incident_focus_changed`.
- [ ] Tes anonymous, role selain superadmin, scope non-global, CSRF/Origin salah, password salah, durasi invalid, activate/extend/stop bersamaan, expired response dan audit.

### Task 3: Prioritaskan antrean incident di scheduler

**Files:** `apps/worker/src/nossa-poll-scheduler.ts`, tes scheduler dan antrean yang relevan.

- [ ] Baca kontrol fokus dari database sebagai snapshot tiap keputusan background; jangan menyimpan status fokus hanya di memori. Saat mode aktif, cek slot background tiap 1 detik (normal idle tetap 10 detik), dengan gate mempertahankan batas background maksimum 8 request/menit.
- [ ] Setelah Open dan Closed yang jatuh tempo selesai, saat gate dan `backgroundReady()` mengizinkan, proses satu incident manual terlebih dahulu setiap giliran yang tersedia selama mode aktif.
- [ ] Pertahankan timeout sisa sebelum polling berikutnya, jadwal gate, FIFO, lease `SKIP LOCKED`, cancellation, backoff dan fallback Open→Closed.
- [ ] Jika worker restart atau masa fokus lewat, hentikan prioritas pada giliran berikutnya tanpa memengaruhi batch atau checkpoint.
- [ ] Tes polling menang saat bersamaan jatuh tempo, focus mode mengalahkan semua background task lain, no manual item kembali ke rotasi normal, poll late/401/circuit menahan background, expiry, retry Closed, cancellation dan dua worker tidak mengklaim item yang sama.

### Task 4: Tambahkan kontrol UI Sinkronisasi

**Files:** `apps/web/src/routes/admin/sync/+page.svelte`, komponen lokal bila perlu, tes UI/kontrak yang tersedia.

- [ ] Tambahkan panel **Fokus tarik incident** dengan pemilih durasi, tombol aktif/hentikan, countdown WIB, teks bahwa polling Open/Closed tetap didahulukan dan penjelasan bahwa pekerjaan lain ditahan.
- [ ] Tampilkan indikator `Menunggu polling sehat`, `Menunggu gate/kuota`, `Antrean diprioritaskan`, dan `Selesai`, tanpa menganggap mode aktif berarti request sedang berjalan.
- [ ] Refresh status berkala hanya saat halaman terlihat, gabungkan dengan antrean summary yang ada, serta cegah double-submit dan stale update.
- [ ] Accessible keyboard/focus/aria-live, tema dan responsivitas mengikuti design system. Jangan meminta password terus-menerus; pakai pola reauth superadmin yang sudah ada pada aksi sensitif.
- [ ] Verifikasi tampilan desktop/mobile dan skenario expiry, worker disconnected, queue kosong, antrean milik admin lain, dan aksi gagal.

### Task 5: Rollout dan verifikasi operasional

**Files:** dokumen sinkronisasi/keamanan/database/migration dan `docs/Handover.md`.

- [ ] Dokumentasikan arti status UI, batas waktu mode, perilaku gate, cancellation, rollback dan query monitor.
- [ ] Jalankan tes terarah API/worker, typecheck, lint, build dan `git diff --check`; periksa query plan hanya bila query baru menambah beban.
- [ ] Deploy migration 0044 sebelum API/worker; worker lama harus tetap aman membaca kontrol karena mode default null/nonaktif.
- [ ] Pilot satu sesi dengan batch kecil. Ukur p95 jarak polling Open/Closed, keterlambatan polling, request per menit, 429, network error, jumlah incident selesai/menit, dan waktu antre. Matikan mode saat batch selesai.
- [ ] Rollback aplikasi dengan menghentikan mode terlebih dahulu dan kembali ke versi sebelumnya. Migration additive tidak perlu dibalik saat rollback aplikasi.

## Kriteria selesai

- Polling rutin tidak pernah kalah prioritas dan tidak menerima tambahan beban di luar shared gate.
- Saat polling sehat, setiap slot background yang tersedia memilih antrean incident di depan pekerjaan background lain ketika mode aktif.
- Mode berhenti otomatis pada waktu akhir dan dapat dihentikan lebih awal oleh superadmin.
- Lookup tetap akurat: hit yang valid memperbarui melalui writer kanonis, miss baru diputuskan setelah Open dan Closed, timeout dapat dicoba ulang, tidak ada perubahan status karena ketiadaan.
- API, UI, audit, scope/permission dan hak database terverifikasi; tidak ada rahasia atau payload provider pada log/UI.
- Tes, migration dan dokumen berhasil diperiksa sebelum rollout.
