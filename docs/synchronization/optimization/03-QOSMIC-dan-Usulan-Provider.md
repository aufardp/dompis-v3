# QOSMIC Metabase Bridge dan usulan untuk pengelola

Sumber bukti: [koleksi Postman](../../worker/metabase-bridge-qosmic.postman_collection.json), [Data Contract](../../Data-Contract.md), [analisis](../../worker/03-qosmic-api-analysis.md), [fixture sanitasi](../../Phase-0C-NOSSA-Incident-Fixture-Sanitized.json) dan [laporan probe](../API-Behavior-Report.md). Koleksi memuat lima request dan tidak memuat saved responses. Tidak ditemukan OpenAPI NOSSA dalam workspace. Dokumentasi menyatakan live query ke Metabase dengan scope REG-4/REG-5. Topologi data dan otoritas key aktual perlu konfirmasi pengelola.

| Endpoint | Bukti parameter dan batas | Kesimpulan |
| --- | --- | --- |
| GET `/nossa` | Collection menunjukkan `limit` tanpa tanggal dan `incident` tunggal; kontrak/validator mendukung `date_from`, `date_to`, `limit`, `offset`. Window filter pada Status_Date. Max limit 1.000, offset 5.000. `status` tidak terbukti. `service_no` dan `resource` melalui endpoint lain. | No-date saat ini hanya dipakai Discovery Head. Default filter implisit, retensi, inventaris Januari lengkap, dan perilaku offset 5.000 pada hasil unfiltered padat belum terbukti. Sampel Open memuat CLOSED sehingga lifecycle mengikuti isi. |
| GET `/nossa-closed` | Rentang Closed tanpa incident dibatasi hingga 31 hari, default 7 hari menurut dokumentasi dan floor 1 Jan 2026 pada date-window. Collection menyebut tabel sekitar 3,4 juta baris, bukan ukuran terkini. Exact lookup tidak ikut batas window. `limit/offset` dibatasi seperti window Open. Filter `status` tidak terbukti. | Verifikasi exact Closed untuk incident lama diketahui pernah berhasil. Ketuntasan Closed untuk semua incident, koreksi Closed dengan Status_Date tetap dan reopen lintas resource memerlukan comparator dan fixture. Jangan keliru memilih rentang Reported Date untuk perubahan status. |
| GET `/ticket-by-service` | Collection menyebut `service_no` 4–24 digit, `resource=all/nossa/nossa_closed`, periode opsional dari awal bulan berjalan hingga hari ini, tanpa batas 31 hari untuk filter layanan selektif. Pagination, status dan cardinality belum tervalidasi. | Kandidat diagnosis manual saja setelah persetujuan, role/scope dan perlindungan data. Endpoint di luar jalur ingestion dan scope produk yang disetujui saat ini. |

Max offset terbukti dapat diterima pada sampel window kosong; dua page 1.000 unik pernah terlihat di range Open. Probe mencatat banyak timestamp yang sama dan stabilitas lokal sampel singkat belum membuktikan ordering total atau snapshot saat data berubah. `meta.count` sering sama dengan panjang halaman, exact GAMAS memiliki variasi yang ditangani validator. Jangan menggunakannya sebagai total snapshot. Probe Closed pernah menemukan anak ketika halaman berikutnya di Open kosong. Alias relasi Induk_Gamas dan resource fallback divalidasi untuk mode GAMAS. Anak memiliki Incident sendiri, sehingga kemunculan anak saja tidak membuktikan observasi parent. Contoh exact di collection untuk audit kontrak dibaca tanpa mengulang identifier. Ukuran sampel historis Open sekitar 293 KB/100 row pada satu tes, bukan batas tetap. Full Open memakai cap body 8 MiB dan halaman 250 sebagai baseline runtime. Tidak ada bukti bulk exact multi-incident, field selection atau snapshot no-date.

### Jam dan versi

| Field | Penggunaan |
| --- | --- |
| Reported_Date | Waktu laporan. Berguna untuk memilih kohort lokal, filter UI dan SLA/TTR. |
| Status_Date | Waktu status dan sumbu filter upstream. Tidak merepresentasikan seluruh perubahan isi tiket. |
| Last_Update_Ticket | Sinyal perubahan record ketika valid. Belum tervalidasi sebagai cursor monoton, dan bisa sama/hilang. |
| Last_Work_Log_Date | Jam worklog, sinyal evaluasi field worklog. Jangan digunakan untuk mengurutkan seluruh transisi status. |
| Generated_at | Waktu envelope. Bukan versi individual ticket. |
| created_at / updated_at lokal | Waktu lifecycle row lokal, berasal dari insert/update, bukan waktu perubahan NOSSA. |
| verified_at | Waktu pemeriksaan lokal diterima, dapat diperbarui tanpa versi konten berubah sesuai policy Watch. |
| first_source_seen_at | Waktu pertama DOMPIS merekam observasi sumber, dapat berbeda dari kelahiran tiket atau pencatatan legacy. |

Parser existing menerima offset eksplisit, menerapkan default WIB untuk offsetless sesuai kebijakan proyek dan menjaga enam digit pecahan. Null, invalid dan missing diperlakukan sesuai field. Penggunaan Date.parse pada jalur tertentu mengurangi presisi hingga milidetik. Bound provider inclusivity pada pecahan, ordinal ties, midnight WIB dan end-of-day perlu bukti tambahan. Source delay dan usia reported/status dipisahkan dari usia verifikasi.

