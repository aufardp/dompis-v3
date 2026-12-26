# Implementasi dan rollout optimasi sinkronisasi

## Perubahan yang diterapkan

| Tahap | Status | Perubahan |
| --- | --- | --- |
| T1. Integritas | **IMPLEMENTED** | `nossa-observation-resolution.ts`, driver, adaptive dan validator membandingkan clock sumber hingga mikrodetik. Konflik duplikasi ditolak dan dicatat tanpa raw payload. Writer melindungi transisi status dari waktu sama, lebih lama atau bukti yang kurang, dengan pengecualian first source observation yang valid untuk tiket impor tanpa versi yang bisa dibandingkan. Worklog dengan waktu lebih tua pada status sama ditolak. Cycle meneruskan hasil penulisan incident yang diminta. Batch dan UI membedakan update, data sama, konflik, timestamp tidak cukup dan child-only GAMAS. |
| T2. Gap | **IMPLEMENTED, OPT-IN** | `nossa-reconciliation.ts`, scheduler, runtime config dan contoh env menambah detector gap dari batas window run terminal. Run parsial dengan HTTP sukses masih dapat dijadwalkan ulang. Delta selesai diproses per irisan waktu paling lama enam jam pada histori maksimum tujuh hari, dengan dedup containment yang terbatas. Scan tidak membuktikan snapshot. Detektor sebelumnya tetap tersedia saat flag mati. |
| T3. Reliability | **IMPLEMENTED** | `sync-alerts.ts` memisahkan transaksi claim, pengiriman dan finalize, serta fencing lewat marker dan waktu percobaan. Jika proses crash setelah send, upaya efektif at-least-once setelah 90 detik dan mungkin menghasilkan duplikasi. `index.ts` dan supervisor task abort task saudara ketika gagal, menghentikan heartbeat, memberi waktu drain hingga 45 detik dan menutup pool. |
| T4. Antrean | **IMPLEMENTED** | Migrasi 0049 menyimpan pilihan batch pada kontrol Fokus. API mengecek ownership dan eligibility, worker tetap memakai slot latar. Setelah empat giliran Fokus, scheduler memberi kesempatan ke rotasi latar. Cleanup setiap menit, maksimal 16 batch per langkah dan counter dalam satu agregasi set-based. Batas request/pool tidak berubah. Seleksi verifikasi konflik yang masih aktif memakai Watch existing. |
| T5. Writer | **PARTIALLY IMPLEMENTED** | Pada mode Full Open Closed, writer memfilter lifecycle sebelum serialisasi dan locking full row yang berada di luar target. Tidak mengubah indeks tiket atau algoritma hash yang persisten. Watch mempercepat due pada konflik yang relevan untuk tiket aktif. Cache katalog, fingerprint baru, dan comparison two-stage perlu benchmark/parity yang terpisah. |
| T6. Discovery | **PARTIALLY IMPLEMENTED** | Full Open yang sudah ada dipertahankan untuk Open lintas umur dan Closed repair. Migrasi 0050 menambah sampel metadata maksimal 20 incident per jendela untuk konflik/penolakan baru. Job lama mempertahankan status dan checkpoint, tetapi sampel null historis tidak direkonstruksi. Eksperimen listing Open penuh tanpa tanggal menunggu verifikasi provider. |
| T7. Monitoring | **PARTIALLY IMPLEMENTED** | Health membedakan akhir siklus valid dari satu HTTP sukses. Panel recovery menjelaskan progres bersih dan sampel exception. Refresh Admin menyesuaikan tab dan mencegah overlap tick. SSE revision/scoped reads yang sudah ada dipertahankan. Jitter dan optimasi fan-out belum diaktifkan tanpa bukti beban. |
| T8. Validasi | Lihat hasil di bawah | Tidak melakukan migrasi, restart, deployment, atau request NOSSA pada produksi. |

Catatan keputusan implementasi: outcome batch yang lama tetap kompatibel lewat field `error_code` existing. Kolom 0050 hanya berisi nomor incident yang lolos bentuk kanonis dan alasan teknis, tanpa raw payload atau data pelanggan. Data ditampilkan hanya melalui endpoint recovery untuk superadmin global dengan `sync.manage`. Sampel tercakup hanya pada jendela yang tersedia. Retry menghapus sampel lama dan mencatat ulang temuan baru. Konflik hasil split dapat membutuhkan verifikasi exact jika sampel historis sudah tidak tampil.

## Preflight dan rollout operator

