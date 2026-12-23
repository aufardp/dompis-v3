# Pengawalan

Rancangan teknis, kontrak API, bukti workbook Monthly, dan matriks pengujian tersedia di [rencana Pengawalan dan CNOP](superpowers/plans/2026-12-22-pengawalan-cnop.md). Katalog bisa dikembangkan bersama tampilan dashboard saat aturan perhitungan masih divalidasi.

## Tujuan

Menu Pengawalan menjadi katalog kegiatan operasional. Superadmin membuat topik/kegiatan, mengisi periode dan area, lalu menghubungkannya ke dashboard yang sudah disiapkan. Pengguna memilih kartu kegiatan untuk masuk ke dashboard tersebut. Katalog ini tidak menyimpan atau menyalin data tiket KPI.

## Referensi UI

Referensi lokal bernama `design-pengawalan.png` (PNG, bukan JPEG). Halaman contoh berjudul “Pengawalan Event”, mengelompokkan kartu menjadi “Sedang berlangsung” dan “Sudah berakhir”. Kartu memuat status, gambar/logo, nama kegiatan, tanggal, posisi hari, area/lokasi, ringkasan, dan tautan dashboard.

Penerapan DOMPIS sebaiknya mengikuti struktur tersebut dengan design tokens dan AppShell yang sudah ada. Gunakan grid kartu yang mengisi ruang layar; jangan mempertahankan ruang kosong selebar screenshot. Pada layar kecil, satu kolom. Kartu seluruhnya dapat difokuskan keyboard, tetapi CTA tetap memiliki nama yang jelas, misalnya “Buka dashboard”. Status aktif/akan datang/berakhir diturunkan dari waktu mulai dan akhir dalam WIB, bukan input status yang dapat bertentangan dengan tanggal.

## Model topik yang diusulkan

- `title`: nama kegiatan, misalnya Posko NATARU 2026.
- `summary`: uraian singkat yang tampil pada kartu.
- `area_id` atau tingkat/cakupan organisasi yang disetujui; tampilan nama mengikuti master organisasi, bukan kode.
- `starts_at`, `ends_at`: periode eksplisit dengan zona waktu.
- `image_key`: referensi aset yang telah divalidasi. Upload bebas belum termasuk rancangan awal; jangan menerima path atau URL gambar tanpa validasi.
- `dashboard_url`: tujuan CTA yang ditentukan saat topik dibuat.
- `dashboard_kind`: tipe dashboard internal terdaftar atau tautan HTTPS eksternal yang diizinkan.
- `is_published`, `created_by`, `updated_by`, timestamp dan audit perubahan.

Topik terbit tampil di katalog. Draft tidak tampil untuk pengguna umum. Arsip menghilangkan topik dari daftar tanpa menghapus riwayat audit. Status yang terlihat (`Akan datang`, `Berlangsung`, `Berakhir`) dihitung dari periode. Kartu yang baru dibuat dapat ditautkan ke halaman internal yang nanti disiapkan, atau ke dashboard eksternal yang sudah tersedia.

## Akses dan navigasi

Tambahkan tautan utama `Pengawalan` di AppShell. Rancangan izin awal: `pengawalan.read` untuk melihat topik terbit dan membuka dashboard; `pengawalan.manage` untuk CRUD, publish, dan arsip. Hanya superadmin global diberi kemampuan manage. Pemberian permission tetap melalui seed/migrasi RBAC yang ditinjau, bukan pemeriksaan UI saja.

Endpoint baca selalu mengecek izin dan scope server-side. Jika dashboard menampilkan tiket, dashboard harus menggunakan authorization scope pemanggil yang sama dengan Ticket Management/Semesta. Jangan mengandalkan tautan tersembunyi atau topic area sebagai batas keamanan. Untuk dashboard eksternal, URL harus tervalidasi dan dibatasi ke HTTPS serta host yang disetujui; halaman tidak boleh menjadi open redirect.

## Dashboard KPI CNOP 3.0

`Simulasi CNOP 3.0.xlsx`, tab `REPORT KPI`, menjadi referensi bentuk dan rumus, bukan file runtime. Workbook memuat tab `REPORT KPI`, `TIKET`, `Sheet13`, `STO`, dan `LIST`; data tiket dari workbook tidak disalin ke dokumentasi atau Git. Dashboard aplikasi harus menghitung dari fakta tiket yang sudah diterima secara sah oleh DOMPIS dan proyeksi field yang tervalidasi.

Tab report menyusun data per area/region/branch dan menampilkan enam indikator: Transport Service Availability, MTTR Low, Minor, Major, Critical, Premium. Untuk lima kelompok MTTR terdapat `Comply`, `Not Comply`, `Real`, dan `Ach (%)`. Pola rumus yang tampak adalah:

```text
Real = Comply / (Comply + Not Comply) * 100
Ach  = Real / target * 100
```

Workbook memberi `Real = 100` jika Comply dan Not Comply sama-sama nol. Ini perlu keputusan pemilik KPI sebelum dipakai di aplikasi: kondisi tanpa sampel bisa berarti “tidak ada tiket yang dinilai”, bukan 100% performa.

### Temuan yang wajib diklarifikasi sebelum implementasi hitungan

