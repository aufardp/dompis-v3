# DASE — Bukti kontrak dan batas upstream

Status **PARTIAL**. Audit ini menggabungkan [hasil probe sebelumnya](../Data-Contract.md), [fixture sintetis](Sync-Benchmark-Report.md), dan enam episode probe live terkontrol. Probe keenam mengonfirmasi halaman kosong NOSSA pada offset 2 untuk satu parent. NOSSA Closed masih mengembalikan child sampai offset 5. Anggaran probe terakhir delapan GET telah habis. Worker development lama tetap berjalan saat probe sehingga traffic key provider di luar driver tidak dapat dihitung.

### Probe terminal GAMAS — 2026-12-08 WIB

Pemilik menyetujui maksimum delapan GET. Driver memakai parent sampel sebelumnya dengan `limit=1`, satu request pada satu waktu, jeda minimal 10 detik, timeout 15 detik, batas respons 1 MiB, tanpa retry atau redirect. Delapan response berstatus 200. Output hanya memuat status, hitungan, dan hasil perbandingan agregat.

| Endpoint | Offset yang diperiksa | Hasil |
|---|---|---|
| `/nossa` | 2, 2, 1, 1 | Offset 2 dua kali kosong dengan `meta.count=0` dan tanpa marker fallback. Offset 1 dua kali mengembalikan child yang sama dengan relasi parent valid dan `meta.count=1`. |
| `/nossa-closed` | 2, 3, 4, 5 | Empat child berbeda dengan relasi parent valid. Masing-masing halaman melaporkan `meta.count=1` meski offset bertambah. Halaman terminal belum ditemukan. |

Bukti ini mengonfirmasi batas yang teramati untuk sampel NOSSA dan bahwa `meta.count=1` tidak dapat dipakai sebagai total seluruh hasil NOSSA Closed. Offset 6 ke atas pada closed belum diperiksa. Seluruh budget probe telah dipakai. Kelengkapan scan saat data berubah tetap memerlukan jaminan provider atau mekanisme rekonsiliasi yang setara.

| Perilaku | Bukti tersedia | Batas |
|---|---|---|
| Envelope dan limit/offset | Sampel kedua resource, `meta.count == data.length` pada sampel. Pemilik membagikan satu parent fallback berisi dua anak; ini contoh cardinality, bukan jumlah tetap. Fixture sintetis memverifikasi halaman dengan 1, 2, dan 5 anak serta `meta.count` yang lebih besar dari data page pada offset lanjutan. | Semantik aktual `meta.count` (jumlah baris page atau total hasil) belum dibedakan oleh observasi live. Implementasi hanya memvalidasi integer aman `>= data.length`; count tidak dipakai untuk menandai akhir atau kelengkapan. Tidak ada total snapshot. Alias resource selain yang terdokumentasi belum terbukti untuk setiap mode. |
| Urutan dan perubahan halaman | Probe sebelumnya mendapati pergeseran open dan regresi Status_Date; beberapa jendela pendek stabil. | Urutan yang stabil pada sampel tidak menjamin coverage, bahkan dengan tie-breaker jika isi result berubah. |
| Batas waktu | Probe sebelumnya mengembalikan row tepat pada second yang di-query; nilai timestamp ber-offset pada sampel. | Fractional-second, floor lintas tahun, NULL, future date, timezone formal dan batas inklusif seluruh variasi belum terbukti. WIB pada offsetless adalah kebijakan aplikasi. |
| Exact dan GAMAS | Fallback teramati pada kedua endpoint. Probe alias-aware memvalidasi `Induk_gamas` dan `Induk_Gamas`. Untuk parent sampel, NOSSA berulang kali kosong pada offset 2. NOSSA Closed masih berisi child valid sampai offset 5. | Halaman terminal Closed, total anak, parent lawas, dan kelengkapan scan keseluruhan belum diverifikasi. |
| Status dan clocks | NOSSA pernah berisi CLOSED. Observasi lama belum membuktikan source version. | Reopen, perubahan non-status, koreksi timestamp sama, dan publication delay butuh longitudinal sampling. generated_at hanya metadata envelope. |
| Transport | Worker memiliki batas konservatif dan observasi agregat kegagalan transport dari PostgreSQL. | Attempts, RTT, response bytes dan distribusi delay tidak tersedia. Jangan hitung p99 dari probe kecil atau menyimpulkan rate limit dari kegagalan transport. |

