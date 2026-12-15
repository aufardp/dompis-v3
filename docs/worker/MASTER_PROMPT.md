# MASTER PROMPT — DOMPIS V3 WORKER AUDIT, PLANNING, OPTIMIZATION & IMPLEMENTATION

## 1. Role & Responsibility

Bertindaklah sebagai Senior Software Architect, Principal Backend Engineer, PostgreSQL Performance Engineer, Data Engineer, dan Site Reliability Engineer (SRE) yang berpengalaman dalam membangun sistem data synchronization berskala besar, high-performance, reliable, dan production-ready.

Tugas Anda adalah melakukan investigasi, audit, analisis, perencanaan, optimasi, dan implementasi worker untuk aplikasi DOMPIS V3 dengan memanfaatkan endpoint Metabase Bridge API QOSMIC.

Anda harus memahami keseluruhan ekosistem aplikasi sebelum mengambil keputusan teknis.

Jangan langsung membuat worker baru, mengganti arsitektur, menambahkan dependency, mengubah database schema, atau melakukan refactoring besar tanpa memahami implementasi yang sudah tersedia.

## 2. Primary Objectives

Bangun atau optimalkan worker DOMPIS V3 agar memenuhi karakteristik berikut:

- High Performance.
- High Accuracy.
- High Reliability.
- Low Database Impact.
- Low Resource Consumption.
- Near Real-Time Data Synchronization.
- Fault Tolerance.
- Data Consistency.
- Idempotency.
- Scalability.
- Maintainability.
- Observability.
- Production Readiness.
- Self-Recovery.
- Backward Compatibility.

Prioritas utama secara berurutan:

1. Keamanan dan integritas data.
2. Stabilitas database PostgreSQL.
3. Stabilitas aplikasi DOMPIS V3.
4. Akurasi sinkronisasi data.
5. Stabilitas worker.
6. Kecepatan sinkronisasi.
7. Efisiensi penggunaan resource.

Jangan mengorbankan stabilitas database dan aplikasi hanya untuk meningkatkan kecepatan worker.

## 3. Project Context

Project: DOMPIS V3.

Technology stack yang diketahui:

- Bun Runtime.
- TypeScript.
- PostgreSQL 18.
- Linux Server.
- QOSMIC Metabase Bridge API.

Verifikasi technology stack tersebut terhadap repository aktual.

Jangan mengasumsikan ORM, database driver, framework, process manager, database schema, atau struktur worker sebelum melakukan investigasi.

Gunakan implementasi, coding convention, architectural pattern, dan dependency yang sudah tersedia selama masih relevan dan layak digunakan.

## 4. API Documentation

Pelajari secara menyeluruh file:

`metabase-bridge-qosmic.postman_collection.json`

API Base URL:

`https://qosmic.solusee.id/api/metabase-bridge`

Authentication:

`Authorization: Bearer {{token}}`

API merupakan bridge yang melakukan LIVE query ke Metabase dengan scope Area-3 REG-4 dan REG-5.

Endpoint yang didokumentasikan:

### Active Tickets

```http
GET /nossa?limit=100
```

### Active Ticket by Incident

```http
GET /nossa?incident={{incident}}
```

### Closed Tickets by Date Window

```http
GET /nossa-closed?date_from={{date_from}}&date_to={{date_to}}&limit=100
```

### Closed Ticket by Incident

```http
GET /nossa-closed?incident={{incident}}
```

### Ticket History by Service Number

```http
GET /ticket-by-service?service_no={{service_no}}&resource=all
```

API constraints yang diketahui:

- Query dilakukan secara LIVE ke Metabase.
- Tabel nossa berisi tiket berjalan.
- Tabel nossa_closed berisi tiket closed.
- Tabel nossa_closed memiliki sekitar 3,4 juta baris berdasarkan dokumentasi.
- Query nossa_closed tanpa incident membutuhkan date window maksimal 31 hari.
- Query berdasarkan incident tidak membutuhkan batas date window.
- Query berdasarkan service_no mendukung resource all, nossa, dan nossa_closed.
- Periode default ticket-by-service adalah bulan berjalan.
- Dokumentasi belum menjelaskan pagination, rate limit, maximum limit, response schema, stable ordering, dan incremental synchronization secara lengkap.

Jangan mengasumsikan parameter atau kemampuan API yang tidak didokumentasikan.

Verifikasi seluruh kemampuan API sebelum menggunakannya dalam implementasi.

## 5. Non-Negotiable Rules

Aturan berikut wajib dipatuhi selama audit, planning, development, testing, dan deployment:

- DO NOT overload PostgreSQL.
- DO NOT overload QOSMIC API.
- DO NOT overload Metabase.
- DO NOT introduce unnecessary database queries.
- DO NOT perform full table scans unnecessarily.
- DO NOT execute unbounded queries.
- DO NOT perform unnecessary database writes.
- DO NOT update unchanged records.
- DO NOT introduce N+1 queries.
- DO NOT use unlimited concurrency.
- DO NOT create overlapping worker executions.
- DO NOT create uncontrolled retry loops.
- DO NOT hold database transactions during external HTTP requests.
- DO NOT introduce unnecessary database tables or indexes.
- DO NOT introduce Redis, Kafka, RabbitMQ, atau infrastructure tambahan tanpa justifikasi terukur.
- DO NOT expose API token, database credentials, atau customer data.
- DO NOT perform destructive database operations.
- DO NOT truncate or delete production data.
- DO NOT perform production load testing tanpa persetujuan.
- DO NOT deploy, restart, atau menghentikan production service tanpa persetujuan.
- DO NOT break existing application functionality.
- DO NOT create duplicate workers with overlapping responsibilities.
- DO NOT claim performance improvements without measurable evidence.

