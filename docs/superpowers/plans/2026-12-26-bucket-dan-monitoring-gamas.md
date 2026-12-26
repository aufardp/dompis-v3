# Rencana implementasi Bucket GAMAS dan Monitoring GAMAS

Rilis pertama menyediakan bucket GAMAS di Ticket Management dan Semesta, lalu mengelompokkan tiket historis secara bertahap. Rilis kedua memperjelas dampak, kemajuan pemulihan, dan kondisi yang perlu diperiksa di Monitoring GAMAS. Kedua rilis menggunakan writer NOSSA, PostgreSQL, API Elysia, SvelteKit, dan SSE yang sudah ada.

Rencana ini melanjutkan [rancangan Monitoring GAMAS](../../Monitoring-GAMAS.md) dan [rencana rilis sebelumnya](2026-12-22-monitoring-gamas-operasional.md).

## Aturan pengelompokan

| Kondisi | Bucket operasional | Hubungan di Monitoring GAMAS |
| --- | --- | --- |
| Jenis tiket 1 adalah GAMAS, atau jenis tiket 2 cocok persis dengan GAMAS, GAMAS FEEDER, GAMAS GPON, GAMAS DISTRIBUSI, atau GAMAS ODP | `gamas`, termasuk saat aturan SQM Update atau Obsolete juga cocok | Induk jika bertipe GAMAS dan tanpa referensi induk valid. Anak jika punya referensi induk yang valid. |
| Tiket Customer, Proactive, atau jenis lain merujuk ke induk GAMAS | Bucket sesuai aturan jenisnya | Anak dari induk yang dirujuk. Tampilkan penanda **Terdampak GAMAS**. |
| Tiket di luar keluarga GAMAS memenuhi aturan SQM Update atau Obsolete | Ikuti urutan prioritas yang berlaku | Keanggotaan grup tetap mengikuti jenis dan referensi. |
| Nilai jenis belum dikenali, referensi kosong atau merujuk diri sendiri | Terapkan classifier yang berlaku | Referensi tersebut tidak membentuk hubungan anak. |

Keputusan pemilik menempatkan GAMAS di atas semua aturan bucket lain. Cek jenis GAMAS sebelum cabang SQM Update yang saat ini langsung mengembalikan bucket. Pertahankan fakta sumber, alasan SQM Update, dan metadata Obsolete yang sudah tersimpan. Kecocokan memakai daftar jenis eksplisit setelah normalisasi spasi dan huruf. Jika data historis hanya memiliki jenis tiket 2 GAMAS yang valid, tiket tersebut tetap memenuhi syarat. Gunakan predicate jenis GAMAS yang sama pada classifier, backfill, dan seleksi calon induk agar ketiganya tidak menyimpang.

Validasi relasi dari `gamas_incident` yang berasal dari `Induk_gamas`. Nama aset, potongan Summary, dan kemiripan nomor incident tidak membentuk relasi. Hubungan induk–anak tidak mengubah KPI anak. Perpindahan bucket mengikuti definisi laporan yang ada dan harus terlihat di audit sebelum backfill.

## Tahap 1 — Kontrak, database, dan Ticket Management

- [ ] Jalankan audit baca saja atas jenis 1 dan 2 yang dinormalisasi, bucket saat ini, lifecycle, dan keberadaan relasi valid. Tampilkan distribusi perpindahan dari setiap bucket, termasuk SQM Update dan Obsolete, kandidat dengan jenis 2 saja, serta dampak terhadap laporan. Gunakan hasil ini untuk memverifikasi cakupan backfill.
- [ ] Perluas `OperationalBucket` dan beri versi baru pada `packages/contracts/src/operational-bucket.ts`. Pakai classifier yang sama pada writer, perubahan SQM Update, dan backfill. Uji seluruh keluarga GAMAS, spasi/huruf, tipe mirip, dan relasi tanpa jenis GAMAS. Pada benturan dengan SQM Update atau Obsolete, tegaskan hasil `gamas` dan pertahankan metadata tiket.
- [ ] Buat migrasi Drizzle yang mengizinkan `gamas` pada constraint `tickets_bucket_check` dan `ticket_workzone_rollups_bucket_check`. Trigger rollup sudah menangani perpindahan bucket. Verifikasi pengurangan dari bucket lama dan penambahan ke GAMAS dalam transaksi yang sama. Ukur lock dan waktu migrasi di staging sebelum menjalankannya di produksi.
- [ ] Perbarui kontrak request dan respons di `apps/api/src/tickets.ts`, `apps/api/src/reports.ts` dan `apps/api/src/semesta-filters.ts`. Periksa konsumen tetap di overview, Rekap Workorder, Detail WO HI, lookup incident, dan Semesta Export. Tambahkan hitungan GAMAS pada ringkasan yang menampilkan rincian per bucket agar jumlah per kategori konsisten dengan total. Gunakan predicate dan scope yang sama untuk list, ringkasan, drilldown dan ekspor.
- [ ] Tambahkan **GAMAS** ke `apps/web/src/lib/ticket-management-buckets.ts` dan navigasi Ticket Management. Gunakan rute dinamis `/ticket-management/gamas`, filter jenis 2 yang sudah ada, serta filter status dan wilayah. Tampilkan **Semua subjenis** sebagai pilihan awal dan pertahankan filter aktif di URL.
- [ ] Tambahkan tautan **Lihat di Monitoring GAMAS** dari detail tiket berjenis atau terkait GAMAS. Gunakan incident tiket yang sedang dilihat sebagai masukan pencarian. Pemeriksaan scope server menentukan grup dan anak yang dapat dibuka. Tampilkan status, subjenis, wilayah, dan tanggal laporan di tabel bucket. Tampilkan indikator **Terdampak GAMAS** pada tiket yang memiliki relasi valid.

