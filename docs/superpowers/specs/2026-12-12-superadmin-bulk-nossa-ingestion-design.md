# Penarikan Massal Incident NOSSA oleh Superadmin

## Tujuan

Superadmin dapat meminta DOMPIS v3 menarik ulang banyak incident tertentu dari NOSSA, melihat progres dan hasil per incident, melanjutkan permintaan yang responsnya terputus, serta mengirim ulang incident yang gagal. Proses harus memakai jalur worker dan writer canonical v3 agar klasifikasi, lifecycle, ticket identity, revision, dan event perubahan tetap mengikuti aturan v3.

## Temuan dan batas kontrak

- Fitur v2 yang dipilih adalah **Tarik incident Nossa**, bukan impor CSV berisi ticket manual. V2 menerima hingga 200 ID, menormalisasi huruf besar, membuang duplikat, memberi hasil per incident, dan menyimpan status permintaan selama 24 jam.
- V3 exact lookup menerima satu incident per panggilan provider. Worker v3 telah memiliki parser/validator exact lookup, writer canonical yang idempotent, durable request gate, dan origin `incident_review` pada `sync_runs`.
- Exact lookup mencoba `/nossa`, lalu `/nossa-closed` bila incident tidak ditemukan pada endpoint pertama. Respons valid yang berisi nol baris bukan izin untuk mengubah atau menghapus status ticket di PostgreSQL.
- Run exact incident tetap `partial` pada model coverage v3 karena tidak membuktikan kelengkapan rentang data. Status batch manual terpisah dan tidak boleh mengubah `sync_checkpoints` atau menyatakan coverage berhasil.

## Pendekatan

1. **Antrean PostgreSQL di worker v3 — dipilih owner.** API hanya menyimpan permintaan dan membaca status; worker yang sudah ada memproses item satu per satu. Status tahan restart, tidak memerlukan Redis/BullMQ atau proses runtime tambahan, dan seluruh provider traffic tetap memakai shared request gate.
2. **API mengambil data langsung.** Ditolak karena batch panjang menahan request web, rentan timeout, dapat berjalan bersamaan dengan worker, dan membuat pemulihan parsial rumit.
3. **Antrean Redis/BullMQ terpisah.** Ditolak karena menambah infrastruktur, padahal arsitektur v3 secara eksplisit menggunakan PostgreSQL untuk antrean/koordinasi dan satu worker.

## Ruang lingkup

### Termasuk

- Halaman admin untuk menempel daftar incident, memeriksa validasi/duplikat, mengirim batch, memantau progres, melanjutkan pengiriman dengan request ID yang sama, dan membuat permintaan baru hanya untuk incident gagal.
- API pembuatan dan pembacaan batch yang memvalidasi superadmin di server.
- Tabel PostgreSQL untuk batch dan item, transaksi penerimaan atomik, claim item worker yang aman, progres durable, idempotensi request, dan retention.
- Pemrosesan melalui worker yang sama, exact NOSSA lookup, request gate/rate limit yang sama, serta `writeNossaTicketBatch` dan derivasi v3 yang ada.
- Hasil per incident: berhasil diproses, tidak ditemukan, menunggu/diproses, atau gagal dengan kode aman dan dapat dicoba ulang.

### Tidak termasuk

- Upload/import CSV atau JSON berisi field ticket.
- Pemanggilan NOSSA langsung dari API/browser, concurrent fetch baru, worker/service tambahan, Redis, bypass rate limit, perubahan credential, atau kontrol systemd.
- Backfill seluruh tabel, perubahan checkpoint/coverage, pembuatan ticket sintetis saat incident tidak ditemukan, perubahan klasifikasi/lifecycle, pengubahan jadwal polling, atau penghapusan ticket berdasarkan ketiadaan sumber.
- Klaim bahwa exact lookup atau batch membuktikan snapshot NOSSA lengkap.

## Akses dan privasi

- API mensyaratkan session aktif, role `superadmin` aktif, `globalScope=true`, dan permission `sync.manage`. Semua syarat diverifikasi server-side pada setiap endpoint; UI visibility bukan kontrol akses.
- Hanya pembuat batch yang dapat membaca daftar incident/status item batch tersebut, termasuk bila pengguna lain juga superadmin. Request ID bukan credential.
- Mutasi memakai validasi Origin/CSRF sesuai konvensi API. Response `no-store`.
- Audit mencatat actor, batch/request ID, jumlah item, serta action submit/retry; tidak menyimpan incident list, payload provider, error mentah, credential, atau PII.
- Log worker/API hanya memuat batch ID, jumlah item/counter, stream/run reference, dan error code allowlist; tidak mencetak payload NOSSA atau daftar incident.