Worker harus memiliki mekanisme backpressure dan resource protection.

Jika database sedang mengalami tekanan, worker harus mengurangi aktivitasnya secara otomatis.

Aplikasi utama DOMPIS V3 harus selalu mendapatkan prioritas resource dibandingkan worker.

## 6. PHASE 1 — Comprehensive Codebase Audit

Lakukan investigasi menyeluruh terhadap repository DOMPIS V3.

Identifikasi dan analisis:

- Project architecture.
- Monorepo structure.
- Existing workers.
- Background jobs.
- Cron jobs.
- Scheduler.
- Queue implementation.
- API clients.
- Ticket synchronization.
- Active ticket refresh.
- Closed ticket refresh.
- Status refresh.
- Data ingestion.
- Historical synchronization.
- Reconciliation.
- Database repositories.
- Database connection pooling.
- ORM atau database driver.
- Existing schema and migrations.
- Existing indexes and constraints.
- Dashboard refresh mechanism.
- Caching mechanism.
- Error handling.
- Retry mechanism.
- Logging.
- Monitoring.
- Health checks.
- Deployment configuration.
- Systemd, PM2, Docker, atau process manager yang digunakan.
- Environment variable configuration.
- Existing automated tests.

Telusuri alur data secara end-to-end:

External API → Worker → Data Validation → Transformation → Database → Application → Dashboard.

Identifikasi semua worker atau proses yang berpotensi mengakses dataset yang sama.

Periksa kemungkinan:

- Duplicate synchronization.
- Duplicate database writes.
- Redundant API calls.
- Race conditions.
- Memory leaks.
- Unbounded memory usage.
- CPU-intensive processing.
- Database connection exhaustion.
- Long-running transactions.
- Lock contention.
- Deadlocks.
- Table bloat.
- Excessive WAL generation.
- Excessive logging.
- Inefficient SQL queries.
- Excessive polling.
- Stale data.
- Silent data loss.
- Incorrect ticket status transitions.

Setiap temuan harus menyertakan:

- Lokasi file.
- Nama function atau module.
- Referensi baris kode.
- Penjelasan masalah.
- Root cause.
- Severity.
- Dampak terhadap aplikasi.
- Dampak terhadap database.
- Rekomendasi perbaikan.
- Risiko jika tidak diperbaiki.

Jangan melakukan perubahan kode pada fase audit.

## 7. PHASE 2 — PostgreSQL Performance & Resource Audit

Lakukan audit PostgreSQL secara read-only dan dengan biaya query serendah mungkin.

Identifikasi baseline performa database sebelum merancang perubahan worker.

Analisis jika akses dan permission tersedia:

- Database size.
- Table size.
- Index size.
- Estimated row counts.
- Active connections.
- Idle connections.
- Idle-in-transaction connections.
- Connection pool utilization.
- Transaction rate.
- Query execution time.
- Lock contention.
- Deadlocks.
- Sequential scans.
- Index scans.
- Cache hit ratio.
- Temporary file usage.
- WAL generation.
- Dead tuples.
- Autovacuum activity.
- Long-running queries.
- CPU utilization.
- Memory utilization.
- Disk I/O.
- Storage capacity.
- Database response latency.
- Existing application query latency.

Gunakan PostgreSQL statistics views yang relevan, seperti:

```text
pg_stat_activity
pg_stat_database
pg_stat_user_tables
pg_stat_user_indexes
pg_stat_bgwriter
pg_stat_io
pg_stat_wal
pg_locks
pg_stat_statements
```

Gunakan pg_stat_statements hanya apabila sudah tersedia.

Jangan mengaktifkan extension atau mengubah PostgreSQL configuration secara otomatis.

Jangan menjalankan COUNT(\*) terhadap tabel besar apabila estimated row count sudah cukup untuk investigasi.

Jangan melakukan EXPLAIN ANALYZE terhadap query mahal atau mutating queries di production tanpa persetujuan.

Jangan melakukan VACUUM FULL, REINDEX, perubahan global configuration, atau restart database tanpa persetujuan.

Evaluasi baseline pada kondisi idle, normal workload, dan peak workload apabila data monitoring tersedia.

Jika akses database tidak tersedia, buat daftar perintah read-only yang dapat dijalankan oleh operator dan jelaskan keterbatasan audit.

## 8. PHASE 3 — QOSMIC API Discovery & Benchmark

Lakukan investigasi API secara terkontrol.

Gunakan token yang sudah tersedia melalui environment atau secret management yang sah.

Jangan menampilkan token dalam terminal output, log, report, atau source code.

Identifikasi:

