# Rencana Implementasi Impor CSV untuk Tarik Incident NOSSA

> **Panduan pelaksanaan** — gunakan skill executing-plans dan selesaikan setiap checklist bersama pengujiannya.

**Tujuan** — menjalankan penarikan hingga 200.000 incident dari satu CSV melalui halaman Tarik Incident NOSSA. Batas 200.000 bergantung pada hasil uji fitur lengkap.

**Arsitektur** — simpan ID dan hasil seperlunya dalam job yang dapat dilanjutkan. Salurkan pekerjaan ke antrean existing melalui satu batch CSV aktif dengan maksimal 200 incident. Lookup, validasi respons, perubahan tiket, retry, dan pembaruan SSE tetap melalui jalur existing.

**Stack** — SvelteKit, Elysia, Drizzle, PostgreSQL, worker Bun dan shared request gate NOSSA.

## Keputusan berdasarkan kode saat ini

- Kontrak input manual membatasi satu batch sampai 200 ID. Worker menghitung ulang isi batch saat penyelesaian item. Memasukkan 200.000 ID ke batch yang sama akan memperbesar biaya agregasi di jalur yang sering dijalankan.
- API memakai batas body global 16 KiB. Upload CSV memakai potongan permintaan dengan batas tersendiri di bawah batas tersebut.
- Scheduler menjadwalkan polling Open dan Closed terlebih dahulu. Antrean manual, rekonsiliasi, dan recovery memakai gate bersama. Laju background yang dibaca dari kebijakan saat ini adalah hingga 8 request/menit pada mode biasa dan 10 saat Fokus. Gate gabungan tetap maksimal 40 request/menit sesuai konfigurasi saat ini. Kuota tersebut dipakai bersama, sehingga laju aktual job CSV bisa lebih rendah.
- Normalnya incident dicari di Open. Hanya jika aturan hasil lookup existing mengizinkan, lanjut ke Closed. Hasil definitif tidak ditemukan dan timeout tetap punya hasil terpisah. CSV tidak memicu penghapusan tiket.
- Job baru berjalan di slot background dan menunggu saat polling jatuh tempo, gate tertahan, ada auth pause, cooldown provider, atau kapasitas tulis menurun. CSV tidak mengaktifkan Fokus otomatis. Retensi batch sementara harus memperhitungkan penyalinan hasil dan masa berlaku batch existing.

Rujukan kode [batas body](../../../apps/api/src/app.ts), [kontrak batch](../../../packages/contracts/src/nossa-incident-batch-input.ts), [antrean](../../../apps/worker/src/nossa-incident-batch-queue.ts), [scheduler](../../../apps/worker/src/nossa-poll-scheduler.ts), dan [kebijakan Fokus](../../../apps/worker/src/nossa-incident-focus-priority.ts).

## UI dan API

Di halaman **Tarik Incident NOSSA**, tampilkan dua tab **Input manual** dan **Impor CSV**. Impor menerima CSV UTF-8 dengan kolom wajib incident dan contoh file yang bisa diunduh. Alur operator **Pilih file → Tinjau → Mulai → Pantau hasil**. Tinjauan menampilkan jumlah baris valid, duplikat dan tidak valid beserta nomor baris contoh. Tampilkan batas, ukuran file, dan peringatan durasi sebelum konfirmasi. Parse file bertahap di browser agar halaman tetap responsif, termasuk kutipan CSV, header, BOM, dan baris kosong. Validasi server berlaku untuk setiap ID serta batas tiap potongan dan total job. Operator memilih berkas yang sama ketika perlu melanjutkan unggahan yang terputus. Server menyimpan posisi potongan terakhir yang diterima.

Status membedakan antre, aktif, dijeda, selesai, selesai dengan kegagalan, dan dibatalkan. Tampilkan jumlah diproses/total, berhasil, tidak ditemukan, gagal dengan alasan, request aktual, dan alasan menunggu. Tampilkan perkiraan selesai hanya setelah laju aktual cukup stabil. Sediakan pencarian incident, filter hasil, unduh hasil, dan aksi Jeda, Lanjutkan, Batalkan, serta Ulangi yang gagal. Refresh hanya pada tab yang terlihat, dengan satu request aktif dan backoff untuk 429/5xx. Setelah batal, tampilkan hasil item yang sedang diproses jika sudah terlanjur commit.

