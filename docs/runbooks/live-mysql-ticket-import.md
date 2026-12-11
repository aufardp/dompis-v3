# Runbook impor satu kali ticket MySQL ke PostgreSQL

Runbook ini menggunakan CLI streaming `migration:legacy:live`. CLI membaca tabel `ticket` dan `source_vlookup` langsung dari MySQL dengan halaman keyset maksimum 500 baris. Ia tidak membuat dump atau menulis payload tiket ke file. Manifest lokal hanya berisi identitas database, hitungan agregat, rentang ID, dan hash halaman.

## Batas pelaksanaan

- Perubahan ini hanya menambahkan alat; belum ada koneksi atau impor ke VPS yang dijalankan.
- Tabel PostgreSQL `tickets` telah dikonfirmasi kosong. Sebelum menjalankan, CLI juga memeriksa `ticket_legacy_archive` kosong dan menolak target yang tidak kosong.
- Source MySQL harus tetap read-only dan stabil selama dry-run serta apply. Hash halaman diperiksa ulang sebelum dan sesudah penulisan. Jika ada perubahan yang terdeteksi, proses berhenti dan checkpoint tetap tersedia untuk investigasi; source yang berubah tidak bisa dilanjutkan dengan manifest lama.
- Hentikan sementara worker/sync writer ticket selama apply. CLI memegang advisory lock writer ticket sepanjang proses sebagai lapisan penjagaan tambahan; bila lock tidak dapat diperoleh, apply ditolak.
- Impor menulis data dan tidak menyediakan rollback otomatis untuk halaman yang sudah commit. Siapkan backup/restore, kapasitas disk, kunci arsip yang dapat dipulihkan, grant terbatas, dan persetujuan operasional sesuai `Migration-Validation.md` sebelum apply.
- Jangan jalankan sebagai superuser PostgreSQL atau dari API/worker. Jangan letakkan kunci arsip di host aplikasi.

## Koneksi jaringan

Jalankan CLI dari host migrasi yang dapat menjangkau kedua database melalui jaringan privat. Batasi firewall agar host tersebut saja dapat mencapai port MySQL dan PostgreSQL. Koneksi Bun SQL ke MySQL dan kedua role PostgreSQL mewajibkan TLS (`tls=require`); jangan mengaktifkan pengambilan RSA public key tanpa TLS. Mode ini mengenkripsi transport tetapi tidak memvalidasi identitas sertifikat server, jadi batasi koneksi pada jaringan privat tepercaya. MySQL memakai akun SELECT-only khusus untuk `ticket` dan `source_vlookup`. PostgreSQL memakai dua role terpisah: writer terbatas untuk halaman tiket/arsip/checkpoint dan control untuk run, revision, serta koordinasi. Keduanya harus non-superuser dan tidak boleh membaca `legacy_payload`.

Informasi yang tersedia saat ini: PostgreSQL berada di `192.168.88.7:5432`; `:8080` adalah pgAdmin, bukan port database. Host dan port MySQL masih harus dipastikan dari administrator database lama.

## Konfigurasi rahasia

Gunakan file env terpisah dengan izin hanya untuk user runner (`chmod 600`). Jangan menaruh nilai rahasia di command line, tiket, log, atau manifest. Isi nama variabel berikut tanpa menyalin kredensial ke dokumentasi:

```dotenv
LEGACY_MYSQL_READ_URL=mysql://<user>:<password>@<mysql-host>:<mysql-port>/<database>
LEGACY_IMPORT_DATABASE_URL=postgresql://<writer-role>:<password>@192.168.88.7:5432/dompis_v3
LEGACY_MIGRATION_CONTROL_DATABASE_URL=postgresql://<control-role>:<password>@192.168.88.7:5432/dompis_v3
LEGACY_IMPORT_EXPECTED_TARGET=dompis_v3
LEGACY_IMPORT_SNAPSHOT_ID=legacy-ticket-production-2026-12-10
LEGACY_ARCHIVE_KEY_FILE=/secure/path/legacy-archive.key
LEGACY_ARCHIVE_KEY_ID=<approved-key-id>
```

URL harus memakai percent-encoding standar untuk karakter khusus pada username/password. Buat file kunci arsip terpisah berisi tepat 32 byte acak, dimiliki user runner, mode `0600`, dan tersimpan pada media yang masuk prosedur backup/recovery. Jangan membuat kunci produksi baru tanpa memastikan prosedur pemulihannya.

## Build dan dry-run

Di checkout aplikasi yang sudah ditinjau, gunakan Bun versi yang dipatok project (`1.4.5`), pasang dependency dari lockfile, lalu jalankan dari host yang sudah memiliki akses jaringan:

```sh
bun install --frozen-lockfile
bun --env-file=/secure/path/dompis-import.env scripts/legacy-ticket-live-import.ts --manifest /secure/path/legacy-ticket.manifest.json
```

Dry-run adalah mode default. Ia memeriksa identitas dan schema MySQL, grant SELECT, katalog lookup, hitungan dan high-water ID; memeriksa schema/role/target PostgreSQL; membaca dan mentransformasi setiap halaman; serta memvalidasi arsip, klasifikasi, TTR, dan tabrakan incident. Hasilnya berupa angka agregat dan fingerprint manifest. Pastikan exit code sukses dan simpan manifest dengan akses terbatas. Tinjau `classificationAudit`, `ttrAudit`, quarantine candidates, jumlah baris, dan fingerprint sebelum apply.

Jangan mengedit manifest. Fingerprint yang dicetak harus disalin persis ke perintah apply setelah review independen.

## Apply setelah seluruh gate disetujui

Jalankan hanya setelah backup/restore, disk, archive-key recovery, production grants, schema/field parity, dan rencana rekonsiliasi telah diverifikasi serta operasi disetujui. CLI memerlukan target database persis dan fingerprint manifest:

```sh
bun --env-file=/secure/path/dompis-import.env scripts/legacy-ticket-live-import.ts \
  --apply \
  --manifest /secure/path/legacy-ticket.manifest.json \
  --fingerprint <sha256-dari-dry-run> \
  --confirm-target dompis_v3
```

Apply membatasi transaksi per halaman, menyimpan checkpoint, lalu merekonsiliasi arsip dan memeriksa ulang seluruh hash sumber serta fingerprint pemetaan Workzone. Proses yang terputus dapat dilanjutkan hanya memakai manifest/snapshot ID yang sama dan halaman sumber serta mapping yang identik. Jika hash sumber berubah, manifest lama tidak bisa dipakai lagi; target parsial tidak bisa langsung dimulai dengan manifest baru karena target wajib kosong. Hentikan proses dan minta rencana rollback/rekonsiliasi yang ditinjau sebelum tindakan lanjutan. Jangan hapus checkpoint atau arsip parsial secara manual.

## Setelah selesai

Rekonsiliasi `sourceRows = imported + quarantined + excluded`, jumlah arsip sama dengan jumlah sumber, checkpoint mencapai high-water ID, status run `succeeded`, dan bandingkan jumlah/cakupan ticket dengan dry-run. Validasi ticket open/close, scope Workzone, klasifikasi, TTR, daftar dan ringkasan melalui aplikasi sebelum cutover. Catat hasil agregat dan keputusan di `Handover.md`; jangan mencatat payload, incident, URL credential, atau kunci.

Runbook ini tidak memberi persetujuan cutover dan tidak menggantikan checklist Phase 7 pada `Migration-Validation.md`.