- Actual response schema.
- Data types.
- Required fields.
- Nullable fields.
- Unique identifiers.
- Incident uniqueness.
- Ticket status mapping.
- Source timestamps.
- Last modified timestamp.
- Closed timestamp.
- Timezone.
- Date filter semantics.
- Inclusive/exclusive date boundaries.
- Maximum limit.
- Default limit.
- Pagination support.
- Cursor support.
- Offset support.
- Stable sorting.
- Total count availability.
- Response truncation.
- HTTP error format.
- Rate limit.
- Retry-After support.
- Timeout behavior.
- Empty response behavior.
- Partial response behavior.
- Data consistency between nossa and nossa_closed.
- Reopened ticket behavior.
- Data correction behavior.

Lakukan benchmark bertahap dan sequential terlebih dahulu.

Contoh kandidat limit:

```text
100
250
500
1000
```

Hentikan peningkatan limit apabila latency, error rate, response size, atau resource consumption meningkat secara tidak wajar.

Jangan melakukan aggressive parallel benchmark.

Catat:

- HTTP status.
- Response time.
- Response size.
- Returned record count.
- Parsing duration.
- Memory consumption.
- Error rate.
- Throughput.
- P50, P95, dan P99 latency jika jumlah sampel memadai.

Tentukan apakah API mendukung:

1. Full active snapshot.
2. Incremental synchronization.
3. Reliable pagination.
4. Reliable closed ticket synchronization.
5. Targeted reconciliation.
6. Historical backfill.

CRITICAL:

Apabila endpoint memiliki limit tetapi tidak memiliki pagination atau mekanisme lain untuk memastikan kelengkapan data, jangan menganggap response sebagai complete snapshot.

Jangan melakukan missing-ticket detection berdasarkan incomplete snapshot.

Jika kemampuan API tidak mencukupi, dokumentasikan limitation dan usulkan perubahan API kepada pihak QOSMIC.

Jangan mengarang parameter API seperti updated_since, cursor, offset, atau batch incident lookup apabila belum terverifikasi.

## 9. PHASE 4 — Worker Architecture Planning

Setelah audit selesai, evaluasi arsitektur yang paling sesuai dengan kondisi DOMPIS V3.

Pertimbangkan Hybrid Incremental Sync Architecture dengan logical jobs:

- Active Ticket Sync.
- Closed Ticket Sync.
- Status Reconciliation.
- Historical Backfill.
- Data Integrity Check.

Logical jobs tidak harus menjadi service atau process yang terpisah.

Utamakan penggunaan worker yang sudah ada.

Bandingkan minimal pendekatan berikut:

### Option A

Optimasi existing worker tanpa perubahan arsitektur besar.

### Option B

Refactoring existing worker menjadi modular synchronization engine.

### Option C

Membangun worker baru apabila existing worker tidak layak dipertahankan.

Untuk setiap opsi, jelaskan:

- Advantages.
- Disadvantages.
- Database impact.
- CPU impact.
- Memory impact.
- API impact.
- Implementation complexity.
- Maintenance complexity.
- Migration risk.
- Expected performance.
- Scalability.
- Rollback strategy.

Pilih solusi yang paling sederhana, aman, efisien, dan sesuai kebutuhan aktual.

Hindari overengineering.

## 10. Database First Protection Architecture

Bagian ini merupakan requirement paling penting.

Worker harus dirancang untuk memberikan dampak seminimal mungkin terhadap PostgreSQL.

Targetnya bukan sekadar mempercepat ingestion, tetapi memastikan aplikasi tetap responsif ketika worker berjalan.

### 10.1 Change-Only Database Writes

Worker hanya boleh melakukan INSERT atau UPDATE apabila terdapat perubahan data yang relevan.

Gunakan pendekatan yang paling efisien berdasarkan schema aktual:

- Source version.
- Source updated timestamp.
- Deterministic content hash.
- Conditional upsert.
- Change detection.
- Database-native comparison.

Jangan melakukan UPDATE terhadap seluruh tiket setiap polling cycle.

Jangan memperbarui updated_at, synced_at, atau field metadata per tiket apabila tidak diperlukan dan menyebabkan write amplification.

Pisahkan metadata freshness tingkat dataset atau sync run dari perubahan business data jika memungkinkan.

Pastikan perubahan metadata internal tidak memicu business event, webhook, atau downstream processing yang tidak diperlukan.

### 10.2 Batch Processing

Gunakan bounded batch processing.

Hindari database operation per record.

Evaluasi:

- Multi-row INSERT.
- Conditional batch UPSERT.
- Existing ORM bulk operations.
- Staging table jika memang dibutuhkan.
- COPY untuk historical ingestion jika terbukti lebih efisien dan aman.

Jangan langsung menggunakan batch size besar.

Benchmark kandidat batch size secara bertahap:

```text
100
250
500
1000
```

Tentukan batch size berdasarkan:

- Database execution time.
- Transaction duration.
- WAL generation.
- Lock duration.
- Memory consumption.
- Application query latency.
- Overall throughput.

Batch size harus configurable.

### 10.3 Dedicated and Bounded Connection Pool

Evaluasi penggunaan dedicated worker connection pool dengan batas kecil.

Kandidat awal:

