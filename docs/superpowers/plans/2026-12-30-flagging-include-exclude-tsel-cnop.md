# Rencana Implementasi Flagging Include dan Exclude TSEL

> **Untuk pelaksana** — Gunakan `executing-plans` setelah desain disetujui. Verifikasi tahap backend sebelum menghubungkan tampilan.

**Tujuan** — Tandai tiket TSEL berdasarkan Actual Solution dan keluarkan tiket yang cocok dengan penanda dari perhitungan TTR CNOP. Sediakan daftar tiket yang dikeluarkan agar perubahan angka bisa ditelusuri.

**Arsitektur** — Hitung flag dari kolom kanonis `tickets.actual_solution` saat dibaca. Gunakan aturan yang sama pada ringkasan CNOP, rincian CNOP, dan badge detail tiket. Klasifikasi tiket serta penyimpanan fakta NOSSA mengikuti alur existing.

**Stack** — PostgreSQL, Drizzle, Bun, Elysia, TypeScript, SvelteKit.

**Status** — Implementasi lokal selesai. Pratinjau agregat dan pengukuran pada volume representatif menunggu data staging atau akses read-only yang disetujui.

## 1. Aturan dan cakupan

Flag ini bermakna **kelayakan CNOP berdasarkan Actual Solution**. Flag bukan hasil Comply atau status tiket.

| Kondisi | Flag | Perlakuan di TTR CNOP |
|---|---|---|
| Jenis Tiket 1 `TSEL`, Actual Solution memuat `TELKOMSEL`, `DOUBLE TICKET`, `POWER`, `CANCEL TIKET`, atau `CRA ACTIVITY` | Exclude | Tampil di daftar pengecualian jika kelasnya termasuk cakupan CNOP. Keluar dari Comply, Not Comply, Belum dapat dinilai, Real, Ach, dan prognosa. |
| Jenis Tiket 1 `TSEL`, Actual Solution kosong atau tidak cocok dengan penanda | Include | Dinilai sesuai aturan CNOP jika kelasnya termasuk cakupan dan Resolved Date valid. |
| Jenis Tiket 1 selain `TSEL` | Tidak berlaku | Badge disembunyikan. |

Usulan pencocokan: abaikan kapitalisasi. Cocokkan kata utuh dan frasa dengan toleransi spasi berulang, tab, tanda hubung, atau underscore di antara kata. `POWER`, `(Power)` dan `DOUBLE-TICKET` cocok, sedangkan `POWERLINK` dan `TELKOMSELNET` tidak cocok. Aturan kata juga mencocokkan `BUKAN POWER`, karena frasa itu masih memuat kata `POWER`. Pratinjau diperlukan untuk melihat apakah pengecualian berbasis penyangkalan dibutuhkan. Jika lebih dari satu penanda cocok, tampilkan semua alasan pada detail, dengan satu hitungan Exclude per tiket.

Populasi CNOP tetap dibatasi pada Low, Minor, Major, Critical, dan Premium, termasuk dua label Premium yang sudah didukung. TSEL generik dan TSEL CNQ dapat diberi badge di detail tiket, sementara cakupan laporan tetap lima kelas. Actual Solution kosong berarti Include berdasarkan aturan ini dan tiket dengan Resolved Date kosong tetap masuk Belum dapat dinilai bila memenuhi cakupan.

## 2. Backend dan database

- `packages/contracts/src/nossa-ticket-projection.ts` sudah memetakan `Actual_Solution` ke `actualSolution`. Kolom `public.tickets.actual_solution` tersedia dan sudah dibaca oleh API tiket. Gunakan kolom ini sebagai satu-satunya input aturan. Teks Summary, Worklog, dan Description tetap memiliki fungsi masing-masing.
- Tahap awal **tanpa kolom, tabel, atau indeks baru**. Flag dihitung saat laporan atau detail dibaca. Hasil mengikuti Actual Solution terbaru, termasuk ketika teks diperbarui lewat sinkronisasi. Tidak perlu backfill untuk memperoleh flag dari data yang sudah tersedia. Penyimpanan snapshot final per bulan menjadi kebutuhan terpisah bila angka laporan yang sudah ditutup harus dibekukan.
- Tambahkan katalog kode dan label penanda di `packages/contracts/src/tsel-cnop-eligibility.ts`. Tambahkan satu ekspresi SQL bersama di `packages/db/src/tsel-cnop-eligibility.ts` yang menghasilkan flag dan alasan dari Jenis Tiket 1 serta Actual Solution. Pencocokan menggunakan parameter SQL dan tidak menerima pola dari browser.
- Di `packages/db/src/pengawalan-mttr-cnop.ts`, evaluasi flag pada kandidat yang sudah dibatasi bulan, kelas, topik terbit, dan scope wilayah. Ringkasan mengagregasi Include sesuai hasil penilaian existing dan menghitung Exclude secara terpisah. Sebuah wilayah yang hanya punya Exclude tetap bisa dibuka di daftar pengecualian tanpa menghasilkan baris KPI dari tiket yang dikeluarkan.
- Perluas respons `GET /api/pengawalan/pemenangan-balnus/mttr-cnop` dengan daftar ringkas pengecualian per wilayah. Tambahkan pilihan `result=excluded` pada API rincian existing dengan cursor dan batas 50 tiket. Rincian Comply, Not Comply, dan Belum dapat dinilai menyaring Include. Rincian Exclude mengembalikan incident, kelas, wilayah, dan kode alasan, serta menerapkan scope dan filter yang sama dengan ringkasan. Actual Solution lengkap tetap dapat dilihat lewat detail tiket oleh akun yang memiliki akses.
- Di proyeksi detail `packages/db/src/tickets.ts` dan API `apps/api/src/tickets.ts`, pakai ekspresi bersama untuk menambah field `cnopEligibility` dengan flag dan alasan. Gunakan field opsional atau `null` pada tipe selain TSEL. Tambahkan field tersebut ke skema respons Elysia dan tipe frontend. ID, lifecycle, bucket, dan Actual Solution tetap berasal dari data kanonis tiket.
- Naikkan versi kebijakan laporan CNOP. Publikasi aturan dapat mengubah hasil laporan bulan lampau yang memakai Actual Solution terkini. Jalankan pratinjau agregat per kelas dan wilayah sebelum aktivasi. Ukur waktu kueri pada data representatif dan periksa `EXPLAIN`; pemrosesan cukup pada kandidat periode terpilih dan memakai satu kueri agregat atau rincian berhalaman.

