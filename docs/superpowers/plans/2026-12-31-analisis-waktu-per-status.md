# Rencana implementasi Analisis Waktu per Status

**Tujuan.** Leader dapat melihat fase tiket yang paling lama tertahan, memahami kualitas data pengukurnya, dan membuka tiket yang menyumbang angka tersebut.

**Arsitektur.** Tambahkan subtab **Waktu per Status** pada Monitoring Durasi. PostgreSQL mengolah event perubahan status yang sudah tersimpan. Backend menyajikan agregat dan drill-down dari definisi yang sama. Stack menggunakan SvelteKit, Elysia, TypeScript, dan PostgreSQL.

**Acuan.** [PRD](../../PRD.md), [definisi lifecycle dan TTR](../../Business-Rules.md), `packages/db/src/schema.ts`, dan jalur pencatatan event di `packages/db/src/nossa-ticket-writer.ts`.

## Alur dan UI

1. Leader membuka **Waktu per Status**, lalu memilih periode WIB dan Workzone atau Branch. Default pilot adalah tujuh hari terakhir dan Workzone yang diizinkan. Filter menyimpan tanggal, wilayah, kategori tiket, dan basis analisis ke URL. Area dengan data belum cukup ditandai sejak layar pertama.
2. Tampilan **Perpindahan selesai** menunjukkan baris per status dengan median, p90, jumlah interval, dan jumlah tiket unik. Tampilan **Masih tertahan** menampilkan jumlah tiket, median usia pada status saat ini, dan yang paling lama menunggu. Tab mempertahankan filter, dengan deskripsi singkat tentang perbedaan populasi.
3. Klik angka atau status membuka drill-down dengan Incident, status, awal/akhir interval, durasi, Workzone, dan kualitas waktu. Drawer detail menampilkan timeline WIB. Teks **Awal fase belum terekam** atau **Waktu sumber tidak konsisten** menjelaskan bagian yang tidak bisa diukur.
4. Grafik batang horizontal opsional setelah tabel. Gunakan skala yang konsisten, label durasi langsung, dan tabel sebagai tampilan yang dapat dioperasikan melalui keyboard. Baris **Tidak cukup data** menghindari kesan p90 nol. Supaya chart tidak padat, tampilkan hanya status dengan data dan beri filter untuk membuka kelompok lain.

## Backend dan definisi

- Gunakan `ticket_status_events.ticket_version` sebagai urutan perubahan yang diterima dan `effective_at` sebagai waktu bisnis. `observed_at` dipakai untuk menunjukkan kapan DOMPIS melihat event dan untuk membatasi event yang diketahui pada `asOf`. Pertahankan presisi PostgreSQL untuk perbandingan. Hitung interval setengah terbuka dari event valid sampai event berikutnya. Tolak interval dengan urutan waktu mundur atau chain `to_status`/`from_status` yang putus. Tandai waktu sama secara eksplisit dan keluarkan interval ambigu dari statistik durasi.
- Untuk perpindahan selesai, masukkan interval yang **berakhir** pada periode pilihan. Tetap baca event tepat sebelum periode untuk memperoleh awal yang benar. Event pertama mendefinisikan awal ketika status pertama kali tercatat, tanpa menganggap fase sebelumnya dimulai pada Reported Date. Interval yang hanya memiliki event akhir tanpa awal valid masuk hitungan kualitas, di luar percentile. Hitung beberapa fase atau reopen sebagai interval terpisah, dengan distinct ticket count tetap tersedia.
- Untuk masih tertahan, gunakan lifecycle Open sekarang dan event terakhir yang valid serta sesuai status tiket pada snapshot baca. Akhiri pada `asOf` dan kelompokkan berdasarkan status saat ini. Periode laporan menyaring awal fase pada tab ini dan label menjelaskan pengaruhnya. Scope ditentukan dari Workzone di data tiket saat ini. Jika riwayat Workzone belum tersedia pada event, gunakan label **wilayah tiket saat ini** dan jangan mengatribusikan durasi historis ke teknisi.
- Tampilkan median, p90, jumlah interval valid, dan jumlah tiket yang kontribusinya dikeluarkan per alasan. Usulan awal p90 tampil setelah minimal 20 interval. Angka ini bukan TTR compliance. Gunakan p50/p90 PostgreSQL dari populasi yang sama dengan drill-down. Uji kesesuaian urutan pada perubahan status yang dicatat oleh writer secara idempotent.

## API dan frontend

