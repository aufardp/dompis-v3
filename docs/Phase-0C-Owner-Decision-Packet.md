# Phase 0C — Paket Bukti dan Keputusan Pemilik

Status: **Phase 0C selesai sebagai discovery dan validasi kontrak.** Semua keputusan bisnis pemilik sudah tercatat. Bukti yang belum tersedia dipindahkan menjadi prasyarat pelaksanaan Phase 3A/3B; ini bukan klaim bahwa migrasi atau sinkronisasi sudah berjalan. Jangan isi dokumen dengan credential, payload pelanggan asli, nama pengguna, atau data pribadi.

Paket ini mengonsolidasikan input yang masih kurang setelah discovery statis. Keputusan bisnis yang sudah diberikan tidak ditanyakan ulang. Keputusan bisnis yang masih kosong tidak boleh diisi dengan asumsi; kontrak teknis harus didukung artefak upstream atau bukti dari snapshot yang terdaftar.

## Jawaban pemilik dan tindak lanjut

1. **Bucket Ticket Management dan Rekap Workorder.** Definisi v3 yang disetujui: Unspec memakai jenis tiket 1 UNSPEC/UNSPEC B2B dan channel 28 dengan flag TECHNICAL, Proactive memakai channel 50/83 dan flag TECHNICAL, Customer wajib TECHNICAL. Untuk overlap, urutan yang disetujui adalah Obsolete → SQM Update → Non Technical → Unspec → Proactive → Customer. Tiket tanpa aturan yang cocok tampil sebagai belum terklasifikasi. Pemilik menyetujui aturan dan urutan ini pada 2026-11-29 WIB. Lihat ADR-057.
2. **Bukti NOSSA.** Jika tersedia, gunakan dokumentasi pagination/window dari upstream atau fixture pagination yang tersanitasi. Pemilik menyetujui anggaran uji maksimal 12 GET dengan paling banyak 10 per menit; seluruh 12 GET sudah digunakan dan hasilnya dicatat di [Data Contract](Data-Contract.md#owner-authorized-live-probe--2026-11-29-wib). Kebijakan v3 untuk memperbarui full row berdasarkan setiap response berbeda sudah ditetapkan di ADR-068; yang masih perlu bukti adalah kelengkapan scan agar sistem tidak mengklaim coverage yang belum didapat.

Pekerjaan role PostgreSQL, audit snapshot, dan validasi importer ditangani sebagai pekerjaan teknis. Lifecycle, TTR, struktur wilayah, retensi dan sumber klasifikasi sudah diputuskan.

## Keputusan yang sudah Anda tetapkan

- Default Semesta **30 hari**; ringkasan dan grafik memakai rentang yang sama dan tanggal acuannya tetap `reported_date`.
- GAUL/recurring **ditunda dari rilis awal** sampai definisinya disepakati. Ini bukan blocker untuk menu lain.
- Semua data ticket historis, termasuk field lama yang sensitif dan field yang tidak tampil di menu, **tetap disimpan sebagai history tanpa penghapusan otomatis**. Ini bukan berarti semua field boleh tampil atau diekspor oleh pengguna.
- Lifecycle/status, rumus compliance, daftar maksimum TTR, countdown Reguler, MTTR yang ditunda, role, struktur organisasi, nama Indibiz, serta kamus `source_vlookup` juga sudah dicatat dan tidak ditanyakan ulang.

## Kebijakan akses sensitif yang sudah ditetapkan

| Topik | Kebijakan pemilik yang berlaku | Bukti teknis yang masih harus disiapkan | Dampak |
|---|---|---|---|
| Field historis sensitif | Nama/telepon pelanggan, alamat, serial perangkat, identitas teknisi/pembuat manual, dan free text tetap disimpan sebagai history tanpa auto-expiry. **Rilis awal tidak menyediakan archive reader UI/API/export.** Akses pemulihan dilakukan operator backup/pemulihan melalui kontrol infrastruktur dan audit; role aplikasi Superadmin tidak otomatis mendapat hak baca archive. | Buktikan archive terenkripsi/terbatas, least-privilege, backup dan restore; catat operator/infrastruktur recovery path dan audit evidence. Sebelum ada reader aplikasi di masa depan, minta perubahan scope, field allowlist, capability, dan audit review. | Menyimpan history tidak sama dengan memberi akses baca. Field sensitif tidak masuk DTO atau ekspor umum. |

Pemeriksaan source lama menemukan sebagian field ini ikut dipilih dalam file export ticket. Itu bukti pernah dipakai aplikasi lama, bukan persetujuan agar v3 mengekspornya. Anda sudah menetapkan seluruh nilai historis tetap disimpan tanpa auto-expiry. Tidak ada akses aplikasi ke archive pada rilis awal; field sensitif tidak boleh masuk export/API umum.

Sumber migrasi sudah Anda tunjuk: database MySQL bernama `dompis_db` yang Anda lihat melalui phpMyAdmin. Yang belum ada adalah snapshot konsisten dan pemeriksaan restore; itu pekerjaan teknis berikutnya, bukan pertanyaan sumber yang perlu Anda jawab ulang.

Keputusan history sudah jelas: tidak ada penghapusan otomatis. Untuk rilis awal, archive tidak memiliki reader UI/API/export; operator backup/pemulihan yang berwenang mengikuti kontrol infrastruktur dan audit. Ini kebijakan deny-by-default, bukan gate keputusan pemilik yang menghalangi discovery.

Catatan: closed/open endpoint pair sudah diterima. Tidak perlu mengirim contoh itu lagi. Bukti pagination dan closed-window completeness masih merupakan bukti teknis upstream; scanner harus menahan checkpoint jika hasil scan tidak dapat dibuktikan lengkap. Kebijakan refresh row mengikuti urutan pemrosesan response seperti ADR-068, bukan urutan `Last_Update_Ticket`. Interpretasi WIB untuk `C_BOOKING_DATE` tanpa offset sudah diputuskan sebagai kompatibilitas v2 di ADR-066.

## Ringkasan schema lama dengan bahasa sederhana

- **Ticket:** tabel lama punya 84 kolom bercampur: fakta ticket, hasil hitung/report lama, catatan manual, data pelanggan, dan kolom teknisi. Di v3, kolom yang dipakai empat menu menjadi kolom ticket; nilai historis lain disimpan di archive terbatas tanpa penghapusan otomatis. Assignment teknisi tidak menjadi fitur operasional.
- **Optimasi:** schema lama juga memiliki jalur raw/staging/projection dan banyak index ticket. v3 memakai satu tabel ticket kanonik dan hanya menambah index yang terbukti dibutuhkan query. Data historis tidak dibuang; tabel/worker raw permanen dan assignment teknisi tidak dibawa sebagai runtime dependency.
- **Wilayah:** ikuti mapping nama tabel/level yang sudah Anda berikan: `region → region`, `branch → branch`, `area lama → service_area`, `service_area lama → workzone`. Tidak ada permintaan crosswalk Area–Region per baris; jika perbedaan schema muncul, itu temuan teknis untuk diperiksa.
- **Hak akses:** scope v3 ditetapkan secara eksplisit oleh Superadmin di v3. Grant ke satu Workzone hanya memberi akses ke Workzone itu; Region, Branch, dan Service Area di atasnya tidak perlu ditambahkan. Grant ke level parent memang mencakup keturunannya. **Jangan otomatis menyalin kolom lokasi profil atau empat tabel grant v2 ke `user_scopes` v3.** Akun impor tetap nonaktif dan tanpa scope sampai Superadmin memilih dan meninjau grant v3.
- **Jenis tiket:** tabel live `source_vlookup` adalah kamus classifier dan sumber resmi yang Anda tetapkan; hasil `jenis_tiket_1/2` disimpan pada ticket sebagai snapshot supaya perubahan kamus tidak mengubah sejarah diam-diam.

Klarifikasi pemilik: struktur master mengikuti pemetaan tabel yang sudah diberikan; tabel/level yang ada dipetakan dengan mengganti nama sesuai mapping, bukan meminta crosswalk Area–Region per baris. Pemilik juga menetapkan Semesta default 30 hari, GAUL ditunda dari rilis awal, MySQL `dompis_db` yang terlihat di phpMyAdmin sebagai sumber migrasi, dan history seluruh data ticket tanpa penghapusan otomatis. Field sensitif tidak memiliki reader aplikasi pada rilis awal. Snapshot MySQL terenkripsi sudah diambil dan berhasil dipulihkan secara terisolasi pada 2026-11-28. Validasi data dan role migrasi target masih berjalan. Ticket Workzone yang tidak cocok tetap disimpan tanpa scope biasa sampai mapping tepat tersedia.

## A. NOSSA dan lifecycle — C0C-01 / C0C-02

### Bukti teknis NOSSA (bukan konfirmasi ulang aturan status atau daftar batas jam TTR)

- Versi/tanggal authoritative OpenAPI atau dokumentasi kontrak pagination/window yang digunakan (jika tersedia):
- Sanitized response `/nossa` dan `/nossa-closed` by incident sudah diterima dan disimpan di `Phase-0C-NOSSA-Incident-Fixture-Sanitized.json`; nilai pribadi/free text sudah diganti.
- Yang belum ada: bukti scan tidak melewatkan row ketika data berubah selama pagination; contoh closed→open tersanitasi boleh membantu validasi transition tetapi bukan syarat keputusan bisnis:
- Pagination ordering/cursor atau tie behavior pada timestamp yang sama:
- Closed-window boundary, completeness, rate/error/retry behavior yang dikonfirmasi:
- Sumber bukti, pemilik/upstream, tanggal diterima:

Bukti minimum per bagian dapat disiapkan secara terpisah:

| Bagian | Bukti yang diperiksa untuk menutup gate |
|---|---|
| Reopen dan replay | Rekaman tersanitasi closed lalu open untuk satu incident pengganti boleh dipakai untuk fixture tambahan. Aturan status dan update full-row sudah disetujui di ADR-068; timestamp source tidak menentukan apakah row berbeda di-update. |
| Paginasi | Kontrak urutan lintas halaman, tie breaker, arti `meta.count`, kondisi akhir, dan perilaku saat data berubah selama scan. Bila mengandalkan fixture, sertakan halaman bertetangga dengan `limit`/`offset` dan ikatan waktu pada batas halaman. |
| Closed window | Bukti inklusivitas, presisi timestamp, batas offset, dan kondisi yang membuktikan window selesai. Sertakan contoh batas awal, akhir, serta titik pembagian bila tersedia. |
| Booking | Keputusan selesai: untuk kompatibilitas v2, offsetless `C_BOOKING_DATE` dibaca sebagai WIB (`Asia/Jakarta`); offset eksplisit dihormati. Catat di ADR-066. |

Fixture tidak boleh memuat identifier pelanggan asli. Nilai yang disamarkan harus mempertahankan struktur, tipe, format, serta pola null/missing yang diperlukan untuk menguji parser.

### Aturan lifecycle yang sudah ditetapkan

| Pertanyaan | Keputusan pemilik |
|---|---|
| Status lifecycle | **Ditetapkan:** daftar open dan closed di atas; status lain unknown dan tidak ditebak. `OPEN`/`CLOSE` dari kode legacy tidak ditambahkan ke daftar eksplisit v3. |
| Reopen | **Ditetapkan:** incident yang sama berubah dari salah satu status closed yang disebut ke salah satu status open yang disebut berarti reopen. |
| Perubahan data pada incident yang sama | **Ditetapkan pemilik (2026-11-30):** saat endpoint memberikan data baru untuk incident yang sudah ada dan ada perbedaan, perbarui seluruh baris ticket canonical berdasarkan data yang diterima dan hasil turunan, bukan hanya kolom yang berbeda. Pertahankan UUID incident. Jangan menganggap key yang tidak dikirim sebagai null tanpa bukti kontrak endpoint. |

Aturan lifecycle, bentuk dasar dua response, dan kebijakan full-row refresh untuk data incident yang berubah sudah dicatat. Contoh yang diberikan menunjukkan incident yang sama berpindah dari open ke close. Yang belum tersedia adalah bukti closed lalu open kembali, kontrak timestamp/version untuk memilih data terbaru, pagination/tie behavior, serta kelengkapan window.

## B. Waktu, TTR, SLA dan KPI — C0C-02

### Batas maksimum ticket harus close sudah diberikan

Daftar maksimum jam per jenis ticket yang Anda kirim sebelumnya sudah menjadi acuan di `Phase-0C-Legacy-Classification-TTR-Reference.md`; tidak perlu dikirim ulang. Semua kriteria lama `RESELLER` mengikuti `INDIBIZ`. Contoh response endpoint menunjukkan `TTR_Customer`/`TTR_END_TO_END` sebagai nilai dari ticket berjalan, bukan nilai maksimum SLA.

### Aturan yang memang sudah ada di aplikasi lama

Audit `dompis_v2` menemukan beberapa mekanisme waktu/TTR yang berbeda, bukan satu rule engine tunggal. Rincian terstruktur classification, daftar threshold yang dilaporkan, anomali, provenance dan rekonsiliasi ada di [Legacy Classification and Time/TTR Reference](Phase-0C-Legacy-Classification-TTR-Reference.md). Distribusi jumlah jenis tiket di sana hanya profil snapshot yang dilaporkan, bukan target jumlah permanen; ia hanya dapat dipakai untuk merekonsiliasi populasi snapshot yang sama setelah predicate dan provenance tervalidasi.

| Jalur legacy | Perilaku yang ditemukan | Sumber dan batas bukti |
|---|---|---|
| TTR compliance | Memerlukan status dalam `CLOSE_STATUS_VALUES`, `resolve_date`, `reported_date` yang dapat diparse, dan threshold. Membandingkan `resolve_date <= deadline` sebagai `comply`; lewat deadline `not_comply`; tiket/status/jenis/timestamp yang tidak eligible menghasilkan null/tidak dinilai. | `app/libs/tickets/ttr-comply.ts`; ini perilaku kode lama, bukan keputusan bahwa `resolve_date` adalah canonical close time NOSSA. |
| Threshold B2C | Untuk segment DCS/PL-TSEL memakai `customer_type`: Diamond 3 jam, Platinum 6 jam, Gold 12 jam, Reguler 24 jam. | `app/config/customer-types.ts`; fallback helper dapat memberi default 24 jam, tetapi compliance path mengembalikan null jika customer type tidak dikenali. |
| Threshold B2B / jenis | `getJenisSlaHours` menjadi fallback, dengan pengecualian TOP OLO 4/7 jam tergantung `ticket_id_gamas` dan K-tier family 1,5/3,6/7,2 jam dari suffix K1/K2/K3; SIP TRUNK flat 10 jam. Jenis netral dikecualikan dari compliance. | `app/libs/tickets/ttr-comply.ts` dan `app/config/jenis-tiket.ts`; pemetaan dan precedence bergantung pada classifier/type fields. |
| SQM dan MANJA | SQM-CCAN hanya dinilai untuk reported 08:00–17:00 WIB dengan 4 jam; MANJA P1 memakai `booking_date + 3 jam`. | `app/libs/tickets/ttr-comply.ts`; eligibility dan penerapan bisnis belum disahkan untuk v3. |
| Max TTR tampilan/detail | `reported_date` harus valid. Jika booking valid: booking+3 jam menang, tanpa syarat guarantee/flag. Jika booking tidak valid: guarantee=`GUARANTEE` dan raw flag P1/P+ memberi reported+3 jam. Selain itu: stored max TTR per customer, compliance threshold, static jenis display, lalu fallback customer type. | `app/libs/tickets/effective.ts`; bukan rule compliance. Sudah ditelusuri langsung dari source. |
| Priority countdown | Legacy countdown Reguler 36 jam; **keputusan pemilik untuk v3: 24 jam**. Diamond/VVIP 3 jam, Platinum 6 jam, MANJA 3 jam tetap terpisah. | `app/libs/priority/ttr.ts` + keputusan pemilik; bukan SLA matrix atau compliance KPI. |
| MTTR / durasi resolve | **Ditunda oleh pemilik untuk saat ini.** | Jangan jadikan blocker Phase 0C atau implementasi saat ini. |
| Parsing timestamp | Offsetless `C_BOOKING_DATE` dibaca sebagai WIB (`Asia/Jakarta`) untuk kompatibilitas; offset eksplisit dihormati. | Keputusan v3 ada di ADR-066 berdasarkan `app/utils/datetime.ts`. |

Anda telah menetapkan semua kategori/kriteria lama bernama Reseller digabung menjadi Indibiz; `RESELLER` bukan jenis tiket terpisah di v3. Daftar maksimum jam yang Anda kirim menjadi input batas penutupan; INDIBIZ memakai 24 jam. Countdown Reguler untuk v3 juga 24 jam, bukan 36 jam legacy. Booking dan guarantee untuk Max TTR tampilan telah dipetakan dari source; MTTR ditunda. Pada B2C, customer type kosong/tidak dikenal tidak dinilai oleh jalur compliance; fallback 24 jam hanya untuk tampilan. Offsetless `C_BOOKING_DATE` mengikuti parser WIB (Asia/Jakarta) v2 sebagai aturan kompatibilitas ADR-066, dan offset eksplisit dihormati. Detail ada di [referensi classification/TTR](Phase-0C-Legacy-Classification-TTR-Reference.md) dan [matriks jalur TTR legacy](Phase-0C-TTR-Legacy-Path-Matrix.md).

| Field/aturan | Keputusan pemilik; tulis `unknown` jika belum diketahui |
|---|---|
| Legacy behavior yang akan dipertahankan untuk parity | **Sudah dipetakan dari kode:** compliance memakai `resolve_date` vs deadline dan equality dihitung comply; countdown terpisah; Max TTR punya urutan fallback tampilan. Reguler countdown di v3 ditetapkan 24 jam. MTTR ditunda atas keputusan pemilik. |
| Customer type B2C kosong/tidak dikenal | **Sudah dipetakan dari kode:** compliance = tidak dinilai/null; fallback tampilan 24 jam hanya display. |
| Indibiz dan kategori lama Reseller | **Ditetapkan pemilik:** semua kriteria lama Reseller menjadi Indibiz; daftar maksimum yang Anda kirim memberi INDIBIZ 24 jam. Nilai matriks lama yang bertentangan tetap dicatat sebagai histori teknis, tidak meminta keputusan ulang. |
| Compliance TTR v3 | **Ditetapkan pemilik:** deadline = `reported_date + batas maksimum yang berlaku`; bandingkan `resolve_date` terhadap deadline, `<=` berarti comply. Ticket open/unknown, tanpa threshold yang berlaku, atau timestamp invalid tidak dinilai (NULL). `TTR_Customer`/`TTR_END_TO_END` bukan input hitung compliance. |
| Default tanggal menu | **Ditetapkan:** Semesta memakai basis `reported_date` dan default 30 hari untuk summary/trend; Rekap Workorder dan Detail WO HI default active + closed hari ini; hourly close menggunakan `closed_at` WIB. Definisi metric/denominator yang belum diatur PRD tetap perlu bukti/validasi sebelum KPI ditampilkan. |
| `TTR_Customer` dan `TTR_END_TO_END` dari NOSSA | Contoh menunjukkan nilai berjalan `4.056`/`4.06` dan tipe `number`/`string`. Unit, pembulatan, dan clock basis belum diketahui. Ini hanya perlu diputuskan jika angka upstream tersebut akan ditampilkan/dipakai; tidak menghalangi compliance yang sudah memakai timestamp dan threshold. |
| Timestamp NOSSA tanpa offset dan ordering | `C_BOOKING_DATE` tanpa offset ditafsirkan sebagai WIB untuk kompatibilitas v2 (ADR-066), offset eksplisit dihormati. Provider ordering/version, pagination dan closed-window completeness tetap membutuhkan bukti upstream. |

Jangan menyetujui KPI berdasarkan nama field atau perilaku implementasi lama saja. Sampel golden input/output sintetis wajib dibuat setelah definisi disetujui.

### Bukti pembanding untuk aturan bucket Ticket Management dan Rekap Workorder

Ini pertanyaan klasifikasi operasional, bukan pertanyaan lifecycle, SLA, `source_vlookup`, atau masa simpan history. Saya menelusuri deskripsi rule `app/config/operational-buckets.ts`, generated SQL migration, classifier Rekap `lib/rekap/rekap-classify.ts`, dan ekspresi STORED GENERATED aktual dari `information_schema` MySQL lokal `dompis_db` (read-only, 2026-11-27). Perilakunya tidak seragam sehingga tidak aman memilih salah satu diam-diam. Metadata aktual mengonfirmasi bahwa ekspresi DDL memang dijalankan oleh schema lokal, tetapi belum menjadikannya definisi bisnis v3.

| Contoh sintetis | Deskripsi config | Generated SQL migration | Generated DDL aktif di MySQL lokal | Classifier Rekap lama |
|---|---|---|---|---|
| PROACTIVE, channel 28, flag TECHNICAL, jenis 1=UNSPEC, jenis 2=REGULER | Unspec | Tidak masuk Unspec (SQL memeriksa jenis 2); dapat jatuh tanpa bucket | Tidak masuk Unspec (ekspresi aktif memeriksa jenis 2); mungkin jatuh tanpa bucket | Unspec (memeriksa jenis 1; tidak memeriksa channel) |
| PROACTIVE, channel 28, flag TECHNICAL, jenis 1=SQM, jenis 2=SQM, tanpa SQM reason | Tidak masuk Proactive (config mensyaratkan channel 50/83) | Proactive | Proactive (ekspresi aktif memeriksa source/type/reason, tidak channel) | Proactive (channel tidak diperiksa) |
| CUSTOMER, jenis 1=REGULER, classification flag kosong | Tidak masuk Customer (config mensyaratkan TECHNICAL) | Customer | Customer (flag kosong tidak termasuk exclusion; ekspresi aktif tidak mewajibkan TECHNICAL) | Customer (flag tidak diwajibkan) |

#### Dampak pada snapshot MySQL yang terverifikasi

Empat kelompok diperiksa melalui reader SELECT-only. Perhitungan ini memakai trim dan pencocokan teks tanpa membedakan kapital, serta mengeluarkan path Obsolete. Kelompok ini adalah contoh terukur untuk membantu keputusan, dengan baseline dari nilai generated yang tersimpan. Hasilnya tidak mencakup seluruh perbedaan antarclassifier.

| Kelompok yang diuji | Jumlah | Bucket tersimpan |
|---|---:|---|
| PROACTIVE channel 28, TECHNICAL, jenis 1 Unspec tanpa label Unspec pada jenis 2 | 0 | — |
| PROACTIVE channel 28, TECHNICAL, jenis 1 SQM/SQM-CCAN, alasan update kosong | 2.198 | Seluruhnya Proactive. Jika v3 membatasi Proactive ke channel 50/83, kelompok ini keluar dari Proactive. Bucket barunya masih perlu ditentukan. |
| CUSTOMER Reguler/Regular, flag kosong atau NULL | 169.653 | 63 Customer, 6.753 Non Technical, 162.837 tanpa bucket. Syarat flag TECHNICAL atau penerimaan flag kosong akan memengaruhi keanggotaan. |
| PROACTIVE channel 50/83, TECHNICAL, jenis 1 SQM/SQM-CCAN, alasan update terisi | 1.209 | Seluruhnya SQM Update. Ini bukti parity untuk pilihan prioritas SQM Update pada overlap tersebut. |

**Keputusan pemilik (2026-11-29 WIB):** gunakan syarat Unspec, Proactive dan Customer serta precedence pada ADR-057. Selisih dengan bucket tersimpan di atas menjadi baseline rekonsiliasi. Fixture dan uji sebelum publikasi masih diperlukan.

## C. Master wilayah dan Workzone — C0C-03

**Pemetaan master yang sudah ditetapkan pemilik:** `region → region`, `branch → branch`, `area lama → service_area`, dan `service_area lama → workzone`; target v3 mengikuti susunan `Area → Region → Branch → Service Area → Workzone`. Tidak perlu meminta pemilik membuat crosswalk satu per satu untuk mengganti nama tabel/level. Implementasi harus memakai relasi parent yang ada dan mapping ini secara konsisten; jika schema atau data aktual menunjukkan perbedaan, catat sebagai temuan teknis untuk diperiksa, bukan meminta ulang keputusan struktur.

Untuk Workzone, aturan aman tidak memerlukan keputusan tambahan: semua ticket tetap dimigrasikan dan nilai aslinya dipertahankan. **391 key** cocok tepat ke master yang unik dan dapat dipetakan langsung. Jika kode tidak cocok (74 key/7.171 ticket) atau kosong (47 ticket), `workzone_id` dibiarkan kosong dan diberi penanda belum terpetakan; ticket tidak dihapus, tidak dipasangkan dengan tebakan, dan tidak muncul pada laporan/scope user biasa sampai Superadmin memperbaiki mapping. Kamus resmi hanya diperlukan jika nanti ingin memperbaiki 74 key tersebut; ini tidak menghalangi penyimpanan history. Jangan gunakan fuzzy match.

Bukti agregat terbaru (2026-11-27): 393/393 nonblank `service_area.nama_sa` unik setelah `UPPER(TRIM(...))`; 391/465 distinct nonblank ticket Workzone keys cocok tepat satu master, 74 tidak cocok, dan 47 ticket rows blank/null. 391 direct exact matches dapat dipakai; yang tidak cocok tetap unmapped. Kamus Workzone hanya dibutuhkan untuk perbaikan lanjutan, bukan untuk menghapus/memblokir ticket migration.

Acceptance: exact normalized key uniqueness dibuktikan; setiap mapped key menunjuk satu master Workzone dan parent chain sesuai mapping pemilik; unmatched/blank tetap tersimpan tanpa akses scope biasa; tidak ada scope grant yang melebar akibat mapping.

## D. Role, account, dan effective scope — C0C-04

Keputusan yang sudah tercatat dan tidak perlu diulang:

- `superadmin` memiliki kontrol penuh; User Management hanya untuk `superadmin`.
- `admin` berganti nama menjadi `team_leader`; `admin_branch` menjadi `officer`; role lainnya tetap memakai nama yang disetujui.
- `officer`, `team_leader`, dan `senior_leader` satu kelompok dan saat ini sama-sama belum diberi capability operasional.
- `helpdesk` dan `teknisi` ditunda; assignment teknisi tetap di luar scope.
- Untuk scope v3 saat ini, capability catalog yang disetujui hanya diberikan kepada `superadmin`; peran lain belum mendapat operational grant. `superadmin` memegang explicit global data scope dan menjadi satu-satunya role yang dapat mengatur global/hierarchical scope; audit reader juga hanya `superadmin`.

Aturan akses untuk scope aplikasi saat ini sudah cukup jelas: Superadmin punya kontrol penuh dan global; User Management hanya Superadmin; `officer`, `team_leader`, `senior_leader` satu kelompok dengan hak yang sama (saat ini belum diberi capability operasional); `helpdesk` dan `teknisi` ditunda. Akun hasil migrasi tidak otomatis aktif sebelum scope dan password aman tervalidasi. Cakupan lama dihitung dari grant per-user dan dibandingkan saat snapshot; user tanpa scope tetap tanpa akses, bukan diberi akses global.

Pekerjaan teknis berikut tidak meminta keputusan role baru:

| Pertanyaan | Keputusan pemilik |
|---|---|
| Validasi migrasi yang akan dijalankan pada snapshot terdaftar | Hitung union scope lama dari kolom langsung dan tabel grant, deduplikasi workzone, bandingkan per user dengan target, dan jangan aktifkan user jika ada scope yang tidak bisa dibuktikan. Ini pengujian parity, bukan minta pemilik memetakan setiap user satu per satu. |
| Audit metadata dan retention | Periode penyimpanan audit masih mengikuti keputusan retensi terpisah; tidak mengubah role scope migration. |

Acceptance migrasi: pada snapshot yang terdaftar, hitung effective leaf scope lama dari seluruh direct FK dan junction grants, role/global exceptions, lalu bandingkan per-user dengan target; semua privilege delta harus disetujui. Tidak ada aktivasi akun sebelum parity lolos.

## E. Field, eligibility, PII, dan archive — C0C-05

Validasi disposition untuk setiap 84 scalar field pada `Legacy-Field-Mapping.md` setelah source DDL/snapshot didaftarkan. Pilihan disposition menjelaskan lokasi dan bentuk penyimpanan, bukan apakah history boleh dihapus. Keputusan pemilik menetapkan semua nilai historis dipertahankan tanpa auto-expiry:

- `ticket_typed`: kolom kanonik; jelaskan transformasi, sumber waktu/tipe, null/invalid rule dan alasan produk.
- `archive_allowlisted`: payload historis terbatas; sebut field allowlist, role yang boleh mengakses, dan tujuan. Nilai ticket history tidak memiliki auto-expiry.
- `restricted_archive`: nilai historis disimpan terenkripsi dan dibatasi dari runtime/API umum; sebut role/operator pemulihan yang berwenang. Nilai ticket history tidak memiliki auto-expiry.
- `exclude_from_runtime`: field tidak dipromosikan ke fitur/query runtime, tetapi nilai aslinya tetap ada di arsip history. Ini bukan penghapusan.
- `derived`: aturan dan versi yang disetujui; jangan mengganti nilai historis secara diam-diam.

Schema Drizzle untuk tabel mapping lokal `source_vlookup` tersedia di `packages/db/src/schema.ts`. **Keputusan pemilik:** data tabel `source_vlookup` pada database legacy adalah sumber otoritatif untuk mengisi `jenis_tiket_1` dan `jenis_tiket_2` pada ticket, seperti aplikasi lama; checked-in seed bukan sumber pengganti jika berbeda. Hasil profiling lokal: 135 row, 20 customer-type key, 40 realm key, tanpa duplicate pada normalisasi yang diuji; seed berisi 134 row/19 customer-type key. Perbedaan itu akan diselesaikan dengan mengambil mapping dari snapshot database yang disetujui, bukan menebak baris tambahan. Hasil klasifikasi disimpan sebagai snapshot pada ticket agar perubahan mapping berikutnya tidak mengubah history diam-diam. Semua output lama `RESELLER` menjadi `INDIBIZ`. Rincian teknis ada di `Phase-0C-Legacy-Classification-TTR-Reference.md`.

### Bukti kebutuhan produk yang sudah ditemukan

Ini adalah daftar field kandidat yang harus dicocokkan secara teknis dengan `PRD.md`, DDL dan source snapshot. Ini **bukan** daftar pertanyaan keputusan baru untuk pemilik; keputusan bisnis yang sudah tercatat tidak dibuka ulang:

| Menu | Field/kelompok candidate untuk verifikasi teknis | Risiko/ketergantungan yang sudah diketahui |
|---|---|---|
| Ticket Management | incident/status/workzone; `operational_bucket`, `kpi_seg`, `jenis_tiket_1/2`, source/classification/customer/service fields; booking/TTR/SLA; flag dan annotation lokal | Predicate bucket/status/SLA berbeda antar jalur legacy; `status_update`, `pending_dompis`, dan SQM reason tidak dijamin NOSSA. Assignment/teknisi tidak boleh masuk scope produk. |
| Semesta | `reported_date`/`reported_at`; bucket/segment/type; workzone; `service_no`; GAMAS references | PRD/keputusan pemilik menetapkan basis `reported_date` dan default 30 hari bersama untuk ringkasan/grafik. Source lama berbeda (headline tanpa batas dan trend 7/30 hari); jangan bawa perbedaan itu. Gunakan lifecycle owner, bukan `status_update`. GAUL/recurring ditunda dari rilis awal. |
| Rekap Workorder | daily population; workzone/master; status; bucket/segment dan filter/drilldown dimensions | PRD menetapkan default active + closed hari ini; close-hour memakai `closed_at` WIB. Legacy menerima status unknown sebagai open di beberapa jalur. v3 harus memisahkan bucket count dari compliance, mempertahankan unknown, dan mengeluarkan technician metrics. |
| Detail WO HI | incident/status/workzone; reported, booking, resolved, closed timestamps; ticket type; age dan effective Max TTR | PRD menetapkan default active + closed hari ini; `reported_date` menjadi basis usia dan legacy date filter. Summary/list/export harus berbagi predicate. Jangan samakan Max TTR tampilan dengan compliance. Raw NOSSA TTR measure hanya perlu kontrak jika ditampilkan/dipakai. |

Rekomendasi sederhana: jangan buang nilai historis ticket. Simpan field yang dibutuhkan empat menu sebagai data ticket v3; simpan old-only/local/manual fields di `ticket_legacy_archive`; tidak sediakan archive reader UI/API/export pada rilis awal. Assignment teknisi dan tabel assignment lama tidak diaktifkan sebagai fitur.

Daftar kandidat pada mapping saat ini belum merupakan izin untuk mengekspos atau mempromosikan field ke runtime. Nilai historis ticket tetap disimpan; periksa khusus PII, free text, user/technician references, local/manual annotations, validation, pending, SLA/TTR historis, dan generated fields untuk menentukan transformasi serta pembatasan akses. Jangan menghapus atau mengubah nilai sumber saat proses normalisasi.

Interpretasi draft untuk initial v3 kini ditulis di `Legacy-Field-Mapping.md`: field legacy yang tidak dibutuhkan menu tetap disimpan archive-only pada scope awal; nilai sensitif tetap disimpan tanpa auto-expiry, tetapi tidak masuk runtime/API/export umum dan tidak memiliki reader aplikasi. Keputusan operator backup/pemulihan serta akses infrastruktur sudah dicatat; yang masih harus dibuktikan adalah implementasi archive terlindungi, enkripsi/backup, least-privilege, audit kontrol pemulihan, kelayakan dan transformasi tiap field terhadap snapshot/actual DDL. Belum ada field history yang dibuang; `exclude_from_runtime` berarti tidak dipromosikan ke data operasional, bukan menghapus nilai historis.

ADR-067 mengadopsi envelope AES-256-GCM untuk payload JSONB dan keyed HMAC untuk deteksi replay; ini memakai kolom yang sudah ada dan telah diuji dengan record sintetis. Ini belum mengizinkan historical write: key provider, penyimpanan key khusus migrasi/pemulihan, backup key, role operator yang dapat login, dan uji restore/decrypt masih harus dijalankan.

Ringkasan audit inventory (bukan approval): ada 84 field; setelah GAUL ditunda sesuai keputusan pemilik, draft mapping awal menunjuk 37 field ke kolom typed ticket, 8 field sensitif ke restricted/offline, dan 39 field lain ke archive/metadata/transform/review. Candidate schema masih memiliki kolom `gaul_count`; ini harus diselaraskan di Phase 0D tanpa menghilangkan nilai sumber dari archive. Delapan field sensitif yang ditandai saat ini: `contact_phone`, `contact_name`, `customer_name`, `sn_ont`, `alamat`, `teknisi_user_id`, `technician`, `manual_created_by`. Draft dapat berubah setelah actual DDL dan kebutuhan menu divalidasi.

| Keputusan umum | Keputusan pemilik |
|---|---|
| Archive legacy dan PII | **Ditetapkan:** seluruh data ticket historis dan original field values tetap disimpan tanpa penghapusan otomatis. Rilis awal tidak menyediakan archive reader UI/API/export; akses aplikasi tetap tertutup dan recovery mengikuti kontrol operator infrastruktur. Perubahan berikutnya yang membuka akses aplikasi memerlukan perubahan scope eksplisit. |
| Ticket manual/incident invalid | Jangan hapus diam-diam; valid masuk `tickets`, invalid/collision tetap dihitung dalam archive/quarantine dengan alasan. |
| Authoritative source mapping | **Ditetapkan pemilik:** tabel live `source_vlookup` legacy; bukan checked-in seed bila berbeda. Output `RESELLER` menjadi `INDIBIZ`. |
| Approver dan tanggal keputusan |  |

Acceptance: 84/84 row memiliki lokasi penyimpanan dan transform yang dapat diuji; tidak ada nilai historis yang dibuang; data sensitif dibatasi sesuai policy; golden fixture menunjukkan exact row accounting dan semua nilai sumber bisa direkonsiliasi.

## F. Registrasi sumber dan target — C0C-06

Jangan menaruh password, DSN, token, atau secret di lembar ini. Kirim secret melalui mekanisme lokal yang disetujui dan jangan masukkan ke Git/Handover.

| Registry item | Nilai non-secret yang diperlukan | Status/owner |
|---|---|---|
| Legacy MySQL source | MySQL 8.0.46; loopback `127.0.0.1:3306`; database `dompis_db` visible in the owner's phpMyAdmin; observed container label `mysql_baru`; bounded allowlist in `Database-Access.md`; observed principal `root@%` is overprivileged and is not a migration role | Owner-selected logical migration source; identity is registered for bounded read-only discovery. The encrypted snapshot, source restore and restricted reader were verified. The PostgreSQL migration target role remains open. No secret is recorded. |
| Consistent source snapshot | Snapshot ID/time, source schema hash, row manifest/count method, isolation/consistency method, backup location/restore evidence, retention | Pemilik menunjuk database MySQL `dompis_db` yang terlihat di phpMyAdmin sebagai sumber migrasi. Snapshot terenkripsi tercatat dan restore MySQL terisolasi lulus pada 2026-11-28. Lihat [registrasi capture](Database-Access.md#registered-capture--local-mysql-migration-snapshot-2026-11-28-wib) untuk time, scope, checksum, dan counts. |
| PostgreSQL development target | PostgreSQL 18.7; local Unix socket (configured port 5432); database `dompis_v3`; development environment; application owner; `public` schema; observed role `pakbreng` | Identity registered for local development metadata/synthetic access only. Role is verified SUPERUSER/CREATEDB/CREATEROLE/REPLICATION, so it is not an acceptable runtime/migration role. The isolated synthetic restore passed on 2026-11-28. A dedicated role for the actual migration target remains unregistered. `dompis_v3_dev` is absent. |
| Rollback/restore rehearsal | Procedure reference, backup verification, restore-test date/result, approver | Synthetic PostgreSQL restore passed on 2026-11-28. The approved legacy snapshot restored successfully to MySQL. Reconciliation of the historical PostgreSQL ETL remains pending. See [Phase 0D evidence](Phase-0D-Design-Readiness.md#addendum--isolated-restore-and-field-inventory-2026-11-28). |

Acceptance: source snapshot immutable dan dapat diidentifikasi; metadata/credential cocok dengan registry melalui target guard; read role tidak dapat menulis; target rehearsal terisolasi dan restore terbukti. Identitas server saja tidak cukup untuk mengizinkan ETL.

## Exit checklist Phase 0C — selesai 2026-11-30 WIB

- [x] C0C-01: sanitized `/nossa` open and `/nossa-closed` closed response pair recorded; 12 approved GETs reviewed; status/reopen/full-row refresh rules settled; scan inspector tests prove uncertain offset windows are not labeled complete. Upstream completeness during concurrent mutation remains a Phase 3B release gate; checkpoint must not advance for uncertain windows.
- [x] C0C-02: business rules, source_vlookup authority, F01/F03 buckets, Semesta 30-day range, GAUL/MTTR deferral, compliance denominator and date/population defaults are owner-approved and recorded. Full-snapshot candidate bucket delta is a migration reconciliation baseline, not a pending business decision or automatic rewrite. List/summary/drilldown parity is Phase 4 implementation acceptance. Additional KPIs not in PRD remain deferred. Raw NOSSA TTR units are not a compliance blocker.
- [x] C0C-03: master hierarchy applied to local `dompis_v3` and exact imported UUIDs and parents reconciled. The core ticket audit verified the NULL/out-of-scope disposition for unmatched or blank Workzones. A dictionary may repair the 74 unmatched keys later. See [Master Data Migration](Master-Data-Migration.md#5-approved-local-identity-and-hierarchy-import).
- [x] C0C-04: current role policy decided (Superadmin only operational/global grants; equal middle-role cohort has zero grants; Helpdesk/Technician deferred; imported users inactive until validated). Legacy scope parity is not required under the v3 policy.
- [x] C0C-05: all 84 legacy fields have a documented preservation/disposition; exact 84-field serializer passed a 1,087-row isolated sample; ADR-067 ciphertext envelope passed synthetic tests. Under the later owner decision ADR-078, archive-key recovery and production-history field reconciliation move to Phase 7. No archive reader is allowed in the initial release.
- [x] C0C-06: registered encrypted MySQL snapshot and isolated MySQL restore passed; isolated PostgreSQL restore passed; migration grants were exercised on an isolated target. Phase 3A ETL engineering/rehearsal is complete; persistent production history migration is deferred to Phase 7.
- [x] Security, rollback, test results, known risks, phase boundaries and next actions are recorded in Decision Log, Execution Readiness and Handover. This is discovery completion, not migration/sync/deployment approval.

Phase 0D design finalization ditutup pada 2026-11-30; lihat ADR-071. Phase 3A ETL engineering/rehearsal kemudian diselesaikan; sesuai ADR-078, pemindahan history lokal development ditunda dan migrasi history persisten menjadi gate Phase 7. Backup baru bukan prasyarat development yang disetujui pemilik. Jangan mengklaim scan NOSSA lengkap sebelum provider pagination/completeness gate Phase 3B lulus.