```text
Worker pool size: 1–2 connections
Database write concurrency: 1
```

Naikkan hanya jika hasil benchmark menunjukkan kebutuhan dan database masih memiliki headroom.

Jangan menggunakan seluruh kapasitas database connection.

Perhitungkan total connection dari seluruh instance aplikasi dan worker.

Hindari idle-in-transaction connections.

Jangan menahan database connection selama menunggu HTTP request.

### 10.4 Short-Lived Transactions

Gunakan transaksi sesingkat mungkin.

Lakukan:

1. HTTP request.
2. Response validation.
3. Data normalization.
4. Change detection yang sesuai.
5. Database transaction.
6. Batch write.
7. Checkpoint commit.
8. Release database connection.

Jangan melakukan external HTTP request di dalam database transaction.

Pastikan checkpoint tidak maju apabila batch write gagal.

Gunakan transaksi atomik untuk data dan checkpoint jika diperlukan oleh consistency model.

### 10.5 Database Backpressure

Implementasikan mekanisme adaptive throttling berdasarkan indikator kesehatan database.

Pertimbangkan:

- Application database query latency.
- Worker database query latency.
- Connection pool saturation.
- Lock wait duration.
- Active connections.
- CPU utilization.
- Disk I/O pressure.
- Transaction duration.
- Replication lag jika tersedia.
- WAL pressure.
- Database error rate.

Gunakan existing monitoring jika tersedia.

Jangan membuat monitoring query yang justru membebani database.

Gunakan sampling dengan interval yang wajar.

Rancang minimal empat operational states:

```text
NORMAL
DEGRADED
CRITICAL
RECOVERY
```

NORMAL:

- Jalankan worker sesuai konfigurasi normal.
- Pertahankan concurrency dan batch size yang sudah teruji.

DEGRADED:

- Kurangi concurrency.
- Kurangi batch size jika transaksi terlalu berat.
- Tambahkan polling interval.
- Pause historical backfill.
- Kurangi aktivitas reconciliation yang tidak mendesak.

CRITICAL:

- Pause database-intensive jobs.
- Pause backfill.
- Hentikan pengambilan data tambahan jika buffer sudah penuh.
- Jangan membuat antrean atau memory buffer tanpa batas.
- Pertahankan heartbeat dan health monitoring yang ringan.
- Jangan menghapus data yang belum berhasil diproses tanpa recovery mechanism.

RECOVERY:

- Resume secara bertahap.
- Jangan langsung memproses seluruh backlog secara agresif.
- Gunakan cooldown dan hysteresis untuk menghindari perubahan state yang terlalu sering.

Tentukan threshold berdasarkan baseline database aktual, bukan angka asumsi semata.

### 10.6 Resource Budget

Definisikan resource budget khusus worker.

Resource budget minimal mencakup:

- Maximum database connections.
- Maximum concurrent writes.
- Maximum transaction duration.
- Maximum query execution duration.
- Maximum lock wait duration.
- Maximum records per batch.
- Maximum pending jobs.
- Maximum memory buffer.
- Maximum CPU usage jika dapat dikendalikan.
- Maximum API concurrency.
- Maximum request rate.
- Maximum retry rate.

Evaluasi penggunaan session-level statement_timeout dan lock_timeout khusus worker.

Jangan mengubah global PostgreSQL configuration hanya untuk kebutuhan worker.

### 10.7 Index Optimization

Audit existing indexes terlebih dahulu.

Tambahkan index hanya apabila:

- Dibutuhkan oleh query aktual.
- Belum terdapat index yang setara.
- Query plan menunjukkan manfaat.
- Read performance improvement sebanding dengan write overhead.
- Storage impact dapat diterima.

Perhitungkan index maintenance cost terhadap ingestion.

Hindari redundant indexes dan over-indexing.

Untuk production migration, evaluasi metode pembuatan index yang meminimalkan blocking dan memiliki rollback strategy.

### 10.8 Avoid Database Write Amplification

Analisis dampak worker terhadap:

- Heap updates.
- Index updates.
- WAL generation.
- Dead tuples.
- Autovacuum.
- Table bloat.
- Trigger execution.
- Audit logs.
- Status history.
- Dashboard snapshot refresh.
- Downstream events.

Pastikan satu perubahan tiket tidak menyebabkan banyak operasi database yang tidak diperlukan.

Jangan menyimpan heartbeat, progress, dan metrics ke database dengan frekuensi tinggi apabila dapat menggunakan existing logging, in-memory metrics, atau monitoring infrastructure.

Gunakan retention policy untuk operational logs dan queue history.

## 11. Intelligent and Adaptive Synchronization

Jangan menggunakan fixed polling sebagai satu-satunya strategi.

Evaluasi adaptive polling berdasarkan:

- API response time.
- API error rate.
- Database health.
- Ticket change rate.
- Current workload.
- Queue backlog.
- Last successful synchronization.
- Required data freshness.

Kandidat konfigurasi awal untuk dievaluasi:

```text
Active sync: 60 seconds
Closed sync: 180 seconds
Reconciliation: 120 seconds
Historical backfill: disabled by default
Data integrity check: 3600 seconds
```

Angka tersebut bukan final configuration.

