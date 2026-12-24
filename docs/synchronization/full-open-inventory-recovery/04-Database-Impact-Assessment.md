# Baseline PostgreSQL dan dampak yang diantisipasi

Pengukuran lokal `dompis_v3` melalui Unix socket pada **24 Desember 2026, 06:35 WIB**. Transaksi READ ONLY, statement timeout 5 detik, lock timeout 300 ms, tanpa akses payload atau identitas tiket. PostgreSQL Homebrew **18.7**, `uuidv7()` dan `transaction_timeout` tersedia. Configurasi PostgreSQL dan kegiatan worker tidak diubah. Ini bukan pengukuran produksi.

| Lifecycle | Jumlah | Penanda NOSSA kosong | Status Date kosong |
| --- | ---: | ---: | ---: |
| Closed | 1.106.986 | 993.897 | 79.161 |
| Open | 128.530 | 105.267 | 170 |
| Unknown | 9 | 9 | 5 |

Tiket open per bulan WIB, tahun 2026:

| Bulan | Reported Date | Status Date |
| --- | ---: | ---: |
| Jan | 1.931 | 1.448 |
| Feb | 1.819 | 1.688 |
| Mar | 2.182 | 1.829 |
| Apr | 5.129 | 4.561 |
| Mei | 4.411 | 4.169 |
| Jun | 4.757 | 3.477 |
| Jul | 11.951 | 11.828 |
| Agu | 13.840 | 13.594 |
| Sep | 27.584 | 24.699 |
| Okt | 16.137 | 18.969 |
| Nov | 11.416 | 14.365 |
| Des | 15.067 | 18.245 |

- Control lokal: polling dijeda, limit 20, rekonsiliasi off, seed belum selesai. Watch 1 row, 0 overdue dan 0 aktif belum diverifikasi. Tidak ada recovery window. Sembilan job ekspor telah kedaluwarsa. Snapshot tidak mengukur kontensi ekspor aktif.
- Run 24 jam terakhir hanya `incident_review`: Open 37 run parsial, 37 request, 1 gangguan, p95 durasi 10,40 detik; Closed 35 run parsial, 35 request, 0 gangguan, p95 1,63 detik. Keduanya 0 HTTP 429. Tidak ada sampel scheduled poll di periode tersebut.
- `tickets` 1.085 MB tabel/TOAST dan 563 MB indeks; estimasi 1.232.579 row live dan 217.678 dead tuples, 18 autovacuum dalam statistik saat itu. `sync_runs` 1.176 KB tabel, 600 KB indeks; karantina 832 KB tabel, 1.144 KB indeks dan 5.715 row. Keunikan incident dilindungi indeks unik valid, sehingga audit tidak mengulang scan duplikasi.
- Snapshot koneksi menunjukkan 5 backend dari max 100, 0 backend lain aktif/lock wait/idle in transaction tepat saat sampel, 0 deadlock tercatat di database. Statistik database kumulatif 441.491.726 block read dan 6.113.662.414 block hit. WAL sekitar 80,55 GB kumulatif **tingkat cluster** sejak reset 26 November, tidak dapat diatribusikan pada DOMPIS atau recovery.
- `pg_stat_statements` tidak terpasang secara lokal. API p50/p95/p99, durasi transaksi saat beban, latensi lock, CPU, RSS server, I/O perangkat, WAL per pekerjaan dan regresi saat ekspor aktif belum diukur. Tidak ada profil atau pengaturan server yang diubah.
- Journal DB terakhir `created_at=1798004832942` (0044); source sampai 0046. Jangan memakai DB lokal ini sebagai target benchmark implementasi. Gunakan disposable yang migrasinya setara. Tidak ada migration yang dijalankan.

### Execution plan yang sudah diperiksa

```sql
EXPLAIN SELECT id, incident, status_at, source_updated_at, source_hash
FROM public.tickets WHERE incident IN ('SYN-A','SYN-B');

EXPLAIN SELECT ticket_id FROM public.nossa_ticket_watch
WHERE completed_at IS NULL AND due_at <= now()
ORDER BY due_at, ticket_id LIMIT 64;
```

Query pertama memilih Index Scan pada `tickets_incident_unique`, biaya planner 0,43–14,55 untuk lookup sintetis. Query kedua memilih Bitmap Index Scan `nossa_ticket_watch_due_idx`, heap filter dan sort, biaya 18,51. Ini **EXPLAIN tanpa eksekusi** pada query representatif, bukan waktu aktual writer/claim. Verify ulang plan produksi batch writer, shortlist Watch, dan claim recovery pada fixture aktif dengan distribusi realistis. Tidak ada alasan saat ini menambah indeks pada tabel tiket.

`transaction_timeout` tersedia mulai PostgreSQL 17. Historical Scan saat ini menggunakannya tanpa deteksi pada dua jalur, sehingga PG16 tidak kompatibel dengan jalur tersebut. Schema repo juga menggunakan `uuidv7()` dari PG18. Usulan recovery menargetkan PG18 sesuai repo, melakukan deteksi capability saat startup fitur, dan menahan recovery saja bila capability tidak ada. Tidak ada usulan porting schema PG16 di proyek ini. [Rilis PostgreSQL 17](https://www.postgresql.org/docs/17/release-17.html), [Timeout PostgreSQL 18](https://www.postgresql.org/docs/18/runtime-config-client.html).
