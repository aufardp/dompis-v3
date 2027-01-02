# Enterprise (ENT) — IOFN PI 6–11

Catatan keputusan bisnis untuk pembahasan ENT pada dashboard IOFN. Tabel berikut mencatat target pada katalog IOFN dan cakupan awal yang disepakati.

| PI | Indikator | Target | Aturan fase awal |
| --- | --- | ---: | --- |
| 6 | Assurance Guarantee DATIN | 91% | Terapkan metodologi gangguan berulang WHF pada tiket DATIN, dengan Service No dan jendela 30 hari. Anak GAMAS ikut dihitung. |
| 7 | TTR Indibiz Reguler | 95% | Semua jenis tiket Indibiz masuk cakupan. Batas 24 jam. |
| 8 | TTR K1 DATIN | 90% | Batas 43 menit saat kedua jalur mati. Tampilkan Real dan Ach 100% jika tidak ada DATIN K1. Penilaian tiket K1 menunggu penanda kondisi jalur. |
| 9 | TTR K2/K1 Repair DATIN | 96% | Batas **3,6 jam**. Tampilkan Real dan Ach 100% jika tidak ada DATIN K1. Jika ada DATIN K1, fase awal hanya menilai K2 hingga kondisi satu jalur mati dapat dikenali. |
| 10 | TTR K3 DATIN | 92% | Semua DATIN K3 memakai batas **7,2 jam**. |
| 11 | TTR Compliance WiFi | 95% | Gunakan aturan DOMPIS untuk `WIFI-ID`, dengan batas 24 jam. |

## Cakupan tiket ENT

Hanya tiket dalam bucket **Customer** yang dihitung. Terapkan kriteria layanan dan jenis tiket untuk masing-masing PI. Keluarkan tiket induk GAMAS. Anak GAMAS dapat dihitung jika berada di bucket Customer dan memenuhi kriteria PI.

## Assurance Guarantee DATIN

Ikuti [metodologi Repeat Faults WHF](fixed-broadband-whf.md#pi-1--repeat-faults). Gunakan Service No sebagai identitas layanan dan mulai jendela 30 hari dari Reported Date tiket yang membuka jendela. Gangguan baru dengan incident berbeda setelah tiket awal ditutup dihitung sebagai GAUL. Bulan GAUL mengikuti Reported Date incident kedua dalam WIB. LAPUL dicatat terpisah. Real = `100% − (jumlah Service No unik dengan GAUL ÷ jumlah tiket eligible closed × 100%)`. Gunakan perlakuan penyebut dan bukti penutupan yang sama dengan WHF.

## Aturan bersama TTR

- Hitung durasi dari **Reported Date hingga Resolved Date**, dengan metode yang sama seperti WHF. Tiket selesai dengan Resolved Date sah masuk bulan **Resolved Date dalam WIB**.
- Durasi tepat pada ambang dihitung **Comply**. Durasi di atas ambang dihitung **Not Comply**. Real = `Comply ÷ (Comply + Not Comply) × 100%`.
- Tiket Open dan tiket dengan Resolved Date tidak valid berada di luar penyebut. Untuk fase awal, tabel ENT tidak perlu menampilkan hitungannya secara terpisah.
- Ikuti WHF untuk PI TTR yang aktif. Jika tidak ada tiket yang memenuhi cakupan, tampilkan **Real 100%, Ach 100%, dan Tercapai**. Jika ada tiket yang memenuhi cakupan tetapi belum ada yang bisa dinilai, tampilkan **Real — dan Ach —**.

## Pemetaan K1 yang masih terbuka

Untuk PI 8 dan PI 9, jika dalam periode dan wilayah laporan tidak ada tiket DATIN berpenanda `K1` yang memenuhi cakupan ENT, tampilkan **Real 100%, Ach 100%, dan Tercapai**. Ketentuan ini juga berlaku untuk PI 9 ketika ada tiket K2 tetapi tidak ada tiket K1.

K1 adalah layanan DATIN dengan dua jalur koneksi. DOMPIS mengenali kelasnya dari penanda `K1` pada jenis tiket, dengan kolom `c_description_serviceid` yang diproyeksikan dari `C_DESCRIPTION_SERVICEID` NOSSA sebagai cadangan. Penanda yang membuktikan apakah satu atau dua jalur mati masih belum ditemukan. Jika ada K1, PI 8 menampilkan **Menunggu data**. PI 9 memakai hasil K2 yang dapat dinilai. Jika tidak ada hasil K2 dan ada K1, nilai PI 9 tetap **—** sampai tersedia hasil yang dapat dinilai.

## Penyajian dan operasional

Hasil ENT tersedia di ringkasan IOFN, tab ENT, rincian per wilayah, dan pratinjau target. Tab ENT memakai matriks yang sama dengan WHF. Setiap PI punya warna kolom tersendiri dan menampilkan target serta empat nilai. PI 6 memakai GAUL, Closed, Real, dan Ach. PI 7–11 memakai Comply, Not Comply, Real, dan Ach. Status tampil di bawah Ach. Pemilih indikator tersedia pada layar kecil dan Capture mengikuti tabel wilayah. Query memakai batas dan scope baca yang juga digunakan WHF.