```mermaid
flowchart LR
    A[Actual Solution kanonis] --> B[Evaluasi flag untuk TSEL]
    B --> C[Include]
    B --> D[Exclude dan kode alasan]
    C --> E[Comply, Not Comply atau Belum dapat dinilai]
    E --> F[Real, Ach dan prognosa]
    D --> G[Daftar pengecualian CNOP]
    B --> H[Badge detail tiket]
```

## 3. Frontend

- **TTR CNOP** — Pertahankan tabel KPI lima kelas yang sudah rapat. Tambahkan baris ringkas **Tiket dikecualikan** di bawah tabel KPI. Klik jumlah membuka dialog pengecualian yang memakai filter laporan. Sajikan jumlah per wilayah di ringkasan pengecualian agar dapat ditelusuri untuk Area, Region, dan Branch. Tampilkan panel ini juga bila hasil hanya berisi tiket Exclude.
- **Dialog pengecualian** — Gunakan tabel **Incident**, **Jenis tiket**, **Branch**, dan **Alasan Exclude**. Tampilkan beberapa penanda pada baris yang sama. Pakai modal dan pagination yang sudah dipakai CNOP.
- **Detail tiket TSEL** — Letakkan badge **Include** atau **Exclude** di dekat **Actual Solution** dengan label **Kelayakan TTR CNOP**. Untuk Exclude, tampilkan alasan, misalnya `POWER` dan `DOUBLE TICKET`. Role pemegang akses laporan dapat melihat angka serta rincian pengecualian dalam scope. Panduan rumus dan target tetap khusus Superadmin.
- Pertahankan teks status agar dapat dibaca tanpa mengandalkan warna, sediakan fokus keyboard pada dialog, dan verifikasi desktop, ponsel, serta tema terang dan gelap.

## 4. Tahap pengerjaan dan kriteria lulus

- [ ] Siapkan fixture lima penanda, beberapa kecocokan sekaligus, variasi kapital dan spasi, token yang keliru seperti `POWERLINK`, Actual Solution kosong, serta tipe di luar TSEL. Uji bahwa alasan dan flag memakai satu aturan.
- [ ] Tambahkan flag dalam kandidat CNOP dan proyeksi detail. Uji Include pada batas TTR, Include tanpa Resolved Date, Exclude dengan dan tanpa Resolved Date, Premium alias, CNQ di luar cakupan, dan perubahan Actual Solution dari Include ke Exclude.
- [ ] Hubungkan ringkasan, dialog, dan badge detail. Uji ringkasan serta daftar rincian pada bulan, level, dan wilayah yang sama. Periksa wilayah yang seluruh tiketnya Exclude, kondisi data kosong, serta pengguna di luar cakupan.
- [ ] Verifikasi dengan PostgreSQL disposable dan uji Chrome. Untuk setiap wilayah dan kelas, buktikan `kandidat yang masuk cakupan = Comply + Not Comply + Belum dapat dinilai + Exclude`. Real memakai Comply dan Not Comply saja. Semua penyebut dan kebutuhan Comply tambahan harus sesuai dengan daftar rincian.
- [ ] Jalankan pratinjau read-only, catat jumlah Include dan Exclude per kelas serta sampel terbatas per penanda. Tinjau ambiguitas `POWER` dan efek terhadap laporan bulan lampau sebelum rilis. Rollback dapat menggunakan build sebelumnya karena tahap ini tidak menulis perubahan ke tiket.
