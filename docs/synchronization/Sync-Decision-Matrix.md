# DASE — Phase C, trade-off pagination

Eksperimen offline membandingkan empat strategi pada tujuh fixture dengan ground truth identik per skenario. Offset dan split pada ceiling menggunakan driver repo. Dua split lebih awal adalah prototype dalam harness, dengan window inklusif per detik dan maksimum 16 window. Fixture shift menghapus baris pertama setelah request pertama. Fixture fractional memakai timestamp .500 dan model provider dengan batas upper literal. Semantik tersebut belum terbukti pada QOSMIC.

```sh
bun --no-env-file scripts/benchmark-sync-window-strategies.ts
```

Tiga pengulangan menghasilkan 28 hasil identik. Format sel di bawah **GET / jumlah tiket hilang** terhadap himpunan awal.

| Fixture | Offset | Split saat ceiling, baseline | Split setelah 1 halaman penuh | Split setelah 2 halaman penuh |
|---|---:|---:|---:|---:|
| Renggang, 220 tiket | 1 / 0 | 1 / 0 | 1 / 0 | 1 / 0 |
| Menengah, 1.200 tiket | 2 / 0 | 2 / 0 | 3 / 0 | 2 / 0 |
| Padat merata, 11.200 tiket | 6 / 5.200 | 18 / 0 | 23 / 0 | 30 / 0 |
| Burst terkonsentrasi, 7.000 tiket | 6 / 1.000 | 28 / 0 | 13 / 0 | 16 / 0 |
| Satu detik jenuh, 6.100 tiket | 6 / 100 | 27 / 100 | 12 / 100 | 15 / 100 |
| Halaman bergeser, 1.200 tiket | 2 / 1 | 2 / 1 | 7 / 0 | 2 / 1 |
| Batas pecahan detik, 3.200 tiket | 3 / 400 | 3 / 400 | 7 / 800 | 6 / 400 |

Semua hasil tetap coverage provisional. Pada burst, split setelah satu halaman penuh membaca 10.000 baris, dibanding 25.000 pada baseline. Pada data padat merata, baseline membaca 17.200 baris, dibanding 18.200 pada split setelah satu halaman. Di fixture fractional, batas detik literal mengecualikan row .500 di akhir window. Split membuat lebih banyak batas dan karena itu dapat kehilangan lebih banyak row. Gap ini tidak selalu memicu `split_required`. Satu run moving window yang kebetulan pulih juga belum membuktikan kestabilan strategi.

## Sinyal kuantitatif sebelum skor akhir

Angka 0–10 ini hanya mengukur dua properti fixture. **Retrieval** adalah rata-rata porsi tiket unik yang teramati, dengan bobot sama per fixture, dikali 10. **Deteksi gap** adalah porsi skenario yang kehilangan tiket dan juga menghasilkan status unresolved spesifik, dikali 10. Semua strategi telah menahan klaim verified. Proporsi deteksi mengukur apakah aplikasi mengenali gap tambahan di luar status provisional, sehingga denominasi dapat berbeda ketika varian menangkap tiket yang terlewat varian lain.

| Varian | Retrieval / 10 | Deteksi gap / 10 | Hard quality gate production |
|---|---:|---:|---|
| Offset | 8,93 | 6,00 (3/5) | Terbuka |
| Split saat ceiling | 9,80 | 3,33 (1/3) | Terbuka |
| Split setelah 1 halaman penuh | 9,62 | 5,00 (1/2) | Terbuka |
| Split setelah 2 halaman penuh | 9,80 | 3,33 (1/3) | Terbuka |

Bukti ini mengisi sebagian dimensi correctness dan observability untuk A dan E serta kandidat pada I. B/C/G memiliki bukti dari model publikasi sebelumnya. D baru punya model pemulihan posisi, belum crash test watermark. F belum diukur sebagai prediktor, H baru punya sampel lookup, dan I belum diuji end to end. Weighted score tujuh dimensi ditahan sampai freshness, recovery, API, database, operability dan maintainability diukur pada workload yang sama. [Protokol benchmark](Sync-Benchmark-Report.md)

**Keputusan Phase C:** pertahankan baseline worker. Jadikan split lebih awal kandidat untuk volume terkonsentrasi, dengan input kepadatan yang diukur. Sebelum menguji prediktor, modelkan batas inklusif berikutnya dengan overlap satu detik dan dedup, lalu buktikan kontrak provider. Bandingkan juga biaya jalan keluar bila split yang diusulkan tidak mengurangi jumlah row pada satu detik jenuh. Tahap ini masih **PARTIAL**.

## Percobaan tambahan — overlap pada batas detik

Varian kelima mengirim upper bound sampai awal detik berikutnya, lalu menerima ke hasil hanya row di dalam interval half-open asli. Ia memakai split setelah satu halaman penuh dan dedup by incident. Tiga pengulangan harness yang diperluas menghasilkan 35 hasil identik.