| Bagian | Keputusan |
| --- | --- |
| Ringkasan | Tambahkan `GET /reports/monitoring-durasi/status-duration` di `apps/api/src/reports.ts`, memakai izin laporan yang mendasari Monitoring Durasi dan scope server. Prefix ini sudah diikat ke akses halaman Monitoring Durasi. Query memuat ISO date WIB, `scopeLevel`, `scopeId`, filter bucket, dan mode. Respons mengandung `asOf`, `basis`, kualitas, `rows`, dan penanda dataset. |
| Drill-down | Tambahkan `GET /reports/monitoring-durasi/status-duration/tickets`, memakai definisi mode, periode, scope, status, dan `asOf` yang sama. Gunakan keyset berdasar durasi, ticket ID, dan ticket version. Kembalikan konflik snapshot jika revisi tiket atau scope pengguna berubah. |
| Backend | Tempatkan SQL bersama di modul status-duration dalam `packages/db/src/`. Pilih kandidat scoped, bangun interval dengan window function per tiket, dan bagikan predikat ke aggregate serta list. Maksimum awal 31 hari dengan Workzone sebagai pilot. Cek query plan pada data representatif, termasuk lookup event pembuka sebelum periode. Tambah indeks atau rollup hanya jika biaya terukur. |
| Frontend | Letakkan komponen Svelte dalam `apps/web/src/routes/monitoring-durasi/` dan pakai ulang filter wilayah serta modal drill-down. Pisahkan respons yang gagal, sampel yang terlalu sedikit, dan status yang memang tidak memiliki interval. Muat ulang saat filter atau revisi berubah. Timer tampilan tidak memanggil API. |

## Tahap dan penerimaan

- [ ] Profil secara baca-saja persentase tiket yang memiliki event, interval terbalik, chain putus, dan event tanpa `effective_at`. Setujui periode default, klasifikasi kualitas, dan minimum sampel sebelum menentukan KPI.
- [ ] Uji closed, reopen, dua status dengan timestamp sama, legacy tanpa event, event sebelum awal periode, status terkini yang tidak cocok, dan interval yang melintasi tengah malam WIB. Pastikan semua interval valid hanya dihitung sekali. Angka ringkasan harus sesuai populasi drill-down dan scope pengguna.
- [ ] Uji tabel, grafik opsional, modal, shortcut keyboard, dan kembali ke posisi semula pada web/mobile. Ukur p95 ringkasan dan drill-down pada fixture lintas Workzone dan concurrent ingest. Target awal p95 ringkasan 1 detik pada scope pilot. Jika lebih lambat, evaluasi periode bawaan atau proyeksi yang bisa dibangun tanpa menambah round trip writer.
- [ ] Gunakan flag hingga operator dapat mengenali bottleneck dari contoh yang terverifikasi. Tinjau rasio interval valid, tingkat drill-down, dan satu keputusan operasional yang benar-benar dipicu oleh laporan. Matikan subtab jika kualitas histori tidak cukup untuk interpretasi yang konsisten.

## Pilot yang diimplementasikan

- **Monitoring Durasi → Waktu per Status** membatasi pemilihan ke satu Workzone, tujuh hari secara bawaan, maksimal 31 hari, dan empat bucket operasional sebagai filter opsional. Statistik tetap membaca semua bucket saat filter kosong. Rincian valid berhalaman dapat dibuka dari angka interval. Catatan kualitas juga dapat ditelusuri per alasan dan dihitung per tiket.
- Fase selesai dipilih berdasarkan akhir interval. Event pembuka ditarik dari riwayat tiket sebelum batas periode. Untuk tiket Open, awal fase berasal dari event terakhir yang cocok dengan status serta Status Date tiket. Jika awal fase tidak valid, Status Date atau Reported Date hanya digunakan untuk menempatkan catatan kualitas dalam periode. Waktu tersebut tidak digunakan untuk menghitung durasi. P90 tampil mulai 20 interval valid per status.
- Pilot fase selesai membaca tiket Open, tiket dengan Reported Date, dan tiket Close dengan Closed At. Tiket historis di luar ketiga jalur indeks tersebut belum tercakup. Laporan menampilkan batas populasi ini di antarmuka.
- Kuota pilot adalah 5.000 kandidat per Workzone dan 64 event per tiket untuk fase selesai. Kelebihan kandidat mengembalikan kesalahan yang dapat ditindaklanjuti. Tiket yang melampaui jumlah event masuk daftar kualitas, tanpa statistik parsial. Indeks tiket dan indeks unik `ticket_id, ticket_version` yang sudah ada digunakan bersama batas per statement 1,5 detik. Ringkasan dan rincian terikat pada revisi tiket. Cursor juga terikat pada akun dan scope.
- Terapkan `0061_status_duration_read_access.sql` sebelum mengaktifkan `TICKET_STATUS_DURATION_ENABLED=true` pada API. Migrasi memberi SELECT kolom yang diperlukan kepada `dompis_api`. Rollback operasional memakai flag `false` dan reload API. Worker dan penyimpanan event tetap memakai alur yang sudah ada.
- Pilot memakai pilihan Workzone, rincian di bawah tabel, serta tautan ke drawer detail tiket. Perluasan ke Branch dan validasi kinerja pada beban produksi menunggu hasil pilot.