1. Cocokkan HEAD deploy dengan diff, versi Bun dan PostgreSQL, backup dan ketentuan pemulihan. Bandingkan jumlah migrasi serta grant least privilege. Pastikan API/worker memakai runtime role yang benar. Konfirmasikan service manager aktual sebelum menyentuh proses.
2. Jalankan migrasi aditif **0049** dan **0050** dengan migrator. Pastikan API punya UPDATE kolom `incident_focus_batch_id` pada `sync_control`, serta SELECT/UPDATE `issue_samples` pada window recovery. Periksa worker tetap memakai privilege existing pada tabel.
3. Deploy frontend, API dan worker dengan `NOSSA_COVERAGE_GAP_RECOVERY_ENABLED=false`. Jaga kontrol Full Open existing dan cap awal 1/menit. Setelah health, worker heartbeat, Open/Closed, request gate serta ekspor normal, uji Fokus pada satu batch kecil dan cek hasil “Diperbarui”, “Data sama”, konflik dan miss secara terpisah.
4. Jika canary gap disetujui, aktifkan flag hanya di env worker lalu verifikasi bahwa scan terpotong menghasilkan window yang dapat diamati dan tidak menambah missed poll. Cursor gap existing dipertahankan. Jika operator perlu audit histori tujuh hari, tetapkan prosedur terpisah untuk cursor, lalu review backlog sebelum memperluas.
5. Saat rollback, matikan flag gap dan jeda Full Open melalui kontrol bila perlu. Pertahankan PostgreSQL schema additive, audit, tiket hasil commit dan checkpoint. Untuk turun versi ke worker yang tidak memahami sumber Closed, batalkan job Closed aktif via versi baru terlebih dahulu. Pastikan tidak ada dua scheduler hidup. Lanjutkan polling dan periksa heartbeat, request limit, API dan antrean.


## Mikrobenchmark PostgreSQL untuk filter Closed

Cluster PG 18.7 disposable, fixture audit 20.000 tiket. Daftar uji 250 incident yang sama, 25 open, 225 closed. Benchmark mengisolasi matching dan biaya serialisasi `to_jsonb(t)` dengan agregat `pg_column_size`. Enam pengulangan, tiap pengulangan 30 SELECT dan urutan before/after diselang-seling setelah warm-up. Query before memilih seluruh incident. Query after menyaring lifecycle open sebelum serialisasi.

| Metrik | Before | After | Delta | Hasil dan bukti |
| --- | ---: | ---: | ---: | --- |
| Row observasi yang diserialisasi per halaman | 250 | 25 | −90% | Hanya fixture target 10% open yang masuk |
| Ukuran hasil JSONB agregat per halaman | 437.864 B | 43.700 B | −90,0% | Ukuran internal JSONB, bukan byte HTTP atau WAL |
| Median waktu 30 query | 126,83 ms | 20,90 ms | −83,5% | PG disposable read-only, enam pengulangan |

Tidak ada timing transaksi writer, I/O, WAL, API p95 atau workload Semesta yang diukur pada mikrobenchmark ini. Angka ini tidak mengesahkan acceptance 5% atau rollout. Throughput end-to-end dan dampak operasional produksi masih memerlukan benchmark matched.

## Hasil verifikasi

| Pemeriksaan | Status dan hasil |
| --- | --- |
| Typecheck, build, pemeriksaan diff | **PASSED**. Peringatan CSS login lama masih muncul. |
| Unit NOSSA terpilih | **PASSED**, 154 tes dan 459 asersi. Meliputi resolver, parser/paginasi, transport fake, scheduler, gate unit, runtime, supervisor dan sync cycle. |
| PostgreSQL 18 disposable | **PASSED**, 51 migrasi pada database bersih, termasuk grant 0049 dan 0050. Drizzle tidak menemukan selisih snapshot. 17 integrasi writer, API, reconciliation, Historical Scan, Full Open Recovery, GAMAS dan SSE lulus pada suite terakhir. Uji Weekly Review tambahan lulus secara terisolasi. |
| Request gate PostgreSQL | **PASSED** setelah grant fixture dompis_worker disamakan dengan grant terdokumentasi. Termasuk 401, 429 fisik, cooldown bersama, proses crash, expired lease, konkurensi dan cap managed 40. |
| Regresi gabungan auth/report | **FAILED** pada fixture lama yang mengharapkan `workzoneCode` di Rekap, padahal API existing memproyeksikan `workzoneId` dan `workzoneName`. Pemeriksaan sementara melewati asersi tersebut lalu menemukan drift kontrak lain pada fixture Semesta dan lifecycle unknown. Assertion dan kontrak laporan tersebut tidak diubah dalam patch. Tes auth/report penuh masih perlu rekonsiliasi fixture terpisah. |
| Browser autentikasi, rollout, live NOSSA, workload matched | **NOT RUN / REQUIRES PRODUCTION VALIDATION**. Tidak ada klaim completeness atau lolos budget 5%. |

Ulangi `bun run typecheck`, `bun run build`, `bun run db:generate` untuk diff schema, dan `bun --no-env-file test <file>` dengan target disposable terverifikasi untuk integrasi. Jalankan `nossa-review.integration.test.ts` pada database kosong tersendiri karena reviewer lama memilih kandidat global menurut urutan incident dan bisa membaca fixture yang tertinggal dari suite lain. Suite gate membutuhkan SELECT pada kontrol/gate dan grant UPDATE kolom gate yang terdokumentasi untuk role worker.

Keputusan lanjutan menunggu bukti: rollout gap detector, SLA polling p95, cache katalog, fingerprint versioning, strategi snapshot provider dan perubahan retensi. Produksi belum diubah. Prioritas polling, managed cap 40, budget background 8, dan pool worker 2 dipertahankan.
