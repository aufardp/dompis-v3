# Fixed Broadband (WHF) — Metodologi KPI Assurance

## Ringkasan eksekutif

Dokumen ini merangkum lima metodologi assurance dari keterangan pemilik aplikasi atas lima gambar sumber. **INSERA adalah NOSSA** untuk keperluan dokumen ini. Bagian metodologi sumber mempertahankan informasi yang tersedia pada gambar. Bagian [keputusan WHF untuk IOFN](#keputusan-whf-untuk-iofn) mencatat konfirmasi bisnis berikutnya untuk penerapan awal.

- **PI 1 Assurance Guarantee** memakai metodologi **Repeat Faults**. KPI naik ketika proporsi pelanggan dengan gangguan berulang turun. Gangguan massal (GAMAS) termasuk dalam cakupan.
- **PI 3 TTR Comply 36 Jam (Non-HVC)** mencakup **Reguler, Gold, dan Silver jika tersedia**. Hasil disajikan per Customer Type. Tipe yang tidak memiliki tiket eligible pada periode dan cakupan laporan tidak ditampilkan.
- **PI 4 TTR Comply 3 Jam** mencakup **Diamond dan VVIP**. **PI 5 TTR Comply 6 Jam** mencakup **Platinum**. Kedua PI memakai metode Two Stage Achievement, dengan bobot 95% untuk Stage 1 dan 5% untuk Stage 2.
- **PI 2 Service Availability** ditunda sampai sumber data dan rumusnya tersedia.

Target kuartalan pada dokumen ini berasal dari keterangan gambar dan dipertahankan berdasarkan kategori Capital dan Non-Capital. Penerapan awal memakai target efektif katalog IOFN. [Desain dashboard IOFN](superpowers/specs/2027-01-01-iofn-dashboard-design.md#katalog-pi-dan-kesiapan-data)

## Matriks perbandingan metrik dan segmen

| PI IOFN | Metodologi | Segmen atau cakupan | Unit pembilang dan penyebut | Stage 1 | Stage 2 | Target pada sumber |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Repeat Faults | Gangguan pelanggan, termasuk GAMAS | Pelanggan unik dengan lebih dari satu gangguan ÷ tiket gangguan pelanggan closed | — | — | TBD / belum tercantum di sumber |
| 3 | Two Stage Achievement | Silver dan Reguler, seluruh tiket teknis | Tiket teknis closed dalam ambang tahap ÷ seluruh tiket teknis yang memenuhi cakupan | TBD / belum tercantum di sumber | TBD / belum tercantum di sumber | Target kuartalan TBD / belum tercantum di sumber |
| 3 | Two Stage Achievement | Gold, seluruh tiket teknis | Tiket teknis closed dalam ambang tahap ÷ seluruh tiket teknis yang memenuhi cakupan | ≤ 12 jam | ≤ 48 jam | [Target Gold per kuartal](#target-kuartalan-gold) |
| 4 | Two Stage Achievement | Diamond dan VVIP, seluruh tiket teknis | Tiket teknis closed dalam ambang tahap ÷ seluruh tiket teknis yang memenuhi cakupan | TBD / belum tercantum di sumber | TBD / belum tercantum di sumber | Target kuartalan TBD / belum tercantum di sumber |
| 5 | Two Stage Achievement | Platinum, seluruh tiket teknis | Tiket teknis closed dalam ambang tahap ÷ seluruh tiket teknis yang memenuhi cakupan | ≤ 6 jam | ≤ 48 jam | [Target Platinum per kuartal](#target-kuartalan-platinum) |

Kelima metodologi memakai INSERA (NOSSA). Untuk Two Stage Achievement, waktu mulai adalah saat tiket open ketika Telkomsel melaporkan tiket atau melakukan dispatch ke Telkom. Waktu akhir adalah saat tiket closed di INSERA. Penamaan PI yang mencantumkan 36 jam atau 3 jam menjadi label indikator. Nilai ambang setiap tahap memakai data yang secara eksplisit tercantum di sumber.

## 1. Repeat Faults — Gangguan Berulang

PI ini mengukur kualitas penanganan dari gangguan yang terjadi lebih dari satu kali pada pelanggan selama periode pengamatan. Pengukuran tiket teknis dimulai dari saat open dan berakhir saat closed di INSERA. Cakupan meliputi gangguan GAMAS. Durasi periode pengamatan dan target angka Repeat Faults berstatus **TBD / belum tercantum di sumber**.

Pembilang adalah jumlah **pelanggan unik** yang mengalami lebih dari satu gangguan. Penyebut adalah jumlah **tiket gangguan pelanggan yang closed**. Pelanggan yang mengalami tiga gangguan menyumbang satu pelanggan berulang pada pembilang dan sampai tiga tiket pada penyebut, sesuai kelayakan tiket closed dan periode yang digunakan.

Rumus sebagaimana ditulis dalam sumber:

```text
Non-Repeat Fault / KPI = 100% − (Σ Pelanggan Gangguan > 1x / Σ Gangguan Pelanggan Closed)
```

Representasi numerik dalam satuan persen untuk SQL atau ETL:

```text
Pelanggan berulang         = jumlah pelanggan unik dengan lebih dari satu gangguan
Total gangguan closed      = jumlah tiket gangguan pelanggan yang closed
Repeat Fault Rate (%)     = 100 × (Pelanggan berulang ÷ Total gangguan closed)
Non-Repeat Fault / KPI (%) = 100 − Repeat Fault Rate (%)
```

Contoh ilustrasi. Jika terdapat 10 pelanggan berulang dan 120 tiket gangguan pelanggan closed, Repeat Fault Rate adalah 8,33% dan Non-Repeat Fault adalah 91,67%, setelah pembulatan tampilan. Jumlah pelanggan unik yang berulang dapat berbeda dari jumlah tiket kedua dan berikutnya.

## Rumus bersama Two Stage Achievement

Rumus di bawah memakai **seluruh tiket teknis** dalam segmen dan kohort penilaian sebagai penyebut untuk kedua tahap. Hanya tiket closed dengan waktu penyelesaian sah dan durasi yang memenuhi batas yang berkontribusi ke pembilang masing-masing tahap. Tiket tepat pada ambang waktu termasuk Comply.

```text
Durasi penyelesaian = Waktu tiket closed − Waktu tiket open

Stage 1 Achievement (%) = 100 × (Tiket teknis closed dengan durasi ≤ ambang Stage 1
                                 ÷ Total tiket teknis dalam kohort)

Stage 2 Achievement (%) = 100 × (Tiket teknis closed dengan durasi ≤ ambang Stage 2
                                 ÷ Total tiket teknis dalam kohort)

Two Stage Achievement (%) = (Stage 1 Achievement × 0,95)
                           + (Stage 2 Achievement × 0,05)
```

Setiap tahap diuji terhadap ambangnya sendiri. Jika Stage 2 lebih longgar, satu tiket dapat memenuhi kedua tahap. Contoh ilustrasi. Jika 80 dari 100 tiket memenuhi Stage 1 dan 90 memenuhi Stage 2, capaian akhir adalah `80% × 0,95 + 90% × 0,05 = 80,50%`. Gunakan nilai sebelum pembulatan untuk menghitung capaian akhir dan membandingkannya dengan target.

## 2. Two Stage Achievement — Silver dan Reguler

Mengukur penyelesaian seluruh tiket gangguan teknis pelanggan bertipe **Silver** atau **Reguler**. Durasi berjalan dari saat Telkomsel melaporkan atau melakukan dispatch tiket ke Telkom hingga tiket closed di INSERA.

| Parameter | Nilai |
| --- | --- |
| Ambang Stage 1 | TBD / belum tercantum di sumber |
| Ambang Stage 2 | TBD / belum tercantum di sumber |
| Bobot Stage 1 dan Stage 2 | 95% dan 5% |
| Target kuartalan Capital dan Non-Capital | TBD / belum tercantum di sumber |

## 3. Two Stage Achievement — Gold

Mengukur penyelesaian seluruh tiket gangguan teknis pelanggan bertipe **Gold**, dari waktu open ketika tiket dilaporkan atau di-dispatch sampai closed di INSERA. Ambang Stage 1 adalah **≤ 12 jam**, dengan bobot 95%. Ambang Stage 2 adalah **≤ 48 jam**, dengan bobot 5%.

### Target kuartalan Gold

| Kategori | Q1 2027 | Q2 2027 | Q3 2027 | Q4 2027 | Q1 2028 | Q2 2028 | Q3 2028 | Q4 2028 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Capital | 72,00% | 75,00% | 80,00% | 85,00% | 87,00% | 90,00% | 93,00% | 95,00% |
| Non-Capital | 62,00% | 65,00% | 71,00% | 78,00% | 82,00% | 85,00% | 90,00% | 90,00% |

## 4. Two Stage Achievement — Diamond dan VVIP

Mengukur penyelesaian seluruh tiket gangguan teknis pelanggan bertipe **Diamond** atau **VVIP**, sejak Telkomsel melaporkan atau melakukan dispatch tiket ke Telkom sampai tiket closed di INSERA.

| Parameter | Nilai |
| --- | --- |
| Ambang Stage 1 | TBD / belum tercantum di sumber |
| Ambang Stage 2 | TBD / belum tercantum di sumber |
| Bobot Stage 1 dan Stage 2 | 95% dan 5% |
| Target kuartalan Capital dan Non-Capital | TBD / belum tercantum di sumber |

## 5. Two Stage Achievement — Platinum

Mengukur penyelesaian seluruh tiket gangguan teknis pelanggan bertipe **Platinum**, dari waktu open ketika tiket dilaporkan atau di-dispatch sampai closed di INSERA. Ambang Stage 1 adalah **≤ 6 jam**, dengan bobot 95%. Ambang Stage 2 adalah **≤ 48 jam**, dengan bobot 5%.

### Target kuartalan Platinum

| Kategori | Q1 2027 | Q2 2027 | Q3 2027 | Q4 2027 | Q1 2028 | Q2 2028 | Q3 2028 | Q4 2028 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Capital | 88,00% | 90,00% | 93,00% | 95,00% | 95,00% | 95,00% | 95,00% | 95,00% |
| Non-Capital | 80,00% | 82,00% | 85,00% | 87,00% | 89,00% | 90,00% | 90,00% | 91,00% |

## Keputusan WHF untuk IOFN

### PI 1 — Repeat Faults

- **Service No** mengidentifikasi pelanggan dalam perhitungan. Pembilang menghitung Service No unik dengan kejadian **GAUL** dalam populasi yang dinilai. Penyebut memakai jumlah tiket gangguan pelanggan closed sesuai metodologi.
- Pengamatan berjalan **30 hari sejak Reported Date tiket yang memulai jendela Service No**. Bulan laporan GAUL mengikuti **Reported Date incident kedua dalam WIB**. Tiket eligible berikutnya setelah jendela habis membuka jendela 30 hari baru untuk Service No tersebut.
- Laporan kedua dalam 30 hari yang memakai **incident yang sama** atau muncul saat **tiket awal masih Open** adalah **LAPUL (laporan berulang)**. LAPUL dicatat terpisah dari pembilang GAUL pada Assurance Guarantee. Untuk membuktikan LAPUL pada incident yang sama, gunakan kejadian laporan pelanggan. Versi data hasil sinkronisasi ulang dari incident tersebut dideduplikasi.
- Jika **tiket awal sudah ditutup** lalu gangguan baru untuk **Service No yang sama** menghasilkan **incident berbeda** dalam 30 hari, hitung **GAUL sejak Reported Date incident baru**. Incident baru boleh masih Open. Jika tiket A dilaporkan 25 Januari dan sudah ditutup sebelum tiket B dilaporkan 2 Februari, GAUL terhitung mulai 2 Februari dan masuk **laporan Februari**.
- Jika terjadi GAMAS, gunakan tiket anak per pelanggan terdampak. Tiket induk GAMAS berada di luar pembilang dan penyebut.
- Tampilkan jumlah Service No dengan GAUL segera. Bila cakupan benar-benar tanpa tiket, tampilkan **Real 100%, Ach 100%, dan Tercapai**. Bila ada tiket, tampilkan **Real —** dengan status **Menunggu data** jika jumlah tiket closed masih nol atau lebih kecil daripada jumlah Service No dengan GAUL. Setelah jumlah tiket closed positif dan minimal sama dengan jumlah Service No dengan GAUL, tampilkan Real sesuai rumus. Jika jumlahnya sama dan positif, Real adalah **0%**.

Pada implementasi IOFN, penutupan tiket impor memakai `closed_at` yang sah. Tiket sinkronisasi NOSSA memakai `Status_Date` sebagai waktu efektif observasi berstatus eksplisit `CLOSED` jika tanggalnya sah. Kolom `closed_at` dan aturan sinkronisasi tidak diubah. Tiket tanpa bukti waktu penutupan dicatat sebagai masalah kualitas data pada PI 1. LAPUL yang dapat dikenali dari dua incident berbeda ditampilkan tersendiri. Bukti laporan pelanggan berulang yang menggunakan nomor incident sama memerlukan histori laporan di sumber.

### PI 3–5 — Populasi, waktu, dan ambang

Nilai berikut disampaikan oleh pemilik aplikasi setelah membaca metodologi sumber. Populasi TTR memakai **bucket Customer** dan pasangan Jenis Tiket 2 serta Customer Type yang sesuai.

Untuk menentukan tiket teknis, laporan memakai `classification_flag` jika terisi. Jika kosong, gunakan kategori eksplisit pada bagian kedua `Symptom` yang dipisahkan dengan karakter `|`, sesuai aturan klasifikasi NOSSA. Contoh `Gangguan | TECHNICAL | Rincian` memenuhi syarat teknis. Aturan yang sama dipakai pada populasi dan histori Repeat Faults.

| PI | Customer Type | Jenis Tiket 2 | Stage 1 | Stage 2, referensi |
| --- | --- | --- | ---: | ---: |
| 3 | Reguler | `REG` | ≤ 24 jam | ≤ 48 jam |
| 3 | Silver, jika tersedia | `REG`, pemetaan perlu dikonfirmasi | ≤ 24 jam | ≤ 48 jam |
| 3 | Gold | `REG` | ≤ 12 jam | ≤ 48 jam |
| 4 | Diamond | `HVC` | ≤ 3 jam | ≤ 48 jam |
| 4 | VVIP | `HVC`, sesuai pembacaan kelompok PI 4 | ≤ 3 jam | ≤ 48 jam |
| 5 | Platinum | `HVC` | ≤ 6 jam | ≤ 48 jam |

Durasi dihitung dari **Reported Date** sampai **Resolved Date**. Untuk tiket yang selesai dengan Resolved Date sah, bulan laporan ditentukan oleh **Resolved Date dalam WIB**. Tiket yang dilaporkan 31 Januari dan selesai 1 Februari masuk laporan Februari. Untuk tiket yang masih Open atau memiliki Resolved Date tidak valid, gunakan bulan Reported Date agar status **Menunggu Dinilai** atau masalah tanggal tetap dapat ditelusuri. Penyelesaian lintas bulan memakai ambang jam yang sama. Untuk tiket yang selesai, tepat pada ambang Stage 1 dianggap **Comply**. Lewat ambang Stage 1 dianggap **Not Comply**, termasuk ketika akhirnya selesai dalam 48 jam. Setelah tiket selesai dan memiliki Resolved Date yang sah, tentukan hasil untuk bulan Resolved Date-nya.

Tampilkan hasil PI 3 secara terpisah per Customer Type. Sajikan kolom per tipe yang memiliki tiket eligible pada periode serta cakupan pengguna. Silver tampil jika ada tiket dengan tipe yang valid dan masuk cakupan. Jika seluruh cakupan TTR Comply kosong, tabel wilayah tetap menampilkan PI 3–5 dengan Comply dan Not Comply nol, Real 100%, serta Ach 100%.

```text
Durasi TTR = Resolved Date − Reported Date
Comply = tiket selesai dengan durasi sah ≤ ambang Stage 1 Customer Type
Not Comply = tiket selesai dengan durasi sah > ambang Stage 1 Customer Type
Menunggu Dinilai = tiket eligible yang masih Open
Real Stage 1 (%) = 100 × Comply ÷ (Comply + Not Comply)
```

Real Stage 1 memakai tiket yang sudah memperoleh hasil Comply atau Not Comply. Tampilkan jumlah tiket Menunggu Dinilai secara terpisah. Contoh, 8 Comply, 2 Not Comply, dan 5 Menunggu Dinilai menghasilkan Real 80%. Jika semua tiket masih menunggu, tampilkan **Real —** dan status **Menunggu Dinilai**. Begitu ada tiket yang dapat dinilai, tampilkan persentase dari tiket yang sudah memiliki hasil. Rumus awal dari metodologi sumber memakai total tiket teknis dalam kohort.

Gunakan target efektif IOFN yang sudah tersedia. Kolom **Ach (%)** pada tabel WHF menampilkan `Real (%) ÷ Target (%) × 100` dengan batas tampilan 100%, seperti WHM. Untuk target rentang, gunakan batas bawah. Jika kueri berhasil dan cakupan atau tipe pelanggan benar-benar tanpa tiket, tampilkan **Real 100%, Ach 100%, dan Tercapai**. Jika Real atau target belum tersedia, Ach tampil **—**. Stage 2 dicatat sebagai referensi aturan 48 jam. Pembobotan Two Stage Achievement dan penerapan target Capital/Non-Capital ditunda untuk tahap awal. Pemilik menyebut Capital untuk pencapaian Stage 1 dan Non-Capital untuk pencapaian Stage 2 ketika Stage 1 terlewati. Definisi itu dicatat untuk evaluasi lanjutan.

DOMPIS sudah memproyeksikan `service_no`, `reported_at`, dan `resolved_at`. Ambang Stage 1 untuk Reguler 24 jam, Gold 12 jam, Platinum 6 jam, dan Diamond 3 jam cocok dengan nilai compliance B2C yang ada. Konfigurasi WHF juga mencatat VVIP 3 jam, Silver 24 jam jika tersedia, dan referensi Stage 2 48 jam. [Proyeksi NOSSA](../packages/contracts/src/nossa-ticket-projection.ts#L58) · [Ambang compliance B2C](../packages/contracts/src/ticket-b2c-ttr-compliance.ts#L26)

## Implementation Notes

### Pemetaan data ekspor INSERA/NOSSA

| Data yang dibutuhkan | Kandidat pada DOMPIS | Validasi sebelum dipakai |
| --- | --- | --- |
| Identitas tiket | `incident`, unik pada tabel `tickets` | Gabungkan baris ekspor yang mewakili incident yang sama dengan aturan versi sumber yang disetujui. Konfirmasi perlakuan reopen. |
| Identitas pelanggan untuk Repeat Faults | `service_no` sebagai identitas layanan | Gunakan Service No dari ekspor. Catat kelengkapan nilai dan jaga nol di depan. |
| Segmen Silver, Reguler, Gold, Diamond, VVIP, Platinum | `CUSTOMER_TYPE` dipetakan ke `customer_type` | Validasi kode serta alias dari ekspor, terutama Silver jika tersedia. |
| Kelayakan TTR WHF | `operational_bucket`, `jenis_tiket_2`, dan `customer_type` | Terapkan bucket Customer dan pasangan tipe sesuai tabel keputusan. |
| Waktu mulai TTR | `Reported_Date` dipetakan ke `reported_at` | Pakai nilai ini sebagai awal durasi. |
| Waktu akhir TTR dan bulan laporan tiket selesai | `C_RESOLVE_DATE` dipetakan ke `resolved_at` | Pakai nilai ini sebagai akhir durasi dan dasar bulan laporan WIB jika valid. Catat tiket yang belum memiliki waktu resolve sah saat cutoff pada bulan Reported Date. |
| Relasi GAMAS | `Induk_Gamas` dipetakan ke `gamas_incident` | Validasi cara membedakan induk dari tiket anak per Service No dalam data ekspor. |
| Wilayah laporan | Hierarki Area → Region → Branch → Service Area → Workzone | Gunakan cakupan wilayah akun untuk ringkasan dan detail. |

Rujukan teknis berasal dari [proyeksi sumber NOSSA](../packages/contracts/src/nossa-ticket-projection.ts), [skema tiket](../packages/db/src/schema.ts), dan [klasifikasi lifecycle DOMPIS](../packages/contracts/src/ticket-lifecycle.ts). **Assurance Guarantee pada WHF memakai Repeat Faults** sesuai definisi ini. Status Guarantee, flag MANJA, dan Booking Date hanya digunakan jika sumber KPI secara eksplisit mensyaratkannya.

### Template query PostgreSQL untuk rekonsiliasi metodologi sumber

Kedua contoh memakai relasi konseptual `whf_ticket_facts`. Relasi tersebut mewakili hasil normalisasi ekspor, dengan satu baris per incident pada snapshot yang disetujui dan filter akses yang sudah diterapkan. Nama kolom template menggambarkan kontrak yang perlu dibentuk. Untuk penerapan awal, terapkan keputusan WHF di atas dan gunakan hasil Stage 1 untuk Real.

Parameter `$1` dan `$2` adalah awal periode inklusif dan akhir periode eksklusif. `$3` adalah cutoff pengamatan. Untuk TTR WHF, tiket selesai dengan waktu valid memakai `resolved_at` sebagai bulan laporan. Tiket Open atau dengan waktu resolve tidak valid tetap tampil di bulan `reported_at` sebagai Menunggu Dinilai atau perlu pemeriksaan. `opened_at` dan penanda akhir durasi mengikuti Reported Date dan Resolved Date. Gunakan WIB sebagai zona tampilan IOFN dan simpan timestamp dengan zona waktu. `geo_key` adalah unit pada granularitas laporan yang sedang dihitung.

#### Repeat Faults

Contoh berikut mengagregasi kejadian yang sudah dinilai terhadap jendela 30 hari. Relasi konseptual `whf_repeat_events` mewakili hasil klasifikasi tiap kejadian dengan jenis `LAPUL` atau `GAUL`, `observed_at` sebagai waktu kejadian, dan `geo_key` mengikuti wilayah tiket yang dilaporkan kembali. Untuk GAUL, `observed_at` memakai Reported Date incident kedua dan menentukan bulan laporan. Gunakan jendela dari tiket awal dan pastikan tiket awal sudah ditutup saat itu. Riwayat dapat melintasi bulan dan wilayah selama kedua incident berada dalam scope akun. Pembentukan jendela mengikuti urutan laporan yang tersedia bagi akun. Tiket pada batas tepat 30 × 24 jam memulai jendela baru. Field GAUL mentah pada `display_details` tersedia untuk rincian tiket menurut kontrak DOMPIS. Label GAUL pada KPI mengikuti definisi WHF di atas. [Kontrak pemetaan GAUL](Field-Mapping.md)

```sql
WITH cohort AS (
    SELECT geo_key, NULLIF(BTRIM(customer_key), '') AS customer_key,
           closed_eligible AND closed_at <= $3::timestamptz AS is_closed
    FROM whf_ticket_facts
    WHERE is_technical
      AND cohort_at >= $1::timestamptz
      AND cohort_at <  $2::timestamptz
      AND cohort_at <= $3::timestamptz
),
cohort_totals AS (
    SELECT geo_key,
           COUNT(*) AS eligible_tickets,
           COUNT(*) FILTER (WHERE is_closed) AS closed_tickets,
           COUNT(*) FILTER (WHERE is_closed AND customer_key IS NULL) AS missing_customer_key
    FROM cohort
    GROUP BY geo_key
),
repeated_customers AS (
    SELECT geo_key, COUNT(DISTINCT customer_key) AS repeat_customers
    FROM whf_repeat_events
    WHERE repeat_kind = 'GAUL'
      AND NULLIF(BTRIM(customer_key), '') IS NOT NULL
      AND observed_at >= $1::timestamptz
      AND observed_at <  $2::timestamptz
      AND observed_at <= $3::timestamptz
    GROUP BY geo_key
), totals AS (
    SELECT geo_key,
           COALESCE(t.eligible_tickets, 0) AS eligible_tickets,
           COALESCE(t.closed_tickets, 0) AS closed_tickets,
           COALESCE(t.missing_customer_key, 0) AS missing_customer_key,
           COALESCE(r.repeat_customers, 0) AS repeat_customers
    FROM cohort_totals t
    FULL JOIN repeated_customers r USING (geo_key)
), rates AS (
    SELECT totals.*,
           CASE WHEN closed_tickets > 0 AND closed_tickets >= repeat_customers
                THEN 100 * repeat_customers::numeric / closed_tickets
           END AS repeat_fault_rate_pct
    FROM totals
)
SELECT rates.*,
       CASE WHEN eligible_tickets = 0 AND repeat_customers = 0 THEN 100
            ELSE 100 - repeat_fault_rate_pct END AS non_repeat_fault_pct,
       (eligible_tickets > 0 OR repeat_customers > 0) AND repeat_fault_rate_pct IS NULL AS awaiting_data
FROM rates;
```

Pada tahap normalisasi, keluarkan tiket induk GAMAS dan sertakan tiket anak per Service No. `missing_customer_key` wajib ditinjau sebelum publikasi karena pembilang berulang hanya dapat dibentuk dari identitas pelanggan yang dapat dikenali. Jika data tanpa identitas banyak, angka contoh dapat melebihkan capaian. Gunakan `awaiting_data` untuk menampilkan **Menunggu data** tanpa menyembunyikan jumlah GAUL. Jika perhitungan berhasil dan wilayah dalam cakupan tidak memiliki baris pada kedua kelompok, tampilkan Real 100% dan Ach 100%.

#### Two Stage Achievement

Contoh berikut mengasumsikan `whf_ticket_facts` memuat `segment_key` yang sudah dinormalisasi. Relasi konseptual `whf_thresholds_effective` harus menghasilkan maksimal satu pasangan ambang untuk setiap `segment_key` pada periode yang dipilih. Jika konfigurasi resmi membedakan wilayah, tambahkan kunci kategori wilayah pada join, sambil mempertahankan keunikan aturan efektif.

```sql
WITH eligible AS (
    SELECT f.geo_key, f.segment_key,
           t.stage_1_hours, t.stage_2_hours,
           CASE WHEN f.closed_eligible
                     AND f.opened_at IS NOT NULL
                     AND f.closed_at >= f.opened_at
                     AND f.closed_at <= $3::timestamptz
                THEN f.closed_at - f.opened_at
           END AS elapsed
    FROM whf_ticket_facts f
    LEFT JOIN whf_thresholds_effective t USING (segment_key)
    WHERE f.is_technical
      AND f.segment_key IN ('SILVER', 'REGULER', 'GOLD', 'DIAMOND', 'VVIP', 'PLATINUM')
      AND f.cohort_at >= $1::timestamptz
      AND f.cohort_at <  $2::timestamptz
),
counts AS (
    SELECT geo_key, segment_key,
           COUNT(*) AS technical_tickets,
           COUNT(*) FILTER (WHERE elapsed IS NULL) AS without_valid_close_by_cutoff,
           COUNT(*) FILTER (
               WHERE stage_1_hours IS NULL OR stage_2_hours IS NULL
           ) AS missing_threshold,
           COUNT(*) FILTER (
               WHERE elapsed <= stage_1_hours * interval '1 hour'
           ) AS stage_1_comply,
           COUNT(*) FILTER (
               WHERE elapsed <= stage_2_hours * interval '1 hour'
           ) AS stage_2_comply
    FROM eligible
    GROUP BY geo_key, segment_key
)
SELECT *,
       CASE WHEN missing_threshold = 0
            THEN 100 * stage_1_comply::numeric / NULLIF(technical_tickets, 0)
       END AS stage_1_pct,
       CASE WHEN missing_threshold = 0
            THEN 100 * stage_2_comply::numeric / NULLIF(technical_tickets, 0)
       END AS stage_2_pct,
       CASE WHEN missing_threshold = 0
            THEN (95 * stage_1_comply::numeric + 5 * stage_2_comply::numeric)
                 / NULLIF(technical_tickets, 0)
       END AS two_stage_pct
FROM counts;
```

Template metodologi sumber memakai seluruh tiket eligible sebagai penyebut. Untuk penerapan awal IOFN, kelompokkan tiket yang sudah dinilai sebagai Comply atau Not Comply berdasarkan Stage 1, lalu pakai `100 * comply::numeric / NULLIF(comply + not_comply, 0)` per Customer Type. Kolom `without_valid_close_by_cutoff` pada template menggabungkan tiket Open dan tiket dengan waktu yang tidak valid. Pisahkan keduanya untuk membentuk jumlah **Menunggu Dinilai** dan indikator kualitas data. Tipe tanpa tiket eligible tidak menghasilkan baris atau tabel.

### Edge cases dan kendali pelaporan

| Kasus | Perlakuan yang perlu diterapkan atau disahkan |
| --- | --- |
| Duplikasi incident dan status berubah | Deduplikasi per incident dalam snapshot. Audit kebijakan reopen, koreksi timestamp, dan incident yang muncul pada kedua ekspor. |
| `COUNT(DISTINCT pelanggan)` dan `COUNT(tiket)` | Hitung Service No unik dengan kejadian GAUL pada pembilang Repeat Faults. Penyebut memakai jumlah tiket closed. Pada Two Stage Achievement, kedua sisi rasio berbasis tiket. |
| Pelanggan berulang lintas Workzone | Untuk tingkat induk, bentuk ulang kelompok pelanggan dari tiket dasar dalam cakupan wilayah tersebut. Penjumlahan pelanggan unik antarwilayah anak dapat menghitung pelanggan yang sama lebih dari sekali dan melewatkan repeat lintas Workzone. |
| GAMAS | Pada Repeat Faults, hitung tiket anak per Service No terdampak. Keluarkan tiket induk. Cakupan TTR WHF mengikuti kriteria bucket dan jenis tiket yang disahkan. |
| Kohort open dan closed | Tiket selesai dengan Resolved Date valid masuk ke bulan Resolved Date. Tiket Open atau dengan tanggal resolve tidak valid tetap terlihat di bulan Reported Date. Gunakan cutoff yang sama pada perhitungan dan drilldown. |
| Batas waktu dan kualitas jam | Hitung durasi terhadap timestamp sumber yang sudah dinormalisasi. Tepat pada ambang termasuk Comply. Tandai closed lebih awal daripada open, field kosong, waktu setelah cutoff, dan zona waktu ambigu. Sahkan aturan pending, maintenance, dan jeda SLA sebelum menerapkannya. |
| Konfigurasi threshold dan target | Simpan ambang Stage 1/2 menurut segmen dan granularitas kebijakan yang disahkan, dengan tanggal efektif, satuan, dan versi. Simpan target kuartalan menurut segmen, kategori Capital/Non-Capital, tahun, dan kuartal. Konfirmasi aturan fallback ketika konfigurasi belum lengkap. |
| Penyebut nol dan data belum tersedia | Rasio mentah tanpa penyebut menghasilkan `NULL`. Pada TTR WHF, kohort yang seluruh tiketnya Menunggu Dinilai menampilkan Real **—** dengan status **Menunggu Dinilai**. Jika tersedia hasil penilaian, hitung Real dari tiket berstatus Comply atau Not Comply. Sembunyikan Customer Type yang tidak memiliki tiket eligible. Status sumber, ambang, atau pemetaan yang belum tersedia dicatat tersendiri. |
| Dashboard dan audit | Simpan pembilang, penyebut, versi definisi, ambang, target efektif, cutoff, dan hitungan pengecualian untuk rekonsiliasi. Rincian dan ekspor mengikuti cakupan akun. Tampilkan pembulatan pada antarmuka setelah menghitung angka dasarnya. |

## Pending Items / Gaps

| Item | Status dan kebutuhan konfirmasi |
| --- | --- |
| Silver dan Reguler | Ambang operasional 24 dan 48 jam sudah diberikan. Target kuartalan Capital/Non-Capital **TBD / belum tercantum di sumber**. Validasi ada atau tidaknya label Silver dan pasangan Jenis Tiket 2 pada ekspor sebelum menampilkan Silver. |
| Diamond dan VVIP | Ambang operasional 3 dan 48 jam sudah diberikan. Target kuartalan Capital/Non-Capital **TBD / belum tercantum di sumber**. Validasi label VVIP pada tiket `HVC` dari ekspor. |
| Repeat Faults | Laporan dihitung dari data terakhir yang tersimpan. Histori laporan berulang pada nomor incident yang sama dan kontrak riwayat status saat reopen belum tersedia untuk rekonsiliasi historis lengkap. Target gambar **TBD / belum tercantum di sumber**. |
| Service Availability | PI 2 ditunda. Sumber data dan rumus masih perlu ditemukan. |
| Penerapan target | Gunakan target efektif IOFN untuk tahap awal. Evaluasi penggunaan Capital dan Non-Capital ketika Stage 2 mulai diterapkan. |
| Validasi sebelum implementasi | Cocokkan sekurangnya satu periode dan satu wilayah dengan hasil rujukan. Sertakan repeat GAMAS, tepat pada ambang, tiket masih open, data jam kosong, dan pelanggan berulang lintas Workzone dalam contoh uji. |