## Probe live yang disetujui — 2026-12-04 WIB

Worker lokal menyelesaikan run yang sedang berjalan lalu dihentikan secara graceful. Probe memeriksa tidak ada sesi `dompis_worker` sebelum mengirim GET. Driver sementara menggunakan konfigurasi credential project di memori, spacing minimal 6,5 detik, timeout 15 detik, dan tanpa retry. Worker dikembalikan dari worktree dan file environment yang sama. Query PostgreSQL read-only setelah restart menemukan satu sesi worker dan satu run open baru. Probe tidak memanggil writer.

| GET | Endpoint dan cek | Hasil | Waktu respons lengkap | Byte body |
|---:|---|---|---:|---:|
| 1 | NOSSA, offset 0 limit 100 | 100 unik, 46 timestamp berulang | 1.001 ms | 292.971 |
| 2 | NOSSA, ulang offset 0 | 100/100 identik sebagai himpunan | 744 ms | 292.971 |
| 3 | NOSSA, offset 100 limit 100 | 100 unik, 0 overlap dengan page awal, 51 timestamp berulang | 789 ms | 294.142 |
| 4 | NOSSA, start=end pada satu detik sampel WIB, limit 1 | 1 row | 654 ms | 3.341 |
| 5–7 | NOSSA Closed, offset 0, ulang 0, lalu 100, limit 100 | Tiga halaman kosong pada window yang sama | 307 / 277 / 265 ms | 287 / 287 / 289 |
| 8 | NOSSA, exact lookup tiket dari closed, limit 1 | Kosong | 5.225 ms | 237 |
| 9 | NOSSA, lookup referensi parent lama, `date_from=2026-01-01` | Kosong | 834 ms | 264 |
| 10 | NOSSA Closed, exact lookup yang sama | Satu incident cocok persis | 300 ms | 2.877 |
| 11 | NOSSA Closed, lookup referensi parent lama dengan tanggal yang sama | Satu incident cocok persis; `is_induk` tidak true dan tidak ada bukti anak | 288 ms | 3.292 |

Semua 11 GET mengembalikan HTTP 200, `ok=true`, resource sesuai, `meta.count=data.length`, limit/offset sesuai, dan filter berbentuk object. Sampel 303 observasi termasuk pembacaan ulang membawa `Status_Date` ber-offset, tanpa pecahan detik yang teramati, dan `Last_Update_Ticket` berbentuk string. Tidak ada regresi timestamp **di dalam** halaman. Probe repetisi membandingkan himpunan, tanpa membandingkan urutan incident di antara timestamp yang sama atau menjamin tidak ada record yang terlewat. Waktu dari start fetch sampai seluruh body terbaca 265–5.225 ms, median 654 ms dari campuran request ini. Ukuran body dibaca setelah decoding transport oleh Fetch, bukan pengukuran byte di jaringan. Ukuran sampel tidak memadai untuk p95/p99 maupun kesimpulan rate limit.

Reproduksi sampel baru hanya dalam budget yang disetujui. Patok kedua endpoint pada jendela 10 menit yang berakhir 60 detik sebelum probe. Ulangi limit 100 pada offset 0, lalu offset 100. Untuk endpoint yang memiliki sampel dengan offset waktu eksplisit, turunkan timestamp pertama ke detik WIB dan kirim batas bawah/atas yang sama pada limit 1. Closed tidak memiliki anchor pada window ini, sehingga GET batas closed dilewati dan sesi memakai 11 dari maksimum 12. Pilih target exact dari tiket closed terbaru lokal dan referensi parent dari child legacy yang dilaporkan antara Januari dan sebelum Juni 2026. Ambil referensi dengan query parameter tetap dalam sesi read-only dan jangan simpan identitas atau payload. Driver sesi berada di `/private/tmp/dompis-dase-probe-12.ts`.

Hasil lookup referensi lama dalam probe agent membuktikan exact match pada kode yang dirujuk sebagai parent oleh data lokal; hasil itu sendiri bukan fallback. Secara terpisah, pemilik memberikan response parent fallback dan mengonfirmasi perilaku itu muncul pada kedua endpoint saat `incident` dikirim. Envelope contoh memuat `resource=nossa`; bila sumber request adalah `/nossa-closed`, kode mempertahankan `requestedResource=nossa_closed` dan melaporkan `observedResource=nossa`. Metadata parent dan referensi pada dua child konsisten. Agent tidak mengirim GET ulang dan tidak menyimpan payload mentah atau identitas. Bukti ini memastikan fallback dapat terjadi pada kedua jalur, tetapi tidak membuktikan bahwa dua anak adalah seluruh relasi atau page berikutnya konsisten. Paginasi anak, batas historis bulk, exact historis sebelum floor, fractional precision, midnight boundary, dan offset 5000 masih perlu bukti terpisah.

