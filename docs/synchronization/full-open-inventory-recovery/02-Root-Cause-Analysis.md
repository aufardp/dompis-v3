# Analisis penyebab dan batas bukti

| Kemungkinan | Hasil audit |
| --- | --- |
| Incident tidak pernah masuk DB | Ada celah arsitektur di periode sebelum jendela rutin. Data lokal tidak bisa menghitung selisih terhadap daftar upstream yang tidak tersedia. |
| Data lokal tertinggal | 105.267 tiket open lokal belum punya penanda observasi pertama. Ini bukan bukti status upstream sudah berubah. Perlu sumber pembanding dan pengukuran umur verifikasi. |
| Di luar 90 hari | 69.066 tiket open lokal memiliki Status Date di luar 90 hari dan 83.893 memiliki Reported Date di luar 90 hari. Rule 90 hari terverifikasi di [Open Inventory](../../../apps/worker/src/nossa-review.ts#L7). |
| Pagination melewatkan tiket | Fixture offset-shift bisa melewatkan C tanpa duplikasi dan tetap mencapai halaman terminal. Data produksi yang terdampak belum diketahui. [Tes kontrak](../../../packages/contracts/src/nossa-window-scan.test.ts). |
| Di luar histori provider | Floor Closed bulk Januari 2026 terdokumentasi dan dipaksakan builder. Ada 9.488 tiket open lokal ber-Status Date sebelum Januari. Floor bulk Open dan retensi aktual belum terbukti; angka lokal tidak membuktikan provider menghilangkannya. |
| Validator/karantina | 5.715 observasi historis tersanitasi di lokal. Alasan tersimpan 5.667 `stream_lifecycle_mismatch` dan 48 `invalid_source_field`. Ini total lintas waktu dan versi, tidak boleh dianggap perilaku sekarang. NOSSA diketahui dapat memuat CLOSED. |
| Scope wilayah | 18.803 open lokal tidak punya workzone terpetakan; hal ini dapat memengaruhi tampilan akun berbatas wilayah. Filter provider per API key/cakupan REG belum terbukti lengkap. |
| GAMAS parent/child | Exact lookup parent dapat membalas children. Contoh live historis hanya membuktikan sebagian halaman, tidak menjamin parent aktif tersedia lewat bulk. Tidak boleh menyimpulkan parent ditemukan dari child saja. |
| Bukan kandidat Historical Scan | Terbukti secara kode: perlu tiket lokal open dengan bucket Customer dan Reported Date sesuai range, kemudian dipadankan lagi dengan kandidat. Ada 8.826 open lokal ber-bucket Customer di seluruh tahun; angka itu bukan ukuran cohort aktif. |
| Reported Date berbeda dari Status Date | 28.243 open lokal dengan kedua tanggal diketahui berada pada bulan WIB yang berbeda. Tiket dilaporkan Januari dengan Status Date Desember akan ditemukan lewat window Desember bila sumber mengembalikannya. |
| Upstream ditemukan tetapi commit gagal | Mungkin pada timeout/lock/error transaksi. Source membedakan run gagal dan hasil commit. Audit tidak memiliki bukti korelasi per incident dan tidak menyamakan hasil HTTP 200 dengan commit. |
| Starvation, gate, retry | Terbukti mungkin dari syarat kedua polling sehat, antrean fokus, rate/circuit, cooldown dan syarat slot. Snapshot lokal polling dijeda, sehingga tidak menunjukkan perilaku produksi di bawah beban. |

Angka berasal dari database lokal pada [04](04-Database-Impact-Assessment.md). Penyebab terkonfirmasi sebagai mekanisme adalah celah jangkauan, pembatasan kandidat, dan risiko offset atas data bergerak. Jumlah tiket upstream yang terdampak tidak bisa diturunkan dari baseline lokal.
