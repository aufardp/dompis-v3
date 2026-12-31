# Rencana implementasi Gangguan Berulang per Layanan

**Tujuan.** Operator dapat mengetahui apakah satu layanan pernah mengalami beberapa gangguan dan membuka insiden terkait tanpa menelusuri Semesta satu per satu.

**Arsitektur.** Mulai dari panel **Riwayat gangguan** pada drawer tiket. Tahap kedua menyediakan analisis agregat di Semesta setelah definisi dan biaya query tervalidasi. Gunakan data lokal dan scope per tiket dari backend saat ini. Stack menggunakan SvelteKit, Elysia, TypeScript, dan PostgreSQL.

**Acuan.** [PRD](../../PRD.md), [aturan bisnis](../../Business-Rules.md), [field mapping](../../Field-Mapping.md), `packages/db/src/tickets.ts`, dan `packages/db/src/gamas-relation-sql.ts`. GAUL masih ditunda dalam PRD. Label awal fitur adalah **Gangguan berulang**, dengan definisi operasional yang perlu disetujui.

## Alur dan UI

1. Dari detail tiket, operator membuka **Riwayat gangguan**. Tampilkan rentang **7 hari** dan **30 hari** sebelum waktu laporan tiket yang sedang dibuka, misalnya **3 insiden sebelumnya dalam 30 hari**. Konteks periode tetap terlihat pada tiket lama.
2. Di bawah ringkasan tampilkan Incident, Reported Date, Workzone, jenis, lifecycle, dan keterangan relasi GAMAS jika diizinkan. Tautan membuka detail dengan pola navigasi drawer yang sama. Untuk menelusuri periode lebih panjang, saat tahap kedua tersedia sediakan tautan ke Semesta dengan filter yang aman.
3. Bedakan **Belum ada riwayat di scope Anda**, **Identitas layanan tidak tersedia**, dan **Riwayat gagal dimuat**. Untuk satu insiden yang reopen, tampilkan penanda reopen yang diperoleh dari event valid pada detail. Jumlah insiden tetap satu.
4. Di Semesta, tahap kedua membuka tab **Gangguan Berulang** dengan filter periode dan wilayah. Daftar berisi kelompok layanan dengan identitas tersamar, jumlah episode, insiden terakhir, dan drill-down. Untuk tabel yang ekstensif, tampilkan jumlah dan rincian seiring pengguna membuka kelompok. Jaga agar rail filter dan pagination tetap dapat dipakai di layar sempit.

## Backend dan definisi

- Sumber awal adalah `tickets.service_no` yang sudah dinormalisasi oleh kontrak yang berlaku dan indeks `tickets_service_reported`. Validasi bentuk nomor terhadap fixture NOSSA. Nilai kosong atau placeholder tidak ikut dikelompokkan. Cocokkan domain identitas yang telah diverifikasi, misalnya `service_type` atau namespace provider bila nomor bisa digunakan ulang. Pertahankan leading zero. Hindari pencocokan kabur, penghapusan digit secara sepihak, atau penggabungan berdasarkan nama pelanggan dan teks Summary.
- Tanggal referensi versi drawer adalah `anchor.reported_at`. Hitung incident unik dalam `[anchor - interval, anchor)` lalu pisahkan satu tiket yang sedang dilihat. Jika `reported_at` tidak valid, nyatakan periode tidak dapat dihitung. Versi agregat Semesta memilih periode Reported Date WIB `[mulai, sebelum akhir)` di dalam scope. Tetapkan versi definisi sebelum menerbitkan hitungan lintas tim.
- Kandidat awal adalah tiket gangguan teknis yang memenuhi aturan bisnis yang disetujui. Supervisor harus menyepakati bucket/jenis yang eligible dan pengecualian maksimal sebelum publikasi. Pelihara dua angka, **jumlah incident** dan **jumlah episode**. Untuk layanan yang sama, incident dengan induk GAMAS eksplisit yang sama dianggap satu episode. Pertahankan tiket individual saat relasi tidak terkonfirmasi. Cocokkan relasi lewat domain GAMAS saat ini dan hormati izin tampilan induk. Reopen dapat menjadi konteks episode, bukan incident tambahan.
- Ambil scope sebelum pengelompokan, penghitungan, pembandingan, dan drill-down. Status izin ticket anchor dan setiap kandidat diverifikasi oleh server. Nomor layanan dipakai di query backend tanpa dicantumkan dalam URL, DTO baru, log, ekspor, atau analytics. Akses agregat Semesta tidak memberi akses ke identitas layanan di luar izin detail.

## API dan frontend

| Bagian | Keputusan |
| --- | --- |
| Riwayat drawer | Tambahkan `GET /tickets/:incident/related-incidents?days=7|30&after=…` pada `apps/api/src/tickets.ts`. Cari anchor melalui scope yang berlaku. Gunakan 404 untuk anchor tidak terlihat. Respons memuat periode, status ketersediaan, total di scope, dan daftar berhalaman. |
| Agregat Semesta | Tambahkan endpoint laporan berhalaman setelah pilot, dengan rentang awal maksimal 31 hari dan Workzone atau Branch yang diizinkan. Drill-down mengacu pada incident representatif yang dapat dilihat, lalu server mencari kembali kelompok dari anchor tersebut. Cursor dan revisi scope dibatasi seperti Semesta. |
| Backend | Proyeksi query khusus di `packages/db/src/tickets.ts` untuk exact lookup; tambahkan agregat ke `packages/db/src/reports.ts` hanya ketika skenario kedua siap. Keyset memakai `(reported_at, id)`. Batasi kolom dan jumlah row. `EXPLAIN` harus menunjukkan predicate identitas dan rentang sebelum menambah indeks. |
| Frontend | Tambahkan tab yang dimuat ketika dibuka pada drawer `TicketManagementPage.svelte`. Cache sementara hanya untuk incident aktif, scope, dan filter yang sama. Batalkan request saat drawer ditutup atau berpindah. Gunakan kembali komponen filter, tabel, dan paging Semesta. |

## Tahap dan penerimaan

- [ ] Validasi kualitas identitas layanan dan overlap nomor antartipe dengan agregat terotorisasi. Setujui populasi gangguan, periode, definisi episode, dan kebijakan tampilan sebelum pilot. Riwayat belum menjadi indikator GAUL resmi.
- [ ] Uji leading zero, placeholder, reuse nomor antartipe, reopen, dua anak satu GAMAS, induk di luar scope, dan akun tanpa akses. Uji satu incident di luar scope tidak mengubah count, badge, dan urutan.
- [ ] Uji batas WIB, baris lebih dari satu halaman, jadwal tiket lama, perubahan scope, 404, dan kasus data kosong. Uji drawer pada keyboard/layar kecil. Tahap pertama ditutup setelah audit sampel menunjukkan bahwa pertalian berguna dan keliru gabung dapat ditelusuri. Terapkan target p95 API detail 200 ms sebagai baseline pilot. Ukur secara terpisah query agregat sebelum membuka tab Semesta.
- [ ] Luncurkan panel secara terpisah. Jika ada masalah pencocokan atau paparan identitas, matikan panel dan tab agregat melalui flag. Penyimpanan tiket dan histori tetap berada pada sumber kanonis.