## Input dan idempotensi

- UI menerima teks dengan pemisah baris, spasi, koma, atau titik koma. Parsing dilakukan ulang di API.
- Trim ASCII spasi, uppercase ASCII, validasi dengan batas exact lookup v3 (`[A-Z0-9_-]`, panjang 1–32); tidak memaksakan awalan `INC` karena kontrak v3 menerima identifier lain yang valid. Tidak ada Unicode-folding atau truncation.
- Duplikat dihapus sebelum penyimpanan dan jumlahnya dilaporkan. Jika ada ID invalid, daftar ditolak seluruhnya sebelum batch dibuat. Maksimum 200 ID unik. API mempertahankan batas body global 16 KB; daftar teks dibatasi 8.000 karakter dan 400 token.
- Client membuat UUID `requestId` sebelum submit. Unik per pembuat. Request ID sama dengan hash daftar ternormalisasi yang sama mengembalikan/melanjutkan batch lama. Request ID sama dengan daftar berbeda mendapat HTTP 409.
- Penerimaan batch dan seluruh item terjadi dalam satu transaksi, sehingga tidak ada status enqueue parsial. Hilangnya respons HTTP aman dipulihkan dengan POST ulang request ID dan daftar yang sama.
- Retry hasil gagal membuat request ID baru berisi incident gagal saja. Item berhasil/tidak ditemukan tidak diulang otomatis.

## Pemrosesan worker

- Antrean disimpan di tabel PostgreSQL; worker memproses maksimal satu incident item dalam satu giliran dan mengambil ulang state scheduler sebelum claim berikutnya.
- Polling open/closed yang telah jatuh tempo tetap prioritas tertinggi. Item manual berada di bawah polling live dan di atas review/background historis. Satu worker/advisory lock dan satu provider request in-flight tetap menjadi batas konkurensi.
- Setiap request exact provider, termasuk retry transport, melewati shared `sync_request_gate`; konfigurasi 1–50 request/menit dan Retry-After tetap berlaku. Manual ingestion tidak mendapat rate budget terpisah.
- `polling_enabled=false` adalah penghentian global provider: tidak ada request otomatis maupun manual yang baru dimulai. Request yang sudah mendapat admission boleh selesai; batch manual tersimpan sebagai queued dan diproses setelah polling dilanjutkan. Item melewati expiry sebelum claim menjadi expired dan tidak dikirim ke NOSSA.
- Worker memanggil exact lookup NOSSA lalu NOSSA-closed bila belum ditemukan, memvalidasi response/resource/incident dengan validator v3, serta mengirim observation melalui pipeline exact incident run dan writer canonical v3. Sumber kosong memberi `not_found` dan tidak mengubah fakta ticket.
- Eksekusi bersifat at-least-once. Claim ber-lease/status durable mencegah kerja ganda normal; jika worker mati setelah commit ticket tetapi sebelum commit hasil item, item dapat dicoba lagi. Writer canonical v3 menjaga UUID/incident unik dan exact replay tidak menggandakan ticket atau event perubahan.
- Error permanen/validasi ditandai gagal dengan kode allowlist. Error transport memakai bounded retry/backoff yang telah ada; semua percobaan memakai request gate. Proses item lain tidak dibatalkan oleh kegagalan satu incident.
- Batch hasil sukses untuk item found berarti observation valid berhasil diterapkan/direkonsiliasi menurut writer, bukan bukti coverage lengkap. Run exact tetap `partial` sesuai model coverage v3.

## Penyimpanan dan retention

- `sync_ingestion_batches`: UUID request, creator FK, hash input, state agregat, total/completed/succeeded/not-found/failed counters, created/started/finished/expiry timestamps, dan error code agregat terbatas.
- `sync_ingestion_batch_items`: FK batch, incident, state, attempt count, lease/worker fields, matched source endpoint, run reference, outcome counters, safe error code, dan timestamps; unique `(batch_id, incident)`.
- Data item/incident dipertahankan paling lama 24 jam setelah batch terminal. Batch aktif tetap durable ketika worker mati atau polling dijeda; queued item kedaluwarsa 24 jam setelah dibuat dan tidak dijalankan setelah expiry. Ringkasan aggregate tanpa daftar incident dapat dipertahankan sesuai kebijakan retensi `sync_runs`/audit.
- Migration memberi akses minimum: API membuat dan membaca batch milik actor serta mencatat status tanpa dapat membaca payload ticket; worker claim/update batch dan item; hanya worker memakai ticket writer.
- Tidak ada payload NOSSA atau raw response disalin ke antrean; ticket source payload tetap berada hanya di jalur penyimpanan canonical yang telah disetujui.

