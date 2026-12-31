# DASE — Bukti recovery writer

## Retry subrentang Recovery Window

Recovery Window memakai cursor untuk pencapaian pemindaian. Jika subrentang masih bermasalah, worker menyimpan tugas retry dengan batas waktu sendiri. Tugas itu tetap tersedia meski cursor induknya sudah mencapai akhir. Setelah sebuah retry selesai, status induk mencerminkan sisa pekerjaan. Status `observed` menunjukkan hasil pemindaian lokal dengan cakupan upstream yang masih belum terverifikasi.

Sebelum rollout, verifikasi baseline backlog, polling Open/Closed, error database dan gate, serta commit proses aktif. Terapkan migrasi additive `0060_nossa_recovery_retries.sql` sebelum menjalankan API dan worker baru. Flag `NOSSA_RECOVERY_RETRY_ENABLED` default nonaktif. Setelah canary disetujui, set flag yang sama di API dan worker melalui prosedur deployment. Retry memakai slot Recovery Window, shared request gate, dan batas satu giliran retry baru per menit per proses worker. Rekonsiliasi dan polling harus aktif agar tersedia slot. Pemindahan catatan lama berlangsung bertahap, maksimal 50 entri dalam satu window per pemeriksaan.

Di **Admin → Sinkronisasi → Pemeriksaan Tiket**, buka **Antrean tindak lanjut recovery**. Pantau jumlah tugas otomatis, overdue, perlu tindakan, dan catatan lama. Superadmin global dapat mengantrekan kembali satu subrentang dengan verifikasi kata sandi. Audit mencatat permintaan dan perubahan state. Jika daftar berubah sejak dimuat, muat ulang untuk mendapatkan revisi terbaru. Catatan lama dengan batas yang tidak valid tetap tercatat untuk pemeriksaan operator.

Gunakan log `nossa_poll_timing`, `nossa_background_overrun`, dan `nossa_recovery_retry_lease_*` untuk memantau jadwal serta claim. Bandingkan kondisi sebelum dan sesudah canary pada beban sebanding. Jika polling tertunda atau kegagalan meningkat, matikan flag di API dan worker melalui prosedur rollout. Schema, tugas retry, checkpoint, histori, dan tiket yang telah ditulis tetap tersedia untuk dilanjutkan saat flag diaktifkan kembali. Periksa status antrean melalui API baru bila versi aplikasi terpaksa dikembalikan.

## Dua batas kegagalan yang diuji

Satu database disposable PostgreSQL 18.7 bernama `dompis_v3_test_dase_recovery` berjalan dalam klaster privat dengan TCP dinonaktifkan dan Unix socket pada port 55473. Migrasi 0000–0010 dari worktree terpasang. Fixture satu tiket open memiliki Workzone sintetis, sehingga writer mengubah row kanonik, status event, rollup, revision, dan counter run.

| Skenario | Cara injeksi | Hasil aktual |
|---|---|---|
| Gagal ketika commit | Deferred constraint trigger pada `sync_runs` melempar exception saat transaksi diselesaikan setelah statement writer berjalan. | Nol tiket, event, rollup dan perubahan revision. Counter dan state run identik dengan sebelum transaksi. Coverage tidak maju. |
| Proses mati setelah commit | Child Bun memanggil writer aktual. Setelah writer menerima hasil commit, child mengirim SIGKILL ke dirinya sebelum mengirim hasil task ke parent. | Satu tiket versi 1, satu status event, satu count rollup dan revision +1 tersimpan. Run tetap `running`. |
| Replay sesudah crash | Parent mengirim observation yang sama melalui writer. | UUID dan versi tetap. `unchanged=1`. Event, rollup dan revision tidak bertambah. Coverage tetap belum tercatat. |

Database fixture dihapus setelah verifikasi. Reproduksi memerlukan database disposable dengan nama tepat di atas, migrasi worktree dan URL socket lokal pada `DASE_RECOVERY_DATABASE_URL`. Setelah bootstrap schema, jalankan:

```sh
bun --no-env-file scripts/check-sync-writer-recovery.ts
```

Scope hasil terbatas pada transaksi writer dan replay yang dipicu harness. SIGKILL terjadi setelah commit dikonfirmasi pada child. Eksperimen belum menguji crash proses PostgreSQL sebelum fsync atau situasi ketika client tidak tahu commit berhasil. Eksperimen juga belum menunjukkan worker aktif otomatis memulihkan run lama. Pada fixture, parent sengaja memakai run lama untuk membuktikan replay aman.

