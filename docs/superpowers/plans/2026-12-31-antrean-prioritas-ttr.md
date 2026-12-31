# Rencana implementasi Antrean Prioritas TTR

**Tujuan.** Operator dapat menemukan tiket Open yang membutuhkan tindakan, memahami alasan urutannya, dan membuka detail dengan satu langkah.

**Arsitektur.** Tambahkan tab **Perlu Ditangani** pada Ticket Management. Service baca memakai scope tiket dan sumber countdown yang sama dengan detail. Rilis pertama berupa antrean operasional baca-saja dengan pilot Workzone. Stack menggunakan SvelteKit, Elysia, TypeScript, dan PostgreSQL yang sudah ada.

**Acuan.** [PRD](../../PRD.md), [aturan TTR](../../Business-Rules.md), [design system](../../Design-System.md), dan `apps/api/src/ticket-ttr-view.ts`.

## Alur dan UI

1. Operator membuka **Perlu Ditangani**. Untuk pilot, pilih Workzone yang diizinkan. Jika akun hanya punya satu pilihan, pilih otomatis. Filter Owner Group dan bucket opsional. Filter dan tab tercermin di URL. Pilihan kategori mengubah daftar dan mengembalikan pagination ke awal.
2. Tampilkan tiga pilihan dengan hitungan untuk scope dan waktu yang sama. **Lewat batas TTR**, **Mendekati batas**, dan **Lama tanpa pembaruan**. Pada rilis awal, tiket yang memenuhi beberapa kategori masuk satu kelompok sesuai urutan tersebut, dengan alasan tambahan tetap terlihat di baris. Operator dapat memilih **Semua perlu ditangani**.
3. Tabel desktop menampilkan Incident, Workzone, Owner Group, Status, sisa waktu, dan alasan. Di ponsel, Incident, waktu, dan alasan berada di depan. Klik baris atau tautan Incident membuka drawer Ticket Management dengan tombol kembali yang mempertahankan filter dan posisi daftar. Contoh alasan **45 menit menuju batas** atau **Worklog terakhir 3 jam lalu**.
4. Tampilkan waktu perhitungan dan freshness sinkronisasi. Bedakan scope tanpa tiket, filter tanpa hasil, layanan sedang gagal, dan data sumber tertunda. Ketika data baru tersedia, tampilkan pembaruan dan pertahankan posisi/fokus operator. Hindari perpindahan baris ketika pengguna sedang membuka detail.

## Backend dan definisi

- Pakai `lifecycle='open'` dan predikat scope Ticket Management. Antrean lintas hari sengaja memuat tiket berisiko lama agar insiden yang belum selesai tetap terlihat. Label **Semua tanggal** menjelaskan cakupan khusus antrean. Aturan Status Date harian di halaman bucket tetap berlaku pada halaman tersebut.
- Dasarkan pengurutan waktu pada nilai `priorityCountdownAt` dan threshold yang diturunkan dari `calculateTicketTtrView`, termasuk jalur Customer B2B, Booking, dan kondisi tanpa tenggat. Tampilkan waktu operasional yang sama dengan drawer. Pisahkan dari label compliance resmi yang memakai aturan dan batasnya sendiri. Jika aturan countdown menetapkan tenggat yang sudah lewat tepat pada `asOf`, masukkan ke **Lewat batas TTR**.
- Usulan untuk kategori ketiga adalah tanpa aktivitas selama tiga jam, dari waktu `status_at` atau `last_work_log_at` yang terbaru dan valid. Untuk tiket tanpa kedua sinyal gunakan `reported_at` hanya ketika valid, dengan label **Belum ada pembaruan tercatat**. Abaikan timestamp di masa depan dan tandai data tidak cukup bila semuanya kosong. `updated_at` lokal tidak menjadi bukti aktivitas operator.
- Urutkan kelompok lewat/mendekati menurut tenggat paling awal, kelompok lama menurut waktu aktivitas paling lama, lalu UUID sebagai pemecah seri. Predikat daftar dan hitungan sama. Untuk pilot, hitung dari seluruh populasi Open dalam Workzone dengan batas biaya yang didokumentasikan. Jika scope melebihi anggaran, minta scope lebih kecil. Jangan mengurutkan sekumpulan baris yang dipotong sebelum risiko dihitung. Setelah benchmark, pilih proyeksi deadline yang bisa diindeks bila ekspansi Branch membutuhkannya. Jika memakai proyeksi, versi aturan, rekalkulasi setelah perubahan aturan, dan parity dengan drawer merupakan syarat rilis.

