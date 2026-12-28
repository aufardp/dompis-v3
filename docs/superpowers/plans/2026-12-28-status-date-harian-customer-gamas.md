# Rencana implementasi Status Date harian untuk Customer dan Gamas

**Tujuan.** Batasi tampilan operasional Customer dan Gamas di Ticket Management, Rekap Workorder, Detail WO HI, dan Monitoring Durasi berdasarkan Status Date hari ini di WIB.

**Arsitektur.** API menentukan batas hari dengan `getJakartaDayBounds`. PostgreSQL menerapkan batas yang sama sebelum agregasi, penghitungan, dan paginasi. Worker ekspor Detail WO HI memakai batas tetap yang disimpan saat pekerjaan dibuat.

## Aturan bisnis

- Bucket yang dibatasi adalah `kpi_customer` dan `gamas`. Untuk tampilan gabungan, evaluasi bucket pada setiap tiket, termasuk ketika request tidak memilih bucket.
- Sumber tanggal adalah `tickets.status_at` yang dipetakan dari NOSSA `Status_Date`. Batasnya inklusif pada pukul 00.00 WIB dan eksklusif pada pukul 00.00 WIB berikutnya. Status Date kosong tidak lolos pada dua bucket tersebut. Contoh untuk 28 Desember WIB adalah `[2026-12-27T17:00:00Z, 2026-12-28T17:00:00Z)`.
- Pembatasan menjadi syarat tambahan pada empat permukaan ini. Status lifecycle, scope wilayah, dan aturan penutupan yang sudah digunakan laporan tetap menjadi syarat yang harus dipenuhi. Monitoring Durasi tetap mengukur usia dari Reported Date.
- Rentang Status Date yang dimasukkan manual di Ticket Management tetap valid dan dipakai sebagai irisan dengan batas harian untuk Customer dan Gamas. Rentang yang tidak bersinggungan menghasilkan nol tiket pada kedua bucket. Untuk riwayat, gunakan Semesta dengan filter tanggal dan scope yang sudah tersedia.
- Monitoring Durasi saat ini hanya menerima Customer, Proactive, dan Unspec. Rencana menambahkan Gamas sebagai pilihan bucket agar cakupan permintaan dapat digunakan. Kolom Gamas pada Customer tetap berarti relasi anak tiket dan tidak mengubah bucket tiket.
- Tiket Open Customer atau Gamas yang Status Date-nya kemarin akan keluar dari empat tampilan operasional. Penyaringan ini bekerja saat baca.

## Kontrak API

| Jalur | Perilaku |
| --- | --- |
| `GET /tickets` dan `GET /tickets/overview` | Terapkan aturan pada semua populasi Ticket Management, termasuk ketika bucket tidak diisi. Pertahankan parameter Status Date yang sudah ada dan bentuk respons saat ini. |
| `GET /reports/rekap-workorder` | Hitung ulang matriks, detail agregat, dan total dari populasi yang sudah disaring. |
| `GET /reports/rekap-workorder/drilldown` | Terapkan predikat yang sama pada daftar, total, dan cursor. |
| `GET /reports/rekap-workorder/hourly-close` | Gunakan populasi Closed yang sama dengan rekap, termasuk batas Status Date pada dua bucket. Jam pengelompokan tetap mengikuti timestamp yang dipakai grafik saat ini. |
| `GET /reports/detail-wo-hi` | Terapkan batas pada daftar dan total. Gunakan batas hari yang dikembalikan pada respons untuk mengikat permintaan ekspor. |
| `POST /reports/detail-wo-hi/exports` | Pertahankan body dan validasi hari WIB. Turunkan batas Status Date dari tanggal laporan yang sudah divalidasi. Simpan penanda kebijakan versi 1 pada payload internal job. |
| `GET /reports/monitoring-durasi` dan `GET /reports/monitoring-durasi/tickets` | Tambahkan nilai bucket `gamas`. Matriks dan drilldown memakai tanggal WIB yang diturunkan dari `asOf` yang sama. |

Daftar dan ringkasan terkait menghitung hari dari satu waktu referensi per request. Untuk Rekap dan Ticket Management, antarmuka memuat ulang ringkasan dan daftar bersama setelah pergantian hari sebelum membuka drilldown atau meminta halaman berikutnya. Sertakan batas efektif dan versi aturan pada identitas cursor Rekap, Detail WO HI, dan Ticket Management supaya cursor dari populasi lama ditolak melalui mekanisme `invalid_cursor` yang sudah ada. Monitoring Durasi meneruskan `asOf` dari matriks untuk penelusuran dan halaman berikutnya. Untuk Customer dan Gamas, pengguna memuat matriks hari baru jika referensi berasal dari hari sebelumnya. Waktu referensi mengikat tanggal filter, sedangkan data tetap dapat berubah akibat sinkronisasi.

