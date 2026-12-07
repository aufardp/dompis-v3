# Integritas data synchronization

## Identitas dan commit

Incident adalah unique business key; UUID tiket yang sudah ada tidak dibuat ulang pada upsert. Writer saat ini memakai batch transaksional dengan status event, rollup dan revision. Rehearsal menunjukkan commit gagal membatalkan seluruh perubahan; replay setelah commit mempertahankan UUID/version dan tidak menggandakan event. Run dapat tertinggal `running` bila proses mati setelah commit, sehingga pemulihan status run masih pekerjaan scheduler.

## Coverage

Pisahkan `last_attempt_at`, observasi terbaru, waktu commit, posisi scan, dan coverage kontinu. Posisi scan yang selesai bukan bukti himpunan lengkap ketika offset dapat bergeser atau mencapai ceiling. Simpan interval dan subinterval, hasil terakhir, error/retry, serta alasan unresolved. Watermark hanya boleh menyeberangi interval lengkap berurutan yang definisi kelengkapannya didukung bukti provider. Sampai saat itu tampilkan observed coverage dan verified coverage terpisah.

## Canonical update dan konflik

`generated_at` tidak dipakai sebagai source version. Shadow prototype membedakan payload identik, versi yang dapat dibandingkan, versi hilang, konflik timestamp sama, dan reopen. Bila fakta versi tidak dapat dibandingkan, pertahankan canonical state terakhir, catat bukti konflik minimum yang tersanitasi, dan jadwalkan lookup ulang pada endpoint yang relevan. Jangan menghapus field lokal karena field tidak hadir; bedakan absent, null, dan string kosong. Kebijakan aktif ADR-068 belum diganti; perubahan memerlukan shadow parity dan keputusan rollout.

## Data quality checks

Setiap batch memvalidasi envelope/field sebelum write, deduplikasi incident dalam batch, menolak konflik identitas, serta memastikan FK hierarchy dan klasifikasi deterministik. Ukur received/inserted/updated/unchanged/rejected/quarantined dan mismatch rollup. Setiap anomali yang mempengaruhi coverage tetap terlihat dan dapat direkonsiliasi.