## Desain recovery yang masih perlu diuji

1. Pisahkan identitas usaha, unit kerja, dan bukti coverage. Sebuah run dapat berakhir saat data batch yang sudah committed tetap valid. Run `running` yang ditinggal proses merupakan pekerjaan yang perlu ditinjau, dan tidak menyatakan snapshot lengkap.
2. Hanya pemilik lease scheduler yang boleh mengambil alih run terlampau lama. Catat alasan interupsi, pertahankan counter yang sudah committed, lalu jadwalkan replay unit yang belum tercatat. Uji takeover bersaing agar run aktif tidak dirampas.
3. Ketika provider belum menjamin snapshot, replay window dari offset 0. Jika kelak provider menyediakan cursor snapshot, simpan posisi hanya pada transaksi yang juga mencatat hasil batch. Jangan memajukan coverage atas dasar posisi internal atau short page.
4. Uji crash setelah GET dan sebelum write, restart pada split, checkpoint rusak, kegagalan database setelah commit bersyarat, dan restart di bawah pembatas rate. Bukti durability batch ini belum menutup recovery scheduler atau kasus kehilangan data yang hanya berada di RAM.

### Recovery position untuk incident dan weekly review

Perubahan DASE terbaru mempertahankan posisi incident ketika salah satu endpoint gagal atau menghasilkan rejection; lookup berikutnya mencoba incident yang sama. Weekly review juga tidak memajukan posisi setelah failure atau rejection. Keduanya menyimpan `retry_count` dan `retry_after` dalam checkpoint JSON: jeda awal 60 detik, exponential backoff dengan jitter ±20%, dan maksimum 900 detik. Sukses menghapus state retry; retry tidak membuang item setelah sejumlah percobaan, sehingga gap tetap terlihat dan ditinjau kembali dengan laju terbatas. Request HTTP memakai kebijakan terpisah: maksimal 3 attempts secara default (kode membatasi sampai 5), exponential full jitter dari base 500 ms dengan ceiling 30 detik. `Retry-After` yang valid tidak dijitter; nilai sampai 5 menit ditunggu oleh client, lebih lama dikembalikan ke limiter shared. `review_page_budget` tetap memperkecil window tanpa cooldown karena itu tindakan progresif, bukan kegagalan transport. Integration test database disposable membuktikan cursor/window review; unit test client membuktikan jitter dan cap HTTP. Worker runtime yang masih berjalan mem-pause limiter proses setelah 401 dan memakai circuit in-process; kode worktree kini menambahkan pause, Retry-After, lease dan circuit persisten lintas sesi melalui DB gate, tetapi adapter belum aktif di runtime. Synthetic circuit maupun DB-gate failure kini terminal dalam request client yang sama sehingga tidak menunggu cooldown atau mengulang GET; typed failure dicatat dan scan tetap partial. Unit test membuktikan jitter, cap, 401/429/502, circuit, dan sanitized events. Scheduler integration disposable kini mengirim scheduled open/closed, exact incident review, dan weekly review melalui adapter gate yang sama. Fairness lintas banyak proses, live Retry-After behavior, metrics/alert, dan prolonged-failure alerting masih terbuka.

**Gate Reliability PARTIAL.** Rollback dan replay batch terbukti pada fixture. Pemulihan otomatis job yang ditinggal proses, retry lintas job, dan bounded recovery belum terbukti.

## Durable API request gate — implementasi belum dimuat runtime

Semua GET NOSSA, NOSSA Closed, incident review, retry, dan recovery yang dipanggil melalui `runNossaPollScheduler` kini melewati satu row `public.sync_request_gate` dengan key tetap `nossa`. Admission mengunci row menggunakan `SELECT … FOR UPDATE`, memakai `clock_timestamp()`, mencatat `next_allowed_at`, dan membuat lease UUID sebelum transport. Transaksi commit sebelum HTTP; tidak ada transaksi yang mencakup network call. Setelah response, completion hanya dapat mengubah state jika token lease masih cocok. Jika database/commit gagal, fetch gagal dan tidak mengirim request yang belum mendapat admission. Worker memerlukan SELECT dan UPDATE kolom gate; tidak memiliki INSERT atau DELETE.