## Urutan implementasi

- [ ] **Predikat PostgreSQL bersama.** Tambahkan parameter opsional `operationalStatusDay?: { from: Date; before: Date }` pada `TicketListFilters` di `packages/db/src/tickets.ts`. Pakai satu ekspresi SQL bersama di query tiket dan `packages/db/src/monitoring-duration.ts`. Gabungkan dengan scope yang sudah ada melalui AND. Untuk tiket di luar dua bucket, predikat bernilai benar. Ikat batas sebagai parameter dan bandingkan langsung ke kolom, tanpa konversi zona waktu pada setiap baris.
- [ ] **Ticket Management.** Hitung rentang WIB di `apps/api/src/tickets.ts` dan teruskan ke list serta overview. Masukkan rentang efektif ke identitas cursor. Periksa seluruh pemanggil kedua endpoint sebelum mengaktifkan kebijakan di rute yang sudah ada. Uji tampilan bucket campuran dan tanggal manual.
- [ ] **Rekap Workorder.** Di `apps/api/src/reports.ts`, teruskan filter yang sama ke matriks, drilldown dan grafik per jam. Di `packages/db/src/reports.ts` dan `packages/db/src/tickets.ts`, pastikan jalur praagregasi menolak filter baru jika dimensinya tidak dapat direpresentasikan oleh rollup, termasuk saat `TICKET_CURRENT_ROLLUPS=true`. Gunakan jalur query langsung yang sudah tersedia. Ukur waktu ringkasan, grafik, dan drilldown sebelum rollout.
- [ ] **Detail WO HI dan ekspor.** Terapkan filter pada list dan count di `apps/api/src/reports.ts`. Perluas tipe JSON pekerjaan di `packages/db/src/schema.ts` dengan penanda opsional, misalnya `operationalStatusDayVersion?: 1`. Di `apps/worker/src/semesta-export-worker.ts`, validasi penanda dan turunkan rentang dari batas laporan yang tersimpan untuk count dan setiap halaman CSV. Job lama tanpa penanda tetap memakai populasi saat job dibuat. Pertahankan pemeriksaan jumlah baris, izin ekspor dan CSRF. Deploy worker yang memahami penanda sebelum API mulai mengantrekan job baru.
- [ ] **Monitoring Durasi.** Perluas `packages/contracts/src/monitoring-duration.ts`, validator di `apps/api/src/reports.ts`, dan pilihan bucket di `apps/web/src/routes/monitoring-durasi/+page.svelte`. Di `packages/db/src/monitoring-duration.ts`, gunakan predikat bersama pada sumber data matriks dan drilldown. Derivasi batas memakai `asOf` yang sama, dan segarkan matriks apabila hari WIB telah berganti.
- [ ] **Label operasional.** Tampilkan keterangan singkat “Status Date hari ini (WIB)” pada bagian yang dibatasi. Untuk tabel gabungan, sebutkan bahwa batas berlaku pada Customer dan Gamas. Validasi pergantian hari pada halaman yang dibiarkan terbuka.

## Verifikasi dan performa

- Uji fixture sintetis pada tepat 00.00 WIB, sesaat sebelum batas akhir, tepat batas akhir, kemarin, dan Status Date kosong. Uji Customer dan Gamas pada tiap jalur serta Proactive dan Unspec sebagai pembanding.
- Cocokkan total dan isi ringkasan, daftar, drilldown, serta CSV pada data yang sama. Uji pengguna dengan scope terbatas, bucket kosong, rentang manual yang tidak beririsan, dan cursor setelah pergantian hari.
- Uji Detail WO HI yang diekspor setelah tengah malam, job lama tanpa penanda, dan kondisi jumlah tiket berubah sebelum ekspor. Uji matriks Rekap dengan rollup aktif dan nonaktif serta Monitoring Durasi dengan `asOf` yang sama di matriks dan drilldown.
- Gunakan `apps/api/src/ticket-pagination.integration.test.ts`, `apps/api/src/auth.test.ts`, `packages/db/src/current-ticket-rollup.test.ts`, dan `packages/db/src/monitoring-duration.test.ts` sebagai titik awal regresi. Jalankan pengujian database pada PostgreSQL disposable, lalu `bun run typecheck`.
- Bandingkan rencana query, latensi dan baris yang dibaca dengan data representatif sebelum dan sesudah, terutama Rekap Workorder dan Detail WO HI. Rancangan awal tidak membutuhkan migrasi atau backfill. Evaluasi indeks hanya bila rencana query dan pengukuran menunjukkan kebutuhan.