| Endpoint usulan | Perilaku |
|---|---|
| POST /api/admin/nossa/incident-imports | Daftarkan unggahan dan terapkan kuota draft |
| PUT /api/admin/nossa/incident-imports/:id/chunks/:index | Simpan maksimal 250 ID dan 12 KiB per request, deduplikasi server, hasil idempoten berdasarkan indeks dan digest |
| POST /api/admin/nossa/incident-imports/:id/complete | Bekukan input setelah seluruh potongan terverifikasi dan kembalikan ringkasan |
| GET /api/admin/nossa/incident-imports/:id | Baca ringkasan job dan alasan menunggu melalui primary key |
| POST /api/admin/nossa/incident-imports/:id/actions | Start, pause, resume, cancel, retry-failed, dengan validasi transisi dan idempotensi |
| GET /api/admin/nossa/incident-imports/:id/items | Daftar dan pencarian hasil berhalaman dengan cursor |
| Unduh hasil | Bentuk unduhan melalui pola ekspor yang ada dan kueri keyset terbatas; ukur dampak bersama ekspor Semesta |

Terapkan autentikasi, izin dan scope global yang sudah disyaratkan antrean manual, otorisasi kepemilikan job untuk setiap akses, proteksi mutasi existing dan audit ringkas. Konfirmasi ulang untuk tindakan yang disyaratkan kebijakan existing. Digest potongan hanya untuk idempotensi dan binding urutan. Abaikan nama file sebagai path lokal. Simpan metadata dan daftar ID hasil normalisasi, tanpa menyimpan payload tiket atau isi CSV mentah. Gunakan kode kesalahan stabil untuk file invalid, potongan berbeda, state berubah, atau batas terlampaui.

## Backend, database dan penjadwalan

1. Tambahkan tabel job, item hasil, dan receipt potongan dengan UUID native. Gunakan urutan item dan keunikan incident per job untuk melanjutkan pembacaan serta deduplikasi. Terapkan satu job CSV aktif secara atomik dan batasi draft yang belum selesai. Buat migration additive dan evaluasi indeks untuk query owner/status, keyset, retry dan cleanup dengan EXPLAIN sebelum disetujui.
2. Gunakan claim atomik untuk mengambil maksimal 200 item, buat satu batch anak, simpan tautan dan checkpoint dalam transaksi singkat. Simpan hasil attempt dan kemajuan job secara atomik saat menuntaskan batch; gunakan fencing atau revalidasi ownership, serta idempotensi untuk kasus overlap setelah restart. Jangan majukan cursor sebelum hasil batch tersimpan. Batch anak yang mendekati kedaluwarsa harus dapat direkonsiliasi sebelum cleanup atau dipulihkan dari item job yang belum final. Pause dan cancel menghentikan claim baru dan membiarkan hasil in-flight yang valid tercatat.
3. Jalankan claim/promosi CSV melalui scheduler dan permit background existing. Sisakan kesempatan antrean manual dan rekonsiliasi, termasuk ketika job CSV panjang berjalan. Pasang pemeriksaan deadline sesuai timeout HTTP, biaya DB, dan margin polling. Jeda jika telemetry polling atau DB memburuk dan lanjutkan setelah cooldown. Jangan menahan transaksi atau koneksi selama HTTP. Pertahankan pool dan jumlah worker. Pisahkan fase upload dan pemrosesan; batasi unggahan serentak serta beri backoff saat PostgreSQL tertahan.
4. Perbarui ringkasan per potongan/batch melalui penghitung inkremental. Hindari hitung ulang seluruh daftar pada refresh UI. Batasi ukuran daftar, refresh, serta transaksi cleanup. Ekspor dan penghapusan metadata membutuhkan kebijakan retensi yang disepakati sebelum produksi. Retry ditujukan pada kegagalan yang masih dapat diperiksa, tanpa mengulang incident berhasil. Hasil timeout/exhausted, conflict, dan tidak ditemukan tetap berbeda.
5. Gunakan feature flag default mati di API dan worker. Saat flag mati, scheduler tidak mengklaim pekerjaan CSV. Manual, polling, Semesta, dan SSE tetap memakai jalur saat ini. Rollback melalui flag dan versi aplikasi sebelumnya. Simpan checkpoint serta hasil tiket yang sudah valid.

