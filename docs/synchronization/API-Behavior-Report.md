# DASE — Bukti kontrak dan batas upstream

Status **PARTIAL**. Audit ini menggabungkan [hasil probe sebelumnya](../Data-Contract.md), [fixture sintetis](Sync-Benchmark-Report.md), serta dua sesi observasi live dengan budget yang terpisah. Sesi pertama (2026-12-04) disetujui maksimal 12 dan memakai 11 GET. Sesi kedua (2026-12-07) disetujui maksimal 20 dan memakai 20 GET; driver menggunakan 10 detik minimum antar request, tanpa retry, dan tidak menyimpan payload. Worker development lama tetap berjalan, sehingga traffic yang dibuat worker tidak termasuk hitungan probe ini dan total pemakaian key provider selama pengukuran tidak diketahui.

| Perilaku | Bukti tersedia | Batas |
|---|---|---|
| Envelope dan limit/offset | Sampel kedua resource, `meta.count == data.length` pada sampel; fixture memverifikasi metadata dan incident correlation. | Tidak ada total snapshot. Alias resource selain yang terdokumentasi belum terbukti untuk setiap mode. |
| Urutan dan perubahan halaman | Probe sebelumnya mendapati pergeseran open dan regresi Status_Date; beberapa jendela pendek stabil. | Urutan yang stabil pada sampel tidak menjamin coverage, bahkan dengan tie-breaker jika isi result berubah. |
| Batas waktu | Probe sebelumnya mengembalikan row tepat pada second yang di-query; nilai timestamp ber-offset pada sampel. | Fractional-second, floor lintas tahun, NULL, future date, timezone formal dan batas inklusif seluruh variasi belum terbukti. WIB pada offsetless adalah kebijakan aplikasi. |
| Exact dan GAMAS | Pemilik mengonfirmasi respons fallback yang dibagikan berlaku untuk lookup parameter `incident` di `/nossa` maupun `/nossa-closed`. Respons menunjukkan `matched_by=induk_gamas`, `is_induk=true`, `meta.is_induk=true`, dan dua anak dengan `Induk_gamas` yang sama dengan parent. Parser/client menguji kedua endpoint dan mempertahankan endpoint yang diminta terpisah dari `resource` teramati. | Agent tidak mengulang GET. Page lanjutan, jumlah anak di luar page pertama, parent lawas, dan cakupan keseluruhan belum diverifikasi. Probe agent sebelumnya pada kandidat lain hanya menemukan exact match. |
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

## Kontrak upstream yang perlu diminta

Untuk cakupan snapshot, minta cursor yang diikat ke snapshot stabil dan tie-breaker unik `(Status_Date, Incident)` dengan `has_more/next_cursor`. Untuk perubahan yang tidak menggeser Status_Date, minta sequence perubahan monoton atau feed dengan retention/replay yang terdokumentasi termasuk koreksi dan tombstone. GAMAS memerlukan mode parent eksplisit serta paginasi anak yang bisa divalidasi. Lookup historis exact membantu incident yang sudah diketahui, tetapi tidak menemukan incident tak dikenal sebelum floor. Rekomendasi ini bukan kemampuan provider saat ini.

Referensi teknis [PostgreSQL LIMIT/OFFSET](https://www.postgresql.org/docs/18/queries-limit.html), [HTTP Retry-After](https://www.rfc-editor.org/rfc/rfc9110.html#name-retry-after) dan [HTTP 429](https://www.rfc-editor.org/rfc/rfc6585.html#section-4). Dokumentasi PostgreSQL menjelaskan kebutuhan ordering yang unik untuk subset konsisten, bukan kontrak storage internal provider.