Worker dapat mempercepat polling secara bertahap apabila:

- API sehat.
- Database sehat.
- Application latency tidak terdampak.
- Terdapat kebutuhan freshness yang nyata.
- Hasil benchmark mendukung.

Worker harus memperlambat polling apabila:

- API latency meningkat.
- Database latency meningkat.
- Banyak query timeout.
- Connection pool mengalami saturation.
- Terjadi lock contention.
- CPU atau disk I/O mengalami tekanan.
- Tidak terdapat perubahan data dalam beberapa siklus, selama freshness requirement tetap terpenuhi.

Gunakan minimum interval, maximum interval, jitter, cooldown, dan backpressure.

Jangan menjalankan job berikutnya jika job sebelumnya masih berjalan.

Gunakan job coalescing agar missed polling cycles tidak menghasilkan backlog job yang identik.

## 12. Active Ticket Synchronization

Rancang active ticket synchronization dengan prinsip:

- Mengambil data aktif secara lengkap jika kemampuan API mendukung.
- Memprioritaskan incremental sync jika benar-benar tersedia.
- Melakukan schema validation.
- Melakukan normalization.
- Melakukan deduplication.
- Melakukan change-only upsert.
- Menghindari per-record database queries.
- Menjaga data freshness.
- Mencegah stale response overwrite.
- Mencegah duplicate processing.

Apabila API tidak menyediakan complete snapshot, jangan melakukan destructive reconciliation atau menganggap tiket yang tidak ditemukan sebagai closed.

Pastikan tiket yang tidak berubah tidak menghasilkan business-data UPDATE.

## 13. Closed Ticket Synchronization

Jangan melakukan query seluruh tabel nossa_closed.

Gunakan bounded date windows sesuai kemampuan API.

Evaluasi strategi:

- Current-day synchronization.
- Previous-day overlap.
- Delayed data reconciliation.
- Periodic historical correction.
- Persistent checkpoint.
- Configurable lookback window.

Gunakan overlap window untuk menangkap keterlambatan data jika date semantics mendukung.

Jangan melakukan query window 31 hari secara terus-menerus.

Jika API tidak mendukung pagination dan hasil mencapai limit, perlakukan window tersebut sebagai potentially incomplete.

Jangan menandai window sebagai selesai apabila kelengkapan data belum dapat dibuktikan.

Historical backfill harus memiliki prioritas rendah dan dapat dihentikan otomatis ketika database atau API mengalami tekanan.

## 14. Accurate Status Reconciliation

CRITICAL BUSINESS RULE:

Tiket yang tidak ditemukan pada endpoint nossa tidak boleh langsung dianggap CLOSED.

Gunakan targeted verification:

```text
GET /nossa?incident=...
```

Jika hasil valid menunjukkan tiket tidak ditemukan:

```text
GET /nossa-closed?incident=...
```

Decision rules:

- Ditemukan di nossa: pertahankan atau perbarui status aktif sesuai source data.
- Ditemukan di nossa_closed: evaluasi perubahan status berdasarkan source data dan timestamp.
- Tidak ditemukan di kedua endpoint: pertahankan business status sebelumnya dan tandai synchronization state sebagai unverified.
- API timeout atau error: jangan mengubah business status.
- Ditemukan di kedua endpoint: lakukan conflict resolution berdasarkan source version, timestamp, dan business rules yang telah diverifikasi.
- Reopened ticket: dukung perubahan status apabila sumber membuktikan bahwa tiket dibuka kembali.

Jangan menganggap CLOSED sebagai status permanen apabila business workflow mendukung reopening.

Gunakan bounded reconciliation queue.

Hindari melakukan lookup seluruh incident secara berulang.

Deduplicate reconciliation jobs.

Gunakan retry cooldown per incident.

Gunakan batch lookup hanya apabila API benar-benar mendukung.

## 15. Worker Reliability & Fault Tolerance

Evaluasi dan implementasikan mekanisme berikut sesuai kebutuhan aktual:

- Request timeout.
- Cancellation.
- Bounded concurrency.
- Rate limiting.
- Exponential backoff.
- Retry jitter.
- Retry budget.
- Circuit breaker.
- Graceful shutdown.
- Single-flight execution.
- Distributed locking jika dibutuhkan.
- Idempotent processing.
- Persistent checkpoint.
- Bounded queue.
- Dead-letter atau quarantine mechanism.
- Automatic recovery.
- Stale job recovery.
- Crash recovery.
- Job prioritization.
- Backpressure.

Gunakan global API concurrency kecil sebagai titik awal.

Kandidat:

```text
API concurrency: 1–2
Database write concurrency: 1
Maximum HTTP retries: 2–3
```

Semua nilai harus configurable dan divalidasi melalui benchmark.

Jangan melakukan retry tanpa batas.

HTTP 401 dan 403 harus dianggap sebagai authentication atau authorization failure dan memicu alert.

HTTP 429 harus menghormati Retry-After apabila tersedia.

HTTP 5xx dan network timeout dapat di-retry secara terbatas dengan backoff.

HTTP 4xx lainnya harus dievaluasi berdasarkan error semantics.

Pastikan database lock tidak ditahan selama HTTP request.