## Urutan implementasi dan kriteria lulus

- [x] Kontrak input, validasi dan ingestion idempoten. Area perubahan packages/contracts/src, packages/db/src/schema.ts dan packages/db/drizzle. Uji CSV rusak, header/BOM, kutipan, ukuran maksimal, input terpotong, retry potongan, race unggahan dan role runtime minimum.
- [x] API job dan hasil. Area perubahan apps/api/src/app.ts dan modul baru di apps/api/src, mengikuti pola nossa-incident-batches.ts. Uji akses silang, scope, proteksi mutasi, idempotensi, kuota, paginasi, filter serta race pause/cancel/retry.
- [x] Worker dan durability. Area perubahan apps/worker/src/nossa-poll-scheduler.ts dan nossa-incident-batch-queue.ts. Uji retry 429 dan Retry-After, 401, timeout, hasil kedua endpoint, respons salah incident, pool contention, kelambatan DB, kedaluwarsa batch, restart sebelum/sesudah commit, dan fairness dengan incident manual, recovery serta polling.
- [x] UI pada apps/web/src/routes/admin/nossa-ingestion. Uji desktop/ponsel, navigasi keyboard, light/dark, putus unggah, progress saat tab tersembunyi, resume, pembatalan dan unduh hasil.
- [ ] Jalankan suite, typecheck, build dan migrasi PostgreSQL disposable. Uji 200.000 ID secara end-to-end melalui UI/API, worker, HTTP tiruan, dan canonical writer. Bandingkan polling baseline dengan CSV aktif, pengguna aktif, dan ekspor Semesta. Ukur API dan polling p95, deadline terlewat, akses koneksi, lock, disk, WAL, RSS, throughput dan rentang retry. Usulan batas p95 adalah regresi maksimal 5% bila jumlah sampel dan varians mendukung. Syarat lain meliputi nol polling terlewat akibat CSV dalam uji, pool dan limit upstream tetap, tidak ada duplikasi atau hilang hasil setelah restart, serta belum ada penghapusan permanen dari alur CSV.
- [ ] Rilis dengan flag mati. Verifikasi polling dan fitur manual, lalu canary dengan 1.000 incident setelah persetujuan operator. Pantau efeknya sebelum menaikkan batas. Jeda atau matikan flag CSV jika kriteria tidak terpenuhi.

## Hasil uji kelayakan lokal

Sumber sampel adalah 200.000 ID incident dari PostgreSQL lokal dompis_v3 yang dibaca saja. Data dipindahkan ke PostgreSQL 18.7 disposable, dengan pool prototipe dua koneksi. Hasil lookup dibangkitkan secara deterministik tanpa request live. Data sampel dibersihkan bersama database disposable setelah pengujian.

| Pengukuran | Hasil |
|---|---:|
| Tulis staging prototipe, 800 potongan × 250 | 1,029 detik total, p95 1,395 ms per potongan |
| Simpan hasil tiruan, 1.000 batch × 200 | 1,327 detik total, p95 1,758 ms per batch |
| Query ringkasan dan halaman kecil, tanpa/saat batch berjalan | p95 0,059 / 0,064 ms |
| EXPLAIN ANALYZE agregasi 200.000 baris vs rentang terindeks 200 baris | 22,785 / 0,082 ms dalam satu pengukuran |
| WAL prototipe selama finalisasi | 54.584.440 byte, sekitar 52 MiB |
| Replay | Potongan ganda menghasilkan nol duplikat. Pemrosesan dilanjutkan dari 100.000 hingga 200.000 |
| Hasil tiruan | 60.000 diperbarui, 80.000 identik, 20.000 konflik, 20.000 timeout dan 20.000 tidak ditemukan |
| Tes integrasi scheduler existing | 4 lulus, 0 gagal, 44 assertion |

