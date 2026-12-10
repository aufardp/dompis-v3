# Import ticket MySQL langsung — desain

## Tujuan

Memindahkan satu kali seluruh baris dari tabel `ticket` MySQL lama ke PostgreSQL DOMPIS V3 tanpa membuat file dump/backup MySQL. Aplikasi lama sudah berhenti dan owner menyatakan tidak ada ticket baru. Runner tetap harus mendeteksi perubahan isi sumber antara dry-run dan apply. Data historis harus melewati transformasi canonical, archive terenkripsi, dan rekonsiliasi yang sudah menjadi kontrak migrasi.

## Pilihan pendekatan

1. **Runner streaming langsung (dipilih).** Runner CLI pada container web atau host migrasi membaca MySQL melalui jaringan privat dalam keyset batch berdasarkan `id_ticket`, lalu mengirim batch yang tervalidasi ke PostgreSQL. Tidak menulis payload sumber ke disk. Manifest hanya berisi metadata dan SHA-256 per batch, bukan data ticket. Ini memenuhi batas tanpa backup file.
2. **Ekspor snapshot terenkripsi.** Lebih mudah mengulang source yang identik, tetapi membuat artifact besar yang ingin dihindari pemilik.
3. **Fitur upload/import di UI.** Tidak dipilih karena job lama berisiko timeout, rahasia database masuk ke jalur web, dan sulit memberi kontrol batch/checkpoint yang aman.

## Batas dan alur

- CLI satu kali; tidak menambahkan endpoint, tombol UI, schedule, atau koneksi MySQL runtime ke API/worker.
- Akun sumber hanya boleh `SELECT` pada tabel `ticket` dan `source_vlookup` (owner mengonfirmasi tabel lookup tersedia). Source IP/host/port, schema/table, jumlah row, high-water ID, fingerprint schema, waktu capture, target database, fingerprint lookup, fingerprint pemetaan Workzone, serta SHA-256 tiap page dicatat dalam manifest tanpa nilai PII. Apply memeriksa hash setiap page dan verifikasi akhir mengulang fingerprint sumber agar perubahan pada page yang telah diproses juga terdeteksi.
- Jalankan preflight/dry-run lebih dahulu: validasi versi/schema/kolom sumber, lookup classifier, pemetaan Workzone target, identitas target PostgreSQL, row accounting, collision, dan seluruh error transform. Tidak ada write ticket pada mode ini.
- Apply hanya menerima manifest/fingerprint dry-run yang sama dan explicit target confirmation. Target PostgreSQL harus kosong pada run awal (owner mengonfirmasi); resume hanya diizinkan untuk stream/run/fingerprint yang sama. Baca `id_ticket > checkpoint AND id_ticket <= high-water ORDER BY id_ticket LIMIT 500`; transform dan tulis per batch dengan transaksi yang sudah disediakan `importLegacyTicketPage`. Setiap batch mengarsipkan payload melalui envelope terenkripsi, menulis disposition, dan memajukan checkpoint dalam transaksi yang sama. Resume memakai manifest dan target identik; source hash atau fingerprint mapping yang berubah menyebabkan abort dan memerlukan rencana pemulihan yang ditinjau. Advisory writer lock ditahan sepanjang apply untuk mencegah concurrent ticket writes. Tidak ada kebijakan merge untuk ticket target yang sudah ada.
- Log hanya event/status, agregat jumlah baris, posisi ID, durasi, dan kode error yang aman. Jangan log payload, incident, service number, password, atau archive key.
- Akun migrasi PostgreSQL dan archive key diberikan saat run dari secret file terbatas; tidak disimpan di repo atau service runtime. Jangan gunakan superuser sebagai writer. Source tidak pernah diubah.
- Verifikasi akhir memastikan semua ID sumber memiliki tepat satu disposition (imported/quarantined/excluded), tidak ada incident duplikat, checkpoint mencapai high-water, serta agregat source-target cocok. Laporan berisi agregat saja.

## Keselamatan produksi

- Tidak membuat backup MySQL; sumber tetap utuh dan read-only. Namun database PostgreSQL tujuan wajib memiliki backup/restore teruji sebelum bulk write.
- Runner default dry-run. Apply membutuhkan konfirmasi eksplisit terhadap nama/database target dan manifest yang telah ditinjau.
- Preflight menolak target yang bukan target yang diizinkan, schema/migration belum sesuai, lookup/mapping belum parity, manifest berbeda, collision belum disposition, worker menulis bersamaan, atau key/role/grant tidak valid.
- Feature implementation dan test tidak menjalankan import ke VPS. Cutover tetap tunduk pada Phase 7: kapasitas, archive recovery, data/report reconciliation, rollback, dan sign-off owner/DBA/security.

## Kontrak yang digunakan

Gunakan kembali `legacy-ticket-archive-fields`, `legacy-ticket-core`, `legacy-ticket-attributes`, `legacy-ticket-type-projection`, `legacy-ticket-batch-transform`, `legacy-ticket-import-page`, serta `legacy-migration-checkpoint` jika kontraknya cocok. Tambahkan source adapter/manifest untuk koneksi MySQL jarak jauh yang dibatasi allowlist; jangan melemahkan runner snapshot rehearsal atau mengganti identitas source yang sudah terdaftar secara diam-diam.

## Kriteria selesai

- Dry-run dan apply menolak koneksi/configuration/manifest/target yang salah tanpa menulis ticket.
- Streaming memori dibatasi satu batch maksimal 500 row; tidak membuat dump atau file payload.
- Resume setelah proses dihentikan hanya mengulang data yang diverifikasi checksum/manifest yang sama.
- Write dan checkpoint bersifat atomik; replay tidak menggandakan ticket/archive atau mengubah UUID.
- Integration test memakai MySQL dan PostgreSQL disposable dengan fixture sintetis; tidak memakai VPS, data pelanggan, atau database aplikasi persisten.
- Dokumentasi menjelaskan firewall privat MySQL→runner dan runner→PostgreSQL, role minimum, secrets, perintah dry-run/apply, backup target, serta batas cutover.

## Hal yang tetap terbuka

- Host/IP dan port MySQL VPS belum diberikan; koneksi produksi belum diuji. Owner menyatakan aplikasi lama mati dan tidak ada ticket baru; kemungkinan perubahan manual harus tertangkap sebagai page-hash mismatch dan menghentikan run.
- DBA perlu menyediakan role dan grant produksi untuk source reader, target run coordinator, dan target batch writer.
- Recovery key arsip produksi dan bukti kapasitas/restore Phase 7 belum tersedia. Karena itu desain ini tidak mengizinkan eksekusi import/cutover ke database produksi.