1. Pada baris total AREA 3, formula Ach untuk semua kategori MTTR membagi Real dengan 70, padahal header menetapkan target Low/Minor 90, Major 80, Critical 70, Premium 90. Baris wilayah di bawahnya memakai pembagi yang mengikuti target header. Angka contoh AREA 3 (`98.33 → 140.47`, `88.70 → 126.71`, dan seterusnya) cocok dengan pembagi 70.
2. Pada baris total AREA 3, formula Premium untuk kolom Comply dan Not Comply sama-sama memfilter `NOT COMPLY`. Angka tanpa populasi tetap menghasilkan Real 100 dan Ach 142.86 karena aturan kosong di atas.
3. Definisi bisnis untuk periode bulanan, eligibility tiket, status/hasil comply, unit availability, sumber status severity, serta agregasi parent perlu disetujui. Nama kolom dan formula Excel bukan kontrak data yang cukup untuk menetapkan definisi tersebut.

Jangan menyalin dua perilaku mencurigakan itu sebagai aturan aplikasi. Sebelum dashboard KPI dikembangkan, tetapkan definisi tiap KPI dan denominator, target per kategori, perlakuan tanpa sampel, pemetaan organisasi historis, serta golden fixture anonim yang memverifikasi hasil detail dan agregat. Seluruh angka total harus dihitung ulang dari data eligible atau formula agregasi yang telah dibuktikan konsisten; jangan menjumlahkan persentase.

## Arsitektur dan performa

- Topic CRUD menggunakan API Elysia dan repository Drizzle/PostgreSQL yang sudah dipakai proyek; tidak perlu service/worker baru.
- Daftar topik hanya membaca kolom yang tampil, dengan paging sederhana bila koleksi tumbuh.
- Dashboard bulanan memakai filter waktu setengah terbuka WIB dan scope server-side. Queries memakai agregasi PostgreSQL dengan predikat eligibility yang sama untuk detail dan total.
- Jangan membaca seluruh tiket ke Bun atau memuat workbook pada runtime. Hindari query per kartu atau per wilayah; satu query agregat per tampilan dan tabel detail terpisah yang dibatasi.
- Index/cache baru hanya setelah query plan dan pengukuran menunjukkan kebutuhan.
- Perubahan topic dan tujuan dashboard diaudit. Jangan simpan URL yang berisi credential/token; URL dan judul harus divalidasi dan output di-escape.

## Tahapan implementasi

1. Konfirmasi kontrak KPI dan akses viewer.
2. Tambahkan migration tabel topic serta permission minimum, API CRUD/read dengan audit dan validasi URL.
3. Tambahkan tautan Pengawalan dan katalog responsif mengikuti referensi.
4. Buat route dashboard KPI bulanan menggunakan kontrak yang sudah disetujui, termasuk drilldown tiket yang tetap scoped.
5. Uji peran/scope, rumus terhadap fixture, bulan WIB, input URL, pagination, query plan, mobile, keyboard, serta tema light/dark.
6. Deploy migration sebelum aplikasi; uji pilot dan rollback additive.

## Versi awal

Katalog tersedia pada `/pengawalan` dan pengelolaan pada `/admin/pengawalan`. Migration `0042_pengawalan_topics.sql` menambahkan tabel topik dan memberi izin baca serta kelola kepada role superadmin. Aksi pengelolaan tetap memerlukan akun aktif dengan cakupan global. Terapkan migration 0042 sebelum menjalankan rilis API dan web.

Saat pertama membuka pengelolaan, buat draf dengan memilih area, periode WIB dan tujuan. Periksa pratinjau, simpan, lalu terbitkan. Topik dengan tujuan internal membuka dashboard CNOP dengan pilihan bulan, region, branch dan indikator. Nilai indikator berstatus belum tersedia sampai aturan hitung dan pemetaan fakta NOSSA disepakati. Sampul kegiatan dan drilldown tiket tercatat sebagai pekerjaan lanjutan.

Pilihan **Dashboard Operasional** menerima path halaman DOMPIS yang sudah tersedia, misalnya `/pengawalan/posko-nataru`. Klik pada kartu yang terbit membuka halaman tujuan. Jika path kosong, kartu membuka dashboard CNOP bawaan. Halaman tujuan tetap memeriksa hak aksesnya sendiri. Kolom path tersedia setelah migration `0043_pengawalan_internal_path.sql`.

Tautan eksternal aktif ketika URL lengkap sudah tercantum di environment API `PENGAWALAN_EXTERNAL_URLS`. Pisahkan beberapa URL dengan koma. Gunakan HTTPS dan jalur dashboard yang tepat, tanpa query string atau fragmen. Setelah perubahan konfigurasi, muat ulang proses API.

### Akses Pengawalan per role

Superadmin global dapat membuka **Administrasi → Akses Halaman**, memilih Pengawalan dan role, lalu memberikan atau mencabut akses baca. Perubahan berlaku pada semua akun dengan role tersebut. Topik harus terbit dan data tetap dibatasi oleh cakupan wilayah pengguna. Laporan MTTR juga memerlukan izin membaca tiket. Hak kelola topik diberikan secara terpisah.

Pengaturan ini juga mencakup halaman operasional dan administrasi lainnya. MTTR B2C dan MTTR CNOP dapat diatur terpisah. Ticket Management dan seluruh bucket tiket menggunakan satu pengaturan. Akses Halaman, masuk, dan ganti password adalah jalur inti sistem.

Migrasi `0045_manage_page_access.sql` menyediakan perubahan izin baca Pengawalan. Migrasi `0046_role_page_denials.sql` menambah pembatasan per halaman bagi role yang memiliki izin dasar. Setelan awal mengikuti akses yang sudah berlaku. API meminta password dan token CSRF, menolak perubahan dari formulir yang sudah kedaluwarsa, serta mencatat perubahan pada audit log dalam transaksi yang sama.