Model waktu memakai fungsi kuota background existing, 300.000 lookup tiruan, dua jam Fokus dan 8 request/menit setelah itu. Hasilnya 27,75 hari virtual. Model menyederhanakan durasi dan kompetisi workload sehingga angka tersebut bukan ETA produksi. Jeda request membatasi laju jauh sebelum latensi tulis staging menjadi faktor dominan pada prototipe.

**Status** — desain dan kelayakan awal selesai. Prototipe mengukur staging, ringkasan dan hasil tiruan. Upload melalui browser, HTTP end-to-end, canonical writer pada volume ini, dampak bersama ekspor, dan performa produksi masih perlu pengujian setelah implementasi.

## Implementasi dan verifikasi lokal

- Migrasi additive 0054 menambah tiga tabel metadata CSV, penanda batch anak, dan grant role runtime. Aplikasi memakai flag `NOSSA_INCIDENT_CSV_ENABLED` yang mati secara default. Batas baris untuk unggahan baru dapat diturunkan melalui `NOSSA_INCIDENT_CSV_MAX_ROWS` di API.
- CSV menunggu selama Mode Fokus aktif agar penarikan manual mendapat slot. Dalam mode biasa, CSV mendapat satu giliran terjadwal dan bisa memakai slot kosong setelah pekerjaan existing. Angka 8 request per menit adalah batas agregat background, sehingga model waktu awal dapat terlalu optimistis bagi satu job CSV.
- Keputusan exact lookup yang valid disimpan bersama transaksi canonical writer. Peristiwa sibuk pada writer ditunda dengan batas lock dan statement, lalu slot CSV mengalami cooldown. Antrean CSV yang dibatalkan dapat diselesaikan dari PostgreSQL saat autentikasi NOSSA dijeda.
- API membatasi upload per aktor dan jumlah potongan yang ditulis bersamaan. Unduhan melakukan query keyset, mengikat hasil pada revisi job dan menolak pergantian hasil selama ekspor. Metadata disimpan sampai kebijakan retensinya disetujui.
- Uji volume mengambil **200.000 ID dari dompis_v3 lokal** melalui koneksi read-only. Database disposable menggunakan kode staging dan worker sebenarnya. Staging 800 potongan selesai dalam **4,427 detik** (p95 **6,486 ms** per potongan). Simulasi 1.000 batch anak selesai dalam **18,292 detik** (p95 **99,641 ms** per siklus termasuk pembuatan, penulisan hasil tiruan, dan pengarsipan). Job pulih dari checkpoint 100.000 setelah klien worker dibuka ulang. Hasil akhir mencakup 160.000 berhasil, 20.000 tidak ditemukan, 20.000 gagal dan 260.000 percobaan simulasi. Angka ini mengukur throughput metadata lokal.
- EXPLAIN pada fixture 200.000 baris memakai index status/posisi untuk claim 200 item dan primary key untuk halaman hasil. Pengarsipan 200 item memakai indeks incident dan primary key parent. Waktu satu pengukuran sekitar 4,2 ms untuk statement pengarsipan, tanpa memasukkan query dan overhead lain dalam satu siklus.
- Tes terpisah menjalankan API terautentikasi di role runtime, scheduler, gate, dan canonical writer dengan respons HTTP mock. Tes Chrome headless memakai mock API untuk unggah, retry 429, jeda, lanjut, dan batal di desktop/ponsel serta dua tema.
- Benchmark gabungan polling, Canonical writer 200.000 incident, dan ekspor Semesta belum dilakukan. Belum ada request live maupun canary produksi. Lihat [petunjuk rilis dan rollback](../../Getting-Started.md#impor-csv-incident-nossa).
