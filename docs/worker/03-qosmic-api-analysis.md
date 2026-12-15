# Analisis API QOSMIC / Metabase Bridge

## Executive summary

Postman collection berisi lima request; hanya `/nossa` dan `/nossa-closed` yang dipakai jalur worker utama. API mendukung pencarian incident tunggal yang dapat mengecek tiket lama tanpa window tanggal. Tidak ditemukan kontrak bulk incident lookup, cursor, snapshot token, change feed, atau field versi yang tervalidasi. Collection tidak punya contoh response dan token variable kosong. Informasi kontrak berasal dari Data Contract/API Behavior Report repo dan probe historis owner, bukan request baru.

## Collection yang dipelajari

File `metabase-bridge-qosmic.postman_collection.json`:

1. `GET /nossa?limit=100`
2. `GET /nossa?incident={{incident}}`
3. `GET /nossa-closed?date_from=...&date_to=...&limit=100`
4. `GET /nossa_closed?incident={{incident}}` (route collection aktual: `/nossa-closed`)
5. `GET /ticket-by-service?service_no=...&resource=all` (resource dan period opsional sesuai deskripsi collection)

Base URL dokumentasi: `https://qosmic.solusee.id/api/metabase-bridge`; bearer token kosong. Tidak ada saved response/body, schema lengkap, atau latency assertion.

## Kontrak yang terdokumentasi dalam repo

| Capability | Fakta tersedia | Limitasi |
|---|---|---|
| `/nossa`, `/nossa-closed` | Window `date_from/date_to` memfilter `Status_Date`; tanggal inklusif; limit default100/max1000; offset max5000 | Tidak ada snapshot/cursor; urutan `Status_Date desc` tanpa tie breaker deterministik |
| Metadata | `meta.count` adalah jumlah baris halaman, bukan total dataset | Tidak bisa dipakai menghitung total coverage |
| Closed default | Window default 7 hari dan maksimum31 hari jika tanpa incident; ada floor histori non-incident 2026-01-01 | Batas dan filter membatasi histori penuh |
| Incident lookup | Exact incident lookup; GAMAS memungkinkan fallback ke parent/child yang tercatat | Satu incident/request; tidak ada bulk contract yang ditemukan |
| Timestamp | `Status_Date` dan `Last_Update_Ticket` dipisahkan; `generated_at` adalah waktu envelope | Tidak ada timestamp yang disertifikasi sebagai monoton source version/change cursor |
| Rate | Dokumen menyebut 50 request/menit/key dan konfigurabel | Production quota/429 behavior belum diverifikasi pada audit ini |
| `/ticket-by-service` | Ada di Postman | Tidak termasuk scope produk v3 dan belum tervalidasi/diintegrasikan; jangan gunakan sebagai optimization shortcut |

## Historical observed behavior

Repo mencatat probe terbatas: latency sampel dari 265–5225 ms (median 654 ms pada sampel kecil); halaman NOSSA offset0 dan1000 pernah menghasilkan 1000 incident unik masing-masing; probe pagination terbatas tidak membuktikan snapshot/coverage. Closed GAMAS child tetap muncul di offset lain ketika NOSSA lookup kosong. Ada 422 pada percobaan bulk/window lama; jangan menyimpulkan parameter bulk valid. API dapat timeout, seperti log worker operator yang dibagikan, lalu membuka circuit 30 detik dan pulih. Tidak ada panggilan live dalam audit ini.

## Implikasi untuk tujuan freshness

- Open/recent closed polling memberi freshness terbaik untuk tiket yang masuk/berubah dalam jendela waktu yang dipindai.
- Perubahan atribut tanpa pergeseran `Status_Date` berisiko tidak muncul di window scan berikutnya.
- Exact incident lookup dapat memperbarui tiket lama **yang sudah diketahui DOMPIS**, satu per request; ini dasar mekanisme stale refresh yang realistis.
- Untuk tiket stale lokal berstatus closed, worker sekarang mencoba `/nossa-closed` lebih dulu, lalu fallback `/nossa`; untuk open urutannya sebaliknya. Lifecycle lokal hanya petunjuk endpoint, bukan jaminan state sumber; fallback tetap menjaga kemungkinan tiket berubah status.
- Kapasitas theoretical jika seluruh kuota dipakai exact lookup: untuk 1.218m tiket lokal, minimum ~42 hari pada 20/min (1 request/ticket), ~85 hari jika 2 request/ticket; pada 50/min ~17/~34 hari. Ini ilustrasi batas aritmetika, bukan jumlah production atau SLA; polling/retry lain memakai kuota, dan count lokal adalah estimasi.
- Tak ada cara yang didukung bukti untuk mengklaim refresh seluruh histori segera atau coverage akurat sempurna tanpa API snapshot/change feed yang belum tersedia.

## Kebutuhan kontrak bila tersedia kelak

Simpan bukti formal: definisi filter/waktu/timezone, stable ordering/tie-breaker, snapshot semantics, pagination completion, response schema nullable, exact lookup cardinality/GAMAS rules, rate quota scope, 429/Retry-After, idempotency/cache behavior, field modified/version timestamp, serta batas periode endpoint. Jangan mengirim credential/token atau data pelanggan dalam dokumen audit.