| Fixture | GET | Baris diterima | Unik | Hilang |
|---|---:|---:|---:|---:|
| Renggang | 1 | 220 | 220 | 0 |
| Menengah | 3 | 2.350 | 1.200 | 0 |
| Padat merata | 30 | 28.000 | 11.200 | 0 |
| Burst terkonsentrasi | 20 | 17.000 | 6.000 | 1.000 |
| Satu detik jenuh | 17 | 15.000 | 6.000 | 100 |
| Halaman bergeser | 8 | 5.398 | 1.200 | 0 |
| Pecahan detik | 7 | 6.200 | 3.200 | 0 |

Overlap memulihkan semua row fractional pada fixture, tetapi pada burst ikut mengambil baris tepat di batas berikutnya. Baris overlap mengonsumsi kapasitas offset sebelum filter lokal dijalankan, sehingga salah satu window tetap tidak lengkap. Pada fixture burst, scanner baseline justru menangkap seluruh 7.000 row. Karena itu, jangan mengaktifkan overlap boundary secara global hanya berdasarkan fixture fractional. Uji provider dengan anchor yang memang memiliki pecahan detik, dan prioritaskan cursor stabil atau representasi batas eksklusif bila tersedia.

## Prediksi kepadatan berdasarkan window sebelumnya

Metode F diuji pada 24 window per workload dan tanpa melihat data window berikutnya. Model memakai biaya GET dan jumlah row dari driver pada fixture sebelumnya. Bandingkan baseline, selalu split dini, prediksi jumlah row dengan EMA 0,5, dan EMA jumlah row ditambah konsentrasi waktu. Ambang hipotesis 5.000 row. Varian konsentrasi juga perlu estimasi setidaknya 65% row pada dua detik terpadat. Observasi dari window dengan status unresolved tidak memperbarui EMA. Ini model pemilihan strategi, bukan implementasi density-aware pada worker.

Satu window masuk antrean simulasi tiap 60 detik. Satu slot GET memerlukan 3 detik, setara 20/min dalam model tanpa RTT, retry, atau traffic lain. Setiap sel menunjukkan **jumlah GET / p95 waktu selesai sejak window tiba (detik)**.

| Beban | Baseline | Selalu split dini | EMA volume | EMA volume + konsentrasi |
|---|---:|---:|---:|---:|
| Konsentrasi waktu stabil | 672 / 612 | 312 / 39 | 342 / 87 | 342 / 87 |
| Padat merata stabil | 432 / 54 | 552 / 267 | 547 / 258 | 432 / 54 |
| Beralih renggang → terkonsentrasi → merata | 376 / 246 | 296 / 123 | 326 / 123 | 291 / 87 |
| Lonjakan terisolasi | 132 / 84 | 72 / 39 | 132 / 84 | 132 / 84 |
| Campuran padat dan detik jenuh | 546 / 249 | 426 / 69 | 421 / 69 | 571 / 318 |

Semua kebijakan menangkap jumlah unik yang sama per workload. Pada campuran padat semuanya kehilangan 600 row dari enam window yang memiliki satu detik jenuh. Estimasi konsentrasi membantu membedakan dua pola stabil, tetapi gagal menebak lonjakan terisolasi dan memakai lebih banyak request daripada baseline pada campuran. Volume saja memilih split dini pada beban merata yang sebenarnya lebih hemat jika dibiarkan mengikuti baseline.

**Keputusan:** jangan memakai EMA berdasarkan window sebelumnya sebagai aturan tunggal. Jika eksperimen dilanjutkan, uji sinyal dari halaman pertama window saat ini, terutama konsentrasi timestamp dan rentang waktu antar-row. Pisahkan uji sinyal lokal dari validasi semantik batas pecahan detik. Delay simulasi ini bukan freshness deployment atau rekomendasi menaikkan rate.

## Weighted matrix status

Skema bobot wajib tetap: correctness/coverage 30%, recovery 20%, freshness 15%, efisiensi API 10%, efisiensi database 10%, simplicity 10%, observability 5%. Skor final dan total **belum dihitung**, sebab sebagian besar dimensi belum memiliki pengukuran sebanding untuk tiap metode. Mengisi skor perkiraan akan membuat keputusan tampak lebih pasti daripada buktinya. Hasil retrieval/gap di atas hanya bukti parsial untuk correctness dan deteksi pada fixture, bukan nilai weighted correctness atau kelulusan hard gate.

