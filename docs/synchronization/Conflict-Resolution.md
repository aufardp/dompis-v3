# DASE — Shadow policy untuk konflik versi sumber

Writer aktif mengikuti ADR-068 dan ADR-079. Field yang tidak dikirim tetap memakai nilai sebelumnya. Field null eksplisit mengikuti aturan clear per mapping yang telah diterima. UUID dan incident dilindungi. DASE mengevaluasi kebijakan pembanding di shadow mode sebelum ada perubahan write path.

| Observasi | Keputusan shadow |
|---|---|
| Tidak ada hasil | Tidak ada perubahan lifecycle atau penghapusan. |
| Incident baru dengan fakta valid | Buat canonical awal dengan provenance. |
| Hash fakta efektif identik | Lewati perubahan fakta. Jika sequence terverifikasi bergerak maju dalam domain yang sama, catat version marker saja. |
| Versi sumber terverifikasi lebih tua dan payload berbeda | Pertahankan canonical. Catat observasi stale. |
| Versi sama dengan payload berbeda | Pertahankan canonical. Jadwalkan review. |
| Versi tidak dapat dibandingkan dan payload berbeda | Pertahankan canonical. Catat bukti konflik minimum dan jadwalkan lookup terkontrol pada kedua endpoint. |
| Versi terverifikasi lebih baru dan payload berbeda | Terapkan fakta serta derive ulang, termasuk reopen bila status membuktikannya. |

Sequence terverifikasi pada fixture adalah skenario untuk pengujian keputusan. Belum ada field versi provider yang disertifikasi. `generated_at` adalah jam envelope. `Status_Date` adalah jam filter dan `Last_Update_Ticket` belum terbukti sebagai sequence. Provenance dan jam penerimaan tidak dimasukkan ke fingerprint **fakta efektif**. Sebelum menghitung fingerprint, merge field yang tidak dikirim dengan state lama sesuai ownership. Scope dan bukti PII harus tetap dibatasi.

Jalankan `bun --no-env-file test scripts/dase/conflict-shadow.test.ts`. Dua tes dan 11 assertion memeriksa stale, perbedaan domain versi, status dengan sequence sama, versi tak diketahui, absence, reopen dengan sequence lebih baru, replay dan checkpoint versi tanpa rewrite.

Dampak operasional yang harus diukur: jika dua endpoint sering mengembalikan payload berbeda tanpa versi sah, kebijakan konservatif dapat menahan perubahan yang sebenarnya valid. Laporkan persentase perubahan yang tertahan, lamanya menunggu keputusan, konflik yang pulih lewat lookup, dan pengaruhnya terhadap reopen atau SLA. Dua endpoint yang kebetulan mengirim payload sama tetap bukan bukti versi monoton. Jangan mengganti ADR-068 sampai ada trial shadow berisi outcome dan keputusan owner tentang trade-off tersebut.
