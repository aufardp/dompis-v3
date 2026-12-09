# Desain: pencarian dan reset password User Management

## Tujuan

Memudahkan superadmin menemukan akun lewat username atau nama tampilan, lalu mereset password akun dari halaman User Management. Password baru minimal 8 karakter dengan kombinasi bebas.

## Cakupan

- Tambahkan pencarian server-side tanpa mengubah akses yang sudah berlaku: `users.read`/`users.manage` dan global scope tetap wajib.
- Pencarian mencocokkan sebagian username atau nama tampilan tanpa membedakan huruf besar/kecil. Hasil tetap dibatasi 50 per halaman, terurut stabil, dan cursor pagination tetap berlaku. Wildcard input di-escape.
- Tambahkan aksi reset password untuk akun lain. Admin mengisi password baru dan konfirmasi, lalu memasukkan password admin saat ini untuk autentikasi ulang.
- Simpan hash Argon2id saja; jangan mengembalikan, mencatat, atau mengaudit password mentah.
- Dalam transaksi yang sama, perbarui hash dan timestamp akun, cabut semua sesi aktif target, serta tulis audit `user.password_reset` dengan actor dan target ID tanpa data personal atau kredensial.
- Terapkan minimum 8 karakter pada pembuatan akun yang sudah ada dan reset baru; maksimum tetap 1024 karakter. Komposisi bebas, bukan khusus angka.
- UI menampilkan pencarian dan form reset pada detail user, dengan konfirmasi dan pesan berhasil/gagal yang tidak membocorkan kredensial.

## Di luar cakupan

- Menyimpan atau mencari berdasarkan NIK; tabel user tidak memiliki kolom NIK.
- Reset mandiri oleh pengguna, pemulihan lewat email/SMS, pengiriman password sementara, MFA, bulk reset, atau perubahan role/scope.
- Mengubah atau mencabut sesi admin yang sedang melakukan reset target lain.

## Pendekatan yang dipilih

1. Perubahan inti pada route dan halaman User Management yang sudah ada: sedikit permukaan baru, tetap memakai otorisasi, CSRF, reauth, audit, serta pola UI yang tersedia. **Dipilih.**
2. Membangun pusat administrasi identitas yang lebih luas dengan filter status/role/scope, NIK, bulk action, dan pemulihan akun: lebih banyak alur dan migrasi, tidak dibutuhkan untuk permintaan saat ini.

## Keamanan dan batasan

- Reset hanya untuk target selain akun admin yang sedang login; kebutuhan ganti password sendiri memerlukan alur tersendiri.
- Validasi password minimum 8 karakter menggantikan batas 12 karakter yang sekarang dipakai saat membuat akun. Ini adalah keputusan owner dan menurunkan batas minimum; kontrol Argon2id, rate limiting login, autentikasi ulang admin, audit, dan pencabutan sesi tetap berlaku.
- Pencarian hanya memakai username dan nama tampilan yang sudah tersimpan. Tidak ada perubahan schema.
- Mutasi dikomit atomik bersama audit dan pencabutan sesi. Tidak ada perubahan database aplikasi pada tahap desain.

## Kriteria penerimaan

- Pencarian menemukan username/nama dengan kecocokan sebagian tanpa membedakan kapitalisasi, aman terhadap `%`/`_`, tetap menghormati pagination, dan tetap menolak akses tanpa permission/global scope.
- Password 8 karakter diterima dan yang lebih pendek ditolak pada create/reset; password dikonfirmasi, di-hash Argon2id, dan tidak tampil di respons/log/audit.
- Reset tanpa CSRF/Origin valid, tanpa reauth yang benar, untuk user tidak ditemukan, atau untuk akun sendiri ditolak tanpa perubahan.
- Reset sukses mencabut seluruh sesi aktif target dan menulis satu audit event atomik; kegagalan salah satu operasi membatalkan semuanya.
- Tes API dan UI menutup alur berhasil, validasi, otorisasi, audit, revokasi sesi, dan pencarian.