## API dan frontend

| Bagian | Keputusan |
| --- | --- |
| API | Tambahkan `GET /tickets/priority-queue` di `apps/api/src/tickets.ts` sebelum route incident dinamis. Validasi `workzoneId`, `ownerGroup`, `bucket`, `risk`, dan cursor. Warisi `tickets.read`, kontrol akses halaman, dan scope server. |
| Respons | Kirim `asOf`, indikator freshness, tiga count, `items`, dan `nextCursor`. Item memuat Incident, status, Workzone, Owner Group, `deadlineAt`, `lastActivityAt`, kategori dan `reasonCodes`. Gunakan DTO allowlist. |
| Pagination | Gunakan keyset stabil yang mengikat scope, filter, waktu perhitungan, dan kunci urut. Batalkan cursor saat scope berubah. Dari revisi data yang membuat hasil lama tidak konsisten, tawarkan muat ulang halaman pertama. |
| Frontend | Tambahkan komponen antrean terpisah di `apps/web/src/lib/components/ticket-management/`, dipasang dari `TicketManagementPage.svelte`. Gunakan drawer, filter, status aksesibilitas, dan format WIB yang ada. Gunakan satu timer tampilan untuk semua countdown, pembaruan hanya di tab aktif, dan satu request saat revisi tiket berubah. |

## Tahap dan penerimaan

- [x] Gunakan satu Workzone, cakupan Open lintas tanggal, dan ambang lama tiga jam untuk pilot. Fixture memakai kalkulator countdown yang sama dengan detail.
- [x] Implementasikan backend, DTO, tab, dan penggunaan drawer yang sudah ada. Verifikasi akses Workzone, penolakan cursor lama setelah revisi berubah, batas kandidat, Customer B2B, tiket selesai, tenggat tepat di `asOf`, dan waktu aktivitas yang kosong atau di masa depan.
- [x] Verifikasi alur membuka detail, menutup dengan Escape, dan mengembalikan fokus di browser berukuran 390 dan 1.440 piksel dengan data sintetis.
- [ ] Lengkapi pengujian alur Booking dan reopen melalui antrean, perubahan akses saat permintaan berlangsung, tema terang dan gelap, serta zoom 200%. Ukur waktu menemukan lima tiket teratas, p95 API pada Workzone yang representatif, dan jumlah request setelah SSE. Target awal p95 daftar 350 ms mengikuti PRD.
- [ ] Jalankan pilot baca-saja melalui flag dengan operator satu Workzone. Catat waktu menemukan tiket prioritas dan proporsi tiket mendekati tenggat yang ditangani sebelum batas, dengan periode pembanding yang sama. Nonaktifkan tab dan route bila klaim urutan meleset atau p95 melewati anggaran.

## Konfigurasi pilot

Setel `TICKET_PRIORITY_QUEUE_ENABLED=true` pada environment API lokal setelah web dan API dibangun. Buka **Ticket Management → Perlu Ditangani** dan pilih satu Workzone. Default flag adalah `false`. Pilihan Workzone dan daftar dibaca melalui endpoint yang memakai izin `tickets.read`, akses halaman, dan scope akun.

Satu permintaan menilai maksimal 5.000 kandidat dan mengirim 50 baris. Persempit pilihan dengan bucket atau nama Owner Group yang tepat bila batas terlampaui. Cursor berlaku lima menit selama revisi tiket sama. Perubahan revisi melalui SSE menampilkan pesan untuk menghitung ulang urutan atas tindakan operator.

Aktivasi dan rollback dilakukan lewat environment API. Untuk menonaktifkan antrean, setel flag ke `false` dan muat ulang proses API di lingkungan yang dituju. Tahap ini memakai kolom dan indeks yang sudah tersedia.