Lease 30 detik melebihi timeout HTTP 15 detik. Caller abort saat menunggu tidak mengirim GET; jika abort setelah reservation, lease dibersihkan sebagai pembatalan tanpa menambah hitungan transport/server failure. Waiter memeriksa ulang paling lama setiap 500 ms agar completion cepat dapat melepas giliran tanpa menunggu seluruh lease.

Response 401 menyimpan `auth_paused=true`; seluruh instance selanjutnya mendapat synthetic 401 tanpa transport. Setelah credential diperbaiki, operator database tepercaya dapat mereset state gate dengan transaksi terkontrol berikut (pastikan credential sudah diperbaiki dan catat insiden terlebih dahulu):

```sql
BEGIN;
UPDATE public.sync_request_gate
SET auth_paused=false,
    consecutive_failures=0,
    circuit_until=NULL,
    lease_token=NULL,
    lease_until=NULL,
    next_allowed_at=clock_timestamp(),
    updated_at=clock_timestamp()
WHERE gate_key='nossa';
COMMIT;
```

Jangan beri worker/API role hak reset administratif. Jalankan reset melalui role database operator yang berwenang; verifikasi tepat satu row berubah, lalu restart worker secara terkoordinasi. Gate instance yang sudah menerima 401 menyimpan pause lokal untuk menghentikan scheduler loop; restart membuat instance baru membaca state database yang telah dibuka. Disposable PostgreSQL rehearsal menjalankan SQL reset ini setelah dua worker berbagi pause, lalu membuktikan fresh gate mengirim satu request sukses. Response 429 menyimpan Retry-After sebagai waktu cooldown bersama; HTTP-date dihitung relatif ke `Date` response bila tersedia. Tiga transport/timeout/5xx beruntun menyimpan circuit 30 detik. Sesudah cooldown, row lock hanya mengizinkan satu recovery probe. Status 429 tidak menambah kegagalan circuit.

Integration test pada database disposable `dompis_v3_test_migration_reconcile` membuktikan single-flight dua sesi (`maximumActive=1`), spacing bersama rate 20/min minimal 2,9 detik (aktual 3,15 detik), takeover forced-expiry dan stale-token fencing, pause 401 lintas sesi, circuit setelah tiga 502, Retry-After 5 detik, abort tanpa reservation, fail-closed terhadap koneksi TCP PostgreSQL yang ditolak sebelum admission (nol fetch), client connection ditutup setelah fetch sebelum completion (satu fetch, tanpa retry), serta recovery probe tunggal lintas dua sesi: setelah probe gagal, contender kedua tidak mengirim transport selama circuit cooldown baru. Burst empat sesi berisi 12 request pada rate tinggi menyelesaikan tiga request/sesi tanpa overlap; stress satu menit pada rate 20/min menyelesaikan 20 request lintas empat sesi (lima per sesi, tanpa overlap). Scheduler integration membuktikan scheduled open/closed, exact incident review, dan weekly review memakai row gate yang sama; lima empty responses menghasilkan partial runs dan coverage tidak dipromosikan. Uji crash/restart nyata memakai dua proses Bun: proses pertama memperoleh lease dan masuk synthetic fetch yang tertahan, lalu dihentikan dengan SIGKILL; proses baru menunggu sampai lease 30 detik kedaluwarsa dan sukses admission pada 30,080 detik. Gate row dibersihkan setelahnya. Ini menguji connection refusal dan recovery dari proses aplikasi mati, bukan penghentian proses PostgreSQL aktif saat transaksi/commit atau ambiguity setelah server commit. Sustained multi-minute fairness/pool contention, prolonged outage, dan alerting masih terbuka. Migration `0012_mixed_hawkeye` telah diuji pada database disposable; belum diterapkan pada `dompis_v3`, dan worker yang berjalan belum memakai adapter durable.

Rollback pada development sebelum rollout: hentikan worker secara terkoordinasi, deploy kembali kode scheduler sebelumnya, lalu rollback migration `0012` hanya setelah seluruh worker lama/tidak lama dipastikan tidak membaca tabel gate. Karena worker role grants ditambahkan terpisah oleh provisioning, rollback grants harus dijalankan oleh operator database. Jangan menghapus migration journal atau mengubah migration historis.