### Probe opsional yang memerlukan persetujuan tersendiri

Maksimal **12 GET fisik**, serial dan maksimal 1/menit dalam slot background gate yang sama, tanpa retry/redirect, timeout maksimal 15 detik atau slack lebih pendek, payload capped dan tanpa ingestion. Pakai kredensial uji scope Area-3 yang sah dan contoh incident internal yang sudah dikonfirmasi operator. Bila gate staging tidak berbagi traffic key produksi secara aman atau temporal slack tidak tersedia, tunda. Hentikan pada 401, 429, 5xx atau timeout berulang. Catat status, jumlah byte, durasi, offset/count, min/max Status_Date, collision/ties, dan perbandingan agregat hashed dalam memori. Jangan simpan nomor incident, service atau raw payload.

| GET | Sampel dan tujuan |
| --- | --- |
| 1–4 | Open no-date limit 250 dengan offset 0, ulangan 0, 250 dan 5.000. Ukur ukuran, kemiripan set, ordering dan respons mendekati ceiling. Sampel ini tidak membuktikan inventaris lengkap. |
| 5–8 | Dua tiket confirmed open dengan usia Januari dan bulan lebih baru. Per tiket, exact Open dan range Open sempit berdasarkan Status_Date fixture. Bedakan exact tersedia dari keterjangkauan range. |
| 9–10 | Satu confirmed Closed yang dilaporkan Januari. Exact Closed dan range berdasarkan Status_Date Closed untuk menguji beda kohort. |
| 11–12 | Dua range bersebelahan sekitar midnight WIB pada satu resource dengan sampel yang diketahui. Bandingkan overlap boundary dan presisi. Bila sumber sampel belum ada, tandai blocked. |

Jangan gunakan probe kecil untuk menaksir p99 atau memaksa 429. Jika belum cukup, minta bukti resmi provider atau ekspor snapshot; tidak memperpanjang budget otomatis.

## Usulan kontrak untuk pengelola QOSMIC

Semua kontrak berikut bersifat proposal. Endpoint existing tetap berjalan dan klien lama tidak harus berubah.

| Prioritas | Usulan kontrak dan kebutuhan bisnis | Manfaat dan perhatian di provider |
| --- | --- | --- |
| 1 | **Lightweight active incident inventory**. Snapshot ID dengan scope, `as_of`, TTL/retensi, daftar incident/status/version minimal, `has_more`, `next_cursor`, dan count total stabil jika biaya layak. Gunakan ordering total `(status_date, incident)` atau kunci unik ekuivalen dan definisikan null/ties. | Bisa membandingkan inventory tanpa memindai payload. Pertimbangkan view/index terarah, snapshot materialized yang bounded dan rate cost sesuai ukuran. Pertahankan GET list lama. |
| 1 | **Batch exact lookup**. Daftar incident unik dengan ukuran tersertifikasi; hasil per incident berisi found/missing/forbidden/conflict, sumber, dan apakah match parent/child. Cursor khusus jika anak banyak. Batas request dihitung bersama kuota existing dengan biaya per batch terdokumentasi. | Menurunkan request backlog dengan ukuran respons terkendali. Gunakan lookup terindeks dan hard cap. Jangan mengembalikan baris scope lain atau memberi beda pesan yang membocorkan scope. Tambahkan mode/version baru dan pertahankan exact lama. |
| 1 | **Change feed dengan sequence monoton**. Cursor opaque, order stabil, versi sumber per incident, jenis perubahan termasuk reopen/field-only, `has_more`, `next_cursor`, retensi dan aturan resume bila cursor kedaluwarsa. | Memulihkan gap dan menangkap worklog/detail tanpa status berubah. Sediakan indeks sequence atau log perubahan dari sumber, batas retention/cost, replay idempoten. Port lama tetap menjadi fallback. |
| 2 | **Filter Last_Update_Ticket dan field selection**. Bila change feed belum tersedia, definisikan timezone, arah update, null, tie-breaker, batas inclusivity dan scope. Tawarkan proyeksi field yang eksplisit. | Mengurangi transfer dan memungkinkan audit detail tambahan. Ukur biaya proyeksi/index dan definisikan semantik null/missing. Filter ini tetap bukan jaminan sequence monoton kecuali diuji dan dijanjikan. |
| 2 | **Relasi GAMAS eksplisit**. Lookup parent dan children dengan pagination khusus, scope dan cardinality jelas; definisikan first/terminal page serta perubahan relasi. | Menghindari fallback ambigu. Provider dapat memakai index parent/child yang sesuai dan menghindari join lebar. Pertahankan alias existing sampai versi pengganti tersedia. |
| 2 | **Dokumentasi retensi, kuota, snapshot dan error**. Sebutkan default filter no-date, batas Closed list vs exact, tie-break ordering, per-key consumers, aturan 429/Retry-After, total versus page count, dan kontrak invalid date/2026 floor. | Mengurangi retry sia-sia dan klaim data lengkap yang keliru. Dokumentasi bersifat additive, dapat digunakan tanpa perubahan server besar. |
| 3 | **Webhook/change notification**. Notifikasi ringkas dengan cursor untuk fetch via gate, replay dan retensi yang dinyatakan, kontrol autentikasi serta redelivery. | Mengurangi discovery latency bila tersedia. Approach hanya dipertimbangkan setelah feed/idempotensi matang. Dokumen ini tidak mengaktifkan integrasi atau mengirim pesan eksternal. |