## Tahap 2 — Backfill yang dapat dilanjutkan

- [ ] Buat tugas backfill GAMAS memakai pola `preview`, `apply`, dan `rollback` dari `scripts/backfill-operational-buckets.ts`. Skrip tersebut khusus Channel 28 dan memegang advisory lock selama proses. Gunakan kembali pola jurnal dan verifikasi versi, dengan penguncian transaksi per batch agar writer dapat berjalan di sela batch.
- [ ] Saat preview, ambil batas UUID atas tetap dan gunakan keyset UUID. Keluarkan ringkasan kandidat, perpindahan per bucket/lifecycle, pengecualian aturan, dan jumlah baris yang sudah benar. Periksa execution plan pada data representatif. Tentukan ukuran batch dari pengukuran, mulai pilot sekitar 200 tiket per transaksi, dengan timeout dan jeda yang dapat disetel.
- [ ] Saat apply, hitung ulang bucket dari nilai tiket saat ini di bawah lock yang sama dengan writer. Ubah hanya bucket dan metadata perubahan seperti versi aturan dan versi tiket. Simpan nilai lama dan hasil yang diharapkan ke jurnal yang dapat dipakai untuk melanjutkan atau membatalkan perubahan. Simpan cursor setelah commit. Catat kontensi dan ulangi batch dengan batas percobaan. Jika versi tiket berubah sebelum dikunci, hitung ulang kelayakannya atau catat untuk pemeriksaan berikutnya.
- [ ] Verifikasi hasil pilot dengan membandingkan tiket aktual, rollup per Workzone, ringkasan API, dan ekspor. Publikasikan revisi tiket dengan mekanisme SSE yang sudah ada dan ukur frekuensinya selama backfill. Lanjutkan bertahap setelah total tiket, lifecycle, dan laporan yang terkait sesuai hasil preview. Ulangi preview setelah selesai dan laporkan kandidat tersisa.
- [ ] Untuk rollback, nonaktifkan aturan writer baru terlebih dahulu jika perlu mengembalikan bucket. Gunakan jurnal untuk mengembalikan baris yang masih cocok dengan versi hasil backfill. Jika sudah ada pembaruan baru, catat konflik untuk ditinjau. Pertahankan perubahan skema yang kompatibel selama transisi dan verifikasi rollup kembali. Simpan jurnal tanpa payload tiket atau PII.

## Tahap 3 — Peningkatan Monitoring GAMAS

Tata letak utama tetap memakai halaman `/monitoring-gamas`, dengan satu baris per gangguan dan detail yang dibuka sesuai kebutuhan.

```text
Monitoring GAMAS                                      Data diperbarui 10.42 WIB
[ Aktif ] [ Riwayat ] [ Perlu verifikasi ]
[ Cari incident          ] [ Wilayah ] [ Subjenis ] [ Status ] [ Urutan ]
Gangguan aktif               Tiket anak terlihat               Perlu verifikasi

Incident induk   Subjenis   Wilayah  Status   Dilaporkan   Anak aktif / total
INC…             Feeder     …        Aktif    …            …             [Lihat]

Detail gangguan
[ Ringkasan ] [ Dampak & aset ] [ Tiket anak ]
```