## Probe live kedua — budget tambahan maksimal 20 GET, 2026-12-07 WIB

Driver dibatasi hard cap 20, spacing minimum 10 detik, timeout 15 detik, tanpa retry, dan hanya mencetak metadata agregat. Pemilihan exact incident dan kandidat parent memakai query PostgreSQL read-only dengan batas statement 3 detik; nilai incident tidak dicetak atau disimpan. Payload response hanya berada di memori selama proses. Tidak ada mutasi ticket atau checkpoint. Karena worker tetap berjalan, hasil timing mengukur masing-masing probe tetapi bukan seluruh traffic key provider.

| Probe | Hasil terukur | Interpretasi |
|---:|---|---|
| 1–4 | NOSSA recent 10-minute sample, limit 100: 100 unik; pengulangan memberi set yang sama (overlap 100); offset 100 memberi 100 unik tanpa overlap. Ada 67 timestamp berulang per halaman; tidak ada regresi urutan Status_Date. Query tepat satu detik memberi 1 row. | Konsisten pada sampel ini; timestamp ties tetap tidak punya ordering unik yang dapat dibuktikan. |
| 5–8 | NOSSA Closed: 28 row; pengulangan identik; offset 100 kosong; query satu detik memberi 1 row. Metadata count, limit dan offset cocok dengan response. Driver bagian ini tidak membandingkan timestamp row hasil dengan bound satu detik. | Page repeat stabil pada sampel; tidak membuktikan closed history lengkap atau inclusivity row secara langsung. |
| 9–10 | Exact incident dari kandidat closed lokal: NOSSA kosong; NOSSA Closed mengembalikan incident persis yang diminta. | Endpoint sumber berbeda untuk incident ini; absence di NOSSA tidak boleh mengubah status atau menghapus ticket. |
| 11–12 | Kandidat referensi parent yang tidak ada sebagai incident kanonik lokal: NOSSA kosong; NOSSA Closed mengembalikan exact incident (`exactIncidentReturned=true`, `is_induk=false`, `matched_by=incident`). | Auto-fallback ke anak GAMAS belum terbukti; provider menemukan exact record. |
| 13 | NOSSA Closed bulk request untuk seluruh hari 2025-12-31 mengembalikan HTTP 422. | Mendukung historical floor bulk yang didokumentasikan; response body tidak disimpan sehingga error envelope detail tidak dicatat. |
| 14–16 | NOSSA limit 1000 pada recent 10-minute window mengembalikan 1000 unik, `meta.count` sama dengan panjang page; second-bound dan date-only query masing-masing memberi 1 row yang Status_Date-nya berada dalam bounds. Tidak ada fractional seconds; seluruh timestamp sampel ber-offset. | Limit maksimum diterima. Satu halaman penuh dapat jenuh; query berikutnya diperlukan untuk menilai hasil lanjutan. |
| 17–18 | NOSSA Closed limit 1000 dan offset 5000/limit 1 pada recent window sama-sama HTTP 200 dengan 0 row; response offset cocok. | Offset 5000 diterima pada window kosong ini saja; belum menguji ceiling di window padat. |
| 19–20 | NOSSA pada recent 10-minute window, limit 1000 offset 0 dan 1000: masing-masing 1000 incident unik, metadata cocok, tanpa overlap. | Sekurangnya 2000 row dapat dibaca dalam dua page pada sampel. Ini bukan bukti snapshot/coverage: data dapat berubah selama pagination, offset 2000 tidak diuji, dan tie ordering tidak deterministik. |

Total 20 GET terkontrol: 19 HTTP 200 dan satu HTTP 422 yang diharapkan untuk historical floor. Tidak ada retry. Latency per probe tercatat pada stdout run, sekitar 0,15–1,32 detik untuk request yang selesai. Hasil ini bukan p50/p95/p99 atau rate-limit test. Tidak ada traffic API yang dimulai oleh benchmark selain 20 request tersebut; worker lama terus berjalan secara terpisah.