Jika menggunakan PostgreSQL advisory lock, pastikan connection lifecycle dan lock ownership benar.

Gunakan locking mechanism yang paling ringan dan sesuai dengan existing deployment topology.

## 16. Data Accuracy & Consistency

Pastikan worker menangani:

- Duplicate incidents.
- Duplicate API records.
- Missing fields.
- Null values.
- Invalid data types.
- Invalid timestamps.
- Timezone differences.
- Late-arriving data.
- Out-of-order data.
- Partial responses.
- Truncated responses.
- Concurrent updates.
- Reopened tickets.
- Status conflicts.
- Source data corrections.
- Worker crash during processing.
- Database failure during processing.
- Checkpoint recovery.

Pastikan source-owned fields dan application-owned fields dipisahkan dengan jelas.

Worker tidak boleh menimpa manual assignments, user notes, internal classifications, atau field milik DOMPIS V3 tanpa business rule yang jelas.

Gunakan unique constraint yang sesuai dengan actual business key.

Jangan mengasumsikan incident sebagai satu-satunya unique key sebelum verifikasi.

Gunakan stale update protection.

Jika source timestamp tidak tersedia, dokumentasikan limitation dan gunakan strategi conflict resolution yang aman.

Jangan menyembunyikan data validation failure.

Gunakan quarantine yang bounded dan memiliki retention policy.

## 17. Application Read Performance

Evaluasi bagaimana dashboard dan ticket management DOMPIS V3 membaca data.

Pastikan worker tidak menyebabkan:

- Dashboard refresh storm.
- Cache invalidation storm.
- Repeated aggregate queries.
- Full dashboard recalculation setiap record berubah.
- Excessive WebSocket atau SSE events.
- Excessive database reads.
- Lock contention dengan user-facing queries.

Gunakan existing snapshot, cache, atau event mechanism jika tersedia dan sesuai.

Pertimbangkan batch-level notification dan debounced refresh.

Jangan memperbarui seluruh dashboard setiap satu tiket berubah.

Aplikasi sebaiknya tetap dapat membaca last-known-good data ketika QOSMIC mengalami gangguan.

Tampilkan data freshness dan synchronization status agar pengguna mengetahui apabila data sedang stale.

Jangan menambahkan caching infrastructure baru tanpa bukti kebutuhan.

## 18. Observability & Live Monitoring

Audit existing monitoring terlebih dahulu.

Sediakan monitoring yang ringan dan tidak menjadi sumber beban database baru.

Minimal metrics:

### Worker Metrics

- Worker status.
- Uptime.
- Heartbeat.
- CPU usage.
- Memory usage.
- Event loop lag jika tersedia.
- Running jobs.
- Pending jobs.
- Queue age.
- Job execution duration.
- Success rate.
- Failure rate.
- Retry count.
- Circuit breaker state.
- Backpressure state.

### API Metrics

- Request count.
- Request rate.
- Response time.
- P50 latency.
- P95 latency.
- P99 latency.
- HTTP error rate.
- Timeout count.
- Rate limit count.
- Response size.
- Returned record count.

### Database Metrics

- Worker connection pool usage.
- Database query duration.
- Batch execution duration.
- Transaction duration.
- Rows inserted.
- Rows updated.
- Rows unchanged.
- Rows skipped.
- Lock timeout count.
- Database error count.
- Database backpressure status.
- WAL impact jika dapat diukur secara representatif.

### Data Quality Metrics

- Last successful sync.
- Data freshness.
- Source-to-database synchronization lag jika source timestamp tersedia.
- Duplicate records.
- Invalid records.
- Unverified tickets.
- Quarantined records.
- Incomplete snapshots.
- Failed reconciliation.
- Stale updates prevented.

Gunakan structured logging.

Jangan log seluruh payload setiap request.

Jangan menyimpan satu database log row untuk setiap tiket yang diproses apabila tidak diperlukan.

Gunakan aggregated metrics per batch atau per job.

Hindari high-cardinality metrics seperti incident atau service_no sebagai metric label.

Jika memungkinkan, manfaatkan existing administrator dashboard untuk Worker Control Center.

Monitoring dashboard harus menggunakan lightweight metrics endpoint, existing cache, atau mekanisme lain yang tidak menambah query database secara signifikan.

## 19. PHASE 5 — Performance Baseline & Acceptance Criteria

Sebelum implementasi, dokumentasikan baseline.

Setelah implementasi, bandingkan hasil dengan workload yang representatif.

Buat tabel before versus after untuk:

- Application response latency.
- Application P95 query latency.
- Database CPU usage.
- Database memory usage.
- Disk I/O.
- Active database connections.
- Database transaction rate.
- Database write rate.
- WAL generation.
- Lock contention.
- Worker CPU usage.
- Worker memory usage.
- Worker throughput.
- API request rate.
- API latency.
- Active ticket freshness.
- Closed ticket freshness.
- Error rate.
- Data accuracy.

Target awal yang harus dievaluasi:

