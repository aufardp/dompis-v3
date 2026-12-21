# Rencana pemulihan backlog NOSSA

**Tujuan** — Memperbarui status tiket lama sambil menjaga jadwal polling open dan closed.

**Desain** — Satu scheduler di worker yang sama menjalankan polling yang jatuh tempo sebelum pekerjaan latar. Gate PostgreSQL tetap mengendalikan lease, batas laju, autentikasi, dan Retry-After. Antrean watch dan posisi scan tersimpan di tabel yang ada.

## 1. Lindungi polling

- [x] Hapus loop targeted yang bersaing dengan polling. Beri recovery, exact lookup, batch manual, dan review lama giliran melalui scheduler.
- [x] Batasi pekerjaan catch-up menjadi satu request per giliran. Sisakan sekurangnya dua detik untuk penyelesaian database. Mulai hanya jika tersedia minimal lima detik untuk request dan spacing gate masih muat sebelum polling. Batasi timeout ke 15 detik atau sisa slot.
- [x] Verifikasi slot 10 detik setelah polling panjang tetap dapat dipakai dan slot yang terlalu sempit dilewati.

## 2. Pulihkan rentang perubahan

- [x] Dahulukan rentang recovery terbaru yang masih punya posisi tersisa pada giliran recovery. Gunakan batas satu halaman dengan split dan cursor persisten. Jika tidak ada rentang siap, gunakan giliran untuk exact lookup.
- [x] Gunakan kontrak filter Status_Date yang sudah dipakai bridge. Perubahan yang tidak mengubah Status_Date diperiksa lewat watch atau review berkala. Riwayat Januari ditangani berdasarkan incident dalam watch. Cakupan scan massal mengikuti rentang gangguan polling yang ditemukan.
- [x] Periksa bahwa cursor maju hanya setelah writer berhasil, dan rentang ambigu tetap tercatat.

## 3. Verifikasi per incident

- [x] Simpan fallback ke Closed di antrean setelah Open memberi hasil valid yang belum mengonfirmasi incident. Teruskan Closed pada giliran berikutnya, termasuk setelah restart.
- [x] Setelah tiga timeout HTTP Closed, beri jalur exact Closed jeda dua menit dan coba satu lookup saat jeda habis. Abaikan kandidat fallback Closed selama jeda agar Open masih bisa maju.
- [x] Dahulukan tiket jatuh tempo yang belum pernah terverifikasi pada giliran biasa dan sisakan giliran berkala untuk urutan jatuh tempo agar tiket verifikasi ulang tetap mendapat kesempatan.

## Penerimaan dan rollout

Uji slot, urutan fallback, penghitung percobaan, cooldown dan recovery cursor dengan fixture sintetis. Jalankan typecheck worker dan web. Deploy satu instance worker. Bandingkan p95 jarak polling, verifikasi exact per jam, umur antrean, timeout Closed dan 429 sebelum dan setelah rekonsiliasi aktif. Jika jarak polling memburuk, jeda rekonsiliasi dari panel. Posisi scan dan antrean tetap tersimpan.