Driver probe sekali pakai dibersihkan setelah budget habis agar tidak dapat dijalankan ulang tanpa persetujuan dan hitungan baru. Implementasi yang dipakai hanya memuat environment yang ada, memakai hard cap, tanpa retry, dan tidak menyimpan credential/payload. Respons pemilik yang dibagikan setelah probe menjadi bukti observasional fallback anak, tetapi belum menggantikan verifikasi live terkontrol atau pengujian paging. Hasil GAMAS tetap **PARTIAL**. Probe berikutnya perlu mengukur page lanjutan dan mengulang parent yang sama hanya setelah budget baru disetujui.

## Percobaan probe ketiga — budget 8 GET, path salah, 2026-12-07 WIB

Pemilik mengizinkan delapan GET untuk parent GAMAS yang telah diberikan, dengan `limit=1`, `offset=0/1`, kedua endpoint, dan satu pengulangan. Driver mengirim tepat delapan request berurutan, jarak minimal 10 detik, timeout 15 detik, tanpa retry dan tanpa mengikuti redirect. Semua mendapat HTTP 404; tidak ada response JSON atau baris ticket. Karena itu tidak ada hasil untuk mengukur pagination, repeatability, relasi anak, atau `meta.count`.

Penyebabnya adalah kesalahan path pada driver sementara: ia memanggil `/nossa` dan `/nossa-closed` pada root origin. Path API yang dibentuk implementasi adalah `/api/metabase-bridge/nossa` dan `/api/metabase-bridge/nossa-closed`. Percobaan sandbox awal memberi TypeError tanpa respons; delapan HTTP 404 di atas adalah hasil dari pengulangan eskalasi. Ini bukan kegagalan endpoint NOSSA yang benar dan tidak mengubah kontrak yang sudah diketahui.

Budget delapan GET yang baru saja disetujui telah digunakan sebagai delapan pemanggilan HTTP 404. Tidak ada GET tambahan setelahnya. Verifikasi yang dimaksud memerlukan budget baru untuk mengulang dengan path yang benar; sampai itu terjadi, API/GAMAS tetap **PARTIAL** dan provider pagination/completeness **NOT VERIFIED**. Tidak ada payload, incident anak, credential, atau personal data yang disimpan. Handler produksi dan worker tidak diubah.

## Probe live keempat — pagination parent GAMAS, path benar, budget 8 GET, 2026-12-07 WIB

Pemilik menyetujui budget baru delapan GET setelah kesalahan path pada percobaan sebelumnya. Driver memakai path penuh `/api/metabase-bridge/nossa` dan `/api/metabase-bridge/nossa-closed`, `limit=1`, offset 0 dan 1, lalu mengulang empat kombinasi yang sama. Request serial, spacing minimum 10 detik, timeout 15 detik, tanpa retry dan tanpa redirect. Tepat delapan response HTTP 200 diterima.

| Endpoint | Offset 0 | Offset 1 | Ulangan | Marker |
|---|---|---|---|---|
| NOSSA | 1 row, `meta.count=1` | 1 row, `meta.count=1` | Kedua halaman hash identik dengan masing-masing ulangan; hash offset 0 dan 1 berbeda | `resource=nossa`, `matched_by=induk_gamas`, `is_induk=true` |
| NOSSA Closed | 1 row, `meta.count=1` | 1 row, `meta.count=1` | Kedua halaman hash identik dengan masing-masing ulangan; hash offset 0 dan 1 berbeda | `resource=nossa_closed`, `matched_by=induk_gamas`, `is_induk=true` |

Empat response per endpoint semuanya melaporkan limit/offset yang diminta. Bukti ini menunjukkan kedua endpoint menerima offset page untuk parent fallback dan hasil yang disampling stabil pada pengulangan singkat; sekurangnya dua row berbeda dikirim untuk tiap endpoint. `meta.count=1` muncul pada page limit 1 di offset 0 dan 1, sehingga tidak bertindak sebagai total anak. Ini tidak membuktikan page offset 2 kosong, jumlah total anak, snapshot stability, atau kelengkapan saat data berubah.

