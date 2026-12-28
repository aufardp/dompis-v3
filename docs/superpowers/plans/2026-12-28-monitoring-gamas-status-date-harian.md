# Rencana Status Date hari ini untuk Monitoring GAMAS

**Tujuan.** Membuka Monitoring GAMAS langsung pada gangguan aktif dengan Status Date hari ini WIB, sambil menyediakan akses cepat ke gangguan aktif yang masih berjalan dari hari sebelumnya.

**Arsitektur.** API menentukan hari WIB dan meneruskan batas waktu ke pemilihan induk GAMAS di PostgreSQL. Daftar, ringkasan, dampak wilayah, detail induk, dan daftar anak menggunakan pilihan grup yang sama. Angka dampak mencakup tiket anak yang dapat dilihat oleh akun pengguna.

## Aturan tampilan

| Tampilan | Grup yang masuk |
| --- | --- |
| Sedang aktif · Hari ini | Lifecycle induk Open dan Status Date induk berada pada hari WIB ini. |
| Sedang aktif · Semua aktif | Seluruh induk dengan lifecycle Open dalam scope pengguna, termasuk Status Date lama atau kosong. |
| Riwayat | Periode Reported Date yang dipilih pengguna. |
| Perlu diperiksa | Aturan pemeriksaan induk dan anak yang berlaku saat ini, termasuk induk yang belum tersedia. |
| Cari incident | Pencarian nomor induk atau anak dalam scope pengguna mengikuti alur pencarian yang tersedia, termasuk incident dengan Status Date lama. |

- Pilihan awal tab Sedang aktif adalah **Hari ini**. Pilihan **Semua aktif** memberi akses kembali ke backlog Open tanpa menelusuri riwayat.
- Hari ini berarti `status_at >= 00.00 WIB` dan `status_at < 00.00 WIB besok`. Nilai kosong tidak masuk. Induk dilaporkan kemarin dengan Status Date hari ini tetap masuk jika Open. Induk yang sudah Closed hari ini tersedia di Riwayat atau pencarian incident.
- Terapkan tanggal pada **induk** saat menentukan grup. Untuk setiap induk yang lolos, sertakan anak lama dan baru yang berada dalam scope akses serta filter wilayah. Contoh, induk dengan Status Date hari ini dan lima anak yang belum berubah hari ini tetap menampilkan lima anak yang terlihat.
- Urutan gangguan baru tetap menggunakan Reported Date induk sebagaimana urutan saat ini. Kartu daftar dan panel detail dapat menampilkan Status Date sebagai field ringkas di samping waktu laporan. Hindari keterangan panjang di bawah judul.
- Gunakan label **Gangguan aktif hari ini** pada ringkasan hari ini dan **Gangguan masih aktif** pada Semua aktif. Saat hasil kosong, sediakan tindakan **Lihat semua aktif**. Jumlah tiket anak yang ditampilkan berasal dari seleksi dan scope yang sama dengan daftar.

## Langkah implementasi

- [x] **Kontrak dan seleksi basis data.** Tambahkan tipe pilihan `today | all` pada kontrak Monitoring GAMAS di `packages/contracts/src/gamas.ts`, dan properti opsional `activeStatusDay: { from: Date; before: Date }` pada `GamasFilters` di `packages/db/src/gamas.ts`. Dalam `gamasSelection()`, gabungkan batas tanggal dengan kondisi `t.lifecycle = 'open'` pada CTE induk untuk tampilan aktif. Pertahankan join anak dan predikat izin existing. Proyeksikan `statusAt` induk ke daftar dan detail. Untuk grup tanpa induk yang dapat dilihat, nilai Status Date induk kosong.
- [x] **Rute dan paginasi.** Gunakan `activeRange=today|all` pada `GET /api/gamas/dashboard`, `/groups/:anchorId`, dan `/groups/:anchorId/children` di `apps/api/src/gamas.ts`. Satu resolver menerapkan batas dari `getJakartaDayBounds(now)` ketika view aktif tanpa pencarian incident. Kembalikan tanggal kalender WIB efektif sebagai `activeDay` pada dashboard. Ikat batas tersebut pada fingerprint cursor dashboard. Untuk detail/anak, terima `activeDay` opsional dari dashboard, tolak tanggal lama dengan `409 gamas_cursor_expired`, dan tetap jadikan jam server sebagai acuan.
- [x] **Antarmuka dan pergantian hari.** Di `apps/web/src/routes/monitoring-gamas/+page.svelte`, tampilkan pilihan **Hari ini** dan **Semua aktif** pada tampilan aktif. Simpan pilihan di URL dan teruskan parameter yang sedang diterapkan ketika membuka detail atau memuat anak. Saat hari berganti atau API mengembalikan 409, muat halaman pertama kembali dan tutup detail dari pilihan lama. Tampilkan Status Date induk pada daftar dan `GamasDetailPanel.svelte`.
- [x] **Regresi.** Tambahkan fixture di `packages/db/src/gamas.test.ts` untuk induk sebelum batas awal, tepat awal, sebelum akhir, tepat akhir, dan Status Date kosong. Uji induk Open dari kemarin yang baru mendapat Status Date hari ini, induk yang Closed hari ini, serta anak lama dan di luar scope. Cocokkan angka daftar, detail, dampak wilayah, dan anak pada Hari ini dan Semua aktif. Uji bahwa pencarian incident, Riwayat, dan Perlu diperiksa tetap dapat memunculkan tiket yang relevan. Uji pergantian hari dan cursor API. 
- [ ] **Performa.** Bandingkan rencana query pada data representatif bila diperlukan untuk mengevaluasi usulan indeks.

## Dampak operasional

Penyaringan berjalan pada query baca. Desain ini memakai kolom Status Date yang sudah tersedia, sehingga migrasi dan backfill tidak diperlukan. Angka pada tab Hari ini dapat turun setelah tengah malam WIB karena jendela pindah ke hari baru. Mode Semua aktif tersedia untuk melanjutkan pemantauan gangguan lama yang belum pulih.