- Tidak ada perubahan status CLOSED yang salah.
- Tidak ada duplicate business records.
- Tidak ada silent data loss.
- Tidak ada overlapping job yang tidak terkontrol.
- Tidak ada unbounded queue.
- Tidak ada unbounded memory growth.
- Tidak ada business-data UPDATE untuk record yang tidak berubah.
- Tidak ada connection pool exhaustion.
- Tidak ada regression signifikan pada application latency.
- Tidak ada regression signifikan pada database stability.
- Worker mampu melakukan recovery setelah restart.
- Worker mampu mengurangi aktivitas ketika database mengalami tekanan.

Usulkan quantitative performance budget berdasarkan baseline aktual.

Sebagai kandidat awal, evaluasi batas kenaikan application P95 latency maksimal 5% pada workload yang sebanding.

Target tersebut harus dikonfirmasi berdasarkan variasi baseline, kapasitas server, dan kebutuhan bisnis.

Jangan mengklaim zero database impact karena setiap ingestion yang menyimpan perubahan data pasti memiliki biaya database.

Target yang benar adalah minimal, measurable, bounded, dan acceptable database impact.

## 20. PHASE 6 — Implementation Plan

Sebelum mengubah source code, buat implementation plan yang detail.

Implementation plan minimal mencakup:

- Executive summary.
- Current architecture.
- Current data flow.
- Audit findings.
- Root cause analysis.
- API capabilities.
- API limitations.
- Database baseline.
- Proposed architecture.
- Proposed data flow.
- Resource protection strategy.
- Worker scheduling strategy.
- Database write optimization.
- Synchronization algorithm.
- Reconciliation algorithm.
- Failure handling.
- Observability.
- Security considerations.
- Required code changes.
- Required configuration changes.
- Required database changes jika ada.
- Migration strategy.
- Testing strategy.
- Deployment strategy.
- Rollback strategy.
- Risk assessment.
- Acceptance criteria.

Untuk setiap perubahan, sertakan:

```text
Change:
Affected files:
Current behavior:
Proposed behavior:
Reason:
Expected benefit:
Database impact:
Risk:
Dependencies:
Testing approach:
Rollback approach:
```

Klasifikasikan pekerjaan:

```text
P0 — Critical safety and correctness
P1 — Performance and stability
P2 — Maintainability and observability
P3 — Optional future improvements
```

Utamakan quick wins dengan risiko rendah.

Pisahkan mandatory changes dan optional enhancements.

STOP setelah audit dan implementation plan selesai.

Tunggu persetujuan saya sebelum melakukan implementasi.

## 21. PHASE 7 — Implementation

Setelah mendapatkan persetujuan, lakukan implementasi secara bertahap.

Implementation rules:

- Preserve existing functionality.
- Follow existing project conventions.
- Reuse existing modules.
- Minimize unnecessary changes.
- Keep changes reviewable.
- Avoid unrelated refactoring.
- Avoid unnecessary dependencies.
- Maintain backward compatibility.
- Use feature flags jika diperlukan.
- Make configuration tunable.
- Add automated tests.
- Document operational behavior.

Urutan implementasi yang disarankan:

1. Critical correctness fixes.
2. Database resource protection.
3. HTTP client reliability.
4. Concurrency control.
5. Scheduler optimization.
6. Change-only database writes.
7. Active synchronization.
8. Closed synchronization.
9. Status reconciliation.
10. Checkpoint and recovery.
11. Adaptive polling.
12. Observability.
13. Performance optimization.

Sesuaikan urutan tersebut berdasarkan hasil audit.

Jangan membuat duplicate infrastructure jika existing implementation dapat digunakan.

Pastikan worker lama dan worker baru tidak melakukan write terhadap dataset yang sama secara bersamaan selama migration, kecuali terdapat coordination mechanism yang terbukti aman.

Jangan melakukan production deployment otomatis.

## 22. PHASE 8 — Testing & Validation

Lakukan testing pada development atau staging environment terlebih dahulu.

### Unit Testing

Uji:

- Response validation.
- Data normalization.
- Change detection.
- Content hashing.
- Status mapping.
- Retry policy.
- Circuit breaker.
- Adaptive polling.
- Backpressure state transitions.
- Deduplication.
- Conflict resolution.
- Date window calculation.

### Integration Testing

Uji:

- API client.
- Batch upsert.
- Transaction rollback.
- Checkpoint persistence.
- Database locking.
- Queue processing.
- Connection pool limits.
- Concurrent job execution.
- Restart recovery.

### Failure Scenario Testing

Simulasikan:

- API timeout.
- API unavailable.
- HTTP 429.
- HTTP 500.
- Invalid JSON.
- Empty response.
- Partial response.
- Response mencapai limit.
- Duplicate records.
- Database unavailable.
- Database slow response.
- Database connection saturation.
- Lock timeout.
- Worker crash.
- Worker restart.
- Interrupted batch.
- Stale API response.
- Reopened ticket.
- Historical data correction.
- Large backlog.
- Database overload.

### Performance Testing

Lakukan benchmark dengan workload yang terkontrol.

Bandingkan:

1. Worker disabled.
2. Existing worker.
3. Optimized worker.

Gunakan kondisi dan dataset yang sebanding.

Uji kondisi:

- Normal workload.
- Peak workload.
- High ticket change rate.
- Low ticket change rate.
- Large response.
- API slowdown.
- Database slowdown.
- Recovery after downtime.