Driver menghitung pertautan parent dengan memeriksa properti `Induk_gamas` saja. Pemeriksaan itu cocok pada response NOSSA, tetapi tidak pada NOSSA Closed. Karena contract DOMPIS mengenali juga alias `Induk_Gamas`, hasil ini **tidak cukup** untuk menyatakan relasi closed mismatch; alias kedua tidak diperiksa dan payload tidak disimpan. Perlu probe lanjutan yang alias-aware jika relasi row pada closed harus dibuktikan secara live. Resource pada probe ini `nossa_closed`, berbeda dari contoh owner sebelumnya yang menggunakan `nossa`; client tetap memisahkan resource yang diminta dari resource yang diamati.

Hash incident turunan digunakan untuk membandingkan halaman dan dikeluarkan di output probe; tidak ada incident mentah, ID anak, payload, atau credential di output. Hash tidak disalin ke repository docs. Delapan GET tersebut menghabiskan budget baru; tidak ada request tambahan. API behavior untuk dua offset awal kini teramati, tetapi complete child pagination/coverage tetap **PARTIAL / NOT VERIFIED**.

## Probe live kelima — verifikasi alias relasi NOSSA Closed, budget 4 GET, 2026-12-08 WIB

Pemilik mengizinkan empat GET tambahan untuk NOSSA Closed: `limit=1`, offset 0 dan 1, lalu satu pengulangan per offset. Semua empat request ke path contract yang benar mendapat HTTP 200; spacing minimum 10 detik, timeout 15 detik, tanpa retry/redirect.

Semua response menyatakan `resource=nossa_closed`, `matched_by=induk_gamas`, `is_induk=true`, envelope `induk_gamas` cocok dengan request, `meta.limit/offset` sesuai dan satu row per page. Kedua offset memiliki hash row berbeda; pengulangannya identik. Row menggunakan alias `Induk_Gamas` (bukan `Induk_gamas`) dan nilai yang dinormalisasi cocok dengan parent yang dicari. Incident row berbeda dari parent, sehingga dua page yang diperiksa memang anak. Ini mengonfirmasi alias yang sudah didukung `readNossaRowAliases`; tidak perlu perubahan parser.

`meta.count=1` pada kedua page tetap hanya sama dengan row count page satu baris. Offset 2 belum diperiksa; jumlah total anak dan complete set tetap **NOT VERIFIED**. Payload/ID tidak dicetak atau disimpan; hash hanya dipakai di memori. Budget empat GET ini habis dan tidak ada request lanjutan.

## Backfill lokal terbatas — worklog Validasi, budget 8 GET, 2026-12-09 WIB

Pemilik menyetujui maksimal delapan exact incident GET untuk mengisi data uji lokal. Setelah readiness worker diperbaiki dengan grant minimum `sync_request_gate`, delapan request serial ke `/nossa` memakai `limit=1`, `offset=0`, timeout 15 detik, cap respons 1 MiB, tanpa retry/redirect, melalui durable request gate enam GET per menit. Semua delapan respons HTTP 200, exact incident match, dan lolos projection. Kolom worklog non-null pada delapan row dan semuanya menghasilkan marker `Tech Closed` pada status yang memenuhi rule Validasi. Delapan row disimpan via writer canonical; run dicatat `partial` karena exact lookup tidak membuktikan coverage. Tidak ada ID, teks, payload, atau credential dicatat. Budget 8/8 habis; tidak ada request tambahan.

## Kontrak upstream yang perlu diminta

Untuk cakupan snapshot, minta cursor yang diikat ke snapshot stabil dan tie-breaker unik `(Status_Date, Incident)` dengan `has_more/next_cursor`. Untuk perubahan yang tidak menggeser Status_Date, minta sequence perubahan monoton atau feed dengan retention/replay yang terdokumentasi termasuk koreksi dan tombstone. GAMAS memerlukan mode parent eksplisit serta paginasi anak yang bisa divalidasi. Lookup historis exact membantu incident yang sudah diketahui, tetapi tidak menemukan incident tak dikenal sebelum floor. Rekomendasi ini bukan kemampuan provider saat ini.

Referensi teknis [PostgreSQL LIMIT/OFFSET](https://www.postgresql.org/docs/18/queries-limit.html), [HTTP Retry-After](https://www.rfc-editor.org/rfc/rfc9110.html#name-retry-after) dan [HTTP 429](https://www.rfc-editor.org/rfc/rfc6585.html#section-4). Dokumentasi PostgreSQL menjelaskan kebutuhan ordering yang unik untuk subset konsisten, bukan kontrak storage internal provider.