- [ ] Pertahankan default **terbaru berdasarkan waktu laporan induk**, dengan waktu kosong di akhir dan UUID sebagai pemecah seri. Pada halaman pertama, gunakan SSE yang sudah ada agar gangguan aktif dengan waktu laporan terbaru muncul di atas. Saat operator membaca halaman berikutnya, tampilkan pemberitahuan **Ada gangguan baru** dengan tombol ke halaman pertama. Pertahankan posisi dan fokus saat detail terbuka.
- [ ] Gunakan API yang ada di `apps/api/src/gamas.ts`. Tambahkan hasil opsional `activeChildren` dan `reviewReasons` pada kontrak dashboard/detail di `packages/contracts/src/gamas.ts` serta query `packages/db/src/gamas.ts`. Hitung anak aktif dari scope dan filter yang sama dengan daftar anak. Tambahkan filter alasan pada tab **Perlu verifikasi** dengan kode `parent_unavailable`, `parent_status_unknown`, dan `closed_with_active_children`. Gunakan jam keterlambatan atau ambang usia hanya jika ada definisi operasional yang disetujui.
- [ ] Untuk induk yang belum masuk database atau tidak boleh dilihat, gunakan label **Detail induk tidak tersedia**. Untuk induk yang terlihat sudah Closed dengan anak aktif, tampilkan alasan dan buka daftar anak yang relevan. Kelengkapan dampak ditampilkan di detail. Promosikan ke filter review hanya setelah ada definisi field wajib dan cakupan historis yang terukur.
- [ ] Di detail, pisahkan **Layanan terdampak menurut NOSSA**, **Tiket anak menurut NOSSA** dan **Tiket anak yang dapat Anda lihat**. Pertahankan nilai nol dan tampilkan **Belum tersedia** jika nilainya kosong. Jangan jumlahkan kategori layanan menjadi total jika NOSSA sudah memberikan total resmi atau kategori saling tumpang tindih. Pada scope terbatas, sembunyikan angka total induk yang cakupannya tidak bisa dijelaskan dengan aman, termasuk dampak layanan agregat jika tidak dapat diatribusikan ke wilayah yang boleh dilihat.
- [ ] Gunakan ulang `projectGamasImpactDetails` untuk ODC/ODP dari Summary dan TKNODE, sumber tiap aset, serta penyebab, solusi, dan Worklog. Tampilkan aset sebagai daftar dengan sumber dan penanda jika terpotong. Kelompokkan ODP di bawah ODC hanya jika hubungan jaringan bisa diverifikasi. Pertahankan pemisahan hitungan, aset, dan catatan teknis melalui tab detail agar tabel utama ringan.
- [ ] Pertahankan pagination 25 grup dan 25 anak serta batas riwayat API yang sudah berlaku. Lakukan parsing aset hanya saat detail dibuka. Ukur query daftar, agregasi, dan review pada scope global serta terbatas memakai fixture representatif. Tambah indeks atau pisahkan agregasi jika rencana kueri dan baseline menunjukkan kebutuhan. Semua perubahan UI membaca data lokal melalui API, SSE, dan fallback yang sudah ada.

## Pemeriksaan sebelum peluncuran

- [ ] Jalankan tes classifier, integrasi list/overview/report/export dan rollup pada PostgreSQL disposable. Gunakan fixture yang membuktikan bucket anak Customer tetap Customer, rekap GAMAS cocok dengan daftar, dan pengulangan backfill tidak mengubah tiket lagi. Uji kontensi writer serta rollback setelah tiket diperbarui sumber.
- [ ] Uji scope akun global dan terbatas. Skenario wajib mencakup induk di luar scope tetapi anak terlihat, induk terlihat dengan sebagian anak tersembunyi, perbedaan hitungan NOSSA dan DOMPIS, kandidat jenis 2 saja, respons kosong, dan anak aktif pada induk Closed. Uji tautan dari Ticket Management dan pembaruan SSE di desktop serta ponsel.
- [ ] Jalankan `bun run typecheck`, `bun run build`, dan `git diff --check`. Tinjau migrasi pada skema baru dan skema berisi data lama. Bandingkan latensi API, durasi transaksi batch, beban rollup dan keterlambatan polling sebelum/sesudah pilot. Sasaran awal mengikuti rencana sebelumnya, p95 daftar/detail maksimal 500 ms dan waktu commit hingga baris tampil maksimal 5 detik pada tab aktif dengan SSE sehat. Kalibrasi sasaran dari baseline staging.
- [ ] Rilis skema dan konsumen API/web sebelum mengaktifkan writer yang bisa menghasilkan `gamas`. Setelah kompatibilitas terverifikasi, aktifkan writer, jalankan pilot backfill, lalu perluas. Rilis peningkatan Monitoring GAMAS secara terpisah setelah angka dan scope dashboard diverifikasi.

Dokumen ini adalah rancangan. Audit produksi, pengukuran baseline, pengujian implementasi, dan backfill masih menjadi bagian dari tahap pelaksanaan.