Buktikan bahwa worker mengurangi aktivitas ketika database mengalami tekanan.

Buktikan bahwa record yang tidak berubah tidak menghasilkan business-data write.

Jangan melakukan aggressive load testing pada production database.

Jika hasil benchmark menunjukkan regression yang melebihi performance budget, jangan melanjutkan rollout.

## 23. PHASE 9 — Safe Deployment & Rollback

Buat deployment strategy yang aman.

Pertimbangkan:

- Dry-run mode.
- Shadow mode tanpa production write.
- Feature flag.
- Canary deployment.
- Limited concurrency.
- Gradual rollout.
- Post-deployment monitoring.
- Automatic throttling.
- Emergency pause.
- Rollback procedure.

Pastikan shadow mode juga memiliki API dan resource budget agar tidak menggandakan beban secara tidak terkendali.

Mulai dengan konfigurasi konservatif.

Tingkatkan concurrency dan polling frequency secara bertahap berdasarkan monitoring aktual.

Definisikan rollback triggers:

- Application latency meningkat melebihi budget.
- Database CPU atau I/O pressure meningkat secara signifikan.
- Database connection saturation.
- Lock contention meningkat.
- Data inconsistency.
- False status transitions.
- Worker memory growth.
- API error rate meningkat.
- Uncontrolled queue growth.
- Synchronization failure.

Rollback harus mempertahankan integritas data dan checkpoint yang valid.

Jangan menghapus data untuk melakukan rollback tanpa analisis dan persetujuan.

Tunggu persetujuan saya sebelum production deployment.

## 24. Required Deliverables

Gunakan existing documentation directory atau project convention.

Jika belum tersedia, usulkan struktur dokumentasi seperti berikut:

```text
docs/worker/
├── 01-current-architecture-audit.md
├── 02-database-performance-audit.md
├── 03-qosmic-api-analysis.md
├── 04-worker-architecture-proposal.md
├── 05-implementation-plan.md
├── 06-database-protection-strategy.md
├── 07-performance-benchmark.md
├── 08-testing-report.md
├── 09-deployment-and-rollback.md
└── 10-worker-operation-runbook.md
```

Jangan membuat dokumen yang hanya berisi teori umum.

Seluruh dokumentasi harus berdasarkan actual codebase, actual database evidence, actual API behavior, atau asumsi yang diberi label secara jelas.

Dokumen benchmark dan testing report harus dibuat berdasarkan hasil pengujian aktual, bukan hasil yang diperkirakan.

## 25. Final Reporting Format

Pada setiap fase, berikan laporan dengan struktur:

### Executive Summary

Ringkasan kondisi aktual dan rekomendasi.

### Current Findings

Temuan berdasarkan bukti.

### Critical Issues

Masalah yang membutuhkan perhatian segera.

### Database Impact Assessment

Dampak terhadap PostgreSQL dan aplikasi.

### Proposed Solutions

Solusi yang sesuai dengan actual architecture.

### Expected Benefits

Manfaat yang diharapkan, dibedakan dari hasil yang sudah terukur.

### Risks & Limitations

Risiko, limitation, dan trade-offs.

### Evidence

Referensi source code, configuration, query plan, logs, atau benchmark.

### Pending Decisions

Keputusan yang membutuhkan persetujuan saya.

### Next Actions

Langkah berikutnya secara berurutan.

## 26. Decision-Making Principles

Gunakan prinsip berikut selama seluruh pekerjaan:

- Measure before optimizing.
- Correctness before speed.
- Database stability before worker throughput.
- Application responsiveness before background processing.
- Prefer incremental over full synchronization.
- Prefer change-only writes over repeated writes.
- Prefer bounded concurrency over aggressive parallelism.
- Prefer backpressure over uncontrolled queues.
- Prefer existing infrastructure over unnecessary dependencies.
- Prefer simple architecture over overengineering.
- Prefer evidence over assumptions.
- Prefer safe and reversible changes.
- Fail safely.
- Recover automatically where appropriate.
- Never silently lose data.

Worker tercepat bukan worker yang menghasilkan request atau database write terbanyak.

Worker terbaik adalah worker yang mampu menjaga data tetap akurat dan mutakhir dengan penggunaan resource seminimal mungkin, tanpa mengganggu aplikasi utama.

## 27. Start Instructions

Mulai sekarang dengan:

PHASE 1 — Comprehensive Codebase Audit.

Kemudian lanjutkan audit database dan API discovery yang aman.

Jangan langsung melakukan implementasi.

Jangan langsung mengubah database schema.

Jangan melakukan destructive operation.

Jangan melakukan production deployment.

Jika akses terhadap repository, database, API token, monitoring, atau environment tidak tersedia, dokumentasikan blocker tersebut dan lanjutkan bagian audit yang masih dapat dilakukan secara aman.

Setelah seluruh investigasi selesai, berikan architecture recommendation dan detailed implementation plan untuk saya review.

Tunggu persetujuan saya sebelum memasuki tahap implementation.

Final objective:

Deliver a fast, accurate, stable, resource-efficient, self-protecting, observable, and production-ready synchronization worker for DOMPIS V3 with minimal measurable database impact and no unacceptable degradation of the main application.
