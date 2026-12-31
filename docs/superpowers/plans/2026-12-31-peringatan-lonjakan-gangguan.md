# Rencana implementasi Peringatan Lonjakan Gangguan Wilayah

**Tujuan.** Operator melihat kenaikan jumlah gangguan per Workzone secara dini, beserta pembanding, data yang mendukung, dan akses ke tiket terkait.

**Arsitektur.** Mulai dari panel operasional baca-saja dengan deteksi transparan berbasis hitungan per jam. Gunakan data NOSSA lokal, filter scope, dan sinyal freshness yang sudah tersedia. Stack menggunakan SvelteKit, Elysia, TypeScript, dan PostgreSQL. Pakai jalur refresh yang ada untuk pilot. Tambah proyeksi agregat jika pengukuran query menunjukkan kebutuhan tersebut.

**Acuan.** [PRD](../../PRD.md), [aturan bisnis](../../Business-Rules.md), [panduan desain](../../Design-System.md), `apps/api/src/reports.ts`, dan `apps/api/src/sync-control.ts`.

## Alur dan UI

1. Operator membuka **Lonjakan Gangguan** dari Overview Ticket Management. Default menampilkan jam WIB terakhir yang sudah ditutup. Pilih Workzone atau Branch, lalu navigasi ke jam sebelumnya. Tampilkan indikator **Dihitung pada**, rentang jam, dan kondisi sinkronisasi untuk memberi konteks.
2. Tabel berisi Workzone, jumlah tiket, pembanding, selisih, dan status data. Urutkan berdasarkan selisih terbesar dengan tie-break yang stabil. Buka rincian melalui klik baris. Drawer memperlihatkan total dan pembanding historis, jenis tiket terbesar, indikator GAMAS terkonfirmasi jika ada, serta daftar insiden dalam scope. Teks konkret seperti **18 tiket dalam satu jam, median pembanding 5** cukup untuk memahami sinyalnya.
3. Tampilkan status **Lonjakan**, **Data masih bertambah**, dan **Pembanding belum cukup** sebagai teks. Zero yang terukur dibedakan dari periode yang tidak dapat dinilai. Pada ponsel, prioritaskan Workzone, angka saat ini, pembanding, dan waktu. Grafik mini bisa ditambahkan setelah tabel dan harus punya padanan teks.
4. Rilis awal memberi sinyal di aplikasi. Jika operator kemudian membutuhkan notifikasi, evaluasi aman untuk opt-in per scope, satu pesan per insiden/jam, cooldown, dan cooldown lintas ulang polling. Notifikasi eksternal merupakan keputusan produk terpisah dari MVP.

## Backend dan aturan deteksi

- Hitung incident unik berbasis `reported_at` pada jam WIB penuh `[awal, akhir)`, dengan tiket gangguan yang memenuhi definisi bisnis yang sama untuk jam target dan histori. Gunakan lifecycle apa pun yang memenuhi populasi agar penutupan tiket setelah jam itu tidak mengurangi jumlah laporan. Pakai scope sekarang dan labelnya. Gunakan `first_source_seen_at` untuk mengamati tiket yang terlambat masuk. Jangan menghitung satu tiket per observasi upstream atau menambahkan kembali tiket yang reopen sebagai laporan baru.
- Usulan MVP membandingkan jam target dengan median jam dan hari yang sama dari enam minggu sebelumnya. Butuh minimal empat periode pembanding yang memenuhi syarat. Tandai lonjakan jika `jumlah >= 10`, selisih dari median `>= 5`, dan jumlah `>= 2 × max(median, 1)`. Parameter awal disetujui setelah meninjau distribusi aktual. Versikan formula dan tampilkan jumlah sampel agar operator bisa memeriksa alasan.
- Mulai dari jam terakhir yang selesai dengan jeda 15 menit untuk keterlambatan sinkronisasi. Jam yang polling-nya terganggu atau datanya belum dapat dibandingkan diberi status **Data masih bertambah** dan tidak menghasilkan peringatan pasti. Bedakan slot dengan nol tiket dan slot tanpa sinyal polling yang cukup. `coverage_unproven` tetap dicatat sebagai batas kualitas data, termasuk ketika perhitungan lokal tetap tersedia. Perubahan data telat memicu revisi hitungan pada refresh yang wajar.
- Gunakan relasi GAMAS eksplisit sebagai konteks dan tampilkan **jumlah tiket** terpisah dari jumlah kelompok GAMAS yang terlihat di scope. Nama atau ID induk di luar scope tidak dikirim. Jenis dominan adalah distribusi dari tiket yang sudah cocok dengan drill-down. Lonjakan statistik tidak menetapkan sebab gangguan.
- Mulai dengan data lokal dan kueri terbatas pada Workzone atau satu Branch yang sudah diverifikasi biayanya. Gunakan satu kueri per kelompok hasil dengan agregasi set-based. Jangan menjalankan satu kueri per Workzone. Jika perbandingan enam minggu terlalu mahal, bandingkan proyeksi agregat per jam yang incremental dan rewind terbatas untuk data terlambat. Penggunaan proyeksi mengikuti hasil benchmark dan parity, serta tidak menambah proses scheduler.

