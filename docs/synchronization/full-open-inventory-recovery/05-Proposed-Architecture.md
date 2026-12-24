# Arsitektur yang diusulkan

| Opsi | Akurasi dan recovery | Kompleksitas, beban dan risiko |
| --- | --- | --- |
| A. Perluas Open Inventory | Discovery sudah berjalan; cursor legacy dan scan reguler bercampur dengan pause, resume, retry, cutoff dan history job | Berisiko mengubah siklus 90 hari dan format state lama yang sedang dipakai. Satu cursor tidak cukup untuk backlog unresolved. |
| B. Satu lane recovery pada scheduler lama | Kandidat berasal langsung dari provider, state job tersendiri, batas scope/time jelas, audit dan replay terukur | Dua tabel metadata kecil serta satu slot. Menjaga perilaku existing saat flag mati. Komponen scanner, gate, mapping dan writer tetap dipakai. |
| C. Gunakan tabel Historical Scan | Lease dan batch reusable sebagai pola. Perlu memisahkan semantik kandidat lokal, hasil per tiket, endpoint dan status job | Menambah percabangan di jalur produksi Customer, migrasi state dan rollback lebih rumit. Menggunakan tabel kandidat juga menambah write. |

**Pilihan B.** Gunakan pola klaim dan transaksi dari Historical Scan, tanpa memakai tabel kandidat atau memindahkan perilaku Open Inventory. Recovery awal memindai `/nossa` saja, dengan lifecycle kanonis. Respons valid berstatus CLOSED tetap observasi kanonis yang dapat masuk, tetapi tidak dianggap aktif; kelas akhir mengikuti business rules, termasuk perilaku Watch existing. Pengecekan Closed untuk incident aktif yang dikenal tetap melalui Watch bila rekonsiliasi aktif. Tidak ada lookup tambahan per tiket atau klaim penutupan dari ketidakhadiran di halaman.

```mermaid
flowchart LR
  A[Admin Sinkronisasi] --> API[API job]
  API --> Jobs[(Job dan window)]
  P[Scheduler NOSSA yang sama] --> F[Polling Open dan Closed]
  P --> B[Rotasi latar existing]
  P --> R[Lane recovery opsional]
  R -->|Klaim singkat| Jobs
  R --> G[Gate bersama]
  G --> O["/nossa"]
  O --> V[Validasi dan korelasi range]
  V --> W[Writer kanonis]
  W -->|Satu transaksi| PG[(Tiket, Watch, event, karantina)]
  W -->|Commit yang sama| Jobs
  PG --> S[Revisi dan SSE]
```

## Mode dan penjadwalan

1. **Normal Operation.** Flag `NOSSA_FULL_OPEN_INVENTORY_RECOVERY_ENABLED` default false. Scheduler tetap memakai rotasi lima giliran, tanpa polling recovery atau akses metadata dari worker bila flag mati.
2. **Full Open Inventory Recovery.** Setelah Open/Closed due, gate siap, budget sehat, dan sisa waktu cukup. Ketika flag aktif dan ada pekerjaan siap, tambahkan satu giliran setelah lima giliran lama, tanpa mengganti arti masing-masing giliran. Giliran yang tidak punya pekerjaan kembali ke rotasi lama. Fokus incident tetap menang pada setiap giliran yang eligible, termasuk giliran tambahan. Jika fokus dan antrean padat, tampilkan alasan recovery menunggu. Kecepatan efektif dapat lebih rendah dari plafon profil.
3. **Active Ticket Verification.** Writer memasukkan tiket aktif yang memenuhi aturan ke Watch. Tidak menyalakan rekonsiliasi otomatis. Existing seed, exact lookup dan aturan CLOSED tetap berjalan ketika diaktifkan operator.
4. **Periodic Coverage Audit.** Setelah recovery awal, backlog audit bergulir memakai job yang sama dan cohort kecil, misalnya satu hari historis per putaran. Tetap opt-in, dapat dipicu jadwal dari control persisted dengan satu job pending maksimum, manual diprioritaskan. Mulai dengan pemicu manual pada pilot. Putaran berikutnya memakai range tumpang tindih untuk mendeteksi pergeseran; statusnya tetap provisional.

| Parameter awal untuk staging | Usulan |
| --- | --- |
| Polling | Open 2 menit, Closed 5 menit, scheduler 1, pool worker maksimal 2 |
| Budget | Global ≤ min(konfigurasi, 40); latar ≤8 termasuk recovery; satu HTTP per slot dan satu lease aktif per job |
| Profil recovery | Aman 1/menit. Seimbang 2/menit dan Cepat maksimal 4/menit hanya setelah benchmark dan persetujuan operator. Tidak ada peningkatan otomatis. |
| Ukuran | Pilot limit provider 250, satu batch kanonis ≤250 dalam transaksi. Uji 500 untuk pilihan berikutnya; cap kontrak 1.000. Max offset 5.000 tetap. Dengan limit 250, halaman penuh terakhir berarti 5.250 observasi potensial per window, bukan bukti total. |
| Range | Default `2026-01-01 00:00:00+07` sampai cutoff. Cutoff diambil dari jam DB ketika job dibuat, batas efektif eksklusif adalah cutoff yang dibulatkan ke bawah ke detik, sehingga detik yang masih berjalan diperiksa pada putaran berikutnya. Tanggal akhir pilihan operator tidak boleh melampaui cutoff, clamp ke cutoff ditampilkan transparan. Batas awal untuk pilot setidaknya Januari, tanpa mengklaim floor bulk Open. Batasi satu job maksimal 366 hari untuk sizing awal, beri job lanjutan bila range lebih panjang. |