## API dan UI yang diajukan

- `POST /api/admin/nossa/incident-batches`: menerima `{requestId, incidents}`; buat atau idempotently lanjutkan batch, respons `202` dengan ringkasan status.
- `GET /api/admin/nossa/incident-batches/:requestId`: baca report per incident hanya untuk pembuat batch.
- Halaman `/admin/nossa-ingestion` ditautkan di navigasi admin hanya kepada global superadmin dengan `sync.manage`.
- UI menampilkan jumlah unik/duplikat/invalid, status batch, progres, hasil per incident dan waktu pembaruan. Tombol: **Tarik incident**, **Periksa status**, **Lanjutkan pengiriman**, **Coba ulang yang gagal**, dan **Daftar baru**. Poll status dibatasi, dihentikan ketika tab tersembunyi/terminal, dan tidak mengulang POST otomatis setelah reload.
- UI menjelaskan bahwa ketika polling dijeda batch menunggu; saat antrean dilanjutkan polling rutin tetap didahulukan.

## Kriteria penerimaan

- User non-superadmin, scope lokal, user nonaktif, role nonaktif, atau sesi invalid tidak dapat membuat atau membaca batch melalui API.
- Daftar validasi tidak parsial; duplicates uppercase-normalized; >200 ditolak; ID invalid menolak seluruh batch; body mengikuti batas global API 16 KB.
- Request ID/idempotency dan ownership bekerja sesuai aturan di atas; tidak ada batch ganda karena retry HTTP.
- Batch dan item selamat dari restart; paused/expired item tidak menimbulkan request; queued manual tidak meminta provider ketika polling dijeda.
- Semua provider calls memakai shared gate/rate limit dan tidak overlap; scheduled open/closed didahulukan; manual failures terisolasi dan dapat dicoba ulang.
- Data yang ditemukan masuk melalui writer canonical v3, tanpa duplicate incident/UUID, tanpa perubahan pada ticket yang tidak ditemukan, dan tanpa checkpoint coverage palsu.
- Audit/log/status tidak menyertakan raw payload, daftar incident di log/audit, secret, atau raw exception.
- Status/retention dan query queue dibatasi; halaman web tetap responsif untuk 200 item.

## Risiko dan mitigasi

- **Queue backlog saat polling dijeda:** queued items kedaluwarsa setelah 24 jam dan status menjelaskan bahwa item tidak diproses; pengguna dapat membuat batch baru.
- **Worker crash setelah ticket commit:** item dapat dieksekusi ulang; writer v3 idempotent dan status hasil akan diselaraskan saat replay.
- **Kapasitas provider terbagi dengan sync rutin:** manual berprioritas lebih rendah dan memakai budget bersama; status menunjukkan antrean menunggu.
- **Provider response tidak lengkap/GAMAS multi-row:** gunakan validator serta scanner exact v3; error/lookup mode tidak tervalidasi menjadi gagal, tidak diubah menjadi data sukses.
- **Deployment migration/grant tertinggal:** API fail closed dengan respons operasional; UI tidak menyamarkan kondisi sebagai sukses. Migration harus ditinjau dan diterapkan sesuai prosedur lokal/produksi yang terpisah.

## Keputusan owner

- Fitur yang dimaksud adalah penarikan massal berdasarkan ID incident dari NOSSA, bukan upload CSV ticket.
- Gunakan antrean PostgreSQL yang diproses worker v3; tidak menambah Redis atau worker process.
- Polling dijeda menghentikan request NOSSA otomatis dan manual. Manual item berada di bawah polling live, berbagi rate gate, dan queued items yang melewati 24 jam kedaluwarsa.
- Akses hanya untuk superadmin global aktif dengan `sync.manage`.

## Asumsi desain yang diajukan untuk ditinjau

- Maksimum 200 incident dan retention 24 jam mengikuti fitur v2.
- Batch report hanya terlihat oleh pembuatnya, termasuk antar sesama superadmin, untuk mempertahankan batas isolasi v2.
- ID mengikuti batas endpoint v3 1–32 karakter ASCII, bukan format `INC` v2 yang lebih sempit.
- Halaman admin berada di `/admin/nossa-ingestion`; prefix API `/api/admin/nossa/incident-batches`.
- Hasil per incident mencakup `found/applied`, `not_found`, `queued`, `processing`, `failed`, dan `expired`; `sync_runs` coverage status tetap terpisah.

## Approve

Tinjau desain ini. Persetujuan desain menjadi dasar penulisan rencana implementasi; belum ada kode atau migration untuk fitur ini.