| Metode | Correctness | Recovery | Freshness | API | DB | Simplicity | Observability | Hard gate |
|---|---|---|---|---|---|---|---|---|
| A Full scan/offset | PARTIAL | NT | NT | PARTIAL | NT | PARTIAL | PARTIAL | OPEN |
| B Poll interval | PARTIAL | PARTIAL | PARTIAL | PARTIAL | NT | PASS (desain sederhana) | PARTIAL | OPEN |
| C Sliding overlap | PARTIAL | PARTIAL | PARTIAL | PARTIAL | NT | PARTIAL | PARTIAL | OPEN |
| D Durable watermark | PARTIAL | PARTIAL | NT | NT | NT | PARTIAL | PARTIAL | OPEN |
| E Recursive split | PARTIAL | PARTIAL | NT | PARTIAL | NT | FAIL (batas presisi/ceiling belum tertutup) | PARTIAL | OPEN |
| F Density-aware | PARTIAL | NT | NT | PARTIAL | NT | PARTIAL | NT | OPEN |
| G Periodic reconciliation | PARTIAL | NT | PARTIAL | PARTIAL | NT | PARTIAL | PARTIAL | OPEN |
| H Targeted incident | PARTIAL | PARTIAL | PARTIAL | PARTIAL | NT | PASS (konsep sederhana) | PARTIAL | OPEN |
| I Hybrid minimum | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | OPEN |

`PASS` simplicity di tabel hanya berarti jumlah komponen kandidat relatif sederhana, bukan kelulusan production. `NT` berarti belum diuji; `OPEN` berarti kandidat belum memenuhi hard gates. Tidak ada metode sinkronisasi yang direkomendasikan untuk production cutover. LATERAL per Workzone adalah optimasi baca API yang terpisah dari metode ingest. Adapter scratch lulus parity pada enam filter/list populations dan cursor di fixture sintetis 100k/32 Workzone/Area-grant. Tiga run 80 VU per mode menunjukkan mean-of-run-p95 turun 50–63% per route; list 1.341→583 ms, tetap di atas batas 350 ms pada semua candidate runs. Bukti 1.2M/80 VU dan 3.5M/20 VU kini tersedia, tetapi kedua single run gagal berat; run 3.5M juga memakai WAL/checkpoint config berbeda. Ini menambah bukti skala dan menguatkan bahwa target latency belum tercapai, tetapi tidak memberi repeatability, hierarchy/global parity pada volume besar, atau bukti cukup untuk skor/rollout.

Writer batch 500 diuji write-only pada fixture 100k, 500k, 1.2M, dan 3.5M; satu run per ukuran memproses sekitar 10.3k–11.7k record/s dan seluruh count/replay/update checks lulus. Mixed run memakai satu query reader langsung pada ticket table tanpa Workzone rollup: 100k n=1 dan 500k n=4 pada DB baru. Median writer replay/mixed 500k 8.8k/8.0k record/s. Mixed run bukan API/VU load dan latency summary bervariasi antar-run. Bukti ini tidak cukup mengubah skor strategi atau menutup performance gate. Rincian di [Sync Performance](Sync-Performance.md).

Spike UI/API scratch menunda query tren Workzone pada Semesta hingga pengguna meminta rincian. Tiga run mixed 80 VU menurunkan mean p95 Semesta awal 597→412 ms dibanding kandidat sebelumnya; route list tetap melewati 350 ms pada dua dari tiga run. Endpoint breakdown saat dites sendiri pada 80 VU p95 2.077 ms, sedikit di atas threshold 2.000 ms. Perubahan ini hanya memindahkan biaya query ke interaksi yang diminta. Tidak mengubah skor metode synchronization, tidak menutup performance gate, dan tidak menjadi persetujuan rollout.

Prototype API berikutnya memakai ulang hasil scope Workzone untuk populasi open dan closed-today. Parity Area-grant lulus; tiga mixed run 80 VU memenuhi seluruh threshold dengan list p95 338/300/346 ms. Satu run 200 VU gagal pada list, detail, Rekap, dan WO HI. Ini belum menutup performance gate lintas volume/hierarki, dan kandidat tetap terisolasi di scratch.

## Addendum wide-scope query experiment

Ini optimasi baca API dan tidak mengubah skor metode synchronization. Pada Area 393 Workzone/100k fixture, LATERAL tetap memberi perbaikan mixed-load terhadap baseline, tetapi hanya perubahan predicate Semesta (reusing outer hierarchy join) yang memberi hasil route-only p95 median 2.749→1.939 ms pada tiga profiled run. API summary oracle dan filter/cursor parity lulus. Unprofiled mixed 80 VU kemudian membaik ke 1.161 requests/7 errors tetapi masih melewati threshold pada lima route. Pool32 mengungguli pool16 dan pool48 di fixture ini, namun tidak lulus 80-VU acceptance. Query tetap di scratch; tidak ada justifikasi untuk rollout atau perubahan skor strategi dari satu fixture dan satu scope.

## Addendum deterministic scanner recheck — 2026-12-07

Fresh synthetic runs show offset pagination returns `observed_end` while missing one row after page shifting, and all strategies remain incomplete at 6,100 rows in one saturated second. Splitting recovers some stable dense/burst fixtures at higher request and transfer cost. Fractional-time outcomes differ substantially among split and overlap rules; without provider precision/inclusivity semantics, none can be selected as a completeness guarantee. Density-aware policies improve stable clusters but regress uniform or mixed workloads and still miss saturated rows. Weighted scoring remains withheld because API/provider coverage, recovery and production efficiency dimensions are not measured comparably.