Gunakan pencatatan slot dengan spacing yang telah ada dan `next_request_at` persisten untuk profil recovery. Claim menyisihkan pacing secara konservatif saat job dimiliki, termasuk saat admission akhirnya tidak menghasilkan HTTP. Snapshot polling health dan waktu commit menentukan eligibility. Hitung sisa jadwal sebelum claim, sebelum HTTP, dan sebelum aplikasi write. Batas deadline slot mencakup HTTP, validasi, commit dan pelepasan gate. Jika gap menyusut setelah fetch, abaikan body dari memori dan simpan posisi untuk retry. Backpressure terperinci di [07](07-Database-Protection-Strategy.md).

## Window, checkpoint, dan failure flow

- Simpan range internal WIB terkonversi ke UTC dalam bentuk setengah terbuka `[a,b)` dan cursor hidup untuk bagian range yang belum dibuat. Mulai per hari, naik hingga tujuh hari untuk window sparse setelah observasi stabil, prioritaskan window tertua yang siap. Buat hanya sejumlah kecil leaf tertunda. Window retry dengan waktu di masa depan tidak menahan window yang siap berikutnya.
- Representasikan batas provider sebagai WIB `a..b` inklusif dan gunakan `[a,b)` sebagai kepemilikan baris saat menulis. Detik pada batas kanan berperan sebagai overlap dan tetap dihitung untuk paging. Karena presisi provider belum sepenuhnya terbukti, uji tambahan sebelum mengaktifkan profil/bulk. Abnormal filter/timestamp menandai masalah, bukan menyebabkan advance diam-diam. Saat satu detik optimal masih padat, unresolved tetap terlihat.
- Pertahankan urutan offset mulai 0, limit tetap per attempt, lanjut menurut respons halaman aktual sesuai driver. Reuse pemeriksaan duplicated incident, repeated page, metadata dan monotonic order. Konfirmasi urutan recovery dengan parser kanonis dan pembanding mikrodetik. Persist fingerprint kejadian terbatas per attempt untuk cek lintas restart. Tidak menyimpan raw payload. Pecah window penuh pada ceiling, atau setelah bukti scan tidak stabil yang berulang. Pada split hanya child aktif, parent tidak ikut denominator progres. Dedup antar-window melalui upsert kanonis.
- Terminal pendek atau kosong menghasilkan `observed` hanya setelah semua halaman write aman dan tidak ada unresolved observation pada leaf. Reject dan konflik dibedakan dari stale yang berhasil disaring. Bila ada reject/conflict yang perlu perhatian, terminal leaf `unresolved` dengan alasan, bukan observed. Retry window dari posisi aman, tetap batasi usaha dan pertahankan histori agregat. Field coverage selalu `unverified` untuk kontrak saat ini. [Batas coverage](12-Coverage-and-Known-Limitations.md).

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running
    queued --> paused
    queued --> cancelled
    running --> paused
    paused --> queued: Resume
    running --> cancelled
    paused --> cancelled
    running --> finished: Leaf habis dan tanpa unresolved
    running --> partial: Leaf habis dengan unresolved
    partial --> queued: Retry unresolved
    finished --> [*]
    cancelled --> [*]
```

Klaim memakai lease token baru dengan TTL awal 30 detik, diperiksa sebelum commit. Budget klaim dan pemrosesan satu slot berada di bawah TTL; jangan perpanjang lease tanpa melewati pemeriksaan ulang eligibility. Worker melepas transaksi claim sebelum HTTP. Satu transaksi aplikasi mengunci job/window, mengecek token masih valid serta job running, mencatat run dan status counters, memanggil writer, menulis karantina, menyimpan checkpoint dan menyelesaikan run. Bila writer/karantina belum mendukung handle yang sama, tambahkan parameter transaksi opsional sesuai pola writer; jangan memperbarui checkpoint sebelum hasil commit. Cegah callback usang setelah cancel, retry, atau lease habis. Pause/cancel mengambil row lock yang sama, membatalkan lease dan menghambat commit hasil in-flight jika kontrol menang. Commit yang sudah berhasil tetap berlaku. Setelah crash sebelum commit, klaim ulang setelah timeout dan ulang halaman. Setelah commit, checkpoint sudah bergerak walau response client terputus.

## Risiko yang tersisa

| Risiko | Mitigasi dan kondisi lanjut |
| --- | --- |
| Upstream tidak punya daftar historis lengkap | Scope pilot sempit, probe disetujui, audit ulang, minta snapshot/cursor/feed atau ekspor resmi. Publikasi tidak boleh memakai klaim cakupan mutlak. |
| Salah menafsirkan waktu/status yang lama | Mode kebaruan recovery sendiri, tidak mengubah polling, uji tie, fold WIB, clock missing, reopening, dan presisi fraksi. |
| Job lama mendominasi scheduler | Satu slot dan HTTP per giliran, fokus menang, tanpa loop panjang, tahan saat database/poll tidak sehat. |
| Write amplification dan status basi | Counter atomik, skip isi yang sama, hormati Watch due policy, dan ukur WAL/status-events pada replay. |
| API/worker versi berbeda | Tambah schema dan grant dulu, deploy flag false, smoke test runtime asli. Rollback bisa berhenti pada flag tanpa membatalkan tiket. |
