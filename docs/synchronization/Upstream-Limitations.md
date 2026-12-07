# Batas upstream dan dampaknya

| Batas | Bukti | Dampak | Mitigasi aplikasi | Bukti provider yang masih diperlukan |
|---|---|---|---|---|
| Offset pada hasil live yang berubah | Fixture offset-shift kehilangan satu incident tanpa duplikasi; probe halaman nyata hanya sampel sesaat | Satu scan dapat melewatkan row dan tampak selesai | Overlap, deduplikasi incident, review berkala, tandai coverage provisional | Snapshot token atau cursor stabil; urutan total termasuk tie-break incident |
| Batas offset 5.000 dan limit 1.000 | Kontrak dokumentasi | Maksimum teoritis 6.000 row yang terjangkau per filter; kondisi penuh pada offset terakhir tidak lengkap | Tandai unresolved/incomplete, pecah interval bila semantik waktu valid | `has_more`, cursor, atau ekspor konsisten |
| Tie pada `Status_Date` dan presisi upper filter | Belum terbukti menyeluruh; fixture fraksional menunjukkan sensitivitas batas detik | Split per detik/overlap dapat menggandakan atau melewatkan row | Jangan menyebut verified; uji batas dengan bukti provider dan rekonsiliasi | Precision timestamp, inclusivity, dan total ordering tertulis |
| Keterlambatan serta update record | `generated_at` bukan versi record; distribusi publication delay belum tersedia | Overlap terbatas tidak menjamin deteksi perubahan lama | Review horizon terukur dan targeted refresh untuk tiket yang dikenal | Filter `Last_Update_Ticket` / monotonic change sequence |
| GAMAS auto-fallback | Pemilik mengonfirmasi response `matched_by=induk_gamas` berlaku untuk parameter `incident` pada `/nossa` dan `/nossa-closed`; body dapat berisi `resource=nossa` untuk request closed | Satu page membuktikan fallback kedua endpoint, tetapi tidak membuktikan seluruh anak atau pagination stabil; belum diulang oleh agent | Pertahankan endpoint request dan resource teramati terpisah; validasi marker/relasi tiap anak dan mode setiap page; gunakan incident anak sebagai key | Endpoint relasi eksplisit dan paginasi anak dengan `has_more`/cursor |
| NOSSA Closed historis | Bulk floor didokumentasikan pada 2026-01-01; perilaku exact lama hanya sampel | Bulk API tidak dapat membuktikan histori sebelum floor | Pertahankan arsip legacy yang sudah dimigrasikan dan dokumentasikan sumber cakupan | Ekspor historis / exact lookup yang kontraknya jelas |

## Usulan kontrak provider

Prioritas tertinggi: keyset cursor dengan snapshot konsisten; urutkan `(Status_Date, Incident)`; sediakan `next_cursor` dan `has_more`; izinkan filter waktu perubahan record; dan sediakan endpoint batch exact/GAMAS dengan hasil anak yang dapat dipaginasi. Rekomendasi ini bukan fitur yang tersedia saat ini. Hingga provider memberi kontrak tersebut, sistem harus menampilkan cakupan belum terverifikasi secara eksplisit dan tidak mengklaim zero data loss.