## API dan frontend

| Bagian | Keputusan |
| --- | --- |
| Ringkasan | Tambahkan `GET /tickets/incident-spikes` di `apps/api/src/tickets.ts` dan pakai akses halaman Ticket Management, `tickets.read`, serta scope yang berlaku. Query menerima `scopeLevel`, `scopeId`, dan jam target WIB yang sudah selesai. Respons berisi `asOf`, versi aturan, indikator `dataStatus`, jumlah aktual, median, jumlah sampel, selisih, dan freshness per scope. |
| Rincian | Tambahkan `GET /tickets/incident-spikes/tickets` dengan periode dan predicate populasi yang sama, keyset pagination, serta scope yang berlaku. Tampilkan konteks GAMAS, tipe dominan, dan daftar tiket dari hasil yang sama. Endpoint membaca data lokal. |
| DB dan akses | Pakai query scope serta rentang waktu dari laporan yang sudah ada. Lindungi API dari parameter rentang terlalu lebar dan kombinasi scope yang tidak konsisten. Pastikan agregat tidak mengandung hitungan luar scope. Profil query baca sebelum menambah tabel, indeks, atau write amplification. |
| Frontend | Modul Svelte terpisah dipasang di Overview Ticket Management atau penyaji dashboard yang disetujui. Gunakan filter/pager yang ada, refresh hanya ketika panel terlihat, dan tahan snapshot saat drill-down terbuka. Pertahankan label waktu, judul yang dapat dibaca screen reader, dan alternatif tabel untuk grafik. |

## Tahap dan penerimaan

- [ ] Hitung hasil historis pada scope pilot dan tinjau sampel sinyal benar/salah dengan operator. Setujui definisi tiket gangguan, ambang absolut, rasio, jeda, dan minimum pembanding sebelum publikasi.
- [ ] Uji pembanding nol, pembanding kurang dari empat, data terlambat, jeda polling, tiket reopen, zona waktu WIB, backlog NOSSA, dan satu GAMAS yang membawa banyak child. Uji drill-down sesuai hitungan dan tidak membuka tiket atau relasi luar scope. Uji query regional dengan kategori campuran tanpa N+1.
- [ ] Validasi responsif, loading, stale, dan data yang direvisi saat operator berpindah jam. Jalankan benchmark ringkasan bersama polling dan pembaca. Target awal p95 1 detik pada scope pilot. Jika anggaran gagal, kecilkan cakupan awal dan ukur proyeksi incremental sebelum rollout.
- [ ] Aktifkan melalui flag untuk satu scope selama dua minggu. Ukur jumlah sinyal yang diterima operator sebagai berguna, false positive yang dilaporkan, waktu dari lonjakan ke tindakan, dan biaya refresh. Keputusan memperluas scope atau kanal notifikasi mengikuti hasil pilot.
