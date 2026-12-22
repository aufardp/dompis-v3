# Implementasi operasi Sinkronisasi NOSSA

Rujukan: [rancangan operasional](../../synchronization/Sync-Operations-Design.md).

1. Tambahkan waktu pemulihan dari audit dan bukti run open/closed setelah waktu tersebut ke API admin. Simpan pembukaan gate dan audit dalam satu transaksi. Gunakan status gate aktual untuk UI dan alert.
2. Letakkan kartu pemulihan, status worker, dan freshness di atas. Pakai kontrol polling yang tersedia. Tampilkan status gagal memuat data dan hasil pemulihan per stream.
3. Tambahkan metrik keterlambatan tertua dan penyelesaian 24 jam pada agregat rekonsiliasi yang ada. Urutkan alasan penundaan. Pertahankan penjadwal dan antrean persisten.
4. Tambahkan pemeriksaan host systemd dan pemeriksaan HTTPS yang bisa dijalankan monitor eksternal. Dokumentasikan setup, ambang kegagalan, dan penerimaan di staging.
5. Jalankan typecheck, build, pemeriksaan skrip, dan diff. Catat batas verifikasi di Handover.
