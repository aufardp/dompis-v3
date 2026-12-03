# Handover — chronological append-only agent log

Purpose: record the end of every AI agent change, including docs-only, migration, bug fix, failed attempt, or verification. Append entry, never erase prior decisions. Do not log credentials, full customer payload or personal data. Use UTC timestamp plus WIB where useful; record exact branch/commit when available. Latest verified status is not necessarily newest planned task.

## 2026-11-25 — Initial rewrite blueprint
- Agent: ChatGPT; branch/commit: unavailable (uploaded archives, not git checkout).
- Goal: review available DOMPIS v2 sources and propose ticket-first rewrite.
- Actions: extracted six ZIP archives, inventoried source/docs/migrations/Graphify snapshots, inspected relevant sync/projection/DB/route/classification/auth/ops paths. Drafted PRD, architecture, design, schema, security, migration, agent guide and source audit.
- Changed: documentation package only. No original project source, endpoint, server or production database changed.
- Decisions proposed: SvelteKit static internal SPA; Bun/Elysia API + single Bun sync worker; PostgreSQL UUIDv7 (PG18 recommendation), canonical ticket, no Redis on MVP, opaque sessions, six initial ticket secondary indexes. These are not approved implementation decisions yet.
- Tests: no application build, live endpoint, database migration, security audit execution or benchmark run; SQL draft not executed. ZIP/package validation performed during deliverable creation.
- Blockers: actual NOSSA fixture/OpenAPI, field mapping and timestamp semantics, business classification/SLA parity, scope mapping, retention, live volume/storage benchmark; package manifest/lockfile/git HEAD absent from supplied set.
- Next: obtain sanitized fixtures and verify contract; decide status/rule precedence; create workspace and test DB; implement auth + migration then sync; see Migration.md release gates.
- Rollback: none needed; documentation only. Keep old system unchanged until explicit cutover.

## Template — copy for every completed/blocked task
```markdown
## YYYY-MM-DD HH:mm WIB — short title
- Agent / branch / commit:
- Task / AC IDs:
- Status: completed | partial | blocked | reverted
- Before / after:
- Files changed (paths and rationale):
- DB migration / indexes / data effect:
- API / UI / security changes:
- Tests executed (exact commands, outcome, environment):
- Tests not run / reason:
- Metrics or query plan (if relevant):
- Decisions / ADR / assumptions:
- Known issues / blockers:
- Rollback steps:
- Next action (smallest executable step):
```

## 2026-11-25 — Blueprint v1.0 contract refinement
- Action: reviewed supplied bridge documentation and parsed all 100 JSON rows; 103 observed fields, 100 unique incidents, 11 CLOSED rows on /nossa. No closed sample supplied.
- Changes: added Data-Contract, Field-Mapping, Sync-Engine, Getting-Started, Implementation-Plan; revised DDL/Database and architecture/PRD/agent instructions. Added typed source segment, service/classification IDs, raw TTR, flags, source timestamps and district fields, candidate global open index.
- Decision: upstream documented 50/min, local initial 20/min; no third endpoint; preserve numeric source TTR unit unknown, closure date not inferred. No original customer payload bundled.
- Validation: parsed JSON and checked field inventory, packaging; SQL and app not executed, no live calls. No production changes. Rollback: use prior v0.1 package as reference only.
- Next: Phase 0 contract validation, actual sanitized closed response, business status/KPI and timezone approval, then scaffold.

## 2026-11-26 — Blueprint v1.1 Migration Ready
- Agent: ChatGPT; branch/commit unavailable (uploaded files).
- Action: reopened v1.0 docs/DDL and legacy Prisma ticket model; mapped all 84 scalar fields; updated 15 prior MD docs, added Legacy-Field-Mapping, Migration-Validation and Agent-Prompts; updated SQL with cold archive, nullable unverified source metadata, origin and migration checkpoints.
- Decision: retain eligible legacy rows in canonical tickets; cold archive maps old ID rather than redundant index on tickets; one archive row per old ID including approved merges, rejects and exclusions; keep full source backup under retention policy. Ongoing sources remain NOSSA only.
- Validation: static scalar coverage checked by script, SQL/Database embedded DDL consistency and ZIP integrity checked during packaging. No SQL execution, runtime tests, source endpoint calls, live schema inspection or production changes.
- Blockers: actual deployed MySQL DDL/data profile, old ticket manual/local fields and KPI eligibility, timezone, closed sample, TTR units, closure rules, actual migration benchmark, authorization/retention.
- Rollback: use v1.0 as historical reference only; no database changes to revert.
- Next: Phase 0, verify actual schema with approved read-only snapshot and sign off mapping; then scaffold.

## 2026-11-26 — Blueprint v1.2 organization and greenfield
- Action: reopened uploaded v1.1 docs/SQL, Prisma master/user models and selected scope/bucket source in app.zip. Local Mac path not accessible here. Added Organization-Scope, Master-Data-Migration, Business-Rules, Legacy-Reference and Query-Standards; revised all active docs, DDL and prompt/phase gates.
- Decisions: singular area/region/branch/service_area/workzone tables; old area→service_area, old service_area→workzone; 17 candidate tables, typed user_scopes exactly-one target with null-safe uniqueness; explicit alias triplet; no ancestor duplication in tickets; seven ticket indexes unchanged; global explicit, inactive excluded ordinary scope, current hierarchy rollups. These are design proposals needing owner review where not specified.
- Validation: static package/DDL consistency checks only; no SQL runtime, production data, Mac checkout, performance/security or migration execution. Verify actual schema, scope policy, mapping and business rules Phase 0A–0D. No source changes on Mac or production.
- Rollback: v1.1 package retained as historical reference, no DB changes to revert. Next: local agent Phase 0A with read-only path, then master/user mapping and scope gates.

## 2026-11-26 — v1.3 adaptive / database access
Owner authorizes MySQL and PostgreSQL read/write. Added seven documents including Database-Access; direct workzone matching preferred, alias candidate only; legacy source remains read-only. Updated prior policy and version references; DDL retained as candidate, not executed. No local Mac, live database or endpoint accessed; no production changes. Static ZIP validation only. Next: register targets and Phase 0A–0D. Rollback: previous v1.2 docs retained.

## 2026-11-26 — Koreksi path target

Lokasi target yang benar adalah `/Users/pakbreng/Projects/dompis-v3`; referensi lokasi sebelumnya telah diperbaiki. Laporan Phase 0A dipindahkan ke `docs/Phase-0A-Discovery.md`. Catatan discovery berikutnya digabungkan ke Handover kanonis agar riwayat lama tetap utuh.

## 2026-11-26 — Phase 0A legacy discovery (parsial)



- Tindakan: membaca blueprint v1.3 dan kebijakan `docs/Database-Access.md` dari workspace blueprint `dompis-v3`; membaca AGENTS/blueprint pada target `/Users/pakbreng/Projects/dompis-v3`, `AGENTS.md` serta dokumentasi audit di repo legacy; memeriksa source schema, scope, workzone join, ingest dan laporan secara read-only.
- File berubah: `docs/Phase-0A-Discovery.md` (dipindahkan dari lokasi keliru); catatan ini ditambahkan ke `docs/Handover.md` yang sudah ada. Source legacy tidak berubah. Tidak ada implementasi aplikasi.
- Database target: tidak ada sesi DB. Konfigurasi legacy yang diperiksa secara tersanitasi menunjukkan MySQL `localhost:3306/dompis_db`; environment, owner, schema allowlist dan role tidak diketahui/terdaftar. PostgreSQL target tidak ditemukan pada policy/config yang tersedia. Tidak ada credential ditampilkan.
- Command yang dilakukan (tersanitasi): `git status --short`; `git rev-parse HEAD`; `git log -1`; `rg --files`; `graphify query ...`; pencarian source dengan `rg`; baca schema/dokumen. Pembacaan metadata `.env` hanya menampilkan engine/host/port/nama database; tidak ada query SQL ke DB.
- Hasil aktual: legacy HEAD `e786d6e49d5a35a3302d81c0d8c640c9da3dff9b`, branch `main`, working tree bersih. Package legacy `dompis_v2` 2.5.14 memakai Next.js 16.4.6, React 19.3.0, Prisma 6.19.3, TypeScript 5.9.3, mysql2 3.17.1 dan beberapa worker Node/PM2. Graphify tersedia; query awal menghasilkan 5.894 node (997 kandidat sebelum pemotongan output). Tidak ada suite test dijalankan pada fase discovery.
- Temuan statis: `prisma/schema.prisma` memakai MySQL dan autoincrement integer; `ticket.incident` unique. `ticket` memiliki waktu tanggal utama berbentuk `String` (`reported_date`, juga banyak kolom tanggal lain), sementara `reported_date_dt` ditambahkan sebagai migrasi paralel. Master legacy: `area.branch_id`, `branch.region_id`, `service_area.area_id`; mapping v1.3 harus mengubah legacy `area→service_area` dan `service_area→workzone`, serta membuat area parent baru. User punya FK region/branch/area langsung serta junction `user_region`, `user_branch`, `user_area`, `user_sa`; efek akses efektif belum bisa dipastikan hanya dari struktur.
- Temuan workzone: query laporan memakai join exact `service_area.nama_sa = ticket.workzone` (contoh `app/api/dashboard/rekap-workorder/queries.ts` dan konsistensi rekap). Endpoint pilihan workzone membatasi `take: 500`, mengambil relasi scope lama, lalu sebagian filter nama di aplikasi. Bukti ini menunjukkan pencocokan nama exact, bukan bukti bahwa kode/nama dinormalisasi atau unik global. Keunikan data aktual belum diuji.
- Temuan sync/technical debt: dokumentasi bridge menyebut `/nossa` dan `/nossa-closed`, pagination offset, cap halaman 1.000 dan offset 5.000, jendela closed terbatas serta retry/rate limit. Source lama mencakup Redis/BullMQ, ingestion `ticket_raw`, projection, worker refresh dan fallback langsung ke MySQL; bertentangan dengan runtime sederhana v1.3 dan tidak akan dipindahkan. Audit lama mencatat query count/list terpisah, string date filtering/sorting, pencocokan workzone berbasis nama, banyak index (schema Prisma memuat puluhan index pada `ticket`), contention write dan payload duplikat. Klaim metrik dokumen lama bukan hasil pengukuran fase ini.
- Business rules yang ditemukan masih kandidat: bucket operasional/classification, KPI eligibility, status lifecycle, SLA/TTR, aturan closed/reopen, date basis Semesta/Rekap/WO HI. Dokumen legacy memuat perubahan TTR yang dapat mengubah KPI; tidak ada yang dipromosikan sebagai aturan baru tanpa fixture/sign-off.
- Pengujian aktual: tidak ada test, build, live endpoint, query database, EXPLAIN, profiling data atau benchmark yang dijalankan.
- Keputusan teknis sementara: tahan DB audit karena target tidak terdaftar dan environment lokal tidak diketahui; jangan menganggap `localhost/dompis_db` sebagai dev. Tetap read-only pada source lama.
- Blocker/risiko: Target MySQL hanya teridentifikasi parsial dan PostgreSQL target belum terdaftar. DDL, relasi aktual, row counts, scope efektif, keunikan workzone dan duplikasi/orphan tidak dapat dikonfirmasi. NOSSA contract belum divalidasi langsung (live calls tidak dilakukan).
- Rollback: tidak ada perubahan source/DB; perubahan dokumentasi dapat dibalik melalui Git.
- Langkah berikutnya: lanjutkan audit di target `dompis-v3`; daftarkan target MySQL dan PG (engine, host, port, DB, environment, schema, owner, role) tanpa credential; kemudian lanjutkan metadata/read-only DB audit dan bukti bisnis yang masih terbuka. Hentikan sebelum write/schema/cutover sesuai gates.

## 2026-11-26 — Koreksi catatan target

Memperbaiki kalimat handover Phase 0A yang masih menyebut target belum tersedia. Target yang benar sejak awal adalah `dompis-v3`; catatan salah tidak lagi dipakai. Verifikasi: file Phase 0A sudah berada di `docs/Phase-0A-Discovery.md`, dan Handover kanonis mempertahankan riwayat sebelumnya. Rollback: koreksi dokumentasi dapat dibalik dari riwayat Git. Langkah berikutnya: lanjutkan Phase 0A setelah target database terdaftar.

## 2026-11-26 — Koreksi seluruh lokasi project

File blueprint `docs/Legacy-Reference.md`, `docs/Getting-Started.md`, dan `docs/Agent-Prompts.md` diperbarui agar memakai target `/Users/pakbreng/Projects/dompis-v3`. `docs/Phase-0A-Discovery.md` dan catatan handover dikoreksi supaya tidak menyatakan target tidak tersedia. Verifikasi aktual: pencarian seluruh workspace tidak menemukan referensi jalur lama atau klaim target belum ada. Tidak ada test/build/query DB; ini koreksi dokumentasi. Rollback: pulihkan file dokumentasi melalui Git. Langkah berikutnya: lanjutkan Phase 0A di `dompis-v3` setelah identitas DB target bisa dipastikan.

## 2026-11-26 — Ignore local env and agent files

- Tindakan: melengkapi `.gitignore` untuk semua `.env` di root/subfolder, instruksi agent lokal (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `CODEX.md`), direktori skill `.agents`, `.claude`, `.codex`, `.cursor`, dan markdown instruksi agent yang spesifik.
- File berubah: `.gitignore`, `docs/Handover.md`. File instruksi/env yang sudah ada di index dilepas dari index (`AGENTS.md`, `docs/Agents.md`, `docs/Agent-Prompts.md`, `.env.example`) tanpa menghapus salinan lokal. Dokumentasi produk tetap tracked.
- Verifikasi aktual: `git check-ignore -v` mengonfirmasi `.env`, `.env.local`, `.env.example`, file instruksi dan contoh path skill di empat direktori agent terabaikan. Tidak menjalankan test/build.
- Dampak: commit berikutnya akan menghapus file instruksi tersebut dari repository remote, namun salinan kerja lokal tetap ada. `.env.example` tidak lagi tersedia sebagai template remote.
- Rollback: pulihkan file dari Git bila dibutuhkan; edit atau revert aturan `.gitignore` dan stage ulang file yang memang boleh dipublikasikan.
- Langkah berikutnya: tinjau diff/status Git sebelum commit; jangan upload credential atau local agent instructions.

## 2026-11-26 — Phase 0A local database inventory

- Tindakan: memeriksa nama environment variable database tanpa nilainya dan metadata non-secret Docker lokal; memperbarui temuan Phase 0A.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada SQL session. Terlihat container MySQL 8.0 `mysql_baru` dengan volume `dompis_v2_dompis_mysql_data`, tanpa label environment/owner; legacy DSN tersanitasi mengarah ke localhost:3306/dompis_db. Tidak dapat membuktikan environment atau identitas keduanya. Tidak ada PostgreSQL container/konfigurasi PG yang terdeteksi.
- Hasil aktual: `docker ps` menampilkan port MySQL `0.0.0.0:3306`; `docker inspect` menampilkan image, waktu container dan mount di atas. Docker metadata command memerlukan akses di luar sandbox. Tidak ada test, query database, EXPLAIN, perubahan container atau data.
- Keputusan: hentikan audit SQL sampai owner mendaftarkan environment, schema allowlist dan role; jangan anggap volume tersebut sebagai disposable/dev. Catat port binding untuk ditinjau operator infra; agent tidak mengubahnya.
- Risiko: binding 0.0.0.0 dapat membuat port dapat dijangkau dari interface host yang lebih luas; keterjangkauan aktual tidak diuji. Volume mungkin berisi data non-disposable.
- Rollback: tidak ada perubahan database/container; rollback hanya mengembalikan edit dokumentasi melalui Git.
- Langkah berikutnya: pemilik/infra memastikan label environment dan scope DB target, serta menyediakan target PostgreSQL yang benar; lanjutkan metadata read-only audit sesudah identitas terdaftar.

## 2026-11-26 — Phase 0A data-loss and reporting review

- Tindakan: meninjau static backfill `reported_date_dt`, Daily/WO HI route, Semesta route dan Rekap Workorder query; mencatat risiko preservasi dan rule candidates.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Hasil aktual: legacy backfill mengisi kolom typed dari VARCHAR; parse gagal menjadi NULL di kolom baru dan direkam bersama incident/raw time ke JSON, sementara kolom VARCHAR sumber tetap ada. WO HI route memakai offset pagination atas `reported_date`; Daily board memasukkan sync-date, closed-today dan exception `pending_dompis`; report logic memakai SQL/filter terpisah. Source code dibaca saja; backfill/query/test tidak dijalankan.
- Keputusan: preservasi semua raw legacy fields sampai kelayakan, retensi dan field-local rules disetujui. Jangan menyamakan display Max TTR dengan compliance KPI; date basis dan drilldown parity tetap open business decisions.
- Risiko: mengabaikan field local-only atau nilai datetime gagal parse bisa menghilangkan histori/ubah KPI. File failure lama juga berisi incident dan nilai waktu mentah; jangan dibuat/diunggah tanpa kebijakan data.
- Rollback: hanya dokumentasi berubah; pulihkan via Git.
- Langkah berikutnya: lanjutkan source evidence matrix dan tunggu identitas/allowlist target DB untuk schema/data audit aktual.

## 2026-11-26 — Phase 0A Workzone key evidence

- Tindakan: membandingkan legacy Prisma model, route pilihan workzone, dan SQL report join.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Hasil aktual: legacy menyimpan `service_area.nama_sa` nullable dengan index biasa (non-unique); tidak tampak kolom kode di model yang dibaca. Query report membandingkan nama itu exact dengan `ticket.workzone`. Data-level normalization, duplicates, collation dan ambiguity belum diperiksa.
- Keputusan: jangan memakai direct unique code lookup atas dasar blueprint saja; tunggu bukti DB aktual atau approved crosswalk.
- Risiko: nama yang duplikat atau collation case-insensitive dapat salah mengikat ticket ke workzone.
- Rollback: dokumentasi saja, pulihkan via Git.
- Langkah berikutnya: ukur duplicate/normalized-key groups dan parent ambiguity setelah DB target terdaftar; gunakan summary tanpa PII.

## 2026-11-26 — Phase 0A stack and target schema drift

- Tindakan: inventaris versi runtime/dependency pada workspace dan membandingkan schema scaffold dengan blueprint hierarchy.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Hasil aktual: local Bun 1.4.5, Node 24.15.0; manifests pin Svelte 5.57.3, SvelteKit 3.2.0, Vite 8.3.8, Elysia 1.4.32, Drizzle 0.45.4, TypeScript 6.0.3. DB client memakai `Bun.SQL` + `drizzle-orm/bun-sql`; drizzle config punya fallback placeholder PG port 5433. Schema scaffold saat ini hanya punya region, branch, workzone, users, direct user_workzones, dan ticket→workzone, berbeda dengan model lima level di blueprint.
- Dokumentasi kompatibilitas: perintah Context7 `library Bun ...` tidak menghasilkan library ID atau dokumentasi; perintah `--help` berhasil. Tidak ada docs fetch atau runtime compatibility check, sehingga versi hanya tercatat dari manifests.
- Keputusan/risiko: schema hierarchy ini adalah drift yang harus ditangani di design gate sebelum migration; tidak mengubah scaffold dalam Phase 0A. Jangan gunakan fallback placeholder sebagai target DB.
- Pengujian: tidak ada test, typecheck, build, migration atau koneksi database dijalankan dalam tindakan ini.
- Rollback: dokumentasi saja, pulihkan via Git.
- Langkah berikutnya: validasi kompatibilitas versi lewat docs resmi setelah Context7 merespons dan lanjutkan audit MySQL/PG hanya terhadap target terdaftar.

## 2026-11-26 — Phase 0A legacy field-map coverage

- Tindakan: membandingkan scalar field inventory model `ticket` legacy dengan mapping table `docs/Legacy-Field-Mapping.md` menggunakan parser statis read-only.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Command: pembacaan `prisma/schema.prisma`; script inline hanya menghitung nama field dari dua file, tidak mengakses data/database.
- Hasil aktual: 84 scalar field legacy dan 84 mapping rows; missing=0, extra=0, duplicate=0. Relation fields dikecualikan dari scalar count.
- Batas/risiko: kecocokan mencakup hanya schema Prisma source yang tersedia. Tidak memverifikasi actual DDL, field drift, data values, retention approval atau semantic transforms.
- Pengujian: tidak ada test/build/DB query.
- Rollback: dokumentasi saja, pulihkan via Git.
- Langkah berikutnya: cocokkan mapping ke DDL/row profile target MySQL yang terdaftar; audit master/user-scope maps terpisah.

## 2026-11-26 — Phase 0A NOSSA and acceptance review

- Tindakan: membaca Data-Contract, Migration-Validation, Quality-Gates dan Implementation-Plan lalu membandingkan kontrak dokumentasi dengan source legacy bridge.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Hasil aktual: blueprint merujuk OAS/sanitized sample dan menetapkan `/nossa` + `/nossa-closed`, max limit 1.000, offset 5.000, date-filter/window semantics, `meta.count` page count dan tidak ada total ordering saat timestamp tie. Legacy client memakai default cap lokal 20/min; dokumen upstream menyebut 50/min dan merekomendasikan local 20/min. Tidak ada live endpoint call.
- Keputusan/risiko: endpoint name bukan lifecycle; status CLOSED pada `/nossa` dan berbagai timestamp tidak cukup untuk menyimpulkan close/version. Closed fixture, reopen, inclusivity, null/missing, ordering, timezone/TTR, GAMAS behavior masih release/business gates.
- Rencana uji: ikuti synthetic test matrix di `docs/Migration-Validation.md` dan gate di `docs/Quality-Gates.md`; tidak ada test atau migration dijalankan pada discovery ini.
- Database target: tetap tak terverifikasi; tidak ada SQL.
- Rollback: dokumentasi saja, pulihkan via Git.
- Langkah berikutnya: lanjutkan audit source dan tutup target registration/fixture gaps; tidak masuk Phase 0B atau implementasi.

## 2026-11-26 — Phase 0A legacy scope semantics

- Tindakan: meninjau `getWorkzonesForUser`, daily workzone filter, branch scope helper dan role/globalScope paths.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Hasil aktual: helper menggabungkan empat junction scope menjadi nama SA turunan dan cache 1 jam; jalur lain memakai FK langsung user/role, superadmin dan globalScope memiliki perilaku khusus; branch filter bekerja dengan nama workzone. Tidak ada DB row atau authorization test dijalankan.
- Keputusan/risiko: semantics legacy tidak diwariskan otomatis. Perlu compare effective leaf-workzone per user (union/dedup) terhadap role dan direct scopes serta revoke behavior; nama duplikat dapat membuat pembandingan ambigu.
- Rollback: dokumentasi saja, pulihkan via Git.
- Langkah berikutnya: validasi dengan source snapshot terdaftar dan synthetic scope fixtures; tetap di Phase 0A.

## 2026-11-26 — Phase 0A safe DB config inventory

- Tindakan: memeriksa nama variable database pada `.env` legacy tanpa membuka/menampilkan nilainya.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Hasil aktual: ditemukan nama `DATABASE_URL`, `DB_HOST`, `DB_NAME`, `EXTERNAL_DB_HOST`, `EXTERNAL_DB_NAME`; tidak ditemukan `LEGACY_MYSQL_READ_URL` maupun variabel PostgreSQL. Tidak ada SQL connection.
- Keputusan/risiko: jangan memakai app runtime DSN sebagai read-only discovery credential; perlu role/target terdaftar dan validasi environment.
- Pengujian: metadata-only command, no test/build.
- Rollback: dokumentasi saja.
- Langkah berikutnya: sediakan/daftarkan read-only source identity dan PG dev target, tanpa mengirim credential melalui chat.

## 2026-11-26 — Phase 0A documentation review

- Tindakan: pemeriksaan akhir dokumentasi discovery dan handover.
- Hasil aktual: `git diff --check -- docs/Phase-0A-Discovery.md docs/Handover.md` selesai tanpa temuan whitespace. Pencarian memeriksa placeholder/secret-like strings; hanya nama variabel credential dan kebijakan umum yang ditemukan, tidak ada nilai credential.
- Test/build/database: tidak dijalankan.
- File berubah: `docs/Handover.md`.
- Rollback: dokumentasi saja, pulihkan via Git.
- Langkah berikutnya: lanjutkan audit database setelah target terdaftar; 0A belum complete.

## 2026-11-26 — Phase 0A MySQL read-only audit and gate reconciliation

- Tindakan: melanjutkan Phase 0A; memperbarui evidence matrix/checklist berdasarkan identitas MySQL lokal, metadata schema, dan aggregate profiling yang telah berhasil dibaca. Memperjelas status gate: bukti cukup untuk gap register, belum cukup untuk menutup 0A.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Database target: MySQL lokal `dompis_db`, server identity `8944d0a1f47b:3306`, MySQL 8.0.46, role `root@%`; environment/owner belum terklasifikasi. PostgreSQL 18 target tidak ditemukan. Tidak ada credential atau raw row/PII ditulis.
- SQL/command tersanitasi: identity `SELECT DATABASE(), @@hostname, @@port, CURRENT_USER(), VERSION()`; metadata `information_schema` SELECT untuk kolom/index/estimasi; aggregate `COUNT`, orphan/null/duplicate summaries; workzone values dibaca ke proses lokal hanya untuk menghasilkan counts setelah trim+uppercase, nama tidak dicetak. Pembacaan query diberi batas waktu 5 detik; global normalized incident distinct count timeout dengan `ER_QUERY_TIMEOUT`. Semua query read-only; query aggregate dijalankan dalam transaksi read-only. Tidak ada DDL, DML, EXPLAIN, migrasi, atau live NOSSA request.
- Hasil aktual: exact ticket count 1,108,814 (TABLE_ROWS estimate 1,008,964); ticket metadata size data 995,098,624 bytes/index 1,598,767,104 bytes; 36 index entries dan dua unique index-column entries. 84 scalar ticket fields sesuai mapping; actual-vs-Prisma type drift pada enam kolom dicatat di discovery report. Master counts region/branch/area/SA/users/roles = 3/16/131/393/4,098/6. Master parent orphan = 0; normalized duplicate SA-name group = 0. Scope junction count 25/119/404/15,305; `user_sa` mempunyai 187 duplicate pairs, 2 null user_id dan 2 null sa_id. Workzone-name matching setelah trim+uppercase: 391 distinct normalized keys matched, 74 unmatched, 0 ambiguous; row counts matched 1,101,596, unmatched 7,171, blank/null 47. Incident exact/canonical comparison menemukan 28 nilai noncanonical; bounded candidate check menemukan 0 collision untuk kandidat yang diperiksa, tetapi full distinct normalized query timeout dan statusnya belum tervalidasi.
- Keputusan teknis: klasifikasikan target sebagai “local MySQL, environment belum diketahui”; jangan menyebutnya dev/production. Jangan menganggap `service_area.nama_sa` sebagai kode Workzone. Jangan menganggap collision check terbatas sebagai full reconciliation. Tidak ada perubahan schema/data atau aplikasi.
- Pengujian aktual: metadata/aggregate SQL read-only di atas; tidak menjalankan test, typecheck, build, migration, benchmark atau runtime compatibility check. `git diff --check` dijalankan setelah dokumentasi diperbarui.
- Risiko/blocker: role root bukan least-privilege; environment/owner dan status data belum diketahui; DDL/FK/index definitions belum lengkap; PostgreSQL 18 target tidak tersedia; full normalized-incident audit timed out; official NOSSA closed/reopen fixture dan pemilik keputusan KPI/lifecycle/retention belum tersedia. Karena itu Phase 0A belum boleh ditandai selesai.
- Rollback: hanya dua file dokumentasi berubah pada tindakan ini; rollback dengan Git revert/restore kedua file. Tidak ada rollback database karena tidak ada mutasi.
- Langkah berikutnya: minta pemilik mendaftarkan MySQL/snapshot dan PG18 dev target serta menyediakan role least-privilege; sediakan sanitized NOSSA fixtures dan owner decisions. Setelah itu lengkapi metadata DDL/FK/index dan rekonsiliasi incident, perbarui gate; tetap jangan mulai implementasi sebelum gate relevan lulus.

## 2026-11-26 — Phase 0A schema metadata completion

- Tindakan: melakukan identity-guarded, SELECT-only `information_schema` inventory lengkap untuk tabel, kolom, index dan declared FK pada MySQL lokal; memperbarui discovery checklist dan menutup klaim bahwa seluruh metadata FK/index belum tersedia.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Database target: MySQL lokal `dompis_db`, host identity `8944d0a1f47b`, port 3306, MySQL 8.0.46, role `root@%`; environment/owner masih belum diklasifikasikan. Tidak ada credential dicetak.
- Command/SQL tersanitasi: identity SELECT `DATABASE()/@@hostname/@@port/CURRENT_USER()/VERSION()`, lalu `information_schema.TABLES`, `COLUMNS`, `STATISTICS`, dan `KEY_COLUMN_USAGE` SELECT. Target guard membatasi protokol MySQL, localhost/127.0.0.1, port 3306, nama DB `dompis_db`; identity divalidasi sebelum metadata query.
- Hasil aktual: 53 tabel, 700 kolom, 402 index column entries, 29 declared FK column relationships. 36 index names pada ticket dan 2 unique indexes. FK yang relevan: branch→region, area→branch, service_area→area, user direct region/branch/area/role dan user scope junction→user/parent. Tidak ada declared FK pada `ticket` itu sendiri. Schema juga punya legacy technician/cluster/assignment, raw/projection, snapshot/outbox tables. Tidak ada record bisnis yang dibaca, tidak ada row terdampak.
- Batas/risiko: `information_schema` inventory belum disimpan sebagai DDL lengkap; check constraints, generated expressions, referential actions, definisi penuh generated columns dan seluruh `SHOW CREATE TABLE` belum diperiksa. Nama tabel legacy teknisi tidak mengubah scope produk dan tidak mengotorisasi implementasi assignment teknisi.
- Pengujian aktual: dua query metadata read-only berhasil; command pertama sandbox menghasilkan `EPERM`, rerun di luar sandbox dengan izin query SELECT-only berhasil. `git diff --check -- docs/Phase-0A-Discovery.md docs/Handover.md` lulus setelah update. Tidak ada test/typecheck/build/migration atau write.
- Keputusan: metadata audit checklist ditandai selesai dengan batasan di atas; exit gate Phase 0A tetap tertahan oleh klasifikasi target/owner, normalized incident full scan timeout, ketiadaan PostgreSQL 18, sanitized NOSSA closed/reopen fixture, dan keputusan bisnis.
- Rollback: hanya dokumentasi berubah; rollback dengan memulihkan dua file tersebut. Database tidak berubah sehingga tidak ada rollback database.
- Langkah berikutnya: minta target/environment/owner terdaftar dan bukti/keputusan owner yang tertulis di discovery report. Sesudah itu lakukan rekonsiliasi incident, validasi contract fixture, dan tutup Phase 0A sebelum fase implementasi.

## 2026-11-26 — Phase 0A incident reconciliation and closeout

- Tindakan: melanjutkan profiling normalized incident menggunakan keyset pagination; memeriksa ketersediaan PostgreSQL lokal; menyelesaikan source evidence map dengan path/line; meninjau ulang exit criteria Phase 0A terhadap `Discovery-Protocol.md`, `Implementation-Plan.md`, dan `Quality-Gates.md`; menutup Phase 0A dengan keterbatasan dan blockers fase berikutnya tercatat.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Handover.md`.
- Database target: MySQL lokal `dompis_db`, host identity `8944d0a1f47b`, port 3306, MySQL 8.0.46, role `root@%`; environment/owner tetap unknown. PostgreSQL localhost ports 5432 dan 5433 tidak merespons; tidak ada remote PG target dikonfigurasi.
- SQL/command tersanitasi: identity SELECT guard; read-only query keyset `SELECT id_ticket, incident FROM ticket WHERE id_ticket > ? ORDER BY id_ticket LIMIT 10000`, cursor increment, session statement cap 10s. Hanya trim+uppercase/hash digest diproses di memory; raw incident/ID tidak dicetak/disimpan. `pg_isready -h 127.0.0.1 -p 5432/5433 -t 2` untuk discovery availability. `rg -n` source path/line di checkout legacy yang tetap read-only.
- Hasil aktual: keyset scan membaca semua **1,108,814** rows dalam **111** batch, **12,608 ms**; 28 noncanonical incident, 0 blank/null, 0 normalized duplicate, 0 non-ASCII incident. Tidak ada record ditulis/diubah. PostgreSQL local probe: `no response` di kedua port. Source map mencantumkan schema, scope, ticket/daily, Semesta, Rekap, NOSSA bridge/window planner, classification dan TTR evidence paths.
- Kendala query: percobaan awal dengan prepared placeholder untuk `LIMIT` mendapat `ER_WRONG_ARGUMENTS` sebelum menghasilkan scan; scan diulang dengan limit literal konstan 10,000 dan parameterized keyset cursor, selesai dengan hasil di atas. Tidak ada row impact pada percobaan gagal.
- Keputusan: Phase 0A ditandai **complete** karena deliverable audit read-only, source/DDL/data evidence paths dan limitations terpenuhi. NOSSA closed/reopen fixture, owner KPI/scope/retention decisions dan PG dev target adalah blockers fase 0B/0C/0D, tidak menghalangi penutupan audit 0A. Tidak mulai fase lanjutan atau implementasi.
- Pengujian aktual: `git diff --check -- docs/Phase-0A-Discovery.md docs/Handover.md` dijalankan setelah update dan lulus. Tidak menjalankan product tests/typecheck/build/migration karena scope hanya discovery.
- Risiko: MySQL target environment/owner belum diklasifikasikan dan akses terbaca dengan role `root@%`; PostgreSQL tidak tersedia; hash digest collision secara matematis mungkin meski probabilitas sangat kecil; normalisasi ini menguji trim+Unicode uppercase atas identifiers ASCII, bukan collation behavior pada string non-ASCII.
- Rollback: dokumentasi saja berubah; pulihkan dua file melalui Git. Tidak ada rollback database karena query read-only.
- Langkah berikutnya: mulai Phase 0B hanya jika diminta/diizinkan sesuai workflow; sediakan PG18 dev, registered MySQL snapshot/read role, fixtures dan keputusan bisnis sebelum kerja yang bergantung padanya. Jaga assignment teknisi di luar scope.

## 2026-11-26 — Phase 0B business rules discovery

- Tindakan: mengikuti arahan user untuk melanjutkan fase; mengekstrak perilaku kandidat Ticket Management, Semesta, Rekap Workorder dan Detail WO HI, classification, lifecycle/status, SLA/TTR/KPI, recurring/GAUL, filter/scope dan export; membandingkan config, SQL/generated-column migration, Rekap JS, service analytics, PRD dan docs lama.
- File berubah: `docs/Phase-0B-Discovery.md`, `docs/Business-Rules.md`, `docs/Handover.md`.
- Database target: tidak ada akses database pada fase ini. Legacy checkout `/Users/pakbreng/Projects/dompis_v2` dibaca saja. Tidak ada payload/PII/credential dicetak atau disalin.
- Hasil aktual: 10 konflik/fact gaps dicatat. Bukti utama: bucket catalogue berbeda dari SQL/generated-column migration dan Rekap JS classifier/precedence; SLA matrix menulis Indibiz 4 jam dan Reseller 6 jam sedangkan `jenis-tiket.ts` memberi 24 jam untuk keduanya; close-status set bercampur dengan resolve/close semantics; display Max TTR berbeda dari compliance; Semesta V1/V2 berbeda date defaults; GAUL query memakai service_no, workzone dan sekitar 60 hari; menu daily/report builders mempunyai date/membership filters berbeda; SQM/pending memakai field local-only; scope ada direct grants, junction dan role exceptions. Semua dicatat sebagai perilaku legacy/candidate, bukan keputusan final.
- Keputusan: gate deliverable Phase 0B terpenuhi karena candidate rule inventory, evidence, konflik dan fixture plan tertulis dengan unknown eksplisit. Tidak ada rule yang diubah menjadi approved; tidak ada implementasi, assignment teknisi, test atau data mutation.
- Pengujian aktual: tidak menjalankan test/build/typecheck karena pekerjaan hanya source/document discovery. Validasi dokumen dengan `git diff --check` dijalankan setelah perubahan.
- Risiko/blocker: klasifikasi/bucket precedence, close/reopen taxonomy, KPI denominators, SLA hours, date basis/timezone, GAUL lookback, retention field lokal, effective-scope parity dan owner approvals masih unresolved. Implementasi/report publication yang bergantung pada keputusan tersebut tetap tertahan.
- Rollback: dokumentasi saja berubah; rollback lewat Git pada tiga dokumen. Legacy repository dan database tidak berubah.
- Langkah berikutnya: lanjutkan Phase 0C contract/access evidence dan verifikasi fixture availability dari artefak lokal; tanpa closed/reopen fixture atau keputusan owner, tandai bagian yang tidak bisa divalidasi dan jangan membuat asumsi implementasi.

## 2026-11-26 — Phase 0C contract/access discovery

- Tindakan: meninjau Data-Contract, Field-Mapping, Legacy-Field-Mapping, Master-Data-Migration, Organization-Scope, Migration-Validation, Quality-Gates serta source auth/scope legacy; mencari artefak OAS/fixtures; mengukur legacy junction-derived leaf access secara agregat.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: MySQL lokal `dompis_db`, host identity `8944d0a1f47b:3306`, MySQL 8.0.46, role `root@%`, environment belum diketahui. Tidak ada akses DB lain atau live API call.
- SQL/command tersanitasi: identity-guarded aggregate `UNION ALL` atas `user_sa`, `user_area`, `user_branch`, `user_region` dengan ancestor expansion lalu `DISTINCT(user_id,sa_id)`; separate `LEFT JOIN` aggregates untuk orphan/null user/parent; seluruh output counts saja. Artifact search memakai `rg --files` pada project baru dan legacy. Tidak ada user IDs/names/raw API/customer values dikeluarkan.
- Hasil aktual: 22,392 expanded junction user-leaf pairs; 17,969 distinct pairs; 4,423 overlap expansion rows; 3,835 users memiliki junction-derived leaf grant; total users 4,098 (263 tidak muncul di junction union, direct FK/role/no-scope belum dibedakan). Junction orphan user/parent = 0 untuk keempat tabel. `user_sa` mempunyai 2 null user_id dan 2 null sa_id (overlap row tidak diketahui); tabel junction lain tidak memiliki null user/parent. Legacy helper memakai union + dedup atas nama SA; normalized duplicate SA name group pada audit 0A adalah nol.
- Contract evidence: hanya summary OAS 3.0 + supplied open sample tercatat di `Data-Contract.md`; repo search tidak menemukan versioned OpenAPI/OAS atau sanitized closed/reopen fixture. Tidak ada `/nossa-closed` response yang bisa diperiksa. Tidak ada live API call, sesuai batas akses/budget.
- Percobaan yang ditolak: satu direct-vs-junction aggregate menghasilkan `junction_users=4280`, tidak konsisten dengan verified `junction_distinct_users=3835`; seluruh hasil direct comparison tersebut dibuang dan tidak dicatat sebagai fakta. Perbaikan query menghadapi SQL construction errors (`ER_BAD_FIELD_ERROR`, identifier quoting / kolom `users.id_user`); tidak ada rows yang diubah. Query junction-only yang diperbaiki kembali menghasilkan 3,835 user dan 17,969 distinct pairs; query orphan menghasilkan nol orphan. Perbandingan set direct-vs-junction masih unverified.
- Keputusan: Phase 0C static evidence diekstrak, tetapi gate tertahan oleh closed/reopen fixture, lifecycle/TTR owner decisions, workzone/master crosswalk, role/effective scope sign-off, field retention/PII policy, dan registered MySQL snapshot/PG18 dev. Tidak membuat mapping atau approval palsu. Phase 0D dan implementasi yang bergantung pada hal tersebut belum dimulai.
- Pengujian aktual: `git diff --check` dijalankan setelah dokumentasi diperbarui; tidak ada product tests, build, typecheck, live endpoint atau migration.
- Risiko/blocker: role root/environment unknown; crosswalk belum disahkan; 263 user tanpa junction grant mungkin memakai direct FK/role path; business permission parity belum dihitung lengkap; PII/local field disposition belum disetujui; PostgreSQL tidak tersedia.
- Rollback: dokumentasi saja; pulihkan discovery report dan handover via Git. Tidak ada rollback DB/API karena tidak ada mutasi/call.
- Langkah berikutnya: dapatkan artefak dan keputusan C0C-01–06 pada report. Sesudah itu jalankan validation tests dengan synthetic fixtures dan registered disposable PG; jangan implement lifecycle, KPI, grant migration atau crosswalk sebelum gate terkait lulus.

## 2026-11-26 — Phase 0D design readiness review

- Tindakan: membandingkan candidate PostgreSQL/Drizzle design (`docs/Database.md`, `Architecture.md`, `Query-Standards.md`, `Migration.md`, `Organization-Scope.md`) dengan actual scaffold `packages/db/src/schema.ts` dan evidence Phase 0A–0C; mencatat candidate corrections and test prerequisites.
- File berubah: `docs/Phase-0D-Design-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses untuk review ini; hanya dokumentasi/scaffold dibaca. Tidak ada DDL, migration, seed, API change atau code modification.
- Hasil aktual: scaffold memakai UUIDv7 SQL default, Bun SQL/Drizzle, canonical `tickets`, tetapi master hanya region→branch→workzone; user grants hanya direct workzone; role check terbatas; candidate blueprint membutuhkan lima tingkat dan hierarchical scopes. DDL checks/indexes/archive/lifecycle fields belum dapat dibekukan karena rule/crosswalk/retention unresolved. Catatan cascade behavior `user_scopes`, incident canonicalization dan conditional alias/index decisions ditambahkan sebagai review candidates, bukan perubahan design.
- Pengujian aktual: `git diff --check -- docs/Phase-0A-Discovery.md docs/Phase-0B-Discovery.md docs/Phase-0C-Contract-Access-Discovery.md docs/Phase-0D-Design-Readiness.md docs/Business-Rules.md docs/Handover.md` lulus setelah semua update; tidak ada test/typecheck/build/Drizzle generation/migration/restore/EXPLAIN karena tidak ada registered disposable PG18 target.
- Keputusan: Phase 0D static readiness review selesai, tetapi final design gate tidak lulus. Tidak mulai Phase 1 atau implementasi. Prasyarat masih meliputi C0C-01–06, PostgreSQL 18 dev terdaftar, compatibility/migration test dan owner review candidate DDL.
- Risiko: mengunci current scaffold akan mempertahankan hierarchy/scope yang berbeda dari requirement; menerapkan generated classifier/NOT NULL assumptions bisa mengubah KPI/historis; full archive payload berisiko menyimpan PII tanpa policy; cascade/index candidates belum dievaluasi pada target.
- Rollback: dokumentasi saja berubah; pulihkan Phase 0D readiness dan Handover via Git. Tidak ada database rollback.
- Langkah berikutnya: selesaikan keputusan kontrak/access/retention dan sediakan registered PG18 disposable target; setelah itu finalisasi ADR/DDL dan jalankan test+restore hanya pada target disposable sebelum implementasi phase berikutnya.

## 2026-11-26 — Phase 0D local PostgreSQL migration compatibility probe

- Tindakan: memverifikasi target PostgreSQL baru sebelum write; menerapkan migration Drizzle candidate dalam satu transaksi; memverifikasi objek PostgreSQL 18/UUIDv7; menjalankan generator Drizzle untuk memastikan schema dan migration tidak drift; memperbarui status Phase 0C/0D dengan bukti target baru.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Handover.md`. `bun run db:generate` tidak membuat/mengubah migration. Tidak ada application code yang berubah.
- Database target: PostgreSQL 18.7 lokal via Unix socket `/tmp`, port 5432, database `dompis_v3_dev`, owner/current role `pakbreng`; database dibuat baru untuk disposable development dan diverifikasi memiliki 0 public tables sebelum migration. Role memiliki superuser capability pada cluster lokal; role ini hanya untuk administrative validation, bukan runtime.
- SQL/command tersanitasi: identity check `SELECT current_database(), current_user, version()` dan hitung tabel kosong; `psql -X -d dompis_v3_dev -v ON_ERROR_STOP=1 --single-transaction -f packages/db/drizzle/0000_vengeful_redwing.sql`; aggregate metadata checks atas public base tables/FK/indexes dan `SELECT uuidv7() IS NOT NULL`; `bun run db:generate`. Tidak ada credential, payload, PII, atau raw business data digunakan.
- Hasil aktual: migration sukses dan transaction commit; 14 public base tables, 12 foreign keys, 40 indexes; native `uuidv7()` tersedia; query validasi atas tabel ticket yang kosong menghasilkan 0 invalid incident rows; Drizzle Kit melaporkan “No schema changes, nothing to migrate”. Tidak ada business row terdampak.
- Pengujian aktual: `git diff --check` lulus setelah dokumentasi diperbarui; migration application dan pemeriksaan metadata di atas lulus. Tidak menjalankan product test, typecheck, build, Bun SQL runtime probe, restore atau EXPLAIN.
- Keputusan teknis: target PostgreSQL dev tersedia; migration probe membuktikan sintaks candidate pada PG18.7 dan synchronization terhadap current Drizzle schema. Bukan validasi business semantics, production plan, legacy migration, restore, runtime Bun SQL, atau idempotency reapplication. Candidate schema tidak menjadi approved/final DDL. C0C-06 hanya terpenuhi untuk PG target.
- Risiko/blocker: candidate hierarchy/scope masih berbeda dari blueprint; business rules/KPI/lifecycle/closed contract, crosswalk, permission parity, PII/archive allowlist dan MySQL environment/snapshot belum disetujui/terdaftar. Target memakai local superuser untuk setup; aplikasi runtime harus memakai least-privilege role tersendiri. Restore test belum ada.
- Rollback: seluruh DDL dijalankan transactionally pada database disposable yang awalnya kosong; jika perlu reset, drop/recreate hanya database `dompis_v3_dev` setelah memastikan kembali identity target. Tidak ada perubahan pada database legacy/production. Dokumentasi dapat direvert melalui Git tanpa mengubah database.
- Langkah berikutnya: kumpulkan sanitized closed/reopen fixture dan keputusan owner untuk C0C-01–06; klasifikasikan/daftarkan MySQL snapshot/read-only target; setelah kontrak disahkan, revisi candidate hierarchy/scope/schema, buat migration review, jalankan synthetic golden, restore dan query-plan validation di target disposable. Jangan lanjutkan finalisasi DDL atau product implementation yang bergantung pada unresolved business rules.

## 2026-11-26 — Phase 1 foundation checks and CI workflow

- Tindakan: meninjau acceptance Phase 1; menambahkan CI workflow minimum untuk install frozen, typecheck, build, dan Drizzle generation; menjalankan seluruh perintah tersebut lokal; smoke-check API liveness/readiness; memperbarui status Phase 0D dan membuat ringkasan gate Phase 1.
- File berubah: `.github/workflows/ci.yml`, `docs/Phase-0D-Design-Readiness.md`, `docs/Phase-1-Foundation.md`, `docs/Handover.md`. Tidak ada application runtime code atau dependency/lockfile berubah.
- Database target: smoke endpoint tanpa konfigurasi database; migration tetap berada pada `dompis_v3_dev` PostgreSQL 18.7 lokal disposable, schema-only.
- Command tersanitasi: YAML syntax parse dengan Ruby stdlib; `bun install --frozen-lockfile`; `bun run typecheck`; `bun run build`; `bun run db:generate`; start API di loopback port 39871; GET `/health/live` dan `/health/ready`. API pertama gagal bind di sandbox (EADDRINUSE); restart di luar sandbox berhasil. Satu readiness request awal dilakukan setelah server dihentikan dan gagal konek; diulang saat server aktif. Tidak ada credential/PII.
- Hasil aktual: YAML parse lulus; frozen install lulus, 101 installs/201 packages checked, no changes; typecheck lulus (Svelte 0 error/0 warning, API/worker tsc pass); build lulus (Svelte static output dan API bundle); Drizzle generation melaporkan no schema changes; `/health/live` mengembalikan HTTP 200 `alive`; `/health/ready` tanpa `DATABASE_URL` mengembalikan HTTP 503 `database_not_configured`. No remote GitHub Actions run was observed.
- Pemeriksaan perubahan: `git diff --check` lulus setelah pembaruan workflow dan dokumen.
- Keputusan teknis: foundation scaffold dinilai berjalan untuk development; CI minimum ditambahkan. Phase 1 tetap **open**, bukan complete: Bun SQL→PG runtime belum diuji, restore/rollback rehearsal belum ada, runtime least-privilege role belum dibuat, migration schema masih candidate dan belum mengikuti hierarchy lima tingkat. Worker synchronization tetap deferred ke Phase 3B.
- Risiko/blocker: CI Action versions dipin pada major/tag yang tersedia (`checkout@v4`, `setup-bun@v2.2.0`) tetapi remote execution belum mengonfirmasi runner compatibility; tidak ada test suite otomatis yang ada di repo; PG local role adalah superuser dan tidak boleh dipakai aplikasi; owner-dependent scope/RBAC/lifecycle/KPI/archive policy tetap unresolved.
- Rollback: workflow dapat dihapus/revert via Git jika tidak diinginkan; tidak ada lockfile/dependency/data change. Health API dihentikan setelah smoke check. Database candidate tetap disposable; schema hanya dapat dihapus melalui target-guarded reset bila diperlukan.
- Langkah berikutnya: validasi workflow pada GitHub Actions; uji Bun SQL ke `dompis_v3_dev` memakai role non-superuser; lakukan schema-only restore/rollback rehearsal pada disposable target; setelah foundation gate direview, lanjut desain Phase 2 auth/organization sambil mempertahankan owner approval gate pada privilege dan scope semantics.

## 2026-11-26 — Local PostgreSQL database for pgAdmin

- Tindakan: membuat role login PostgreSQL `root` dengan password melalui hidden prompt psql; role diberi `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`; membuat database baru `dompis_v3` owned by `root`; mengaplikasikan candidate migration secara transactional; menyimpan koneksi lokal pada `.env` mode 0600; menjalankan API readiness smoke check.
- File berubah: `.env` (ignored local secret configuration; not tracked), `docs/Phase-1-Foundation.md`, `docs/Handover.md`. Tidak ada file credential/secret diubah atau dibuat di repository tracked; password tidak dicantumkan pada catatan ini.
- Database target: PostgreSQL 18.7 lokal Homebrew, TCP `127.0.0.1:5432`, DB `dompis_v3`, owner/current role `root`. Sebelum write, role dan database tidak ada. `dompis_v3_dev` tetap tidak berubah. User clarified intended client is pgAdmin; cluster registration in pgAdmin was not inspected, sehingga harus menunjuk host/port yang sama agar DB tampak di sana.
- Command/SQL tersanitasi: identity and existence SELECT di `postgres`; `CREATE ROLE` least-privilege; hidden `\password` prompt; `ALTER ROLE ... LOGIN`; `createdb --owner=root --template=template0 --encoding=UTF8 dompis_v3`; `psql ... --single-transaction -f packages/db/drizzle/0000_vengeful_redwing.sql`; aggregate identity/table/UUIDv7/role-flag verification; `git check-ignore -q .env`; API GET `/health/ready`. No password value, customer data, or credential printed.
- Hasil aktual: authenticated query identified `dompis_v3`, `root`, PostgreSQL 18.7; role `rolsuper=false`; 14 public tables; `uuidv7()` available; API response HTTP 200 `{"status":"ready"}` using `.env`; `.env` mode 0600 and Git ignored. No business rows imported.
- Pemeriksaan perubahan: `git diff --check` lulus; `git status --short --untracked-files=all` tidak menampilkan `.env`.
- Keputusan teknis: root database owner is kept non-superuser and cannot create databases/roles. Existing candidate schema installed because user requested a ready project database; it remains candidate and known hierarchy/scope/business-rule gaps remain documented. This is local development, not production.
- Risiko/blocker: pgAdmin saved server host/port identity is not independently verified; refresh its Databases tree if it is registered to `127.0.0.1:5432`, otherwise the DB may be on a different cluster. Candidate DDL is not final; no legacy data, user, seed, or production record was imported. `.env` carries a local password and must remain ignored/private.
- Rollback: `.env` can be removed locally; database reset/drop is only safe after re-verifying the target is this newly created `dompis_v3` database. No legacy/production cluster was modified. DDL had a transactional apply; if it had failed, PostgreSQL would roll back that migration transaction.
- Langkah berikutnya: in pgAdmin connect/refresh the server registered as host `127.0.0.1`, port `5432`, then expand Databases and confirm `dompis_v3`. If that server is different, collect only its host/port/maintenance DB (never password) before any further database action. Continue Phase 1 restore/CI and Phase 2 reviewed organization/auth design; preserve unresolved business approvals.

## 2026-11-26 — Remove disposable database and inspect pgAdmin registration

- Tindakan: memverifikasi database disposable sebelum penghapusan; memastikan tidak ada sesi/data aplikasi; menghapus `dompis_v3_dev` sesuai instruksi user; mencari penyebab database tidak terlihat di pgAdmin tanpa membaca secret tersimpan.
- File berubah: `docs/Phase-1-Foundation.md`, `docs/Handover.md`. Database lokal `dompis_v3_dev` dihapus. `.env`/`dompis_v3` tidak diubah.
- Database target: cluster lokal PostgreSQL 18.7 Homebrew; sebelum drop, target `dompis_v3_dev` owner `pakbreng`, active sessions 0; exact row count across public tables: hanya `sync_revision=1`, ticket/business tables empty. `dompis_v3` owner `root` tetap ada.
- Command tersanitasi: identity/database metadata SELECT; per-table exact aggregate row count on `dompis_v3_dev`; active connection count; `dropdb --if-exists dompis_v3_dev`. Untuk pgAdmin, read-only SQLite inspection mengambil hanya registration id, loopback classification, port, maintenance DB dan apakah username `root`; tidak memilih/mengeluarkan password. Docker container list dan process names diperiksa.
- Hasil aktual: `dompis_v3_dev` berhasil dihapus; tidak ada sesi aktif maupun data aplikasi. `dompis_v3` tetap berada di `127.0.0.1:5432`. pgAdmin 4 desktop berjalan; local config DB ditemukan dengan `server_count=0`; tidak ada container pgAdmin. Docker hanya melaporkan phpMyAdmin/MySQL/Redis. Karena tidak ada server registration di profile tersebut, pgAdmin belum terhubung ke PostgreSQL lokal.
- Pemeriksaan akhir: `git diff --check` lulus; daftar database terakhir menunjukkan hanya `dompis_v3` dari kedua nama target, owner `root`.
- Keputusan teknis: tidak mengedit config database internal pgAdmin secara langsung dan tidak mendaftarkan remote target yang belum diketahui. User perlu register server lokal `127.0.0.1:5432` melalui pgAdmin UI atau memberikan host/port yang benar jika server registration yang dipakai berada di cluster lain. Password tidak diminta ulang atau ditampilkan.
- Risiko/blocker: `dompis_v3_dev` penghapusan tidak dapat di-undo langsung, namun database itu disposable, schema-only dan tidak memuat business data; dapat dibuat ulang dari migration jika dibutuhkan. `dompis_v3` adalah target proyek lokal yang terverifikasi; pgAdmin UI tidak mempunyai registration tersimpan pada profile yang ditemukan.
- Kendala UI: `agent-browser` skill CLI tidak terpasang (`command not found`), sehingga saya tidak mengotomasi pendaftaran server di UI pgAdmin dan tidak mengedit SQLite config internalnya.
- Rollback: recreate `dompis_v3_dev` hanya bila dibutuhkan, setelah target identity guard, lalu apply migration candidate; tidak ada perubahan/rollback pada `dompis_v3`, MySQL legacy, atau production.
- Langkah berikutnya: register PostgreSQL lokal pada pgAdmin dengan host `127.0.0.1`, port `5432`, maintenance DB `postgres`, username `root`, lalu refresh Databases untuk melihat `dompis_v3`. Continue phase work only on verified local target; resolve remaining owner-dependent lifecycle/KPI/scope/archive decisions before affected implementations.

## 2026-11-26 — pgAdmin UI automation attempt

- Tindakan: menjalankan workflow `agent-browser` setelah user menyatakan skill telah dipasang; membaca core/Electron instructions; mencoba CLI global (gagal `EACCES` pada `/usr/local`), lalu menjalankan CLI via `npx` tanpa menambah dependency project; membuat session terisolasi; mengidentifikasi loopback port pgAdmin dari listener lokal dan membuka UI.
- File berubah: `docs/Handover.md` saja. Tidak ada project code, credential, pgAdmin registration, atau server config diubah.
- Target: pgAdmin 4 desktop lokal pada loopback port `57876` (UI only); PostgreSQL `dompis_v3` tidak dimutasi dalam langkah ini.
- Hasil aktual: `agent-browser 0.45.0` via npx tersedia; session terisolasi dibuat. UI root mengembalikan HTTP 401 Unauthorized dan snapshot hanya menampilkan heading “Unauthorized”. Read-only SQLite profile yang diperiksa sebelumnya berisi 0 server registrations. Browser session ditutup. Tidak ada login/password/master key ditebak atau dimasukkan.
- Keputusan: berhenti di batas autentikasi pgAdmin; jangan mengedit SQLite internal atau mencoba bypass autentikasi. UI automation untuk register server memerlukan pgAdmin user session yang telah login. PostgreSQL/DOMPIS DB tetap tersedia dan API readiness sebelumnya terverifikasi.
- Risiko/blocker: database belum tampak di pgAdmin karena profile lokal tidak memiliki registration dan automation tanpa sesi resmi mendapat 401. User perlu mendaftarkan server melalui UI pgAdmin yang sudah terautentikasi.
- Rollback: browser session ditutup; tidak ada perubahan untuk dibatalkan.
- Langkah berikutnya: di pgAdmin pilih **Servers → Register → Server**, host `127.0.0.1`, port `5432`, maintenance DB `postgres`, username `root`, masukkan password secara lokal, simpan, lalu refresh Databases dan buka `dompis_v3`. Jangan memasukkan password ke chat, terminal command line, atau repository.

## 2026-11-26 — Phase 2 organization/auth schema foundation

- Tindakan: memverifikasi ulang target dan isi `dompis_v3`; membetulkan migration management agar menggunakan Bun SQL + Drizzle migrator; mencatat baseline `0000` yang sebelumnya diterapkan langsung melalui psql menggunakan SHA-256 file dan timestamp journal yang cocok; mengubah Drizzle schema ke lima level hierarchy, RBAC catalog, dan typed `user_scopes`; menghasilkan dan menerapkan migration `0001`; menjalankan constraint/repeat-run checks; memperbarui README, ADR dan laporan Phase 2.
- File berubah: `package.json`, `packages/db/src/migrate.ts`, `packages/db/src/schema.ts`, `packages/db/drizzle/0001_wild_shadow_king.sql`, `packages/db/drizzle/meta/0001_snapshot.json`, `packages/db/drizzle/meta/_journal.json`, `docs/Decision-Log.md`, `docs/Phase-1-Foundation.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Getting-Started.md`, `README.md`, `docs/Handover.md`. Dependency/lockfile tidak berubah.
- Database target: PostgreSQL 18.7 lokal `dompis_v3`, TCP `127.0.0.1:5432`, owner `root` (`rolsuper=false`). Sebelum perubahan, hanya satu internal row `sync_revision`; tickets/users/scopes/masters kosong. Target identity diverifikasi sebelum write. Database `dompis_v3_dev` tetap terhapus sesuai permintaan.
- Command/SQL tersanitasi: baca-only identity/counts; baseline Drizzle `0000` hash dihitung dari file repository dan timestamp dari journal, kemudian row ledger dimasukkan dalam transaksi; `bun run db:generate`; `bun run typecheck`; `bun run db:migrate` dua kali; `bun run build`; PostgreSQL catalog queries; synthetic `BEGIN; DO ...; ROLLBACK` untuk hierarki, duplicate grant, no-target, multi-target, invalid-FK. Credential tidak ditulis ke command, output atau dokumen.
- Hasil aktual: baseline row kemudian migration `0001` diterapkan dan dicatat; rerun migration sukses tanpa menambah ledger row. Schema kini 19 public tables, 21 FKs, 2 Drizzle migration ledger rows; `user_scopes` unique index terverifikasi `indnullsnotdistinct=true`, exactly-one-target check tersedia. User/ticket/scope/role row count akhir 0; `sync_revision=1`. Synthetic valid hierarchy insert dan empat rejection checks lulus, transaction rolled back. `bun run typecheck`, build, generation dan `git diff --check` lulus.
- Kendala: `drizzle-kit migrate` tidak dapat dipakai karena CLI membutuhkan driver `pg`, `postgres`, Neon atau Vercel yang tidak terpasang. Tidak ada dependency baru; migration runner memakai existing Bun SQL driver. Drizzle generate pertama gagal karena rename prompts memerlukan TTY; dijalankan ulang interaktif dan semua kolom/tabel baru dipilih sebagai create karena maknanya berbeda, bukan rename. Tidak ada perubahan database dari percobaan gagal.
- Keputusan teknis: menambah role/permission catalog generik tetapi tidak seed role/action; mengganti scope direct grant dengan lima nullable FK plus exactly-one check dan `NULLS NOT DISTINCT`; tidak membuat alias Workzone; table count candidate sekarang 19. ADR-007 mencatat alasan. Schema/roles belum production approved.
- Risiko/blocker: migration `0001` menjatuhkan scaffolding kosong `user_workzones`, `users.role`, serta `workzones.branch_id/service_area`; aman hanya karena seluruh tabel bisnis kosong. Tidak ada down migration otomatis. Jangan aplikasikan file ini langsung pada target berisi data. API RBAC/session/scope resolver/admin UI belum dibuat; role mapping legacy, master crosswalk, closed ticket contract, KPI/lifecycle/archive policy tetap open.
- Rollback: baseline dan migration ledger menyatakan schema lokal current. Untuk membatalkan pada database lokal yang masih kosong, setelah identity guard gunakan prosedur recreate database yang ditinjau; jangan drop/reset bila sudah ada data pengguna. Tidak ada perubahan MySQL/production.
- Langkah berikutnya: implementasikan shared deny-by-default permission guard dan hierarchy scope resolver; uji union/dedup/filter intersection, global explicit, disabled ancestry, revoke/reparent. Lanjutkan session/login/logout dan admin API/UI setelah capability matrix jelas. Tetap tahan ETL, role mapping dan aliases sampai crosswalk/owner decisions tersedia.

## 2026-11-26 — Phase 2 shared authorization resolver

- Tindakan: menambahkan resolver context authorization dari hash token session valid dan reusable SQL predicate akses ticket berdasarkan permission, explicit global scope atau union grant hierarkis; dokumentasi Phase 2 diperbarui.
- File berubah: `packages/db/src/authorization.ts`, `packages/db/src/authorization.test.ts`, `packages/db/src/index.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18.7 lokal `dompis_v3`, role `root`; query verifikasi read-only. Test memakai transaksi fixture sintetis dan rollback eksplisit.
- Command tersanitasi: `bun --env-file=.env test packages/db/src/authorization.test.ts`; `bun run typecheck`; `bun run build`; `git diff --check`; aggregate counts atas tickets/users/roles/user_scopes/sessions/sync_revision.
- Hasil aktual: integration test 1 pass, 9 expectations; typecheck lulus; build web/API lulus; diff check lulus; semua fixture rollback, counts tickets/users/roles/user_scopes/sessions tetap 0 dan `sync_revision=1`. Test awal sandbox gagal membuka socket PostgreSQL (`ERR_POSTGRES_CONNECTION_REFUSED`); rerun pada izin jaringan lokal lulus. Build memberi warning lingkungan `NO_COLOR` dan `FORCE_COLOR` bersamaan, tetapi exit code 0.
- Keputusan teknis: query session hanya menerima SHA-256 token hash, session belum revoked/expired, user dan role aktif. Tanpa permission predicate selalu SQL FALSE. Scope memakai EXISTS pada lima tingkat aktif dan grants OR, sehingga overlap tidak menggandakan ticket; caller wajib meng-AND predicate dengan filter lain.
- Kendala/risiko: resolver belum digunakan route API. Permission katalog masih kosong; role mapping dan capability matrix belum disahkan. Session issuance/revocation, login/logout, CSRF/rate limiting, audit dan HTTP permission guard belum ada. `psql` di sandbox ditolak oleh kebijakan socket; pemeriksaan read-only berhasil diulang setelah eskalasi akses.
- Rollback: revert code/docs melalui Git; tidak diperlukan database rollback karena hanya pembacaan dan test fixture yang rollback sendiri.
- Langkah berikutnya: tinjau kebijakan cookie/password/session serta versi Elysia/Bun yang terpasang; implementasikan hanya auth HTTP dasar dengan test penolakan dan tanpa seed role/permission legacy. Kemudian organization/user admin hanya setelah capability matrix dan guard audit disiapkan.

## 2026-11-26 — Phase 2 HTTP authentication and session routes

- Tindakan: memeriksa Security.md dan scope policy; membaca skill Elysia; mengambil dokumentasi Context7 untuk Elysia cookie/app.handle dan Bun Argon2id; menambahkan route factory untuk CSRF, login, logout dan identity; memisahkan query login/session ke DB package; menambahkan integration test dan memperbarui Phase 2/ADR.
- File berubah: `apps/api/src/app.ts`, `apps/api/src/index.ts`, `apps/api/src/auth.ts`, `apps/api/src/auth.test.ts`, `packages/db/src/authentication.ts`, `packages/db/src/index.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18.7 lokal `dompis_v3`; synthetic role/user/session fixtures hanya hidup dalam transaction integration test yang di-rollback. Verifikasi aggregate akhir bersifat read-only.
- Command/SQL tersanitasi: `bun run typecheck`; `bun run build`; `bun --env-file=.env test apps/api/src/auth.test.ts`; `bun --env-file=.env test packages/db/src/authorization.test.ts`; `git diff --check`; count users/roles/sessions.
- Hasil aktual: typecheck seluruh web/API/worker lulus; Svelte diagnostics 0 error/0 warning; build web/API lulus; auth integration test 1 pass/24 expectations; authz test 1 pass/9 expectations; diff check lulus; database akhir users=0, roles=0, sessions=0. Test pertama di sandbox gagal konek TCP loopback; rerun dengan akses jaringan lokal lulus. Test auth yang meliputi 10 Argon2id verification selesai dalam ~1.5 detik.
- Keputusan teknis: `/auth/login` dan `/auth/logout` butuh exact `APP_ORIGIN` serta double-submit CSRF cookie/header; session opaque 32-byte disimpan sebagai SHA-256, cookie host-only Secure HttpOnly SameSite=Lax dengan expiry 8 jam. `/auth/me` memuat status/perms terkini. Throttle terbatas 10 kegagalan per akun/IP per 15 menit di memory; forwarded headers tidak dipercaya dan tidak ada dependency/schema baru. Detail pada ADR-008.
- Kendala/risiko: limiter hilang saat restart dan tidak dibagi lintas replica, jadi deployment multi-instance harus ditahan sampai throttle durable disetujui. `APP_ORIGIN` wajib dikonfigurasi agar login aktif. Protected product-route guards, audit event, organisasi/user administration, permission seed/approval, MFA, password reset dan security review belum selesai. Tidak ada perubahan produksi/upstream/legacy database.
- Rollback: revert file auth/API/DB package dan catatan ADR/Phase-2/Handover; tidak perlu rollback DB karena tidak ada migration atau data commit.
- Langkah berikutnya: buat Elysia guard bersama yang memvalidasi session dan action permission; integrasikan `ticketAccessPredicate` ke seluruh endpoint data setelah route contract ditetapkan. Selanjutnya audit dan user/org management tetap menunggu capability matrix yang owner-approved; jangan seed permission berdasarkan asumsi.

## 2026-11-26 — Phase 2 reusable Elysia permission guard

- Tindakan: mengambil dokumentasi Context7 Elysia 1.4 tentang route guard, macro resolve, status response dan typed context; menambahkan macro `requirePermission` yang memuat session/role/permission terkini, menyediakan `authorization` context pada handler sah, serta menolak sesi dan permission yang tidak valid. Menambahkan `private, no-store` pada response guarded/auth dan memperluas test.
- File berubah: `apps/api/src/auth.ts`, `apps/api/src/permission-guard.ts`, `apps/api/src/auth.test.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18.7 lokal `dompis_v3`; test hanya memakai role/permission/user/session sintetis di dalam transaksi yang di-rollback. Tidak ada migration atau perubahan persistent row.
- Command tersanitasi: `bun run typecheck`; `bun run build`; `bun --env-file=.env test apps/api/src/auth.test.ts`; `git diff --check`.
- Hasil aktual: typecheck seluruh web/API/worker lulus; Svelte diagnostics 0 error/0 warning; build web/API lulus; auth test 1 pass/28 expectations (401 tanpa sesi, 200 izin sah, 403 permission tak diberikan, no-store); fixture transaction rollback. Tidak ada perubahan dependency.
- Keputusan teknis: gunakan Elysia macro per-route, bukan middleware global yang memaksa semua route butuh auth. Macro mengambil hash dari cookie yang terikat schema, memanggil resolver DB setiap request, dan mengembalikan Elysia status response sebelum handler saat gagal. Ia memeriksa action permission; route ticket tetap wajib menggabungkan `ticketAccessPredicate` dengan filter query.
- Kendala/risiko: belum ada route data produk yang memakai macro, jadi authorization belum melindungi business endpoint. Katalog permission kosong; jangan mendefinisikan/seed capability berdasarkan asumsi. Login throttle tetap single-process seperti ADR-008.
- Rollback: revert plugin, export hash helper/test update dan catatan docs via Git; tidak ada DB rollback.
- Langkah berikutnya: gunakan macro pada endpoint data pertama hanya setelah endpoint/DTO/filter contract dan permission code disepakati; tambah scope predicate langsung di SQL. Lanjutkan audit log dan organisasi/user API dengan capability matrix yang disetujui.

## 2026-11-26 — Ticket Management exact incident detail endpoint

- Tindakan: meninjau PRD AC01/F01, Query-Standards, Organization-Scope, Data-Contract, field mapping dan ticket schema; menambahkan `GET /tickets/:incident` menggunakan permission macro dan predicate scope pada SQL yang sama; menguji izin/denial dan bentuk DTO.
- File berubah: `apps/api/src/tickets.ts`, `apps/api/src/app.ts`, `apps/api/src/auth.test.ts`, `packages/db/src/tickets.ts`, `packages/db/src/index.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18.7 lokal `dompis_v3`; synthetic user, permission, hierarchy, scope dan ticket dibuat hanya di transaksi integration test yang di-rollback.
- Command tersanitasi: `bun run typecheck:api`; `bun --env-file=.env test apps/api/src/auth.test.ts`; `bun run typecheck`; `bun run build`; `git diff --check`; read-only aggregate counts pada tickets/users/roles/permissions/user_scopes/sessions.
- Hasil aktual: API dan full typecheck lulus; Svelte diagnostics 0 error/0 warning; build web/API lulus; integration test 1 pass/33 expectations, termasuk incident lowercase normalization, akses workzone yang diberikan, 404 untuk workzone sibling di luar scope, tidak adanya PII/serviceNo/raw detail pada DTO, session/permission guard, dan CSRF/login/logout. `git diff --check` lulus. Counts akhir tickets/users/roles/permissions/user_scopes/sessions semuanya 0. Semua fixture memakai rollback eksplisit.
- Keputusan teknis: exact canonical incident lookup, query SQL AND scope EXISTS, hierarchy label join tanpa grant fan-out, return 404 menyamarkan ketiadaan dan akses luar-scope. DTO tidak mengembalikan customer/service number/summary/raw detail dan tidak menghitung SLA/TTR; field tersimpan hanya diproyeksikan apa adanya. `tickets.read` adalah permission candidate, tidak di-seed permanen dan endpoint fail-closed sampai diberi grant yang sah.
- Kendala/risiko: route detail sudah tersedia tetapi ticket source/sync belum diimplementasikan dan tabel lokal kosong; belum ada UI, list/search, filter, cursor atau audit. Jika permission matrix tidak menyetujui `tickets.read`, kode tersebut harus diganti sebelum permission diberikan. Tidak ada produksi/legacy/upstream write.
- Rollback: revert route, query helper, export/test/docs via Git; tidak ada migration atau persistent data rollback.
- Langkah berikutnya: lanjut Phase 3 sync dengan sanitized fixture dan contract validation; jangan membuat live NOSSA call tanpa budget/credential yang disetujui dan jangan mengasumsikan closed/reopen semantics. Ticket list/search tetap perlu cursor/filter contract dan endpoint detail ini belum menyelesaikan menu Ticket Management.

## 2026-11-26 — Phase 3A migration readiness preflight

- Tindakan: meninjau Implementation Plan, Database-Access, Migration, Migration-Validation, Master-Data-Migration, mapping, dan laporan Phase 0; mengonsolidasikan gate Phase 3A serta kondisi aman untuk mulai ETL.
- File berubah: `docs/Phase-3A-Migration-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses pada pekerjaan ini. Laporan hanya mengutip hasil read-only yang telah tercatat di Phase 0; tidak membaca credential, mengekspor data, atau melakukan DDL/DML.
- SQL/command tersanitasi: tidak ada SQL atau database command dijalankan; `git diff --check` dijalankan setelah pembaruan.
- Hasil aktual: review dokumentasi menghasilkan readiness matrix gate source/snapshot, target PG, actual schema drift, field retention, hierarchy/workzone, user access, fixtures, dan business-derived values. Tidak menjalankan test/typecheck/build karena hanya dokumentasi yang berubah.
- Keputusan teknis: Phase 3A ETL ditandai **not started** sampai snapshot MySQL read-only terdaftar dan pulihannya terverifikasi, field/retention/crosswalk/role decisions tersedia, serta migration fixture suite siap. Jumlah 1.108.814 source rows adalah baseline lama, bukan snapshot manifest atau eligible count. Tidak menambah dependency source driver sebelum jalur akses dan kebutuhan ETL dibuktikan.
- Risiko/blocker: MySQL `dompis_db` sebelumnya teridentifikasi sebagai local container tetapi environment/owner tidak diklasifikasikan dan role `root@%`; target tidak boleh diasumsikan aman sebagai snapshot. PostgreSQL `dompis_v3` adalah candidate schema, bukan disposable restore target; tidak ada least-privilege migration role atau restore rehearsal. Tipe enam kolom drift; 74 Workzone keys/7.171 ticket rows belum dipetakan; PII/archive retention dan per-user scope/role parity belum disetujui.
- Rollback: dokumentasi saja berubah; revert kedua file melalui Git. Tidak ada data/database rollback.
- Langkah berikutnya: minta/siapkan registered read-only snapshot, backup/restore evidence, crosswalk, data retention/field dispositions, dan role/scope approvals. Setelah input tersedia, bangun dry-run ETL + fixture acceptance sebelum write. Jangan loncat Phase 3A atau memanggil NOSSA live tanpa gate.

## 2026-11-26 — Shared incident key normalization primitive

- Tindakan: menambahkan pure shared incident normalizer sebagai persiapan migrasi; mengintegrasikannya pada route detail ticket agar runtime lookup dan ETL memakai canonical business key yang sama.
- File berubah: `packages/contracts/src/incident.ts`, `packages/contracts/src/incident.test.ts`, `packages/contracts/src/index.ts`, `apps/api/src/tickets.ts`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database untuk unit test; API integration test memakai PostgreSQL 18.7 lokal `dompis_v3` dengan seluruh hierarchy/user/permission/ticket fixtures di satu transaction yang di-rollback.
- Command tersanitasi: `bun test packages/contracts/src/incident.test.ts`; `bun run typecheck`; `bun run build`; `bun --env-file=.env test apps/api/src/auth.test.ts`; `git diff --check`.
- Hasil aktual: pure test 2 pass/11 expectations; full typecheck dan build lulus; auth/ticket API integration test 1 pass/33 expectations; integration fixtures rollback. `git diff --check` dijalankan setelah dokumentasi final.
- Keputusan teknis: input harus string; hanya ASCII A–Z/a–z/0–9/underscore/hyphen; trim hanya spasi ASCII di kedua ujung; uppercase; maksimum 100 karakter; tidak melakukan coercion, Unicode folding atau truncation. Invalid values mendapat alasan typed untuk quarantine. Fungsi ini tidak memilih winner untuk incident collision; collision mapping tetap harus snapshot-wide dan owner-dispositioned.
- Risiko/blocker: tidak ada source snapshot atau migration runner; fungsi ini bukan izin untuk import. Sumber MySQL environment/owner, eligibility/retention, actual type drift, crosswalk 74 unmatched Workzone values, user role/scope parity dan restore tetap memblokir ETL.
- Rollback: revert pure helper, export/test/API use dan docs via Git; tidak ada schema atau persistent data change.
- Langkah berikutnya: siapkan snapshot/target registration dan keputusan Phase 3A; sesudah itu buat collision accounting + dry-run manifest dari synthetic fixtures, bukan data aktif yang belum terdaftar.

## 2026-11-26 — SvelteKit local login experience

- Tindakan: mengganti halaman placeholder menjadi halaman masuk DOMPIS berbahasa Indonesia; menambahkan pemeriksaan sesi, alur CSRF/login/logout, pesan gagal generik, states sesi aktif, aksesibilitas dasar dan layout responsif; menambahkan proxy development same-origin untuk endpoint API; mengganti favicon Svelte; melengkapi `APP_ORIGIN` pada contoh konfigurasi dan panduan lokal.
- File berubah: `.gitignore`, `.env.example`, `apps/web/src/routes/+page.svelte`, `apps/web/src/app.html`, `apps/web/src/lib/assets/favicon.svg`, `apps/web/vite.config.ts`, `docs/Getting-Started.md`, `docs/Handover.md`. Konfigurasi lokal `.env` hanya ditambah `APP_ORIGIN` bila belum ada; file ignored dan tidak dicatat ke Git. `.env.example` dikecualikan dari pola ignore agar template tanpa credential dapat dilacak.
- Target database: tidak ada database yang diakses atau diubah. Tidak ada live endpoint atau kredensial upstream digunakan.
- Command tersanitasi: pemeriksaan keberadaan konfigurasi tanpa membaca nilainya; `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil aktual: Svelte diagnostics 0 error/0 warning; typecheck web/API/worker selesai sukses; build web/API sukses; `git diff --check` sukses. Warning build yang terlihat hanya peringatan kombinasi environment `NO_COLOR` dan `FORCE_COLOR`; tidak menggagalkan build.
- Keputusan teknis: panggilan browser memakai relative same-origin URL; Vite proxy ke API lokal menjaga Origin untuk proteksi CSRF dan cookie host-only. Form mengirim password hanya pada POST login, tidak menyimpan atau mencatatnya. Error layanan dan credential tidak menampilkan detail internal. API `/auth/me` hanya dipakai untuk mendeteksi sesi, dan UI tidak mengklaim fitur produk selain empat menu scope.
- Risiko/blocker: belum dilakukan browser E2E atau visual screenshot; build/typecheck bukan bukti alur interaktif end-to-end. Login memerlukan akun lokal yang telah diprovisikan dan API/database aktif; pekerjaan ini tidak membuat akun default. Proxy dev memakai alamat API lokal tetap `127.0.0.1:3000`, sesuai default API saat ini.
- Rollback: revert perubahan pada file di atas; hapus hanya baris `APP_ORIGIN` dari `.env` jika perlu mengembalikan konfigurasi lokal awal. Tidak ada database/data rollback.
- Langkah berikutnya: jalankan kedua proses lokal dan uji halaman/form menggunakan akun sintetis yang diprovisikan melalui jalur aman; lanjutkan menu Ticket Management setelah acceptance contract list/search disepakati. Phase 3A ETL tetap menunggu gate readiness yang tercatat pada laporan migrasi.

## 2026-11-26 — Local login proxy and browser verification

- Tindakan: menindaklanjuti smoke test halaman login; port API default `3000` bentrok dengan listener lokal yang tidak bisa diidentifikasi dari sandbox, sehingga Vite mengembalikan 502. Proxy dev kini memakai `API_PORT` yang sama dengan API (default tetap 3000). Menjalankan API di port 39871 dan Vite di 5173, menguji endpoint via proxy, dan memeriksa render halaman dengan Chrome headless desktop.
- File berubah: `apps/web/vite.config.ts`, `docs/Getting-Started.md`, `docs/Handover.md`.
- Target database: tidak ada database diakses atau diubah. Request hanya ke web/API lokal; tidak memanggil login POST, tidak memerlukan akun, dan tidak menulis data bisnis.
- Command tersanitasi: `API_PORT=39871 bun run dev:api`; `API_PORT=39871 bun run dev:web -- --host 127.0.0.1 --port 5173`; GET `/` melalui Chrome headless; GET `/auth/csrf`; GET `/auth/me`; `bun run typecheck:web`; `bun run build:web`; `git diff --check`.
- Hasil aktual: API start pada `127.0.0.1:39871`; halaman menghasilkan HTTP 200 dan screenshot Chrome menunjukkan form login beserta empat menu; proxy `/auth/csrf` menghasilkan 200 dan cookie CSRF; `/auth/me` menghasilkan 401 untuk anonymous seperti yang diharapkan. Svelte diagnostics 0 error/0 warning; web build sukses. Proses lokal dihentikan setelah uji. Chrome mengeluarkan warning display-link allocator dari lingkungan headless tetapi screenshot tersimpan dan exit code 0.
- Keputusan teknis: proxy development mengambil port dari `process.env.API_PORT`, menjaga alamat default dan mengizinkan port konsisten alternatif bila port 3000 sedang digunakan. Tidak menambah dependency atau mengubah API/runtime production.
- Kendala/risiko: `curl` dari sandbox tidak dapat membuka listener web; pengambilan halaman dilakukan pada izin localhost tereskalasi. Tidak menjalankan login dengan akun pengguna, tidak menguji logout terautentikasi dan belum ada E2E interaksi form; pemeriksaan visual hanya desktop. Port 3000 conflict tidak dihentikan atau diubah.
- Rollback: revert `apps/web/vite.config.ts`, `docs/Getting-Started.md`, dan entri handover ini; tidak ada rollback database atau data.
- Langkah berikutnya: setelah akun sintetis aman tersedia, uji login/logout interaktif dan viewport mobile. Lanjutkan endpoint ticket list hanya setelah filter/date/status contract dan permission code divalidasi; migration ETL tetap menunggu gate Phase 3A.

## 2026-11-26 — Local run instructions correction

- Tindakan: menyelaraskan README dan Getting Started dengan scripts dan proxy yang benar-benar tersedia; memisahkan perintah API/web ke terminal berbeda, menambahkan penanganan port alternatif, mencegah `cp` menimpa `.env` yang sudah ada, serta menjelaskan bahwa login memerlukan user yang diprovisikan.
- File berubah: `README.md`, `docs/Getting-Started.md`, `docs/Handover.md`.
- Database target: tidak ada koneksi atau perubahan database. `.env` tidak dibaca atau diubah.
- Command tersanitasi: peninjauan `package.json`, `.env.example`, dan konfigurasi proxy; `git diff --check`.
- Hasil aktual: dokumentasi menyebut API auth dan detail ticket yang sudah ada serta proxy `/auth`, `/tickets`, `/health`; tidak menjalankan typecheck/build karena hanya dokumentasi berubah. `git diff --check` lulus.
- Keputusan teknis: gunakan `cp -n` agar langkah setup tidak menimpa konfigurasi lokal; dua proses dev dijalankan terpisah; jangan sarankan worker karena upstream worker belum diimplementasikan.
- Risiko/blocker: akun lokal belum disediakan oleh bootstrap/admin UI. Template `.env.example` berisi placeholder database `dompis_dev:5433` sehingga harus disesuaikan bila pengguna memakai database lokal `dompis_v3` di port 5432.
- Rollback: revert pembaruan README, Getting Started, dan entri ini melalui Git; tidak ada rollback runtime/database.
- Langkah berikutnya: siapkan bootstrap akun lokal yang aman setelah jalur provisioning dan permission yang diizinkan ditentukan; terus tahan user management API sampai capability matrix disetujui.

## 2026-11-26 — Proxy decision and README reference correction

- Tindakan: mencatat keputusan development proxy berbasis `API_PORT` sebagai ADR-009; memperbaiki README yang mengarah ke `Phase-0-Discovery.md` yang tidak ada, dengan daftar file laporan Phase 0 aktual.
- File berubah: `README.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada akses database.
- Command tersanitasi: `rg --files docs` dan pencarian referensi nama Phase 0; `git diff --check`.
- Hasil aktual: empat laporan Phase 0 yang ditautkan README tersedia; tidak ada test/build karena dokumentasi saja berubah; diff check lulus.
- Keputusan teknis: ADR-009 merekam konteks port 3000, evidence localhost, dampak, validasi, dan rollback proxy development; tidak mengubah kontrak runtime.
- Risiko/blocker: role/action matrix, lifecycle/closed fixture, data retention, dan source snapshot tetap belum tervalidasi; endpoint/administrasi/migrasi yang bergantung padanya tidak boleh dibuat berdasarkan asumsi.
- Rollback: revert README, Decision Log, dan entri handover ini melalui Git.
- Langkah berikutnya: lanjutkan pada slice yang tidak bergantung pada keputusan tertahan; validasi C0C-01–06 yang relevan sebelum ticket list, user administration, atau migrasi.

## 2026-11-26 — Baseline API response security headers

- Tindakan: menambahkan hook global Elysia sebelum routing untuk memasang `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, dan `Referrer-Policy: no-referrer`; memperbarui kebijakan keamanan dan ADR.
- File berubah: `apps/api/src/app.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada akses database atau perubahan data.
- Command tersanitasi: `bun run typecheck:api`; `git diff --check`.
- Hasil aktual: API TypeScript check lulus; `git diff --check` lulus. Tidak menjalankan HTTP assertion atau test suite pada slice ini.
- Keputusan teknis: gunakan `onRequest` global agar baseline berlaku sebelum routing, termasuk health dan route not-found. HSTS/CSP tidak ditambahkan di API karena TLS dan CSP halaman web harus dikonfigurasi pada deployment layer.
- Risiko/blocker: bukti runtime header belum diverifikasi melalui response HTTP; security headers tidak menggantikan CSP, TLS, authorization atau review deployment.
- Rollback: hapus hook serta pembaruan Security/ADR/Handover; tidak ada rollback database.
- Langkah berikutnya: validasi response headers pada smoke check API saat server lokal tersedia; kemudian lanjutkan kebutuhan yang tidak memerlukan lifecycle/role/business sign-off.

## 2026-11-26 — API security header smoke verification

- Tindakan: menjalankan API lokal pada loopback port alternatif dan memeriksa respons health serta unknown route untuk memastikan hook global mengirim header pada respons sukses dan 404; proses dihentikan setelah pemeriksaan.
- File berubah: `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database query atau perubahan data; `GET /health/live` tidak memerlukan PostgreSQL.
- Command tersanitasi: `API_PORT=39871 bun run dev:api`; GET `/health/live`; GET `/not-a-route`; proses API dihentikan.
- Hasil aktual: health menghasilkan HTTP 200 dan unknown route HTTP 404; kedua respons memuat `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, dan `Referrer-Policy: no-referrer`. Tidak ada test suite atau build dijalankan.
- Keputusan teknis: verifikasi mencakup route terdaftar dan tidak dikenal, sesuai posisi hook sebelum routing.
- Risiko/blocker: security header lain dan production TLS/CSP belum diverifikasi; route data tetap memerlukan auth/scope/business gates masing-masing.
- Rollback: dokumentasi hasil verifikasi dapat dibalik melalui Git; tidak ada runtime/database state tersisa.
- Langkah berikutnya: lanjutkan ke pekerjaan produk berikut yang dapat dilakukan tanpa keputusan owner; ticket list/user administration/migrasi tetap menunggu input kontrak dan akses yang tercatat.

## 2026-11-26 — Generic API errors with request IDs

- Tindakan: menambahkan Elysia `onError` global yang mempertahankan status HTTP, mengembalikan error code generik dan request ID, mengirim `X-Request-ID`, serta membatasi log 5xx ke event/request ID/framework code/error type. Memperbarui kebijakan keamanan dan ADR-011.
- File berubah: `apps/api/src/app.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada koneksi atau perubahan database.
- Command tersanitasi: Context7 lookup resmi Elysia `onError`; `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: API typecheck lulus; API bundle berhasil (`index.js`, 0.96 MB). Smoke check localhost: 404 mengembalikan `{error: not_found, requestId}` dan header `x-request-id`; body login kosong menghasilkan 422 `{error: invalid_request, requestId}`. Kedua respons tetap membawa security headers dasar. API berhenti setelah pemeriksaan; `git diff --check` lulus.
- Keputusan teknis: error status valid 400–599 dipertahankan; response body hanya menggunakan `not_found`, `invalid_request`, atau `internal_error` beserta UUID acak. Internal logs tidak memuat message/stack/SQL/payload. Error bisnis yang dikembalikan eksplisit oleh route tetap memakai kontraknya sendiri.
- Risiko/blocker: unexpected thrown 500 belum disimulasikan melalui runtime; review deployment tetap diperlukan. Error bisnis eksplisit per route bukan diseragamkan oleh hook.
- Rollback: revert hook dan catatan Security/ADR/Handover; tidak ada data rollback.
- Langkah berikutnya: tambahkan synthetic thrown-500 assertion pada test terisolasi saat permintaan test diberi scope; lanjutkan ticket list/user management hanya setelah approval permission dan contract tersedia.

## 2026-11-26 — Request ID on every API response

- Tindakan: menghasilkan UUID request ID di global `onRequest`, menyertakannya pada semua response sebagai `X-Request-ID`, memakai ID yang sama untuk body `onError`, dan menambahkan ID tersebut ke readiness failure log yang sudah disanitasi. Memperbarui Security.md dan ADR-012.
- File berubah: `apps/api/src/app.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; smoke menggunakan health live, route 404, dan payload login kosong yang gagal schema validation sebelum authentication/DB.
- Command tersanitasi: `bun run typecheck:api`; `bun run build:api`; API lokal port 39871; GET `/health/live`, GET `/not-a-route`, POST `/auth/login` dengan body kosong; hentikan proses; `git diff --check`.
- Hasil aktual: typecheck dan build API lulus. Respons 200, 404 dan 422 semuanya membawa `x-request-id`; respons 404/422 memiliki request ID body yang cocok dengan header. Security headers dasar tetap ada. API berhenti setelah smoke.
- Keputusan teknis: ID dibuat server-side dan tidak menerima header request ID dari client; log readiness memakai nilai response header yang sama.
- Risiko/blocker: synthetic thrown 500 belum dijalankan, jadi pemetaan internal-error/log redaction belum teruji lewat HTTP; tidak menjalankan test suite.
- Rollback: revert perubahan app/security/ADR/handover; tidak ada DB atau data rollback.
- Langkah berikutnya: jalankan kontrol internal 500 pada test terisolasi; lanjutkan endpoint produk hanya setelah owner-gated access/business contract siap.

## 2026-11-26 — Show API request reference on login failures

- Tindakan: menghubungkan `X-Request-ID` API ke error generik form login/logout. UI menerima ID hanya jika formatnya UUID, sehingga pengguna dapat mengirim referensi dukungan tanpa menerima detail internal. CSRF endpoint failure membawa ID melalui error bertipe internal UI.
- File berubah: `apps/web/src/routes/+page.svelte`, `docs/Handover.md`.
- Database target: tidak ada akses database atau request API runtime.
- Command tersanitasi: `bun run typecheck:web`; `bun run build:web`; `git diff --check`.
- Hasil aktual: percobaan awal typecheck/build mendeteksi unsupported TypeScript parameter property pada script Svelte; properti diubah menjadi deklarasi eksplisit. Setelah koreksi, Svelte diagnostics 0 error/0 warning dan build web sukses. Diff check lulus.
- Keputusan teknis: hanya kegagalan tak terduga/layanan menampilkan request reference; error credential, CSRF, dan throttle tetap memakai pesan operasional yang sudah ada. ID dirender sebagai text escaped Svelte.
- Risiko/blocker: tidak menjalankan browser interaction test; belum ada akun sintetis untuk menguji tampilan error 5xx secara end-to-end. Error transport sebelum response tidak punya request ID.
- Rollback: revert perubahan helper/penanganan login/logout UI dan entri ini; tidak ada database rollback.
- Langkah berikutnya: uji alur interaktif memakai synthetic account ketika jalur provisioning aman tersedia; lanjutkan endpoint produk setelah permission/business contract disetujui.

## 2026-11-26 — Login service-unavailable reference check

- Tindakan: memeriksa respons login saat DB sengaja tidak dikonfigurasi melalui `createApp().handle`, tanpa membuka listener atau menyambung ke database; mencoba menyiapkan browser E2E dan mendapati API port tidak bisa di-bind di sandbox.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada koneksi database; `DATABASE_URL` kosong hanya untuk proses smoke terisolasi.
- Command tersanitasi: Elysia in-process `POST /auth/login` dengan akun/password sintetis yang tidak pernah dicatat; pemeriksaan `lsof` pada port alternatif; tidak ada login ke akun nyata.
- Hasil aktual: API mengembalikan 503 `authentication_unavailable` dan menyertakan `X-Request-ID`. Browser E2E tidak berjalan: API bind pada 39871, 39872, dan 45731 menghasilkan EADDRINUSE, sedangkan pemeriksaan listener yang diizinkan tidak menemukan proses pada port tersebut. Watcher percobaan dihentikan; tidak ada listener aplikasi yang tersisa.
- Keputusan teknis: pertahankan pesan 503 generik pada API; halaman membaca request ID dari header untuk menampilkan referensi. Tidak memakai test user/database hanya demi UI verification.
- Risiko/blocker: tampilan request ID pada browser belum dikonfirmasi secara interaktif; keterbatasan lokal port/network perlu diselesaikan sebelum UI E2E.
- Rollback: dokumentasi saja berubah; tidak ada database atau persistent application state yang berubah.
- Langkah berikutnya: ulangi UI E2E ketika port lokal dapat di-bind dan akun sintetis aman tersedia; jangan mengubah/mematikan listener yang pemiliknya tidak diketahui.

## 2026-11-26 — Session-check availability feedback

- Tindakan: memperbarui startup session check di halaman login: respons 5xx menampilkan pesan autentikasi belum tersedia dan request reference tervalidasi bila ada; kegagalan transport menampilkan pesan generik sambil tetap mengaktifkan form.
- File berubah: `apps/web/src/routes/+page.svelte`, `docs/Handover.md`.
- Database target: tidak ada database atau API runtime yang diakses pada implementasi ini.
- Command tersanitasi: `bun run typecheck:web`; `bun run build:web`; `git diff --check`.
- Hasil aktual: Svelte diagnostics 0 error/0 warning; web build sukses; diff check lulus. Build memberi warning environment `NO_COLOR`/`FORCE_COLOR` yang tidak memengaruhi exit code.
- Keputusan teknis: hanya 5xx yang menampilkan referensi dukungan; 401 tetap dianggap sesi anonim normal. Gangguan jaringan tetap memberi pesan tanpa ID karena server belum tentu merespons.
- Risiko/blocker: belum ada interaksi browser karena port lokal tidak bisa di-bind; 503 header behavior API sudah terverifikasi in-process, tetapi tampilan pesan belum E2E.
- Rollback: revert perubahan `checkSession` dan entri ini; tidak ada data/database rollback.
- Langkah berikutnya: validasi UI error state saat port lokal tersedia; lanjutkan produk setelah permission, snapshot, dan business contracts owner-gated tersedia.

## 2026-11-26 — Phase 0C/3A input availability refresh

- Tindakan: memeriksa ulang repository untuk fixture NOSSA Closed/reopen, OpenAPI/Swagger, snapshot manifest, crosswalk, dan owner permission matrix sebelum memilih implementasi berikutnya.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada database diakses; pemeriksaan hanya pada file repository.
- Command tersanitasi: `rg --files` dengan pola nama artifact; pencarian blocker `C0C-01–06` pada laporan Phase 0C, Phase 3A, dan Phase 2.
- Hasil aktual: hanya Drizzle metadata snapshot yang ditemukan; tidak ada artifact input baru yang memenuhi owner gates. `docs/Phase-0C-Contract-Access-Discovery.md` dan `docs/Phase-3A-Migration-Readiness.md` tetap mencatat blockers. Tidak menjalankan typecheck/build/test karena tidak ada code change.
- Keputusan teknis: tidak menambahkan endpoint ticket list/report, ETL, permission seed, atau account provisioning berdasarkan tebakan.
- Risiko/blocker: C0C-01 closed/reopen fixture + authoritative OpenAPI; C0C-02 lifecycle/date/time/TTR policy; C0C-03 geography/Workzone crosswalk; C0C-04 role/action/global/activation parity; C0C-05 84-field disposition/PII retention; C0C-06 registered source snapshot/read role masih belum lengkap.
- Rollback: dokumentasi saja berubah; revert entri ini melalui Git.
- Langkah berikutnya: lanjutkan hanya slice teknis yang independen. Untuk membuka data/report/admin implementation, masukkan fixture dan keputusan pemilik ke dokumen Phase 0C/3A; jangan gunakan data produksi/live endpoint sebagai pengganti bukti yang disetujui.

## 2026-11-26 — Mobile login layout overflow correction

- Tindakan: mengambil screenshot halaman login pada viewport 390px dan menemukan konten terpotong di kanan; memeriksa DOM/browser viewport, memperbaiki grid mobile agar track dapat menyusut ke viewport, lalu memeriksa viewport 390px dan 320px serta state API unavailable.
- File berubah: `apps/web/src/routes/+page.svelte`, `docs/Handover.md`.
- Database target: tidak ada database atau akun digunakan. Vite dijalankan tanpa API; request session hanya menghasilkan proxy connection failure dan tidak mencapai DB.
- Command tersanitasi: web dev server lokal port 5173; Chrome/agent-browser viewport 390×844 dan 320×720; evaluasi `clientWidth`, `scrollWidth`, card width, form presence, dan fallback message; `bun run typecheck:web`; `bun run build:web`; `git diff --check`.
- Hasil aktual: sebelum fix screenshot menunjukkan clipping; sesudah fix browser melaporkan `clientWidth=390`, `scrollWidth=390`, form terlihat dan fallback API-unavailable terlihat. Pada 320px, `clientWidth=320`, `scrollWidth=320`, card width=296 dan form terlihat. Typecheck Svelte 0 error/0 warning; build web dan diff check lulus. Build hanya memberi warning environment `NO_COLOR`/`FORCE_COLOR`.
- Keputusan teknis: breakpoint mobile memakai `grid-template-columns: minmax(0, 1fr)` dan memberi `min-width: 0` pada panel/isi grid untuk mencegah intrinsic min-content memaksa overflow.
- Risiko/blocker: API tidak dijalankan sehingga autentikasi/ref request ID tidak diuji end-to-end; layar hanya diuji pada viewport 320/390, bukan tablet/desktop dalam sesi ini. Perintah penutupan sesi agent-browser tidak selesai dalam timeout dan wrapper dihentikan; web dev server telah dihentikan.
- Rollback: revert CSS mobile dan entri handover; tidak ada database/data rollback.
- Langkah berikutnya: cek sesi browser terisolasi bila proses masih hidup, lalu lakukan UI E2E ketika API port dapat dijalankan; lanjutkan feature ticket setelah data/permission gates terpenuhi.

## 2026-11-26 — Synthetic API internal-error sanitization check

- Tindakan: menutup blocker 500 dari ADR-011 dengan membuat API Elysia in-process, mengonfigurasi PostgreSQL ke loopback port 1 yang tidak aktif, lalu mengirim POST login sintetis dengan Origin dan CSRF yang valid. Tidak ada HTTP listener.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada server/database yang tersambung; DSN sintetis menunjuk `127.0.0.1:1/dompis_error_smoke`, koneksi gagal sebelum query data atau autentikasi; client ditutup eksplisit.
- Command tersanitasi: `DATABASE_URL` loopback port 1; `APP_ORIGIN` localhost; Elysia `app.handle` GET `/auth/csrf`, POST `/auth/login` dengan user/password sintetis; `closeDatabase()`; `git diff --check`. Invocation pertama dari root gagal hanya karena workspace import `@dompis/db` tidak resolve dari root eval; tidak memulai koneksi atau mengubah data. Rerun dari `apps/api` berhasil.
- Hasil aktual: API mengembalikan HTTP 500 dengan body tepat berisi `error=internal_error` dan `requestId`; `X-Request-ID` ada dan cocok dengan body. Output server hanya memuat event, UUID, `errorCode=UNKNOWN`, dan `errorType=Error`; tidak ada message, stack, SQL, payload, atau credential.
- Keputusan teknis: error sanitizer mengatasi unexpected DB connection failure sesuai status 500 dan tetap memberikan correlation ID; no code change diperlukan.
- Risiko/blocker: satu synthetic connection error diuji; ini bukan exhaustive exception matrix atau test suite. Login interaktif/browser masih belum diverifikasi dengan user account.
- Rollback: dokumentasi saja berubah; tidak ada data/db rollback.
- Langkah berikutnya: gunakan hasil ini untuk menutup item internal 500 sanitization; lanjutkan fitur produk yang tidak bergantung pada owner-gated contracts, atau tunggu fixtures/decisions untuk ticket/report/admin/migration.

## 2026-11-26 — Login password visibility control

- Tindakan: menambahkan kontrol tampil/sembunyikan password pada form login, dengan password tersembunyi secara default, label aksesibel dan target sentuh minimum 44px. Nilai kontrol direset setelah login berhasil atau logout.
- File berubah: `apps/web/src/routes/+page.svelte`, `docs/Handover.md`.
- Database target: tidak ada database atau API runtime yang diakses.
- Command tersanitasi: `bun run typecheck:web`; `bun run build:web`; `git diff --check`.
- Hasil aktual: Svelte diagnostics 0 error/0 warning; web production build sukses; `git diff --check` lulus. Build mencetak warning environment `NO_COLOR`/`FORCE_COLOR` yang tidak memengaruhi hasil.
- Keputusan teknis: kontrol memakai button native dengan `aria-controls`, `aria-pressed` dan nama aksesibel dinamis; aksi dinonaktifkan selama session check atau submit agar tidak mengubah field ketika auth berlangsung.
- Risiko/blocker: interaksi show/hide belum diverifikasi di browser pada slice ini; tidak ada perubahan auth atau data.
- Rollback: revert markup/state/CSS kontrol password dan entri handover ini; tidak ada database rollback.
- Langkah berikutnya: validasi interaksi keyboard/touch pada browser saat sesi UI berikutnya tersedia; lanjutkan hanya pekerjaan produk yang tidak membutuhkan owner-gated business/data contract.

## 2026-11-26 — Password visibility browser QA attempt

- Tindakan: mencoba validasi browser lokal untuk kontrol tampil/sembunyikan password. `agent-browser` tidak tersedia (`command not found`); web dev server Vite berhasil berjalan sementara di `127.0.0.1:8765`, tetapi Chrome headless berhenti dengan exit code 134 sebelum screenshot/interaksi. Server Vite kemudian dihentikan.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada database atau API yang diakses; tidak ada kredensial yang dikirim.
- Command tersanitasi: `agent-browser skills get core` (tidak tersedia); `bun run dev:web -- --host 127.0.0.1 --port 8765` (server ready lalu dihentikan); Chrome headless lokal ke halaman login (exit 134); `git diff --check`.
- Hasil aktual: browser QA tidak menghasilkan screenshot atau interaksi; typecheck/build sebelumnya pada perubahan kontrol tetap lulus. Tidak ada file aplikasi atau data yang berubah dari percobaan QA.
- Keputusan teknis: tidak menambah dependency browser baru hanya untuk satu pemeriksaan; status interaksi keyboard/touch tetap belum tervalidasi.
- Risiko/blocker: browser automation executable tidak terpasang dan Chrome headless crash pada environment ini; kontrol tetap memerlukan pemeriksaan interaktif di sesi browser yang berfungsi.
- Rollback: entri dokumentasi ini dapat direvert; tidak ada perubahan database. Dev server sudah dihentikan.
- Langkah berikutnya: lanjutkan browser QA saat `agent-browser` atau Chrome headless berjalan normal; jangan menyatakan interaksi sudah teruji sebelum itu.

## 2026-11-26 — Login throttle Retry-After correction

- Tindakan: mengoreksi header `Retry-After` agar dihitung dari waktu reset bucket akun/IP yang benar-benar memblokir; pada kapasitas limiter penuh, interval juga memperhitungkan bucket pertama yang kedaluwarsa.
- File berubah: `apps/api/src/auth.ts`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah.
- Command tersanitasi: `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak menjalankan test suite atau runtime request pada slice ini.
- Keputusan teknis: kebijakan ambang 10 kegagalan/15 menit tetap; hanya akurasi waktu tunggu 429 yang berubah. Nilai minimum tetap 1 detik dan detail bucket tidak diekspos.
- Risiko/blocker: perubahan belum diverifikasi lewat test/runtime; limiter tetap in-memory per proses dan reset saat restart sesuai ADR-008.
- Rollback: kembalikan limiter ke boolean `blocked` dan header tetap 900 detik, lalu hapus ADR-013/entri handover ini; tidak ada rollback database.
- Langkah berikutnya: validasi kasus bucket dengan sisa waktu parsial serta limiter penuh pada sesi pengujian terotorisasi; pertahankan blocker Phase 0C pada endpoint/report/migration yang memerlukan keputusan owner.

## 2026-11-26 — CSRF malformed-token validation

- Tindakan: memperketat validasi cookie/header CSRF sebelum constant-time comparison ke alfabet base64url exact 43 karakter, sesuai format output `randomBytes(32).toString('base64url')`.
- File berubah: `apps/api/src/auth.ts`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak menjalankan runtime request atau test suite pada slice ini.
- Keputusan teknis: token malformed ditolak sebagai CSRF invalid sebelum `timingSafeEqual`, mencegah input Unicode dengan panjang byte berbeda memicu exception/500. Token valid tidak berubah.
- Risiko/blocker: perilaku 403 untuk input malformed belum diverifikasi lewat runtime/test; scope bisnis Phase 0C tetap terbuka.
- Rollback: kembalikan pemeriksaan panjang saja dan hapus ADR-014/entri ini; tidak ada rollback database.
- Langkah berikutnya: lanjutkan slice hardening independen; jalankan pengujian auth terisolasi saat diizinkan dan tersedia target DB sintetis/disposable.

## 2026-11-26 — Password verifier error propagation

- Tindakan: menghapus catch yang menyamarkan exception `Bun.password.verify` sebagai kegagalan kredensial biasa. Hasil `false` tetap menjadi 401 generik; exception tak terduga masuk ke sanitizer global sebagai 500 generik dengan request ID.
- File berubah: `apps/api/src/auth.ts`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak menjalankan runtime request atau test suite pada slice ini.
- Keputusan teknis: mempertahankan pemisahan antara password salah normal dan kegagalan verifier internal tanpa mencatat detail exception, hash, atau input.
- Risiko/blocker: jalur verifier exception belum diverifikasi lewat runtime/test; sanitasi 500 sudah pernah diuji untuk kegagalan koneksi DB, bukan specifically exception verifier.
- Rollback: pulihkan catch yang mengubah seluruh exception menjadi `false`, lalu hapus ADR-015/entri ini; tidak ada rollback database.
- Langkah berikutnya: validasi jalur verifier rusak menggunakan fixture terisolasi saat pengujian diizinkan; kontrak business Phase 0C tetap memblokir endpoint produk/laporan dan migrasi.

## 2026-11-26 — Session cookie logout attribute parity

- Tindakan: mengganti `.remove()` generik saat logout dengan cookie kedaluwarsa yang eksplisit memakai atribut yang sama seperti saat login: `Path=/`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Max-Age=0`, dan value kosong.
- File berubah: `apps/api/src/auth.ts`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah; pencabutan sesi tetap memakai query DB yang sudah ada tanpa dijalankan pada pekerjaan ini.
- Command tersanitasi: Context7 lookup Elysia `Cookie.remove()`; inspeksi implementasi Elysia lokal 1.4.32; `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: implementasi terpasang Elysia menunjukkan `remove()` menetapkan value kosong/expiry/maxAge, tetapi tidak memasukkan atribut cookie; typecheck API dan build API lulus; diff check lulus. Tidak melakukan request runtime atau test suite.
- Keputusan teknis: atribut logout dibuat sama dengan cookie sesi `__Host-` saat login agar penghapusan menunjuk cookie host/path yang tepat.
- Risiko/blocker: header `Set-Cookie` aktual belum diperiksa lewat runtime/browser; logout E2E sebelumnya menguji revokasi DB, bukan penerimaan penghapusan cookie browser.
- Rollback: kembalikan pemanggilan `.remove()` dan hapus ADR-016/entri ini; tidak ada rollback database.
- Langkah berikutnya: cek header logout dalam runtime auth QA ketika target sintetis dan pemeriksaan browser tersedia; business contracts Phase 0C tetap menjadi gate bagi endpoint/report/migration.

## 2026-11-26 — Shared session token format guard

- Tindakan: menambahkan type guard base64url 43 karakter yang dipakai konsisten oleh `/auth/me`, logout, dan permission guard sebelum hash atau akses database sesi.
- File berubah: `apps/api/src/auth.ts`, `apps/api/src/permission-guard.ts`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: inspeksi source Elysia/route guard; `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak menjalankan runtime request atau test suite.
- Keputusan teknis: format pemeriksaan mengikuti output token terbitan `randomBytes(32).toString('base64url')`; token malformed ditolak sebelum query atau revocation.
- Risiko/blocker: perilaku 401/no-DB untuk malformed cookie belum diuji lewat runtime; tidak mengubah sesi valid atau akses bisnis.
- Rollback: hapus type guard bersama lalu kembalikan pemeriksaan lokal sebelumnya; tidak ada rollback database.
- Langkah berikutnya: validasi kasus sesi malformed pada fixture auth terisolasi ketika test/DB target QA tersedia; endpoint produk dan migrasi tetap menunggu kontrak Phase 0C.

## 2026-11-26 — Authentication origin readiness validation

- Tindakan: memvalidasi `APP_ORIGIN` sebagai exact HTTP(S) origin sebelum memasangnya pada auth routes; readiness kini memeriksa konfigurasi tersebut setelah konektivitas database dan mengembalikan alasan `auth_origin_not_configured` atau `auth_origin_invalid` tanpa memuat nilai konfigurasi.
- File berubah: `apps/api/src/app.ts`, `packages/contracts/src/index.ts`, `docs/Getting-Started.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil aktual: `bun run typecheck` lulus (Svelte 0 error/0 warning; API dan worker TypeScript lulus); `bun run build` lulus untuk web static dan API bundle; `git diff --check` lulus. Build web hanya mencetak warning environment `NO_COLOR`/`FORCE_COLOR`. Tidak ada runtime health request atau test suite.
- Keputusan teknis: konfigurasi valid harus persis `URL.origin` dengan protocol HTTP(S), tanpa path/query/trailing slash. HTTP lokal tetap diterima sesuai Getting Started; kebijakan TLS deployment tidak berubah.
- Risiko/blocker: alasan readiness baru belum diverifikasi melalui runtime probe; probe yang menganggap database saja sebagai readiness perlu disesuaikan. Tidak mengubah authorization atau data bisnis.
- Rollback: kembalikan pass-through `Bun.env.APP_ORIGIN`, hapus pemeriksaan readiness, union reason baru, dan catatan ADR/handover; tidak ada rollback database.
- Langkah berikutnya: pastikan typecheck/build selesai dan periksa diff; validasi readiness dengan env sintetis saat pemeriksaan runtime diizinkan.

## 2026-11-26 — API request body size cap

- Tindakan: membatasi body request API Bun/Elysia ke 16 KiB sebelum parsing/validasi route; batas default Elysia yang terdokumentasi adalah 128 MiB. API saat ini hanya menerima JSON auth kecil dengan batas field eksplisit; ingest berada di worker.
- File berubah: `apps/api/src/app.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: Context7 lookup Elysia serve options dan Bun `maxRequestBodySize`; `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil aktual: `bun run typecheck` lulus (Svelte 0 error/0 warning; API dan worker TypeScript lulus); `bun run build` lulus untuk web static dan API bundle; `git diff --check` lulus. Build web mencetak warning environment `NO_COLOR`/`FORCE_COLOR`. Tidak mengirim oversized runtime request dan tidak menjalankan test suite.
- Keputusan teknis: konfigurasi server memakai 16 KiB berdasarkan ukuran maksimum body login saat ini (username 160, password 1.024 karakter) dengan ruang untuk JSON escaping/UTF-8; endpoint masa depan yang butuh body lebih besar harus meninjau ulang kontrak dan limit.
- Risiko/blocker: perilaku rejection body oversized belum diverifikasi lewat runtime; framework adapter lain selain Bun tidak menjadi target runtime aplikasi.
- Rollback: hapus setting body limit dan catatan ADR-019/Security/Handover; tidak ada rollback database.
- Langkah berikutnya: pertahankan cap selama API hanya menerima body kecil; evaluasi payload maksimum sebelum menambah route mutasi/unggah.

## 2026-11-26 — Owner contract artifact checkpoint

- Tindakan: memeriksa repository untuk fixture NOSSA Closed/reopen, OpenAPI/Swagger aktual, crosswalk Workzone/Area, permission matrix, keputusan retensi, dan snapshot/manifest MySQL sebelum memilih pekerjaan ticket, reporting, atau ETL berikutnya.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada database yang diakses; pemeriksaan hanya pada nama file dan dokumen lokal.
- Command tersanitasi: `rg --files` dengan pola fixture/OpenAPI/Swagger/crosswalk/permission/retention/snapshot/manifest; baca status C0C-01–06 di `docs/Phase-0C-Contract-Access-Discovery.md` dan required inputs di `docs/Phase-3A-Migration-Readiness.md`; `git diff --check`.
- Hasil aktual: tidak ditemukan artifact baru selain metadata snapshot Drizzle. C0C-01–05 tetap belum terpenuhi; C0C-06 hanya menyediakan PostgreSQL lokal dan masih kekurangan MySQL source owner/environment, consistent snapshot, dan read-role registration. Tidak ada typecheck/build/test karena tidak ada perubahan kode.
- Keputusan teknis: tidak mengimplementasikan ticket list/report/admin grants/ETL dan tidak melakukan live endpoint/database source access tanpa evidence/registration yang disebutkan.
- Risiko/blocker: kontrak lifecycle/KPI/TTR, akses user, geography, 84-field retention, dan identitas snapshot sumber tetap menghalangi implementasi yang bergantung padanya.
- Rollback: dokumentasi saja berubah; revert entri ini melalui Git.
- Langkah berikutnya: lanjutkan hardening/scaffold yang independen; untuk membuka produk/ETL, sediakan artifact dan persetujuan yang tercantum pada C0C-01–06 dan Phase 3A readiness.

## 2026-11-26 — Runtime dependency boundary audit

- Tindakan: memeriksa source dan package manifest runtime terhadap larangan dependency MySQL, Redis, piloting ticket, permanent `ticket_raw`, dan projection worker terpisah.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada database diakses.
- Command tersanitasi: `rg` untuk pola larangan di `apps/` dan `packages/`; baca package manifests root/API/worker/DB; `git diff --check`.
- Hasil aktual: tidak ada referensi MySQL/Redis/piloting/`ticket_raw`/projection worker pada runtime source; manifest API hanya memiliki workspace contracts/DB dan Elysia, DB hanya Drizzle, worker belum memiliki dependency pihak ketiga. Pencarian NOSSA hanya menemukan nama endpoint yang diwajibkan dan enum/provenance schema. Tidak menjalankan typecheck/build/test karena tidak ada perubahan kode.
- Keputusan teknis: tidak mengubah source atau dependency; architecture boundary yang diperiksa saat ini konsisten dengan larangan runtime.
- Risiko/blocker: worker/sync belum diimplementasikan; pencarian statis tidak membuktikan perilaku runtime selain source dan manifest yang diperiksa.
- Rollback: dokumentasi saja berubah; revert entri ini melalui Git.
- Langkah berikutnya: lanjutkan foundation/auth independen; mulai adapter hanya setelah fixture/kontrak upstream dan gate Phase 0C/3B tersedia.

## 2026-11-26 — Concurrent login throttle reservation

- Tindakan: menambahkan reservation account/IP secara sinkron sebelum query identity dan Argon2id; limiter sekarang menghitung `failedAttempts + inFlight`, lalu menyelesaikan reservation sebagai gagal, sukses, atau dilepas saat exception.
- File berubah: `apps/api/src/auth.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah.
- Command tersanitasi: `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak menjalankan test suite atau concurrent runtime request.
- Keputusan teknis: ambang 10/15 menit tetap; sukses membersihkan kegagalan account tetapi mempertahankan kegagalan IP; exception melepas reservation tanpa dihitung sebagai kredensial salah. Untuk blokir yang hanya disebabkan request in-flight, `Retry-After` minimum satu detik.
- Risiko/blocker: race paralel belum diverifikasi lewat runtime/test; limiter tetap in-memory dan per proses.
- Rollback: pulihkan implementasi limiter lama dan hapus ADR-020/entri ini; tidak ada rollback database.
- Langkah berikutnya: uji tekanan paralel pada target auth sintetis saat verifikasi diizinkan; lanjutkan produk hanya setelah kontrak scope, ticket, dan permission tervalidasi.

## 2026-11-26 — Logout unavailable-database response

- Tindakan: membuat `/auth/logout` mengembalikan HTTP 503 `authentication_unavailable` bila session database tidak dikonfigurasi, alih-alih menghapus cookie dan menyatakan `signed_out` tanpa revocation. Menambahkan response schema 503.
- File berubah: `apps/api/src/auth.ts`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak menjalankan runtime request atau test suite.
- Keputusan teknis: 200 `signed_out` hanya diberikan jika session storage tersedia dan revocation query yang diperlukan selesai. Kegagalan query tetap memakai error handler generik.
- Risiko/blocker: jalur tanpa database belum diverifikasi lewat runtime; UI yang menerima 503 mempertahankan state signed-in dan memberi pesan retry.
- Rollback: hapus guard awal database dan schema 503, lalu pulihkan revocation bersyarat lama; tidak ada rollback database.
- Langkah berikutnya: verifikasi kontrak 503 dengan request sintetis saat runtime QA tersedia; lanjutkan feature produk yang memerlukan owner contracts hanya setelah gate dibuka.

## 2026-11-26 — Ticket detail authorization response schema

- Tindakan: menyelaraskan response schema `GET /tickets/:incident` dengan status yang dikeluarkan `requirePermission`: 401 `unauthenticated`, 403 `forbidden`, serta 503 `authorization_unavailable`; schema tetap menerima 404 dan 503 `ticket_data_unavailable` dari handler ticket.
- File berubah: `apps/api/src/tickets.ts`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: perbandingan source route/guard; `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak menjalankan HTTP request atau test suite.
- Keputusan teknis: hanya kontrak response yang diselaraskan; permission `tickets.read` tetap tidak di-seed dan endpoint tetap deny-by-default.
- Risiko/blocker: status/response guard belum diverifikasi di runtime karena endpoint belum memiliki fixture auth disposable pada slice ini.
- Rollback: pulihkan response schema sebelumnya dan hapus ADR-022/entri handover; tidak ada rollback database.
- Langkah berikutnya: validasi route dengan fixture otorisasi sintetis jika test/QA diizinkan; ticket list/report tetap menunggu kontrak lifecycle, permission, scope, serta KPI.

## 2026-11-26 — Generic API error response schemas

- Tindakan: menambahkan response schema generik 400/422 `invalid_request` + `requestId` dan 500 `internal_error` + `requestId` pada route auth/ticket yang memiliki parsing/validasi atau operasi async; route CSRF juga mendeklarasikan 422/500.
- File berubah: `apps/api/src/auth.ts`, `apps/api/src/tickets.ts`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: perbandingan `apps/api/src/app.ts` error handler dengan schema route; `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak menjalankan request error runtime atau test suite.
- Keputusan teknis: status 400 mengikuti `ParseError` Elysia 1.4.32 lokal, 422 mengikuti validation handler, dan 500 mengikuti error handler global; skema hanya mendokumentasikan response yang ada.
- Risiko/blocker: kesesuaian OpenAPI/runtime aktual belum diperiksa melalui HTTP; response validators Elysia sudah lolos typecheck/build.
- Rollback: hapus schema 422/500 dan konstanta lokal di auth/ticket; tidak ada rollback database.
- Langkah berikutnya: lanjutkan audit response schema terhadap handler global; jalankan error matrix sintetis saat runtime verification tersedia.

## 2026-11-26 — Readiness response no-store

- Tindakan: menetapkan `Cache-Control: no-store` pada setiap `/health/ready` response agar perubahan kondisi DB atau `APP_ORIGIN` tidak tertutup cache lama.
- File berubah: `apps/api/src/app.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: review readiness handler; `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak memanggil health endpoint runtime atau menjalankan test suite.
- Keputusan teknis: header diterapkan sebelum seluruh branch return, mencakup HTTP 200 dan semua HTTP 503 readiness state.
- Risiko/blocker: header aktual belum diperiksa melalui HTTP/proxy; kebijakan cache ditinjau dari source dan type/build.
- Rollback: hapus assignment cache-control readiness dan entri ADR/Security/Handover; tidak ada rollback database.
- Langkah berikutnya: lanjutkan API hardening independen; kontrak data bisnis tetap menahan route ticket list/report dan ETL.

## 2026-11-26 — Global API error no-store

- Tindakan: menambahkan `Cache-Control: no-store` pada global `onError`, sehingga error parse/validasi sebelum route handler dan exception 4xx/5xx tidak disimpan downstream.
- File berubah: `apps/api/src/app.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: review global Elysia `onError`; `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak mengirim HTTP error request atau menjalankan test suite.
- Keputusan teknis: no-store diterapkan hanya pada response error global; successful API responses tidak berubah.
- Risiko/blocker: header pada error parse/validation belum diperiksa lewat HTTP runtime; perilakunya diverifikasi dari hook source dan type/build.
- Rollback: hapus cache header pada onError dan entri ADR-025/Security/Handover; tidak ada rollback database.
- Langkah berikutnya: validasi error header dengan request malformed pada API runtime QA; lanjutkan hanya pekerjaan produk di luar gate bisnis yang belum disetujui.

## 2026-11-26 — API log error type normalization

- Tindakan: mengganti logging `error.name` bebas pada API error/readiness failure menjadi label built-in yang terbatas (`TypeError`, `RangeError`, `SyntaxError`, `Error`, `unknown`); request ID dan Elysia error code tetap dipakai.
- File berubah: `apps/api/src/app.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: review jalur `console.error` di app; `bun run typecheck:api`; `bun run build:api`; `git diff --check`.
- Hasil aktual: typecheck API dan build API lulus; diff check lulus. Tidak memicu runtime error atau menjalankan test suite.
- Keputusan teknis: log memakai label kelas stabil, bukan nama error yang dapat diubah; tidak mencatat message, stack, query, atau payload.
- Risiko/blocker: log output aktual untuk tiap label belum diamati melalui runtime QA; SQL/database failure class yang bukan built-in dinormalisasi sebagai `Error`.
- Rollback: kembalikan `error.name` pada dua lokasi logging dan hapus ADR-026/Security/Handover; tidak ada rollback database.
- Langkah berikutnya: lakukan smoke check sanitasi log dengan error sintetis saat runtime QA tersedia; error detail produk tetap harus melalui handler global.

## 2026-11-26 — Legacy role vocabulary and login readiness boundary

- Tindakan: melakukan audit statis read-only pada helper role, skema Prisma, migrasi role 5/6 dan sebagian pemeriksaan role pada service user di checkout `dompis_v2`; mencatat role keys/ID serta batas bukti. Memperbarui status Phase 2 agar kesiapan kode login dibedakan dari kesiapan akun nyata.
- File berubah: `docs/Legacy-Role-Discovery.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah. Tidak membaca credential/configuration files.
- Command tersanitasi: `rg --files` terbatas ke nama file auth/user/role; `rg -n` pada helper/service/schema source; `sed` pada skema role, helper, dan dokumen Phase 2. Legacy checkout dibaca saja.
- Hasil aktual: source mendokumentasikan ID/key 1 `superadmin`, 2 `admin`, 3 `helpdesk`, 4 `teknisi`, 5 `senior_leader`, dan 6 `admin_branch`; migration history menunjukkan `general_manager` diubah menjadi `senior_leader`. Tidak ada verifikasi live terhadap row role/user atau matriks hak efektif. Tidak menjalankan typecheck/build/test karena perubahan dokumentasi saja.
- Keputusan teknis: tidak menyalin role, permission, user, atau ID ke v3. Login/session code ada, tetapi tidak ada akun yang bisa dipakai karena v3 belum memiliki role/permission/user dan jalur provisioning belum dibangun/disahkan. Tidak membuat default administrator.
- Kendala/risiko: akses login nyata tetap tertahan oleh persetujuan owner atas role/action/global-scope/account-activation mapping dan prosedur provisioning/recovery; inspeksi source tidak mengungkap seluruh hak efektif atau keadaan database legacy aktif.
- Rollback: perubahan dokumentasi saja; revert ketiga file yang disebut di atas untuk menghapus hasil audit ini. Tidak ada rollback database.
- Langkah berikutnya: validasi matriks role dan proses provisioning akun pertama; setelah itu selesaikan endpoint/UI administrasi akun dengan audit dan scope guard, lalu verifikasi login end-to-end menggunakan akun sintetis/terotorisasi.

## 2026-11-26 — Owner-approved target role names

- Tindakan: memperbarui dokumentasi role target sesuai keputusan pemilik: `admin` menjadi `team_leader`, `admin_branch` menjadi `officer`; `superadmin`, `helpdesk`, `teknisi`, dan `senior_leader` tetap. Riwayat role source legacy dipertahankan sebagai evidence dan ditautkan ke nama target.
- File berubah: `docs/Database.md`, `docs/schema-proposed.sql`, `docs/PRD.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Legacy-Role-Discovery.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah; tidak ada migration atau runtime role seed.
- Command tersanitasi: `rg -n -i` atas dokumentasi untuk seluruh nama/alias role; `git diff --check`.
- Hasil aktual: dokumentasi target dan candidate role check kini memakai enam nama yang disetujui. Role lama hanya disebut dalam konteks source/history atau sebagai nama yang diganti. `git diff --check` lulus; typecheck/build/test tidak dijalankan karena perubahan dokumentasi saja.
- Keputusan teknis: persetujuan mencakup nama role saja. Legacy ID, capability, scope/global access, account activation, serta hak efektif tidak diwariskan otomatis. `teknisi` tetap nama role; assignment teknisi tetap di luar scope produk.
- Kendala/risiko: migration/schema runtime v3 menggunakan relasi `roles` generik sehingga belum ada enum runtime yang perlu diganti; permission matrix dan jalur provisioning akun masih menunggu validasi. Schema SQL candidate disesuaikan, bukan diaplikasikan ke database.
- Rollback: revert hanya perubahan dokumentasi pada file yang disebut di atas; tidak ada rollback database.
- Langkah berikutnya: validasi capability matrix dan proses provisioning akun awal; setelah disetujui, implementasikan role catalog/grants tanpa mengubah nama atau memberi hak tambahan di luar keputusan.

## 2026-11-26 — Seed owner-approved role catalog

- Tindakan: menambahkan migration Drizzle idempoten yang memasukkan enam code/display name role target dengan `ON CONFLICT (code) DO NOTHING`; menerapkan migration ke database development lokal.
- File berubah: `packages/db/drizzle/0002_seed_owner_approved_role_catalog.sql`, `packages/db/drizzle/meta/_journal.json`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18.7 lokal Homebrew `dompis_v3`; current role `pakbreng`; target URI dicek secara tersanitasi sebagai `127.0.0.1:5432/dompis_v3`. Bukan production.
- Command/SQL tersanitasi: periksa URI target tanpa menampilkan credential; SELECT identity dan counts sebelum write; `bun run db:migrate`; SELECT enam role catalog dan counts sesudah write. Percobaan pertama dari sandbox gagal koneksi sebelum DB tersentuh; rerun pada izin akses lokal berhasil.
- Hasil aktual: sebelum migration `roles=0`, `permissions=0`, `role_permissions=0`, `users=0`; sesudahnya enam role aktif dengan code `superadmin`, `team_leader`, `helpdesk`, `teknisi`, `senior_leader`, `officer`; tabel permission/grant/user tetap 0; Drizzle migration ledger berisi 3 entri. `git diff --check` lulus. Tidak menjalankan typecheck, build, atau test karena perubahan SQL/data katalog dan dokumentasi saja.
- Keputusan teknis: role rows tidak membawa capability; tidak ada permission, user, password, atau scope yang dibuat. Conflict berdasarkan unique `code` tidak mengubah row existing. Login tetap tidak dapat dipakai tanpa user account dan kebijakan provisioning.
- Kendala/risiko: `teknisi` terdaftar hanya sebagai nama role; assignment teknisi tetap di luar scope. Akun login nyata masih tertahan oleh capability matrix, role/scope parity, dan prosedur provisioning awal.
- Rollback: pada database disposable, hapus hanya keenam code setelah memastikan tidak ada referensi di `users`/`role_permissions`, lalu hapus migration ledger entry hanya bila rollback migration disengaja dan tercatat. Tidak melakukan rollback pada database production tanpa runbook/backup.
- Langkah berikutnya: minta persetujuan capability matrix dan alur pembuatan akun pertama; sesudah disahkan, buat akun melalui endpoint/admin flow ber-audit dengan password hashing dan scope terverifikasi, lalu lakukan end-to-end login QA.

## 2026-11-26 — Guarded local first-user bootstrap

- Tindakan: menambahkan perintah satu kali `bun run auth:bootstrap` untuk membuat akun pertama di database development lokal. Perintah memeriksa target loopback PG18 `dompis_v3`, menolak bila user/permission/role grant/bootstrap audit sudah ada, meminta salah satu role eksplisit, menyembunyikan password, memakai Argon2id, dan menulis user + audit event dalam satu transaksi. Akun tidak memperoleh scope, global access, atau permission.
- File berubah: `scripts/bootstrap-first-user.ts`, `package.json`, `docs/Getting-Started.md`, `docs/Security.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada koneksi atau perubahan database dalam pekerjaan ini. Command hanya typechecked dan belum dijalankan; tidak ada user/password dibuat.
- Command tersanitasi: Context7 lookup Bun SQL `begin`/parameterized templates dan Drizzle 0.45.4; `bunx tsc --noEmit --strict --target ESNext --module Preserve --moduleResolution bundler --types bun --skipLibCheck scripts/bootstrap-first-user.ts`; `bun build scripts/bootstrap-first-user.ts --target bun`; `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil aktual: strict TypeScript check script lulus setelah memberi tipe eksplisit untuk hasil query; bundle CLI berhasil. Workspace typecheck lulus (Svelte 0 error/0 warning; API dan worker TS lulus); workspace build web/API lulus; diff check lulus. Build web mencetak warning `NO_COLOR` dan `FORCE_COLOR` bersamaan. Percobaan typecheck script pertama gagal karena implicit-any dari Bun SQL default type, diperbaiki dengan tipe row yang sempit. Tidak menjalankan `auth:bootstrap`; tidak menjalankan test suite.
- Keputusan teknis: bootstrap hanya membuat identity zero-capability untuk membuka QA login lokal. Role `superadmin` pun tidak mendapat permission/global access otomatis. ID user dibuat oleh native `uuidv7()` default; audit menyimpan role code dan request ID tanpa password/hash/username.
- Risiko/kendala: terminal hidden-input dan transaksi belum diuji secara interaktif/runtime; konfigurasi `APP_ORIGIN` dan proxy browser tetap harus berjalan untuk login. User pertama yang dibuat tidak dapat membaca product data sampai capability/scope grants disetujui dan diberikan lewat proses ber-audit.
- Rollback: hapus command package, script dan perubahan dokumentasi; tidak ada perubahan DB. Jika operator menjalankan bootstrap kemudian perlu membatalkan, periksa sesi dan audit reference sebelum hapus user; jangan hapus row role catalog.
- Langkah berikutnya: jalankan perintah hanya saat pemilik siap memilih role dan membuat password lokal; verifikasi login/logout menggunakan akun itu, lalu lanjutkan user-management API setelah capability matrix disetujui.

## 2026-11-26 — Bootstrap credential boundary hardening

- Tindakan: mengubah bootstrap CLI agar hanya membaca `DATABASE_URL` dan tidak memakai `MIGRATION_DATABASE_URL` sebagai fallback; memperjelas batas ini pada instruksi setup/security.
- File berubah: `scripts/bootstrap-first-user.ts`, `docs/Getting-Started.md`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada koneksi atau perubahan database.
- Command tersanitasi: perbandingan credential selection di script; strict TypeScript check bootstrap; `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil aktual: script dan workspace typecheck lulus; web/API build lulus; diff check lulus. Warning lingkungan build `NO_COLOR`/`FORCE_COLOR` tetap muncul. Tidak menjalankan bootstrap atau test suite.
- Keputusan teknis: first-user account creation memakai hanya credential runtime lokal yang dibatasi, bukan credential migrator; target guard dan no-capability invariants tetap berlaku.
- Kendala/risiko: role lokal yang dipakai `DATABASE_URL` harus memiliki privilege minimum untuk lock/read/insert pada tabel bootstrap; bila tidak, command gagal tanpa fallback. Interaksi terminal dan login end-to-end belum dijalankan.
- Rollback: pulihkan pemilihan migrator URL hanya bila ada keputusan keamanan baru dan dokumentasikan; tidak ada DB rollback.
- Langkah berikutnya: review privilege `DATABASE_URL` lokal tanpa mencetak DSN, lalu operator dapat menjalankan bootstrap untuk membuat akun no-access dan QA login; capability matrix tetap owner-gated.

## 2026-11-26 — Expire and revoke rejected sessions

- Tindakan: `/auth/me` kini mengirim cookie sesi kedaluwarsa ketika cookie ada tetapi formatnya malformed atau token tidak lagi memetakan ke sesi aktif (expired/revoked/user-role inactive). Jika token berformat valid tetapi konteks sesi ditolak, route juga mencabut record sesi yang masih hidup sebelum menghapus cookie. Jalur database-unavailable tetap mempertahankan cookie. Logout memakai konstanta atribut expiry yang sama.
- File berubah: `apps/api/src/auth.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil aktual: typecheck workspace lulus (Svelte 0 error/0 warning; API/worker TS lulus); build web/API lulus; diff check lulus. Warning lingkungan build `NO_COLOR`/`FORCE_COLOR` muncul. Tidak menjalankan test suite.
- Keputusan teknis: hanya 401 dari invalid/stale session yang membersihkan cookie; sesi yang masih hidup namun tidak lolos resolusi active identity ikut dicabut. Token malformed tidak dipakai untuk query revocation. 503 saat store tidak tersedia tidak menghapus cookie sehingga outage transient tidak memaksa logout.
- Kendala/risiko: perilaku `Set-Cookie` pada 401 belum diverifikasi lewat request runtime/browser; cookie options ditinjau statis dan compile.
- Rollback: pulihkan cabang `/auth/me` agar hanya mengembalikan 401 dan hapus constant expiry serta catatan ADR/Security/Handover; tidak ada rollback DB.
- Langkah berikutnya: lanjutkan login/session QA dengan akun lokal yang dibuat operator melalui `bun run auth:bootstrap`; akun belum dibuat dan permission matrix masih menahan akses produk.

## 2026-11-26 — Restore current-user label after reload

- Tindakan: menambahkan `username` dan `displayName` milik pengguna dari `loadAuthorizationContext` ke response `/auth/me`; UI login sekarang memulihkan display name pada session check, bukan memakai label generik.
- File berubah: `packages/db/src/authorization.ts`, `apps/api/src/auth.ts`, `apps/web/src/routes/+page.svelte`, `docs/Phase-2-Organization-Auth.md`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil aktual: percobaan typecheck pertama gagal karena `AuthorizationContext` belum memiliki tipe untuk dua field baru; tipe diperbarui, lalu typecheck workspace dan build web/API lulus. Svelte 0 error/0 warning; build memperlihatkan warning `NO_COLOR`/`FORCE_COLOR`; diff check lulus. Tidak menjalankan test suite.
- Keputusan teknis: endpoint mengembalikan hanya identity fields pemilik session yang sudah terverifikasi; tidak ada user ID dari query/body atau akses profile pihak lain.
- Risiko/kendala: DTO `/auth/me` berubah additive; consumer selain login UI harus menerima dua field tambahan. Belum dilakukan request runtime/browser atau test suite.
- Rollback: hapus field username/display name dari DB auth context dan route schema/response, lalu kembalikan label generik UI; tidak ada rollback DB.
- Langkah berikutnya: saat akun bootstrap lokal tersedia, QA login, refresh session, logout, expiry/revocation, dan memastikan status 503 tidak menghapus cookie.

## 2026-11-26 — Honor login throttle countdown

- Tindakan: menyambungkan response header `Retry-After` 429 ke countdown UI; tombol submit dinonaktifkan selama cooldown, timer dibersihkan saat route unmount, dan jika header tidak valid tetap tampil pesan throttle generik. Isi alert dijaga stabil agar pembaca layar tidak mengumumkan ulang angka tiap detik.
- File berubah: `apps/web/src/routes/+page.svelte`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil aktual: Svelte/API/worker typecheck lulus; build web/API lulus; Svelte diagnostics 0 error/0 warning; diff check lulus. Warning `NO_COLOR`/`FORCE_COLOR` muncul pada build. Tidak menjalankan test suite atau HTTP runtime request.
- Keputusan teknis: UI menerima hanya integer detik positif dari server, meng-caps countdown di 900 detik dan tetap mengandalkan server sebagai enforcement final.
- Risiko/kendala: countdown visual belum diverifikasi di browser; setiap tab/session tetap dibatasi oleh API, sedangkan timer hanya membantu UX.
- Rollback: hapus helper/state/countdown dan submit guard serta entri ADR-032; tidak ada rollback DB.
- Langkah berikutnya: runtime QA login/throttle/logout saat akun lokal tersedia; akses produk tetap menunggu permission/scope approval.

## 2026-11-26 — Apply DOMPIS burgundy and navy web palette

- Tindakan: menerapkan palet yang diminta ke halaman login yang saat ini menjadi UI web aktif, termasuk latar dark navy, panel, teks, aksen merah, hover, focus ring, pesan status, warna browser theme, dan favicon. Memperbarui token serta arah visual di Design System.
- File berubah: `apps/web/src/routes/+page.svelte`, `apps/web/src/lib/assets/favicon.svg`, `docs/Design-System.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck`; `bun run build`; `git diff --check`; pencarian warna lama pada UI login dan token dokumentasi.
- Hasil pengujian aktual: `bun run typecheck` lulus (Svelte 0 error/0 warning; API dan worker TypeScript lulus); `bun run build` lulus (web dan API); `git diff --check` lulus. Build menampilkan warning lingkungan bahwa `NO_COLOR` diabaikan saat `FORCE_COLOR` aktif. Tidak menjalankan test suite atau browser QA.
- Keputusan teknis: #101220 canvas, #181A29 surface, #2A2F45 raised/card, #FFFFFF teks utama, #C5CAD3 teks sekunder, #AD0E27 aksi/brand, #750A1C hover/error. Status sukses menggunakan netral kontras dengan label eksplisit, karena palet tidak menyediakan warna sukses terpisah.
- Risiko/kendala: UI web saat ini hanya menyediakan halaman login, jadi halaman produk lain belum ada untuk penerapan tema. Kontras visual belum diperiksa lewat browser/screenshot.
- Rollback: revert perubahan pada empat file yang disebut di atas; tidak ada rollback database.
- Langkah berikutnya: bila halaman produk ditambahkan, gunakan token desain yang sama dan lakukan visual QA desktop/mobile serta pemeriksaan kontras.

## 2026-11-26 — Document light and dark theme requirement

- Tindakan: memperbarui Design System agar aplikasi mendukung mode terang dan gelap menggunakan kombinasi warna yang sama dari pemilik; menambahkan pemetaan token untuk kedua mode dan persyaratan kontrol tema keyboard-accessible, preferensi sistem, persistensi pilihan, serta QA kontras.
- File berubah: `docs/Design-System.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `git diff --check`.
- Hasil pengujian aktual: `git diff --check` lulus; tidak ada perubahan kode sehingga typecheck/build tidak dijalankan.
- Keputusan teknis: tema terang memakai #FFFFFF untuk canvas, #C5CAD3 untuk surface, #101220 untuk teks, #2A2F45 untuk teks sekunder/pemisah, dan pasangan merah #750A1C/#AD0E27 untuk aksen; tema gelap memakai pemetaan yang telah dicatat pada entri palet sebelumnya. Semua nilai berasal dari palet pemilik.
- Risiko/kendala: ini pembaruan requirement dokumentasi; implementasi toggle dan validasi kontras dua mode belum dilakukan.
- Rollback: pulihkan dua file dokumentasi pada perubahan ini; tidak ada rollback database.
- Langkah berikutnya: implementasikan kontrol dan token tema dua mode saat pekerjaan UI shell dimulai, lalu ukur kontras aktual di browser pada kedua mode.

## 2026-11-26 — Phase 2 progress review

- Tindakan: meninjau status repository, `docs/Phase-2-Organization-Auth.md`, test auth HTTP, route auth, global API error handler, dan implementation plan untuk menjawab kesiapan pindah fase.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: inspeksi read-only `git status`, source route/test, dan dokumentasi; tidak menjalankan command database.
- Hasil pengujian aktual: tidak menjalankan test suite pada review ini. Dokumentasi fase mencatat integration auth test sebelumnya lulus; hasil lama tidak dianggap sebagai eksekusi baru.
- Keputusan teknis: Phase 2 belum selesai; jangan mulai Phase 3. Discovery menunjukkan fitur user/organization administration, audit workflow, session invalidation akibat perubahan administrasi, serta route list/search/report dan security coverage masih terbuka. Capability matrix tetap menahan pemberian izin fitur produk.
- Risiko/kendala: terdapat discrepancy yang perlu diuji: Security.md menyatakan gangguan database di `/auth/me` menghasilkan 503 dan mempertahankan cookie, sedangkan exception query yang tidak tertangani pada route berpotensi masuk global error handler sebagai 500. Belum mensimulasikan kegagalan dependency dan belum mengubah implementasi.
- Rollback: tidak ada perubahan runtime atau database; bila catatan review keliru, koreksi atau append klarifikasi pada Handover tanpa menghapus riwayat.
- Langkah berikutnya: tambahkan regression test untuk database outage `/auth/me`, pastikan 503 tidak menghapus cookie, lalu perbaiki route jika kegagalan tersebut terbukti. Lanjutkan Phase 2 sesuai dependency owner-approved capability matrix dan kebutuhan audit sebelum mutation API.

## 2026-11-26 — Preserve login session during database outage

- Tindakan: menambahkan regression coverage untuk `/auth/me` ketika session store tidak tersedia dan ketika query gagal walau probe koneksi berhasil; route kini melakukan probe PostgreSQL hanya setelah lookup/revocation melempar error. DB outage menghasilkan 503 `authentication_unavailable` tanpa menghapus cookie; query/application fault saat DB probe sehat tetap dilempar ke global handler sebagai 500.
- File berubah: `apps/api/src/auth.ts`, `apps/api/src/auth.test.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL lokal development `dompis_v3` pada loopback; tidak ada data bisnis dipakai. Test menulis hanya fixture sintetis dalam transaksi rollback.
- Command tersanitasi: `bun --env-file=.env test apps/api/src/auth.test.ts`; `bun run typecheck`; `bun run build`; `git diff --check`. Percobaan test pertama dari sandbox ditolak koneksinya; `pg_isready` memastikan server menerima koneksi, lalu test dijalankan dengan izin lokal yang disetujui. Red test mereproduksi 500 sebelum fix.
- Hasil pengujian aktual: auth integration lulus 1 test / 38 expectations; workspace typecheck lulus (Svelte 0 error/0 warning, API dan worker lulus); build web/API lulus; diff check lulus. Build menampilkan warning lingkungan `NO_COLOR` diabaikan ketika `FORCE_COLOR` aktif. Seluruh fixture rollback; tidak ada akun nyata dibuat.
- Keputusan teknis: klasifikasikan outage dengan probe `pingDatabase` hanya setelah operasi auth gagal; jika probe sehat, exception asli tetap menjadi 500 dan tidak disamarkan sebagai outage. Log outage memuat event tetap dan request ID saja.
- Risiko/kendala: outage response path dibuktikan memakai DB sintetis yang gagal, bukan dengan mematikan PostgreSQL aktif. Browser login end-to-end dan penggunaan akun operator tetap belum dilakukan.
- Rollback: revert perubahan route/test dan hapus ADR-033 serta pembaruan dokumentasi fase/handover; tidak ada migrasi atau rollback DB.
- Langkah berikutnya: lanjutkan Phase 2 dengan audit event/workflow sebelum mutation administrasi; login end-to-end masih menunggu bootstrap akun yang dipilih operator dan verifikasi di browser.

## 2026-11-26 — Add transaction-aware audit writer

- Tindakan: menambahkan `appendAuditEvent` pada paket DB, menerima database/transaction handle dari caller, mewajibkan actor/action/target/request ID, dan membatasi metadata ke nilai scalar. Menambahkan integration test yang membaca event di transaksi lalu memastikan fixture tidak tersisa setelah rollback. Tidak menambah schema, migration, atau hak akses.
- File berubah: `packages/db/src/audit.ts`, `packages/db/src/audit.test.ts`, `packages/db/src/index.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL lokal development `dompis_v3` pada loopback; satu event sintetis, transaksi di-rollback. Tidak ada data bisnis atau akun nyata.
- Command tersanitasi: `bun --env-file=.env test packages/db/src/audit.test.ts`; `bun run typecheck`; `bun run build`; `git diff --check`. Test DB pertama ditolak sandbox; setelah retry dengan izin koneksi lokal, test berhasil.
- Hasil pengujian aktual: audit integration lulus 1 test / 2 expectations; workspace typecheck lulus (Svelte 0 error/0 warning; API dan worker lulus); web/API build lulus; diff check lulus. Build menampilkan warning lingkungan `NO_COLOR` diabaikan saat `FORCE_COLOR` aktif.
- Keputusan teknis: audit ditulis melalui transaction handle yang sama dengan state change oleh caller; metadata hanya scalar dan tetap harus mengikuti allowlist tindakan. Helper bukan penegakan immutability database, tidak menyediakan reader, dan tidak mengubah bootstrap SQL yang telah ada.
- Risiko/kendala: event taxonomy, allowlist tiap operasi, read authorization, retention, dan admin mutation workflows belum didefinisikan/diimplementasikan. Capability matrix masih belum disetujui.
- Rollback: hapus helper, export, test, dan catatan ADR/perubahan dokumentasi; tidak ada rollback database.
- Langkah berikutnya: tetapkan kontrak metadata untuk operasi admin yang akan dibangun setelah capability matrix disetujui, lalu gunakan helper dalam transaksi mutasi dan uji audit + state rollback sebagai satu unit.

## 2026-11-26 — Verify login UI in a local browser

- Tindakan: menjalankan API dan SvelteKit pada port loopback sementara; membuka UI dengan agent-browser; membuat akun helpdesk sintetis ber-Argon2id hanya setelah memvalidasi identitas PG18 lokal; menguji submit login, pemulihan nama sesi setelah reload, dan logout; menghapus sesi serta akun dengan predicate ID + username di `finally`. Browser test awal menemukan proxy ke API yang tidak hidup; server QA dipindah ke port terisolasi. Selector snapshot juga dikoreksi berdasarkan format ref browser aktual.
- File berubah: `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`. Runner QA sementara disimpan di `/private/tmp/dompis-login-browser-qa.ts`; tidak ditambahkan ke repository dan tidak ada dependency proyek baru.
- Database target: PostgreSQL 18.7 lokal development `dompis_v3` di `127.0.0.1:5432`. Tepat 1 akun sintetis dibuat, dipastikan tanpa role permission dan tanpa user scope, lalu 1 akun dihapus beserta seluruh sesi berdasarkan `user_id`; tidak ada data bisnis diakses atau diubah.
- Command tersanitasi: jalankan API `APP_ORIGIN=http://localhost:5174 API_PORT=41001 bun run dev:api`; jalankan SvelteKit `API_PORT=41001 bun run --cwd apps/web dev --host 127.0.0.1 --port 5174`; `bun --env-file=.env /private/tmp/dompis-login-browser-qa.ts`; `git diff --check`.
- Hasil pengujian aktual: browser E2E lulus pada login, session restore setelah reload, dan logout; runner mencetak `temporaryAccount: removed_in_finally`. Server API dan web dihentikan setelah QA. Test tidak membuka akses produk, tidak memberi permission/scope, dan tidak menggunakan akun operator.
- Keputusan teknis: gunakan akun sintetis temporer karena DB fixture dalam transaksi tidak terlihat oleh proses API lain; role yang dipilih harus aktif dan tanpa role_permissions. Password acak hanya berada di memori runner dan dikirim ke form browser, tidak dicetak atau disimpan ke repo.
- Risiko/kendala: browser E2E belum memverifikasi pembuatan akun awal interaktif melalui bootstrap CLI maupun permissioned product access. Chrome melaporkan request `/favicon.ico` 404 meski halaman login dan icon bundle termuat; perlu ditinjau terpisah bila icon browser tampak hilang.
- Rollback: QA server telah dihentikan; akun dan sesi dihapus. Tidak ada migrasi. Hapus runner `/private/tmp/dompis-login-browser-qa.ts` bila file sementara tidak lagi diperlukan.
- Langkah berikutnya: teruskan Phase 2 pada event catalog dan alur user/organization yang diaudit setelah capability matrix tervalidasi; login operator nyata tetap menunggu provisioning lokal oleh pemilik.

## 2026-11-26 — Verify generic invalid-credential UX

- Tindakan: memperluas browser QA login dengan satu percobaan password salah sebelum percobaan valid; memastikan pesan yang ditampilkan tetap generik, lalu menguji login, pemulihan sesi setelah reload, dan logout. Runner membuat akun sintetis zero-permission/zero-scope sementara dan menghapus akun serta sesi pada `finally`.
- File berubah: `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`. Runner sementara `/private/tmp/dompis-login-browser-qa.ts` tidak masuk repository.
- Database target: PostgreSQL 18.7 lokal `dompis_v3` pada loopback; satu akun sintetis dibuat dan satu dihapus bersama sesi. Tidak ada data bisnis atau akun operator digunakan.
- Command tersanitasi: API loopback port 41001, SvelteKit loopback port 5174, `bun --env-file=.env /private/tmp/dompis-login-browser-qa.ts`, lalu server dihentikan.
- Hasil pengujian aktual: browser QA lulus untuk pesan `Username atau password tidak sesuai.`, login valid setelah satu kegagalan, session restore, dan logout. Runner melaporkan akun dihapus pada cleanup. Tidak ada source behavior yang perlu diubah; `git diff --check` lulus.
- Keputusan teknis: kredensial salah menggunakan satu attempt sintetis per akun baru sehingga tidak memicu throttling; pesan UI tidak membedakan username yang tidak ada dari password yang salah.
- Risiko/kendala: bootstrap CLI interaktif dan akun operator nyata belum diuji. Request browser `/favicon.ico` 404 tetap observasi terpisah.
- Rollback: tidak ada code/database state tersisa; API dan web QA server dihentikan. Tidak ada schema change.
- Langkah berikutnya: lanjutkan audit/admin Phase 2 setelah capability matrix disetujui; untuk login, sisa verifikasi adalah bootstrap operator dan policy akses produk.

## 2026-11-26 — Extract legacy authorization evidence for owner review

- Tindakan: membaca secara statis dan read-only guard role, menu, user management, role assignment, area mutation, audit access, login redirects, dan scope helper pada checkout legacy; menyusun capability candidates untuk menu v3 dan daftar kontradiksi/keputusan owner. Tidak menyalin implementasi lama.
- File berubah: `docs/Authorization-Capability-Discovery.md`, `docs/Legacy-Role-Discovery.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses. Hanya source checkout lama dibaca; tidak ada file legacy diubah.
- Command tersanitasi: `rg` dan `sed` hanya pada `app/` serta `prisma/migrations/` legacy yang relevan; tidak membaca config/credential, record database, atau payload pelanggan. `git diff --check`.
- Hasil pengujian aktual: review statis; tidak ada code/test/database mutation. `git diff --check` lulus.
- Keputusan teknis: role names yang disetujui tidak menyetujui capabilities. Jangan menyalin inheritance `senior_leader`/`admin_branch`, role ID, menu visibility, password reset legacy, atau assignment role. Tetap deny-by-default; semua candidate role/capability cell dan global scope belum disetujui.
- Risiko/kendala: guard legacy saling berbeda (strict dan inherited), user-management checks terpisah dan role assignment helper terlalu permisif untuk sebagian target. Bukti static source tidak menggantikan effective user-scope parity dari migration snapshot; capability/global/account activation tetap owner-gated.
- Rollback: pulihkan empat file dokumentasi yang berubah; tidak ada rollback runtime/database.
- Langkah berikutnya: pemilik meninjau `Authorization-Capability-Discovery.md`; setelah role/action/global-scope dan account-management rules disetujui, implementasikan audited admin workflows, lalu verifikasi deny-by-default dan per-user effective-scope parity. Fitur produk lain dapat berlanjut hanya pada capability yang telah disahkan.

## 2026-11-26 — Add accessible theme toggle to login

- Tindakan: menambahkan tombol tema terang/gelap yang dapat digunakan dengan keyboard, menyimpan pilihan eksplisit pada `localStorage`, memakai preferensi sistem saat belum ada pilihan, memperbarui `color-scheme`/warna browser, dan memastikan tema tetap dapat diganti bila browser memblokir storage. Semua teks UI login kini memakai token foreground agar kontras mengikuti mode aktif. Dokumentasi membatasi klaim implementasi ke halaman login.
- File berubah: `apps/web/src/routes/+page.svelte`, `docs/Design-System.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil pengujian aktual: typecheck workspace lulus (Svelte 0 error/0 warning, API dan worker TypeScript lulus); build web dan API lulus; `git diff --check` lulus. QA browser lokal mengonfirmasi tombol berganti ke mode terang, atribut `color-scheme` dan warna latar berubah, pilihan `localStorage` bernilai `light`, serta label mode tetap terang setelah reload. Build mencetak warning lingkungan `NO_COLOR` diabaikan saat `FORCE_COLOR` aktif. Tidak menguji login karena API auth tidak dijalankan. Browser mencatat `/favicon.ico` 404 dan proxy `/auth/me` gagal tersambung; keduanya tidak menghalangi pemeriksaan toggle.
- Keputusan teknis: pilihan disimpan per browser dan perangkat; preferensi sistem hanya menjadi nilai awal, tombol membuat pilihan eksplisit. Bila storage tidak tersedia, tema tetap berfungsi selama halaman terbuka.
- Risiko/kendala: pilihan tema baru diterapkan setelah hydration sehingga mode terang dapat mengalami kilatan dark saat initial render. QA memastikan aksesibilitas semantik dan interaksi, tetapi belum mengukur rasio kontras atau memeriksa tampilan desktop/mobile secara visual. Tema halaman produk belum ada karena shell produk belum dibangun. `/favicon.ico` 404 masih menjadi masalah terpisah.
- Rollback: revert perubahan tema pada `+page.svelte` dan catatan Design System/Handover; tidak ada rollback database.
- Langkah berikutnya: lakukan visual/keyboard QA tema pada login; ketika app shell dibuat, pindahkan token dan preferensi tema ke shell bersama agar seluruh menu mengikuti pilihan yang sama. Phase 2 authorization tetap menunggu persetujuan capability matrix sebelum grants/admin API.

## 2026-11-26 — Serve the conventional favicon path

- Tindakan: menambahkan `apps/web/static/favicon.ico`, ikon 32×32 RGBA bergaya mark DOMPIS, agar permintaan konvensional browser tidak lagi jatuh ke 404. Favicon SVG yang ditautkan di layout tetap menjadi sumber ikon scalable.
- File berubah: `apps/web/static/favicon.ico`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `file apps/web/static/favicon.ico`; `curl -sS -I http://127.0.0.1:4173/favicon.ico`; `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil pengujian aktual: file dikenali sebagai ICO 32×32 32-bit; dev server mengembalikan HTTP 200 dan `Content-Type: image/x-icon`; workspace typecheck lulus (Svelte 0 error/0 warning; API/worker lulus); build web/API lulus; diff check lulus. Build mencetak warning lingkungan `NO_COLOR`/`FORCE_COLOR`.
- Keputusan teknis: aset statis tanpa route server atau dependency baru, sehingga kompatibel dengan adapter static.
- Risiko/kendala: ikon diuji pada format dan HTTP response, belum melalui pemeriksaan visual lintas browser.
- Rollback: hapus `apps/web/static/favicon.ico` dan entri handover ini; tidak ada rollback database.
- Langkah berikutnya: lanjutkan Phase 2 pada pekerjaan yang tidak membutuhkan capability bisnis; user/org mutation dan pemberian izin tetap menunggu persetujuan owner.

## 2026-11-26 — Prepare precise authorization approval worksheet

- Tindakan: merapikan quality gate Phase 2 menjadi lembar keputusan yang dapat diisi: role yang diberi tiap capability, pemegang/pemberi global scope, operasi administrasi user, aturan self-change/last-admin, pembaca/metadata/retensi audit, serta aktivasi dan crosswalk user migrasi. Omitted role tetap deny; tidak menyalin keputusan dari guard legacy.
- File berubah: `docs/Authorization-Capability-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: inspeksi read-only dokumen authorization/scope/phase; `git diff --check`.
- Hasil pengujian aktual: pemeriksaan dokumentasi saja; `git diff --check` lulus. Tidak ada code test atau database query.
- Keputusan teknis: worksheet tidak mengisi rekomendasi grant yang akan disalahartikan sebagai keputusan bisnis. Seluruh operasi terlindungi tetap deny-by-default sampai jawaban owner dicatat.
- Risiko/kendala: endpoint produk/admin yang memerlukan capability tetap tertahan; bukti legacy tidak menyelesaikan kebutuhan role baru atau hak efektif.
- Rollback: pulihkan hanya penambahan worksheet dan catatan handover ini; tidak ada rollback runtime/database.
- Langkah berikutnya: minta owner mengisi worksheet bagian A–C. Setelah ada persetujuan, turunkan keputusan ke seed permission, audit allowlists, endpoint admin, dan uji deny/scope/revocation sesuai scope yang disetujui.

## 2026-11-26 — Restore saved theme before first paint

- Tindakan: menambahkan `theme-init.js` statis yang membaca pilihan tersimpan atau preferensi OS, lalu mengatur atribut tema sebelum parser memproses stylesheet. Script dipasang sebelum `%sveltekit.head%` agar mengurangi kilatan tema yang salah; pemulihan setelah hydration tetap menyelaraskan state tombol dan warna browser.
- File berubah: `apps/web/src/app.html`, `apps/web/static/theme-init.js`, `docs/Design-System.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah.
- Command tersanitasi: `bun run typecheck`; `bun run build`; `git diff --check`; browser QA pada `http://127.0.0.1:4173/` dengan prefensi sintetik `light`, reload, pemeriksaan `data-theme`, `color-scheme`, latar, dan urutan script/style di head.
- Hasil pengujian aktual: typecheck workspace lulus (Svelte 0 error/0 warning, API dan worker lulus); build web/API lulus; browser mendapati `theme-init.js` sebelum style, `data-theme=light`, `color-scheme=light`, latar putih setelah reload; diff check lulus. API auth tidak dijalankan, sehingga request `/auth/me` mencatat koneksi ditolak pada server proxy selama QA; login tidak diuji. Build mencetak warning environment `NO_COLOR`/`FORCE_COLOR`.
- Keputusan teknis: gunakan aset eksternal same-origin, bukan inline script, sehingga mengikuti CSP `script-src 'self'` yang direncanakan dan tidak memerlukan nonce/hash inline.
- Risiko/kendala: belum diukur secara visual kecepatan first paint dan belum diuji saat storage diblokir atau perubahan preferensi OS setelah halaman terbuka. Browser automation memverifikasi urutan DOM dan state akhir, bukan rekaman frame awal.
- Rollback: hapus script statis dan tag `script` dari app template, lalu pulihkan catatan Design System/Handover; tidak ada rollback database.
- Langkah berikutnya: lanjutkan verifikasi login/bootstrap dan authorization; keputusan capability role, global scope, dan admin workflows masih menunggu jawaban owner.

## 2026-11-26 — Implement scoped ticket list and keyset pagination

- Tindakan: menambahkan `GET /tickets` yang dilindungi guard `tickets.read`, dengan limit default 50/maksimum 100; exact incident/service-number search; exact status dan stored-bucket filter; canonical lifecycle; serta filter ID organisasi yang hanya mempersempit hasil. Query Drizzle memakai `ticketAccessPredicate` dan explicit hierarchy joins dalam satu statement, tidak mengembalikan nomor service/summary/detail dan tidak meminta total count. Cursor HMAC terikat ke user, permission set, global scope, scope version, dan filter; sort `reported_at DESC NULLS LAST, id DESC` mempertahankan timestamp PostgreSQL hingga mikrodetik untuk pagination, termasuk tanggal null di bagian akhir. Menambahkan uji regresi dengan beberapa halaman dan cursor tamper/filter mismatch.
- File berubah: `apps/api/src/tickets.ts`, `apps/api/src/ticket-cursor.ts`, `apps/api/src/ticket-cursor.test.ts`, `apps/api/src/auth.test.ts`, `packages/db/src/tickets.ts`, `packages/db/src/index.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL lokal development `dompis_v3` loopback, hanya integration-test fixture sintetis. Tidak ada data bisnis atau migration/schema changes.
- Command tersanitasi: `bun --env-file=.env test apps/api/src/auth.test.ts`; `bun --env-file=.env test apps/api/src/ticket-cursor.test.ts`; `bun --env-file=.env test packages/db/src/authorization.test.ts`; `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil pengujian aktual: auth/ticket integration lulus 1 test / 61 expectations; semua fixture (1 role, permission, grant, user, hierarchy, 2 workzone, 1 scope, 4 ticket, dan sesi QA) ada dalam transaksi rollback. Cursor unit lulus 2 tests / 10 expectations. Authorization integration lulus 1 test / 9 expectations. Workspace typecheck lulus (Svelte 0 error/0 warning; API/worker TS lulus); build web/API lulus; diff check lulus. Test auth pertama ditolak koneksi sandbox, lalu lulus saat dijalankan dengan akses PostgreSQL loopback yang disetujui. Build memberi warning environment `NO_COLOR`/`FORCE_COLOR`.
- Keputusan teknis: filter list tidak menerjemahkan status menjadi lifecycle, tidak menghitung SLA/TTR, tidak menggunakan fuzzy search, dan tidak menambah index. Unknown/null reported date tetap dapat dijangkau lewat pagination. Key HMAC dibuat acak saat API route factory dibuat; restart menggugurkan cursor lama dan beberapa replica belum dapat berbagi cursor.
- Risiko/kendala: permission `tickets.read` masih candidate dan tidak diberi ke role mana pun; route akan 403 sampai grant owner-approved. Belum menjalankan `EXPLAIN` atau benchmark terhadap dataset besar karena tabel bisnis lokal kosong. Cursor perlu secret bersama bila API direplikasi. Department/jenis/flag filters dan reports/export/SSE tidak termasuk endpoint list ini.
- Rollback: revert route/cursor files dan perubahan repository DB serta dokumentasi yang tercantum; tidak ada DB rollback karena seluruh data sintetis di-rollback dan tidak ada migration.
- Langkah berikutnya: selesaikan review/approval matrix owner untuk `tickets.read` dan operasional user/admin. Tanpa approval, role grants dan admin mutations tetap ditahan; bagian Phase 2 lain dapat dilanjutkan hanya pada capability/kontrak yang disahkan.

## 2026-11-26 — Verify list/detail deny-by-default responses

- Tindakan: menambah synthetic authenticated user/session tanpa role permission, lalu membuktikan `GET /tickets` dan exact detail menolak akses dengan 403 serta `private, no-store`; request tanpa sesi ke list menghasilkan 401. Sesi, user, role, dan seluruh fixture berada dalam transaksi rollback yang sama.
- File berubah: `apps/api/src/auth.test.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL development lokal `dompis_v3` loopback; fixture sintetis saja, tidak ada data bisnis atau perubahan permanen.
- Command tersanitasi: `bun run typecheck:api`; `bun --env-file=.env test apps/api/src/auth.test.ts`; `git diff --check`.
- Hasil pengujian aktual: API typecheck lulus; integration test lulus 1 test / 66 expectations; diff check lulus. Test menggunakan sesi autentikasi palsu tanpa permission, bukan password login, dan semua row di-rollback.
- Keputusan teknis: proteksi diuji pada endpoint Ticket Management aktual, selain macro generik. Authorization guard memeriksa capability sebelum handler melakukan query ticket.
- Risiko/kendala: ini membuktikan boundary untuk `tickets.read`, tetapi tidak menguji endpoint admin/report yang belum dibuat. Tidak memberikan permission kepada role katalog.
- Rollback: hapus tambahan fixture/assertion test dan catatan verifikasi; tidak ada rollback DB.
- Langkah berikutnya: Phase 2 tetap menunggu keputusan owner pada role/capability, global scope, hak user-admin, audit visibility/retention, dan aktivasi account migration sebelum menyelesaikan API mutasi atau membuat grants.

## 2026-11-26 — Verify concurrent login throttling

- Tindakan: menambahkan 20 request login invalid serentak melalui instance limiter baru pada route auth. Hasil menguji reservasi `inFlight` sebelum query/hash dan membuktikan throttle tidak dapat dilewati dengan konkurensi. Seluruh user/sesi/role fixture tetap dalam transaksi rollback; tidak memakai credential real.
- File berubah: `apps/api/src/auth.test.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL development lokal `dompis_v3` loopback; hanya test fixtures sintetis rollback-only.
- Command tersanitasi: `bun run typecheck:api`; `bun --env-file=.env test apps/api/src/auth.test.ts`; `git diff --check`.
- Hasil pengujian aktual: API typecheck lulus; integration test lulus 1 test / 68 expectations, termasuk 10 response 401 dan tepat 10 response 429 dari 20 request bersamaan; diff check lulus. Test menggunakan password salah sintetis.
- Keputusan teknis: limiter tetap membatasi per proses dan mempertahankan batas akun/IP; pengujian baru memvalidasi in-flight reservation dalam satu proses, bukan koordinasi lintas replica.
- Risiko/kendala: saat horizontal scaling, limiter in-memory tidak memberi kuota bersama antar process; distribusi limiter belum ditambahkan karena arsitektur tidak menyetujui infra tambahan tanpa ADR.
- Rollback: hapus request concurrency dan assertion tambahan serta catatan dokumentasi; tidak ada rollback database.
- Langkah berikutnya: implementasi mutasi user/organisasi dan role grants menunggu owner mengisi matriks capability serta keputusan global scope, admin operations, audit visibility/retention, dan account activation pada worksheet authorization.

## 2026-11-26 — Continue Phase 2 with role grants deferred

- Tindakan: menerima arahan owner untuk melanjutkan pekerjaan Phase 2 sementara keputusan role ditunda; memeriksa kembali worksheet dan menguji concurrency login throttle dengan 20 percobaan sintetis serentak. Tidak mengisi matrix atau menerapkan grants.
- File berubah: `apps/api/src/auth.test.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL development lokal `dompis_v3` loopback; fixture autentikasi sintetis dalam transaksi rollback. Tidak ada data bisnis atau write permanen.
- Command tersanitasi: inspeksi read-only worksheet/fase; `bun run typecheck:api`; `bun --env-file=.env test apps/api/src/auth.test.ts`; `git diff --check`.
- Hasil pengujian aktual: API typecheck lulus; auth integration lulus 1 test / 68 expectations; 20 request serentak menghasilkan tepat 10 percobaan verifikasi dan 10 throttle 429; diff check lulus. Seluruh fixture rollback.
- Keputusan teknis: penundaan role berarti tidak ada capability atau global scope yang diasumsikan. Endpoint/list permission tetap 403 bagi semua akun tanpa grant.
- Risiko/kendala: Phase 2 tidak dapat mencapai acceptance untuk user/organization administration, audit read, scope/global grant, atau aktivasi role sampai policy tiap tindakan disahkan. Dokumentasi saat ini secara eksplisit melarang membuka mutation API sebelum jawaban yang relevan disetujui.
- Rollback: hapus concurrency test dan catatan ini; tidak ada perubahan schema atau data.
- Langkah berikutnya: lanjutkan hanya pekerjaan auth/read-only yang tidak memerlukan capability/admin-policy yang belum disetujui. Untuk menyelesaikan acceptance Phase 2, owner harus mengisi keputusan bagian A–C di `Authorization-Capability-Discovery.md`; menunda nama/assignment role tidak memberi wewenang admin secara implisit.

## 2026-11-26 — Owner approval: superadmin and user management policy

- Phase: Phase 2 — Organization and Authorization Foundation (policy/discovery slice; phase remains in progress).
- Tindakan: memeriksa secara statis dan read-only layar serta endpoint user management `dompis_v2`; mencatat fitur legacy, ketidakkonsistenan guard, hard-delete, dan reset password yang tidak aman. Mencatat keputusan owner: superadmin mengontrol aplikasi; User Management hanya superadmin untuk tambah, hapus/nonaktifkan, dan atur scope user; officer/team_leader/senior_leader satu cohort setara sementara; helpdesk/teknisi ditunda. Memperbarui matriks capability, worksheet approval, ringkasan Phase 2, temuan legacy, dan ADR-036.
- File berubah: `docs/Authorization-Capability-Discovery.md`, `docs/Legacy-Role-Discovery.md`, `docs/Decision-Log.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada query/credential/data pengguna yang dibaca.
- Command tersanitasi: `sed`/`rg` terbatas pada source user-management di `dompis_v2`; `git diff --check` di repository v3.
- Hasil pengujian aktual: validasi dokumentasi dengan `git diff --check` (hasil dicatat setelah command); tidak ada test aplikasi karena hanya dokumentasi berubah.
- Jumlah record terdampak: 0; tidak ada database write, migrasi, grant, akun, atau kode aplikasi berubah.
- Keputusan teknis: full superadmin control ditafsirkan mencakup explicit global data scope; ini ditandai sebagai interpretasi yang perlu direvisi sebelum grant jika bukan maksud owner. Permintaan “hapus” direpresentasikan sebagai deactivate/soft delete pada v3 untuk menjaga FK, atribusi, dan audit; legacy hard delete hanya dicatat sebagai temuan, bukan requirement implementasi. Role/credential changes dan audit retention/metadata masih butuh desain aman.
- Risiko/kendala: capability cohort tengah belum ditentukan; helpdesk/teknisi belum diberi grant; user migration/activation tetap tidak disetujui; superadmin grants belum di-seed. Phase 2 tidak selesai.
- Rollback: revert bagian persetujuan pada empat dokumen keputusan/discovery/phase dan entry ini; tidak ada rollback aplikasi/database.
- Langkah berikutnya: implementasikan grants superadmin dan user administration dengan audit transaksional, batas role/credential aman, scope hierarchical, pencegahan penghapusan superadmin aktif terakhir, dan session invalidation; setelah itu uji integration/UI. Definisikan capability cohort tengah sebelum memberikan akses.

## 2026-11-26 — Prepare superadmin authorization capability migration

- Phase: Phase 2 — Authorization foundation (partial; migration prepared, not applied).
- Tindakan: membuat custom Drizzle data migration untuk katalog 10 permission in-scope dan grant hanya kepada role `superadmin`; setiap insert memakai konflik idempotent. Tidak mengubah account, `global_scope`, scope user, password, atau permission role lain. Memeriksa metadata migrasi, target lokal, dan status katalog sebelum keputusan apply.
- File berubah: `packages/db/drizzle/0003_seed_superadmin_capabilities.sql`, `packages/db/drizzle/meta/_journal.json`, `packages/db/drizzle/meta/0003_snapshot.json`, `docs/Decision-Log.md` (ADR-037), `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: preflight psql mengidentifikasi PostgreSQL 18.7 lokal `dompis_v3`, role `pakbreng`; satu role superadmin, nol permission target/grant, nol user. Tidak ada write yang berhasil dilakukan. Target migrator env tersanitasi menunjuk `127.0.0.1:5432/dompis_v3`.
- SQL/command tersanitasi: `bunx drizzle-kit generate --custom --name=seed_superadmin_capabilities --config=packages/db/drizzle.config.ts`; `bun run db:generate`; `psql` SELECT identitas dan hitungan; `bun --env-file=.env packages/db/src/migrate.ts`.
- Hasil pengujian aktual: `bun run db:generate` melaporkan 19 tabel dan “No schema changes”; `bun run typecheck` lulus (Svelte 0 error/0 warning, API dan worker TypeScript); `bun run build` lulus (web static build dan API bundle 0.98 MB); `git diff --check` lulus sebelum catatan akhir. Migrator gagal sebelum query migrasi dengan `ERR_POSTGRES_CONNECTION_REFUSED` ke TCP 127.0.0.1:5432. Query psql pertama berhasil via socket, namun percobaan socket berikutnya ditolak sandbox (`Operation not permitted`). Tidak ada SQL DML/migrasi diterapkan. Test integrasi permission tidak dijalankan karena transport database tidak tersedia.
- Jumlah record terdampak: 0; migrasi menyatakan 10 permission + maksimal 10 grant saat kelak diterapkan.
- Keputusan teknis: permission disiapkan sebagai migrasi idempotent only-superadmin sesuai ADR-036; tidak memberi `global_scope` ke user secara implisit. Role lain tetap tanpa capability. Gunakan transport DB lokal yang sudah diverifikasi sebelum apply dan periksa hitungan sesudahnya.
- Risiko/kendala: fitur masih terkunci karena grant belum diterapkan; jalur TCP migrator dan socket psql tidak konsisten/tersedia di sandbox. Tidak ada akses ke production. User Management API/UI, audit event allowlist, dan session invalidation belum dibuat.
- Rollback: sebelum apply, hapus migration SQL dan entry journal/snapshot. Setelah apply, rollback hanya relasi grant superadmin dan catalog rows yang tidak direferensikan setelah preflight; tidak mengubah user rows.
- Langkah berikutnya: pulihkan konektivitas ke PostgreSQL development lokal, apply migration melalui Drizzle runner, verifikasi tepat 10 permission/10 superadmin grant dan nol grant role lain, lalu lanjut implementasi dan test User Management.

## 2026-11-26 — Apply local superadmin grants and align first-user bootstrap

- Phase: Phase 2 — Authorization foundation (partial; superadmin capabilities and bootstrap path ready locally).
- Tindakan: setelah migrator TCP gagal, menerapkan file migration yang sama via psql local socket dan memasukkan checksum/timestamp migration ledger dalam transaksi `psql -1`; memverifikasi jumlah permission/grant/role/user. Menyesuaikan guarded bootstrap agar hanya membuat akun superadmin pertama, mensyaratkan 10 permission dan 10 grant yang persis disetujui serta nol grant role lain, dan memberikan global scope eksplisit. Tidak mengeksekusi bootstrap.
- File berubah: `scripts/bootstrap-first-user.ts`, `docs/Authorization-Capability-Discovery.md`, `docs/Legacy-Role-Discovery.md`, `docs/Security.md`, `docs/Getting-Started.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md` (execution update ADR-037 dan ADR-038), `docs/Handover.md`.
- Database target: PostgreSQL 18.7 lokal `dompis_v3`, role `pakbreng`, via local socket; bukan production. Environment Bun tersanitasi menunjuk TCP `127.0.0.1:5432`, yang menolak koneksi.
- SQL/command tersanitasi: migration `0003_seed_superadmin_capabilities.sql`; `psql -X -1 -d dompis_v3 -v ON_ERROR_STOP=1 -f <migration> -c <insert Drizzle checkpoint> -c <count verification>`; `bun run db:migrate` gagal sebelum statement; `bun run typecheck`; `bun run build`; strict bootstrap TypeScript check.
- Hasil pengujian aktual: SQL melaporkan INSERT 0 10 permission, INSERT 0 10 grants, INSERT 0 1 ledger row; verifikasi pasca-write menunjukkan 10 permission, 10 grant superadmin, nol grant non-superadmin, nol user. Seluruh migration + ledger berada dalam satu transaksi psql. Standalone strict typecheck script lulus; workspace typecheck lulus (Svelte 0 error/warning, API/worker TS lulus); web/API build lulus; `git diff --check` lulus. Bootstrap dan integration test API tidak dijalankan; perintah bootstrap tidak dipanggil dan tidak ada akun dibuat.
- Jumlah record terdampak: 21 insert lokal (10 permission, 10 role_permissions, 1 migration ledger); nol user, scope, session atau ticket terdampak.
- Keputusan teknis: psql dipakai setelah target/socket dibuktikan dan write disetujui melalui sandbox escalation; checksum SQL cocok dengan SHA-256 migration. Bootstrap harus mengikuti permission catalog yang telah disetujui dan hanya memberi global scope pada superadmin pertama, sesuai ADR-036/038. Normal Bun migrator tetap perlu tes konektivitas sebelum migrasi berikutnya.
- Risiko/kendala: konfigurasi DB API/migrator lewat TCP tidak tersambung walau psql local socket dapat digunakan. User Management API/UI belum diimplementasi; tidak ada account untuk end-to-end test. Middle cohort capability dan helpdesk/teknisi tetap deferred.
- Rollback: migration belum punya efek pada production. Pada database development ini, setelah cek references, rollback secara transaksional hanya sepuluh grant terkait, sepuluh permission codes terkait, dan ledger `created_at=1795711330895`; tidak menghapus role/user. Mengembalikan bootstrap ke zero-access policy memerlukan rollback kode/docs ADR-038; command belum pernah dijalankan.
- Langkah berikutnya: pulihkan jalur PostgreSQL TCP, buat akun superadmin lokal lewat guarded bootstrap hanya bila operator menghendaki, lalu implementasikan User Management API/UI dengan audited create/deactivate/scope mutation, session invalidation dan regression tests. Phase 2 masih belum selesai.
## 2026-11-27 — Implement superadmin User Management vertical slice

- Phase: Phase 2 — Organization and Authorization Foundation (partial; phase remains open).
- Tindakan: menambahkan endpoint superadmin-only untuk daftar/detail user, pembuatan akun, pengaturan ulang scope, dan soft deactivation; menambahkan UI SvelteKit responsif dengan pilihan scope hierarkis, pagination, serta navigasi berdasarkan capability. Mutasi memeriksa Origin + CSRF, mengunci transaksi administrasi user dan memvalidasi ulang aktor superadmin global; perubahan scope menaikkan `scope_version`, mencabut sesi aktif, dan menulis audit dalam transaksi. Scope global hanya untuk superadmin; reauthentication, larangan self-scope-edit/self-deactivation, dan perlindungan superadmin global terakhir diterapkan. Dokumentasi Security, Phase 2, dan ADR-039 diperbarui.
- File berubah: `apps/api/src/auth.ts`, `apps/api/src/app.ts`, `apps/api/src/users.ts`, `apps/api/src/user-security.test.ts`, `apps/api/package.json`, `apps/web/vite.config.ts`, `apps/web/src/routes/+page.svelte`, `apps/web/src/routes/admin/users/+page.svelte`, `docs/Security.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md` (ADR-039), `docs/Handover.md`.
- Database target: tidak ada database diakses pada pekerjaan ini; tidak ada SQL query runtime, migration, atau data write dijalankan. Database development lokal tetap tidak memiliki akun superadmin.
- SQL/command tersanitasi: `bun run typecheck`; `bun run build`; `bun test apps/api/src/user-security.test.ts`; `git diff --check`.
- Hasil pengujian aktual: typecheck workspace lulus (Svelte 0 error/0 warning, API dan worker TypeScript lulus); build web/API lulus (API bundle 1.0 MB); CSRF/Origin unit test lulus (1 test, 5 expectations); diff check lulus. Build mengeluarkan warning environment `NO_COLOR` bersama `FORCE_COLOR`. Tidak ada database-backed API test maupun browser QA.
- Jumlah record terdampak: 0; tidak ada data database yang disentuh.
- Keputusan teknis: role dapat dipilih ketika membuat akun, tetapi existing-role change dan password reset/change belum dibuat. Password awal ditetapkan operator superadmin dengan Argon2id dan harus disampaikan kepada pengguna lewat kanal aman terpisah. Akun awal tidak dibuat otomatis. API adalah otoritas untuk authorization; status UI bukan kontrol keamanan.
- Risiko/kendala: endpoint belum teruji terhadap PostgreSQL lokal karena jalur koneksi Bun sebelumnya menolak koneksi; belum ada user/fixture bootstrap untuk menguji route end-to-end. UI belum diverifikasi di browser. Hak capability officer/team_leader/senior_leader, audit read/retention, serta organization mutation belum selesai. Phase 2 tidak selesai.
- Rollback: revert file kode/UI di daftar perubahan dan ADR-039; tidak perlu rollback database karena tidak ada migration atau write. Jangan hapus `validateMutationSecurity` jika sudah dipakai caller lain.
- Langkah berikutnya: pulihkan transport database API yang terverifikasi untuk menjalankan route integration suite rollback-only; provision superadmin pertama hanya saat operator menjalankan guarded bootstrap; browser QA create/scope/deactivate; lanjut organization mutation dan audit read/retention setelah kontrak tersedia.

## 2026-11-27 — Add PostgreSQL integration coverage for User Management

- Phase: Phase 2 — Organization and Authorization Foundation (partial; phase remains open).
- Tindakan: menambahkan integration test HTTP untuk list, create user berscope area, detail, penggantian scope dengan reauthentication, kenaikan `scope_version`, pencabutan sesi aktif, audit create/scope/deactivate, soft deactivation, dan penolakan self-deactivation. Test membatasi target ke PostgreSQL loopback `dompis_v3` dan membungkus semua fixture dalam transaksi yang sengaja di-rollback. Memperbarui ringkasan Phase 2, urutan pekerjaan berikutnya, dan ADR-040.
- File berubah: `apps/api/src/users.test.ts`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md` (ADR-040), `docs/Handover.md`.
- Database target: PostgreSQL development lokal `dompis_v3` di loopback; tidak mengakses production. Test membuat fixture sintetis hanya dalam satu transaksi rollback.
- SQL/command tersanitasi: `bun --env-file=.env test apps/api/src/users.test.ts`; `bun run typecheck:api`; `git diff --check`. Percobaan test sandbox biasa gagal `ERR_POSTGRES_CONNECTION_REFUSED`; eksekusi ulang dengan akses database lokal yang disetujui berhasil.
- Hasil pengujian aktual: 1 integration test lulus dengan 15 expectations; typecheck API lulus; `git diff --check` lulus. Tidak ada fixture test yang dipertahankan. Total affected records persisten: 0.
- Keputusan teknis: integration fixture menggunakan role catalog `superadmin`/`officer` dan permission grant yang telah disiapkan; data bisnis tidak dibaca atau ditulis permanen. Test tidak membuat akun operator.
- Risiko/kendala: belum ada browser QA untuk User Management. Organization mutation, audit read/API/UI, retention policy, dan capability cohort operasional masih terbuka; Phase 2 belum selesai.
- Rollback: hapus `apps/api/src/users.test.ts`, ADR-040 dan pembaruan fase/handover; tidak memerlukan rollback DB karena transaction test di-rollback.
- Langkah berikutnya: lakukan browser QA dengan sesi superadmin sintetis rollback-only; selanjutnya rancang organization mutation yang menampilkan dampak scope sebelum create/deactivate/reparent, tanpa memperluas akses diam-diam.

## 2026-11-27 — Browser QA for User Management

- Phase: Phase 2 — Organization and Authorization Foundation (partial; phase remains open).
- Tindakan: membaca workflow `agent-browser`, menjalankan API pada port lokal 39871 dan SvelteKit pada 127.0.0.1:5173, lalu membuka aplikasi dengan sesi browser terisolasi. Memverifikasi login superadmin sintetis, link User Management berbasis capability, user list, form create akun `officer` dengan Area scope, penggantian grant menjadi Workzone-only, dan deactivation target user. Menutup sesi/browser dan kedua server. Akun/scope/tree harus committed sementara agar proses browser terpisah dapat melihatnya; semuanya dibersihkan setelah pengujian.
- File berubah: `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md` (ADR-041), `docs/Handover.md`. Tidak ada source aplikasi berubah.
- Database target: PostgreSQL 18 development `dompis_v3`, loopback; readiness API mengembalikan `ready`. Tidak ada production DB atau ticket diakses.
- SQL/command tersanitasi: `API_PORT=39871 bun run dev:api`; `API_PORT=39871 bun run dev:web -- --host 127.0.0.1`; `agent-browser` pada `http://localhost:5173`; cleanup menggunakan predicate exact untuk dua username dan lima UUID master; `psql -X -d dompis_v3` menghitung row QA setelah cleanup.
- Hasil pengujian aktual: login sukses; capability navigation menampilkan “Kelola pengguna”; pembuatan user berscope Area sukses; update menghasilkan Workzone-only scope dan notice sukses; target tercatat inactive sebelum cleanup. Pembersihan aktual: 2 user, 1 scope, 4 audit event QA, 1 workzone, 1 service area, 1 branch, 1 region, 1 area. Verifikasi sesudahnya menunjukkan nol row untuk dua username dan masing-masing lima kode hierarchy QA. Dev servers dihentikan, browser ditutup. Tidak ada permanent DB row QA.
- Keputusan teknis: temporary committed fixtures digunakan karena browser process terpisah tidak dapat melihat transaction fixture yang belum commit. Kredensial dan hierarchy hanya untuk QA lokal; akun tidak dipertahankan. Target DB/environment/version diverifikasi sebelum write dan cleanup.
- Risiko/kendala: Web server awalnya mengarah ke port API default sehingga proxy 502; dimulai ulang dengan `API_PORT=39871`. Browser wait mencari teks notifikasi yang tidak persis sama dan timeout; status akun dikonfirmasi langsung di DB. Belum diuji browser denial untuk role lain, inactive-parent rejection, tema, atau bootstrap operator.
- Rollback: cleanup exact IDs/usernames selesai; audit dan user scope QA dihapus; user dihapus; hierarchy dihapus urutan leaf-to-root. Tidak ada data tiket yang tersentuh.
- Langkah berikutnya: tambahkan browser regression untuk inactive parent/role denial/theme, lalu rancang API/UI Organization Management dengan preview dampak scope yang eksplisit sebelum perubahan yang memperluas atau mencabut akses.

## 2026-11-27 — Fix admin route collision and complete remaining browser regressions

- Phase: Phase 2 — Organization and Authorization Foundation (partial; phase remains open).
- Tindakan: QA menemukan direct `/admin/users` dimakan proxy Vite `/admin` dan merespons JSON 403. Memindahkan endpoint User Management Elysia ke `/api/admin/*`, memperbarui UI fetches dan integration/CSRF tests, mempersempit proxy ke `/api/admin`, serta menyelaraskan Architecture/Getting Started. Browser regression memverifikasi direct page route, login officer dan tidak adanya nav link, API deny 403, inactive-parent option exclusion dan grant rejection, serta light-theme persistence setelah reload. Semua akun/hierarchy sintetis dibersihkan.
- File berubah: `apps/api/src/users.ts`, `apps/api/src/users.test.ts`, `apps/api/src/user-security.test.ts`, `apps/web/src/routes/admin/users/+page.svelte`, `apps/web/vite.config.ts`, `docs/Architecture.md`, `docs/Getting-Started.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md` (ADR-042), `docs/Handover.md`.
- Database target: PostgreSQL 18.7 development `dompis_v3`, loopback; bukan production. Sebelum cleanup dipastikan tidak ada ticket yang merujuk Workzone QA.
- SQL/command tersanitasi: `bun run typecheck`; `bun run build`; `bun test apps/api/src/user-security.test.ts`; `bun --env-file=.env test apps/api/src/users.test.ts`; `API_PORT=39871 bun run dev:api`; `API_PORT=39871 bun run dev:web -- --host 127.0.0.1`; browser lokal via agent-browser; query post-cleanup `psql -X -d dompis_v3` untuk exact username/code QA.
- Hasil pengujian aktual: typecheck workspace lulus (Svelte 0 error/0 warning, API/worker TS lulus); build web/API lulus (API bundle 1.0 MB; warning environment `NO_COLOR`/`FORCE_COLOR`); CSRF unit 1 test/5 expectations; API integration 1 test/15 expectations; browser membuktikan `/admin/users` dirender SvelteKit, officer UI denial dan API 403, inactive-parent option count 0 + scope update 400 `scope_target_unavailable`, theme `Mode gelap` tetap setelah page reload; `git diff --check` lulus. Cleanup: 2 user, 5 master row; 0 scope, 0 audit, 0 ticket references. Post-cleanup query seluruh enam identifiers memberikan count 0. Browser dan server dihentikan.
- Keputusan teknis: UI namespace `/admin/*` dipisahkan dari API `/api/admin/*` agar proxy development tidak mengambil alih page routes. Access check tetap di Elysia; kontrol UI hanya untuk UX.
- Risiko/kendala: browser regression memakai user/hash sintetis dan temp master, semuanya sudah dihapus. Belum ada organization mutation feature. Audit read/retention, common middle-role capabilities, bootstrap operator, dan laporan tetap terbuka.
- Rollback: revert endpoint paths, UI/test callers, Vite proxy, documentation, dan ADR-042; rollback ini mengembalikan collision direct-route. Tidak perlu DB rollback.
- Langkah berikutnya: mulai Organization Management dengan read/preview contracts dahulu; sebelum create/deactivate/move hierarki, tunjukkan affected users dan kemungkinan scope expansion/revocation, serta tulis mutation + audit + `scope_version` invalidation dalam transaksi.

## 2026-11-27 — Add read-only organization child-impact preview

- Phase: Phase 2 — Organization and Authorization Foundation (partial; preview API only).
- Tindakan: menambahkan `GET /api/admin/organization/child-impact` yang mengidentifikasi active users yang scope/global grant-nya akan mencakup calon child. API menerima level child + immediate parent, memvalidasi seluruh parent ancestry aktif, menghasilkan count global/inherited-scope, dan menyediakan daftar user ter-bounded dengan keyset cursor serta matched scope levels. Overlap grants dideduplikasi. Akses mensyaratkan `organization.manage`, global scope eksplisit, dan role aktif superadmin. Menambahkan integration fixture rollback-only dan memperbarui Architecture, Security, Phase 2, ADR-043.
- File berubah: `apps/api/src/organization-impact.ts`, `apps/api/src/organization-impact.test.ts`, `apps/api/src/app.ts`, `docs/Architecture.md`, `docs/Security.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md` (ADR-043), `docs/Handover.md`.
- Database target: PostgreSQL 18 development lokal `dompis_v3`; integration fixtures sintetis dalam transaksi rollback; tidak ada production access, migration, atau persisted data change.
- SQL/command tersanitasi: `bun run typecheck:api`; `bun --env-file=.env test apps/api/src/organization-impact.test.ts`; `bun run build`; `git diff --check`.
- Hasil pengujian aktual: API typecheck lulus; preview integration 1 test/15 expectations lulus (counts, dedupe Area+Region grant, pagination, new Area/global-only, missing capability 403); workspace build web/API lulus (API bundle 1.0 MB; environment memberi warning `NO_COLOR`/`FORCE_COLOR`); diff check lulus. Tidak ada fixture yang dipertahankan.
- Keputusan teknis: preview read-only tidak membuat audit event atau menyimpan acknowledgement token. Ia adalah snapshot; mutation API berikutnya wajib menghitung ulang impact di dalam transaksi yang mengubah master, membandingkan acknowledgement, mengaudit, dan menginvalidasi akses/scope version. Area root preview hanya mencakup global users karena scope user non-global tidak dapat merujuk area yang belum ada.
- Risiko/kendala: UI Organization Management dan mutation create/deactivate belum dibuat. Preview menampilkan username/display name hanya kepada global superadmin. Semantics reparent/historical reporting tetap belum disetujui; reparent tidak termasuk implementation slice ini.
- Rollback: hapus route/test dan app composition, lalu revert entri ADR/docs; tidak memerlukan rollback DB karena semua fixture di-rollback dan tidak ada migration.
- Langkah berikutnya: bangun halaman preview agar operator dapat meninjau daftar user terdampak; selanjutnya buat child-creation API yang mengunci/revalidasi scope dan menolak commit bila impact berubah dari preview yang telah dilihat.

## 2026-11-27 — Add read-only Organization Management preview UI

- Phase: Phase 2 — Organization and Authorization Foundation (partial; UI + preview only).
- Tindakan: membuat halaman `/admin/organization` dengan permission-aware navigation dari home, pemeriksaan sesi/permission/global scope di UI, pemilihan level Area→Workzone dengan parent cascading, pencarian kode/nama, preview dampak user, ringkasan global/inherited, tabel user terdampak dan cursor pagination. Halaman menggunakan palette DOMPIS dan preferensi tema `dompis-theme`; tidak menyediakan aksi mutasi. Memperbarui ringkasan Phase 2 dan langkah selanjutnya.
- File berubah: `apps/web/src/routes/admin/organization/+page.svelte`, `apps/web/src/routes/+page.svelte`, `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: tidak ada akses database pada pekerjaan UI ini; endpoint backend preview tetap diuji terpisah sebelumnya pada PostgreSQL 18 development `dompis_v3` dengan fixture yang seluruhnya rollback.
- SQL/command tersanitasi: `bun run typecheck:web`; `bun run build:web`; `git diff --check`.
- Hasil pengujian aktual: typecheck Svelte lulus dengan 0 error/0 warning; build web lulus dan menghasilkan output adapter-static. Build menampilkan warning environment `NO_COLOR` diabaikan karena `FORCE_COLOR` disetel. `git diff --check` lulus. Tidak dilakukan browser QA khusus untuk halaman Organization pada slice ini.
- Keputusan teknis: UI hanya menyajikan snapshot read-only; API tetap otoritatif untuk authorization. Scope-options dibatasi 50 pilihan dan meminta pencarian jika target tidak muncul; daftar dampak memakai keyset pagination.
- Risiko/kendala: hasil preview dapat berubah setelah snapshot; child-creation belum tersedia dan wajib menghitung ulang dampak dalam transaksi, mencatat audit, serta menginvalidasi sesi/scope terkait. Browser QA UI belum dijalankan. Tidak ada perubahan DB.
- Rollback: hapus route UI, cabut link permission-aware dari halaman home, lalu revert ringkasan dokumen; tidak perlu rollback database.
- Langkah berikutnya: lakukan browser QA route/permission/theme dan state cascading; kemudian desain child-creation dengan preview acknowledgement yang dapat diverifikasi server-side, transaction-bound impact recheck, audit atomik dan invalidasi akses. Phase 2 masih terbuka.

## 2026-11-27 — Add guarded organization child creation

- Phase: Phase 2 — Organization and Authorization Foundation (partial; create-only hierarchy mutation).
- Tindakan: memperluas preview child-impact dengan token HMAC berumur lima menit yang mengikat actor, level, parent, jumlah user terdampak, dan fingerprint himpunan ID. Menambah `POST /api/admin/organization/children` dengan Origin + CSRF, reauthentication, validasi ulang active global superadmin dan parent ancestry, lock serialisasi terhadap mutasi user/scope, reject saat impact berubah, normalisasi kode uppercase, create transaksi, invalidasi `scope_version` dan sesi seluruh user terdampak, serta audit event atomik. Menambah form konfirmasi pada halaman organisasi; sukses menjelaskan bahwa sesi terpengaruh dicabut dan meminta admin login kembali. Tidak menambah schema/table/index.
- File berubah: `apps/api/src/organization-impact.ts`, `apps/api/src/organization-impact.test.ts`, `apps/api/src/app.ts`, `apps/web/src/routes/admin/organization/+page.svelte`, `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18.7 development lokal `dompis_v3`; test guarded ke loopback database tersebut. Tidak ada produksi.
- SQL/command tersanitasi: `bun run typecheck`; `bun --env-file=.env test apps/api/src/organization-impact.test.ts`; `bun run build:web`; `git diff --check`.
- Hasil pengujian aktual: workspace typecheck web/API/worker lulus; integration test 1 test/24 expectations lulus setelah koreksi ekspektasi kode canonical uppercase dan urutan CSRF check sebelum actor-session revocation; seluruh synthetic fixture dalam outer transaction sengaja di-rollback. Web build berhasil; hanya warning environment `NO_COLOR` vs `FORCE_COLOR`. `git diff --check` lulus. Browser QA mutasi belum dijalankan.
- Keputusan teknis: signed preview token process-local dan restart akan membatalkannya fail-closed; impact set direkalkulasi setelah user-table lock sebelum insert. Child yang dibuat mengubah himpunan data yang tersedia bagi grant ancestor, sehingga scope version dinaikkan dan sesi user affected dicabut, termasuk sesi actor global.
- Risiko/kendala: daftar ID user affected dimaterialisasi untuk invalidasi sesi; ukuran user directory perlu dipantau, namun ini bukan tabel ticket-volume. Belum ada deactivation/move/reparent; kehilangan akses dan efek historical reporting memerlukan kontrak preview/reconciliation lebih lanjut. Audit retention dan audit-reader field contract masih menunggu validasi owner.
- Rollback: revert route/app composition, token claims, form UI, dan catatan dokumen. Tidak ada migration; test fixtures rollback otomatis. Tidak ada persistent organization mutation dari integration test.
- Langkah berikutnya: browser QA halaman Organization dan create end-to-end memakai fixture sintetis sementara yang dibersihkan; implementasikan bounded audit reader/view tanpa raw metadata; setelah itu selesaikan verifikasi acceptance Phase 2 dan rangkum keputusan owner yang masih menjadi quality gate.

## 2026-11-27 — Verify Organization and Audit routes in browser

- Phase: Phase 2 — Organization and Authorization Foundation (browser QA slice; phase remains open).
- Tindakan: menjalankan API lokal pada port 39871 dan Vite lokal pada 5173, membuka URL direct `/admin/organization` dan `/admin/audit` memakai session browser terisolasi, memeriksa rendering route, state unauthenticated, visibility navigation, dan persistensi tema lintas halaman. Memeriksa `/auth/me` secara read-only mengembalikan 401 tanpa session. Menutup browser dan kedua server.
- File berubah: `apps/web/src/routes/admin/organization/+page.svelte`, `apps/web/src/routes/admin/audit/+page.svelte`, `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`. Tidak ada data aplikasi berubah.
- Database target: tidak ada query database browser; API dev menggunakan konfigurasi lokal tetapi hanya route liveness/current-session tanpa session. Bukan production.
- SQL/command tersanitasi: `bun run dev:api` (API_PORT=39871), `API_PORT=39871 bun run dev:web -- --host 127.0.0.1`, `GET /health/live`, `GET /auth/me`, browser direct route open/snapshot.
- Hasil pengujian aktual: `/admin/organization` dan `/admin/audit` menyajikan page DOM SvelteKit; unauthenticated session mendapat state akses tidak tersedia; nav admin tidak tampak tanpa permission; tombol tema tersimpan sebagai light saat berpindah ke halaman berikutnya; `/auth/me` status 401. Browser ditutup dan server dihentikan. Tidak dibuat fixture/akun dan tidak ada cleanup DB.
- Keputusan teknis: bedakan 401 sesi tidak aktif dari kegagalan layanan pada kedua halaman; sembunyikan navigasi admin saat session belum terverifikasi. Ini meningkatkan kejelasan UX, bukan mengganti authorization API.
- Risiko/kendala: QA ini tidak menguji route dengan sesi superadmin nyata; successful create/audit flow diuji pada API integration fixtures rollback-only. Percobaan awal Vite sandbox gagal `EPERM` pada bind; server lokal berhasil dijalankan lewat approved escalation. API port 3000 ternyata sedang tidak dapat dipakai, sehingga proxy diarahkan ke 39871.
- Rollback: revert perubahan error classification/navigation pada dua halaman dan catatan QA. Tidak ada database rollback.
- Langkah berikutnya: jalankan full targeted suite/build, lakukan final security/diff review, lalu minta keputusan owner hanya untuk capability cohort, audit retention, dan efek akses/historical saat master dinonaktifkan. Phase 2 belum selesai sampai policy gate tersebut dijernihkan.

## 2026-11-27 — Add impact-aware organization reparenting

- Phase: Phase 2 — Organization and Authorization Foundation (partial; reparent workflow).
- Tindakan: menambah `GET /api/admin/organization/nodes` untuk pilihan unit aktif yang dibatasi 50 dan mendukung pencarian kode/nama serta UUID keyset. Menambah `GET /api/admin/organization/move-impact` untuk preview user dengan scope global, old/new ancestor, atau di subtree; menambah `PATCH /api/admin/organization/move` untuk Region/Branch/Service Area/Workzone. Token HMAC 5 menit mengikat actor, node, source/destination parent, jumlah dan fingerprint user. Mutation memerlukan Origin, CSRF, password reauthentication, superadmin global aktif, lock serialisasi user-scope, parent/source/impact recheck, lalu update parent FK, `scope_version`, sesi, dan audit dalam satu transaksi. Menambah halaman `/admin/organization/move` dengan pilihan/search unit, tabel affected users, pagination, konfirmasi password, serta navigasi dari Organization page. ADR-045 dan Security/Architecture/Phase2 diperbarui.
- File berubah: `apps/api/src/organization-move.ts`, `apps/api/src/organization-move.test.ts`, `apps/api/src/app.ts`, `apps/web/src/routes/admin/organization/move/+page.svelte`, `apps/web/src/routes/admin/organization/+page.svelte`, `docs/Architecture.md`, `docs/Security.md`, `docs/Decision-Log.md` (ADR-045), `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18 development lokal `dompis_v3`; integration fixtures hanya synthetic dan berada dalam transaksi rollback; bukan production.
- SQL/command tersanitasi: `bun run typecheck:api`; `bun run typecheck`; `bun --env-file=.env test apps/api/src/organization-move.test.ts`; `git diff --check`.
- Hasil pengujian aktual: API typecheck lulus; workspace typecheck (setelah penambahan halaman move) lulus dengan 0 Svelte error/warning dan API/worker typecheck lulus; integration test move lulus 1 test/15 expectations (node search, impacted count, stale preview, FK move, version bump, session revoke, audit) dan rollback otomatis; diff check lulus. Web build dan browser QA halaman move belum dijalankan setelah slice ini.
- Keputusan teknis: Area tetap root; update hanya immediate parent FK, tidak menyentuh ticket/workzone UUID atau membuat event historis. Historical grouping memakai current master path sesuai PRD. Global and moved-subtree users juga diinvalidasi agar cursor/snapshot akses lama tidak dipakai.
- Risiko/kendala: move token key process-local; future multiple API replicas must share a protected signing key or reject cross-replica previews. User IDs impacted dimaterialisasi untuk update/sesi. Authenticated browser flow belum diuji. Master deactivation tidak dibuat karena parent-cascade dan historical visibility semantics masih perlu penerimaan eksplisit.
- Rollback: revert route/UI/test and ADR/docs; tidak ada migration atau persistent record. Tidak perlu DB rollback.
- Langkah berikutnya: browser direct/denial QA move page, build full, run relevant API regressions, final Phase 2 gate review. Owner decision remain: middle-role capability set, audit retention, and whether/with what descendant/history behavior to deactivate master nodes. Workzone alias/crosswalk stays Phase 0C, not guessed here.

## 2026-11-27 — Verify Organization Move route and full build

- Phase: Phase 2 — Organization and Authorization Foundation (move UI verification).
- Tindakan: menjalankan local API/Vite, direct-open `/admin/organization/move`, memeriksa page title and unauthenticated denial/nav visibility, lalu menghentikan browser dan kedua server. Menjalankan full workspace build setelah route dan move UI ditambahkan.
- File berubah: `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: tidak ada database mutation; browser memakai page direct-open dan `/auth/me` tanpa session, bukan production.
- SQL/command tersanitasi: `bun run build`; `bun run typecheck` (hasil sebelumnya untuk source yang sama); local `API_PORT=39871 bun run dev:api`, `API_PORT=39871 bun run dev:web -- --host 127.0.0.1`; agent-browser direct route/snapshot; `git diff --check`.
- Hasil pengujian aktual: full web/API build lulus (API bundle 1.1 MB; warning environment `NO_COLOR`/`FORCE_COLOR`); direct `/admin/organization/move` menyajikan Svelte page; no-session state menyebut sesi tidak aktif dan tidak menampilkan link admin. Browser/server dihentikan. Tidak ada DB fixture.
- Keputusan teknis: tidak ada perubahan source pada QA slice; dokumentasi kini menyebut move sudah diimplementasikan dan hanya authenticated browser path yang belum diuji.
- Risiko/kendala: Browser QA tidak melakukan login atau mutasi; validasi successful/stale move berasal dari rollback-only integration test. Phase closure tetap perlu memisahkan technical gate dari business governance decisions dan Phase 0C crosswalk.
- Rollback: revert dokumentasi QA saja; tidak ada aplikasi/database rollback.
- Langkah berikutnya: final review. Jangan mengaktifkan middle-role grants, purge audit, atau master deactivation behavior tanpa decision/contract yang sesuai; clarify apakah audit retention dan Phase 0C alias crosswalk are blockers for declaring Phase 2 closed.

## 2026-11-27 — Strengthen organization preview fingerprint

- Phase: Phase 2 — Organization and Authorization Foundation (security hardening).
- Tindakan: mengganti fingerprint user impacted pada child-create dan hierarchy-move preview dari agregasi MD5 database menjadi SHA-256 atas UUID user yang diurutkan di aplikasi. Pada child-create transaction, memakai ulang ID list terurut untuk validasi fingerprint dan invalidasi session agar tidak membaca set user impacted dua kali.
- File berubah: `apps/api/src/organization-impact.ts`, `apps/api/src/organization-move.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18 development lokal `dompis_v3`; tests menggunakan transaksi rollback-only synthetic fixture, bukan production.
- SQL/command tersanitasi: `bun run typecheck`; `bun --env-file=.env test apps/api/src/organization-impact.test.ts`; `bun --env-file=.env test apps/api/src/organization-move.test.ts`; `git diff --check`.
- Hasil pengujian aktual: workspace typecheck lulus, Svelte 0 error/0 warning; child-impact integration 1 test/24 expectations lulus; move integration 1 test/15 expectations lulus; seluruh fixture di-rollback. Full build perlu dijalankan setelah final review.
- Keputusan teknis: SHA-256 dipakai untuk perubahan set membership yang memvalidasi acknowledgement; pengurutan UUID deterministik menjamin fingerprint stabil. Preview tokens tetap HMAC-authenticated, short-lived dan fail closed saat restart.
- Risiko/kendala: fingerprint memerlukan materialisasi UUID user directory; ini membatasi data ke user aktif/role aktif, bukan tabel ticket. User directory besar perlu profiling sebelum mengubah strategi.
- Rollback: revert kedua implementasi ke snapshot sebelum hardening dan update docs; tidak ada schema/data persisten.
- Langkah berikutnya: jalankan full build/diff/security review final; simpulkan Phase 2 berdasarkan gate dan bedakan blocker kebijakan owner dari implementasi yang telah selesai.

## 2026-11-27 — Verify SHA-256 preview hardening and final build

- Phase: Phase 2 — Organization and Authorization Foundation (final implementation verification; owner policy gates remain).
- Tindakan: mengganti impact-set fingerprint dari MD5 SQL aggregate menjadi SHA-256 atas UUID user aktif/role aktif yang diurutkan; mutation memakai kembali daftar tersebut untuk invalidasi. Memperbarui Security/Decision Log/Handover. Menjalankan workspace typecheck, dua integration suite terkait, full build, dan diff check.
- File berubah: `apps/api/src/organization-impact.ts`, `apps/api/src/organization-move.ts`, `apps/api/src/organization-impact.test.ts`, `apps/api/src/organization-move.test.ts`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18 development lokal `dompis_v3`; test-only synthetic fixture dalam transaksi rollback; no production access.
- SQL/command tersanitasi: `bun run typecheck`; `bun --env-file=.env test apps/api/src/organization-impact.test.ts`; `bun --env-file=.env test apps/api/src/organization-move.test.ts`; `bun run build`; `git diff --check`.
- Hasil pengujian aktual: workspace typecheck lulus, Svelte 0 error/0 warning; child impact/create integration 1 test/24 expectations lulus; move integration 1 test/15 expectations lulus; full SvelteKit static build dan Elysia bundle lulus (API bundle 1.1 MB, build warning hanya `NO_COLOR` versus `FORCE_COLOR`); `git diff --check` lulus. Tidak ada fixture yang persist.
- Keputusan teknis: sorted ID SHA-256 dipakai untuk exact set-change detection dengan digest kuat. User directory dimaterialisasi untuk invalidasi dan fingerprint; tidak ada ticket table scan tambahan.
- Risiko/kendala: Phase 2 tidak dapat dinyatakan complete secara bisnis tanpa keputusan middle-role capability set, kebutuhan/deactivation semantics, serta konfirmasi apakah Workzone crosswalk Phase 0C menjadi gate phase ini. Audit reader menahan metadata dan tidak melakukan purge/export; retention period masih belum ditetapkan. Belum ada authenticated browser QA Organization/Audit mutation.
- Rollback: revert perubahan fingerprint ke implementation sebelumnya hanya jika dibutuhkan; route/DB state tidak berubah permanen. Tidak ada migration atau production mutation.
- Langkah berikutnya: minta keputusan owner untuk policy gates di atas. Jangan mengarang role grants, audit purge period, atau deactivation cascade. Phase 2 implementation/test work is ready for review; phase closure waits on those decisions.

## 2026-11-27 — Add bounded audit read API and screen

- Phase: Phase 2 — Organization and Authorization Foundation (partial; audit read slice).
- Tindakan: menambah `GET /api/admin/audit-events` dengan `audit.read`, global scope, dan identity aktif superadmin recheck. Pagination berbasis UUIDv7 keyset dengan token HMAC actor-bound; response DTO eksplisit tidak memilih kolom metadata JSON. Menambah layar `/admin/audit`, permission-aware link home, pagination, waktu WIB, dan mode light/dark. Mendokumentasikan ADR-044, Security, Architecture, dan status Phase 2.
- File berubah: `apps/api/src/audit.ts`, `apps/api/src/audit.test.ts`, `apps/api/src/app.ts`, `apps/web/src/routes/admin/audit/+page.svelte`, `apps/web/src/routes/+page.svelte`, `docs/Architecture.md`, `docs/Security.md`, `docs/Decision-Log.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Handover.md`.
- Database target: PostgreSQL 18 development lokal `dompis_v3`; integration fixture audit/users/sessions sintetis dalam transaksi rollback; bukan production.
- SQL/command tersanitasi: `bun run typecheck`; `bun run build`; `bun --env-file=.env test apps/api/src/audit.test.ts`; `git diff --check`.
- Hasil pengujian aktual: workspace typecheck lulus (Svelte 0 error/0 warning, API dan worker lulus); web/API build lulus (API bundle 1.0 MB; warning environment `NO_COLOR`/`FORCE_COLOR`); audit integration lulus 1 test/11 expectations, memverifikasi allow/deny, bounded pagination, forged cursor, dan metadata tidak hadir pada DTO; diff check lulus. Belum ada browser QA khusus.
- Keputusan teknis: audit UI hanya memaparkan ID actor/target, action, request ID, dan timestamp; metadata bebas selalu ditahan. UUIDv7 dipakai sebagai keyset karena timestamp `Date` kehilangan presisi mikrodetik. API tidak melakukan export, delete, atau purge.
- Risiko/kendala: masa retensi audit belum diputuskan pemilik dan implementasi tidak menetapkan angka atau purge otomatis. Cursor process-local invalidated saat restart. Aksi historis yang sudah ditulis sebelum allowlist seragam tidak menampilkan metadata sehingga detailnya terbatas pada event envelope.
- Rollback: hapus route/test/API composition, layar dan link, serta revert dokumen/ADR-044; tidak ada migration atau persistent fixture.
- Langkah berikutnya: browser QA organisasi/audit, review keamanan final dan evaluasi phase gate. Keputusan yang tidak dapat disimpulkan teknis: common capability grant untuk officer/team_leader/senior_leader, audit retention, dan semantics deactivate parent/child yang mempertahankan akses/history. Jangan mengubah role grants atau menetapkan retensi sampai pemilik menyetujuinya.
# Handover — continuation

## 2026-11-27 — Complete authenticated Organization and Audit browser QA; close Phase 2 implementation gate

- Phase: Phase 2 — Organization and Authorization Foundation (technical acceptance complete; role policy remains deny-by-default pending owner capability definition).
- Tindakan: menjalankan API dan SvelteKit lokal, login memakai akun superadmin synthetic sementara, membuka Organization, melakukan preview dan create Area, login ulang setelah sesi dicabut, mem-preview dan memindahkan Region ke Area baru, login ulang setelah dua sesi dicabut, lalu memeriksa Audit Log. Setelah QA, menjalankan fixture cleanup dengan guard database exact-name/loopback/PostgreSQL 18, menghapus skrip sementara dan credential manifest, menutup browser/server, memperbarui status Phase 2 dan ADR-046.
- File berubah: `docs/Phase-2-Organization-Auth.md`, `docs/Decision-Log.md`, `docs/Handover.md`; file fixture sementara `apps/api/src/phase2-browser-fixture.ts` dihapus setelah digunakan dan tidak tersisa dalam working tree.
- Database target: PostgreSQL 18 lokal `dompis_v3` saja; tidak ada target produksi. Selama QA dibuat dan dibersihkan tepat 2 user synthetic, 1 user scope, 1 Region, 2 Area awal, 1 Area melalui UI, dan 2 audit event. Cleanup melaporkan 2 user, 1 scope, 1 region, 3 area, dan 2 audit event dihapus; pemeriksaan pasca-cleanup memberi 0 fixture user/area/region/coded UI area.
- SQL/command tersanitasi: `API_PORT=39871 bun run dev:api`; `API_PORT=39871 bun run dev:web -- --host 127.0.0.1`; browser login dan aksi UI lokal; `bun --env-file=.env apps/api/src/phase2-browser-fixture.ts cleanup` (skrip sementara yang telah dihapus); `bun run typecheck`; `bun run build`; tiga integration suite berurutan untuk `organization-impact`, `organization-move`, `audit`; `git diff --check`.
- Hasil pengujian aktual: create Area UI berhasil dan menampilkan pencabutan 1 sesi; preview reparent mengidentifikasi 2 user (global superadmin dan officer dengan grant ancestor), move berhasil dan mencabut 2 sesi; Audit Log menampilkan `organization.child_created` dan `organization.node_moved` serta tidak memaparkan metadata bebas. Cleanup exact berhasil dan credential manifest/browser/server ditutup/dihapus. `bun run typecheck` lulus (0 Svelte error/warning, API+worker lulus); `bun run build` lulus (SvelteKit+API, bundle API 1.1 MB; warning lingkungan NO_COLOR/FORCE_COLOR saja); integration suites lulus masing-masing 1 test dengan 24, 15, dan 11 expectations. Percobaan awal suite di sandbox gagal koneksi TCP; rerun dengan akses DB lokal yang disetujui lulus. `git diff --check` lulus.
- Keputusan teknis: Phase 2 implementation gate pada Implementation-Plan telah terpenuhi. `officer`, `team_leader`, `senior_leader` tetap memiliki zero grants identik sampai owner menentukan common capability set; `helpdesk` dan `teknisi` tetap deferred. Audit retention dan deactivation node tidak diimplementasikan tanpa policy; Workzone crosswalk tetap gate Phase 0C/Phase 3.
- Risiko/kendala: role non-superadmin tidak dapat menggunakan endpoint produk sampai grants bisnis disetujui; ini kondisi deny-by-default yang disengaja. Audit retention belum diputuskan sehingga tidak ada purge/export. Belum ada migration data legacy atau production/cutover. Operator bootstrap masih belum diverifikasi.
- Rollback: fixture sudah dihapus; tidak ada database state QA tersisa dan tidak ada schema migration dari slice ini. Revert perubahan dokumen/ADR-046 bila bukti QA dibatalkan. Server lokal dan browser sudah dihentikan.
- Langkah berikutnya: owner menetapkan capability set sama untuk `officer`, `team_leader`, dan `senior_leader`, atau secara eksplisit mempertahankan zero grants. Setelah keputusan itu, buat migration grant data-only dan tes role/scope parity; lanjutkan Phase 0C migration contracts sebelum Phase 3. Commit belum dibuat.

## 2026-11-27 — Record explicit identifier naming standard and resume phase sequencing

- Phase: Engineering standards update; next planned gate is Phase 0C contract and access validation before Phase 3A migration.
- Tindakan: menambahkan standar engineering agar setiap nama variabel, function, class, type, dan constant menjelaskan tujuan domain/tindakannya; menolak singkatan lokal dan nama satu huruf; memberi contoh, aturan boolean/function, pengecualian identifier kontrak eksternal, dan batas refactor agar tidak menjadi churn massal. Meninjau kembali gate Phase 0C dan Phase 3A setelah Phase 2 technical gate ditutup.
- File berubah: `docs/Engineering-Principles.md`, `docs/Handover.md`. `AGENTS.md` diabaikan oleh Git sesuai kebijakan `.gitignore` dan tidak menjadi bagian perubahan tersimpan.
- Database target: tidak ada database diakses.
- SQL/command tersanitasi: `git status --short`; pencarian status gate dengan `rg` pada dokumen Phase 0C/Phase 3A/authorization; `git diff --check`.
- Hasil pengujian aktual: `git diff --check` lulus. Tidak ada code, schema, migration, API, atau UI yang diubah; build/typecheck tidak dijalankan karena perubahan hanya dokumentasi.
- Keputusan teknis: naming standard berlaku bagi identifier baru dan identifier yang materially changed dalam scope task. Nama kontrak NOSSA/database dan API pihak ketiga tidak diubah. Hindari singkatan arbitrer; istilah domain mapan tetap diperbolehkan.
- Risiko/kendala: Phase 0C tetap tertahan pada bukti/keputusan eksternal: fixture aktual `/nossa-closed` dan reopened incident, keputusan lifecycle/timezone/TTR, crosswalk Area/Workzone, capability set operasional tiga role setara, field/PII/archive retention, serta registrasi snapshot MySQL/read-only role. Phase 3A ETL belum aman dimulai sampai gate ini tersedia. Tidak melakukan live NOSSA request atau membaca/menulis database pada pekerjaan ini.
- Rollback: revert hanya dua penambahan standar dan catatan handover ini bila kebijakan penamaan tidak lagi berlaku; tidak ada data/schema rollback.
- Langkah berikutnya: lanjutkan Phase 0C hanya saat fixture/keputusan/crosswalk/registry tersedia; sampai itu diterima, batasi pekerjaan berikutnya pada discovery yang tidak membutuhkan data eksternal dan jangan mulai ETL atau memberi grant operasional. Pesan commit: `docs(engineering): require clear purpose-revealing identifier names`.

## 2026-11-27 — Audit and clarify Phase 2 identifier names

- Phase: Phase 2 — naming-quality follow-up; Phase 2 implementation gate remains complete. Planned next migration work remains gated by Phase 0C.
- Tindakan: meninjau identifier pada API Organization Impact, Organization Move, Audit, integration tests, dan tiga halaman admin Svelte. Mengganti singkatan lokal `db`, `tx`, callback satu huruf, helper kriptografi generik (`open`/`seal`), pagination generik (`next`/`previous`), helper HTTP generik (`get`), nama tipe terlalu umum (`Node`, `Level`, `EventRow`, dan sejenisnya), serta variabel kontekstual generik dengan nama yang menyebut entity/aksi/tujuan. Kontrak HTTP/DB seperti properti `id`, `level`, `nextCursor`, `csrfToken`, nama permission, dan nama route tetap dipertahankan. Tidak ada perubahan perilaku yang diniatkan.
- File berubah: `apps/api/src/organization-impact.ts`, `apps/api/src/organization-impact.test.ts`, `apps/api/src/organization-move.ts`, `apps/api/src/organization-move.test.ts`, `apps/api/src/audit.ts`, `apps/api/src/audit.test.ts`, `apps/web/src/routes/admin/organization/+page.svelte`, `apps/web/src/routes/admin/organization/move/+page.svelte`, `apps/web/src/routes/admin/audit/+page.svelte`, `docs/Handover.md`.
- Database target: integration test menargetkan PostgreSQL 18 lokal `dompis_v3`; semua fixture berjalan dalam transaksi yang di-rollback. Tidak ada query migrasi atau perubahan data persisten; bukan production.
- SQL/command tersanitasi: `bun run typecheck`; `bun run build`; `bun --env-file=.env test apps/api/src/organization-impact.test.ts`; `bun --env-file=.env test apps/api/src/organization-move.test.ts`; `bun --env-file=.env test apps/api/src/audit.test.ts`; `git diff --check`; pemeriksaan regex identifier pendek pada file terkait.
- Hasil pengujian aktual: typecheck workspace lulus (Svelte 0 error/0 warning, API dan worker lulus); full SvelteKit/API build lulus (API bundle 1.1 MB, warning lingkungan `NO_COLOR`/`FORCE_COLOR` saja); integration suite organization impact, move, dan audit masing-masing lulus 1 test dengan 24, 15, dan 11 expectations; diff check lulus. Pemeriksaan identifier tidak menemukan lagi deklarasi singkatan pendek yang dicari (`db`, `tx`, `r`, `req`, `res`, `ctx`, `cfg`, `csrf` sebagai nama lokal, `get`, `open`, `seal`, `next`, `previous`, atau nama satu/dua huruf).
- Keputusan teknis: nama kontrak tetap stabil; refactor hanya mengubah identifier lokal dan nama helper/type internal. Nama `ID` pada field kontrak tetap mengikuti schema/API. Naming rule pada `Engineering-Principles.md` berlaku untuk identifier baru dan yang diubah secara material.
- Risiko/kendala: diff relatif luas karena konsistensi identifier dipakai di implementasi, test, dan UI; typecheck, build, serta integration test dipakai untuk menjaga perilaku. Tidak ada risiko perubahan schema/retensi/data; Phase 0C masih memerlukan closed/reopen fixture, keputusan lifecycle/timezone/TTR, crosswalk, role capability, field/archive policy, serta registrasi snapshot MySQL read-only.
- Rollback: revert rename pada sembilan file kode dan catatan handover ini; kontrak, migration, dan data tidak perlu rollback. Belum ada commit dibuat.
- Langkah berikutnya: lanjutkan Phase 0C dengan memvalidasi bukti dan keputusan yang tersedia, tanpa memulai ETL atau memberi grant role operasional sebelum gate pemilik terpenuhi. Pesan commit: `refactor(naming): use purpose-revealing organization and audit identifiers`.
## 2026-11-27 — Revalidate Phase 0C contract and authorization gates

- Phase: Phase 0C — Contract and Access Discovery (evidence revalidation; gate remains open).
- Tindakan: memeriksa status repository, Implementation Plan, Phase 0C/3A readiness, authorization worksheet, dan artefak terkait. Memperbarui Phase 0C supaya keputusan owner yang sudah tercatat—role vocabulary, superadmin full control, User Management superadmin-only, dan cohort `officer`/`team_leader`/`senior_leader`—dinyatakan sebagai partial completion, dengan sisa keputusan scope dan aktivasi dirinci. Pencarian file tidak menemukan authoritative OpenAPI, sanitized closed/reopen fixture, atau approved crosswalk baru.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada credential dibaca.
- SQL/command tersanitasi: `git status --short`; `git log -5 --oneline`; `rg --files` untuk OpenAPI/fixture/crosswalk/NOSSA terkait; `rg` dan `sed` pada dokumen Phase 0C, Phase 3A, dan authorization.
- Hasil pengujian aktual: `git diff --check` dijalankan setelah pembaruan dokumentasi dan lulus. Tidak ada test, typecheck, build, endpoint call, atau query database dijalankan karena perubahan hanya merapikan status dokumentasi.
- Keputusan teknis: C0C-04 kini ditandai partial, bukan seluruhnya belum diputuskan. Nama dan equivalence cohort tidak diperlakukan sebagai approval capability set atau migrasi grant. Phase 3A tetap tidak dimulai sampai kontrak, snapshot, field policy, crosswalk, dan parity access tervalidasi.
- Risiko/kendala: tidak ditemukan bukti lokal baru untuk closed/reopen lifecycle, timezone/TTR, geography, field retention, atau MySQL snapshot registration. Phase 0C masih tertahan; tidak ada aturan bisnis yang disimpulkan dari nama role, endpoint, atau status ticket.
- Rollback: revert perubahan dokumentasi ini saja; tidak ada perubahan source, schema, atau data.
- Langkah berikutnya: lengkapi C0C-01–03, sisa C0C-04, C0C-05, dan registrasi source pada C0C-06 dengan fixture/keputusan owner yang disanitasi dan dapat ditelusuri; lanjutkan synthetic validation setelah input diterima. Pesan commit: `docs(phase-0c): reflect approved role decisions and remaining gates`.

## 2026-11-27 — Reconcile Phase 0C and 0D readiness records

- Phase: Phase 0C — Contract and Access Discovery; Phase 0D remains blocked pending upstream/data-policy gates.
- Tindakan: membandingkan kembali authorization worksheet dan Phase 2 yang telah selesai dengan Phase 0D candidate table; mengoreksi deskripsi role scaffold agar tidak menyajikan `admin/viewer` sebagai keadaan target saat ini. Memperjelas bahwa source MySQL lokal pernah teridentifikasi, namun environment/owner, snapshot konsisten, dan read-only migration role belum terdaftar. Menyamakan gate C0C-06 pada Phase 0C dan Phase 0D.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada credential dibaca.
- SQL/command tersanitasi: pembacaan `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Authorization-Capability-Discovery.md`, `docs/Phase-2-Organization-Auth.md`, dan `packages/db/src/schema.ts`; `git diff --check`.
- Hasil pengujian aktual: `git diff --check` lulus. Tidak ada build/typecheck/test dijalankan karena perubahan dokumentasi saja.
- Keputusan teknis: role vocabulary dan local superadmin-only grants adalah status implementasi/policy yang sudah ada; hal itu tidak menjadi izin untuk migrasi legacy users/grants. Identifikasi server MySQL bukan bukti source approval atau consistent snapshot.
- Risiko/kendala: C0C-01–03, sisa C0C-04, C0C-05, dan source snapshot registration C0C-06 masih terbuka. Tidak ada query source/target dilakukan dalam pekerjaan ini.
- Rollback: revert perubahan dokumentasi tiga file; tidak ada perubahan aplikasi, schema, atau data.
- Langkah berikutnya: lanjutkan validasi sintetis hanya untuk kontrak/transformasi yang sudah terdefinisi; tunggu bukti closed/reopen, definisi lifecycle/waktu/TTR, crosswalk, field disposition, effective-scope policy, dan snapshot terdaftar sebelum memulai ETL. Pesan commit: `docs(phase-0): reconcile role and database readiness status`.

## 2026-11-27 — Verify legacy field inventory against candidate schema

- Phase: Phase 0C — field mapping/schema-reference validation (partial gate completion).
- Tindakan: menjalankan pemeriksaan repository read-only atas tabel mapping `Legacy-Field-Mapping.md` terhadap DDL candidate yang checked in. Hasil menunjukkan 84 row source unik, 38 explicit target references `tickets.*` semuanya menunjuk kolom yang tersedia, tidak ada duplikasi source field, dan 46 row memiliki target/disposition archive, restricted, atau optional. Memperbarui Phase 0C untuk memisahkan validasi coverage dari keputusan retensi dan semantik.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; hanya file dokumentasi/DDL yang dibaca.
- SQL/command tersanitasi: parser lokal read-only (`node -e`) membaca `docs/Legacy-Field-Mapping.md` dan `packages/db/drizzle/0000_vengeful_redwing.sql`; `git diff --check`.
- Hasil pengujian aktual: inventory 84/84 unik; 38/38 referensi kolom ticket ditemukan; 0 duplikasi source field; 0 missing target ticket column; 46 archive/restricted/optional rows. `git diff --check` lulus. Tidak ada integration/unit suite dijalankan.
- Keputusan teknis: ini hanya bukti konsistensi dokumentasi ke candidate DDL, bukan persetujuan eligibility, transformasi, PII retention, atau payload archive. C0C-05 menjadi partial, belum lulus.
- Risiko/kendala: label typed/archive dalam mapping masih memerlukan pemeriksaan semantik per field dan approval; source snapshot tidak terdaftar, jadi tidak ada verifikasi atas data aktual pada pekerjaan ini. Gate C0C-01–04 serta kebijakan/retensi pada C0C-05 dan C0C-06 masih terbuka.
- Rollback: revert dokumentasi dua file; tidak ada source, schema, atau data yang berubah.
- Langkah berikutnya: Phase 0C tidak dapat dinyatakan complete tanpa fixture/keputusan eksternal yang tercantum; setelah bukti diterima, validasi semantik, eligibility dan field policy dengan golden fixtures. Pesan commit: `docs(phase-0c): verify legacy mapping coverage against schema`.

## 2026-11-27 — Record legacy NOSSA overflow replay risk

- Phase: Phase 0C — NOSSA client-contract evidence and legacy technical-debt audit.
- Tindakan: membaca adapter `nossa.ts` dan `window-planner.ts` dari legacy checkout secara read-only. Menemukan ketidaksesuaian statis: planner comment mensyaratkan buffering sebelum yield, tetapi closed-window iterator yield per page sebelum mendeteksi overflow lalu melakukan split/replay. Hash row identik tidak menyelesaikan perubahan payload untuk incident yang sama. Mencatat temuan sebagai legacy risk, bukan kontrak server, lalu menautkannya dari Phase 0C pagination evidence.
- File berubah: `docs/Technical-Debt-Audit.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada endpoint NOSSA dipanggil. Source legacy dibaca saja.
- SQL/command tersanitasi: pembacaan terbatas `dompis_v2/lib/external-db/qosmic-bridge/nossa.ts` baris 171–234 dan `window-planner.ts` baris 102–120; `git diff --check`.
- Hasil pengujian aktual: inspeksi source statis selesai; tidak ada test/benchmark/endpoint test dijalankan. `git diff --check` lulus.
- Keputusan teknis: jangan port adapter lama dan jangan menganggap pagination/overflow assumptions sebagai kontrak server. V3 acceptance harus menguji page drift dan same-incident updates di samping fixture resmi.
- Risiko/kendala: konsekuensi aktual bergantung pada stabilitas data upstream selama scan dan aturan conflict consumer; belum dibuktikan melalui endpoint. C0C-01/02 dan keseluruhan contract gate tetap terbuka.
- Rollback: revert tiga perubahan dokumentasi; tidak ada perubahan source legacy, v3 code, schema, atau data.
- Langkah berikutnya: lanjutkan discovery hanya dari fixture resmi/sanitized dan keputusan tertulis. Phase 0C belum dapat ditutup sebelum lifecycle/time/TTR, contract, field/access policy, crosswalk, dan source snapshot gates tervalidasi. Pesan commit: `docs(discovery): record legacy NOSSA overflow replay risk`.

## 2026-11-27 — Prepare Phase 0C owner decision packet

- Phase: Phase 0C — unblock owner validation and define auditable exit criteria.
- Tindakan: membuat paket input pemilik yang menggabungkan fixture/kontrak NOSSA, lifecycle/reopen dan waktu/TTR/KPI, crosswalk area/Workzone, role/account/effective-scope, 84-field eligibility/archive/retention, source/target registry, serta exit checklist. Keputusan role yang telah disetujui dipraisi sebagai fakta; pertanyaan belum dijawab tetap kosong. Menautkan paket dari Phase 0C discovery.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada secret diminta atau dicatat.
- SQL/command tersanitasi: review dokumen Phase 0C dan Authorization Capability Discovery; `git diff --check`.
- Hasil pengujian aktual: `git diff --check` lulus. Tidak ada test/build dijalankan karena perubahan dokumentasi saja.
- Keputusan teknis: paket tidak memilih nilai business rule atau permission yang belum disetujui. Artefak upstream harus disanitasi namun mempertahankan bentuk, tipe, null/missing, dan timestamp; credentials tidak boleh disertakan.
- Risiko/kendala: Phase 0C tidak dapat ditutup sampai input yang ditandai di exit checklist tervalidasi. Tidak ada perubahan database, endpoint, source code, atau aplikasi.
- Rollback: hapus file paket dan revert tautan Phase 0C serta entry handover ini bila format paket diganti; tidak ada data/schema rollback.
- Langkah berikutnya: pemilik mengisi/menyediakan paket input; setelah tersedia, agent menjalankan validasi fixture, parity, dan restore pada target yang terdaftar, lalu mengajukan Phase 0C exit review. Pesan commit: `docs(phase-0c): add owner decision and evidence packet`.

## 2026-11-27 — Recheck legacy Prisma scalar/type mapping coverage

- Phase: Phase 0C — static legacy field contract validation.
- Tindakan: membandingkan field scalar model `ticket` di legacy `prisma/schema.prisma` terhadap baris inventaris `Legacy-Field-Mapping.md`, termasuk Prisma native type annotations. Membetulkan catatan Phase 0C agar hasil komparasi eksplisit dan membatasi klaim pada checkout model, bukan deployed DDL/data.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; hanya schema source dan mapping dokumentasi dibaca.
- SQL/command tersanitasi: parser lokal read-only (`node -e`) membandingkan scalar names dan tipe deklaratif pada `dompis_v2/prisma/schema.prisma` dengan tabel mapping; `git diff --check`.
- Hasil pengujian aktual: 84 scalar Prisma; 84 mapping rows unik; tidak ada missing/extra/duplicate field; 84/84 deklarasi tipe Prisma sama dengan tipe yang ditulis di mapping. `git diff --check` lulus. Tidak ada test suite dijalankan.
- Keputusan teknis: bukti ini menutup hanya konsistensi inventory terhadap model Prisma yang checked in. Enam drift tipe terhadap DDL MySQL aktual yang sudah dicatat Phase 0A tetap harus ditangani dari snapshot/schema terdaftar.
- Risiko/kendala: Prisma model bukan bukti keadaan database aktif atau nilai data. Source environment belum terklasifikasi; tidak dilakukan query. Seluruh owner decisions/fixtures Phase 0C masih diperlukan.
- Rollback: revert dua perubahan dokumentasi; tidak ada code/schema/database effect.
- Langkah berikutnya: tunggu bukti sanitized/approval pemilik yang diminta di `Phase-0C-Owner-Decision-Packet.md`; sesudah terima, validasi semantik, crosswalk, access parity dan snapshot sebelum Phase 0C exit. Pesan commit: `docs(phase-0c): validate legacy scalar mapping inventory`.

## 2026-11-27 — Reconcile owner decision packet with approved role policy

- Phase: Phase 0C — owner input packet consistency review.
- Tindakan: membandingkan ulang worksheet keputusan dengan `Authorization-Capability-Discovery.md` dan `Decision-Log.md`. Memindahkan keputusan yang sudah disetujui dari pertanyaan terbuka ke bagian fakta: superadmin global scope/scope administration, audit read superadmin-only, dan tidak ada grant operasional untuk role lain saat ini. Menghapus dua pertanyaan duplikat agar pemilik hanya diminta memutuskan capability cohort serta kebijakan akun/scope yang memang belum ada.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada secret dibaca.
- SQL/command tersanitasi: review statis role worksheet, Decision Log, dan paket Phase 0C; `git diff --check`.
- Hasil pengujian aktual: dokumentasi dibandingkan terhadap keputusan tercatat; `git diff --check` lulus. Tidak ada test/build dijalankan.
- Keputusan teknis: keputusan eksplisit owner tidak diminta ulang. Persamaan role tidak diartikan sebagai capability grant; superadmin-only policy dipertahankan sesuai keputusan sebelumnya.
- Risiko/kendala: fixture lifecycle/TTR, area/Workzone crosswalk, account activation/effective-scope parity, field retention, serta source snapshot registration masih memerlukan bukti/keputusan eksternal.
- Rollback: revert pembaruan paket dan entry Handover; tidak ada source/app/schema/data effect.
- Langkah berikutnya: input yang tersisa tercantum di paket; Phase 0C exit review baru dapat dilakukan setelah input dan validasi fixture tersedia. Pesan commit: `docs(phase-0c): reconcile approved role policy in decision packet`.

## 2026-11-27 — Run documented incident normalization contract tests

- Phase: Phase 0C — locally testable incident identity contract (partial evidence; no migration).
- Tindakan: meninjau implementasi dan test existing `packages/contracts/src/incident.ts` untuk memastikan batas yang diuji sesuai mapping (ASCII-only trim/uppercase, max 100, reject coercion/Unicode/invalid characters, idempotence), lalu menjalankan test file targeted. Memperbarui Phase 0C sebagai bukti terbatas.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: `bun test packages/contracts/src/incident.test.ts`; `git diff --check`.
- Hasil pengujian aktual: 2 tests passed, 0 failed, 11 expectations. Test memvalidasi primitive normalizer saja, bukan dataset atau transformasi migrasi.
- Keputusan teknis: pertahankan bukti normalisasi terpisah dari collision/eligibility disposition. Tes tidak meluluskan snapshot migration, source key collision review, atau field archive policy.
- Risiko/kendala: C0C-01–04 dan keputusan/approval field C0C-05 serta snapshot registration C0C-06 belum tertutup. Tidak ada database/source data terlibat.
- Rollback: revert dua pembaruan dokumentasi; source/test tidak berubah.
- Langkah berikutnya: selesaikan exit checklist paket setelah fixture dan keputusan owner tersedia; jangan memulai ETL hanya berdasarkan test normalizer. Pesan commit: `test(phase-0c): verify documented incident normalization contract`.

## 2026-11-27 — Add product-field dependency evidence to Phase 0C packet

- Phase: Phase 0C — historical field disposition discovery (evidence preparation; no policy decision).
- Tindakan: menambahkan tabel jejak candidate field/dependency untuk Ticket Management, Semesta, Rekap Workorder, dan Detail WO HI berdasarkan PRD/Phase 0B. Menandai secara eksplisit bahwa legacy consumer adalah bukti risiko kehilangan kegunaan, bukan persetujuan retensi, aturan KPI, atau sumber fakta upstream.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada record legacy dibaca.
- SQL/command tersanitasi: review `docs/PRD.md`, `docs/Phase-0B-Discovery.md`, dan `docs/Legacy-Field-Mapping.md`; `git diff --check`.
- Hasil pengujian aktual: validasi editorial terhadap sumber dokumentasi; `git diff --check` lulus. Tidak ada code test/build dijalankan.
- Keputusan teknis: field dependencies didokumentasikan per menu untuk membantu pemilik mengisi disposition 84-field; nilai bisnis, retention, access, atau eligibility tidak disimpulkan.
- Risiko/kendala: exact query-level usage dan actual row/value semantics belum diverifikasi pada snapshot MySQL terdaftar. C0C-05 tetap belum lulus; C0C-01–04 dan source registration C0C-06 juga terbuka.
- Rollback: revert tabel tambahan dalam packet dan entry handover; tidak ada source/schema/data effect.
- Langkah berikutnya: pemilik memilih disposition dan field policy berdasar bukti; lakukan query-level dependency/data reconciliation hanya pada target source terdaftar. Pesan commit: `docs(phase-0c): map product field dependencies for owner review`.

## 2026-11-27 — Profile registered local MySQL aggregates for Phase 0C

- Phase: Phase 0C — Workzone identity and legacy effective-scope aggregate validation.
- Tindakan: meregistrasikan `dompis_db` lokal sebagai target discovery read-only dengan provenance data tidak diketahui, batas tabel/query, larangan DML/DDL, dan penegasan bukan snapshot migrasi. Memverifikasi sesi MySQL dan menjalankan metadata/aggregate SELECT untuk enam drift kolom, seluruh key Workzone, serta union grant junction + direct FK. Output hanya berisi metadata dan angka agregat; tidak ada nilai ticket, nama user, atau identifier yang ditampilkan. Memperbarui status C0C-03/04/06, paket keputusan, Database Access, dan ADR-047.
- File berubah: `docs/Database-Access.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: MySQL 8.0.46 lokal loopback `127.0.0.1:3306/dompis_db`, container `mysql_baru`; identity efektif `root@%`. Data provenance belum diklasifikasi. Seluruh query dalam `START TRANSACTION READ ONLY`, session max execution time 8 detik, lalu `ROLLBACK`; tidak ada write/schema effect.
- SQL/command tersanitasi: `node /private/tmp/dompis-phase0c-profile.js`; identity `SELECT DATABASE(), @@hostname, @@port, CURRENT_USER(), VERSION()`; `INFORMATION_SCHEMA.COLUMNS` untuk enam kolom; grouped normalized-key aggregate pada `ticket.workzone` dan `service_area.nama_sa`; CTE leaf expansion dari empat junction + direct user FKs. Script memuat credential dari local env internal, tidak mencetaknya, dan memaksa guard protocol/loopback/port/database.
- Hasil pengujian aktual: target identity cocok. MySQL type drift terkonfirmasi: `reported_date_dt` DATETIME, `classification_flag` VARCHAR(50), `onu_rx` VARCHAR(50), `status_manja` VARCHAR(100), `validation_flagged_at` DATETIME(6), `ttr_deadline_at` DATETIME. Seluruh 393 normalized nonblank master keys unik; 391/465 ticket keys match, 74 unmatched (7.171 ticket rows), 47 blank/null. Scope: 17.969 junction pairs, 611.066 direct-FK pairs, 16.139 overlap, union 612.896 pairs/4.085 users; 13/4.098 users tidak memiliki leaf pada gabungan tersebut. `git diff --check` lulus. Ini bukan benchmark atau test suite.
- Keputusan teknis: byte-exact normalized direct matching tampak cukup untuk master keys yang ada; alias table tidak dibutuhkan untuk key unik. Tetap jangan menganggap `nama_sa` sebagai kode Workzone resmi tanpa dictionary/owner confirmation. User scope counts adalah baseline agregat semua akun; bukan authorization parity dan bukan izin aktivasi.
- Risiko/kendala: koneksi menggunakan `root@%` yang overprivileged, dibatasi lewat target guard dan read-only transaction; buat role read-only khusus sebelum ETL. Sumber bukan snapshot konsisten yang terdaftar, role/global exceptions dan per-user target parity belum direkonsiliasi. Tidak ada database row yang berubah.
- Rollback: query sudah di-rollback; hapus target discovery registration/ADR dan catatan angka agregat jika hasil dianggap invalid. Tidak ada DB rollback. Skrip sementara `/private/tmp/dompis-phase0c-profile.js` tidak berisi secret atau data hasil query.
- Langkah berikutnya: owner mengesahkan Workzone dictionary/crosswalk dan privilege/account policy; sediakan source snapshot konsisten plus least-privilege migration role; lengkapi field disposition dan NOSSA closed/reopen/time/TTR evidence sebelum exit gate. Pesan commit: `docs(phase-0c): profile workzone and legacy scope aggregates`.

## 2026-11-27 — Reconcile current PostgreSQL development target registration

- Phase: Phase 0C/3A — C0C-06 PostgreSQL target identity revalidation.
- Tindakan: menjalankan read-only `psql` metadata query ke `dompis_v3` dan `dompis_v3_dev`. Memastikan `dompis_v3` aktif sebagai PostgreSQL 18.7 lokal dengan role `pakbreng`; `dompis_v3_dev` tidak ada. Memperbarui target registry dan readiness docs agar probe lama tidak disalahartikan sebagai keadaan database sekarang.
- File berubah: `docs/Database-Access.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Handover.md`.
- Database target: metadata saja pada local PostgreSQL socket/database `dompis_v3`, role `pakbreng`; koneksi ke nama DB yang tidak ada `dompis_v3_dev` gagal sebelum query. Tidak ada row count, DDL, atau DML dijalankan.
- SQL/command tersanitasi: `psql -X -d dompis_v3 -Atc 'SELECT current_database(), inet_server_addr(), inet_server_port(), current_user, version()'`; query sama pada `dompis_v3_dev` menghasilkan `database does not exist`; `git diff --check`.
- Hasil pengujian aktual: identitas `dompis_v3`, PostgreSQL 18.7, role `pakbreng` terkonfirmasi; `dompis_v3_dev` absent. `git diff --check` lulus. Tidak ada test suite dijalankan.
- Keputusan teknis: dokumentasikan `dompis_v3` sebagai persistent local dev target; jangan reset dan jangan anggap empty/disposable. PostgreSQL role privilege, dedicated migration role, current row counts, dan restore rehearsal belum diverifikasi.
- Risiko/kendala: readiness record lama menyebut `dompis_v3_dev` sebagai target probe; catatan historis dipertahankan namun diklarifikasi addendum. C0C-06 tetap partial.
- Rollback: revert perubahan registry/readiness docs; tidak ada database rollback karena hanya SELECT metadata.
- Langkah berikutnya: verifikasi backup/restore pada target terisolasi dan least-privilege migration role setelah snapshot source/owner policy tersedia. Pesan commit: `docs(phase-0): register current local PostgreSQL target`.

## 2026-11-27 — Carry verified geography and scope evidence into migration gates

- Phase: Phase 0C/3A — consolidate current read-only aggregate evidence.
- Tindakan: memperbarui owner packet dengan hasil uniqueness/matching Workzone terakhir serta memperbarui Phase 3A readiness untuk memakai baseline direct-FK + junction scope, bukan hanya junction-only count lama. Tetap menandai official code identity, parent crosswalk, unmatched keys, role exceptions, dan per-user parity sebagai unresolved.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada query baru; merujuk hasil read-only MySQL 8.0.46 lokal `dompis_db` yang dicatat pada entry Handover sebelumnya.
- SQL/command tersanitasi: pembandingan dokumentasi Phase 0C/3A; `git diff --check`.
- Hasil pengujian aktual: konsistensi angka dan label blockers direview; `git diff --check` lulus. Tidak ada test/build dijalankan.
- Keputusan teknis: bukti uniqueness/matching adalah aggregate profile, bukan owner crosswalk. Scope union mencakup semua user row tanpa active filter dan belum mengimplementasikan global/role exceptions; jangan menggunakannya untuk migrasi atau aktivasi.
- Risiko/kendala: Phase 3A tetap diblokir snapshot, role, retention, lifecycle, crosswalk, serta authorization parity gates.
- Rollback: revert perubahan readiness/paket dan entry Handover; tidak ada DB/source-code rollback.
- Langkah berikutnya: tunggu dictionary/crosswalk, account/capability decisions, per-field disposition, sanitized NOSSA closed/reopen fixture, dan source snapshot terdaftar. Pesan commit: `docs(phase-3a): refresh geography and scope readiness evidence`.

## 2026-11-27 — Reconcile known database registrations in Phase 0C owner packet

- Phase: Phase 0C — C0C-06 evidence reconciliation.
- Tindakan: mengisi bagian registrasi sumber/target pada owner packet menggunakan identitas non-secret yang sudah terverifikasi dan status snapshot/role/restore yang benar-benar diketahui. Memastikan paket tidak meminta pemilik mengulang identitas yang sudah tercatat, sekaligus memisahkan registrasi discovery dari otorisasi sumber migrasi.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada koneksi/query baru. Mengacu pada hasil terdahulu MySQL 8.0.46 lokal `dompis_db` dan PostgreSQL 18.7 lokal `dompis_v3`; tidak ada database yang berubah.
- SQL/command tersanitasi: pemeriksaan silang `Database-Access.md`, Phase 0C packet, dan Handover; `git diff --check`.
- Hasil pengujian aktual: dokumen kini mencatat MySQL sebagai discovery-only dengan provenance unclassified dan principal `root@%`; snapshot konsisten tidak terdaftar. PostgreSQL `dompis_v3` terdaftar untuk metadata/synthetic access, privilege role belum diverifikasi; `dompis_v3_dev` absent. Restore rehearsal belum dilakukan. `git diff --check` lulus; tidak ada test suite dijalankan.
- Keputusan teknis: identitas database yang telah diketahui diperlakukan sebagai fakta registrasi; status snapshot, kewenangan migrasi, hak role, dan rehearsal tetap open sampai terdapat artefak, tidak ditebak.
- Risiko/kendala: C0C-06 belum lulus; `root@%` terlalu luas untuk proses migrasi, source provenance belum terklasifikasi, dan target dev bersifat persisten sehingga tidak boleh di-reset sebagai latihan.
- Rollback: revert perubahan pada tabel C0C-06 dan entry Handover; tidak ada database rollback.
- Langkah berikutnya: pemilik/DBA menyediakan snapshot konsisten dan role read-only terbatas, role migrasi PostgreSQL non-superuser, serta target restore terisolasi dengan bukti backup/restore. Pesan commit: `docs(phase-0c): reconcile database registration evidence`.

## 2026-11-27 — Recheck legacy NOSSA evidence for Phase 0C

- Phase: Phase 0C — C0C-01 static evidence review.
- Tindakan: mencari ulang kontrak, fixture, dan implementasi NOSSA pada checkout legacy secara read-only. Mengonfirmasi bahwa kode bridge dan dokumentasi teknis legacy hanya membuktikan asumsi/perilaku client terdahulu, bukan kontrak server berwenang; temuan overflow replay yang sudah ada di `Technical-Debt-Audit.md` sesuai dengan urutan implementasi (`yield` halaman sebelum overflow check dan recursive split). Tidak ditemukan artefak OpenAPI versioned atau fixture closed/reopen baru.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada database diakses.
- SQL/command tersanitasi: `rg -n -i "nossa-closed|nossa_closed|/nossa|nossa" ...` dan pembacaan read-only `dompis_v2/lib/external-db/qosmic-bridge/{nossa,types,window-planner,client}.ts`; pencarian artifact OpenAPI/fixture pada legacy checkout dan v3 docs.
- Hasil pengujian aktual: audit file berhasil; beberapa path pencarian opsional tidak ada pada checkout legacy dan `rg` melaporkannya, lalu pencarian dilakukan pada path yang benar. Tidak ada test suite atau endpoint call dijalankan. Tidak ada kontrak/fixture berwenang baru yang ditemukan.
- Keputusan teknis: perilaku client lama tidak dipromosikan menjadi fakta kontrak upstream dan tidak akan dipindahkan ke v3. C0C-01 tetap terbuka sampai tersedia OpenAPI resmi/fixture sanitasi dari pemilik atau upstream.
- Risiko/kendala: tanpa fixture closed/reopen, pagination tie/page drift, completeness, dan lifecycle tidak dapat divalidasi; Phase 0C exit gate tetap tertahan.
- Rollback: hapus entry Handover ini; tidak ada source, database, atau runtime effect.
- Langkah berikutnya: pemilik menyediakan versi OpenAPI resmi dan fixture `/nossa-closed` serta incident reopen yang sudah disanitasi, atau menautkan lokasi artefak otoritatif yang telah disetujui. Pesan commit: `docs(phase-0c): revalidate legacy NOSSA contract evidence`.

## 2026-11-27 — Search untracked NOSSA contract artifacts

- Phase: Phase 0C — C0C-01 artifact completeness recheck.
- Tindakan: melakukan file-name inventory termasuk hidden/ignored/untracked paths pada repository v3 dan legacy reference, sambil mengecualikan dependency/build/vendor/Git directories. Tidak membaca file environment, token, atau payload. Temuan `openapi.md` pada skill lokal hanya dokumentasi library Elysia, bukan kontrak NOSSA.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada database diakses.
- SQL/command tersanitasi: `rg --files --hidden --no-ignore` dengan exclusions `node_modules`, `vendor`, `.git`, `.svelte-kit`, `build`, `dist`, lalu filter nama OpenAPI/Swagger/NOSSA/fixture/contract/closed/reopen dan YAML.
- Hasil pengujian aktual: tidak ditemukan file kontrak OpenAPI/Swagger NOSSA atau fixture sanitized `/nossa-closed`/reopen pada kedua checkout; hasil yang cocok hanya kode adapter, endpoint pencarian legacy, compiled build artifacts, serta referensi OpenAPI milik skill Elysia. V3 working tree bersih pada awal inspeksi; tidak ada test suite dijalankan.
- Keputusan teknis: artefak compiled/legacy implementation dan skill documentation tidak memenuhi bukti upstream berwenang C0C-01.
- Risiko/kendala: C0C-01 tetap tidak dapat diverifikasi tanpa artefak dari pemilik/upstream; user tidak mengizinkan live endpoint call dengan anggaran dan kredensial yang terdaftar.
- Rollback: hapus entry Handover ini; tidak ada database/source/runtime effect.
- Langkah berikutnya: pemilik menambahkan atau menunjuk versi OpenAPI resmi beserta fixture closed/reopen yang disanitasi. Setelah diterima, validasi schema, null/missing, envelope, timestamps, paging, dan completeness tanpa memakai fixture berisi PII.
- Pesan commit: `docs(phase-0c): record contract artifact search result`.

## 2026-11-27 — Record owner status lifecycle and reopen rule

- Phase: Phase 0C — C0C-02 owner decision update.
- Tindakan: mencatat keputusan pemilik bahwa `NEW`, `DRAFT`, `ANALYSIS`, `PENDING`, `BACKEND` berarti lifecycle open; `FINALCHECK`, `RESOLVED`, `MEDIACARE`, `SALAMSIM`, `CLOSED` berarti closed; status closed yang kemudian berubah ke status open untuk incident yang sama berarti reopen. Memperbarui aturan bisnis, packet pemilik, Phase 0C status dan ADR-048. Daftar dianggap enumerasi yang diberikan, bukan jaminan exhaustive.
- File berubah: `docs/Business-Rules.md`, `docs/Decision-Log.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses.
- SQL/command tersanitasi: review silang docs terkait dan `git diff --check`.
- Hasil pengujian aktual: mapping status dan reopen rule konsisten tercatat; `git diff --check` lulus. Tidak ada test suite atau golden fixture dibuat karena respons upstream untuk membuktikan transisi belum tersedia.
- Keputusan teknis: status/resource endpoint tidak dicampur; perubahan ke lifecycle closed/open mengikuti mapping owner hanya untuk status yang disebut. Status lain, casing/normalisasi, closure timestamp, timezone, source conflict/version, history representation dan KPI eligibility tetap unknown/unapproved.
- Risiko/kendala: C0C-02 baru partially approved; C0C-01 fixture/OpenAPI dan aturan waktu/TTR/SLA/KPI serta gate phase lainnya masih memblokir completion.
- Rollback: revert ADR-048 dan mapping pada empat dokumen keputusan/requirement; tidak ada code/database rollback.
- Langkah berikutnya: validasi mapping dengan sanitized open/closed/reopen fixtures; minta definisi timestamp, unknown/new status handling dan source conflict sebelum aturan diterapkan atau dipakai menghitung report.
- Pesan commit: `docs(phase-0c): record owner lifecycle status mapping`.

## 2026-11-27 — Add synthetic lifecycle cases for owner-approved statuses

- Phase: Phase 0C — C0C-02 partial golden-rule coverage.
- Tindakan: menambahkan synthetic expected cases untuk seluruh 10 status yang disebut pemilik serta empat transisi same-incident, termasuk dua close→open reopen. Fixture menegaskan unlisted/null, casing, timestamp, conflict/version, source response shape, TTR/SLA, dan KPI belum ditetapkan; memperbarui readiness dan ADR-048 untuk membedakan contoh rule sintetis dari validasi sumber.
- File berubah: `docs/Phase-0C-Lifecycle-Golden-Fixture.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses.
- SQL/command tersanitasi: review silang aturan owner dan fixture sintetis; `git diff --check`.
- Hasil pengujian aktual: 10 status mapping examples dan 4 transition cases tercatat; fixture tidak memakai data pelanggan. `git diff --check` lulus. Tidak ada test suite dijalankan karena tidak ada implementasi domain yang diubah.
- Keputusan teknis: fixture ini meliputi hanya status enumerated owner-provided dan tidak dianggap bukti kontrak NOSSA atau kebijakan status lain.
- Risiko/kendala: C0C-02 masih partial; source-backed closed/reopen fixture, unknown status rule, timestamp/timezone, source precedence, TTR/SLA, KPI dan remaining Phase 0C gates tetap terbuka.
- Rollback: hapus fixture baru dan revert readiness/ADR/Handover references; tidak ada data/schema rollback.
- Langkah berikutnya: buat executable domain golden tests ketika status-list completeness/unknown handling dan source evidence diterima; validasi close→open dengan sanitized response fixture.
- Pesan commit: `docs(phase-0c): specify synthetic lifecycle golden cases`.

## 2026-11-27 — Cross-check legacy time, TTR, and SLA rules

- Phase: Phase 0C — C0C-02 legacy evidence reconciliation.
- Tindakan: membandingkan matriks `dompis_v2/docs/sla-ttr-matrix.md` dengan implementasi compliance, priority countdown, displayed Max TTR, MTTR, customer/type config, dan date parser; merangkum evidence serta perbedaan ke owner packet, `Business-Rules.md`, dan Phase 0C discovery. Mengidentifikasi perbedaan status: legacy `CLOSE_STATUS_VALUES` memasukkan `CLOSE`, sedangkan `OPEN_STATUS_VALUES` juga memuat `OPEN`; keduanya belum disebut dalam daftar status pemilik v3.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Business-Rules.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; legacy checkout dibaca read-only.
- SQL/command tersanitasi: `sed` pada `docs/sla-ttr-matrix.md`, `app/libs/tickets/ttr-comply.ts`, `app/libs/priority/ttr.ts`, `app/libs/tickets/effective.ts`, `app/libs/tickets/mttr.ts`, `app/config/customer-types.ts`, `app/config/jenis-tiket.ts`, `app/libs/ticket-utils.ts`, `app/utils/datetime.ts`; `rg` untuk referensi konsumsi.
- Hasil pengujian aktual: dikonfirmasi dari source bahwa compliance memakai `resolve_date` dan deadline threshold dengan equality `<=`; B2C customer type thresholds 3/6/12/24 jam; B2B type-specific/configured logic termasuk TOP OLO 4/7 dan K-tier 1,5/3,6/7,2, dengan SQM-CCAN work-hour 4 jam dan MANJA P1 booking+3 jam. Legacy parser menafsirkan input offsetless sebagai Asia/Jakarta. Priority countdown memakai bucket 3/6/3/36 jam; display Max TTR punya precedence berbeda; MTTR memakai reported→closed/resolve path. Matriks menyebut Indibiz 4 jam/Reseller 6 jam sedangkan executable config memberi 24 jam untuk keduanya. Tidak ada test suite dijalankan; bukti berupa static source inspection.
- Keputusan teknis: catat perilaku tersebut sebagai implementasi legacy, bukan persetujuan bisnis tunggal atau aturan v3. Raw TTR upstream tetap tanpa unit; resolve/closed timestamp mapping, KPI eligibility, dan denominator tidak disimpulkan dari kode lama.
- Risiko/kendala: pemilik perlu mengadjudikasi konflik matrix/config dan mengonfirmasi apakah `CLOSE` closed serta `OPEN` open di v3; ada beberapa definisi waktu yang dapat menghasilkan KPI berbeda jika dipilih tanpa sign-off.
- Rollback: revert ringkasan bukti pada owner packet, Business Rules, Phase 0C discovery dan entry ini; tidak ada source legacy, database, atau runtime effect.
- Langkah berikutnya: konfirmasi status `CLOSE`/`OPEN`; pilih atau koreksi threshold dan time metric per menu; tetapkan timestamp basis, timezone, eligibility/denominator, lalu buat source-backed golden fixtures.
- Pesan commit: `docs(phase-0c): reconcile legacy SLA and TTR evidence`.

## 2026-11-27 — Add Drizzle source_vlookup mapping schema

- Phase: Phase 0C/0D — classification dependency discovery and schema request.
- Tindakan: memeriksa model Prisma `sourceVlookup`, cache key families dan mapping path pada classifier legacy. Menambahkan schema Drizzle untuk `source_vlookup` dengan UUIDv7 PK dan delapan kolom mapping mengikuti tipe/batas legacy; mengekspor inferred select/insert types; membuat migration bernama `0004_source_vlookup.sql`; menyelaraskan schema-proposed SQL, Database, Phase 0D readiness, owner decision packet, Decision Log ADR-049 dan handover. Ticket rows tetap menyimpan hasil klasifikasi tanpa FK ke mapping mutable.
- File berubah: `packages/db/src/schema.ts`, `packages/db/src/index.ts`, `packages/db/drizzle/0004_source_vlookup.sql`, `packages/db/drizzle/meta/0004_snapshot.json`, `packages/db/drizzle/meta/_journal.json`, `docs/Database.md`, `docs/schema-proposed.sql`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada koneksi atau DDL database; migration hanya dibuat sebagai file dan tidak diaplikasikan ke PostgreSQL `dompis_v3` yang persistent.
- SQL/command tersanitasi: `bunx drizzle-kit generate --config=packages/db/drizzle.config.ts --name=source_vlookup`; `bun run db:generate`; `bun run typecheck`; `git diff --check`.
- Hasil pengujian aktual: Drizzle mengenali 20 tabel, termasuk `source_vlookup` (9 kolom, 0 index/FK); regenerasi kedua menghasilkan `No schema changes, nothing to migrate`; workspace web/API/worker typecheck lulus tanpa error/warning; `git diff --check` lulus. Tidak ada unit/integration tests dijalankan.
- Keputusan teknis: gunakan nama fisik `source_vlookup` sesuai domain/request; pertahankan field dan nullable semantics dari legacy Prisma, ganti autoincrement row ID dengan UUIDv7; tidak menambah natural-key uniqueness/indexes sebelum actual mapping duplicate/normalization audit, serta tidak seed/import data pada pekerjaan schema-only ini.
- Risiko/kendala: schema tidak membuat classifier berfungsi dengan sendirinya. Mapping dataset, key normalization/uniqueness, classifier precedence/overrides, rule version, dan business approval masih harus diselesaikan; `jenis_tiket_1/2` tidak boleh diturunkan dari table sebelum mapping itu disahkan.
- Rollback: hapus export/type/tabel Drizzle, migration/snapshot/journal entry `0004`, dan revert dokumen yang diperbarui. Tidak ada database rollback karena DDL tidak dieksekusi.
- Langkah berikutnya: lanjutkan C0C-05 dengan memvalidasi isi `source_vlookup` pada source terdaftar atau owner-approved mapping fixture; tentukan unique lookup keys dan classifier version sebelum menambahkan index/seed/domain resolver. Minta konfirmasi apakah legacy `OPEN`/`CLOSE` masuk status groups v3.
- Pesan commit: `feat(db): add source vlookup mapping schema`.

## 2026-11-27 — Reorganize owner-relayed classification and TTR evidence

- Phase: Phase 0C — C0C-02/C0C-05 discovery clarification.
- Tindakan: menyusun satu referensi terstruktur untuk provenance, alur classifier/`source_vlookup`, inventory jenis tiket, threshold B2C/B2B yang dilaporkan, clock dan metrik TTR yang berbeda, anomali, serta checklist rekonsiliasi. Menautkan referensi dari Business Rules, owner decision packet, dan discovery report. Membandingkan angka yang disampaikan pemilik (sekitar 2,67 juta) dengan hasil discovery lokal terdahulu (1.108.814) dan menandai perbedaan sebagai belum direkonsiliasi.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md` (baru), `docs/Business-Rules.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah; angka dari agent lain dicatat sebagai laporan owner yang belum direproduksi.
- SQL/command tersanitasi: `rg` pada dokumentasi untuk mencocokkan baseline row count dan bagian TTR; `git diff --check`.
- Hasil pengujian aktual: nilai jenis_tiket_1 yang dilaporkan berjumlah aritmetis 1.072.690; tidak ada query data baru atau test suite. `git diff --check` lulus.
- Keputusan teknis: pisahkan laporan sekunder dari temuan kode yang sebelumnya diperiksa; pisahkan compliance, priority countdown, display Max TTR, dan MTTR; jangan menggunakan count atau threshold sebagai baseline/aturan v3 sebelum validasi sumber serta sign-off.
- Risiko/kendala: populasi 2,67 juta vs 1.108.814 belum direkonsiliasi; exact predicates dan snapshot laporan tidak tersedia; fallback customer_type berbeda antar display/compliance; conflict Indibiz/Reseller, source_vlookup key integrity, timezone, eligibility dan KPI masih terbuka.
- Rollback: revert referensi baru dan tautan/ringkasan yang diperbarui; tidak ada perubahan schema, data, atau runtime.
- Langkah berikutnya: rekonsiliasi identitas source/snapshot dan SQL agregat; validasi actual source_vlookup rows/key semantics; minta keputusan owner untuk konflik threshold dan definisi setiap metrik sebelum menulis fixture bisnis atau implementasi classifier.
- Pesan commit: `docs(phase-0c): organize legacy classification and TTR evidence`.

## 2026-11-27 — Clarify classification counts as snapshot-only evidence

- Phase: Phase 0C — C0C-02/C0C-05 evidence interpretation.
- Tindakan: mengikuti arahan pemilik bahwa jumlah per `jenis_tiket_1` bergantung pada populasi ticket. Menandai distribusi tersebut sebagai profil snapshot yang dilaporkan, bukan jumlah target tetap atau acceptance criteria live; menjelaskan bahwa rekonsiliasi hanya sah untuk source snapshot, predicates, eligibility, dan rule version yang sama. Memperjelas owner packet.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah.
- SQL/command tersanitasi: perubahan dokumentasi; `git diff --check`.
- Hasil pengujian aktual: `git diff --check` lulus; tidak ada test suite atau query database.
- Keputusan teknis: angka distribusi boleh membantu rekonsiliasi populasi historis yang identik dan tervalidasi, tetapi tidak mengikat jumlah ticket di masa depan. Delta pada snapshot sama diselidiki, bukan dikoreksi paksa agar cocok.
- Risiko/kendala: provenance dan predicates laporan yang dikirim agent lain belum tersedia; row count-nya masih berbeda dari audit lokal dan tidak dapat digunakan untuk migration acceptance saat ini.
- Rollback: kembalikan penjelasan snapshot-only di dua dokumen tersebut; tidak ada perubahan data/schema/runtime.
- Langkah berikutnya: gunakan baseline aggregate hanya setelah snapshot immutable dan query/predicate yang sama tersedia; jika tidak, lakukan validasi rekonsiliasi berdasarkan sumber dan populasi yang terdaftar.
- Pesan commit: `docs(phase-0c): clarify classification counts as snapshot profile`.

## 2026-11-27 — Audit legacy source_vlookup determinism

- Phase: Phase 0C — C0C-05 classifier and mapping discovery.
- Tindakan: membaca read-only model Prisma, seed script, dan classifier `source_vlookup` pada legacy checkout. Mencatat bahwa lookup indexes tidak unique, classifier membangun Map tanpa query ordering, duplicate normalized keys dapat overwrite menurut urutan hasil, key normalization tidak seragam, dan direct overrides mendahului lookup. Memperbarui reference, owner packet, dan status C0C-05.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada koneksi database; hanya source code/seed legacy dibaca dari checkout reference. Tidak ada query atau seed yang dijalankan.
- SQL/command tersanitasi: `rg` untuk lokasi model, seed, dan classifier; `sed` untuk baca source secara read-only; `git diff --check`.
- Hasil pengujian aktual: temuan statis terkonfirmasi pada model (ordinary non-unique indexes), `findMany` tanpa ordering, serta penulisan key ke Map. `git diff --check` dijalankan pada akhir pekerjaan; test suite tidak dijalankan karena dokumentasi-only.
- Keputusan teknis: jangan membawa seed/query/classifier lama ke v3. Ukur duplicate key per lookup family memakai canonicalization yang akan disetujui; selesaikan konflik dan tentukan precedence versioned sebelum menetapkan unique constraints/indexes atau classifier.
- Risiko/kendala: tidak dapat memastikan isi deployed mapping atau actual duplicate counts dari checkout. Database-Access.md saat ini membatasi discovery agregat MySQL pada tabel ticket/master/user scopes, tidak `source_vlookup`; provenance/mapping fixture yang disetujui tetap dibutuhkan.
- Rollback: revert catatan dan referensi dokumentasi; tidak ada perubahan data, schema, atau runtime.
- Langkah berikutnya: minta atau daftarkan sumber mapping terotorisasi (sanitized approved fixture atau perluasan allowlist metadata/agregat), kemudian lakukan profiling bounded dan susun golden fixtures owner-reviewed.
- Pesan commit: `docs(phase-0c): audit legacy vlookup determinism`.

## 2026-11-27 — Profile checked-in legacy vlookup seed

- Phase: Phase 0C — C0C-05 static mapping evidence.
- Tindakan: mem-parse seed `source_vlookup` secara statis tanpa menjalankan SQL/seed; menghitung total row dan duplikasi per keluarga key setelah trim+uppercase, hanya mencetak aggregate counts. Memperjelas dokumen bahwa duplicate Map overwrite adalah risiko jika duplicate ada pada deployed table, bukan temuan duplicate pada seed yang diperiksa.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Handover.md`.
- Database target: tidak ada database dikoneksikan; data berasal dari seed code dalam legacy checkout.
- SQL/command tersanitasi: parser read-only atas tuple literal `seed-source-vlookup.ts`; `git diff --check`.
- Hasil pengujian aktual: seed script memuat 134 rows; 134 distinct `value_id`, 19 populated/distinct `customer_type_key`, 40 populated/distinct `realm_b2b`; tidak ada duplicate key groups atau konflik output untuk tiga key families dengan trim+uppercase. Pemeriksaan ini adalah profile seed saja, bukan deployed DB profile. `git diff --check` lulus; tidak ada test suite.
- Keputusan teknis: seed statis memberi kandidat bukti yang lebih baik untuk constraint, tetapi tidak cukup untuk menambah constraint/menjalankan import sebelum mapping yang benar-benar digunakan dan pemilik menyetujuinya.
- Risiko/kendala: record aktual table MySQL tidak diprofil karena `source_vlookup` belum masuk bounded query allowlist pada `Database-Access.md`; seed dapat berbeda dari isi database.
- Rollback: revert profile dan penjelasan di referensi/handover; tidak ada efek database/schema/runtime.
- Langkah berikutnya: dapatkan sanitized approved mapping fixture atau daftarkan query agregat `source_vlookup` pada access runbook; lalu bandingkan dengan seed dan putuskan constraints serta mapping version.
- Pesan commit: `docs(phase-0c): profile legacy vlookup seed evidence`.

## 2026-11-27 — Profile registered local source_vlookup aggregates

- Phase: Phase 0C — C0C-05 bounded mapping integrity audit.
- Tindakan: memperluas allowlist discovery secara terbatas pada `source_vlookup` untuk metadata dan agregat saja, tanpa row-level mapping output. Memverifikasi target guard lalu menjalankan transaksi read-only dengan timeout untuk total row/key cardinality, duplicate/conflicting-output groups, dan metadata kolom/index. Tidak melakukan SELECT nilai mapping, DML, DDL, atau import.
- File berubah: `docs/Database-Access.md`, `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: MySQL 8.0.46 lokal `dompis_db`, host loopback port 3306, database/server identity diverifikasi; effective role `root@%` (overprivileged); data provenance tetap unclassified.
- SQL/command tersanitasi: `START TRANSACTION READ ONLY`; statement timeout 5s; `COUNT(*)`, `COUNT(DISTINCT value_id)`, distinct normalized-key counts; grouped duplicate/excess/conflicting-output aggregates untuk `value_id → jenis_tiket`, `customer_type_key → jenis_tiket_2_val`, `realm_b2b → flag_1`; agregat metadata `information_schema.statistics/columns` dengan parameter schema/table; `ROLLBACK`.
- Hasil pengujian aktual: live table 135 rows, 135 distinct/populated `value_id`, 20 populated/distinct customer-type keys, 40 populated/distinct realm keys; duplicate groups/excess rows/output conflicts masing-masing 0 pada ketiga lookup families; 9 columns, 6 indexes (1 unique, 5 non-unique). Perbandingan dengan static seed (134 rows, 19 customer-type keys, 40 realm keys) membuktikan aggregate berbeda, tetapi nilai/baris pembeda tidak diambil. Percobaan pertama atas query duplicate aggregate mengalami SQL parse/grouping errors dan tidak menghasilkan data; query diperbaiki lalu berhasil. Tidak ada test suite. `git diff --check` dijalankan setelah dokumentasi final.
- Keputusan teknis: profile ini hanya bukti aggregate untuk live local table pada saat query, bukan approval mapping authority, migration snapshot, atau classifier behavior. Jangan menyamakan database mapping dengan seed sampai owner menetapkan sumber yang benar.
- Risiko/kendala: root credential tetap overprivileged; data provenance tidak diketahui; mapping actual berbeda dari seed; local counts tidak menjawab semantic meaning atau rule precedence. No data/credential values recorded.
- Rollback: tidak ada database changes (read-only transaction rolled back); untuk dokumentasi, revert allowlist extension and aggregate notes if scope should be withdrawn.
- Langkah berikutnya: pemilik menetapkan authoritative mapping source/versi dan normalization/override contract; validasi fixture golden; lanjutkan keputusan lain Phase 0C (NOSSA closed/reopen evidence, time/TTR/KPI, geography crosswalk, field retention and source snapshot/restore gates).
- Pesan commit: `docs(phase-0c): profile registered vlookup aggregates`.

## 2026-11-27 — Apply owner clarifications and simplify legacy schema gates

- Phase: Phase 0C — C0C-01 through C0C-06 clarification and migration readiness.
- Tindakan: menanggapi koreksi pemilik bahwa status/reopen, sumber `source_vlookup`, role policy, dan penggantian Reseller→Indibiz sudah ditetapkan. Menyelaraskan ADR-050, Business Rules, discovery/owner packet, TTR reference, lifecycle fixture, field mapping, dan Phase 0D readiness. Memeriksa model Prisma legacy untuk parent relation wilayah, kolom ticket, scope langsung/junction, source lookup, dan tabel lama raw/projection.
- File berubah: `docs/Decision-Log.md`, `docs/Business-Rules.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Lifecycle-Golden-Fixture.md`, `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Legacy-Field-Mapping.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses pada pekerjaan koreksi dokumentasi ini; legacy Prisma/source code dibaca read-only. Profil MySQL `source_vlookup` yang sudah dicatat di entry sebelumnya tetap aggregate-only.
- SQL/command tersanitasi: `sed`/`rg` read-only pada `dompis_v2/prisma/schema.prisma`, mapping docs, classifier docs, dan role scope helper; `git diff --check`.
- Hasil pengujian aktual: schema menunjukkan old hierarchy `region → branch → area → service_area`, tetapi Region tidak memiliki parent-area FK; ticket `workzone` berupa string dan ticket menyimpan 84 scalar fields; user scope tersebar di direct FK dan empat junction tables; source lookup menjadi classifier input; old raw/projection objects tidak dibawa ke v3. Tidak ada test suite/DB query pada pekerjaan ini. `git diff --check` lulus setelah perubahan final.
- Keputusan teknis: lifecycle exact lists and reopen rule are settled; unlisted statuses stay unknown; former Reseller output maps to Indibiz. Use executable 24h config as TTR parity candidate and retain 4h/6h matrix as stale discrepancy. `source_vlookup` live table is mapping authority; checked-in seed is secondary. All ticket rows with unmatched Workzone are retained with NULL FK/quality flag and excluded from ordinary scope; no user must manually disposition each row. Role decisions are settled; per-user scope parity is migration QA.
- Risiko/kendala: Phase 0C is still gated by one new Area parent mapping per legacy Region, retention period/PII archive approval, source snapshot provenance and restore/least-privilege evidence, plus NOSSA closed/reopen response fixture and upstream timestamp/version contract. These are stated simply in the owner packet; no repeated decisions for status mapping, role names, Reseller rename, or source_vlookup authority are requested.
- Rollback: revert ADR-050 and corresponding documentary clarifications; no source/schema/runtime/database change was made.
- Langkah berikutnya: collect (1) parent Area mapping, (2) archive retention rule, (3) classification of `dompis_db` as source copy vs production-consistent snapshot, and (4) sanitized closed/reopen fixture or approved NOSSA validation budget. Then finish the relevant validation checklist; do not run live API or create a source snapshot until its access/runbook conditions are met.
- Pesan commit: `docs(phase-0c): apply owner decisions and clarify migration gates`.

## 2026-11-27 — Remove stale source_vlookup decision gate

- Phase: Phase 0C — C0C-05 documentation consistency.
- Tindakan: memperbarui konsekuensi ADR-049 agar tidak lagi meminta keputusan pemilik tentang sumber mapping; ADR-050 sudah menetapkan legacy `source_vlookup` sebagai sumber otoritatif. Gate yang tersisa adalah snapshot konsisten terdaftar dan golden fixture untuk perilaku classifier.
- File berubah: `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada koneksi atau perubahan database.
- SQL/command tersanitasi: edit dokumentasi; `git diff --check`.
- Hasil pengujian aktual: `git diff --check` lulus; tidak ada test suite atau query database.
- Keputusan teknis: keputusan authority mapping dianggap selesai; persetujuan akses/snapshot dan validasi teknis isi mapping tetap terpisah.
- Risiko/kendala: provenance sumber lokal `dompis_db` belum disahkan sebagai snapshot migrasi yang konsisten.
- Rollback: revert perubahan wording ADR-049 dan catatan ini; tidak ada perubahan runtime/schema/data.
- Langkah berikutnya: lanjutkan Phase 0C dengan mengumpulkan hanya bukti yang benar-benar belum ada: parent Area per Region, retensi archive/PII, status snapshot sumber, dan fixture NOSSA closed/reopen.
- Pesan commit: `docs(phase-0c): close stale vlookup authority gate`.

## 2026-11-27 — Apply organization mapping clarification

- Phase: Phase 0C — C0C-03 organization mapping.
- Tindakan: mengikuti koreksi pemilik bahwa mapping struktur organisasi sudah diberikan dan yang dilakukan adalah pemetaan/rename level tabel. Menghapus permintaan crosswalk Area–Region per baris dari paket owner; mencatat ketiadaan `region.area_id` pada schema legacy sebagai discrepancy teknis yang harus direkonsiliasi dengan data master dan mapping yang telah disetujui.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Master-Data-Migration.md`, `docs/Handover.md`.
- Database target: tidak ada database dikoneksikan atau diubah.
- SQL/command tersanitasi: perubahan dokumentasi; `git diff --check`.
- Hasil pengujian aktual: `git diff --check` lulus; pencarian memastikan permintaan crosswalk per Region sudah dihapus; tidak ada test suite atau query database.
- Keputusan teknis: jangan meminta pemilik mengulang crosswalk; verifikasi tabel/parent aktual saat migration discovery dan laporkan discrepancy tanpa menebak grants atau relasi.
- Risiko/kendala: target hierarchy lima tingkat tetap harus konsisten dengan relasi master aktual; source Prisma lama tidak memiliki FK `region.area_id`.
- Rollback: revert klarifikasi dokumen ini; tidak ada perubahan data/schema/runtime.
- Langkah berikutnya: lanjutkan discovery menggunakan table mapping yang telah disetujui; crosswalk Workzone unmatched bukan syarat untuk menyimpan ticket history.
- Pesan commit: `docs(phase-0c): apply organization table mapping clarification`.

## 2026-11-27 — Refresh Phase 0C evidence and remove answered classifier gates

- Phase: Phase 0C — C0C-02/C0C-05/C0C-06 readiness.
- Tindakan: menghapus checklist yang meminta ulang otoritas `source_vlookup` dan rename `RESELLER`→`INDIBIZ`; mencatat pemeriksaan metadata PostgreSQL lokal dan memperbarui gate C0C-06/status Phase 0C sesuai bukti terbaru.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Database-Access.md`, `docs/Handover.md`.
- Database target: PostgreSQL lokal `dompis_v3`, PostgreSQL 18.7, socket lokal; read-only metadata query. Tidak ada DML/DDL.
- SQL/command tersanitasi: `SELECT current_database(), current_user, inet_server_addr(), inet_server_port(), version()`; cek privilege role aktif dari `pg_roles`; hitung tabel public; `SELECT uuidv7() IS NOT NULL`.
- Hasil pengujian aktual: target `dompis_v3`, role `pakbreng`, PostgreSQL 18.7; role memiliki SUPERUSER/CREATEDB/CREATEROLE/REPLICATION; 19 tabel public; native `uuidv7()` tersedia. `git diff --check` lulus. Tidak ada test suite.
- Keputusan teknis: jangan gunakan role superuser untuk runtime/ETL; source_vlookup authority dan label Indibiz dianggap diputuskan. Phase 0C tetap belum complete karena belum ada upstream closed/reopen fixture/contract, source timestamp/TTR unit semantics, field/archive retention approval, immutable source snapshot/least-privilege role, dan isolated restore rehearsal.
- Risiko/kendala: local MySQL provenance belum terklasifikasi dan role root overprivileged; PostgreSQL dev target persistent; tidak membuat role, snapshot, backup, atau database baru.
- Rollback: revert perubahan dokumentasi; tidak ada perubahan database atau aplikasi.
- Langkah berikutnya: lanjut hanya dari evidence yang dapat diberikan/diotorisasi: sanitized `/nossa-closed`+reopen contract, archive/PII retention policy, source snapshot provenance and isolated restore plan. Jangan menandai Phase 0C selesai sampai semua gate terverifikasi.
- Pesan commit: `docs(phase-0c): refresh evidence and answered gates`.

## 2026-11-27 — Record sanitized NOSSA open/closed sample and TTR maxima

- Phase: Phase 0C — C0C-01/C0C-02 contract evidence.
- Tindakan: menyimpan sepasang response incident lookup `/nossa` saat `BACKEND` dan `/nossa-closed` saat `CLOSED` sebagai fixture sintetis tersanitasi; merangkum perbedaan envelope/field casing, nilai null dan scalar types. Memperbarui lifecycle/contract evidence, rule registry, threshold reference dan ADR-051. Menegaskan daftar batas maksimum jam per jenis ticket sudah diberikan pemilik; `TTR_Customer`/`TTR_END_TO_END` adalah nilai ticket berjalan, bukan batas maksimum.
- File berubah: `docs/Phase-0C-NOSSA-Incident-Fixture-Sanitized.json` (baru), `docs/Phase-0C-Lifecycle-Golden-Fixture.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Business-Rules.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada live API call.
- SQL/command tersanitasi: validasi sintaks fixture dengan Python JSON parser; `git diff --check`; pencarian memastikan identifier pribadi/host yang diberikan tidak tertulis di fixture.
- Hasil pengujian aktual: `fixture_json_valid`; `git diff --check` lulus; pencarian string PII/host sample tidak menghasilkan kecocokan. Tidak ada test suite/API integration test.
- Keputusan teknis: fixture mempertahankan format response representative dan tipe/casing untuk field yang berubah, tetapi mengganti incident, nama, nomor layanan, user, workzone/witel, host, diagnostic/free text dengan nilai sintetis. Ia mendemonstrasikan open→closed, bukan close→reopen. Owner-provided maximum-close threshold list menjadi threshold input; source TTR fields tetap terpisah.
- Risiko/kendala: belum ada contoh same-incident closed→open, pagination/tie/window completeness evidence, raw TTR units/rounding, full 84-field archive/PII disposition, source snapshot approval, least-privilege role dan isolated restore evidence. Threshold application paths masih perlu golden fixtures.
- Rollback: hapus fixture sanitized dan revert perubahan docs/ADR-051; tidak ada perubahan runtime/schema/database.
- Langkah berikutnya: lanjutkan Phase 0C pada sisa kontrak teknis dan retensi/snapshot gates; jangan meminta ulang status lifecycle, source_vlookup, rename Indibiz, atau daftar maksimum jam TTR.
- Pesan commit: `docs(phase-0c): record sanitized NOSSA and TTR evidence`.

## 2026-11-27 — Trace legacy TTR calculation paths from source

- Phase: Phase 0C — C0C-02 legacy rule and KPI discovery.
- Tindakan: membaca langsung fungsi legacy compliance, customer/type SLA, priority countdown, displayed Max TTR, MTTR, serta dashboard consumer; membuat matriks aturan dan synthetic expected cases tanpa menyalin implementasi.
- File berubah: `docs/Phase-0C-TTR-Legacy-Path-Matrix.md` (baru), `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database atau API diakses; hanya checkout legacy read-only.
- SQL/command tersanitasi: `sed`/`rg` read-only terhadap `ttr-comply.ts`, `priority/ttr.ts`, `effective.ts`, `mttr.ts`, `customer-types.ts`, `jenis-tiket.ts`, `priority-rules.ts`, dan dashboard consumers.
- Hasil pengujian aktual: static source trace, tidak menjalankan test/build atau legacy code; tidak ada database query. `git diff --check` lulus dan fixture JSON valid.
- Keputusan teknis: legacy TTR memiliki aturan yang berbeda: compliance memakai resolve-vs-deadline, countdown REGULAR 36h, B2C compliance REGULER 24h, displayed Max TTR memakai fallback precedence tersendiri, dan MTTR memakai reported→resolve/closed. Batas maksimum yang owner kirim tidak ditanyakan ulang; NOSSA `TTR_Customer`/`TTR_END_TO_END` bukan threshold.
- Risiko/kendala: ini membuktikan perilaku legacy, bukan definisi KPI v3 final. Source unit/rounding, upstream offsetless timestamp semantics, report denominator/date range, archive/PII policy, consistent source snapshot, least privilege and restore rehearsal remain open.
- Rollback: revert matrix/link/status edits; no runtime/schema/data changes.
- Langkah berikutnya: continue Phase 0C on remaining archive/source contract and snapshot/restore gates; later implementation should add executable golden tests against approved synthetic cases.
- Pesan commit: `docs(phase-0c): map legacy TTR rule paths`.

## 2026-11-27 — Apply countdown and MTTR owner decisions; detail Max TTR precedence

- Phase: Phase 0C — C0C-02 business-rule clarification.
- Tindakan: mencatat keputusan countdown Reguler v3=24h (override 36h legacy) dan MTTR ditunda; membaca ulang Max TTR display implementation untuk memastikan syarat dan urutan booking/guarantee, lalu memperbarui ADR, rule registry, source matrix, owner packet dan Phase 0C status.
- File berubah: `docs/Decision-Log.md`, `docs/Business-Rules.md`, `docs/Phase-0C-TTR-Legacy-Path-Matrix.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database dikoneksikan; hanya source checkout legacy dibaca read-only.
- SQL/command tersanitasi: `sed`/`rg` pada `effective.ts`, `priority/ttr.ts`, dan `priority-rules.ts`.
- Hasil pengujian aktual: source menunjukkan booking valid menang lebih dulu dan memberi booking+3h tanpa cek guarantee/flag; jika booking tidak valid, `GUARANTEE` + raw flag P1/P+ memberi reported+3h. Countdown legacy Reguler 36h; keputusan v3 owner override 24h. Tidak ada test/build/API/DB query.
- Keputusan teknis: compliance tetap reported+maximum threshold dibanding resolve; countdown dan display Max TTR tetap jalur terpisah; MTTR dikeluarkan dari current phase/work scope.
- Risiko/kendala: report KPI/date definitions and source TTR unit semantics remain open; no code change is made in discovery phase.
- Rollback: revert ADR-052 and associated documentation changes; no schema/runtime/data rollback.
- Langkah berikutnya: continue Phase 0C only for remaining contract, archive-retention, source-snapshot and restore gates; do not reopen the decided countdown or MTTR scope.
- Pesan commit: `docs(phase-0c): set regular countdown and defer mttr`.

## 2026-11-27 — Reconcile active TTR checklist with owner decisions

- Phase: Phase 0C — C0C-02 status consistency.
- Tindakan: memperjelas bahwa legacy 36h hanya bukti perilaku lama; v3 countdown Reguler=24h. Menandai MTTR deferred agar tidak menjadi gate/fitur aktif; mempertahankan uraian legacy hanya sebagai referensi. Memperbarui owner packet dan contract checklist.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database/API diakses.
- SQL/command tersanitasi: `rg` untuk memeriksa konflik 36h/MTTR; `git diff --check`.
- Hasil pengujian aktual: target docs menunjukkan 36h hanya sebagai legacy comparator dan 24h sebagai v3 rule; MTTR tidak lagi aktif gate. `git diff --check` lulus; tidak ada test suite.
- Keputusan teknis: countdown dan maximum-close compliance threshold adalah dua konsep, meskipun Reguler keduanya kini 24h; Max TTR display memakai prioritas booking/guarantee tersendiri.
- Risiko/kendala: sisa Phase 0C source snapshot, archive retention, NOSSA ordering/pagination, dan raw measurement semantics masih terbuka.
- Rollback: revert dokumentasi dan ADR-052; tidak ada runtime/schema/data change.
- Langkah berikutnya: lanjutkan discovery pada field/archive retention dan database snapshot/restore gates tanpa mengulang keputusan TTR yang telah diberikan.
- Pesan commit: `docs(phase-0c): reconcile TTR owner decisions`.

## 2026-11-27 — Clarify archive and source-snapshot decisions needed

- Phase: Phase 0C — C0C-05/C0C-06 readiness.
- Tindakan: menghitung ulang inventory dari 84 baris `Legacy-Field-Mapping.md` tanpa membaca row pelanggan: 38 candidate typed ticket references, 8 restricted/offline candidates, dan 38 archive/metadata/transform/review candidates. Memperjelas owner packet dengan nama delapan field sensitif, pilihan kebijakan archive/PII, dan pertanyaan apakah `dompis_db` lokal merupakan sumber migrasi atau hanya salinan.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada koneksi database; tidak ada source row yang dibaca/ditampilkan.
- SQL/command tersanitasi: parser lokal membaca table markdown untuk menghitung disposition draft; `git diff --check`.
- Hasil pengujian aktual: 84 inventory rows terhitung; draft grouping 38/8/38 total 84. `git diff --check` lulus. Tidak ada test suite atau DB query.
- Keputusan teknis: angka adalah draft disposition dan tidak memberi izin menyimpan/menghapus PII. Tanpa retensi, archive access policy, dan status asal `dompis_db`, snapshot/migration tetap tidak dijalankan.
- Risiko/kendala: data DB lokal berprovenance unclassified; MySQL role root dan PostgreSQL role pakbreng superuser; field-level PII/free-text disposition dan retention belum disetujui.
- Rollback: revert dua dokumen dan catatan ini; tidak ada database/runtime changes.
- Langkah berikutnya: minta pemilik menetapkan (1) sumber migrasi `dompis_db` vs snapshot lain, (2) PII/archive policy dan masa simpan, lalu siapkan role least-privilege dan isolated restore berdasarkan pilihan tersebut.
- Pesan commit: `docs(phase-0c): clarify archive and snapshot gates`.

## 2026-11-27 — Trace legacy report date behavior for Phase 0C

- Phase: Phase 0C — C0C-02 report/KPI contract discovery.
- Tindakan: membaca source route/service/query legacy secara read-only untuk Semesta V1/V2, Rekap Workorder overview/hourly-close, dan Detail WO HI. Mencatat perbedaan tanggal basis, default window, daily operational population, serta potensi parity antara summary dan list. Memperbarui catatan evidence dan owner packet.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada database yang diakses atau diubah; tidak ada endpoint NOSSA dipanggil.
- SQL/command tersanitasi: `rg`/`sed` read-only pada `dompis_v2/app/libs/services/tickets.service.ts`, Semesta routes, Rekap Workorder routes/queries, `daily-ticket-where.ts`, dan Detail WO HI route.
- Hasil pemeriksaan aktual: Semesta V1/V2 mengelompokkan `reported_date`, tetapi aggregate default tidak dibatasi sementara trend default 7/30 hari; Rekap overview menggabungkan ticket non-close dan yang `closed_at` hari ini; hourly-close memakai `closed_at`; Detail WO HI memakai `reported_date` untuk date filter/age dan OFFSET pagination. `git diff --check` dijalankan setelah dokumentasi; tidak ada test suite/build atau query database.
- Keputusan teknis: perilaku ini dicatat sebagai bukti implementasi legacy, bukan KPI v3 yang otomatis disetujui. Tanggal dan denominator harus didefinisikan per metrik; `Phase-0B-Discovery.md` report-date convention tidak menyelesaikan metrik penutupan atau snapshot operasional.
- Risiko/kendala: membawa default lama apa adanya dapat membuat total headline dan tren berbeda populasi/tanggal; Rekap daily snapshot, close-volume, dan histori report-date menjawab pertanyaan berbeda. Summary/list/export perlu satu filter dan scope contract di v3. C0C-02 tetap terbuka untuk raw NOSSA TTR units/time semantics dan KPI/date/denominator approval.
- Rollback: revert perubahan pada dua dokumen discovery/decision packet dan catatan handover ini; tidak ada runtime, schema, dependency atau data change.
- Langkah berikutnya: lanjutkan Phase 0C dengan menutup sisa bukti sumber yang dapat ditelusuri, lalu susun pertanyaan KPI tersisa dalam bentuk metrik dan contoh hasil yang mudah diverifikasi; tetap menunggu kebijakan archive/PII dan identitas snapshot sumber sebelum ETL.
- Pesan commit: `docs(phase-0c): trace legacy report date contracts`.

## 2026-11-27 — Trace legacy report status counting and KPI membership

- Phase: Phase 0C — C0C-02 lifecycle/report contract discovery.
- Tindakan: membandingkan status counting Semesta V1/V2, category ReKap, daily inclusion, dan bucket KPI classifier pada source legacy. Menambahkan evidence bahwa local `status_update` bukan fakta lifecycle NOSSA dan unknown status dapat jatuh ke kategori open di jalur lama. Memperbarui rule registry dan owner packet agar keputusan lifecycle pemilik tetap otoritatif.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Business-Rules.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: `rg`/`sed` read-only pada `dompis_v2/app/libs/ticket-utils.ts`, `app/libs/services/tickets.service.ts`, `app/libs/services/daily-ticket-where.ts`, `app/api/dashboard/rekap-workorder/aggregate.ts`, `queries.ts`, dan `lib/rekap/rekap-classify.ts`.
- Hasil pemeriksaan aktual: Semesta V1 menganggap status_update `close`/`closed` sebagai close; V2 hanya `close`, sehingga nilai `closed` masuk on-progress di V2. ReKap close list legacy mencakup `CLOSE` tambahan; selain status close, `getTicketCategory` dapat default ke open; daily population juga memasukkan status di luar close list. ReKap enam bucket adalah hitungan membership dan bukan compliance percentage. `git diff --check` lulus; tidak ada test/build/DB query.
- Keputusan teknis: gunakan status lifecycle yang telah disetujui pemilik untuk v3; nilai di luar daftar tetap unknown dan tidak diubah menjadi open/closed. Status update legacy dan operational bucket tetap konsep terpisah; compliance eligibility/numerator/denominator tidak disimpulkan dari label KPI.
- Risiko/kendala: menyalin fallback legacy akan salah menghitung unknown sebagai beban open serta menghasilkan perbedaan V1/V2. Source lama punya classifier SQL/generated-column/JS yang berbeda; parity v3 harus diuji dengan fixture sintetis sebelum angka dirilis.
- Rollback: revert dokumentasi Phase-0C, owner packet, Business-Rules, dan entry ini; tidak ada runtime/schema/dependency/data change.
- Langkah berikutnya: lanjutkan source trace untuk numerator/denominator menu yang bisa dibuktikan dari PRD dan source, lalu pisahkan pertanyaan bisnis yang belum terjawab dari perilaku teknis legacy. C0C-01, C0C-05, C0C-06 tetap memerlukan evidence atau kebijakan owner sebelum migration.
- Pesan commit: `docs(phase-0c): clarify legacy status and KPI counting`.

## 2026-11-27 — Verify Semesta recurring/GAUL query semantics

- Phase: Phase 0C — C0C-02 Semesta recurring contract discovery.
- Tindakan: menelusuri query GAUL/recurring analytics V2 dan mencatat batas window, grouping, cap output, pemakaian hasil aggregate, serta LAPUL path yang disabled. Memperbarui Phase 0B/0C evidence dan owner packet.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0B-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada DB diakses/diubah; tidak ada API dipanggil.
- SQL/command tersanitasi: `sed` read-only pada `dompis_v2/app/libs/services/tickets.service.ts:1090-1455`; review PRD dan discovery docs lokal.
- Hasil pemeriksaan aktual: source mencari incident berbeda pada service number sama dalam ±60 hari, memerlukan kedua incident masuk rentang report, mengelompokkan service number/workzone, tidak mensyaratkan Workzone relasi sama, mengembalikan maksimum 100 grup tanpa tie-break order, lalu menjumlah hanya grup tersebut untuk total GAUL. LAPUL mengembalikan kosong. `git diff --check` lulus; tidak ada test/build/database/API execution.
- Keputusan teknis: jangan menggunakan batas 100 detail sebagai batas KPI total v3. Jika fitur recurring disetujui, hitung agregat penuh secara terpisah dari daftar Top-N; jangan mengadopsi aturan legacy sebagai definisi bisnis. LAPUL tidak boleh dihidupkan dari asumsi source lama.
- Risiko/kendala: perubahan range bisa menghilangkan recurrence yang melintasi batas awal/akhir; service number dapat muncul pada beberapa Workzone; top-N total legacy undercounts; belum ada business rule v3 untuk normalisasi, crossing, event/current-state dan lookback. PRD menyebut recurring bersyarat pada ketersediaan field dan persetujuan lookback.
- Rollback: revert perubahan pada Phase-0B/0C, owner packet dan entry ini; tidak ada aplikasi/schema/data change.
- Langkah berikutnya: lanjutkan verifikasi kontrak report menu lain yang masih dapat ditelusuri; setelah evidence lengkap, berikan pertanyaan owner yang tersisa dengan ilustrasi perbedaan hasil dan pilihan yang sederhana.
- Pesan commit: `docs(phase-0c): audit semesta recurring semantics`.

## 2026-11-27 — Reconcile PRD and owner-approved report/TTR rules

- Phase: Phase 0C — C0C-02 requirement consistency review.
- Tindakan: membandingkan keputusan eksplisit pemilik dan PRD v1.3 dengan checklist Phase 0B/0C dan Data Contract. Mengoreksi dokumentasi yang masih meminta ulang definisi lifecycle, compliance time basis, date/population defaults, capability roles, atau memperlakukan unit raw `TTR_Customer` sebagai blocker compliance. Memisahkan keputusan yang sudah ada dari gap teknis source fixture dan sisa Semesta/GAUL metric details.
- File berubah: `docs/PRD.md`, `docs/README.md`, `docs/Phase-0A-Discovery.md`, `docs/Phase-0B-Discovery.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-TTR-Legacy-Path-Matrix.md`, `docs/Data-Contract.md`, `docs/Business-Rules.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah; tidak ada endpoint NOSSA dipanggil.
- SQL/command tersanitasi: static doc/source review pada PRD, owner decisions, Data Contract, TTR matrix, legacy implementation notes dan discovery docs; `git diff --check`.
- Hasil pemeriksaan aktual: laporan Semesta memakai `reported_date`; Rekap/Detail WO HI default active + closed today; hourly close memakai `closed_at` WIB; SLA compliance denominator terbatas pada closed lifecycle, threshold berlaku, `reported_date` dan `resolve_date` valid; numerator `resolve_date <= reported_date + threshold`. Raw NOSSA TTR units bukan input compliance. `git diff --check` lulus; tidak ada test/build/database/API execution.
- Keputusan teknis: owner decision/PRD adalah requirement terbaru; perilaku source lama hanya comparator. Unknown lifecycle tidak dihitung open/closed; Max TTR, countdown, compliance, bucket totals dan recurring merupakan rule terpisah.
- Risiko/kendala: Semesta default interval/granularity, membership/denominator untuk non-SLA KPIs yang belum tercakup PRD, GAUL lookback/grouping jika dipertahankan, offsetless source timestamp fixture, upstream closed→open/order/window proof, archive/PII retention, source snapshot provenance, least-privilege migration role dan isolated restore tetap belum selesai. Phase 0C tidak ditutup.
- Rollback: revert perubahan dokumentasi di atas dan entry ini; tidak ada runtime/schema/dependency/data change.
- Langkah berikutnya: lanjutkan Phase 0C pada bukti endpoint/window dan field/archive inventory; sajikan hanya keputusan owner yang benar-benar belum ditetapkan dengan bahasa sederhana. Jangan menjalankan ETL atau melakukan snapshot/write sebelum syarat sumber dan retensi dipenuhi.
- Pesan commit: `docs(phase-0c): reconcile approved KPI and TTR contracts`.

## 2026-11-27 — Clarify initial disposition for legacy-only ticket fields

- Phase: Phase 0C — C0C-05 historical field disposition review.
- Tindakan: meninjau kembali 84-row `Legacy-Field-Mapping.md` tanpa membaca nilai ticket. Memperjelas bahwa label “optional typed”/“typed if required” berarti archive-only untuk scope v3 awal; typed promotion memerlukan requirement produk dan source equivalence; restricted fields tidak masuk runtime/API; tidak ada field yang diberi disposition exclude pada draft. Memperbarui owner packet dan C0C-05 gate.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah; tidak ada data row dibaca; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: parser lokal memeriksa 84 baris markdown; `git diff --check`.
- Hasil pemeriksaan aktual: 84 field unik; 38 typed-target references; 8 restricted/offline candidates; 38 archive/metadata/transform/review candidates; 0 field bertanda exclude. Terdapat 30 baris dengan label optional typed yang kini ditafsirkan sebagai archive-only pada initial v3. `git diff --check` lulus; tidak ada test suite/build.
- Keputusan teknis: pertahankan raw historical values tanpa menambahkan kolom/tabel panas hanya karena pernah ada di MySQL. Promosi field perlu kebutuhan menu, mapping source terverifikasi, data type/transform rule dan ADR. PII/free text tetap memerlukan persetujuan akses/masa simpan.
- Risiko/kendala: inventory 38/8/38 adalah draft disposition class, bukan eligibility approval atau izin copy. Actual deployed DDL, archive payload allowlist, retention period, PII access and source snapshot provenance tetap belum ditetapkan; tidak ada migrasi atau penghilangan data.
- Rollback: revert perubahan dokumentasi mapping/owner packet/C0C-05 dan entry ini; tidak ada runtime/schema/database change.
- Langkah berikutnya: lanjutkan Phase 0C dengan menyusun per-field review berdasarkan actual PRD usage dan source mapping, kemudian tampilkan hanya keputusan retensi/snapshot yang memang memerlukan owner. Jangan jalankan ETL sebelum snapshot dan archive policy terdaftar.
- Pesan commit: `docs(phase-0c): clarify legacy field disposition draft`.

## 2026-11-27 — Consolidate documentation execution readiness

- Phase: documentation quality gate for Phase 0C/0D handoff.
- Tindakan: memperbarui indeks `docs/README.md` agar mengutamakan dokumen produk yang ikut distribusi Git dan menyelaraskan status Phase 0B/0C/0D/1/2. Menambahkan `Execution-Readiness.md` berisi keputusan owner yang tidak perlu ditanyakan ulang, status tiap phase, urutan gate tersisa, kegiatan aman yang dapat berjalan, serta batas ETL/cutover. Menyelaraskan `Implementation-Plan.md`, menandai bagian gate PRD v1.0 sebagai historis/superseded, dan memperbaiki pernyataan Workzone yang sebelumnya menyiratkan pemilik harus memberi crosswalk sebelum migration design.
- File berubah: `docs/README.md`, `docs/Getting-Started.md`, `docs/Implementation-Plan.md`, `docs/PRD.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Execution-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: pemeriksaan tautan lokal markdown menggunakan Python terhadap 44 file `.md`; `git diff --check`.
- Hasil pengujian aktual: 44 file Markdown diperiksa, 0 broken local links; `git diff --check` lulus. Tidak ada test suite, build, aplikasi, DB query, atau live API call.
- Keputusan teknis: dokumentasi dapat menjadi acuan pekerjaan engineering berikutnya, tetapi Phase 0C tetap belum complete, Phase 0D final design gate masih terbuka, dan Phase 3A ETL belum aman. Owner mapping struktur dan keputusan bisnis yang telah diberikan dinyatakan settled; outstanding work ditulis sebagai bukti teknis/kebijakan retensi, bukan permintaan mengulang keputusan. Pemeriksaan lanjutan juga memperjelas sampel NOSSA, memperbarui Getting Started dari scaffold awal menjadi instruksi workspace saat ini, dan mengoreksi status Phase 1 pada Phase 0D.
- Risiko/kendala: NOSSA closed→open/order/window evidence, definisi interval/membership report yang belum tercakup PRD, offsetless timestamp evidence, archive field eligibility/PII retention, provenance snapshot, least-privilege migration role, dan isolated restore rehearsal masih diperlukan sebelum migration gate. Tidak ada perubahan runtime/schema/data.
- Rollback: revert enam file dokumentasi di atas sebagai satu perubahan; tidak ada rollback database/runtime.
- Langkah berikutnya: mulai pekerjaan berikutnya dari `Execution-Readiness.md`: lanjutkan static/synthetic design dan kumpulkan bukti yang terdaftar; jangan jalankan snapshot, ETL, live NOSSA call, produksi DDL/DML, atau cutover sebelum gate dan persetujuan runbook terkait terpenuhi.
- Pesan commit: `docs: consolidate execution readiness and phase gates`.

## 2026-11-27 — Reconcile supplied NOSSA fixture with data contract

- Phase: Phase 0C — C0C-01 endpoint-shape and timestamp evidence review.
- Tindakan: membandingkan Data Contract, fixture JSON sanitasi, discovery matrix, dan owner pair yang tersedia. Memisahkan bukti resource dari `/nossa` bulk sample (`nossa`, termasuk row berstatus CLOSED) dan incident lookup `/nossa-closed` (`nossa_closed`); mendokumentasikan dua key closed sample yang diawali CRLF dengan normalisasi exact-prefix dan collision guard; menegaskan offsetless `C_BOOKING_DATE` tetap raw sampai semantik upstream tersedia. Menjelaskan bahwa open/closed pair yang sudah diterima tidak diminta ulang dan membuktikan open→closed saja.
- File berubah: `docs/Data-Contract.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: parsing JSON fixture lokal untuk memastikan keys `open`/`closed` dan dua key CRLF; `rg` untuk meninjau klaim endpoint/time yang berpotensi konflik; `git diff --check`.
- Hasil pengujian aktual: fixture JSON valid; tepat dua nama property closed diawali CRLF; `git diff --check` lulus. Tidak ada test suite, build, DB query, atau live API call.
- Keputusan teknis: resource/endpoint label tidak menentukan lifecycle. Normalisasi key hanya boleh menghapus prefix CRLF persis yang teramati dan harus menolak collision; tidak boleh melakukan key cleanup generik. Legacy WIB parser bukan bukti timezone upstream.
- Risiko/kendala: fixture belum menunjukkan closed→open aktual atau ordering/version yang bisa memvalidasi replay; pagination/tie/window completeness serta timezone offsetless tetap belum terverifikasi. Jangan mengklaim sync lengkap atau menjalankan live endpoint tanpa runbook terpisah.
- Rollback: revert perubahan Data Contract/Phase 0C dan entry handover ini; tidak ada runtime/schema/database effect.
- Langkah berikutnya: lanjutkan static contract reconciliation untuk pagination/checkpoint safety dan report/KPI gaps yang masih terbuka; implementasi request/replay atau ETL tetap menunggu source contract/synthetic acceptance dan migrasi gates.
- Pesan commit: `docs(sync): reconcile supplied NOSSA fixture details`.

## 2026-11-27 — Refresh current-workspace documentation and phase status

- Phase: documentation quality gate — local developer onboarding and Phase 0D state.
- Tindakan: mengganti Getting Started yang masih mengarahkan pembaca menginisialisasi repo dan mengulang Phase 0A dengan panduan menjalankan workspace v3 yang sudah ada, memakai DB lokal `dompis_v3`, dan menjaga worker/live sync tetap off. Mengoreksi Phase 0D bahwa foundation Phase 1 sudah lulus secara lokal, bukan belum dimulai. Memastikan README tidak membuat file instruksi/agent yang dikecualikan dari Git menjadi dependensi dokumentasi produk.
- File berubah pada tindak lanjut ini: `docs/Getting-Started.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/README.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: review statis `Getting-Started.md`, `Phase-0D-Design-Readiness.md`, dan target link lokal; `git diff --check`.
- Hasil pengujian aktual: validasi JSON fixture dari entry sebelumnya tetap lulus; tautan Markdown internal docs diperiksa dan tidak ada yang rusak. Tidak ada test suite/build/DB/API call.
- Keputusan teknis: dokumen setup menggambarkan keadaan repo sekarang dan memperingatkan agar tidak mengulang scaffold/drop database; phase status merujuk pada bukti aktual di `Phase-1-Foundation.md`. Dokumen agent lokal yang di-ignore tidak menjadi tautan wajib bagi pembaca GitHub.
- Risiko/kendala: konfigurasi lokal dapat berbeda; jangan menjalankan `db:migrate` atau bootstrap tanpa verifikasi target lokal. Phase 0C/0D gates teknis/retensi tetap open; update onboarding tidak membuka izin ETL atau cutover.
- Rollback: pulihkan versi sebelumnya dari tiga dokumen produk dan hapus entry ini; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: mulai task engineering aman mengikuti `Execution-Readiness.md`; sebelum ETL tetap perlukan bukti upstream dan kebijakan sumber/archive/restore yang tercantum.
- Pesan commit: `docs: refresh local setup and phase status`.

## 2026-11-27 — Present remaining business choices in plain language

- Phase: Phase 0C — owner-decision readiness for C0C-02/C0C-05/C0C-06.
- Tindakan: menambahkan ringkasan singkat yang tidak mengulang keputusan yang sudah dibuat. Menyajikan empat pilihan yang memang belum ditetapkan: rentang default Semesta; menunda atau mempertahankan GAUL; akses/retensi field sensitif; serta apakah `dompis_db` lokal merupakan sumber migrasi resmi. Rekomendasi engineering ditandai jelas sebagai rekomendasi, bukan persetujuan.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Execution-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: pemeriksaan statis decision packet/Execution Readiness; `git diff --check`.
- Hasil pengujian aktual: dokumentasi dibaca silang; tidak ada test suite/build/DB/API call.
- Keputusan teknis: owner input dibatasi pada pilihan bisnis/retensi/sumber yang tidak dapat dibuktikan dari kode; source pagination, completeness, timestamp parsing tetap memerlukan bukti upstream terpisah.
- Risiko/kendala: Phase 0C tetap terbuka sampai keputusan pemilik dan bukti teknis/retensi/snapshot diterima; GAUL tidak boleh ditampilkan sebagai KPI v3 tanpa rule yang disepakati.
- Rollback: revert tiga dokumen yang tercantum; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: gunakan pilihan ringkas tersebut untuk menutup policy gates; sementara menunggu, pekerjaan hanya boleh pada design/synthetic scope yang tidak bergantung pada keputusan itu.
- Pesan commit: `docs(phase-0c): simplify remaining owner decisions`.

## 2026-11-27 — Record Semesta, GAUL, and MySQL source decisions

- Phase: Phase 0C — C0C-02 and C0C-06 owner decision update.
- Tindakan: mencatat pilihan pemilik bahwa Semesta default 30 hari dengan tanggal `reported_date`, GAUL/recurring ditunda dari rilis awal, dan MySQL `dompis_db` yang terlihat di phpMyAdmin adalah sumber migrasi yang dimaksud. Menambahkan ADR-053 dan menyelaraskan PRD, Business Rules, Execution Readiness, discovery matrix, serta packet pemilik agar keputusan tersebut tidak ditanyakan ulang.
- File berubah: `docs/Decision-Log.md`, `docs/PRD.md`, `docs/Business-Rules.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Execution-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: pencarian statis atas status Semesta/GAUL/source dan validasi dokumentasi; `git diff --check`.
- Hasil pengujian aktual: dokumen keputusan dan phase checklist diperiksa silang. Belum menjalankan test/build/DB/API.
- Keputusan teknis: sumber logis telah dipilih, tetapi snapshot konsisten, asal/provenance, backup/restore, least-privilege source dan PostgreSQL migration roles, serta isolated restore rehearsal tetap gate teknis. Tidak ada ETL atau snapshot dibuat.
- Risiko/kendala: akses/retensi field sensitif masih menunggu penjelasan/pilihan pemilik; technical NOSSA closed→open ordering/pagination/window completeness dan offsetless timestamp evidence juga terbuka. Phase 0C/0D belum complete.
- Rollback: supersede ADR-053 dengan keputusan baru jika pemilik mengubah periode Semesta, status GAUL, atau sumber migrasi sebelum ETL; revert dokumentasi saja untuk membatalkan pencatatan ini, tanpa DB rollback.
- Langkah berikutnya: jelaskan contoh field sensitif dan pilihan penyimpanan/masa simpan; lanjutkan hanya pekerjaan teknis non-destructive sampai policy dan snapshot/restore gates lulus.
- Pesan commit: `docs(phase-0c): record semesta and migration source decisions`.

## 2026-11-27 — Clarify sensitive legacy fields for owner decision

- Phase: Phase 0C — C0C-05 retention decision preparation.
- Tindakan: merinci bahwa “field sensitif” hanya merujuk ke kolom tertentu—nama/telepon pelanggan, alamat, nomor seri perangkat, dan identitas teknisi/pembuat ticket manual—bukan seluruh data ticket. Menjelaskan pilihan simpan hanya di backup arsip terenkripsi (tidak dapat dicari di aplikasi) atau arsip PostgreSQL terbatas Superadmin, serta meminta masa simpan dalam tahun/kebijakan. Menegaskan preservation/counting ticket historis tetap terpisah dari akses kolom sensitif.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: review field names dalam mapping docs dan `git diff --check`.
- Hasil pengujian aktual: nama field dibandingkan ke daftar kandidat sensitif di mapping; tidak ada test/build/DB/API call.
- Keputusan teknis: penandaan saat ini adalah kandidat sensitivitas, bukan klaim klasifikasi legal final. Tidak ada data field yang dibaca, disalin, atau dihapus.
- Risiko/kendala: pemilik masih perlu memilih akses dan masa simpan; field-level eligibility/transform tetap harus divalidasi dari snapshot setelah aman tersedia.
- Rollback: revert penjelasan di owner packet dan handover; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: minta pilihan yang mudah: (A) backup terenkripsi offline saja atau (B) arsip PostgreSQL Superadmin-only; tentukan berapa tahun. Sumber migrasi sudah dipilih sebagai MySQL `dompis_db` di phpMyAdmin.
- Pesan commit: `docs(phase-0c): explain sensitive archive choices`.

## 2026-11-27 — Trace legacy export exposure for sensitive field policy

- Phase: Phase 0C — C0C-05 source-use evidence (no policy approval).
- Tindakan: menelusuri shared legacy ticket export projection dan dua export route. Mencatat bahwa nama/telepon pelanggan, alamat, nomor serial, serta identitas/nama teknisi tersedia pada projection lama; menambahkan bukti ini ke technical-debt audit dan memberi konteks pada owner packet bahwa old export use bukan persetujuan otomatis untuk v3.
- File berubah: `docs/Technical-Debt-Audit.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada DB diakses; tidak ada endpoint/export dipanggil; tidak ada data pribadi dibaca atau disalin.
- SQL/command tersanitasi: `rg`/`sed` read-only pada `dompis_v2/app/libs/tickets/ticket-export.ts`, `app/api/tickets/export/route.ts`, dan `app/api/tickets/daily/export/route.ts`; `git diff --check`.
- Hasil pengujian aktual: static source review selesai; tidak ada test/build/DB/API execution.
- Keputusan teknis: export select lama adalah bukti kebutuhan/workflow lama, bukan v3 retention approval; v3 generic DTO/export tetap harus membatasi PII melalui explicit permission/scope.
- Risiko/kendala: archive/PII access dan masa simpan belum dipilih; field free-text dapat mengandung PII selain delapan kandidat eksplisit. Jangan import/export payload sebelum policy tersedia.
- Rollback: revert catatan source audit/owner packet dan entry handover; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: tunggu pilihan pemilik tentang lokasi akses dan masa simpan field sensitif, sambil melanjutkan hanya discovery atau desain yang tidak menyalin data.
- Pesan commit: `docs(phase-0c): trace legacy sensitive export fields`.

## 2026-11-27 — Record owner requirement to retain all ticket history

- Phase: Phase 0C — C0C-05 historical retention policy update.
- Tindakan: mencatat keputusan pemilik bahwa seluruh data ticket lama harus tetap tersimpan sebagai history tanpa penghapusan otomatis, termasuk field sensitif dan field yang tidak tampil di menu. Memisahkan keputusan retensi tersebut dari otorisasi pembacaan: field sensitif tetap ditolak dari UI/API/export umum sampai reader permission disetujui. Menyelaraskan Legacy Field Mapping, owner packet, Execution Readiness, PRD, migration guide, discovery matrix, dan ADR-054.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Execution-Readiness.md`, `docs/PRD.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Migration.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada DB diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: pemeriksaan statis semua klaim `retention`, `expiry`, dan `exclude`; `git diff --check`.
- Hasil pengujian aktual: konsistensi dokumentasi diperiksa; tidak ada test/build/DB/API.
- Keputusan teknis: no auto-expiry adalah requirement data history. Ini tidak mengizinkan akses umum ke PII atau copy sebelum snapshot/runbook; archive reader permission default deny.
- Risiko/kendala: 84 source transforms/eligibility, archive representation/PII protection, reader authorization/audit, snapshot consistency/restore, dan NOSSA order/window evidence masih terbuka. Phase 0C/0D belum selesai dan ETL tetap belum aman.
- Rollback: revert documentation/ADR recording only if owner supersedes it; do not delete any historical database data. No DB/runtime rollback.
- Langkah berikutnya: lanjutkan field transform/eligibility audit dan technical snapshot/restore readiness without copying ticket rows; keep sensitive reader denied until its capability is established.
- Pesan commit: `docs(phase-0c): retain ticket history without auto-expiry`.

## 2026-11-27 — Correct field disposition language after history-retention decision

- Phase: Phase 0C — C0C-05 historical field disposition.
- Tindakan: mengoreksi paket keputusan agar disposition menjelaskan lokasi/akses dan penggunaan runtime, bukan penghapusan history. `exclude` diganti menjadi `exclude_from_runtime` yang tetap mengarsipkan nilai sumber; pilihan `restricted_archive` mempertahankan data sensitif tanpa auto-expiry; acceptance mensyaratkan rekonsiliasi semua nilai sumber.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil; tidak ada ticket row atau payload pelanggan dibaca.
- SQL/command tersanitasi: `rg` pada dokumen terkait; `git diff --check`.
- Hasil pengujian aktual: `git diff --check` lulus; pencarian menemukan penggunaan kata `exclude` hanya sebagai non-runtime disposition, bukan penghapusan. Tidak ada test/build/DB/API.
- Keputusan teknis: keputusan pemilik tentang no-auto-expiry mengesampingkan bahasa lama yang meminta retention period. Izin baca archive sensitif tetap deny-by-default sampai capability dan audit path ditetapkan.
- Risiko/kendala: bentuk teknis archive, field transforms dari source snapshot, dan reader authorization masih perlu divalidasi sebelum ETL. Phase 0C tetap terbuka.
- Rollback: pulihkan wording hanya jika keputusan pemilik berubah; jangan menghapus nilai ticket history. Tidak ada runtime/schema/database rollback.
- Langkah berikutnya: lanjutkan validasi kontrak source dan pemetaan field tanpa menyalin data; selesaikan endpoint pagination/window/reopen evidence dan snapshot/restore runbook.
- Pesan commit: `docs(phase-0c): clarify archive dispositions preserve history`.

## 2026-11-27 — Compare sanitized NOSSA open/closed field contract

- Phase: Phase 0C — C0C-01/C0C-05 source field contract review.
- Tindakan: membandingkan fixture JSON sanitized open/closed terhadap `Field-Mapping.md` dan candidate ticket columns. Mendokumentasikan alias casing yang tampak pada contoh penuh pemilik, dua key closed dengan prefix CRLF, variasi angka JSON vs decimal string, perubahan null-ke-value, serta batas fixture sanitized yang hanya berisi 36 key open dan 41 key closed. Menambahkan ADR-055 untuk alias eksplisit dan validasi numerik ketat.
- File berubah: `docs/Field-Mapping.md`, `docs/Decision-Log.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada endpoint live dipanggil; hanya fixture tersanitasi di repository dan contoh tersanitasi yang diberikan pemilik.
- SQL/command tersanitasi: Python stdlib untuk menghitung key/type dari fixture dan membandingkan terhadap mapping; `sed` pada `packages/db/src/schema.ts`; `git diff --check`.
- Hasil pengujian aktual: fixture JSON dapat diparse; row sanitized open memiliki 36 key dan closed 41 key; seluruh key open terdaftar pada mapping; closed row memiliki variasi casing dan dua key prefixed CRLF yang belum tercatat sebagai alias eksplisit sebelum perubahan ini. `git diff --check` lulus. Tidak ada test/build/DB/API.
- Keputusan teknis: hanya alias yang diamati yang boleh dinormalisasi; dua alias CRLF ditangani secara spesifik; alias canonical dan alternatif yang bertentangan harus quarantine. Missing key tidak sama dengan explicit null dan tidak boleh menghapus nilai ticket existing. Desimal diparse ketat; presisi parser JSON perlu diverifikasi sebelum implementation.
- Risiko/kendala: fixture sanitized bukan schema lengkap dan tidak membuktikan pagination, omitted-field semantics, closed-window completeness, timestamp tie ordering, atau closed→open precedence. Jangan implementasikan sync sampai kontrak upstream tersebut dilengkapi.
- Rollback: revert ADR-055 dan alias additions jika upstream contract contradicts them, then version mapping/fixture before runtime rollout. No runtime/schema/database rollback.
- Langkah berikutnya: validasi versi parser JSON dan tipe mapping di adapter design; lengkapi bukti endpoint pagination/window/reopen tanpa live call di luar approval budget; lanjutkan snapshot/restore readiness.
- Pesan commit: `docs(phase-0c): record NOSSA field alias contract`.

## 2026-11-27 — Reconcile NOSSA field normalization across contracts

- Phase: Phase 0C — C0C-01 source adapter contract consistency.
- Tindakan: menyelaraskan `Data-Contract.md` dan `Sync-Engine.md` dengan alias field terverifikasi pada `Field-Mapping.md`. Memperjelas batas normalisasi key, collision handling, perbedaan missing vs explicit null, variasi representasi angka, dan kewajiban validasi presisi parser sebelum implementasi.
- File berubah: `docs/Data-Contract.md`, `docs/Sync-Engine.md`, `docs/Handover.md`.
- Database target: tidak ada DB diakses; tidak ada endpoint live dipanggil; tidak ada row atau payload pelanggan dibaca.
- SQL/command tersanitasi: `rg`/`sed` read-only pada kontrak source; Python stdlib hanya untuk substitusi teks dokumentasi; `git diff --check`.
- Hasil pengujian aktual: perubahan terminologi diperiksa terhadap fixture tersanitasi dan ADR-055; `git diff --check` lulus. Tidak ada test/build/DB/API.
- Keputusan teknis: semua dokumen kontrak kini menunjuk alias allowlist yang sama; omission tidak menghapus nilai ticket, dan explicit null hanya membersihkan field bila semantik clear disetujui. Ketepatan desimal parser tetap validation item.
- Risiko/kendala: tidak ada kontrak upstream baru untuk pagination, sparse responses, close-window completeness, timestamp tie ordering atau reopen precedence. Sync runtime tidak boleh dianggap siap.
- Rollback: revert dokumentasi kontrak bila evidence upstream membantah; revisi alias perlu versi/fixture baru sebelum runtime rollout. Tidak ada runtime/schema/database rollback.
- Langkah berikutnya: lanjutkan kontrak metadata/version dan pagination berbasis bukti dokumentasi yang tersedia; jangan melakukan live request sampai runbook budget disetujui.
- Pesan commit: `docs(phase-0c): align NOSSA normalization contracts`.

## 2026-11-27 — Reconcile Phase 3A readiness with owner decisions

- Phase: Phase 0C/3A — migration readiness documentation review.
- Tindakan: memperbarui status gate Phase 3A agar keputusan pemilik terbaru tidak diminta ulang: MySQL `dompis_db` adalah sumber logis; seluruh history ticket disimpan tanpa auto-expiry; hierarchy mengikuti mapping tabel/level yang sudah ditentukan; Workzone unmatched/blank dipertahankan tanpa tebak; role policy sudah dicatat. Memisahkan keputusan tersebut dari blocker teknis berupa snapshot konsisten, transform 84 field, privilege least-privilege, archive reader deny-by-default, restore dan effective-scope parity.
- File berubah: `docs/Phase-3A-Migration-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada endpoint dipanggil; tidak ada data ticket dibaca/disalin.
- SQL/command tersanitasi: `rg`/`sed` read-only untuk meninjau status dan gate; `git diff --check`.
- Hasil pengujian aktual: pencarian pasca-perubahan memastikan no-expiry retention, unmatched Workzone handling, serta source/role gates tercatat; `git diff --check` lulus. Tidak ada test/build/DB/API.
- Keputusan teknis: retensi history dan pemetaan organisasi yang sudah diputuskan bukan lagi owner blockers. ETL tetap belum siap sampai snapshot dan validasi teknis/keamanan selesai.
- Risiko/kendala: source snapshot/restore, enam tipe drift, 84 field transform, reader authorization, per-user scope parity, dan importer checkpoint/resume masih belum dibuktikan.
- Rollback: revert readiness wording jika evidence baru membuktikan gate state berbeda; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: lanjutkan audit cross-document migration accounting agar setiap source ticket row berakhir sebagai ticket atau retained archive/quarantine dengan alasan; jangan memulai ETL.
- Pesan commit: `docs(migration): reconcile readiness with owner decisions`.

## 2026-11-27 — Prepare concrete Ticket Management bucket decision

- Phase: Phase 0C — C0C-02/F01/F03 classification and KPI evidence.
- Tindakan: menelusuri read-only config bucket lama, generated-column SQL, dan classifier Rekap. Membuat tiga contoh sintetis yang menunjukkan output berbeda untuk Unspec (jenis 1 vs jenis 2), Proactive (wajib channel 50/83 atau tidak), dan Customer (wajib flag TECHNICAL atau tidak). Menambahkan rekomendasi jelas untuk mengonfirmasi deskripsi config sebagai niat bisnis v3 serta menandai keputusan bucket/precedence sebagai outstanding di discovery.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada DB diakses; tidak ada ticket row atau payload pelanggan dibaca; hanya source code legacy dibaca statis.
- SQL/command tersanitasi: `sed`/`rg` pada `dompis_v2/app/config/operational-buckets.ts`, `app/libs/services/kpi-bucket-sql.ts`, `prisma/migrations/20260913070000_add_operational_bucket/migration.sql`, `lib/rekap/rekap-classify.ts`; `git diff --check`.
- Hasil pengujian aktual: tiga kondisi sintetis ditelusuri secara statis; belum ada classifier v3 atau test dijalankan. `git diff --check` dijalankan setelah edit.
- Keputusan teknis: lifecycle groups, TTR, source_vlookup, dan history retention tidak diminta ulang. Bucket report tidak boleh dianggap SLA compliance dan tidak boleh diterbitkan sebelum rule intent/precedence jelas.
- Risiko/kendala: hasil config, generated SQL, dan Rekap memang berbeda pada contoh sintetis; pilihan rule adalah keputusan bisnis pemilik. Phase 0C tetap terbuka.
- Rollback: revert hanya catatan decision packet/discovery jika bukti source disalahpahami; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: terapkan jawaban pemilik atas tiga syarat bucket; lanjutkan source snapshot/restore, 84-field transform, scope parity, dan NOSSA ordering/window evidence setelah seluruh phase gates siap.
- Pesan commit: `docs(phase-0c): document bucket rule conflicts`.

## 2026-11-27 — Reconcile ticket-history retention across migration/security docs

- Phase: Phase 0C — C0C-05 retention decision consistency.
- Tindakan: menyelaraskan dokumen desain Database, Security, Migration Validation, Phase 0D readiness, lifecycle fixture, dan README dengan keputusan pemilik bahwa seluruh nilai historis ticket disimpan tanpa penghapusan otomatis. Memperjelas bahwa eksklusi dari ticket runtime tidak boleh menghilangkan nilai dari archive; masa simpan dump/manifest sementara terpisah dari archive kanonik. Akses baca archive tetap deny-by-default. Wording ini adalah kebijakan/desain, bukan klaim bahwa enkripsi, archive, atau reader sudah diimplementasikan.
- File berubah: `docs/Database.md`, `docs/Security.md`, `docs/Migration-Validation.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Phase-0C-Lifecycle-Golden-Fixture.md`, `docs/README.md`, `docs/Handover.md`.
- Database target: tidak ada DB diakses/diubah; sesuai `Database-Access.md`, tidak ada snapshot/ekspor; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: `rg` pada dokumen gate; `git diff --check`; inspeksi diff dokumentasi.
- Hasil pengujian aktual: pemeriksaan menemukan README dan readiness sebelumnya masih menyebut retensi sebagai terbuka; wording terkini telah membedakan keputusan no-auto-expiry dari implementasi archive yang belum terbukti. `git diff --check` lulus. Tidak ada test/build/DB/API.
- Keputusan teknis: data history kanonik tidak punya expiry otomatis; storage protection, transform 84 field, restore, dan izin pembacaan tetap harus dibuktikan sebelum migrasi. Dump/manifest sementara mengikuti lifecycle terpisah dan tidak boleh memicu purge archive.
- Risiko/kendala: backup terenkripsi, restricted archive, privilege least-privilege, dan reader authorization masih belum diverifikasi secara operasional. Phase 0C tetap terbuka.
- Rollback: revert wording dokumentasi jika pemilik mengubah keputusan retention; jangan menghapus data historis. Tidak ada runtime/schema/database rollback.
- Langkah berikutnya: tutup konflik bucket setelah keputusan pemilik; audit sisa kontrak/field/migrasi dan bukti source ordering serta lanjutkan gate snapshot/restore sesuai runbook terdaftar.
- Pesan commit: `docs(phase-0c): align ticket history retention policy`.

## 2026-11-27 — Close archive-reader ambiguity with deny-by-default release scope

- Phase: Phase 0C — C0C-05 archive access boundary.
- Tindakan: memperjelas owner packet bahwa rilis awal tidak menyediakan layar/API/export pembaca `ticket_legacy_archive`; akses operator hanya untuk backup/pemulihan dengan kontrol infrastruktur dan audit. Ini menerapkan deny-by-default yang telah diwajibkan Security.md, tanpa membuka akses Superadmin atau mengurangi retensi history. Memperbarui status paket agar keputusan owner yang sudah diberikan tidak tampil sebagai belum disetujui.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada DB diakses/diubah; tidak ada source copy atau endpoint dipanggil.
- SQL/command tersanitasi: `rg` untuk status decision packet dan reader archive; `git diff --check`.
- Hasil pengujian aktual: dokumen menyatakan explicit no-reader untuk rilis awal dan no-auto-expiry; pemeriksaan konsistensi akhir masih dijalankan. Tidak ada test/build/DB/API.
- Keputusan teknis: pemeliharaan sejarah adalah requirement terpisah dari izin baca; akses aplikasi tetap tertutup sampai ada perubahan scope yang disetujui, allowlist field, capability dan audit.
- Risiko/kendala: implementasi enkripsi/restricted storage, operator grants, source snapshot dan restore belum dibuktikan. Phase 0C tetap terbuka pada bucket rule serta bukti source/migration.
- Rollback: ubah hanya melalui keputusan perubahan scope yang eksplisit; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: periksa sisa gate dan sinkronkan status owner packet dengan Phase 0C discovery; hentikan sebelum operasi snapshot yang tidak diizinkan oleh runbook aktif.
- Pesan commit: `docs(phase-0c): defer archive reader in initial release`.

## 2026-11-27 — Align archive access gates with initial-release deny policy

- Phase: Phase 0C — C0C-05 access-policy consistency.
- Tindakan: memperbarui readiness/discovery/checklist agar tidak lagi meminta keputusan reader Superadmin. Rilis awal tidak menyediakan pembaca archive melalui aplikasi; perlindungan storage dan akses operator backup/pemulihan tetap harus dibuktikan. Memisahkan hal tersebut dari validasi transform 84 field dan keputusan history no-auto-expiry.
- File berubah: `docs/Execution-Readiness.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada DB diakses/diubah; tidak ada snapshot/ekspor atau endpoint.
- SQL/command tersanitasi: `rg` untuk istilah reader/retention; `git diff --check`.
- Hasil pengujian aktual: wording gate kini menyebut protected archive storage dan no application reader pada initial release; belum menjalankan aplikasi/test/build/DB/API.
- Keputusan teknis: deny-by-default adalah implementasi aman untuk rilis awal. Jika app reader diminta kelak, itu memerlukan perubahan scope eksplisit berikut allowlist, capability, dan audit.
- Risiko/kendala: penyimpanan terenkripsi, operator privilege/audit, field transforms, snapshot/restore, dan NOSSA pagination/reopen evidence masih belum ada.
- Rollback: revisi dokumentasi dan scope bila pemilik mengubah kebutuhan akses; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: validasi keseluruhan diff dan gate tersisa; menunggu keputusan F01/F03 yang sudah diminta serta artefak teknis yang dibatasi runbook.
- Pesan commit: `docs(phase-0c): align archive access readiness gates`.

## 2026-11-27 — Propagate initial-release archive policy to field and migration references

- Phase: Phase 0C — C0C-05 cross-document contract consistency.
- Tindakan: menghapus sisa wording yang membuat akses Superadmin ke archive tampak masih perlu diputuskan; field mapping kini tegas menyatakan tidak ada app reader pada rilis awal. Discovery Phase 0A dan readiness Phase 3A diselaraskan dengan no-auto-expiry yang sudah disetujui dan transform yang masih harus divalidasi.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Phase-0A-Discovery.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah dan tidak ada endpoint dipanggil.
- SQL/command tersanitasi: pencarian wording pada seluruh docs; `git diff --check`.
- Hasil pengujian aktual: pencarian menemukan stale statements pada tiga dokumen, kini telah diperbarui; validasi akhir belum dijalankan. Tidak ada test/build/DB/API.
- Keputusan teknis: seluruh history tetap disimpan tanpa auto-expiry; source transforms dan protected archive implementation masih merupakan gate; interactive app reader tidak termasuk rilis awal.
- Risiko/kendala: snapshot konsisten dan evidence restore belum diotorisasi/terdaftar di runbook; archive security belum dibangun atau diuji.
- Rollback: revert wording jika ada keputusan perubahan akses; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: jalankan pemeriksaan kontradiksi dan diff; lanjutkan hanya evidence yang dapat diperoleh dalam batas Database-Access.md dan tanpa live NOSSA.
- Pesan commit: `docs(migration): align archive policy across readiness docs`.

## 2026-11-27 — Revalidate actual legacy ticket metadata and generated bucket expressions

- Phase: Phase 0A/0C — C0C-02 bucket evidence and C0C-05 field inventory.
- Tindakan: menjalankan bounded read-only metadata audit pada MySQL lokal `dompis_db`, menggunakan target guard, session timeout, dan transaksi read-only. Membandingkan `information_schema.COLUMNS` dengan 84 source fields di Legacy-Field-Mapping; membaca primary/unique/index metadata dan ekspresi dua generated columns. Menyelaraskan mapping tipe, owner packet bucket examples, discovery, dan source audit.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Source-Audit.md`, `docs/Handover.md`.
- Database target: MySQL lokal `dompis_db`, 127.0.0.1:3306, server 8.0.46; sesi efektif `root@%` (terlalu luas untuk migration/runtime, hanya digunakan dalam transaksi read-only sesuai registration). Tidak ada credential dicetak.
- SQL/command tersanitasi: `information_schema.COLUMNS` untuk nama/tipe/nullability/generated expression, `information_schema.STATISTICS` untuk PK/unique/index, `WHERE TABLE_NAME = ?`; timeout 5–6 detik; `START TRANSACTION READ ONLY` lalu `ROLLBACK`. Tidak ada SELECT kolom bisnis/baris ticket.
- Hasil pengujian aktual: 84 kolom aktual dan 84 nama source mapping; tidak ada missing/extra names; incident memiliki unique index; PK `id_ticket`; 36 nama index; `operational_bucket` dan `kpi_seg` STORED GENERATED; empat kolom NOT NULL. Enam type drift dari Prisma sesuai Phase-0A (`reported_date_dt`, `classification_flag`, `onu_rx`, `status_manja`, `validation_flagged_at`, `ttr_deadline_at`). Ekspresi aktual: Customer tidak mensyaratkan flag `TECHNICAL`, Proactive SQM tidak mensyaratkan channel 50/83, dan Unspec memeriksa `jenis_tiket_2`; ini mereproduksi tiga contoh konflik di owner packet. Data rows terdampak: 0. `git diff --check` belum dijalankan setelah perubahan ini; tidak ada app tests/build.
- Keputusan teknis: actual local DDL menambah bukti teknis bahwa SQL rule masih aktif, tetapi tidak menjadikannya keputusan bisnis untuk v3. Blueprint kini membedakan Prisma type dari actual local MySQL type dan tetap menandai transform/value semantics belum tervalidasi.
- Risiko/kendala: local source provenance unclassified; query metadata tidak membuktikan source values, collation consequences, production parity, snapshot consistency, atau business intent. Bucket F01/F03 tetap pending owner validation. Tidak ada DML/DDL atau snapshot.
- Rollback: revert dokumentasi/metadata observations jika schema target registered berubah; tidak ada DB rollback karena query read-only.
- Langkah berikutnya: final `git diff --check` dan review dokumentasi; lanjutkan Phase 0C hanya pada bukti yang diperoleh secara sah. Source snapshot, live NOSSA, dan restore tetap menunggu registered runbook/artefak.
- Pesan commit: `docs(phase-0c): verify live legacy field and bucket metadata`.

## 2026-11-27 — Align migration documents with verified source metadata and archive scope

- Phase: Phase 0C — C0C-02/C0C-05 evidence normalization.
- Tindakan: mencatat six type drifts pada mapping 84 fields, memperjelas bahwa `reported_date_dt` adalah DATETIME tanpa timezone, menghubungkan bukti actual generated expressions pada keputusan bucket, dan menghapus sisa wording yang meminta keputusan Superadmin archive-reader. Rilis awal tetap tanpa archive reader aplikasi.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Source-Audit.md`, `docs/PRD.md`, `docs/Database.md`, `docs/Handover.md`.
- Database target: metadata lokal MySQL `dompis_db` saja; tidak ada data baris ticket, sumber nonlokal, atau credential dalam output dokumentasi.
- SQL/command tersanitasi: parameterized `information_schema` metadata query untuk `ticket` columns, unique indexes, generated columns/expressions; sesi read-only dan rollback. Tidak ada query `SELECT` atas kolom fakta ticket.
- Hasil pengujian aktual: nama source field dan mapping sama-sama 84 tanpa missing/extra; MySQL `incident` unique; 36 index names; dua STORED GENERATED; 6 tipe berbeda dari Prisma. Actual generated logic cocok dengan contoh konflik config vs SQL vs Rekap pada tiga skenario sintetis. `git diff --check` lulus setelah sinkronisasi final. Tidak ada ticket record terdampak (0); tidak ada app tests/build.
- Keputusan teknis: bukti local DDL adalah perilaku aplikasi aktif saat ini, bukan persetujuan semantik bisnis v3. Field type transforms dan nilai masih harus diverifikasi terhadap snapshot yang sah. Archive tetap disimpan tanpa expiry, tanpa pembaca aplikasi pada initial release.
- Risiko/kendala: row provenance lokal tidak diklasifikasikan; generated expressions memberi bukti konflik, tetapi F01/F03 intent/precedence masih memerlukan konfirmasi pemilik. NOSSA order/window evidence dan registered snapshot/restore/least-privilege belum tersedia.
- Rollback: revert only documentation observations if registered metadata target changes; no database/runtime rollback required.
- Langkah berikutnya: jangan ulangi pertanyaan yang sudah dijawab. Menunggu jawaban spesifik bucket yang sudah diminta sebelumnya; sambil itu lanjutkan review sisa field transforms serta gate technical yang dapat diperiksa tanpa source copy atau live endpoint.
- Pesan commit: `docs(phase-0c): align discovery with verified ticket metadata`.

## 2026-11-27 — Record type-conversion and JSONB contract risks

- Phase: Phase 0C/0D — C0C-05 field transform and candidate schema safety.
- Tindakan: membandingkan candidate Drizzle `tickets` dengan tipe source aktual dan menambahkan gate yang mencegah truncation atau konversi kehilangan makna. String typed projections menggunakan PostgreSQL `text`; conversion berisiko utama adalah date/time tanpa timezone, `gaul` string→integer, boolean semantics, bucket nullability/constraint, dan archive JSONB yang saat ini memakai `Record<string, unknown>`. Menambahkan bukti bahwa generated operational bucket dapat menghasilkan NULL dan memisahkan ia dari `kpi_seg`.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/README.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses pada tindakan ini; penilaian memakai metadata read-only dan Drizzle schema dalam repository yang telah diperiksa sebelumnya.
- SQL/command tersanitasi: tidak ada SQL baru; inspeksi `packages/db/src/schema.ts` dan docs; `git diff --check`.
- Hasil pengujian aktual: tidak menjalankan app tests/build; hasilnya static schema review. `git diff --check` dijalankan setelah edit.
- Keputusan teknis: jangan menormalisasi source invalid/missing jadi nilai default. Payload history harus memiliki tipe konkrit yang meliputi 84 source fields saat importer dibuat; generated bucket null tidak dapat dimasukkan ke NOT NULL tanpa keputusan classifier/disposition.
- Risiko/kendala: belum ada snapshot/value distribution yang disetujui untuk menguji parser/casts; business intent F01/F03 masih belum dijawab.
- Rollback: revert catatan jika schema candidate berubah setelah ADR/review; tidak ada database/runtime rollback.
- Langkah berikutnya: tetap di safe boundary, sinkronkan sisa dokumentasi dan tunggu keputusan bucket yang sudah diminta; jangan mulai ETL sebelum snapshot/restore terdaftar.
- Pesan commit: `docs(phase-0c): record field conversion and archive type gates`.

## 2026-11-27 — Reconcile Phase 0B summary with owner decisions

- Phase: Phase 0C — cross-phase decision consistency.
- Tindakan: memperbarui ringkasan Phase 0B yang masih menyebut default Semesta/granularity dan GAUL sebagai keputusan terbuka, serta Workzone dictionary/crosswalk dan owner privilege mapping sebagai prasyarat yang perlu diminta ulang. Menyelaraskan Implementation Plan dengan gate Phase 0C aktual.
- File berubah: `docs/Phase-0B-Discovery.md`, `docs/Implementation-Plan.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint.
- SQL/command tersanitasi: `rg` untuk keputusan stale; `sed` pada Phase 0B/Implementation Plan; `git diff --check`.
- Hasil pengujian aktual: static cross-doc audit menemukan tiga stale gates; seluruhnya kini menunjuk keputusan 30 hari, GAUL deferral, dan preserve-unmapped Workzone policy. `git diff --check` lulus. Tidak ada test/build/DB/API.
- Keputusan teknis: latest owner decisions override older discovery candidates; Phase 0B remains complete as discovery, while Phase 0C owns unresolved evidence/contract gates. No crosswalk or access expansion is inferred.
- Risiko/kendala: F01/F03 bucket intent, non-PRD KPI metrics, NOSSA pagination/reopen evidence, offsetless fields, and registered migration snapshot/restore remain unresolved.
- Rollback: restore prior wording only if owner changes the recorded product decisions; no runtime/schema/database rollback.
- Langkah berikutnya: audit remaining active docs for stale blockers and contradictions; continue safe discovery until a genuine owner/source-policy blocker prevents further progress.
- Pesan commit: `docs(phase-0c): reconcile discovery with owner decisions`.

## 2026-11-27 — Narrow offsetless timestamp gate to the observed booking field

- Phase: Phase 0C — C0C-01/C0C-02 timestamp contract.
- Tindakan: menyamakan Phase 0C TTR matrix dan Data Contract: report/resolve/status ISO timestamps dalam sampel memuat `+07:00`; hanya `C_BOOKING_DATE` yang teramati offsetless. Kode lama menafsirkan input tanpa offset sebagai WIB, dan sampel kompatibel dengan WIB, tetapi itu belum menjadi bukti otoritatif timezone upstream. Gate kini khusus pada `C_BOOKING_DATE` jika dikonsumsi sebagai instant; raw string wajib dipertahankan.
- File berubah: `docs/Phase-0C-TTR-Legacy-Path-Matrix.md`, `docs/Data-Contract.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: inspeksi fixture JSON tersanitasi dan docs; `git diff --check`.
- Hasil pengujian aktual: perbedaan kata “semua offsetless fields” vs satu field teramati ditemukan dan dibatasi; tidak ada test/build/DB/API.
- Keputusan teknis: explicit offsets selalu digunakan. `C_BOOKING_DATE` WIB tetap compatibility candidate, bukan fakta upstream; jangan hitung booking-based Max TTR dari instant yang ditebak.
- Risiko/kendala: belum ada authoritative source timezone contract; booking-based Max TTR tetap belum aman untuk importer jika upstream tidak mengonfirmasi semantics.
- Rollback: revert wording bila source contract yang sah menunjukkan timezone berbeda; tidak ada runtime/schema/database rollback.
- Langkah berikutnya: audit sisa cross-phase stale wording; source proof tetap menunggu artifact yang disanitasi dan disetujui.
- Pesan commit: `docs(phase-0c): narrow offsetless timestamp contract gap`.

## 2026-11-27 — Clarify structural Area parent without reopening owner mapping

- Phase: Phase 0C/0D — C0C-03 organization hierarchy interpretation.
- Tindakan: mengoreksi ringkasan discovery/readiness yang masih mengesankan crosswalk Area–Region per baris harus diminta dari pemilik. Mencatat fakta teknis bahwa legacy `region` tidak punya `area_id`, sedangkan target tetap memiliki Area sebagai parent Region. Area baru ditetapkan sebagai structural level, bukan grouping yang ditebak dari label Region; migration design harus mencatat representasinya dan tidak boleh memberi Area scope luas ke user biasa.
- File berubah: `docs/Phase-0A-Discovery.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; menggunakan schema evidence yang sudah tercatat di Phase 0A.
- SQL/command tersanitasi: tidak ada SQL baru; inspeksi schema/mapping docs; `git diff --check`.
- Hasil pengujian aktual: static consistency check atas legacy parent chain vs target 5-level hierarchy; belum ada importer atau data migration. Tidak ada test/build/DB/API.
- Keputusan teknis: jangan menanyakan ulang crosswalk yang sudah ditolak sebagai kebutuhan; jangan mengarang kategori Area dari nama Region. Parent structural harus eksplisit di manifest/migration design dan bukan sumber automatic global authorization.
- Risiko/kendala: nama/code/implementasi structural node belum dimasukkan ke importer karena Phase 0C/3A belum memberi izin atau menjalankan migrasi; seluruh akun legacy tetap inactive sampai scope parity.
- Rollback: revisi dokumentasi dan candidate mapping bila owner memberi struktur baru; tidak ada database/runtime rollback.
- Langkah berikutnya: audit remaining cross-phase contradictions; lanjutkan hanya discovery dan fixture work yang tidak memerlukan business inference atau source copy.
- Pesan commit: `docs(migration): clarify structural area parent mapping`.

## 2026-11-27 — Narrow all active timezone gates to C_BOOKING_DATE

- Phase: Phase 0C — C0C-01/C0C-02 source timestamp semantics.
- Tindakan: menghapus wording luas “semua timestamp offsetless” yang tidak sesuai bukti sampel; hanya `C_BOOKING_DATE` teramati tanpa offset. Menyamakan Data Contract, owner packet, migration readiness, Phase 0A/TTR reference dengan syarat bahwa raw booking value dipertahankan dan tidak dikonversi sebagai instant tanpa bukti timezone.
- File berubah: `docs/Execution-Readiness.md`, `docs/Phase-0A-Discovery.md`, `docs/Data-Contract.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: pencarian wording di dokumen, inspeksi sanitized fixtures; `git diff --check`.
- Hasil pengujian aktual: docs gates now name only the observed field; no app/test/build/DB/API ran.
- Keputusan teknis: timestamp ISO offsets are preserved; `C_BOOKING_DATE` remains raw until a source-backed timezone contract confirms safe conversion for display Max TTR.
- Risiko/kendala: no upstream timezone evidence and closed→open/order/pagination still unavailable.
- Rollback: restore generalized wording only if new fields without offsets are observed; no runtime/schema/database rollback.
- Langkah berikutnya: continue cross-document audit, then report external gates still requiring artifact or authority.
- Pesan commit: `docs(phase-0c): scope timezone evidence to booking field`.

## 2026-11-27 — Document inclusive NOSSA window boundary conflict

- Phase: Phase 0C — C0C-01 pagination/window completeness.
- Tindakan: membandingkan OAS summary yang supplied dengan planner dan iterator window legacy. Menemukan kontrak OAS menyebut `date_from`/`date_to` inclusive, sedangkan client mengasumsikan half-open; adjacent windows dan bisect mengulang midpoint. Planner comment juga menyebut probe count padahal caller menggunakan full page pagination dan deteksi overflow di offset ceiling. Menambahkan technical debt dan menghubungkan ke gate C0C-01.
- File berubah: `docs/Technical-Debt-Audit.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada live endpoint dipanggil. Hanya dokumentasi supplied dan source legacy lokal dibaca statis.
- SQL/command tersanitasi: `sed`/`nl -ba` pada `dompis_v2/lib/external-db/qosmic-bridge/{window-planner.ts,nossa.ts}`; inspeksi `docs/Data-Contract.md`; `git diff --check`.
- Hasil pengujian aktual: static line-level comparison menemukan overlap pada adjacency/midpoint windows dan full-window reread after overflow under inclusive semantics; not a live behavior test. Tidak ada test/build/DB/API.
- Keputusan teknis: v3 harus memakai interval yang sesuai inclusive server contract atau reconciliation window overlap secara teruji; exact-payload hash saja bukan conflict resolver untuk versi ticket berubah.
- Risiko/kendala: supplied OAS summary belum dibuktikan dengan endpoint fixture boundary; closed-window completeness, tie order dan closed→open precedence tetap unresolved.
- Rollback: revert only if authoritative OAS revision contradicts the recorded inclusive semantics; no runtime/schema/database rollback.
- Langkah berikutnya: lengkapi bukti upstream/fixture boundary tanpa live request; teruskan audit static contract sampai seluruh gap yang dapat ditutup dari repository selesai.
- Pesan commit: `docs(phase-0c): record inclusive window boundary risk`.

## 2026-11-27 — Record shallow legacy NOSSA response validation

- Phase: Phase 0C — C0C-01 response contract validation.
- Tindakan: membaca runtime validator legacy versus declared response type dan sanitized endpoint envelopes. Validator hanya memeriksa `ok`, array `data`, serta row object; metadata pagination, resource/request correlation, `matched_by`, dan incident yang dikembalikan tidak divalidasi.
- File berubah: `docs/Technical-Debt-Audit.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada DB diakses; tidak ada API live dipanggil; source project lama dibaca read-only.
- SQL/command tersanitasi: `sed`/`rg` pada `nossa.ts`/`types.ts`; inspeksi fixture synthetic tersanitasi; `git diff --check`.
- Hasil pengujian aktual: static source comparison only; no malformed response was requested or observed. Tidak ada test/build/DB/API.
- Keputusan teknis: v3 adapter harus menganggap respons network sebagai `unknown`, memvalidasi envelope/resource/incident/page metadata sebelum menerima data atau memajukan coverage.
- Risiko/kendala: fixture belum mencakup metadata invalid, mismatch resource/incident, atau malformed pagination; source ordering, offset semantics dan completeness tetap belum divalidasi upstream.
- Rollback: revise audit note if a newer legacy client path disproves it; no runtime/schema/database rollback.
- Langkah berikutnya: lanjutkan audit kontrak/bukti source yang tersedia; jangan port validator legacy atau membuat live request tanpa runbook.
- Pesan commit: `docs(phase-0c): document NOSSA validation gaps`.

## 2026-11-27 — Add explicit NOSSA transport and pagination acceptance cases

- Phase: Phase 0C — C0C-01 fixture/quality-gate preparation.
- Tindakan: memperluas golden fixture plan dengan kasus sintetis untuk resource mismatch, incident mismatch, envelope/meta malformed, page-count semantics, inclusive date boundaries, dense same-second pages, dan mutation selama overflow rescan. Seluruhnya ditandai sebagai expected tests yang belum dijalankan, bukan klaim kontrak live.
- File berubah: `docs/Phase-0C-Lifecycle-Golden-Fixture.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses; tidak ada endpoint dipanggil; tidak ada payload pelanggan asli digunakan.
- SQL/command tersanitasi: tidak ada SQL/API command; inspeksi `Data-Contract.md`, sanitized fixture dan legacy source observations; `git diff --check`.
- Hasil pengujian aktual: hanya dokumentasi test/acceptance plan; tidak ada test/build/DB/API yang dijalankan.
- Keputusan teknis: pagination metadata bukan jaminan total-window completeness; inclusive boundaries plus offset overflow require exact duplicate reconciliation and explicit version conflict rules; malformed pages cannot advance coverage.
- Risiko/kendala: v3 adapter belum diimplementasikan; upstream order/reopen/window guarantee tetap tanpa authoritative evidence.
- Rollback: hapus/revise test-case expectations bila versi OAS resmi yang sah bertentangan; no runtime/schema/database rollback.
- Langkah berikutnya: selesaikan audit blueprint/contract evidence yang tersedia, lalu tetap pada safe boundary ketika hanya external evidence atau owner decision yang dapat menutup gate.
- Pesan commit: `docs(phase-0c): specify NOSSA transport acceptance cases`.

## 2026-11-27 — Record missing versioned NOSSA API specification artifact

- Phase: Phase 0C — C0C-01 API contract provenance.
- Tindakan: mencari file OpenAPI/Swagger versi asli di dokumentasi workspace dan checkout legacy. Ditemukan hanya ringkasan OAS yang telah ditulis ke Data Contract dan legacy client source; tidak ada file OAS versioned sehingga full schema/revision/hash tidak dapat diverifikasi ulang secara lokal.
- File berubah: `docs/Data-Contract.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: `rg --files` terfilter untuk `openapi`, `swagger`, `qosmic`, `nossa`, API YAML/JSON; tidak menampilkan credential atau payload pelanggan.
- Hasil pengujian aktual: local file inventory menemukan docs contract/fixture dan source adapter, tetapi tidak menemukan versioned OAS file. Tidak ada test/build/DB/API.
- Keputusan teknis: ringkasan owner tetap berguna sebagai supplied evidence, tetapi tidak boleh dilabeli independently verified OpenAPI contract sampai artefak versi/hash tersedia.
- Risiko/kendala: exact parameter schema, endpoint response schema, and contract changes cannot be diffed against authoritative artifact; live call remains prohibited without approved budget/credentials.
- Rollback: update provenance if the owner supplies the versioned OAS artifact; no runtime/schema/database rollback.
- Langkah berikutnya: proceed with documented/sanitized evidence; request the original API spec only if the owner wants exact upstream contract confirmation before implementation.
- Pesan commit: `docs(phase-0c): record NOSSA contract artifact gap`.

## 2026-11-27 — Reconcile Phase 0C exit status across readiness documents

- Phase: Phase 0C — final documentation consistency review for this pass.
- Tindakan: memeriksa konsistensi status/gate antara `Phase-0C-Contract-Access-Discovery.md`, `Execution-Readiness.md`, `Implementation-Plan.md`, `Phase-3A-Migration-Readiness.md`, `Data-Contract.md`, owner decision packet, dan catatan kontrak NOSSA terbaru. Seluruhnya sepakat bahwa keputusan owner yang sudah diberikan dicatat, tetapi Phase 0C masih terbuka; tidak ada dasar aman untuk menandainya selesai.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada database diakses atau diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: `rg`/`sed` pada readiness dan contract docs; `git diff --check`; pemeriksaan `git status --short` dan diff dokumen.
- Hasil pengujian aktual: `git diff --check` lulus. Tidak ada test/build, koneksi database, migrasi, atau API call pada pemeriksaan ini.
- Keputusan teknis: Phase 0C tetap open karena gate faktual yang tidak dapat disimpulkan dari source code lama: bukti replay closed→open dan pagination/window upstream; konfirmasi F01/F03 bucket; definisi membership/denominator KPI yang belum ada di PRD; kontrak timezone `C_BOOKING_DATE` jika digunakan; validasi transform 84 field dan kontrol arsip; snapshot MySQL konsisten/role least-privilege; serta bukti restore PostgreSQL terisolasi. Default report, lifecycle, role, mapping organisasi, Semesta 30 hari, GAUL/MTTR deferral, sumber `source_vlookup`, retensi tanpa expiry, dan sumber logis `dompis_db` tidak diminta ulang.
- Risiko/kendala: menutup phase atau memulai ETL sekarang akan mengubah asumsi yang belum terbukti menjadi data/access/business behavior. Database Access saat ini belum mendaftarkan snapshot atau restore rehearsal; kontrak live NOSSA tetap tidak boleh dipanggil.
- Rollback: catatan audit ini dapat direvisi bila ada artefak atau keputusan yang bertentangan; tidak ada runtime/schema/data rollback.
- Langkah berikutnya: sediakan hanya bukti eksternal yang disebut pada Owner Decision Packet dan Database-Access runbook; setelah itu perbarui checklist dan lakukan exit review. Pekerjaan static yang tidak bergantung pada gate dapat dilanjutkan, tetapi Phase 0C belum selesai dan Phase 3A belum boleh dimulai.
- Pesan commit: `docs(phase-0c): reconcile exit gates and readiness status`.

## 2026-11-27 — Trace legacy Detail WO HI payload against v3 product scope

- Phase: Phase 0C — C0C-05 field disposition and F04 contract discovery.
- Tindakan: menginspeksi route Detail WO HI lama dan membandingkan field yang dipilih/dikembalikan dengan F04 PRD serta mapping 84 field. Menambahkan pemisahan eksplisit antara data yang pernah dipaparkan legacy dengan field yang boleh masuk output v3: kontak/alamat tetap restricted archive, atribusi dan assignment teknisi tidak dibangun, `status_update` bukan lifecycle NOSSA, serta nilai status TTR lama tidak menggantikan aturan Max-TTR v3.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Legacy-Field-Mapping.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; checkout legacy dibaca read-only; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: pembacaan `dompis_v2/app/api/tickets/daily/detail-wo-hi/route.ts`; pencarian field usage pada source ticket/report legacy; inspeksi F04 PRD dan mapping; `git diff --check`.
- Hasil pengujian aktual: static field/payload comparison saja. Tidak ada customer value dicatat; tidak ada test/build/DB/API dijalankan.
- Keputusan teknis: legacy output bukan allowlist v3. F04 menentukan output awal; archive retention tidak otomatis memberi hak baca aplikasi. Untuk list/summary/export baru, gunakan satu predicate scope/domain dan keyset sesuai kontrak v3, bukan offset/dua jalur filter legacy.
- Risiko/kendala: field tambahan yang mungkin dibutuhkan pengguna di luar F04 memerlukan perubahan scope produk; 84 field transforms dan perlindungan archive masih memerlukan validasi terhadap snapshot konsisten.
- Rollback: koreksi klasifikasi dokumentasi bila PRD disetujui berubah atau source path berbeda; tidak ada runtime/schema/data rollback.
- Langkah berikutnya: gunakan F04 sebagai allowlist ketika menutup disposition setiap field; lanjutkan hanya audit source-backed yang tidak membuka akses atau menambah fitur di luar PRD. Phase 0C tetap open pada gate upstream, bucket/KPI, archive/mapping, dan snapshot/restore.
- Pesan commit: `docs(phase-0c): align legacy Detail WO HI fields with PRD scope`.

## 2026-11-27 — Reconcile deferred GAUL with ticket field inventory

- Phase: Phase 0C/0D — C0C-05 field disposition and deferred-feature schema consistency.
- Tindakan: membandingkan keputusan owner bahwa GAUL/recurring ditunda dengan PRD F02, `Legacy-Field-Mapping.md`, dan candidate Drizzle/schema SQL. Menemukan source field `gaul` masih diarahkan ke typed `tickets.gaul_count`, walaupun fitur tidak ada dalam rilis awal. Memindahkan disposition dokumentasi source ke archive-only, mempertahankan string mentah tanpa konversi angka, memperbarui hitungan draft 38/8/38 menjadi 37/8/39, serta mencatat bahwa kolom typed candidate masih perlu direkonsiliasi sebelum schema dibekukan.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Execution-Readiness.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada source row dibaca atau disalin.
- SQL/command tersanitasi: pencarian `gaul_count` dan jumlah disposition pada docs/Drizzle schema/migration; inspeksi PRD dan keputusan GAUL; `git diff --check`.
- Hasil pengujian aktual: pemeriksaan statis menemukan kandidat kolom masih ada di Drizzle dan SQL migration. Hitungan draft mapping sekarang 37 typed / 8 restricted / 39 archive-review = 84. Tidak ada test/build/API/DB dijalankan.
- Keputusan teknis: retensi historis tidak berubah—nilai lama `gaul` tetap masuk archive tanpa expiry; fitur/runtime GAUL tetap ditunda. Kolom schema hanya kandidat dan belum dihapus karena target lokal tidak boleh diasumsikan kosong atau disposable.
- Risiko/kendala: mapping dan schema candidate sementara tidak selaras sampai Phase 0D membuat migration aman untuk menghapus kolom typed yang tidak dipakai. Perubahan DDL baru dapat dilakukan setelah target dan rollback diperiksa.
- Rollback: pulihkan disposition `gaul_count` hanya jika GAUL kembali disetujui sebagai bagian release dan definisi source/count tervalidasi; tidak ada DB/runtime rollback pada pekerjaan ini.
- Langkah berikutnya: pada finalisasi Phase 0D, cek target aktual dan dependency terlebih dulu, lalu buat migration reviewable untuk membuang candidate column tanpa menghapus original archive value. Lanjutkan field review berbasis PRD; Phase 0C dan Phase 0D tetap terbuka.
- Pesan commit: `docs(phase-0c): keep deferred GAUL out of typed ticket scope`.

## 2026-11-27 — Trace PRD menu fields to candidate schema and rules

- Phase: Phase 0C/0D — menu-to-field contract/readiness review.
- Tindakan: memetakan F01–F04 PRD ke field kandidat dan gate yang sudah terdokumentasi. Menandai coverage field struktural untuk incident/status/workzone/report date/ticket types/Max TTR, tetapi membedakan keberadaan kolom dari persetujuan transform/rule. Menambahkan risiko bucket pada F01/F03, timestamp transform dan report membership pada F02, serta timezone booking untuk F04. Memperbaiki referensi section setelah penambahan trace Detail WO HI dan memperbarui Database design wording agar tidak lagi mengusulkan GAUL sebagai kebutuhan typed field pada rilis awal.
- File berubah: `docs/Phase-0D-Design-Readiness.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Database.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: `rg` pada PRD dan mapping field; inspeksi detail F01–F04 dan candidate schema/docs; `git diff --check`.
- Hasil pengujian aktual: static traceability review saja; tidak ada test/build/API/DB dijalankan. Matrix mencatat candidate field families dan unresolved gates, bukan menyatakan semua aturan siap.
- Keputusan teknis: schema presence tidak sama dengan business approval. Shared scope/domain predicate tetap wajib untuk list/summary/drilldown/export. GAUL tetap archive-only dalam initial scope; `gaul_count` candidate reconciliation tetap menjadi pekerjaan Phase 0D sebelum DDL freeze.
- Risiko/kendala: F01/F03 belum dapat menampilkan angka bucket final; F02 membership/transform masih perlu review; booking timezone belum terbukti. ETL/schema freeze tetap belum siap.
- Rollback: revisi matrix bila PRD atau source contract yang disetujui berubah; tidak ada runtime/schema/data rollback.
- Langkah berikutnya: selesaikan gap berbasis bukti pada field inventory, lalu jalankan exit review setelah source contract, bucket/KPI, protected archive, snapshot dan restore gates dipenuhi. Jangan memulai ETL sebelum itu.
- Pesan commit: `docs(phase-0c): map product menus to ticket field readiness`.

## 2026-11-27 — Separate operational detail JSON from restricted history

- Phase: Phase 0C/0D — C0C-05 archive access and hot-data disclosure review.
- Tindakan: menemukan contoh pada `Database.md` yang menyebut contact/name/address sebagai isi candidate `tickets.detail`, bertentangan dengan kebijakan bahwa archive tidak memiliki reader aplikasi pada rilis awal. Mengubah blueprint detail menjadi allowlist eksplisit non-sensitive; PII/identitas teknisi/free text yang belum diklasifikasikan tetap hanya di `ticket_legacy_archive`. Menambahkan gap bahwa key allowlist dan DTO tests harus didefinisikan sebelum JSON detail diisi.
- File berubah: `docs/Database.md`, `docs/schema-proposed.sql`, `docs/Phase-0D-Design-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada payload pelanggan disalin.
- SQL/command tersanitasi: inspeksi schema proposal, security policy, dan archive candidate; edit dokumentasi; `git diff --check`.
- Hasil pengujian aktual: review konsistensi dokumentasi; tidak ada test/build/API/DB dijalankan.
- Keputusan teknis: `tickets.detail` bukan pengganti archive atau reader PII. Hanya key yang diklasifikasikan dan diizinkan eksplisit boleh keluar melalui DTO normal; seluruh historical source values tetap disimpan pada archive tanpa auto-expiry sesuai keputusan owner.
- Risiko/kendala: candidate schema tidak memiliki constraint DB untuk key-level JSON allowlist; implementasi harus menegakkan typed DTO/domain validation dan membuktikannya dengan tests sebelum detail diisi. Archive access/storage control masih belum diuji.
- Rollback: kembalikan contoh/aturan hanya bila owner mengubah kebijakan field exposure; tidak ada runtime/schema/data rollback pada pass dokumentasi.
- Langkah berikutnya: review apakah JSONB diperlukan sama sekali setelah list/detail PRD fields dimatangkan; jika tetap diperlukan, tulis allowlist non-PII yang testable dan redaction policy untuk free text. Fase 0C/0D tetap terbuka.
- Pesan commit: `docs(security): restrict operational ticket detail fields`.

## 2026-11-27 — Reconcile NOSSA field mapping with PRD and data minimization

- Phase: Phase 0C — C0C-01/C0C-05 source field and privacy contract.
- Tindakan: mencocokkan 103 observed NOSSA key mappings dengan F01 dan keputusan GAUL/assignment/security. Memperbaiki `service_no` dari restricted/omit menjadi typed exact-search key yang wajib memakai scope predicate dan tidak boleh masuk log; memindahkan GAUL dari typed output ke deferred/not stored for live v3; menghapus target `detail.*` untuk PII, actor/assignment references, internal host identifiers dan free text diagnostics yang tidak punya initial PRD need. Mapping `detail.*` dibatasi pada non-sensitive operational allowlist.
- File berubah: `docs/Field-Mapping.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; hanya fixture NOSSA sintetis tersanitasi yang dibaca lokal; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: inspeksi `Field-Mapping.md`, `PRD.md`, `Phase-0C-NOSSA-Incident-Fixture-Sanitized.json`, `Data-Contract.md`; `git diff --check`.
- Hasil pengujian aktual: static mapping/fixture-key review; tidak ada nilai fixture sensitif dicatat. Tidak ada test/build/API/DB dijalankan.
- Keputusan teknis: requirement F01 exact service-number search adalah tujuan yang cukup untuk menyimpan `service_no` secara typed, dengan scope-enforced lookup. GAUL, PII, actor/assignment metadata, dan data bebas yang belum diklasifikasikan tidak disimpan di hot ticket/detail pada rilis awal. History MySQL tetap dipertahankan di archive sesuai no-expiry decision.
- Risiko/kendala: keamanan `summary` dan key detail lain yang secara tekstual dapat memuat PII tetap perlu field-level output review; source fixtures tidak mendefinisikan seluruh semantics/missing behavior. Adapter belum diimplementasikan.
- Rollback: revisi mapping hanya bila PRD atau persetujuan field exposure berubah; tidak ada runtime/schema/data rollback.
- Langkah berikutnya: validasi seluruh output field yang hendak ditampilkan/export terhadap field allowlist PRD dan review free-text sensitivity; pertahankan gate pagination/reopen upstream dan snapshot/archive. Phase 0C tetap open.
- Pesan commit: `docs(phase-0c): reconcile NOSSA fields with product scope`.

## 2026-11-27 — Add free-text and service-number output safeguards

- Phase: Phase 0C/0D — NOSSA DTO/export and field privacy contract.
- Tindakan: menelusuri kembali seluruh row NOSSA yang masih menargetkan field `detail.*` atau membawa restricted handling. Memindahkan `EXTERNALSYSTEM_TICKETID` dari detail karena tidak memiliki kebutuhan PRD awal; membedakan penyimpanan typed candidate `summary` dari izin menampilkannya; mencatat bahwa summary/symptom/solution/diagnostic free text harus menunggu field-level output allowlist dan sensitivity review. Menambahkan aturan logging bahwa nilai `service_no` untuk exact lookup tidak dicatat.
- File berubah: `docs/Field-Mapping.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Security.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: `rg` atas handling/target rows `Field-Mapping.md`; pembacaan Security/PRD; `git diff --check`.
- Hasil pengujian aktual: static consistency review menemukan tidak ada lagi restricted omit row yang menunjuk `detail.*` pada subset yang diperiksa. Tidak ada test/build/API/DB dijalankan.
- Keputusan teknis: penyimpanan field kandidat terpisah dari persetujuan API/export; no raw free-text exposure by default. Pencarian service number hanya melalui query ter-scope dan log tanpa nilai pencarian.
- Risiko/kendala: kebijakan khusus untuk menampilkan summary/symptom/solution belum disetujui; initial DTO harus tetap minimal sampai field allowlist final ditulis. No live contract call or data migration.
- Rollback: sesuaikan output allowlist hanya setelah keputusan produk/privacy terdokumentasi; tidak ada runtime/schema/data rollback.
- Langkah berikutnya: audit complete NOSSA-to-ticket mapping against candidate target and verify all normal DTO/export fields are approved by PRD; then continue remaining Phase 0C evidence gates.
- Pesan commit: `docs(security): constrain ticket text and identifier output`.

## 2026-11-27 — Identify unmapped source-only columns in candidate schema

- Phase: Phase 0C/0D — NOSSA field mapping and schema alignment review.
- Tindakan: menelusuri typed targets dan perubahan terakhir di NOSSA Field Mapping ke `packages/db/src/schema.ts` dan candidate SQL. Ditemukan `tickets.reported_by` masih ada di candidate schema, padahal NOSSA `ReportedBy` sekarang dikecualikan karena tidak punya kebutuhan PRD awal; `gaul_count` juga stale karena GAUL ditunda. Menambahkan keduanya sebagai schema-reconciliation gates, bukan melakukan DDL. Mengonfirmasi `service_no` tersedia sebagai typed field untuk F01 exact search.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Execution-Readiness.md`, `docs/Database.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; hanya source schema file diperiksa.
- SQL/command tersanitasi: `rg` pada Field-Mapping, Drizzle schema, candidate SQL dan readiness docs; `git diff --check`.
- Hasil pengujian aktual: static schema/mapping comparison menemukan dua kolom kandidat tanpa mapping initial ticket—`gaul_count` dan `reported_by`; tidak ada database dependency atau affected row diukur pada audit ini. Tidak ada test/build/API/DB dijalankan.
- Keputusan teknis: source-only field tanpa kebutuhan PRD tidak diisi lewat raw JSON atau alternate path. Pertahankan legacy history di archive sesuai kebijakan; keluarkan candidate column yang tidak dipakai melalui reviewed migration sebelum DDL freeze, setelah dependency/target/rollback diverifikasi.
- Risiko/kendala: Drizzle dan migration snapshot masih memuat kedua kolom, dan local target tidak diasumsikan kosong. Belum ada bukti bahwa keduanya bebas dari runtime references atau data pada target.
- Rollback: bila kelak disetujui kebutuhan bisnis, pulihkan typed mapping lewat migration non-destructive yang mempertahankan archive/source provenance; tidak ada rollback DB sekarang.
- Langkah berikutnya: Phase 0D harus memeriksa repository references serta target schema/data sebelum menyiapkan migration penyesuaian; lanjutkan review field-level output dan remaining contract gates.
- Pesan commit: `docs(phase-0c): align NOSSA field targets with candidate schema`.

## 2026-11-27 — Default-deny optional NOSSA detail keys

- Phase: Phase 0C/0D — C0C-01/C0C-05 operational payload minimization.
- Tindakan: meninjau semua `detail.*` target yang berlabel optional/allowlist pada Field Mapping. Karena tidak ada kebutuhan key JSONB yang dinyatakan secara eksplisit pada F01–F04, menetapkan seluruh detail key sebagai tidak aktif/omit pada initial release; satu key baru hanya dapat diaktifkan setelah kebutuhan PRD, sensitivitas, source semantics, DTO allowlist dan test dicatat. Memperjelas fallback bahwa kolom `detail` dapat dihapus dari candidate design bila tidak ada kebutuhan menu.
- File berubah: `docs/Field-Mapping.md`, `docs/Database.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada API dipanggil.
- SQL/command tersanitasi: review mapping rows `detail.*`, PRD F01–F04 dan candidate schema; `git diff --check`.
- Hasil pengujian aktual: static usage review tidak menemukan kebutuhan F01–F04 yang secara eksplisit memerlukan key `detail.*`; ini tidak membuktikan field tersebut tak pernah bermanfaat di masa depan. Tidak ada test/build/DB/API dijalankan.
- Keputusan teknis: jangan menganggap candidate JSONB allowlist sebagai izin ingest; object tetap kosong di rilis awal. PII dan free text tetap di luar hot detail; archive historis MySQL tetap terpisah dan no-expiry.
- Risiko/kendala: kebutuhan operasional untuk beberapa source-detail field belum tercantum rinci pada PRD; jika diperlukan, perlu perubahan/penajaman field contract dan uji sensitivitas. Key JSONB tidak bisa dibatasi lewat constraint object-shape saat ini.
- Rollback: tambahkan kembali satu key hanya melalui review field-specific yang mencatat product need, access and test; tidak ada runtime/schema/data rollback sekarang.
- Langkah berikutnya: putuskan pada finalisasi 0D apakah `detail` harus dihapus dari schema kandidat atau dipertahankan kosong untuk future approved use; jangan mengisinya dengan full upstream response.
- Pesan commit: `docs(security): default deny optional ticket detail payloads`.

## 2026-11-27 — Remove restricted contact fields from initial detail drawer contract

- Phase: Phase 0C/0D — privacy/UI field contract consistency.
- Tindakan: menemukan Design System masih meminta “restricted contact fields” dalam drawer ticket, bertentangan dengan no-archive-reader dan DTO-minimization policy. Memperbarui drawer agar hanya menggunakan F01 DTO allowlist; contact/identity, archive data, dan free-text reason/solution yang belum ditinjau tidak tampil pada rilis awal.
- File berubah: `docs/Design-System.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada aplikasi dijalankan.
- SQL/command tersanitasi: `rg` lintas docs untuk `restricted contact fields`, `contact` dan `detail drawer`; edit Design System; `git diff --check`.
- Hasil pengujian aktual: dokumentasi UI contract telah diselaraskan pada referensi yang ditemukan; tidak ada test/build/browser/DB/API dijalankan.
- Keputusan teknis: UI drawer tidak menjadi jalur alternatif untuk membaca archive atau PII. Field tampilan harus tercantum dalam DTO allowlist dan memenuhi scope/action authorization.
- Risiko/kendala: DTO allowlist F01 belum diturunkan menjadi kontrak implementasi lengkap; field free-text tetap withheld sampai review sensitivitas selesai.
- Rollback: ubah UX contract hanya bersama keputusan field exposure yang eksplisit; tidak ada runtime/data rollback.
- Langkah berikutnya: audit sisa dokumentasi UI/export agar tidak mempromosikan restricted fields; setelahnya lanjut ke gate source/API dan field transform Phase 0C.
- Pesan commit: `docs(security): remove restricted fields from ticket drawer scope`.

## 2026-11-27 — Define a conservative F01 drawer and list DTO candidate

- Phase: Phase 0C/0D — PRD F01 output field contract.
- Tindakan: memperjelas PRD bahwa drawer membaca DTO lokal yang diizinkan, bukan raw payload atau archive. Menyusun candidate field groups untuk identity/lifecycle, freshness/age, geography/classification, SLA, bucket, service-number search, serta text/identity yang masih withheld. Mencatat bahwa daftar field exact harus disetujui/ditest sebelum API/UI F01 dirilis dan generic `detail` JSON bukan kontrak drawer.
- File berubah: `docs/PRD.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada API dipanggil.
- SQL/command tersanitasi: inspeksi PRD F01/AC01–AC09, DTO/security policy, ticket schema candidates; `git diff --check`.
- Hasil pengujian aktual: static requirement-to-field review saja; candidate matrix bukan test atau owner sign-off. Tidak ada test/build/DB/API dijalankan.
- Keputusan teknis: minimal scoped DTO memisahkan field search-only dari field yang dikembalikan; unknown bucket/SLA dan free text tidak diungkap sebagai nilai final sebelum rule/privacy gates lulus. Detail JSON tidak menjadi catch-all drawer payload.
- Risiko/kendala: PRD menyebut drawer namun tidak mencantumkan field-by-field allowlist; summary/symptom/solution visibility tetap belum disahkan. Generic detail JSON candidate berpotensi tak diperlukan.
- Rollback: edit candidate DTO jika PRD atau owner menyetujui field tambahan/berbeda; tidak ada runtime/schema/data rollback.
- Langkah berikutnya: selesaikan output allowlist dan field-level tests sebelum implementasi F01; audit sisa dokumen UI/export untuk konsistensi.
- Pesan commit: `docs(phase-0c): define conservative F01 ticket DTO scope`.

## 2026-11-27 — Recheck ticket drawer and archive wording across docs

- Phase: Phase 0C/0D — final UI/security contract consistency pass.
- Tindakan: mencari referensi drawer, payload detail, contact fields, dan archive reader di docs. Memastikan PRD meminta DTO lokal terpilih, bukan raw payload/archive; Design System dan Database/Security sekarang memakai kebijakan field allowlist serta deny-by-default yang sama. Tidak ditemukan kembali wording yang meminta contact field restricted pada drawer awal.
- File berubah: `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; aplikasi tidak dijalankan.
- SQL/command tersanitasi: `rg` lintas docs atas `detail drawer`, `restricted contact fields`, `archive reader`, dan PII/export wording; `git diff --check`.
- Hasil pengujian aktual: cross-document static search menghasilkan satu definisi F01 drawer yang konsisten; test/build/browser/DB/API tidak dijalankan.
- Keputusan teknis: UI F01 memakai DTO eksplisit yang sama dengan kontrak API; archive tidak dibaca oleh drawer. Kolom JSON detail yang tidak punya key terpilih dapat dihapus pada finalisasi schema.
- Risiko/kendala: exact field allowlist belum disepakati lengkap dan belum ada DTO implementation/acceptance fixture. Phase 0C/0D belum selesai.
- Rollback: ubah PRD/UI contract hanya melalui perubahan scope/keputusan field exposure; tidak ada runtime/database rollback.
- Langkah berikutnya: selesaikan field-level F01 acceptance contract dan schema reconciliation; lanjutkan external/source gates yang tersisa.
- Pesan commit: `docs(phase-0c): reconcile ticket drawer privacy contract`.

## 2026-11-27 — Reconcile historical discovery notes with current archive decisions

- Phase: Phase 0B/0C — C0C-05 decision provenance and handover consistency.
- Tindakan: menemukan dua dokumen aktif yang masih meminta owner memilih lokasi archive/retention atau menyetujui hak baca aplikasi. Memperbarui `Technical-Debt-Audit.md` untuk mencatat keputusan no-auto-expiry dan no-reader awal serta membatasi gap ke pembuktian teknis PostgreSQL archive; memperjelas `Phase-0C-Owner-Decision-Packet.md` bahwa operator backup/pemulihan sudah dicatat dan yang tersisa adalah kontrol implementasi; menandai status Phase 0B sebagai snapshot 26 November dengan keputusan owner berikutnya yang mengesampingkan status pada tanggal itu.
- File berubah: `docs/Technical-Debt-Audit.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0B-Discovery.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada API dipanggil.
- SQL/command tersanitasi: `rg` untuk wording archive/retention/owner decision; pembacaan dokumen discovery dan owner packet; `git diff --check`.
- Hasil pengujian aktual: pemeriksaan menemukan archive-vs-offline choice dan app-reader permission yang masih ditulis sebagai owner decision; dokumen aktif kini memisahkannya dari technical controls yang belum diuji. Tidak ada test/build/DB/API.
- Keputusan teknis: tidak meminta ulang masa retensi, storage choice sebagai owner business decision, atau Superadmin archive reader. PostgreSQL `ticket_legacy_archive` tetap candidate blueprint; implementation, encryption/backup, least-privilege and recovery audit controls remain technical gates.
- Risiko/kendala: archive belum diimplementasikan atau diuji; snapshot dan restore evidence tetap tidak tersedia. Histori Handover lama dipertahankan dan tidak diedit.
- Rollback: revisi status/provenance jika ada keputusan owner yang lebih baru; tidak ada runtime/data/schema rollback.
- Langkah berikutnya: teruskan audit stale owner questions di dokumen aktif, lalu finalkan transform/source evidence dan exit review Phase 0C.
- Pesan commit: `docs(phase-0c): reconcile archive decision provenance`.

## 2026-11-27 — Convert archive access choice into settled policy and technical checklist

- Phase: Phase 0C — C0C-05 owner-packet wording consistency.
- Tindakan: meninjau bagian akses archive pada Owner Decision Packet dan menemukan bentuk tabel “pilihan yang perlu ditentukan/rekomendasi” masih membuat kebijakan seolah belum diputuskan. Mengubahnya menjadi kebijakan owner yang telah ditetapkan—history sensitif no-expiry, no application reader awal, recovery operator/infrastructure controls, tidak ada hak archive otomatis untuk Superadmin—serta daftar bukti teknis storage/access/backup/restore yang belum disiapkan.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: inspeksi section akses/archive pada owner packet dan readiness; edit wording; `git diff --check`.
- Hasil pengujian aktual: static wording review; tidak ada test/build/DB/API dijalankan.
- Keputusan teknis: retensi, no app reader dan role pemulihan infrastruktur bukan lagi pilihan owner terbuka. Enkripsi, least-privilege, recovery audit trail, backup dan restore tetap harus dibuktikan sebelum migrasi.
- Risiko/kendala: dokumentasi kebijakan tidak membuktikan kontrol storage benar-benar diterapkan; archive dan snapshot masih belum direhearse.
- Rollback: kembalikan table framing hanya jika owner secara eksplisit mengubah kebijakan archive access; tidak ada runtime/data rollback.
- Langkah berikutnya: audit sisa owner-packet prompts untuk pertanyaan yang sudah dijawab; sisakan hanya bucket F01/F03 intent/precedence dan sumber/upstream technical evidence yang benar-benar belum ada.
- Pesan commit: `docs(phase-0c): settle archive access policy wording`.

## 2026-11-27 — Separate technical field verification from owner decisions

- Phase: Phase 0C — Owner Decision Packet clarity review.
- Tindakan: menemukan tabel kebutuhan field per menu berjudul seolah seluruh kelompok field masih memerlukan keputusan pemilik. Mengubahnya menjadi checklist verifikasi teknis terhadap PRD, DDL, dan source snapshot; menegaskan keputusan bisnis yang sudah direkam tidak dibuka ulang. Bagian bucket F01/F03 tetap menjadi satu validasi business intent yang memang belum dijawab.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint dipanggil.
- SQL/command tersanitasi: pembacaan section bukti kebutuhan produk dan pencarian frasa “perlu diputuskan/konfirmasi”; edit dokumen; `git diff --check`.
- Hasil pengujian aktual: wording checklist kini membedakan bukti transformasi teknis dari keputusan bucket owner; tidak ada test/build/DB/API.
- Keputusan teknis: mapping 84 field adalah pekerjaan evidence/migration engineering setelah snapshot, bukan 84 keputusan manual. Lifecycle/TTR/role/hierarchy/source_vlookup/retention tetap keputusan yang sudah ditetapkan.
- Risiko/kendala: F01/F03 bucket intent/overlap masih membutuhkan konfirmasi bisnis; source NOSSA ordering/pagination dan snapshot/restore membutuhkan bukti teknis eksternal.
- Rollback: kembalikan wording jika memang ditemukan field-specific business choice baru; tidak ada runtime/data/schema rollback.
- Langkah berikutnya: lanjutkan dokumentasi hanya untuk bukti teknis yang dapat diperoleh; jangan mengulang pertanyaan yang sudah dijawab.
- Pesan commit: `docs(phase-0c): distinguish owner decisions from field verification`.
## 2026-11-28 — Clarify the structural Area parent in migration contracts

- Phase: Phase 0C/0D — organization migration contract and readiness wording.
- Tindakan: menyelaraskan kontrak master migration, migration overview, validation gate, catatan Phase 2, dan readiness Phase 3A. Karena legacy Region tidak memiliki parent Area, setiap Region hasil migrasi ditempatkan di bawah satu parent Area struktural dengan identitas teknis stabil yang disimpan di manifest. Parent tersebut bukan pengelompokan bisnis, tidak memerlukan crosswalk Region per Region, dan tidak boleh menjadi target scope biasa.
- File berubah: `docs/Master-Data-Migration.md`, `docs/Migration.md`, `docs/Migration-Validation.md`, `docs/Phase-2-Organization-Auth.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Handover.md`.
- Database target: tidak ada database diakses/diubah; tidak ada endpoint NOSSA dipanggil.
- SQL/command tersanitasi: `rg` mencari wording crosswalk/parent Area yang usang pada dokumen terkait; `git diff --check`.
- Hasil pengujian aktual: static review atas perubahan dan pencarian istilah usang selesai; pemeriksaan diff whitespace berhasil. Tidak ada test, build, migrasi, benchmark, atau akses DB/API dijalankan.
- Keputusan teknis: identitas Area struktural harus stabil lintas rerun dan tidak boleh memperluas scope user; manifest/checkpoint menyimpan UUID dan kode teknisnya. Ini memperjelas keputusan hierarki owner yang sudah ada, bukan meminta keputusan organisasi baru.
- Risiko/kendala: implementasi migrasi nanti harus memastikan kode teknis tidak bertabrakan, UUID yang sama digunakan saat resume, dan authorization menolak grant ke parent struktural. Keunikan dictionary Workzone dan data snapshot tetap merupakan gate terpisah.
- Rollback: perubahan dokumentasi saja; pulihkan wording sebelumnya bila ada bukti bahwa schema legacy memiliki parent Area yang terverifikasi atau owner mengubah hierarki. Tidak ada rollback database/runtime.
- Langkah berikutnya: lanjutkan gate Phase 0C yang masih nyata—intent/precedence bucket F01/F03 dan bukti teknis upstream, snapshot konsisten, least-privilege migration, serta restore PostgreSQL terisolasi—tanpa membuka ulang keputusan hierarki.
- Pesan commit: `docs(migration): define structural Area parent without owner crosswalk`.

## 2026-11-28 — Verify synthetic PostgreSQL restore and legacy field inventory

- Phase: 0C/0D, C0C-05 and C0C-06.
- Tindakan: audit 84 field terhadap Drizzle, latihan backup/restore PostgreSQL terisolasi, dan sinkronisasi status bukti serta gate bucket F01/F03.
- File berubah: `docs/Execution-Readiness.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Handover.md`.
- Target database: `rehearsal_source` dan `rehearsal_restore` pada cluster PostgreSQL 18.7 sementara dengan socket privat. MySQL dan database kerja `dompis_v3` tidak diakses.
- Perintah tersanitasi: `initdb`, `pg_ctl`, `psql -X --single-transaction` untuk SQL migrasi 0000–0004, `pg_dump --format=custom`, `pg_restore --exit-on-error --single-transaction --no-owner --role=rehearsal_owner`, `shasum -a 256`, `cmp`, dan `python3` untuk audit inventaris.
- Hasil aktual: sandbox menolak shared memory. Setelah izin eskalasi, fixture pertama gagal karena `rule_version` wajib. Setelah fixture diperbaiki, restore dan assertion lulus. Jumlah tabel/constraint/index serta checksum isi sama. App role sintetis bisa membaca tiket dan tidak memiliki SELECT arsip. Audit statis menemukan 84 nama field unik dan 36 tujuan eksplisit yang semuanya ada. `git diff --check` lulus.
- Jumlah record: satu tiket sintetis, satu run, dan satu arsip pada tiap database sementara, di luar seed migration. Nol record bisnis terdampak.
- Keputusan teknis: catat restore sintetis sebagai bukti jalur pemulihan PostgreSQL. Bedakan dari bukti restore snapshot MySQL, role layanan aktual, dan enkripsi archive.
- Risiko dan blocker: snapshot legacy konsisten dan role migration terdaftar masih diperlukan. Aturan bucket serta kontrak urutan/paginasi NOSSA masih terbuka.
- Rollback: cluster sementara telah dihentikan. Perubahan repository berupa dokumentasi dan dapat direvert.
- Langkah berikutnya: validasi bukti upstream dan snapshot yang terdaftar. Tuntaskan aturan bucket setelah konfirmasi pemilik.
- Pesan commit: `docs(phase-0): record isolated restore and legacy field audit`.

## 2026-11-28 — Validate supplied NOSSA fixtures and reconcile phase exit evidence

- Phase: 0C/0D, contract and snapshot readiness.
- Tindakan: cari artefak kontrak upstream/snapshot di dokumentasi dan checkout referensi, periksa fixture NOSSA lokal, rincikan bukti minimum untuk reopen, replay, paginasi, closed window dan booking, serta selaraskan status restore di dokumen yang masih menyatakan belum pernah diuji. Catat metadata yang diperlukan untuk mendaftarkan snapshot MySQL.
- File berubah: `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/README.md`, dan `docs/Handover.md`.
- Database target dan jumlah record: tidak ada koneksi database atau endpoint. Nol record terdampak.
- Perintah tersanitasi: `rg --files` mencari artefak, `python3` memeriksa JSON fixture, dan `git diff --check`.
- Hasil aktual: fixture lulus pemeriksaan dua envelope, satu incident yang konsisten, transisi BACKEND ke CLOSED, offset eksplisit pada kedua status timestamp, dan tanpa offset pada kedua booking timestamp. Pencarian nama file tidak menemukan OpenAPI otoritatif atau snapshot MySQL yang terdaftar. Pemeriksaan whitespace lulus.
- Keputusan teknis: bukti fixture dibatasi pada dua observasi tersebut. Restore PostgreSQL sintetis sudah lulus. Restore snapshot legacy, role migrasi aktual, serta validasi nilai sumber tetap terbuka.
- Risiko dan blocker: bucket F01/F03 membutuhkan keputusan bisnis. NOSSA memerlukan bukti urutan replay dan paginasi dari upstream. Registrasi MySQL saat ini mengizinkan discovery terbatas dan belum mencakup capture snapshot.
- Rollback: revert perubahan dokumen ini. Tidak ada perubahan data atau runtime.
- Langkah berikutnya: gunakan artefak upstream yang disanitasi dan snapshot yang disetujui untuk menutup gate terkait. Gabungkan pesan commit setelah Phase 0 selesai sesuai arahan pemilik.

## 2026-11-28 — Exercise Bun/Drizzle journal recovery and synthetic historical cases

- Phase: 0C/0D, synthetic validation for C0C-05 and C0C-06.
- Tindakan: jalankan entry point migrasi Bun/Drizzle pada PostgreSQL sementara, ulangi migrasi, backup/restore, kemudian jalankan migrasi kembali. Jalankan test normalisasi incident dan periksa lima row sintetis dengan 84 key arsip.
- File berubah: `docs/Migration-Validation.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Handover.md`.
- Database target: `rehearsal_journal_source` dan `rehearsal_journal_restore` pada cluster PostgreSQL 18.7 sementara. Migrator adalah pemilik database non-superuser pada cluster tersebut. Nol record bisnis terdampak.
- Perintah tersanitasi: `initdb`, `pg_ctl`, `bun --no-env-file packages/db/src/migrate.ts` memakai DSN sementara, `pg_dump -Fc`, `pg_restore --no-owner --exit-on-error --single-transaction`, `psql -X`, `cmp`, `bun test packages/contracts/src/incident.test.ts`, dan `bun --no-env-file -e` untuk lima row sintetis.
- Hasil aktual: perbandingan jurnal cocok pada tiga eksekusi. Lima hash unik, 20 tabel, enam role, dan sepuluh grant seed. Bun test 2 lulus dan 0 gagal. Lima row lengkap mempertahankan 84 key saat JSON round trip. Normalisasi membuktikan tabrakan dua incident serta batas 100/101 karakter. Pemeriksaan whitespace lulus.
- Keputusan teknis: kecocokan jurnal setelah restore membuktikan jalur pemulihan migrasi schema Bun/Drizzle. Skenario arsip sintetis belum membuktikan perilaku importer atau decoding MySQL.
- Risiko dan blocker: snapshot MySQL, role aktual, aturan bucket, dan kontrak replay/paginasi NOSSA masih dibutuhkan. Jalur migrasi ETL historis dan enkripsi arsip belum diuji.
- Rollback: cluster sementara dihentikan. Perubahan dokumen dapat direvert tanpa perubahan database kerja.
- Langkah berikutnya: validasi nilai dan hak akses dari snapshot terdaftar saat tersedia. Pesan commit disiapkan setelah Phase 0 lulus.

## 2026-11-28 — Capture and restore the authorized MySQL snapshot

- Phase: 0C/0D, C0C-06 source and recovery evidence.
- Tindakan: verifikasi loopback dan socket MySQL lokal, pastikan 11 tabel sumber memakai InnoDB, capture dalam satu transaksi, simpan ciphertext di folder privat di luar Git, uji recovery key macOS Keychain, pulihkan dump ke MySQL terisolasi, simpan manifest, bukti restore dan helper lokal.
- File berubah: `docs/Database-Access.md`, `docs/Execution-Readiness.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/README.md`, `docs/Handover.md`. Snapshot dan helper tersimpan di luar repo.
- Target: sumber MySQL 8.0.46 pada `mysql_baru/dompis_db`; hasil pemulihan ke `dompis_snapshot_restore` di container sementara tanpa jaringan dengan direktori data tmpfs.
- Perintah tersanitasi: `information_schema.TABLES`, `mysqldump --single-transaction --quick --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --skip-triggers`, gzip, AES-256-GCM, `mysql --protocol=socket`, `COUNT(*)` per tabel, dan hash metadata terurut. Sandbox menolak koneksi Docker/loopback awal. Verifikasi berhasil setelah eskalasi.
- Hasil aktual: ciphertext 195,596,138 byte. Dekripsi autentik dan SQL SHA-256 cocok. Restore SQL lulus; 1.108.814 tiket, 84 kolom tiket, 4.098 user, 135 lookup, 543 master wilayah dan 15.853 row scope. Tidak ada perubahan row atau schema pada sumber. Artefak dan checksum tercatat di registrasi.
- Keputusan teknis: instance restore terisolasi menjadi jalur profiling, dengan reader SELECT terbatas. Capture memakai principal administratif lokal yang sudah ada. PostgreSQL target kerja tidak dipakai.
- Risiko dan blocker: DDL bersamaan tidak dimonitor independen. Restore off-host memerlukan latihan recovery Keychain yang terpisah. Validasi transform field, role migrasi PostgreSQL aktual, bukti NOSSA, serta prioritas bucket masih berjalan.
- Rollback: container pertama telah dihentikan dan data tmpfs dilepas. Backup terenkripsi dipertahankan. Tidak ada perubahan runtime atau database sumber untuk di-rollback.
- Langkah berikutnya: buktikan restricted reader pada restore kedua dan catat profil agregat. Pesan commit disiapkan setelah Phase 0 selesai.

## 2026-11-28 — Verify the snapshot reader and profile migration risks

- Phase: 0C, C0C-05 and C0C-06.
- Tindakan: ulangi pemulihan snapshot, buat akun SELECT sementara pada 11 tabel, verifikasi hak baca dan penolakan UPDATE, serta profilkan tanggal, Workzone, incident dan bucket sebagai agregat.
- File berubah: `docs/Database-Access.md`, `docs/Execution-Readiness.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Legacy-Field-Mapping.md`, dan `docs/Handover.md`. Bukti kedua disimpan di direktori snapshot privat.
- Target: `dompis_snapshot_restore`, MySQL 8.0.46 terisolasi tanpa jaringan dan memakai tmpfs. Server sumber dan PostgreSQL kerja tidak terlibat pada pengujian kedua.
- Perintah tersanitasi: restore melalui socket, `GRANT SELECT` pada 11 tabel, `SELECT COUNT(*), SUM(...)` dengan timeout sesi, dan `UPDATE ticket SET incident=incident WHERE 1=0` sebagai probe pada restore sementara. `node --check` memeriksa helper. `git diff --check` lulus.
- Hasil aktual: restore kedua cocok dengan jumlah baris dan hash schema pertama. Reader mereproduksi jumlah 1.108.814 tiket dan 135 lookup. MySQL menolak UPDATE dengan error 1142. Ada 39 tanggal laporan kosong, 39 companion NULL, 47 Workzone kosong, 28 incident nonkanonik, dan 264.121 bucket NULL. Nol record bisnis berubah.
- Keputusan teknis: profiling berikutnya memakai snapshot dan reader terbatas. Bucket NULL dipertahankan sebagai temuan untuk disposition eksplisit. Hasil agregat tidak membuktikan bahwa 39 tanggal kosong adalah ID yang sama dengan 39 companion NULL.
- Risiko dan blocker: validasi seluruh transform, role migrasi PostgreSQL aktual, bucket bisnis, dan kontrak upstream NOSSA tetap terbuka.
- Rollback: container restore kedua dihentikan dan role sementara ikut hilang. Snapshot terenkripsi dan bukti tetap disimpan. Perubahan repo berupa dokumentasi.
- Langkah berikutnya: gunakan snapshot terverifikasi untuk validasi nilai yang tersisa. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-28 — Exercise archive access and replay

- Phase: 0C/0D, C0C-05 archive control validation.
- Tindakan: jalankan migrasi SQL 0000–0004 di PostgreSQL sementara, buat role writer/API/worker/recovery, uji grant dan replay untuk row arsip sintetis.
- File berubah: `docs/Migration-Validation.md`, `docs/Phase-0D-Design-Readiness.md`, dan `docs/Handover.md`.
- Database target: `rehearsal_archive_acl` pada cluster PostgreSQL 18.7 dengan socket privat dan TCP dinonaktifkan. Database kerja tidak diakses.
- Perintah tersanitasi: `initdb`, `pg_ctl`, `psql -X --single-transaction`, `GRANT INSERT/SELECT` per kolom dan role, `SET ROLE`, dan `INSERT ... ON CONFLICT (legacy_ticket_id) DO NOTHING`.
- Hasil aktual: insert pertama menulis satu row sintetis. Replay menulis nol row dan hash asli tetap utuh. Writer hanya dapat membaca ID/hash dan ditolak saat membaca payload, UPDATE, dan DELETE. API/worker masing-masing ditolak saat membaca payload. Recovery membaca payload asli dan ditolak saat TRUNCATE. Server sementara dihentikan setelah assertion lulus.
- Keputusan teknis: kandidat writer memakai grant kolom minimum. Importer kelak harus membandingkan hash setelah konflik dan menghentikan batch jika nilainya berbeda sebelum checkpoint bergerak.
- Risiko dan blocker: drill belum menguji transaksi ETL dengan ticket FK, aplikasi nyata, enkripsi penyimpanan PostgreSQL, atau audit operator produksi.
- Rollback: cluster sementara dihentikan. Dokumen dapat dikembalikan tanpa perubahan database kerja.
- Langkah berikutnya: gabungkan bukti dengan hasil audit snapshot dan definisikan kontrak representasi arsip sebelum implementasi.

## 2026-11-28 — Verify existing PostgreSQL archive role metadata

- Phase: 0C/0D, C0C-05/06.
- Tindakan: cek ulang target dev dan metadata nama kandidat role serta ACL arsip dalam transaksi read-only.
- File berubah: `docs/Database-Access.md` dan `docs/Handover.md`.
- Database target: local Unix socket `dompis_v3`, PostgreSQL 18.7. Nol row bisnis dibaca atau diubah.
- Perintah tersanitasi: `psql -X`, `BEGIN READ ONLY`, `SELECT current_database(), current_user`, pemeriksaan `pg_roles` untuk lima nama kandidat, `pg_class` dengan `aclexplode(relacl)`, lalu `ROLLBACK`.
- Hasil aktual: kelima nama kandidat belum ada. Archive dimiliki role lokal `root` dan tidak memiliki grant PUBLIC eksplisit.
- Keputusan teknis: pengujian grant sintetis dan metadata dev merupakan bukti terpisah. Hak layanan yang akan digunakan belum dapat dinyatakan terverifikasi.
- Risiko dan blocker: role pemilik tabel dan role administratif mempunyai akses yang berbeda dari role layanan yang sedang dirancang. Perlu verifikasi target dan konfigurasi service roles sebelum dipakai.
- Rollback: transaksi read-only selesai melalui ROLLBACK. Tidak ada perubahan PostgreSQL.
- Langkah berikutnya: gunakan hasil drill sebagai dasar provisioning role pada target migrasi yang diregistrasi.

## 2026-11-28 — Profile all snapshot fields and verify typed archive encoding

- Phase: 0C/0D, C0C-05.
- Tindakan: restore ulang snapshot terdaftar, cocokkan seluruh field pada salinan terisolasi dengan inventaris mapping, profilkan NULL, panjang byte/teks kosong/NUL, dan presisi pecahan. Uji bentuk arsip dengan 84 key sintetis pada PostgreSQL sementara.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Migration-Validation.md`, dan `docs/Handover.md`. Bukti per-field disimpan di direktori snapshot privat.
- Database target: `dompis_snapshot_restore` MySQL 8.0.46 terisolasi dan `rehearsal_archive_encoding` PostgreSQL 18.7 sementara. Satu sync run dan satu arsip sintetis dibuat pada PostgreSQL. Nol data bisnis diubah.
- Perintah tersanitasi: restore via socket, `SELECT SUM(... IS NULL), MAX(OCTET_LENGTH(...)), SUM(LOCATE(CHAR(0), ...)>0), SUM(MICROSECOND(...)<>0)` melalui reader SELECT-only, dan `psql -X` untuk migrasi 0000–0004 serta round trip JSONB/checksum.
- Hasil aktual: 84 nama field cocok persis. Tidak terdapat NUL pada 72 kolom teks. Sebanyak 12.515 nilai `validation_flagged_at` mempunyai pecahan nonnol. Sebanyak 39 baris memiliki tanggal teks dan kolom pendamping kosong bersamaan. JSONB menjaga seluruh fixture dan hash yang dihitung ulang cocok. Perbandingan tanggal ISO awal memakai string hasil konversi yang belum dapat diandalkan, sehingga hasil itu tidak dijadikan aturan. Pembandingan DATETIME terpisah sedang dijalankan.
- Keputusan teknis: kandidat encoding menyimpan semua key dan mempertahankan representasi asli sesuai tipe. Hash dibuat dari urutan field yang eksplisit.
- Risiko dan blocker: encoding sudah diuji dengan fixture sintetis. Decoder MySQL aktual, PostgreSQL writer dan accounting seluruh row masih memerlukan integrasi. Tidak ada perubahan schema atau aturan bisnis.
- Rollback: kedua cluster sementara dari pemeriksaan ini sudah berhenti. Dokumen dapat dikembalikan secara terpisah.
- Langkah berikutnya: gunakan perbandingan DATETIME untuk membuktikan atau menolak interpretasi timezone tanggal laporan historis.

## 2026-11-28 — Verify UTC representation of the legacy ISO report-date companion

- Phase: 0C, C0C-05 / MV05.
- Tindakan: cocokkan format ISO sumber dengan `reported_date_dt` per baris di snapshot, sesudah review backfill/projection legacy secara read-only.
- File berubah: `docs/Legacy-Field-Mapping.md` dan `docs/Handover.md`. Output agregat tersimpan di folder snapshot privat.
- Database target: restore sementara MySQL 8.0.46 `dompis_snapshot_restore` dengan reader terbatas; nol data sumber berubah.
- Perintah tersanitasi: sesi zona UTC dan query agregat `CAST(... AS DATETIME)`, `CONVERT_TZ`, dan `TIMESTAMPDIFF(SECOND,...)`.
- Hasil aktual: 964.158 ISO WIB tanpa offset, 62.065 ISO ber-offset, dan 3.224 ISO UTC eksplisit cocok dengan companion UTC, total 1.029.447. Sebanyak 39 baris kosong pada kedua kolom. Sisa 79.328 format slash dipisahkan. Tidak ada kategori tambahan.
- Keputusan teknis: gunakan hasil bertipe sebagai bukti untuk pasangan tanggal laporan historis. Hasil string comparator awal tidak dipakai. Presisi yang terbukti adalah detik.
- Risiko dan blocker: klaim ini terbatas pada snapshot terdaftar dan tanggal laporan historis. Format slash dan offsetless booking dari NOSSA belum dibuktikan oleh query ini.
- Rollback: restore sementara dihentikan. Dokumentasi dapat direvert.
- Langkah berikutnya: uji format slash dan perbarui disposition tanggal dengan hasilnya.

## 2026-11-28 — Finish row-level report-date validation for the registered snapshot

- Phase: 0C, C0C-05 / MV05.
- Tindakan: profilkan format slash secara agregat dan cocokkan komponen kalender WIB dengan companion UTC dari snapshot. Gabungkan hasilnya dengan audit ISO dan missing.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Phase-0D-Design-Readiness.md`, dan `docs/Handover.md`. Bukti agregat tersimpan di direktori snapshot privat.
- Database target: restore MySQL 8.0.46 `dompis_snapshot_restore` tanpa jaringan, dengan reader SELECT-only. Nol row bisnis berubah.
- Perintah tersanitasi: `REGEXP_LIKE`, `REGEXP_SUBSTR`, `SUBSTRING_INDEX`, dan perbandingan komponen dengan `DATE_FORMAT(DATE_ADD(companion_date,INTERVAL 7 HOUR),...)`.
- Hasil aktual: probe awal berhenti tanpa hasil. Query komponen pada restore berikutnya membuktikan 79.328 cocok, nol mismatch, nol tidak terbandingkan. Sebanyak 32.274 baris memiliki dua komponen awal masing-masing paling besar 12. Sebanyak 30.814 teks memiliki detik nonnol yang tidak disimpan parser slash pada companion. Dengan 1.029.447 ISO dan 39 missing berpasangan, seluruh 1.108.814 tiket tercakup. `git diff --check` lulus.
- Keputusan teknis: kandidat transform menggunakan companion UTC untuk parity data historis terverifikasi dan menyimpan teks asli tanpa perubahan. Jika keduanya kosong, calon canonical date tetap NULL dengan alasan kualitas data. Pemakaian parser slash khusus untuk data historis ini.
- Risiko dan blocker: booking timezone upstream, timestamp lain, role layanan terpasang, aturan bucket dan replay/paginasi NOSSA masih perlu bukti. Kandidat bukan perubahan runtime.
- Rollback: container sementara telah berhenti. Perubahan dokumen dapat dikembalikan. Snapshot terenkripsi dipertahankan.
- Langkah berikutnya: gunakan temuan ini ketika menyelesaikan kontrak transform timestamp yang lain dan validasi akses migrasi.

## 2026-11-28 WIB — Verify legacy timestamp lineage and test closure representation

- Phase: 0C/0D, C0C-05 / MV05 and MV07.
- Tindakan: telaah read-only projection dan backfill legacy untuk status time, booking, resolve, close dan TTR deadline. Uji model konflik lifecycle dan batas hari WIB pada PostgreSQL sementara.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Migration-Validation.md`, dan `docs/Handover.md`.
- Database target: `rehearsal_timestamp_contract` pada cluster PostgreSQL 18.7 socket privat. Empat tiket, satu arsip terhubung, dan satu sync run semuanya sintetis.
- Perintah tersanitasi: `initdb`, `pg_ctl`, `psql -X --single-transaction`, migrasi SQL 0000–0004, probe `CHECK`, perbandingan hari WIB `>= start AND < next_start`, dan join arsip.
- Hasil aktual: PostgreSQL menolak open dengan canonical close time menggunakan constraint yang ditargetkan. Bentuk calon import menjaga source close time di arsip dan mempertahankan tiket open dengan quality flag. Batas bawah hari dihitung dan batas atas tidak. Closed tanpa local close time tidak dihitung dalam hourly close. Closed tanpa resolve tetap NULL compliance.
- Keputusan teknis: `closed_at` historis DOMPIS dapat berupa timestamp pengamatan lokal atau berasal dari backfill. Nilainya dipertahankan dengan provenance dan dipisahkan dari `resolve_date`. Arsip serta flag merupakan pola kandidat untuk menangani konflik tanpa mengarang status atau timestamp.
- Risiko dan blocker: probe belum membuktikan berapa banyak konflik dalam snapshot dan tidak menjalankan importer atau report API. Upstream booking timezone tetap terpisah.
- Rollback: cluster sementara berhenti. Tidak ada akses ke data kerja saat probe. Dokumen dapat direvert.
- Langkah berikutnya: selesaikan profil agregat timestamp dan incident dari snapshot terverifikasi.

## 2026-11-28 WIB — Profile closure, resolve, booking, and incident formats

- Phase: 0C, C0C-05 / MV04, MV05 and MV07.
- Tindakan: pulihkan snapshot terdaftar ke MySQL sementara dan jalankan agregasi read-only untuk bentuk timestamp, perbedaan close/resolve, kontradiksi lifecycle, flag numerik serta grup collision canonical incident.
- File berubah: `docs/Legacy-Field-Mapping.md` dan `docs/Handover.md`. Bukti agregat disimpan privat di folder snapshot.
- Database target: `dompis_snapshot_restore` MySQL 8.0.46, tanpa jaringan, reader SELECT-only dengan timezone sesi UTC. Nol data bisnis berubah.
- Perintah tersanitasi: `REGEXP_LIKE` untuk format, `SUM(CASE WHEN ...)` untuk pemeriksaan per row, dan `GROUP BY CAST(UPPER(TRIM(incident)) AS BINARY) HAVING COUNT(*)>1`.
- Hasil aktual: 10.057 open punya historical local close, 9.975 closed tidak punya local close, 608.681 closed tidak memiliki resolve. Terdapat 409 close dan tujuh resolve lebih awal dari report companion. Status date mencakup 964.173 ISO tanpa offset dan booking 187 bentuk di luar kategori yang diuji. Scan incident menemukan 42 key gagal syarat format yang diuji dan nol collision dari key yang lulus. Semua 1.108.814 tiket tercakup oleh agregasi.
- Keputusan teknis: jangan menukar `closed_at` dan `resolve_date`. Kandidat yang telah diuji memisahkan canonical lifecycle dari close time historis yang bertentangan dan mempertahankan nilai sumber dalam arsip. Bukti format status dan booking tidak dipakai untuk menebak timezone.
- Risiko dan blocker: jumlah grup bisa tumpang tindih. Profil format bukan keberhasilan parsing kalender. Audit lanjutan memeriksa bentuk 42 key dengan syarat karakter yang lebih ketat.
- Rollback: container sementara berhenti dan data tmpfs dilepas. Dokumen dapat dikembalikan.
- Langkah berikutnya: ukur disposition key tanpa menampilkan incident dan cocokkan baris canonical/arsip dengan total snapshot.

## 2026-11-28 WIB — Reconcile invalid incident keys and lifecycle across the snapshot

- Phase: 0C, C0C-05 / MV03 and MV04.
- Tindakan: verifikasi alfabet incident pada keseluruhan string setelah trim ASCII, profilkan karakter penolak sebagai agregat, dan rekonsiliasi hasil dengan lifecycle owner.
- File berubah: `docs/Legacy-Field-Mapping.md`, `docs/Migration-Validation.md`, `docs/Execution-Readiness.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, dan `docs/Handover.md`. Bukti lengkap disimpan privat di folder snapshot.
- Database target: restore MySQL 8.0.46 `dompis_snapshot_restore` tanpa jaringan, memakai tmpfs dan reader SELECT-only. Nol record bisnis berubah.
- Perintah tersanitasi: `REGEXP_LIKE(TRIM(incident),'[^A-Za-z0-9_-]','c')`, agregasi per kategori key/status, hitung panjang karakter dan byte, serta `git diff --check`.
- Hasil aktual: 1.108.772 key lulus bentuk kanonik, 42 gagal karena karakter, nol blank dan nol overlength. Dari 42 itu, 37 mengandung whitespace dan 16 mengandung slash, dengan kemungkinan tumpang tindih. Sebelas berasal dari grup open dan 31 dari grup unknown. Total lima kelompok cocok persis dengan 1.108.814 sumber. Tidak ada identifier asli yang dikeluarkan.
- Keputusan teknis: 42 baris menjadi baseline karantina apabila tidak ada mapping koreksi yang terverifikasi. Pertahankan row asli berdasarkan legacy ID. Hitungan 1.108.772 adalah lolos bentuk key saja. Sembilan di antaranya masih memiliki lifecycle unknown.
- Risiko dan blocker: belum ada ETL yang membuktikan accounting target, belum ada role migrasi PostgreSQL terpasang, dan bukti bucket/NOSSA tetap terbuka.
- Rollback: container sementara sudah berhenti. Dokumen dapat direvert. Snapshot terverifikasi dipertahankan.
- Langkah berikutnya: lanjutkan validasi field tanggal dan peran migrasi sesuai batas Phase 0. Pesan commit digabung setelah phase lulus.

## 2026-11-28 WIB — Verify separate PostgreSQL ticket ETL login through restore

- Phase: 0C/0D, C0C-06, MV10, and MV13.
- Tindakan: uji login impor terbatas secara terpisah dari role pemilik schema. Uji insert tiket dan archive FK, replay, dump/restore, replay ulang, dan batas privilege.
- File berubah: `docs/Database-Access.md`, `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, dan `docs/Handover.md`.
- Database target: `rehearsal_role_source` dan `rehearsal_role_restore` pada PostgreSQL 18.7 sementara, TCP mati dan socket privat. Tidak ada akses ke database PostgreSQL kerja.
- Perintah tersanitasi: `initdb`, `pg_ctl`, migrasi SQL 0000–0004, grant INSERT/SELECT per kolom, `psql -X -U rehearsal_ticket_etl`, `INSERT ... ON CONFLICT DO NOTHING`, `pg_dump -Fc`, `pg_restore --no-owner --role=rehearsal_owner --exit-on-error --single-transaction`, dan `cmp`.
- Hasil aktual: satu tiket dan satu arsip tertaut dibuat di database sintetis. Replay pada database asal dan restore mempertahankan UUID dan hash. Enam percobaan privilege ditolak pada setiap eksekusi: baca payload arsip, baca hash password, update tiket, hapus arsip, update run, dan DDL.
- Keputusan teknis: pattern role ticket ETL memperoleh metadata run yang sudah dibuat operator. Tidak ada kebutuhan memberi kredensial ini akses master, user, role, atau checkpoint pada tahap bukti ini.
- Risiko dan blocker: target migrasi aktual, autentikasi layanan, privilege untuk alur lengkap, checkpoint, dan user scope masih perlu verifikasi. Probe hanya membuktikan jalur insert/replay sintetis.
- Rollback: cluster sementara dihentikan. Tidak ada grant atau record yang diubah di database kerja.
- Langkah berikutnya: jadikan privilege yang terbukti sebagai baseline untuk review importer sebenarnya. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-28 WIB — Measure operational bucket choices on the registered snapshot

- Phase: 0C, F01/F03 and MV08 contract evidence.
- Tindakan: pulihkan snapshot di MySQL terisolasi, pilih empat kelompok untuk perbedaan aturan, dan hitung bucket generated yang tersimpan. Kelompok memakai trim, pencocokan tanpa membedakan kapital, dan mengeluarkan path Obsolete.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Execution-Readiness.md`, dan `docs/Handover.md`. Bukti agregat disimpan privat di folder snapshot.
- Database target: `dompis_snapshot_restore`, MySQL 8.0.46 tanpa jaringan, tmpfs, reader SELECT-only. Nol data bisnis berubah.
- Perintah tersanitasi: CTE fakta yang dinormalisasi, `COUNT(*)` dan `GROUP BY operational_bucket` untuk empat kelompok. `git diff --check` lulus.
- Hasil aktual: nol kasus Unspec tipe 1 saja pada kelompok yang diuji. Semua 2.198 SQM channel 28 tersimpan Proactive. Dari 169.653 Customer Reguler/Regular dengan flag kosong, 63 tersimpan Customer, 6.753 Non Technical, sisanya 162.837 tanpa bucket. Semua 1.209 overlap SQM dengan reason terisi tersimpan sebagai SQM Update.
- Keputusan teknis: gunakan angka untuk menunjukkan perbedaan kepada pemilik. Belum ada pilihan precedence atau rate KPI yang diterapkan. Jumlah kelompok contoh bukan total perbedaan antarclassifier.
- Risiko dan blocker: pilihan channel, flag, dan overlap mengubah membership report. Konfirmasi bisnis dan kontrak upstream tetap diperlukan sebelum phase dapat lulus.
- Rollback: restore sementara dihentikan. Tidak ada data yang diubah dan dokumen dapat direvert.
- Langkah berikutnya: tetapkan aturan setelah keputusan pemilik dan gunakan kasus tersebut untuk acceptance. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Test checkpoint rollback, replay and concurrent advancement

- Phase: 0C/0D, MV10 and migration access design.
- Tindakan: uji atomic write tiket, archive dan checkpoint; putuskan sesi sebelum commit; replay setelah commit; tolak manifest/hash berbeda; verifikasi isolasi checkpoint upstream dan uji dua koneksi yang berebut checkpoint.
- File berubah: `docs/Migration.md`, `docs/Migration-Validation.md`, dan `docs/Handover.md`.
- Database target: `rehearsal_checkpoint` dan `rehearsal_checkpoint_race`, PostgreSQL 18.7 sementara, socket privat dan TCP mati. Tidak ada akses database kerja.
- Perintah tersanitasi: migrasi SQL 0000–0004 atau 0000 sesuai drill, `psql -X`, `SELECT ... FOR UPDATE`, `INSERT ... ON CONFLICT DO NOTHING`, `UPDATE ... WHERE expected_position`, dan RLS untuk stream sintetis.
- Hasil aktual: disconnect sebelum commit membatalkan tiga perubahan. Setelah commit, satu tiket dan satu arsip tertaut serta checkpoint posisi satu tetap sama saat replay; manifest dan hash berbeda ditolak. Upstream checkpoint tetap utuh. Percobaan lock kedua mendapat SQLSTATE 55P03. Update yang memakai posisi lama memengaruhi nol row.
- Keputusan teknis: cek hasil commit dari checkpoint sebelum memproses batch berikutnya. Bandingkan expected position setelah lock dan jangan majukan checkpoint pada konflik. RLS diuji sebagai kandidat pembatas per stream pada role migrasi.
- Risiko dan blocker: belum menguji importer, gangguan transport sesudah COMMIT, penguncian bersama worker, atau grant pada target aktual. Tidak ada perubahan schema produksi.
- Rollback: kedua cluster sementara dihentikan. Perubahan repository berupa dokumen dan dapat direvert.
- Langkah berikutnya: hubungkan pola ini ke importer setelah exit Phase 0. Bukti upstream NOSSA dan keputusan bucket tetap diperlukan. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Verify lost COMMIT acknowledgement and shared writer handoff

- Phase: 0C/0D, MV10 and migration/worker coordination.
- Tindakan: cegat frame COMMIT pada koneksi lokal setelah PostgreSQL menyimpan batch. Uji pemulihan dari checkpoint lewat sesi baru. Uji handoff advisory lock saat koneksi worker diputus.
- File berubah: `docs/Migration-Validation.md`, `docs/Migration.md`, `docs/Sync-Engine.md`, dan `docs/Handover.md`.
- Database target: `rehearsal_lost_ack`, `rehearsal_writer`, dan `rehearsal_other_database` pada dua cluster PostgreSQL 18.7 sementara dengan TCP mati. Empat operasi insert yang berhasil pada drill pertama menghasilkan dua tiket dan dua arsip sintetis. Drill lock menyimpan satu row sintetis setelah takeover. Nol row bisnis terdampak.
- Perintah tersanitasi: `initdb`, `pg_ctl`, `psql -X`, SQL migrasi 0000–0004, proxy Python Unix socket, `pg_try_advisory_lock`, dan `pg_try_advisory_xact_lock`.
- Hasil aktual: proxy membuang frame `CommandComplete(COMMIT)`, klien gagal, sesi baru membaca checkpoint 1 dan melanjutkan ke 2. UUID/hash batch pertama dan checkpoint closed upstream tetap sama. Session lock mencegah transaction lock berkunci sama pada database yang sama. Putus koneksi membuat insert worker rollback, lalu migrasi mengambil lock dan commit. Database berbeda tidak berbagi lock. `git diff --check` lulus.
- Keputusan teknis: saat hasil commit meragukan, baca ulang checkpoint sebelum menentukan batch berikutnya. Koordinasi worker/import perlu key dan database yang sama serta menulis melalui koneksi pemegang lock.
- Risiko dan blocker: uji dilakukan dengan SQL sintetis. Worker Bun dan importer sebenarnya serta role target tetap perlu diuji. Bukti NOSSA dan keputusan bucket masih terbuka.
- Rollback: kedua cluster sementara dihentikan. Tidak ada perubahan database kerja. Dokumen dapat direvert.
- Langkah berikutnya: bawa skenario ini ke acceptance importer/worker. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Verify structural Area authorization boundary

- Phase: 0C/0D, C0C-03/04 and ORG-M01.
- Tindakan: setup PostgreSQL sementara, jalankan integration test otorisasi, dan uji predicate v3 pada dua Region di bawah parent Area sintetis. Catat syarat penegakan di ADR-056.
- File berubah: `docs/Decision-Log.md`, `docs/Migration-Validation.md`, `docs/Master-Data-Migration.md`, dan `docs/Handover.md`.
- Database target: database bernama `dompis_v3` pada cluster PostgreSQL 18.7 sementara dengan port loopback acak dan autentikasi SCRAM. Database kerja tidak diakses. Dua tiket dan grant terkait semuanya sintetis.
- Perintah tersanitasi: `initdb`, `pg_ctl`, migrasi SQL 0000–0004, `bun --no-env-file test packages/db/src/authorization.test.ts`, dan probe `ticketAccessPredicate`.
- Hasil aktual: test otorisasi lulus (1 test, 9 ekspektasi). Grant Region dan Workzone tumpang tindih menghasilkan satu tiket. Menambah grant Area menaikkan hasil menjadi dua tiket di dua Region. Ini membuktikan guard khusus parent struktural belum ada.
- Keputusan teknis: sebelum migrasi master, tolak assignment biasa ke Area struktural pada jalur admin dan import, serta abaikan grant tersebut pada query akses. Validasi preview dan scope selector dengan aturan yang sama.
- Risiko dan blocker: representasi penanda dan penegakan runtime belum diimplementasikan. Jangan aktivasi akun dengan grant struktur migrasi sebelum acceptance lulus.
- Rollback: cluster sementara dihentikan. Perubahan dokumentasi dapat direvert.
- Langkah berikutnya: rekonsiliasi baseline grant pada restore MySQL dan bawa skenario structural parent ke acceptance.

## 2026-11-29 WIB — Reconcile direct and junction Workzone grants on the verified snapshot

- Phase: 0C, C0C-03/04, ORG-M04.
- Tindakan: restore snapshot pertama, perluas tiga FK langsung dan empat junction melalui rantai master, deduplikasi per pasangan user/leaf dan hitung perbedaan set per user.
- File berubah: `docs/Master-Data-Migration.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, dan `docs/Handover.md`. Bukti agregat disimpan privat.
- Database target: MySQL 8.0.46 `dompis_snapshot_restore` pada container terisolasi dan reader SELECT-only. Nol record sumber berubah.
- Perintah tersanitasi: restore melalui Unix socket, `UNION ALL` tujuh jalur, `GROUP BY id_user,id_sa`, agregasi pasangan dan klasifikasi overlap per user.
- Hasil aktual: percobaan pertama gagal sebelum akses DB karena nama variabel skrip ganda. Setelah diperbaiki, 611.066 pasangan langsung, 17.969 junction, 16.139 overlap, dan union 612.896 cocok dengan audit sebelumnya. Dari 4.098 user, 3.783 punya set berbeda, 5 punya kedua set sama, 250 hanya langsung, 47 hanya junction dan 13 tidak punya leaf. Semua 393 leaf punya rantai lengkap. Dua row junction punya referensi kosong dan tidak menghasilkan grant.
- Keputusan teknis: counts merupakan baseline kandidat union, bukan bukti paritas akses v3. Lakukan perbandingan anggota set terpilih per user dan tolak ekspansi privilege yang belum disetujui.
- Risiko dan blocker: snapshot awal belum memuat katalog `roles`. Capture baru diambil untuk mengikutsertakan katalog pada transaksi yang sama; restore dan verifikasinya sedang berjalan.
- Rollback: restore awal sudah dihentikan. Dokumen dapat dikembalikan; snapshot lama tetap disimpan.
- Langkah berikutnya: verifikasi role user di snapshot lengkap dan kaitkan buktinya ke jalur aktivasi akun.

## 2026-11-29 WIB — Add the role catalog to the encrypted migration snapshot

- Phase: 0C, C0C-04/06 and ORG-M03.
- Tindakan: capture sumber dengan 12 tabel dalam satu transaksi, menyertakan `roles` yang dipakai `users.role_id`. Verifikasi Keychain/checksum, pulihkan ke MySQL sementara, cocokkan user dengan katalog, dan uji izin baca terbatas.
- File berubah: `docs/Database-Access.md`, `docs/Master-Data-Migration.md`, `docs/Phase-3A-Migration-Readiness.md`, dan `docs/Handover.md`. Snapshot, manifest, helper dan agregat disimpan privat di luar Git.
- Database target: sumber terdaftar `mysql_baru/dompis_db` dan restore terisolasi `dompis_snapshot_restore`, MySQL 8.0.46. Nol record pada database sumber berubah.
- Perintah tersanitasi: `mysqldump --single-transaction --quick --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --skip-triggers`, enkripsi AES-256-GCM, dekripsi/checksum, restore melalui socket, `LEFT JOIN roles ON role_id`, agregasi dan probe UPDATE.
- Hasil aktual: snapshot 195.596.149 byte, restore 12 tabel InnoDB lulus dan UPDATE ditolak (1142). Terdapat 1.108.814 tiket, 4.098 user, dan 6 role katalog. Semua user cocok dengan role yang dikenal. Distribusi sesudah rename: 767 team_leader, 4 officer, 4 senior_leader, 1 superadmin, 3.322 teknisi dan 0 helpdesk. `git diff --check` lulus.
- Keputusan teknis: gunakan snapshot lengkap untuk rekonsiliasi akun. Ikat setiap manifest ke satu ID snapshot. Hasil scope snapshot pertama tetap dapat diaudit dengan ID aslinya.
- Risiko dan blocker: pemetaan role tidak otomatis memberi hak operasional atau mengaktifkan login. Scope target per user serta guard Area struktural masih perlu implementasi dan uji migrasi.
- Rollback: container restore dihentikan. Snapshot awal dan snapshot lengkap tetap tersimpan. Tidak ada perubahan schema runtime.
- Langkah berikutnya: uji penegakan Area struktural dan pengaktifan akun saat migrasi yang relevan. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Validate structural Area scope guard design

- Phase: 0C/0D, ORG-M01 and ADR-056.
- Tindakan: telusuri user create, scope replacement, scope picker, ticket access predicate, child impact dan reparent. Uji alternatif penanda grantability pada PostgreSQL terisolasi dengan schema saat ini.
- File berubah: `docs/Decision-Log.md`, `docs/Organization-Scope.md`, `docs/Phase-0D-Design-Readiness.md`, dan `docs/Handover.md`.
- Database target: `rehearsal_area_scope`, PostgreSQL 18.7 sementara pada socket privat. Probe membuat 2 Area, 3 Workzone, 5 user dan 5 grant sintetis. Nol data bisnis terdampak.
- Perintah tersanitasi: `initdb`, `pg_ctl`, `psql -X --single-transaction`, migrasi SQL 0000–0004, `ALTER TABLE areas ADD COLUMN is_scope_grantable boolean NOT NULL DEFAULT true` pada cluster sementara, dan assertion SQL atas grant langsung/descendant/global.
- Hasil aktual: semua assertion lulus. Grant struktural yang disisipkan menghasilkan nol leaf. Grant Region/Workzone yang tumpang tindih menghasilkan satu leaf. Business Area menghasilkan satu leaf, global tiga dan tanpa scope nol. Direct grant picker SQL memilih Business Area. Dua Region di bawah Area struktural tetap tersedia untuk navigasi. `git diff --check` lulus.
- Keputusan teknis: kandidat marker memisahkan status aktif dari izin memberikan grant. Tampilkan parent struktural untuk navigasi, tetapi blok pemilihannya sebagai grant. Tolak di admin/import dan filter jalur query serta impact.
- Risiko dan blocker: belum ada implementasi pada Drizzle, API atau UI. Probe tidak membuktikan hasil mutasi admin, reparent atau import aktual. Aturan bucket dan kontrak NOSSA tetap terbuka.
- Rollback: cluster sementara dihentikan. Schema repository dan database kerja tidak diubah. Perubahan dokumentasi dapat direvert.
- Langkah berikutnya: bawa kandidat dan acceptance tests ini ke implementasi yang relevan. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Implement the Structural Area scope guard

- Phase: Phase 0 prerequisite maintenance, ADR-056 and ORG-M01.
- Tindakan: tambahkan marker `areas.is_scope_grantable` default true dan gunakan untuk validasi grant langsung, akses tiket, serta preview child dan reparent. Scope picker menampilkan parent untuk navigasi, tetapi UI menolak menambahkannya sebagai grant.
- File berubah: `packages/db/src/schema.ts`, `packages/db/src/authorization.ts`, `packages/db/src/index.ts`, `packages/db/src/authorization.test.ts`, migrasi Drizzle 0005 dan metadata, `apps/api/src/users.ts`, `apps/api/src/users.test.ts`, `apps/api/src/organization-impact.ts`, `apps/api/src/organization-move.ts`, `apps/web/src/routes/admin/users/+page.svelte`, dan dokumen ADR, schema blueprint, Organization Scope, Phase 0D, Handover.
- Database target: PostgreSQL 18.7 sementara, database `dompis_v3` pada port loopback acak dengan SCRAM dan socket privat. Tidak ada akses atau perubahan pada database kerja. Fixture integrasi memakai rollback, dan jumlah user akhir nol.
- Perintah tersanitasi: `bun run db:generate`, `bun --no-env-file packages/db/src/migrate.ts`, `bun --no-env-file test` per file untuk authorization/users/organization-impact/organization-move, `bun run typecheck`, `git diff --check`.
- Hasil aktual: migrasi 0000–0005 berhasil melalui entry point Bun/Drizzle. Empat uji integrasi lulus dengan total 71 ekspektasi. Uji mencakup penolakan create dan scope replacement, Area browsable, Region tetap dimuat, grant tersimpan yang diabaikan, dan regresi preview normal. Typecheck web/API/worker lulus. Browser QA tidak dijalankan.
- Keputusan teknis: marker ini mengontrol grant langsung tanpa mengubah status aktif Area. Admin tidak dapat mengubah marker lewat payload. Area bisnis yang sudah ada tetap grantable melalui default. Impor harus membuat parent struktural sebagai non-grantable dan memvalidasi grant sebelum aktivasi.
- Risiko dan blocker: kode memerlukan migrasi 0005 sebelum dijalankan pada target aktual. Belum ada validasi importer master, browser QA, atau rollout. Kontrak bucket dan NOSSA tetap terbuka.
- Rollback: cluster sementara dihentikan. Bila perlu, kembalikan kode lebih dahulu dan pertahankan kolom aditif sampai rollback schema ditinjau. Verifikasi tidak ada grant struktural yang akan aktif kembali pada versi lama.
- Langkah berikutnya: gunakan marker pada importer master dan jalankan acceptance dengan target migrasi yang diregistrasi. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Verify structural grants in impact previews and migration upgrade

- Phase: Phase 0 prerequisite maintenance, ADR-056 and ORG-M01.
- Tindakan: uji grant struktural yang sudah tersimpan di child preview dan move preview/apply. Jalankan upgrade 0005 setelah sebuah Area bisnis sudah ada.
- File berubah: `apps/api/src/organization-impact.test.ts`, `apps/api/src/organization-move.test.ts`, `docs/Organization-Scope.md`, dan `docs/Handover.md`.
- Database target: PostgreSQL 18.7 sementara, database `dompis_v3` pada port loopback acak. Satu Area bisnis sintetis dibuat sebelum 0005. Fixture uji memakai rollback dan jumlah user akhir nol. Database kerja tidak diakses.
- Perintah tersanitasi: `psql -X --single-transaction` untuk 0000–0005, `bun --no-env-file test` untuk empat file authorization/users/organization-impact/organization-move, `bun run typecheck`, `bun run build`, dan `git diff --check`.
- Hasil aktual: 0005 mempertahankan grantability Area bisnis lama. Empat uji lulus dengan 73 ekspektasi. Child preview mengabaikan grant struktural dan menampilkan grant Region. Move ke parent struktural mengabaikan grant Area itu pada preview/apply dan mempertahankan scope version user terkait. Typecheck dan build web/API lulus. Browser QA belum dijalankan.
- Keputusan teknis: pertahankan pemeriksaan migrasi incremental dan regresi preview sebagai bukti rollout aditif. Uji ini tidak memasang 0005 pada database kerja.
- Risiko dan blocker: target aktual, penerapan 0005, dan integrasi importer belum diverifikasi. Bucket F01/F03 dan kontrak NOSSA tetap terbuka.
- Rollback: cluster sementara dihentikan. Perubahan test dan dokumen dapat direvert. Strategi rollback kode/schema tetap mengikuti entry implementasi sebelumnya.
- Langkah berikutnya: jalankan acceptance rollout pada target yang terdaftar dan hubungkan guard ke importer. Pesan commit gabungan diberikan setelah Phase 0 lulus.

## 2026-11-29 WIB — Verify the structural Area scope picker in an authenticated browser

- Phase: Phase 0 prerequisite maintenance, ADR-056 and ORG-M01.
- Tindakan: jalankan PostgreSQL, Bun API, Vite dan Chrome dalam sesi sementara. Masuk sebagai superadmin sintetis, uji pemilih scope, buat Officer sintetis dengan grant Region, tambah Area bisnis lewat edit, muat ulang detail, lalu logout.
- File berubah: `docs/Organization-Scope.md` dan `docs/Handover.md`.
- Database target: PostgreSQL 18.7 `rehearsal_browser_scope`, cluster terisolasi pada port loopback sementara. Fixture membuat dua Area, satu Region, dua user dan dua grant yang semuanya sintetis. Nol record bisnis terdampak.
- Perintah tersanitasi: `initdb`, `pg_ctl`, `bun --no-env-file packages/db/src/migrate.ts`, API dan Vite loopback, `agent-browser open/snapshot/fill/select/click/wait/close`, `pg_ctl status`, dan `git diff --check`.
- Hasil aktual: pada level Area, pilihan struktural tidak bisa diberikan sebagai grant. Pada level Region, parent struktural bisa dipilih untuk navigasi dan grant Region berhasil dibuat. Mengubah level kembali ke Area memblokir grant struktural tanpa membuang grant Region. Edit user menyimpan grant Region dan Area bisnis. Keduanya tetap terlihat ketika detail dimuat ulang. Logout dan penghentian proses sementara terverifikasi. Pemeriksaan whitespace lulus.
- Keputusan teknis: pertahankan parent struktural sebagai titik navigasi dan gunakan eligibility yang berbeda pada aksi penambahan grant.
- Risiko dan blocker: QA memakai build pengembangan pada cluster sementara. Database kerja, rollout incremental pada target aktual dan importer belum dijalankan. Aturan bucket F01/F03 dan bukti NOSSA tetap terbuka.
- Rollback: Chrome, API, Vite dan PostgreSQL sementara dihentikan. Perubahan dokumen dapat direvert.
- Langkah berikutnya: verifikasi installer/migrasi pada target yang terdaftar dan jalankan rekonsiliasi importer saat gate Phase 0 lulus. Pesan commit digabung setelah phase lulus.

## 2026-11-29 WIB — Verify exact Workzone reconciliation before activation

- Phase: 0C/0D, ORG-M04.
- Tindakan: uji rekonsiliasi ID legacy ke UUID, kedua arah selisih leaf, missing mapping, duplikasi grant, dan pengecualian Area struktural pada akun yang masih nonaktif.
- File berubah: `docs/Migration-Validation.md`, `docs/Master-Data-Migration.md`, dan `docs/Handover.md`.
- Database target: `rehearsal_scope_reconcile` pada cluster PostgreSQL 18.7 sementara dengan socket privat dan TCP mati. Empat user nonaktif, dua Workzone dan tabel manifest sesi semuanya sintetis. Nol record bisnis terdampak.
- Perintah tersanitasi: `psql -X --single-transaction` untuk migrasi 0000–0005 dan fixture, `LEFT JOIN` mapping, `EXISTS` grant di hierarchy aktif, `EXCEPT` dua arah, dan `git diff --check`.
- Hasil aktual: jumlah expected terpetakan dan observed sama-sama 2. Rekonsiliasi set mendeteksi satu penambahan akses, satu pengurangan dan satu mapping yang belum tersedia. Grant Region/Workzone tumpang tindih menghasilkan satu leaf. Grant Area struktural tidak menghasilkan leaf. Semua user tetap nonaktif.
- Keputusan teknis: gunakan perbandingan membership dan missing mapping sebelum aktivasi, dengan pemeriksaan global dan capability terpisah. Simpan hasil per user dalam manifest terbatas.
- Risiko dan blocker: probe belum menjalankan ETL sumber nyata atau membuktikan hasil scope dari 4.098 user. Keputusan bucket dan bukti kontrak NOSSA tetap terbuka.
- Rollback: PostgreSQL sementara dihentikan. Database kerja tidak berubah. Dokumen dapat direvert.
- Langkah berikutnya: terapkan pola yang sama dalam rekonsiliasi importer saat gate Phase 0 lulus. Pesan commit digabung setelah phase lulus.

## 2026-11-29 WIB — Verify legacy password compatibility and inactive account lookup

- Phase: 0C/0D, ORG-M03 account readiness.
- Tindakan: buat hash sintetis dengan bcryptjs yang dipakai legacy dan Argon2id Bun, uji password benar/salah, lalu periksa lookup akun nonaktif dan aktif pada schema v3.
- File berubah: `docs/Handover.md`.
- Database target: `rehearsal_account_eligibility`, PostgreSQL 18.7 sementara dengan SCRAM dan loopback acak. Satu akun dan password semuanya sintetis. Nol data bisnis diakses atau diubah.
- Perintah tersanitasi: `bun --no-env-file src/migrate.ts` dari workspace DB, synthetic bcrypt/Argon2id probe, `findActiveLoginIdentity`, dan `pg_ctl`.
- Hasil aktual: probe pertama memakai workspace tanpa resolusi Drizzle, lalu diperbaiki. Probe kedua mengharapkan NULL padahal lookup mengembalikan undefined saat akun tidak ditemukan. Setelah assertion sesuai kontrak, varian bcrypt sintetis 2a/2b/2y memverifikasi password benar dan menolak password salah. Argon2id lulus. Lookup mengeluarkan akun nonaktif dan menemukan akun sintetis setelah aktivasi eksplisit.
- Keputusan teknis: kompatibilitas verifier saja tidak cukup untuk mengaktifkan akun hasil migrasi. Password legacy tidak diuji langsung, dan hasil sintetis tidak dianggap bukti reset atau rehash otomatis.
- Risiko dan blocker: data format akun sumber serta username collision sedang diprofilkan melalui agregat. Alur reset/rehash sebelum aktivasi akun asli belum tersedia.
- Rollback: semua cluster PostgreSQL probe dihentikan. Tidak ada perubahan runtime.
- Langkah berikutnya: bandingkan bukti bentuk hash dan username dari snapshot tanpa menampilkan nilai asli.

## 2026-11-29 WIB — Profile legacy username and credential shapes without exposing values

- Phase: 0C, ORG-M03.
- Tindakan: restore snapshot 12 tabel dan jalankan pemeriksaan agregat username dan pola hash lewat reader SELECT-only.
- File berubah: `docs/Master-Data-Migration.md` dan `docs/Handover.md`. Bukti agregat disimpan di direktori snapshot privat.
- Database target: `dompis_snapshot_restore`, MySQL 8.0.46 sementara tanpa jaringan dan memakai tmpfs. Nol row bisnis berubah.
- Perintah tersanitasi: `LOWER(TRIM(username))`, `GROUP BY CAST(... AS BINARY) HAVING COUNT(*)>1`, bucket pola bcrypt/Argon2id, dan MIN/MAX cost dari pola bcrypt saja.
- Hasil aktual: dari 4.098 user, satu username berubah setelah normalisasi, nol NULL/kosong/di bawah empat karakter/non-ASCII printable, dan nol collision. Ada 4.095 bentuk bcrypt dengan cost 10–12. Tiga format tidak dikenali. Tidak ada username, password, hash atau identifier yang ditampilkan.
- Keputusan teknis: akun dengan format tidak dikenal perlu reset aman sebelum aktivasi. Akun lain tetap nonaktif sampai scope, role, dan kredensial lulus verifikasi. Bandingkan juga dengan username yang sudah ada di target.
- Risiko dan blocker: pola bcrypt tidak membuktikan kecocokan password pengguna. Belum ada proof alur reset/rehash dan importer akun nyata. Phase 0 masih menunggu bucket dan kontrak NOSSA.
- Rollback: container sudah dihentikan. Bukti agregat tetap privat. Perubahan dokumentasi dapat direvert.
- Langkah berikutnya: gunakan hasil audit untuk kebijakan aktivasi dan pemeriksaan target. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Consolidate the owner inputs needed for the Phase 0 exit

- Phase: 0C, C0C-01/02.
- Tindakan: cocokkan checklist exit dengan hasil audit dan rangkum keputusan yang masih diperlukan. Catat usulan urutan bucket dan batas uji NOSSA untuk ditinjau pemilik.
- File berubah: `docs/Phase-0C-Owner-Decision-Packet.md` dan `docs/Handover.md`.
- Target database dan jumlah record: tidak ada database atau endpoint yang diakses. Nol record terdampak.
- Perintah tersanitasi: `rg` terhadap daftar gate dan `git diff --check`.
- Hasil aktual: pemeriksaan whitespace lulus. Tidak ada test runtime pada perubahan dokumentasi ini.
- Keputusan teknis: pekerjaan database dan validasi importer tetap pekerjaan engineering. Rekomendasi bucket dan anggaran request belum disetujui.
- Risiko dan blocker: tanpa keputusan bucket, angka KPI terkait belum bisa disahkan. Uji baca terbatas tidak membuktikan semua jaminan kontrak upstream.
- Rollback: revert dua dokumen ini. Tidak ada perubahan runtime.
- Langkah berikutnya: catat jawaban pemilik, buat golden fixture untuk bucket, dan validasi artefak atau jalankan uji NOSSA sesuai izin.

## 2026-11-29 WIB — Record approved bucket rules and run the bounded NOSSA probe

- Phase: 0C, C0C-01/02 and F01/F03.
- Tindakan: catat persetujuan pemilik atas definisi/precedence bucket sebagai ADR-057, siapkan golden fixture, dan uji source secara read-only memakai konfigurasi lokal terverifikasi. Sanitisasi hasil dalam proses sebelum dicatat.
- File berubah: `docs/Decision-Log.md`, `docs/Business-Rules.md`, `docs/Phase-0C-Bucket-Golden-Fixture.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Execution-Readiness.md`, `docs/Data-Contract.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/README.md`, dan `docs/Handover.md`.
- Database target dan jumlah record: tidak ada database yang diakses atau diubah. Dua belas GET ke endpoint NOSSA/NOSSA Closed yang terdokumentasi. Tidak ada mutasi upstream.
- Perintah tersanitasi: `node` dengan `fetch`, guard target HTTPS, timeout 15 detik, interval minimal 6,2 detik antar-start, tanpa redirect atau retry. Uji lookup incident yang disediakan pemilik, limit/offset page, fixed day window, dan equal-second window. `python3` memeriksa fixture; `git diff --check`.
- Hasil aktual: 12 HTTP 200 dengan envelope valid. Offset 0/3 pada closed window tidak overlap, pengulangan offset 0 sama. Dalam satu jendela timestamp kembar, dua offset limit 1 menghasilkan dua incident berbeda dan pengulangan pertama stabil. Bounds detik yang sama menerima record di batas. NOSSA mengembalikan status closed di halaman kedua. Tidak ada reopen teramati. Fixture dokumen memuat 15 kasus unik yang mencakup tujuh output bucket. Classifier runtime belum diuji.
- Keputusan teknis: precedence dari ADR-057 menjadi aturan bersama F01/F03. Perlakukan perilaku GET sebagai bukti pengamatan, pertahankan batas bukti version/replay/coverage resmi.
- Risiko dan blocker: 12 GET tidak membuktikan stabilitas saat perubahan data, coverage dekat offset ceiling, timezone booking, atau reopen. Migrasi/rollout tidak dilakukan. Kuota uji yang disetujui telah dipakai.
- Rollback: tes upstream read-only sudah selesai dan tidak perlu rollback. Perubahan dokumen bisa direvisi jika ada bukti upstream tambahan.
- Langkah berikutnya: validasi classifier dan delta snapshot. Tuntaskan bukti upstream untuk replay/completeness sebelum menyatakan Phase 0 lulus. Pesan commit digabung pada akhir phase.

## 2026-11-29 WIB — Implement the shared operational bucket rule

- Phase: 0C prerequisite, ADR-057 and F01/F03.
- Tindakan: implementasikan classifier domain murni dan resolver precedence dalam contracts. Jalankan fixture executable untuk aturan bucket dan regression incident.
- File berubah: `packages/contracts/src/operational-bucket.ts`, `packages/contracts/src/operational-bucket.test.ts`, `packages/contracts/src/index.ts`, `docs/Business-Rules.md`, `docs/Phase-0C-Bucket-Golden-Fixture.md`, dan `docs/Handover.md`.
- Database target dan jumlah record: tidak ada database atau endpoint diakses pada uji ini. Nol record terdampak.
- Perintah tersanitasi: `bun --no-env-file test packages/contracts/src/operational-bucket.test.ts packages/contracts/src/incident.test.ts`, `bun run typecheck`, dan `git diff --check`.
- Hasil aktual: 18 test lulus, 0 gagal, 32 ekspektasi. Typecheck web, API dan worker lulus. Pengujian mencakup syarat flag/channel, tipe 1, fallback, prioritas dan Indibiz.
- Keputusan teknis: gunakan exact token setelah trim/case normalization, tanpa fuzzy matching. Lifecycle, SLA dan penentuan tipe melalui source_vlookup tetap terpisah. Belum ada wiring API, menu, importer, atau penulisan bucket.
- Risiko dan blocker: profil delta snapshot berjalan terpisah. Nilai historis tidak dapat direklasifikasi otomatis sebelum delta dan versi aturan ditinjau. Kuota NOSSA sebelumnya sudah terpakai, tidak ada live call tambahan.
- Rollback: classifier belum dipakai runtime. Hapus ekspor dan fixture jika definisi yang telah disetujui diganti melalui keputusan baru.
- Langkah berikutnya: ukur distribusi dan transisi bucket snapshot, lalu review delta sebelum publikasi.

## 2026-11-29 WIB — Measure the operational bucket rule against the full snapshot

- Phase: 0C, ADR-057, F01/F03, MV08.
- Tindakan: pulihkan snapshot 12 tabel pada MySQL sementara dan bandingkan bucket tersimpan dengan kandidat v1 memakai jenis tiket 1 hasil legacy. Agregasikan transisi semua tiket.
- File berubah: `docs/Phase-0C-Bucket-Golden-Fixture.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, dan `docs/Handover.md`. Matriks agregat tersimpan privat di folder snapshot.
- Database target: `dompis_snapshot_restore` pada MySQL 8.0.46 terisolasi, tanpa jaringan dan dengan reader SELECT-only. Nol record bisnis berubah.
- Perintah tersanitasi: `node` menjalankan helper restore, SQL CTE `CASE` sesuai precedence dan `GROUP BY legacy_bucket,candidate_bucket`, serta `git diff --check`.
- Hasil aktual: percobaan pertama berhenti sebelum akses DB karena benturan nama variabel. Setelah diperbaiki, 1.108.814 tiket terhitung. Sebanyak 349.607 berubah bucket setelah NULL lama disetarakan dengan label belum terklasifikasi. Kelompok belum terklasifikasi berubah dari 264.121 ke 600.622 pada kandidat.
- Keputusan teknis: gunakan matriks sebagai baseline perubahan. Penghitungan SQL memakai tipe legacy tersimpan dan tidak mengubah tiket. Baseline deployment masih perlu menyertakan hasil mapping source_vlookup, parity classifier, dan scope report yang sama.
- Risiko dan blocker: perubahan besar terhadap cohort KPI perlu direkonsiliasi sebelum publikasi. Bukti NOSSA untuk reopen, version dan completeness tetap terbuka.
- Rollback: restore sementara berhenti. Tidak ada rekalkulasi tersimpan atau rollout. Dokumen dan classifier dapat direvert secara terpisah sebelum dipakai runtime.
- Langkah berikutnya: lanjutkan rekonsiliasi klasifikasi terhadap katalog dan kebutuhan report. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Add deterministic source_vlookup resolver and fixtures

- Phase: 0C prerequisite, classification reference and C0C-05.
- Tindakan: telusuri ketiga jalur lookup legacy, buat resolver TypeScript murni, uji batas channel, kunci duplikat dan keluaran Indibiz.
- File berubah: `packages/contracts/src/source-vlookup.ts`, `packages/contracts/src/source-vlookup.test.ts`, `packages/contracts/src/index.ts`, `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, dan `docs/Handover.md`.
- Database target dan jumlah record: tidak ada database atau endpoint pada unit test. Nol data bisnis berubah.
- Perintah tersanitasi: `rg` dan `sed` untuk referensi legacy, `bun --no-env-file test packages/contracts/src`, `bun run typecheck`, dan `git diff --check`.
- Hasil aktual: 21 test contracts lulus, 0 gagal, 51 ekspektasi. Typecheck lulus. Uji memastikan exact lookup, blank/missing, penolakan prefix angka yang cacat, key duplikat, dan mapping Reseller.
- Keputusan teknis: tiga keluarga key tetap terpisah, tidak ada fuzzy match atau overwrite diam-diam. Runtime classifier, import, dan seed belum dipasang.
- Risiko dan blocker: lookup langsung hanya satu jalur di dalam classifier. Output historical mungkin berbeda karena override, variasi rule atau katalog. Profil snapshot berjalan terpisah.
- Rollback: ekspor dan resolver dapat direvert sebelum ada pemakai runtime. Tidak ada rollback data.
- Langkah berikutnya: ukur kecocokan tiga lookup terhadap tipe lama, lalu verifikasi jalur override sebelum promosi.

## 2026-11-29 WIB — Compare source_vlookup paths with stored ticket types

- Phase: 0C, C0C-05 and AQ for historical bucket delta.
- Tindakan: pulihkan snapshot lengkap dan ukur kecocokan lookup langsung terhadap jenis historis menggunakan agregasi di MySQL. Verifikasi key katalog terduplikasi atau tidak.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md` dan `docs/Handover.md`. Bukti agregat disimpan privat.
- Database target: MySQL 8.0.46 `dompis_snapshot_restore` sementara, tanpa jaringan, reader SELECT-only. Nol record bisnis berubah.
- Perintah tersanitasi: helper restore, SQL CTE input/katalog dan tiga `LEFT JOIN`, `SUM` untuk match/diff dan pemeriksaan total, serta `git diff --check`.
- Hasil aktual: 1.108.814 tiket terhitung, 135 row katalog dan nol key duplikat pada tiga keluarga. Selisih tipe tersimpan dari lookup langsung: 107.263 dari 785.324 hit channel B2C, 16.813 dari 277.528 hit customer type B2C Reguler, dan 14.781 dari 31.001 hit service-type B2B yang diuji.
- Keputusan teknis: hasil lookup langsung tidak cukup untuk menimpa historical jenis tiket. Gunakan struktur resolver dan katalog otoritatif, lalu uji aturan override dan fallback secara eksplisit sebelum recompute.
- Risiko dan blocker: perbandingan tidak mengatribusikan selisih ke satu sebab. Override, alias, tier atau pergeseran katalog perlu verifikasi. Gate NOSSA tetap terbuka.
- Rollback: container sementara dihentikan. Tidak ada perubahan data atau publikasi. Dokumen dapat direvert.
- Langkah berikutnya: validasi precedence override dan baseline classifier penuh sebelum wiring. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Trace classification overrides and DATIN tier provenance

- Phase: 0C, C0C-02/05.
- Tindakan: telusuri override lama dan urutan seleksi jenis 1/2. Selaraskan posisi field `C_DESCRIPTION_SERVICEID` sebagai kandidat input tier dengan batas penyimpanan dan eksposur.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Field-Mapping.md`, dan `docs/Handover.md`.
- Database target dan jumlah record: tidak ada akses database atau endpoint pada review source ini. Nol data berubah.
- Perintah tersanitasi: `rg`, `sed`, dan `git diff --check`.
- Hasil aktual: konten/nontechnical mendahului jalur kamus. Jalur path B2B mengevaluasi UNSPEC dan PERMINTAAN dengan urutan berbeda untuk dua output. Mapper lama memberi K3 saat input tier kosong atau tidak dikenali. Pemeriksaan whitespace lulus.
- Keputusan teknis: pisahkan exact lookup dari override. Jangan promosikan default K3 dari data kosong ke v3. Bukti threshold yang sudah ditetapkan tidak digunakan untuk menyimpulkan tier sumber.
- Risiko dan blocker: source field provenance dan konflik path belum selesai dibuktikan. Audit snapshot agregat berjalan pada restore terpisah.
- Rollback: dokumen dapat direvert. Tidak ada perubahan source code atau schema.
- Langkah berikutnya: ukur bukti per kelompok selisih dan hitung residual sebelum membuat classifier override.

## 2026-11-29 WIB — Quantify selected classification overrides on the verified snapshot

- Phase: 0C, C0C-05 and MV08.
- Tindakan: verifikasi ulang dua kelompok selisih lookup, lalu cocokkan penanda yang didukung source dengan tipe historis pada restore read-only.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md` dan `docs/Handover.md`. Output agregat tersimpan privat bersama manifest.
- Database target: restore `dompis_snapshot_restore` di MySQL 8.0.46 terisolasi tanpa jaringan dan reader SELECT-only. Nol record bisnis berubah.
- Perintah tersanitasi: helper restore, CTE `channel_diffs` dan `service_diffs`, SQL `CASE`, `REGEXP_REPLACE` dan `GROUP BY` marker. `git diff --check`.
- Hasil aktual: dari 107.263 selisih channel B2C, 106.978 cocok dengan bentuk output dan marker yang dipilih, terutama 101.536 marker konten/nontechnical. Sisa 285 tidak memiliki penanda terpilih yang cocok. Dari 14.781 selisih lookup layanan B2B, 4.559 cocok setelah mengabaikan suffix tier, 1.212 hanya selisih Reseller/Indibiz, dan 9.010 tersisa. Semua total direkonsiliasi.
- Keputusan teknis: bukti kompatibilitas marker dipakai untuk memilih fixture acceptance. Pertahankan jenis historis dan jangan menetapkan ulang klasifikasi secara otomatis.
- Risiko dan blocker: agregat tidak membuktikan asal waktu atau versi penulisan, tier sumber, atau seluruh classifier. Tidak ada implementasi override atau pengujian NOSSA baru.
- Rollback: container berhenti dan data sementara dilepas. Perubahan dokumen dapat direvert.
- Langkah berikutnya: lanjutkan analisis residual B2B dan pemetaan customer type dengan fixture yang berdiri sendiri. Pesan commit digabung ketika Phase 0 lulus.

## 2026-11-29 WIB — Reconcile customer type and remaining B2B lookup differences

- Phase: 0C, C0C-05 and MV08.
- Tindakan: restore snapshot lengkap ke MySQL sementara. Profilkan seluruh 16.813 selisih customer type B2C dan 14.781 selisih service type B2B berdasarkan display family, label kosong/tidak dikenal, suffix dan marker override.
- File berubah: `docs/Phase-0C-Legacy-Classification-TTR-Reference.md` dan `docs/Handover.md`. Agregat privat tersimpan bersama snapshot.
- Database target: MySQL 8.0.46 `dompis_snapshot_restore`, jaringan mati, tmpfs dan reader SELECT-only. Nol data bisnis berubah.
- Perintah tersanitasi: helper restore terenkripsi, CTE join katalog, `CASE`, `REGEXP_REPLACE`, agregat `GROUP BY` dan `git diff --check`.
- Hasil aktual: B2C: 16.767 label historis kosong/UNKNOWN/#N/A dan 46 label Reguler dengan lookup keluarga lain, tanpa selisih alias HVC/Reguler murni. B2B: dari 9.010 residual sebelumnya, 6.946 kompatibel dengan override SITE/konten/billing, dan 2.064 tersisa (856 belum terklasifikasi serta 1.208 belum berpenjelasan).
- Keputusan teknis: pisahkan label hilang dari perbedaan positif antarjenis. Gunakan marker untuk fixture dan simpan tipe historis. Audit tidak mempromosikan hasil lookup sebagai kebenaran historis.
- Risiko dan blocker: provenance classifier lama dan aturan backfill untuk tipe yang hilang tetap belum terbukti. Bukti replay/completeness NOSSA masih terbuka.
- Rollback: container restore dihentikan. Tidak ada update klasifikasi, API call, atau perubahan data. Perubahan dokumen dapat direvert.
- Langkah berikutnya: prioritaskan perbedaan yang tidak punya penjelasan dan tentukan acceptance reclassification sebelum memproses data produksi. Pesan commit digabung setelah Phase 0 lulus.

## 2026-11-29 WIB — Reconcile readiness wording and rerun current quality checks

- Phase: 0C continuation; ADR-057 and source classification validation.
- Tindakan: meninjau classifier bucket, resolver `source_vlookup`, fixture executable, serta kesiapan dokumen. Mengoreksi status `Business-Rules.md` agar keputusan pemilik yang sudah disetujui tidak lagi dinyatakan sebagai belum disetujui. Memperbarui `Execution-Readiness.md` supaya status acceptance bucket, delta historis dan kuota NOSSA yang telah habis tercermin akurat. Tidak menambah aturan bisnis atau menjalankan koneksi database/NOSSA.
- File berubah pada tindakan ini: `docs/Business-Rules.md`, `docs/Execution-Readiness.md`, dan `docs/Handover.md`.
- Database target dan jumlah record: tidak ada database diakses; nol record terdampak. Tidak ada endpoint dipanggil.
- Perintah tersanitasi: `bun --no-env-file test packages/contracts/src` (21 test lulus, 51 assertions); `bun run typecheck` (web, API, worker lulus); `bun test` (24 lulus, 7 integration test gagal sebelum transaksi karena PostgreSQL tidak menerima koneksi di `127.0.0.1:5432`); `bun run build` (web dan API berhasil); `git diff --check` (lulus); `pg_isready -h 127.0.0.1 -p 5432` (no response).
- Keputusan teknis: bucket rule intent sudah disetujui dan unit-tested; historical membership tetap tidak boleh ditulis ulang atau dipublikasikan sampai classifier penuh dari `source_vlookup` dan delta pada scope sebanding direkonsiliasi. Tidak ada anggaran tambahan NOSSA diasumsikan setelah 12 GET yang tercatat.
- Risiko dan blocker: Phase 0C belum lulus. Bukti upstream untuk replay closed→open, versi/urutan konflik, serta kelengkapan window masih belum tersedia; transform seluruh 84 field dan role ETL pada target belum dibuktikan; tujuh integration test memerlukan PostgreSQL lokal aktif untuk rerun. Snapshot/restore isolated yang sebelumnya tercatat berhasil tidak berubah oleh tindakan ini.
- Rollback: perubahan hanya dokumentasi; pulihkan tiga file tersebut melalui Git jika wording perlu dikoreksi. Tidak ada perubahan DB atau runtime pada tindakan ini.
- Langkah berikutnya: lanjutkan rekonsiliasi classifier historical memakai bukti snapshot privat dan fixture sanitized, lalu jalankan integration tests saat target PostgreSQL dev tersedia. Jangan melakukan live NOSSA tambahan atau historical ETL tanpa scope/approval teknis yang sesuai. Pesan commit gabungan disiapkan setelah Phase 0 benar-benar lulus.

## 2026-11-29 WIB — Phase 0C archive encoding and isolated verification

- Tindakan dan file. Tambahkan manifest 84 kolom, encoder dan fixture sintetis pada `packages/db/src/legacy-ticket-archive-fields.ts`, `packages/db/src/legacy-ticket-archive.ts` dan `packages/db/src/legacy-ticket-archive.test.ts`. Dokumentasikan format checksum di `docs/Legacy-Field-Mapping.md` dan bukti JSONB di `docs/Migration-Validation.md`. Perbaiki `apps/api/src/auth.test.ts` agar membaca permission `tickets.read` dari seed migrasi. Catatan ini ditambahkan ke Handover.
- Target dan dampak. PostgreSQL 18.7 sementara dengan direktori dan Unix socket privat serta TCP dinonaktifkan. Migrasi skema repo diterapkan hanya pada cluster sementara. Fixture memakai data sintetis dan rollback. Nol record bisnis terdampak. Cluster dihentikan setelah pengujian.
- Perintah tersanitasi. `initdb`, `pg_ctl`, `createdb`, `bun --no-env-file packages/db/src/migrate.ts`, `bun --no-env-file test` per file, probe parameter SQL `SELECT (parameter::text::jsonb)::text`, `bun run typecheck`, `bun run build` dan `git diff --check`.
- Hasil aktual. Uji encoder dan contracts lulus 24 tes dengan 69 ekspektasi. Checksum payload 84 field cocok setelah round trip JSONB. Typecheck dan build lulus setelah koreksi tipe fixture. Per file, 33 tes lulus dan tes login menemukan benturan dengan permission seed. Setelah fixture memakai permission seed, tes login lulus dengan 68 ekspektasi. Suite satu proses tetap memiliki masalah pool bersama karena file tes menutup pool yang dipakai file berikutnya.
- Kendala yang ditangani. Sandbox memblokir shared memory PostgreSQL dan percobaan dilanjutkan dengan izin pada cluster sementara. Guard suite membutuhkan nama database `dompis_v3` di dalam cluster tersebut. Probe JSONB pertama gagal di field count dan lulus setelah cast melalui text. Skrip uji per file juga sempat berhenti karena nama variabel shell yang dilindungi dan berhasil dijalankan setelah diganti.
- Keputusan teknis. Hash SHA-256 memakai pasangan kolom dan nilai dalam urutan manifest v1. Encoder mempertahankan presisi dan nilai sumber, menolak data yang tak dapat ditulis lossless ke JSONB, dan hanya menyebut nama kolom pada error. Pembacaan timestamp dalam UTC adalah tanggung jawab reader MySQL.
- Risiko dan langkah berikutnya. Validasi reader MySQL, transaksi writer PostgreSQL dan rekonsiliasi checkpoint masih diperlukan. Kontrak urutan dan kelengkapan NOSSA tetap terbuka. Lanjutkan bukti tersebut dan isolasi pool test sebelum exit Phase 0C.
- Rollback. Revert file encoder, fixture, dan perubahan dokumentasi terkait. Tidak ada schema atau data pada database kerja yang perlu dipulihkan.

## 2026-11-29 WIB — Phase 0C full PostgreSQL test suite

- Tindakan dan file. Perbaiki siklus pool pengujian di `apps/api/src/{audit,auth,organization-impact,organization-move,users}.test.ts` dan `packages/db/src/{audit,authorization}.test.ts`. Catat hasil di `docs/Execution-Readiness.md` dan handover.
- Keputusan teknis. Pool bersama berlaku selama proses Bun. Masing-masing fixture tetap melakukan rollback dan pemeriksaan isolasi. Test auth memakai permission seed yang sudah divalidasi pada putaran sebelumnya.
- Target dan dampak. PostgreSQL 18.7 sementara di Unix socket privat dengan TCP dimatikan. Migrasi dijalankan pada database sementara dengan nama yang diwajibkan guard tes. Cluster dihentikan otomatis dan nol record bisnis terdampak.
- Perintah tersanitasi dan hasil. `initdb`, `pg_ctl`, `createdb`, `bun --no-env-file packages/db/src/migrate.ts`, dan `bun --no-env-file test`. Suite dalam satu proses lulus 34 tes di 13 file, 238 ekspektasi. `bun run typecheck`, `bun run build`, dan `git diff --check` lulus.
- Risiko dan langkah berikutnya. Hasil hanya mencakup schema dan fixture sintetis. Verifikasi arsip snapshot dan kontrak replay/paginasi NOSSA merupakan pemeriksaan terpisah.
- Rollback. Pulihkan perubahan fixture dan dokumen bila diperlukan. Basis data kerja tidak memerlukan rollback.

## 2026-11-29 WIB — Phase 0C synthetic archive writer and remaining NOSSA evidence

- Tindakan dan file. Uji penulisan hasil encoder ke tabel arsip yang sudah dimigrasi dan perbarui `docs/Migration-Validation.md`, `docs/Execution-Readiness.md`, serta Handover. Permintaan bukti upstream disampaikan untuk pembanding versi per incident dan jaminan kelengkapan scan.
- Target dan dampak. Cluster PostgreSQL 18.7 sementara melalui socket privat, TCP dimatikan. Satu run dan satu arsip sintetis masuk transaksi. Nol baris tersisa setelah rollback. Nol record bisnis terdampak.
- Perintah tersanitasi dan hasil. `bun --no-env-file packages/db/src/migrate.ts` dan probe Bun SQL dengan `INSERT ... RETURNING`, parameter JSON `::text::jsonb`, dan hash 32 byte. Checksum encoder, checksum tersimpan, dan checksum hasil pembacaan JSONB cocok. Pemeriksaan rollback lulus dan cluster dihentikan.
- Keputusan teknis. Gunakan bukti penulisan ini untuk validasi format arsip. Bukti kontrak NOSSA perlu mencakup kondisi dua versi dengan nilai sama atau hilang, perubahan data saat scan, dan kondisi akhir pada batas offset.
- Risiko dan langkah berikutnya. Probe penulisan menggunakan role owner cluster sintetis serta belum menghubungkan writer dengan role ETL, ticket kanonik dan checkpoint. Uji GET NOSSA sebelumnya tidak dapat membuktikan aturan urutan atau kelengkapan umum.
- Rollback. Pulihkan perubahan dokumentasi. Penulisan sintetis sudah di-rollback.

## 2026-11-29 WIB — Phase 0C archive encoder with the registered MySQL snapshot

- Tindakan dan file. Verifikasi ulang checksum capture dan restore snapshot 12 tabel, lalu baca sampel field historis dengan reader terbatas untuk encoder v1. Perbarui `docs/Migration-Validation.md` dan Handover. Bukti agregat tersimpan privat bersama manifest snapshot.
- Target dan dampak. MySQL 8.0.46 `dompis_snapshot_restore`, network none, tmpfs, binary log nonaktif. Reader SELECT-only pada 12 tabel. UPDATE probe ditolak dengan MySQL 1142. Nol perubahan record bisnis dan penggunaan PostgreSQL pada probe ini.
- Perintah tersanitasi. Helper restore lokal, `SET SESSION time_zone='+00:00'`, `SET NAMES utf8mb4`, read-only transaction, `SELECT JSON_OBJECT(...)` dengan 84 field serta representasi tanggal dan integer eksplisit, dan encoder Bun melalui stdin.
- Hasil aktual. Snapshot berisi 1.108.814 tiket. Sampel mencakup 512 ID paling awal, 512 paling akhir dan 64 nilai dengan mikrodetik, menjadi 1.087 baris unik. Encoder menerima 1.087 dari 1.087 baris, termasuk 64 nilai dengan mikrodetik. Payload hanya diproses di memori dan output dibatasi ke agregat. Container berhenti.
- Keputusan teknis. Gunakan konversi temporal eksplisit pada ekstraksi snapshot dan validasi manifest v1 sebelum writer menangani payload.
- Risiko dan langkah berikutnya. Uji ini berbasis sampel dan tidak menutup rekonsiliasi seluruh ID, transform field kanonik, role ETL atau kontrak NOSSA. Float waktu tetap di luar promosi tanpa bukti semantik.
- Rollback. Restore sementara dibuang saat container berhenti. Perubahan dokumentasi dapat direvert dan sumber tidak memerlukan rollback.

## 2026-11-29 WIB — Phase 0C lifecycle clarification and status replay benchmark

- Tindakan dan file. Catat aturan pemilik pada ADR-058 dan `docs/Sync-Engine.md`. Tambahkan helper dan tes lifecycle pada `packages/contracts/src/ticket-lifecycle.ts`, `ticket-lifecycle.test.ts`, dan ekspor pada `index.ts`. Reopen berarti status yang diterima untuk incident yang sama beralih dari kelompok closed ke open.
- Target dan dampak. Dua cluster PostgreSQL 18.7 sementara melalui socket privat, masing-masing dihentikan setelah uji. Skema probe berisi 100.000 tiket sintetis per tabel dan batch 10.000 observasi dengan 100 perubahan. Nol record bisnis terdampak.
- Perintah dan hasil aktual. `bun --no-env-file test packages/contracts/src` lulus 23 tes dengan 77 ekspektasi. `bun run typecheck`, `bun run build`, dan `git diff --check` lulus. `EXPLAIN (ANALYZE, WAL, TIMING OFF)` mengukur update perbedaan status. Filter konflik menurunkan update dari 10.000 menjadi 100 dan WAL dari 4.022.231 ke 572.000 byte. Replay identik menghasilkan nol update. Prefilter membatasi konflik ke 100 pada percobaan awal dan nol saat replay, tetapi memakai full scan.
- Keputusan teknis. Pertahankan UUID saat status berubah dan cek hanya status yang sudah diterima oleh merge. Uji prefilter dengan lookup incident terbatas pada skala target sebelum memilih implementasi. Jangan menambah index atas dasar probe ini.
- Risiko dan langkah berikutnya. Helper masih menjadi kontrak yang belum terhubung ke worker. Pastikan pembanding observasi yang konflik dan kelengkapan scan pada kontrak sumber. Transform kanonik dan bukti role ETL masih terbuka. Hasil benchmark lokal ini belum mengukur SLO produksi.
- Rollback. Pulihkan helper, fixture, ekspor dan dokumen. Cluster sintetis sudah dihentikan. Tidak ada perubahan schema pada database kerja.

## 2026-11-29 WIB — Phase 0C indexed incident lookup at migration scale

- Tindakan dan file. Ukur upsert dengan guard dan prefilter yang memakai unique index `incident`. Catat hasil di `docs/Sync-Engine.md` dan Handover.
- Target dan dampak. Cluster PostgreSQL 18.7 sementara dengan TCP mati serta Unix socket privat. Tabel minimal memuat 1.100.000 tiket sintetis. Batch 200 dan 500 berisi key berbeda antar percobaan dan tepat 1% perubahan status. Tidak ada akses NOSSA, database kerja atau data bisnis.
- Perintah tersanitasi dan hasil. `initdb`, `pg_ctl`, `psql -X`, `VACUUM (ANALYZE)`, dan `EXPLAIN (ANALYZE,WAL,BUFFERS,TIMING OFF)`. Prefilter memakai nested loop dengan index scan per key. Konflik pada batch 200 turun dari 200 ke 2 dan pada batch 500 dari 500 ke 5. WAL awal turun dari 11.456 ke 382 byte dan dari 28.262 ke 959 byte. Replay prefilter menghasilkan nol konflik dan nol WAL yang dilaporkan. Pemeriksaan akhir menemukan 14 baris berubah sekali dan nol diubah dua kali. `git diff --check` lulus.
- Keputusan teknis. Pertimbangkan prefilter yang memakai unique index existing untuk batch dengan sedikit perubahan. Uji dengan schema penuh, variasi row baru/perubahan dan cache, serta concurrent readers sebelum memilihnya untuk worker.
- Risiko dan langkah berikutnya. Satu percobaan per skenario dengan cache yang bervariasi. Hasil ini tidak menutup bukti kontrak NOSSA, validasi transform kanonik atau role ETL. Tidak ada perubahan runtime atau schema.
- Rollback. Cluster sementara dihentikan. Perubahan dokumen dapat dibalik tanpa rollback data.

## 2026-11-29 WIB — Phase 0C canonical ticket core transform

- Tindakan dan file. Tambah kandidat transform di `packages/db/src/legacy-ticket-core.ts` dan fixture sintetis di `packages/db/src/legacy-ticket-core.test.ts`. Dokumentasikan kontrak di `docs/Legacy-Field-Mapping.md` dan Handover.
- Target dan dampak. PostgreSQL 18.7 sementara melalui Unix socket privat untuk suite regresi. Migrasi skema 0000–0005 hanya diterapkan pada cluster sementara yang dihentikan setelah uji. Nol record bisnis terdampak.
- Perintah tersanitasi dan hasil. `bun --no-env-file test` pada cluster terisolasi lulus 41 tes dengan 290 ekspektasi. `TZ=Pacific/Honolulu bun --no-env-file test packages/db/src/legacy-ticket-core.test.ts` lulus 5 tes dengan 26 ekspektasi. Typecheck, build dan `git diff --check` lulus.
- Keputusan teknis. Karantina incident tidak valid. Gunakan companion tanggal laporan yang telah diverifikasi untuk snapshot yang sama. Pertahankan timestamp resolve dan close secara terpisah. Biarkan lifecycle open tanpa closure kanonik dan pertahankan nilai historis melalui arsip. Cocokkan Workzone dengan lookup key tepat dari normalisasi MySQL yang diaudit dan map UUID master terverifikasi. Status null menjadi UNKNOWN dan status lain tetap dipertahankan.
- Risiko dan langkah berikutnya. Fixture sintetis memverifikasi transform inti dan kasus batas. Integrasi reader, accounting semua ID, master UUID aktual, field kanonik lain dan role ETL masih terbuka. Bukti urutan dan kelengkapan upstream NOSSA tetap diperlukan. Phase 0C belum disahkan.
- Rollback. Hapus kandidat transform dan fixture bila desain berubah. Tidak ada perubahan runtime atau schema database kerja.

## 2026-11-29 WIB — Phase 0C core transform with restricted archive writer

- Tindakan dan file. Uji transform inti dan encoder v1 bersama login migrasi terbatas. Perbarui `docs/Migration-Validation.md` dan Handover.
- Target dan dampak. PostgreSQL 18.7 sementara `dompis_core_role_rehearsal` melalui Unix socket privat dengan TCP mati. Role `dompis_core_writer` mempunyai grant per kolom. Satu run, satu tiket dan satu arsip sintetis tersimpan dalam cluster sementara. Nol record bisnis terdampak.
- Perintah tersanitasi dan hasil. Migrasi 0000–0005 melalui `bun --no-env-file packages/db/src/migrate.ts`, grant terbatas dengan `psql -X`, dan transaksi Bun SQL dengan parameter. Replay mempertahankan UUID, legacy ID dan SHA-256. Role penulis mendapat SQLSTATE 42501 pada empat operasi terlarang termasuk pembacaan payload dan perubahan checkpoint. Role pemulihan memverifikasi anomali open dengan closure historis tetap ada di arsip, sedangkan closure dan Workzone kanonik kosong. `git diff --check` lulus.
- Keputusan teknis. Role penulis hanya membaca ID dan hash yang diperlukan untuk rekonsiliasi. Akses payload hanya melalui role pemulihan. Tempatkan checkpoint di jalur grant khusus ketika mengintegrasikan importer.
- Risiko dan langkah berikutnya. Probe memakai login sintetis di cluster terisolasi. Role pada target migrasi aktual dan transaksi penuh dengan checkpoint memerlukan validasi sesuai runbook.
- Rollback. Cluster sementara dihentikan. Perubahan dokumen dapat dibalik tanpa perubahan data.

## 2026-11-29 WIB — Phase 0C full snapshot core reconciliation

- Tindakan dan file. Jalankan transform inti pada seluruh snapshot 12 tabel setelah pemulihan. Perbarui `docs/Legacy-Field-Mapping.md`, `docs/Execution-Readiness.md`, dan Handover. Bukti agregat disimpan privat bersama manifest.
- Target dan dampak. MySQL 8.0.46 sementara `dompis_snapshot_restore`, network none, tmpfs dan binlog mati. Reader SELECT-only. UPDATE probe ditolak dengan kode 1142. Nol write tiket, impor atau akses NOSSA. Container dihentikan otomatis.
- Perintah tersanitasi. Helper restore terenkripsi, reader `mysql --raw --quick`, zona UTC, utf8mb4, transaksi read-only, `SELECT JSON_ARRAY(...)` dengan `ORDER BY id_ticket`, serta verifier Bun yang memeriksa kenaikan ketat ID dan mengeluarkan agregat. `git diff --check` lulus.
- Hasil aktual. 1.108.814 ID sumber menghasilkan 1.108.772 kandidat dan 42 karantina karena karakter incident. Jumlah lifecycle kandidat 114.643 open, 994.120 closed dan sembilan unknown. Dari 393 key master unik, 1.101.585 tiket cocok tepat, 7.171 tidak cocok dan 16 kosong. Delapan kandidat tidak mempunyai tanggal laporan dan nol kandidat mendapat flag timestamp UTC tidak valid. Pemeriksaan memastikan closure kanonik kosong untuk semua kandidat open.
- Keputusan teknis. Pakai hasil sebagai baseline transform inti untuk snapshot terdaftar. ID Workzone pada audit adalah marker ID legacy, sehingga mapping UUID dan scope target masih memerlukan rekonsiliasi.
- Risiko dan langkah berikutnya. Accounting ini mencakup input dan kandidat transform, bukan hasil impor 84 field ke target. Bukti role ETL target, field kanonik lainnya, dan kontrak versi/kelengkapan NOSSA masih terbuka. Tidak mengulang pertanyaan aturan lifecycle atau izin probe NOSSA yang sudah dipakai.
- Rollback. Perubahan dokumen dapat dibalik. Restore MySQL sementara sudah dilepas dan tidak ada data target yang perlu di-rollback.

## 2026-11-29 WIB — Phase 0C persistent target archive-access preflight

- Tindakan dan file. Tambah preflight read-only `scripts/audit-archive-access.sql`. Perbarui `docs/Database-Access.md`, `docs/Execution-Readiness.md`, dan Handover dengan temuan target dan urutan penyiapan role.
- Target dan dampak. PostgreSQL 18.7 lokal `dompis_v3` lewat Unix socket, pemeriksa `pakbreng`. Nol perubahan data, privilege, kredensial atau skema.
- Perintah tersanitasi dan hasil. `pg_isready`, `psql -X -h /tmp -d dompis_v3 -f scripts/audit-archive-access.sql`, pemeriksaan jurnal Drizzle pada transaksi read-only, dan pengelompokan role runtime dari URL lokal tanpa mencetak nilainya. Sandbox awal menolak akses socket dan eksekusi dengan izin berhasil. Terlihat 19 tabel public dan empat entri jurnal hingga `0003`. `source_vlookup` dan `areas.is_scope_grantable` belum ada. Runtime lokal menggunakan role pemilik arsip `root`, dengan SELECT dan INSERT payload efektif. Empat role layanan yang diperiksa belum tersedia. `git diff --check` lulus.
- Keputusan teknis. Pisahkan akses aplikasi dari kepemilikan arsip. Jalankan migrasi skema dan penyiapan role sebagai perubahan target yang terpisah dari impor. Bukti privilege harus memakai login yang benar-benar akan dipakai.
- Risiko dan blocker. Penyiapan role persisten di luar registrasi akses read-only memerlukan persetujuan scope sesuai Database-Access.md dan backup terverifikasi. Bukti versi dan kelengkapan NOSSA masih terbuka. Tidak ada probe live tambahan.
- Rollback. Hapus skrip preflight dan pulihkan perubahan dokumen bila diperlukan. Transaksi metadata sudah selesai tanpa perubahan.

## 2026-11-29 WIB — Phase 0C approved PostgreSQL local schema and role rollout

- Tindakan dan file. Setelah persetujuan pemilik, buat backup PostgreSQL terenkripsi, pulihkan ke cluster terisolasi, terapkan migrasi 0004–0005, siapkan empat role terpisah dan pindahkan koneksi API lokal ke role terbatas. Tambah `scripts/provision-local-database-roles.sql`, perbarui `docs/Database-Access.md`, `docs/Getting-Started.md`, `docs/Execution-Readiness.md`, dan Handover. File `.env` lokal yang dikecualikan Git diperbarui.
- Target dan dampak. PostgreSQL 18.7 lokal `dompis_v3` port 5432. Guard memverifikasi identitas, owner, jurnal awal empat entri, dan schema lookup belum terpasang. Dua migrasi aditif dan empat role dibuat. Hanya satu role layanan diaktifkan untuk login. Tidak ada impor atau perubahan record bisnis oleh sesi rollout.
- Backup dan restore. Backup `dompis-v3-pg-ff8175b8-868d-42f4-89d9-6977805872a4` tersimpan privat sebagai AES-256-GCM dengan key di Keychain. Checksum setelah dekripsi cocok. `pg_restore --no-owner --no-privileges --single-transaction --exit-on-error` pada cluster sementara menghasilkan hitungan yang cocok pada 20 tabel termasuk jurnal. Konfigurasi runtime semula tersimpan di envelope terenkripsi terpisah di direktori backup yang sama.
- Perintah dan hasil. `pg_dump --format=custom`, `pg_restore`, migrator Bun dengan URL schema owner yang diinjeksi, `psql -X -f scripts/provision-local-database-roles.sql`, dan `scripts/audit-archive-access.sql`. Jurnal akhir enam entri hingga 0005. Login aktual `dompis_api` berhasil, payload arsip SELECT ditolak dengan 42501, grant INSERT payload dan CREATE skema tidak tersedia, dan lock administratif pada tabel users berhasil. Smoke `/health/ready` mendapat HTTP 200 dan `/auth/me` anon mendapat HTTP 401. Satu sesi owner yang tersisa teridentifikasi sebagai pgAdmin idle. `git diff --check` lulus. Suite integrasi tidak dijalankan pada target persisten.
- Kendala dan koreksi. Percobaan backup awal berhenti karena benturan nama helper Keychain sebelum menyentuh database. Percobaan perpindahan role API pertama gagal dan konfigurasi runtime belum berpindah. Percobaan ulang dengan verifikasi SCRAM dan diagnostik tersanitasi berhasil.
- Keputusan teknis. Gunakan `dompis_api` untuk aplikasi dan simpan kredensial owner terpisah untuk administrasi. `dompis_worker`, `dompis_archive_writer`, dan `dompis_backup_operator` dibuat sebagai NOLOGIN. Penulis diberi grant kolom untuk insert serta rekonsiliasi dan operator diberi SELECT arsip. Hak checkpoint dan aktivasi writer menunggu importer. Tidak ada kredensial pada output atau file yang dilacak Git.
- Risiko dan langkah berikutnya. Restart proses API lokal yang telah berjalan sebelum pergantian konfigurasi agar membaca `.env` baru. Status worker tetap nonaktif. Bukti NOSSA untuk urutan update dan kelengkapan paginasi, serta validasi importer dan role saat diaktifkan, masih terbuka.
- Rollback. Utamakan perbaikan maju. Untuk membalik pergantian konfigurasi yang disetujui, pulihkan envelope runtime dengan key backup, lalu nonaktifkan login layanan dan cabut grant sesuai review. Untuk rollback skema, gunakan dump yang checksum dan isinya terverifikasi dengan prosedur restore terpisah. Uji restore sebelumnya mengecualikan ACL dan ownership.

## 2026-11-29 WIB — Phase 0C isolated atomic import and checkpoint role verification

- Tindakan dan file. Uji transaksi tiket, arsip, posisi, dan pembatasan checkpoint dalam satu skema hasil migrasi. Catat di `docs/Migration-Validation.md` dan Handover. SQL rehearsal berada pada scratch `/private/tmp/dompis-etl-checkpoint-probe.sql`.
- Target dan dampak. PostgreSQL 18.7 sementara melalui Unix socket privat dengan TCP mati. Role terisolasi `rehearsal_archive_writer` digunakan melalui SET ROLE tanpa hak admin dalam transaksi. Fixture owner menyiapkan satu run sintetis dan tiga checkpoint sintetis. Satu tiket dan satu arsip fixture tersisa di cluster sementara setelah skenario rollback dan replay. Nol dampak ke data bisnis atau cluster persisten.
- Perintah tersanitasi dan hasil. Terapkan migrasi dengan `bun --no-env-file packages/db/src/migrate.ts` dan jalankan `psql -X -f` untuk fixture. Advisory lock, pemeriksaan manifest, insert tiket/arsip dan update posisi diuji dalam satu transaksi. Replay menjaga UUID serta posisi. Hash/UUID bertentangan dan manifest salah ditolak. Rollback batch kedua meninggalkan satu tiket, satu arsip dan posisi satu. RLS membatasi state pada satu stream, dengan nol update terhadap NOSSA Closed dan snapshot migrasi lain. SELECT payload oleh writer ditolak. Probe keluar dengan kode nol dan cluster dihentikan.
- Keputusan teknis. Batasi checkpoint per snapshot dan pisahkan grant state dari kolom stream. Uji koneksi aktual dan koordinasi worker saat importer tersedia. Jangan menjadikan NOLOGIN pada target lokal sebagai bukti bahwa login ETL sudah diuji.
- Risiko dan blocker. Kontrak urutan serta kelengkapan halaman NOSSA tetap belum didukung bukti upstream. Rangkaian transaksi ini sintetis. Aktivasi role ETL, scope dan rekonsiliasi target menunggu importer dan snapshot yang terdaftar untuk eksekusi.
- Rollback. Cluster sementara dihentikan tanpa tindakan pada database kerja. Dokumen dapat direvert. `git diff --check` lulus.

## 2026-11-29 WIB — Phase 0C verify the local pgAdmin target contents

- Tindakan dan file. Periksa identitas, jumlah tabel dan isi target lokal setelah pertanyaan pengguna tentang tampilan pgAdmin. Tambah catatan Handover.
- Target dan perintah. PostgreSQL 18.7 `dompis_v3` port 5432 melalui Unix socket. `psql -X`, transaksi read-only, metadata `information_schema.tables`, dan `COUNT(*)` pada tabel yang diperiksa dengan batas tiga detik.
- Hasil. Ada 20 tabel public, enam entri jurnal, enam role aplikasi, dan sepuluh permission. Tabel tiket, arsip, pengguna, Workzone, dan source_vlookup berisi nol baris. Ini sesuai status target schema dan seed awal sebelum ETL. Snapshot sumber berada di penyimpanan backup terpisah dan pengujian migrasi berlangsung di cluster sementara.
- Keputusan dan kendala. Bedakan migrasi skema dari impor bisnis. Di pgAdmin gunakan server PostgreSQL lokal port 5432 dan refresh `dompis_v3 → Schemas → public → Tables`. Jalankan impor hanya setelah gate dan rekonsiliasi yang berlaku siap.
- Rollback. Nol perubahan skema, privilege atau baris. Transaksi read-only selesai.

## 2026-11-29 WIB — Local dompis_v3 demo for owner review

- Tindakan dan file. Sesuai izin pemilik, siapkan data sintetis persisten untuk dicoba lewat pgAdmin dan aplikasi. Catat batas scope tambahan di `docs/Database-Access.md`. Buat file lokal privat `.env.dompis-demo-login` dengan mode 0600 dan pastikan Git mengabaikannya.
- Target dan dampak. PostgreSQL 18.7 `dompis_v3` lokal port 5432. Guard memeriksa socket, database, versi, role administrasi dan tabel fixture kosong sebelum write. Transaksi menghasilkan tiga tiket `DOMPIS-DEMO-001` sampai `DOMPIS-DEMO-003`, satu akun Superadmin `dompis-demo`, lima node hierarki berkode `DOMPIS-DEMO` dan satu audit seed. Uji smoke membuat satu sesi dan mencabutnya saat logout. Nol data historis diimpor.
- Perintah tersanitasi dan hasil. Bun SQL dengan parameter, transaction lock budget tiga detik, validasi jumlah insert sebelum commit, kemudian `createApp().handle` lewat koneksi runtime `dompis_api`. Login, list tiket, detail `DOMPIS-DEMO-002`, dan logout semuanya HTTP 200. List memuat ketiga fixture. `git check-ignore .env.dompis-demo-login` dan `git diff --check` lulus.
- Keputusan teknis. Simpan hash Argon2id di tabel user. Kredensial untuk pengguna disimpan di file privat lokal, tanpa nilai di log atau dokumentasi. Uji manual ini terpisah dari suite integrasi dan migrasi historis.
- Risiko dan langkah berikutnya. Akun demo punya akses global pada dev. Setelah review, nonaktifkan atau bersihkan akun dan fixture sebelum memasukkan data nyata. Gate Phase 0C tidak berubah.
- Rollback. Cleanup terukur dengan username persis, tiga incident persis dan node demo dalam urutan FK. Verifikasi tidak ada referensi ke data non-demo. Simpan audit sesuai kebijakan dan hapus file login setelah akun dinonaktifkan.

## 2026-11-29 WIB — Phase 0C executable NOSSA exact-incident contract

- Tindakan dan file. Tambah validator dan fixture test `packages/contracts/src/nossa-incident-response.ts` dan `nossa-incident-response.test.ts`. Dokumentasikan batas validasi di `docs/Data-Contract.md` dan Handover.
- Target dan dampak. Dua respons incident tersanitasi yang ada di repo dan variasi sintetis. Nol akses NOSSA atau database. Data demo di target lokal tidak disentuh.
- Perintah dan hasil. `bun --no-env-file test packages/contracts/src` lulus 27 tes. `bun run typecheck`, `bun run build` dan `git diff --check` lulus. Kasus menguji resource, echo filter, incident baris, count, offset, respons ganda, GAMAS fallback, status, dan tipe clock.
- Keputusan teknis. Kembalikan hanya incident, status dan dua clock mentah terpisah. Hasil kosong berarti tanpa observasi. Perlakuan GAMAS dan scan banyak halaman memerlukan kontrak tersendiri. Validator belum dipakai worker.
- Risiko dan blocker. Fixture membuktikan bentuk serta korelasi respons. Penentu versi terbaru dan cara membuktikan paginasi lengkap saat data berubah masih memerlukan bukti pengelola NOSSA. Historical ETL tetap perlu rekonsiliasi pada target saat runbook terkait siap.
- Rollback. Revert validator, tes dan dokumen. Tidak ada perubahan state eksternal.

## 2026-11-29 WIB — Phase 0C known NOSSA aliases and contract questions

- Tindakan dan file. Tambah `packages/contracts/src/nossa-row-aliases.ts` dan fixture test. Hubungkan pemeriksaan alias ke validator exact incident dan tesnya. Perbarui `docs/Field-Mapping.md` serta Handover. Minta bukti pengelola NOSSA tentang pembanding versi dan kelengkapan scan.
- Target dan dampak. Fixture open/closed tersanitasi dan variasi sintetis. Tidak ada akses database atau request NOSSA. Nol record berubah.
- Perintah dan hasil. `bun --no-env-file test packages/contracts/src` lulus 30 tes, 102 ekspektasi. `bun run typecheck` dan `git diff --check`. Kasus mencakup delapan alias casing, dua alias CRLF, nilai identik, konflik dan tipe salah, null, key hilang, string kosong dan angka nol di depan.
- Keputusan teknis. Terapkan alias hanya untuk key teramati dan pertahankan nilai mentah tanpa konversi numerik. Tolak pasangan alias dengan nilai berbeda, termasuk angka vs string sampai aturan setara terverifikasi. Validator exact incident mempertahankan keluaran sempit. Worker belum menggunakan validator.
- Risiko dan langkah berikutnya. Bukti pembanding dari provider saat nilai sama/kosong dan jaminan paginasi saat data berubah belum tersedia. Verifikasi transform historis dan aktivasi role ETL aktual tetap mengikuti gate. Phase 0C belum keluar.
- Rollback. Revert helper, integrasi validator, fixture dan dokumen. Tidak ada perubahan eksternal.

## 2026-11-29 WIB — Phase 0C trace dompis_v2 incident update rules

- Tindakan dan file. Telusuri normalizer, snapshot resolver, call site bulk ingestion, status refresh dan projection pada checkout legacy `e786d6e`. Perbarui `docs/Technical-Debt-Audit.md`, `docs/Data-Contract.md` dan Handover.
- Target dan dampak. Checkout legacy dibaca saja. Tidak ada database, payload nyata atau request NOSSA. Pemeriksaan flag terbatas pada nama flag dan status boolean, tanpa nilai konfigurasi rahasia.
- Perintah dan hasil. `rg`, `sed`, `git rev-parse`, probe `bun --no-env-file` dengan input sintetis pada normalizer dan fungsi pembanding legacy, serta `git diff --check`. Delapan pemeriksaan lulus. `Last_Update_Ticket` menjadi `date_modified`. Revisi dengan update lebih baru dapat diterima walau `Status_Date` sama. Payload berubah dengan clock sama/kosong menjadi ambiguous pada revision mode. Payload identik dilewati. Probe juga menemukan hilangnya fraksi detik dan bahwa status rank resolver bukan nilai yang ditulis oleh bulk writer.
- Keputusan teknis. Dasarkan kandidat v3 pada pemisahan clock, no-op untuk data identik, dan rekonsiliasi konflik. Pertahankan presisi clock. Aturan reopen pemilik tetap berlaku setelah merge menerima observasi baru. Mode revision adalah jalur kondisional dan mode proses yang benar-benar berjalan belum diverifikasi.
- Risiko dan langkah berikutnya. Aturan update aplikasi lama sudah ditemukan. Kelengkapan halaman upstream saat terjadi tie atau mutasi di tengah scan masih memerlukan bukti terpisah. Tidak perlu meminta pemilik menjelaskan ulang aturan update dompis_v2.
- Rollback. Perubahan hanya dokumentasi. Tidak ada state yang perlu dipulihkan.

## 2026-11-29 WIB — Phase 0C NOSSA modification clock comparison

- Tindakan dan file. Tambah kandidat pembanding `packages/contracts/src/nossa-update-order.ts` dan tesnya. Perbarui `docs/Sync-Engine.md` dan Handover berdasarkan bukti jalur revision dompis_v2.
- Target dan dampak. Fixture sintetis. Probe SELECT berparameter pada PostgreSQL lokal `dompis_v3` melalui role `dompis_api`. Nol perubahan data, checkpoint, role atau koneksi NOSSA.
- Perintah dan hasil. `bun --no-env-file test packages/contracts/src` lulus 34 tes dengan 123 ekspektasi. Typecheck, build dan `git diff --check` lulus. SELECT dengan cast `text::timestamptz` dan hasil UTC teks mempertahankan perbedaan satu mikrodetik. Kasus meliputi reopen dengan Status_Date sama, respons stale, zona berbeda, waktu sama/hilang dan dua incident berbeda.
- Keputusan teknis. Bandingkan Last_Update_Ticket dengan offset eksplisit dan presisi sampai enam digit. Nilai berubah dengan clock setara atau tidak terbaca perlu rekonsiliasi. Jika fakta sama tetapi clock maju, catat clock terbaru tanpa status event untuk mencegah replay yang waktunya berada di antaranya.
- Risiko dan langkah berikutnya. Pembanding belum terhubung ke worker. Validasi timestamp write/read pada merge aktual dan verifikasi kontrak kelengkapan scan NOSSA tetap terbuka. Aturan update dompis_v2 sudah ditelusuri dan tidak diminta ulang.
- Rollback. Revert helper, tes dan dokumen. Probe hanya SELECT.

## 2026-11-29 WIB — Ticket Management priority and stable pagination

- Tindakan dan file. Ubah query di `packages/db/src/tickets.ts`, cursor di `apps/api/src/{tickets,ticket-cursor}.ts`, dan kasus tes di `apps/api/src/{auth,ticket-cursor}.test.ts`. Catat aturan di `docs/PRD.md`, `docs/Query-Standards.md`, ADR-059 dan Handover. Telusuri prioritas legacy secara read-only.
- Target dan dampak. PostgreSQL 18.7 sementara melalui Unix socket dan migrasi 0000–0005. Fixture sintetis dan rollback. Nol perubahan skema atau record pada database kerja.
- Perintah dan hasil. `bun --no-env-file test` pada cluster terisolasi lulus 52 tes dengan 338 ekspektasi. Typecheck, build dan `git diff --check` lulus. Verifikasi Diamond, Platinum, booking, tanggal laporan null, perpindahan grup halaman, scope, filter, dan signature. Tes awal mengungkap representasi base64url nonkanonik untuk signature. Decoder kini memerlukan representasi kanonik dan tes ulang lulus.
- Keputusan teknis. Interpretasikan arahan sebagai prioritas daftar Ticket Management. Satu grup untuk ketiga kondisi dengan urutan tanggal laporan terbaru di dalam grup. Tiket yang melebihi kapasitas halaman tetap dilanjutkan. Cursor v2 mengikat grup prioritas dan menolak versi lama. Invalidate atau mulai dari halaman pertama setelah perubahan.
- Risiko dan langkah berikutnya. Booking bergantung pada booking_at bertipe yang sudah tervalidasi. Perubahan group saat paginasi live memerlukan refresh untuk hasil terbaru. Profil sort pada ukuran scope representatif sebelum menambah index. Kelengkapan paginasi sumber NOSSA tetap terbuka.
- Rollback. Pulihkan query, cursor dan dokumen. Pengguna perlu memuat ulang halaman saat format cursor berubah. Tidak ada data atau skema kerja untuk di-rollback.

## 2026-11-29 WIB — Local legacy master and user import authorization and synthetic rehearsal

- Tindakan dan file. Catat scope eksplisit pengguna pada `docs/Database-Access.md`. Siapkan impor tambah-saja pada snapshot terdaftar dengan manifest ID terenkripsi dan data demo target tetap dipertahankan. Uji skrip operator `/private/tmp/dompis-master-import-20261129.ts` pada fixture sintetis.
- Target dan dampak. PostgreSQL 18.7 sementara `dompis_master_rehearsal`, TCP mati dan Unix socket privat. User sintetis disiapkan di memori. Nol perubahan pada target persisten pada tahap uji sintetis.
- Perintah dan hasil. `initdb`, `pg_ctl`, migrator Bun dan skrip impor melalui stdin. Transaksi role terbatas memproses 3 Region, 16 Branch, 131 Service Area, 393 Workzone, satu Area induk dan 4.098 user. Semua user nonaktif dan global scope false. Assert rollback memastikan nol user dan role transaksi tidak tersisa. `git diff --check` lulus.
- Keputusan teknis. Gunakan UUIDv7 PostgreSQL dan FK parent terverifikasi. Branch wajib sebagai parent Service Area. Abaikan kredensial dan scope lama pada pass identitas. Simpan mapping record dalam envelope terenkripsi dan audit agregat di target.
- Risiko, rollback, langkah berikutnya. Restore snapshot dan backup target aktual perlu lulus sebelum commit lokal. Fixture tidak membuktikan kesesuaian nama, timestamp, duplikasi atau parent pada snapshot nyata. Cluster uji sintetis sudah dihentikan.

## 2026-11-29 WIB — Approved local migration of legacy identities and hierarchy

- Tindakan dan file. Pulihkan snapshot sumber 12 tabel, ekstrak proyeksi terbatas, verifikasi backup target dan dry run, lalu commit impor lokal sesuai permintaan pemilik. Catat hasil di `docs/Master-Data-Migration.md` dan Handover. Tidak ada kredensial, row sumber atau ID pengguna masuk Git.
- Target dan dampak. MySQL 8.0.46 `dompis_snapshot_restore` tanpa jaringan, reader SELECT-only, snapshot `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7`. PostgreSQL 18.7 `dompis_v3` lokal melalui Unix socket. Tambahan persis 1 Area struktural, 3 Region, 16 Branch, 131 Service Area, 393 Workzone, 4.098 user dan satu audit. Akun admin demo dan 3 tiket demo tetap ada. Jumlah scope tetap nol. Role transaksi sudah dilepas.
- Perintah dan hasil. Restore helper, proyeksi SELECT JSON dengan timezone UTC, `pg_dump --format=custom`, dekripsi dan checksum, `pg_restore --no-owner --no-privileges --single-transaction --exit-on-error` pada cluster privat, dan Bun SQL berparameter menggunakan role transaksi terbatas. Hitungan backup dan restore cocok pada 21 tabel. Dry run memakai snapshot nyata dan rollback lengkap. Commit berhasil. SELECT pasca-commit mengonfirmasi rantai FK, status akun dan jumlah per role. Rekonsiliasi manifest AES-GCM mencocokkan 4.641 UUIDv7 dan parent yang diharapkan tanpa selisih. `git diff --check` lulus.
- Keputusan teknis. Legacy area menjadi Service Area dan legacy service_area menjadi Workzone. Branch diimpor sebagai penghubung. Area induk bersifat structural, bukan target grant. Empat ribu sembilan puluh delapan user diimpor sebagai nonaktif dan tanpa global scope, dengan role officer 4, senior_leader 4, superadmin 1, team_leader 767 dan teknisi 3.322. Password lama dan scope tidak disalin.
- Risiko dan langkah berikutnya. Akun impor memerlukan reset password, pemetaan scope dan validasi sebelum aktivasi. Belum ada impor tiket historis. Snapshot dan hasil nyata di luar produksi tetap terpisah dari gate NOSSA.
- Rollback. Backup privat `dompis-v3-before-master-f82db63b-a381-4b07-af6e-711e49f28226` mempunyai checksum, bukti restore dan manifest ID terenkripsi. Hapus tepat baris impor dalam urutan terbalik hanya setelah verifikasi dependensi dan persetujuan rollback. Restore backup penuh memerlukan peninjauan perubahan sesudah impor serta ACL dan ownership. Tidak ada rollback yang dijalankan.

## 2026-11-29 WIB — Verify local imported accounts in User Management

- Tindakan dan file. Uji daftar akun hasil impor melalui API lokal. Tandai bukti mapping C0C-03 selesai pada `docs/Phase-0C-Owner-Decision-Packet.md`. Catat jalur scope eksplisit v2 di `docs/Master-Data-Migration.md`.
- Target dan dampak. `dompis_v3` lokal melalui role runtime `dompis_api`. Satu sesi smoke akun demo dibuat dan dicabut saat logout. Nol perubahan status atau scope akun impor.
- Perintah tersanitasi dan hasil. `bun --env-file=.env --env-file=.env.dompis-demo-login`, `createApp().handle` untuk login, `GET /api/admin/users?limit=10`, dan logout. HTTP 200 untuk ketiganya. Sepuluh akun hasil impor pada halaman yang diuji semuanya nonaktif dan global scope false. Cursor halaman berikutnya tersedia. `git diff --check` lulus.
- Keputusan dan risiko. Pengguna impor dapat ditinjau melalui User Management. Kode legacy untuk daftar tiket dan Rekap memakai empat tabel Scope Akses untuk Workzone. Rekonsiliasi scope aktual dan keputusan apakah lokasi profil turut memberi akses masih terpisah.
- Rollback dan langkah berikutnya. Sesi smoke sudah dicabut. Selesaikan audit per-user terhadap target dan pertahankan akun nonaktif hingga scope serta kredensial siap ditinjau.

## 2026-11-29 WIB — Reconcile explicit and profile scope against local dompis_v3

- Tindakan dan file. Bandingkan scope profil dan grant junction snapshot dengan UUID Workzone pada hierarki target aktual. Jalankan helper lokal `/private/tmp/dompis-scope-reconciliation-20261129.cjs`. Perbarui `docs/Master-Data-Migration.md` dan Handover.
- Target dan dampak. Snapshot MySQL 8.0.46 dipulihkan sementara dengan jaringan mati, tmpfs dan reader SELECT-only. PostgreSQL 18.7 `dompis_v3` aktual menggunakan transaksi read-only di Unix socket. Nol row scope atau akun berubah.
- Perintah dan hasil. Restore helper, query projection ID melalui SELECT read-only, dekripsi manifest di memori, perbandingan set maju dan balik per pengguna, serta `git diff --check`. Percobaan awal berhenti karena nama variabel bertabrakan di helper sebelum pemrosesan data. Ulang dengan scope variabel terpisah berhasil. Uji mencocokkan 4.098 pengguna dan 393 Workzone aktif. Scope eksplisit 17.969 pasangan dan gabungan profil plus eksplisit 612.896 pasangan. Keduanya cocok dengan jalur hasil impor, tanpa selisih parent, tambahan, kehilangan, atau Workzone yang terhalang status aktif. Dua junction tidak terselesaikan dan 202 junction duplikat. Nol scope tersimpan dan nol akun impor aktif atau global.
- Keputusan teknis. Sarankan empat tabel Scope Akses sebagai otoritas karena v2 memakainya dalam pembatasan Workzone daftar tiket dan Rekap. Lokasi profil tetap metadata. Permintaan konfirmasi kebijakan sudah disampaikan kepada pemilik. Artefak `scope-review-ae94b636-35e7-4c51-9d66-1bbc58bdb7db.gcm` menyimpan kedua kelompok secara terenkripsi bersama backup.
- Risiko dan langkah berikutnya. Rekonsiliasi ini menguji ekspansi kandidat, sementara grant aktual belum dipasang. Jika kebijakan disetujui, deduplikasi dan terapkan grant eksplisit pada akun nonaktif dengan role serta backup terverifikasi. Jangan aktifkan akun sebelum reset password dan review scope. Kontrak kelengkapan NOSSA masih terbuka.
- Rollback. Container restore dihentikan. Tidak ada write database. Dokumen dan artefak audit dapat dikelola terpisah.

## 2026-11-29 WIB — Confirm hierarchical scope boundaries

- Tindakan dan file. Catat aturan pemilik di ADR-060 dan `docs/Organization-Scope.md`. Perluas fixture regresi `packages/db/src/authorization.test.ts` dengan dua Branch dalam satu Region, dua Service Area dalam satu Branch, dan dua Workzone dalam satu Service Area. Predicate produksi sudah sesuai aturan dan tidak perlu diubah.
- Target dan dampak. PostgreSQL 18.7 sementara `dompis_v3` melalui Unix socket privat. Fixture rollback dan cluster dihentikan. Nol perubahan pada database kerja dan scope akun impor.
- Perintah dan hasil. `bun --no-env-file test packages/db/src/authorization.test.ts apps/api/src/auth.test.ts` lulus dua tes dengan 84 ekspektasi. `bun run typecheck` dan `git diff --check` lulus. Hasil membuktikan scope Region mencakup empat leaf, Branch tiga, Service Area dua, dan Workzone satu. Filter ke Workzone tetangga tetap nol.
- Keputusan teknis. Superadmin menetapkan akses per node. Filter pengguna mempersempit cakupan. Grant parent mengikuti rantai aktif, tidak mencakup cabang saudara di luar parent terpilih. Beberapa grant sah digabung tanpa duplikasi. Area struktural dan kebijakan global dipertahankan.
- Risiko dan langkah berikutnya. Konfirmasi hierarki tidak menentukan apakah wilayah profil legacy ikut menghasilkan grant. Scope impor belum ditulis dan aktivasi tetap menunggu review.
- Rollback. Revert fixture dan dokumen. Seluruh data fixture otomatis rollback.

## 2026-11-29 WIB — Phase 0C catalog transfer rehearsal and offset coverage example

- Tindakan dan file. Coba transfer `source_vlookup` pada PostgreSQL terisolasi, jalankan resolver terhadap seluruh katalog, dan periksa tabel lokal. Tambah contoh offset drift di `docs/Data-Contract.md`. Perbarui `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Implementation-Plan.md` dan Handover.
- Target dan dampak. Snapshot MySQL 8.0.46 terdaftar dipulihkan tanpa jaringan, reader SELECT-only. PostgreSQL 18.7 sementara `dompis_vlookup_rehearsal` diuji dengan 135 row. Rollback menyisakan nol. PostgreSQL lokal `dompis_v3` diperiksa read-only dan tabel katalog berisi nol row. Nol perubahan bisnis atau scope.
- Perintah dan hasil. Helper restore, `SELECT JSON_OBJECT(...)`, migrator Bun, insert berparameter `jsonb_to_recordset`, perbandingan berurutan semua delapan nilai, dan SHA-256 atas hasil. Resolver berhasil memuat 135 key channel, 20 key customer type dan 40 key service type dengan nol konflik. Semua ID staging versi 7 dan nilai sumber cocok tepat sesudah round trip. Simulasi Bun atas dua page offset mengembalikan jumlah 2 dan 1, nol duplikat dan satu row terlewat setelah satu row lain keluar dari window. `git diff --check` lulus.
- Keputusan teknis. Katalog siap untuk transfer terkontrol. Validasi resolver katalog tidak membuktikan classifier lengkap dan precedence override. Halaman pendek dan tidak ada duplikasi tidak cukup untuk menandai coverage upstream lengkap.
- Risiko dan langkah berikutnya. Katalog belum diisi di database kerja. Keputusan pemilihan scope legacy dan bukti kelengkapan NOSSA masih terbuka.
- Rollback. Transaksi katalog sudah rollback. Kedua lingkungan sementara dihentikan. Dokumen dapat dikembalikan tanpa pemulihan data.

## 2026-11-29 WIB — Verify NOSSA offset scan guard

- Tindakan dan file. Tambah `packages/contracts/src/nossa-window-scan.ts` dan fixture `nossa-window-scan.test.ts`. Perbarui `docs/Sync-Engine.md` dan Handover.
- Target dan dampak. PostgreSQL 18.7 sementara dengan Unix socket privat untuk regresi. Fixture halaman NOSSA sintetis. Nol request NOSSA, checkpoint atau data bisnis berubah dalam uji ini.
- Perintah dan hasil. `bun --no-env-file test` lulus 55 tes dengan 354 pemeriksaan. Typecheck dan `git diff --check` lulus. Halaman ganda, metadata/offset tidak cocok, dan halaman setelah akhir teramati ditolak. Halaman penuh di offset 5000 meminta split. Kasus halaman terakhir pendek tanpa duplikat masih bisa melewatkan tiket dan lulus sebagai akhir teramati saja.
- Keputusan teknis. Pemeriksa memisahkan pengamatan akhir dari bukti cakupan. Hasilnya tidak dapat memajukan checkpoint. Worker belum menggunakan helper.
- Risiko dan langkah berikutnya. Masih perlu bukti dari provider untuk kelengkapan pada data yang berubah dan penanganan jendela padat pada detik yang sama.
- Rollback. Helper, tes dan dokumentasi dapat dibalik. Cluster sementara dihentikan.

## 2026-11-29 WIB — Approved source_vlookup import into local dompis_v3

- Tindakan dan file. Verifikasi keberadaan tabel dan impor katalog dari snapshot terdaftar atas permintaan pemilik. Catat scope pada `docs/Database-Access.md`, hasil pada `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, serta Handover. Skrip operator lokal berada di `/private/tmp/dompis-transfer-vlookup-20261129.cjs` dan `/private/tmp/dompis-apply-vlookup-20261129.ts`.
- Target dan dampak. MySQL 8.0.46 restore networkless dengan reader SELECT-only. PostgreSQL 18.7 `dompis_v3` lokal port 5432 via Unix socket. Tabel `public.source_vlookup` ada dan awalnya kosong. Commit menambah 135 row katalog dan satu audit migrasi. Nol update tiket, akun atau scope.
- Perintah tersanitasi dan hasil. `psql -X` read-only untuk preflight, helper restore, SELECT JSON dari katalog, Bun SQL insert berparameter dengan role transaksi terbatas, dan checksum SHA-256 pada delapan nilai sumber. Seluruh 135 cocok dengan checksum rehearsal sebelum dan sesudah commit. Replay menghasilkan nol insert dan checksum yang sama. ID target UUIDv7. `git diff --check` lulus.
- Keputusan teknis. Pertahankan label sumber di katalog dan jalankan normalisasi pada resolver. Role transaksi tidak memiliki akses write tiket atau read payload arsip, dan dilepas sebelum commit. Buka pgAdmin pada server lokal port 5432 dengan akun admin `root`, refresh `dompis_v3 → Schemas → public → Tables`.
- Risiko dan langkah berikutnya. Integrasi classifier dengan sumber, kebijakan scope legacy, dan bukti kelengkapan NOSSA masih terbuka. Pengisian katalog tidak mengubah klasifikasi tiket yang sudah ada.
- Rollback. Baseline katalog kosong dan transaksi menulis audit serta checksum. Jika rollback disetujui, pastikan checksum katalog masih persis sama dan tidak ada penggunaan berikutnya sebelum membalik isi katalog; pertahankan rekam audit. Sumber MySQL tidak berubah.

## 2026-11-29 WIB — Phase 0C classification candidates with the migrated catalog

- Tindakan dan file. Tambah kandidat classifier `packages/contracts/src/ticket-type-candidate.ts` dan tesnya. Catat urutan dan batas kandidat pada `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`. Jalur legacy dibaca sebagai acuan bisnis.
- Target dan dampak. SELECT read-only atas `dompis_v3.source_vlookup` melalui Unix socket. Data sintetis digunakan sebagai input tiket. Nol tiket, akun atau mapping berubah.
- Perintah tersanitasi dan hasil. `bun --no-env-file test packages/contracts/src` lulus 40 tes dengan 155 pemeriksaan. Typecheck dan `git diff --check` lulus. Probe Bun SQL terhadap katalog lokal menguji 135 channel, 20 customer type dan tiga override kasus serta menghasilkan nilai yang diharapkan.
- Keputusan teknis. Uji prioritas konten/nontechnical, SITE/TSEL, DWS, GAMAS, PREMAN, InfraCare, non-numbering, billing dan B2C Unspec sebelum lookup. Gunakan batas kata eksplisit pada marker yang diuji. Konflik path B2B dan tier DATIN yang tidak terbukti ditandai untuk review. Jangan mengisi fallback Reg atau K3 diam-diam.
- Risiko dan langkah berikutnya. Kandidat belum dipakai worker atau importer. Perlu membandingkan hasil kandidat dengan snapshot penuh dan review selisih sebelum publikasi. Keputusan scope legacy dan bukti kelengkapan NOSSA masih terbuka. Pemilik diminta mengonfirmasi penggunaan scope eksplisit dengan contoh sederhana.
- Rollback. Revert kandidat, fixture, dan dokumen. Tidak ada perubahan database untuk dipulihkan.
## 2026-11-29 WIB — Owner clarification: v3 Workzone-only scope

- Phase: Phase 0C / scope policy clarification.
- Tindakan dan file: perbarui `docs/Organization-Scope.md`, `docs/Master-Data-Migration.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Decision-Log.md`, dan Handover ini. Koreksi rekomendasi lama yang menyarankan menyalin grant v2.
- Keputusan: Superadmin memberi grant v3 pada level yang memang dipilih. Grant Workzone hanya memberi akses tepat ke Workzone itu; Region, Branch, atau Service Area induk tidak perlu diberi grant. Parent yang terlihat pada picker untuk menavigasi ke Workzone bukan grant kecuali ditambahkan eksplisit. Jangan migrasikan otomatis kolom profil atau empat tabel scope v2 ke `user_scopes`; user impor tetap nonaktif tanpa scope sampai Superadmin menetapkan scope v3.
- Target/database: tidak ada koneksi database dan tidak ada query atau perubahan data.
- Hasil aktual: inspeksi `ticketAccessPredicate` menunjukkan grant Workzone dicocokkan ke ID Workzone yang sama; grant parent diekspansi hanya melalui FK hierarchy. Inspeksi User Management menunjukkan payload menyimpan level grant yang dipilih, bukan setiap level induk. Tidak ada perubahan kode.
- Risiko/blocker: picker tetap meminta pilihan parent sebagai konteks navigasi sampai level Workzone; dokumentasi menegaskan bahwa pilihan navigasi itu tidak menjadi grant. Jika pemilik menginginkan pencarian Workzone tanpa menelusuri parent, itu perubahan UX terpisah dan belum diminta. Scope legacy belum diimpor.
- Rollback: revert wording ADR-061 dan dokumentasi terkait. Tidak diperlukan rollback database.
- Langkah berikutnya: lanjutkan Phase 0C dari classifier parity dan kontrak kelengkapan NOSSA; jangan menerapkan grant v2 otomatis.
## 2026-11-29 WIB — Direct Workzone search for User Management scope

- Phase: Phase 0C scope contract / User Management UX.
- Tindakan dan file: ubah `apps/api/src/users.ts` agar endpoint scope-options menerima pencarian Workzone global tanpa parent; ubah `apps/web/src/routes/admin/users/+page.svelte` untuk mencari dan memilih Workzone langsung; dokumentasikan kontrak pada `docs/Organization-Scope.md` dan ADR-062 di `docs/Decision-Log.md`; append Handover.
- Alasan teknis: pemilik menghendaki grant Workzone dapat diberikan tanpa memilih Region, Branch, atau Service Area. Filter parent tidak lagi dibutuhkan untuk menemukan leaf, dan pilihan parent tidak pernah disimpan sebagai grant.
- Target/database: tidak ada koneksi atau perubahan database. Tidak ada SQL data dijalankan.
- Perintah dan hasil aktual: `bun run typecheck` lulus: Svelte check 0 error/0 warning, API TypeScript lulus, worker TypeScript lulus. `git diff --check` lulus. Tidak menjalankan test integrasi atau browser QA.
- Dampak implementasi: pencarian prefix kode/nama Workzone tanpa parent, tidak peka kapitalisasi; hanya hierarki aktif; hasil maksimal 50 per halaman berdasarkan keyset UUID dengan satu baris lookahead; pilihan menampilkan jalur kode Area/Region/Branch/Service Area untuk membedakan hasil; tombol muat berikutnya memakai cursor; request global tanpa query ditolak. API tetap memerlukan permission `organization.read` dan global scope seperti sebelumnya. Tidak ada index atau dependency baru.
- Risiko/blocker: pencarian prefix dapat memindai tabel Workzone kecil sebelum `LIMIT`; master saat ini hanya ratusan Workzone, jadi belum ada alasan bukti untuk index baru. Query plan perlu diukur ulang bila master membesar. Belum ada browser atau route integration test.
- Rollback: kembalikan route scope-options dan picker ke mode parent-navigated, lalu revert ADR-062 dan keterangan Organization-Scope. Tidak ada rollback database.
- Langkah selanjutnya: lanjutkan Phase 0C dengan parity classifier terhadap snapshot dan kontrak kelengkapan scan NOSSA.
## 2026-11-30 WIB — Full-snapshot classifier parity, first pass

- Phase: Phase 0C classifier/source-vlookup parity.
- Tindakan dan file: audit baca-saja seluruh snapshot terdaftar dengan evaluator sementara yang dihasilkan dari source legacy read-only; stream ke kandidat v3 `ticket-type-candidate.ts`. Tambah hasil agregat pertama pada `docs/Phase-0C-Legacy-Classification-TTR-Reference.md` dan Handover. Runner, consumer, evaluator, dan fixture sintetis berada di `/private/tmp/dompis-classification-parity-run-20261129.cjs`, `/private/tmp/dompis-classification-parity-consumer-20261129.ts`, `/private/tmp/dompis-legacy-classifier-reference-20261129.ts`, dan fixture privat.
- Target/dampak: snapshot MySQL 8.0.46 terdaftar, dipulihkan networkless ke container tmpfs; role `snapshot_reader` hanya SELECT pada 12 tabel. Tidak ada koneksi atau write ke MySQL sumber, PostgreSQL `dompis_v3`, ticket, atau katalog mapping. Snapshot tetap tidak berubah; output audit hanya agregat privat mode 0600.
- Perintah tersanitasi: runner Node memanggil verifier restore terdaftar; `docker exec` dengan SELECT JSON yang hanya memproyeksikan fakta classifier dan dua label tersimpan; stdout reader dialirkan ke consumer Bun. Konsumen hanya mengeluarkan jumlah aggregate. `node --check` lulus. Fixture sintetis consumer menghasilkan 3 baris dengan 2 kandidat cocok ke evaluator legacy, 1 unsupported route, dan tanpa data mentah di output. `git diff --check` belum dijalankan sesudah pembaruan dokumentasi ini.
- Hasil aktual: accounting tepat 1.108.814 baris. Pasangan kandidat sama dengan stored 835.128; evaluator legacy sama dengan stored 974.268; kandidat dan evaluator legacy sama 877.335 dan berbeda 231.479. Kandidat mengeluarkan reason catalog miss pada 157.651, unsupported route pada 54.059, dan DATIN tier unverified pada 7.514. Audit ini tidak mengubah tiket atau mapping.
- Keputusan/risiko: angka memakai exact pasangan label setelah trim+uppercase, pada snapshot khusus ini; bukan target permanen dan bukan pembuktian bahwa classifier sekarang merekonstruksi semua edit historis. `ticket_raw_bridge_ext.c_description_serviceid` tidak termasuk snapshot, maka evaluator legacy menerima NULL dan memakai fallback K3 yang ada di source. Angka tier DATIN tidak menetapkan tier historis. Kandidat sengaja membiarkan beberapa fallback tidak terselesaikan; pecah selisih per-field dan per-alasan sebelum memutuskan kode.
- Kendala: percobaan pemantauan proses lewat `ps` diblokir sandbox dan tidak mengubah state; proses selesai normal.
- Rollback: perubahan dokumen dapat direvert; snapshot audit privat dapat dihapus terpisah jika kebijakan retensi mengizinkan. Tidak ada rollback database/data.
- Langkah berikutnya: jalankan pass agregat yang memisahkan fallback UNKNOWN/REG, field sumber yang hilang, perubahan label Reseller→Indibiz, tier DATIN yang tidak tersedia, dan override. Perbaiki metrik audit yang belum mengukur penggantian label legacy dengan benar. Jangan mengubah classifier atau historis ticket sebelum kategori dan kontrak input terverifikasi.
## 2026-11-30 WIB — Full-snapshot classifier parity, mismatch decomposition

- Phase: Phase 0C classifier/source-vlookup parity.
- Tindakan dan file: rerun stream-only classifier audit with aggregate decomposition; update `docs/Phase-0C-Legacy-Classification-TTR-Reference.md` and append Handover. No production code, migration, or ticket record changed.
- Target/dampak: same registered MySQL snapshot ID as prior entry, restored to networkless MySQL 8.0.46 tmpfs. SELECT-only reader. No source or PostgreSQL target writes.
- Perintah/hasil aktual: synthetic fixture for missing B2C customer type, catalog miss, missing segment, and Reseller rename passed with 6 rows; output contained only aggregate counts. Full snapshot returned 1,108,814 rows: totals from first pass reproduced exactly. Candidate/legacy differences: type 1 only 1,237; type 2 only 105,475; both 124,767. Directional categories: legacy `UNKNOWN` fallback while candidate unresolved 109,843; B2C legacy `REG` fallback for type 2 86,944; approved Reseller→Indibiz difference 11,078; DATIN tier source unavailable 7,514; missing-source K3-only evaluator difference 4,933. These categories overlap except for the individual label-only subset; do not sum as a partition. No raw values emitted. `git diff --check` remains to be run after final docs update.
- Keputusan teknis: the historical output comparison must not reclassify stored rows. Unavailable `c_description_serviceid` remains an explicit gap, not a K3 assignment decision. Initial rule-family breakdown was found to classify some B2C rows as B2B route families because of audit aggregation order; that breakdown is withheld until corrected and rerun.
- Risiko/blocker: exact-pair counts describe only the registered snapshot and current catalog. Historical stored fields may contain manual or older outputs. Classification contract still needs correct rule-family delta and a source mapping for live NOSSA `C_DESCRIPTION_SERVICEID` (if it is present under the exact normalized field alias); no source call or extra live DB query was made.
- Rollback: documentation-only revert; no database rollback.
- Langkah berikutnya: correct audit family categorization to mirror the candidate's actual B2C short-circuit, rerun streaming aggregate, then decide whether candidate fallback behavior should be aligned to verified legacy behavior. Keep historical rows unchanged.

## 2026-11-30 WIB — Full-snapshot classifier parity, corrected family aggregation

- Phase: Phase 0C — legacy discovery and classifier contract validation.
- Tindakan dan file: rerun the read-only, aggregate-only audit after correcting family grouping to follow the candidate's B2C-before-B2B route. Updated `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`; appended this handover. No application or database schema code changed.
- Target/dampak: registered snapshot `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7`, restored networkless to MySQL 8.0.46 tmpfs and read with SELECT-only account. No source MySQL or PostgreSQL `dompis_v3` writes; no live NOSSA requests. No raw rows, identifiers, catalog values, or credentials emitted.
- Perintah tersanitasi dan hasil aktual: reran the snapshot stream runner and Bun aggregate consumer in `/private/tmp`; all 1,108,814 ticket rows accounted for and candidate/legacy mismatch total remained 231,479. Corrected exclusive families: B2C NULL/UNKNOWN fallbacks 70,058; B2C missing type-2 REG fallback 86,944; approved Reseller→Indibiz 11,078; unsupported source NULL→UNKNOWN 18,052; missing service number NULL→UNKNOWN 3,131; unchanged DATIN family 7,491; missing segment NULL→UNKNOWN 17,953; missing segment NULL→SQM family 14,921; B2B NULL→UNKNOWN 649; GAMAS family 1,150; TSEL family 27; remaining DATIN/other family cases 23; two additional missing-segment differences 2. Sum equals 231,479. A six-row synthetic consumer fixture also passed and emitted aggregate counts only. `git diff --check` is pending after this documentation update.
- Keputusan teknis: document historical fallback and mismatch evidence without reclassifying stored tickets. The broad GAMAS/TSEL family counts need marker-level explanation; do not widen matching from family totals alone. Historical DATIN tier remains unknown because `c_description_serviceid` is absent from the registered ticket snapshot. Preserve the already approved `RESELLER`→`INDIBIZ` output normalization.
- Risiko/kendala: snapshot parity does not prove every stored result came from the current legacy classifier version. The 12-table snapshot cannot establish DATIN tier parity. User-provided NOSSA sample includes `C_DESCRIPTION_SERVICEID`, but the live endpoint-call budget is exhausted, so its exact ongoing contract was not re-probed.
- Rollback: revert only the appended documentation if the aggregate is later corrected; no database rollback is needed.
- Langkah selanjutnya: inspect legacy GAMAS/TSEL marker predicates and candidate boundary tests, then perform an aggregate-only marker attribution pass if it distinguishes accidental substring matches from intended signals. Decide implementation parity only from verified rule behavior and keep historical rows unchanged.

## 2026-11-30 WIB — GAMAS/TSEL exact-label marker attribution

- Phase: Phase 0C — legacy discovery and classifier contract validation.
- Tindakan dan file: ran another read-only aggregate pass with exact, allowlisted classification outputs for mismatching GAMAS/TSEL rows; updated `docs/Phase-0C-Legacy-Classification-TTR-Reference.md` and appended this entry. Scratch consumer under `/private/tmp` emitted no ticket summary or identifier.
- Target/dampak: same registered 12-table snapshot, networkless MySQL 8.0.46 tmpfs, SELECT-only reader; no MySQL source or PostgreSQL target changes and no NOSSA requests.
- Perintah tersanitasi/hasil aktual: reran the snapshot streaming verifier and consumer. All 1,108,814 rows accounted for; candidate/legacy difference remained 231,479. GAMAS exact outputs: 1,016 candidate `GAMAS` vs legacy `GAMAS GPON` with GPON marker; 76 candidate `GAMAS DISTRIBUSI` vs legacy `GAMAS GPON` with GPON+DISTRIBUSI; 46 candidate `GAMAS ODP` vs legacy `GAMAS GPON` with GPON+ODP; 12 candidate `GAMAS DISTRIBUSI` vs legacy `GAMAS GPON` with all three markers. TSEL: 18 candidate `TSEL` vs legacy `TSEL LOW`, 8 candidate `TSEL MINOR` vs legacy `TSEL LOW`, 1 candidate `TSEL MAJOR` vs legacy `TSEL LOW`. Aggregates only; no raw facts. Snapshot execution completed successfully.
- Keputusan teknis: legacy GAMAS precedence is GPON before DISTRIBUSI/ODP; candidate boundary matching also misses 1,016 legacy GPON substring matches. TSEL mismatch arises where legacy flexible substring finds LOW but candidate's token boundary does not. Do not change candidate until signal intent is determined; historical rows remain untouched.
- Risiko/keputusan dibutuhkan: the TSEL aggregate cannot distinguish intended LOW severity from accidental substring text (for example, LOW inside another word). Owner must choose whether ongoing classification should reproduce v2 substring behavior or correct incidental substring matching while accepting this parity delta. This is a narrowly scoped classifier business decision, not a migration decision.
- Rollback: documentation-only revert; no database rollback.
- Langkah selanjutnya: validate the LOW substring behavior with an owner-approved sanitized example or decision, then continue Phase 0C against outstanding API completeness, TTR field sourcing, and migration/retention contracts. `git diff --check` passed after these edits; no commit until the phase quality gate is complete.

## 2026-11-30 WIB — Owner decision: preserve v2 TSEL LOW matching

- Phase: Phase 0C — legacy discovery and classifier contract validation.
- Tindakan dan file: owner selected v2 behavior. Updated `packages/contracts/src/ticket-type-candidate.ts` to normalize away separators and match TSEL severity by substring in legacy priority order; updated the existing `SLOW` expectation in `packages/contracts/src/ticket-type-candidate.test.ts`; corrected TSEL parity notes in `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`; recorded ADR-063 in `docs/Decision-Log.md`; appended this handover.
- Database target/dampak: none. No MySQL or PostgreSQL query/write, no NOSSA call, and no ticket reclassification.
- Hasil pengujian aktual: automated tests, typecheck, and sync integration were not run in this action. The existing fixture expectation was edited but not executed. `git diff --check` pending after the documentation edits.
- Keputusan teknis: apply the owner's decision only to TSEL severity: case-insensitive, separator-insensitive substring matching with v2 priority CRITICAL, LOW, MAJOR, MINOR, PREMIUM SITE. `SLOW` now intentionally matches LOW. Do not generalize to GAMAS without a separate evidence review.
- Risiko: a changed-only synchronization may update ongoing tickets' classification when it processes current source facts under this rule. Historical rows remain untouched unless a separately reviewed reclassification plan is approved. GAMAS parity remains unresolved.
- Rollback: revert ADR-063, candidate marker helper/change, and the prior fixture expectation. No database rollback.
- Langkah selanjutnya: run targeted classifier verification at the next permitted verification step; continue Phase 0C source/API completeness, TTR sourcing and migration/retention evidence. `git diff --check` passed. No commit until phase exit.

## 2026-11-30 WIB — Reconcile NOSSA reopen gate with v2 update audit

- Phase: Phase 0C — legacy discovery and source-contract validation.
- Tindakan dan file: reviewed existing read-only update-path evidence in `docs/Technical-Debt-Audit.md` against the Phase 0C checklist. Updated `docs/Phase-0C-Contract-Access-Discovery.md` and `docs/Execution-Readiness.md` so the owner's already-decided same-incident reopen rule is not requested again; kept upstream completeness guarantees as open gates.
- Database/endpoint target: none. No database query or write, no endpoint call, no source-code mutation in `dompis_v2`.
- Hasil aktual: static v2 source records `Last_Update_Ticket` → `date_modified` as the source update clock, with `Status_Date` stored separately. In revision mode, changed payloads with equal or missing update clocks are ambiguous/quarantined; older changed payloads are stale. The non-revision branch has different behavior. Active deployment mode and upstream ordering/completeness guarantees remain unknown. `git diff --check` passed after these documentation changes.
- Keputusan teknis: retain the owner's reopen rule and lifecycle vocabulary; treat v2 implementation as historical consumer evidence, not a rule to copy. Do not equate `Status_Date` with source revision ordering.
- Risiko/blocker: provider behavior across the two resources, ties, concurrent pagination, and window completion at offset limits cannot be proven by source-code inspection or the supplied one-way open→closed pair. No additional live GET budget was used.
- Rollback: revert these two documentation edits; no database or application rollback.
- Langkah selanjutnya: perform `git diff --check`; continue snapshot-backed field transform/archive evidence and target-role checks. Phase 0C remains open.

## 2026-11-30 WIB — Recheck local PostgreSQL migration-role readiness

- Phase: Phase 0C — safe migration rehearsal readiness.
- Tindakan dan file: ran bounded read-only PostgreSQL metadata queries against registered local `dompis_v3`. Updated `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Execution-Readiness.md`, and appended this entry.
- Target/dampak: PostgreSQL 18.7 Homebrew, Unix socket (`inet_server_addr/port` NULL), database `dompis_v3`, session role `pakbreng`. Metadata only; no business rows, writes, DDL, grants, or credential output.
- SQL tersanitasi/hasil aktual: queried current database/server identity, selected role attributes, Drizzle migration row count, and existence of `source_vlookup` and `ticket_legacy_archive`. Result: six migration entries; both tables exist; `dompis_api` has LOGIN and is not superuser; `dompis_worker`, `dompis_archive_writer`, `dompis_backup_operator` are NOLOGIN and non-superuser. No `dompis_migrate` role exists in the checked role set. Current `pakbreng` session is a superuser. `git diff --check` pending after documentation changes.
- Keputusan teknis: local schema foundation and API login are present, but that does not establish an ETL role. Keep the PostgreSQL superuser out of migration runtime and leave historical ETL blocked until a dedicated grant set is verified.
- Risiko/blocker: local target is persistent, not disposable. The owner capture remains backed by a registered 12-table snapshot and isolated reader, but no historical ETL has run. API migration steps need a dedicated role and separate isolated rehearsal.
- Rollback: revert documentation only; no database rollback required.
- Langkah selanjutnya: inspect final migration-writer grant requirements against actual importer/checkpoint operations, then prepare an isolated rehearsal plan and continue the 84-field transform/archive review. `git diff --check` passed. Phase 0C remains open.

## 2026-11-30 WIB — Verify archive field inventory and effective role grants

- Phase: Phase 0C — historical field integrity and protected archive (C0C-05).
- Tindakan dan file: counted the concrete archive field registry (84 entries), reviewed the existing isolated 1,087-row source serialization evidence, and ran the repository's read-only archive privilege preflight against local `dompis_v3`. Updated `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Execution-Readiness.md`, `docs/Security.md`, `docs/Database-Access.md`, and appended this entry.
- Database target: PostgreSQL 18.7 Homebrew, local Unix socket, `dompis_v3`. Query ran in `BEGIN READ ONLY` with a 3-second statement timeout and ended with `ROLLBACK`; no DDL/DML or business rows.
- SQL/hasil aktual: `psql -X -d dompis_v3 -f scripts/audit-archive-access.sql`. Target guard passed; `source_vlookup` and scope marker exist. `dompis_api`/worker cannot SELECT or INSERT `legacy_payload`; archive writer can INSERT but not SELECT; backup operator can SELECT but not INSERT. Writer/recovery roles are NOLOGIN. `root` LOGIN has both payload SELECT and INSERT; `pakbreng` is SUPERUSER. Static count found exactly 84 archive field definitions. Existing isolated source probe serialized 1,087 snapshot rows, including 64 rows with microsecond timestamp values; that was a sample, not full row reconciliation. No secrets or payload values were emitted.
- Keputusan teknis: distinguish proven field enumeration/serialization and PostgreSQL ACL isolation from complete source-to-target transforms, full ticket accounting, and at-rest encryption. Verified encrypted backup is not evidence that the live PostgreSQL JSONB payload is encrypted at rest.
- Risiko/blocker: operator roles have no login and no proven operational recovery path. `root` retains direct payload access; API runtime uses `dompis_api`, but administrative credentials must stay out of runtime. Encryption/control of the live data volume is unverified. C0C-05 remains open.
- Rollback: documentation-only rollback; SQL transaction rolled back and changed no database state.
- Langkah selanjutnya: confirm storage-encryption evidence for the persistent local PostgreSQL volume using approved local metadata, then continue the exact 84-field typed-transform and full archive-accounting review. Keep operator roles NOLOGIN until their credentials and recovery controls are safely registered. No app archive reader or ETL is enabled.

## 2026-11-30 WIB — Confirm live PostgreSQL volume is not encrypted

- Phase: Phase 0C — historical field integrity and protection (C0C-05).
- Tindakan dan file: checked the local PostgreSQL data path mount and APFS volume encryption metadata read-only; checked archive row count only. Updated `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Execution-Readiness.md`, `docs/Security.md`, `docs/Database-Access.md`, and appended this entry.
- Target/dampak: local macOS persistent PostgreSQL development target `dompis_v3`; no database writes, no schema changes, no payload read, no endpoint call.
- Perintah tersanitasi/hasil aktual: `df -h /opt/homebrew/var/postgresql@18`; `diskutil info /System/Volumes/Data`; `psql -X -d dompis_v3 -c "SELECT count(*) FROM ticket_legacy_archive"`. The data path is on APFS Data; `FileVault: No`. Archive row count: 0. `diskutil info /System/Volumes/Data` required the approved escalated read-only call because the sandbox could not access DiskManagement. No device/volume UUID or identifier is retained here.
- Keputusan teknis: the persistent local PostgreSQL database does not currently have verified at-rest encryption; encrypted backup artifacts do not protect live table storage. Continue blocking sensitive history import to this target until disk encryption is enabled or a separately reviewed field-level encryption approach is approved and implemented.
- Risiko/blocker: archive roles deny API access, but `root` has direct archive payload SELECT/INSERT and `pakbreng` is SUPERUSER. The table is empty, so this is a pre-import control gap rather than an observed legacy data exposure. FileVault enablement is an OS-level action with system-wide effects; no setting was changed.
- Rollback: none; read-only checks only. Documentation can be reverted if evidence is superseded.
- Langkah selanjutnya: resolve local storage protection before any sensitive archive write; continue static mapping/typed-transform review and no-data fixture design. `git diff --check` passed after documentation updates.

## 2026-11-30 WIB — C0C-05 archive protection decision gate identified

- Phase: Phase 0C — historical field integrity and protection (C0C-05).
- Tindakan dan file: reconciled the 84-field encoder, sampled serialization evidence, effective PostgreSQL grants and local APFS encryption status. Updated `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Execution-Readiness.md`, `docs/Security.md`, `docs/Database-Access.md`, and this handover.
- Target/dampak: static repository inventory and registered local PostgreSQL 18.7 `dompis_v3`; local OS volume metadata only. Archive table row count is zero. No historical data was inserted or read; no schema/role setting was changed.
- Hasil aktual: 84 archive field definitions; previously recorded isolated source serialization sample was 1,087 rows, including 64 rows with microseconds. Effective grants isolate API/worker from payload; archive-writer INSERT-only and backup-operator SELECT-only, both NOLOGIN; `root` can SELECT/INSERT and `pakbreng` is SUPERUSER. PostgreSQL's APFS Data volume has FileVault off. `git diff --check` passed.
- Keputusan teknis: do not insert sensitive historical payload until the storage-protection requirement is met. Existing encrypted snapshots/backups remain distinct from live database at-rest protection. Archive retention remains indefinite by owner decision.
- Risiko/keputusan yang dibutuhkan: choose an approved live-storage control before archive ETL: enable FileVault for the local Data volume (system-wide OS change), or approve a field-level encrypted archive design with a separate key lifecycle and restore procedure. No option was enacted. Archive is currently empty, so no observed archive exposure.
- Rollback: no database rollback; all database/OS checks were read-only. Documentation can be updated when the owner selects the control.
- Langkah selanjutnya: await the archive at-rest control choice while continuing independent source-transform and NOSSA contract discovery. Do not run sensitive archive ETL before that choice and implementation. Phase 0C remains open.

## 2026-11-30 WIB — Separate archive serialization from ticket transform readiness

- Phase: Phase 0C — C0C-05 historical field integrity and transform discovery.
- Tindakan dan file: statically traced `legacyTicketArchiveFields`, `encodeLegacyTicketArchive`, `transformLegacyTicketCore`, and all repository call sites. Confirmed the archive registry has 84 entries and found no ETL/importer composing the archive encoder with the core transform. Updated `docs/Legacy-Field-Mapping.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Execution-Readiness.md`, and appended this entry.
- Database/endpoint target: none. No SQL, data access, live endpoint call, test suite, typecheck, or source-code change.
- Hasil aktual: `transformLegacyTicketCore` emits nine outputs: incident, status, lifecycle, reported_at, resolved_at, closed_at, source_workzone, workzone_id, and quality_flags. It relies on caller-supplied normalized source facts and a Workzone lookup Map; it performs no query or write. The 84-key encoder validates/archive-serializes values but does not perform eligibility, classification, typed mapping, or checkpointing. `git diff --check` pending after documentation changes.
- Keputusan teknis: do not describe the 1,087-row serialization sample as ticket migration acceptance. Bucket/KPI, source_vlookup types, remaining typed fields, eligibility and exact total reconciliation remain separate, unimplemented transforms. Keep the complete source archive as original-value evidence.
- Risiko/blocker: Phase 0C/3A still need a complete importer and typed transform contract. Sensitive archive writes also remain blocked pending at-rest protection because FileVault is disabled on the local PostgreSQL data volume; archive table is currently empty.
- Rollback: documentation-only revert; no DB or runtime rollback.
- Langkah selanjutnya: complete the source-field disposition audit and prepare an import coverage matrix; continue upstream API completeness and migration-role review. `git diff --check` passed. Do not start ETL or add app archive readers.

## 2026-11-30 WIB — Measure full-snapshot bucket candidate using source_vlookup

- Phase: Phase 0C — C0C-02 Semesta/report contract and historical bucket delta.
- Tindakan dan file: completed a read-only aggregate pass over the registered 12-table snapshot, deriving candidate ticket types from the 135-row `source_vlookup` catalog and applying the shared operational bucket rule. Recorded the candidate and its limitations in `docs/Phase-0C-Bucket-Golden-Fixture.md`; updated `docs/Phase-0C-Contract-Access-Discovery.md` and `docs/Execution-Readiness.md`; appended this handover.
- Database target: registered encrypted MySQL snapshot restored to isolated, networkless MySQL 8.0.46. SELECT-only snapshot reader. No connection to source MySQL, PostgreSQL, or live NOSSA; no business data writes.
- Perintah tersanitasi: isolated snapshot runner streamed allowlisted ticket and lookup columns; aggregate consumer emitted only normalized bucket labels and counts. A synthetic six-row aggregate-consumer exercise completed. Private aggregate artifact remains beside the registered snapshot and contains no identifiers or raw text.
- Hasil aktual: 1,108,814 ticket rows and 135 lookup rows processed. Current v3 `source_vlookup` candidate totals: unknown 650,525; `sqm_update` 1,212; `kpi_proactive` 80,897; `non_kpi_unspec` 29,897; `non_technical` 104,066; obsolete 72,703; `kpi_customer` 169,514. There are 402,690 differences from stored legacy buckets. The candidate ticket-type resolver separately differs from legacy evaluation on 231,452 rows, so this is a provisional combined delta, not an accepted historical reclassification. No records changed. `git diff --check` passed after documentation updates; no test suite, typecheck, build, or application code was run.
- Keputusan teknis: keep the earlier stored-type1 comparison (349,607 changes) as a distinct baseline. Neither comparison authorizes publishing final report counts or updating stored historical bucket membership. Preserve stored legacy bucket values in archive and resolve ticket-type parity/fallbacks before scoped report reconciliation.
- Risiko/kendala: provisional candidate differences include unresolved legacy fallbacks and source classification discrepancies. First scratch passes failed before producing a complete profile due to variable collision and bucket label normalization; the corrected full pass completed. No customer identifiers/raw values were retained in repository documentation.
- Rollback: documentation-only rollback; all snapshot access was read-only and isolated; scratch runner/artifact are outside the repository. No data rollback required.
- Langkah selanjutnya: review ticket-type candidate mismatches and fallback evidence, then compare bucket membership against identical report scope predicates. Continue remaining Phase 0C gates: upstream NOSSA completeness evidence, full typed migration transform and archive protection, and least-privilege migration rehearsal. Phase 0C remains open.

## 2026-11-30 WIB — Reconcile Workzone scope documentation with direct search decision

- Phase: Phase 0C — organization scope contract consistency.
- Tindakan dan file: reviewed the latest owner decision and ADR-062 against the scope picker and authorization implementation. Corrected the stale structural-Area picker note in `docs/Organization-Scope.md`; appended this handover.
- Target: repository documentation and static application source only. No database, NOSSA endpoint, or legacy project access.
- Hasil aktual: direct Workzone search remains available without Area/Region/Branch/Service Area selection; the Workzone grant stores only its selected Workzone ID. Ancestor selections remain navigation context for other grant levels. The old structural-Area paragraph had implied all levels needed parent navigation; it now points to the direct Workzone behavior. No runtime behavior changed. `git diff --check` passed; no tests, typecheck, or build run.
- Keputusan teknis: follow the explicit v3 owner clarification and ADR-062 for direct Workzone grants; “follow v2” does not override the more specific instruction that a leaf-only Workzone grant needs no ancestor selection. Legacy v2 scopes remain audit evidence and are not auto-imported, per ADR-061.
- Risiko/kendala: no mismatch was found in the direct Workzone picker/API path during this static review. End-to-end revalidation is not part of this documentation-only correction.
- Rollback: revert the single documentation line; no application or data rollback.
- Langkah selanjutnya: continue Phase 0C exit gates, especially ticket-type fallback reconciliation, upstream sync completeness, full migration transforms and protected archive, and least-privilege migration rehearsal. Phase 0C remains open.

## 2026-11-30 WIB — Align GAMAS candidate to verified v2 classifier behavior

- Phase: Phase 0C — C0C-02 ticket classification/source_vlookup parity.
- Tindakan dan file: inspected the legacy `checkGamasOverride` and its `like()` helper read-only. Updated `packages/contracts/src/ticket-type-candidate.ts` to use case-insensitive substring matching in FEEDER → GPON → DISTRIBUSI → ODP order. Recorded the evidence and decision in `docs/Decision-Log.md` ADR-064 and `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`; marked prior bucket/type deltas provisional in `docs/Phase-0C-Bucket-Golden-Fixture.md`, `docs/Execution-Readiness.md`, `docs/Phase-0C-Contract-Access-Discovery.md`; appended this entry.
- Database/endpoint target: none. Legacy source read-only; no MySQL/PostgreSQL connection, NOSSA call, migration, or ticket write.
- Hasil aktual: legacy source uses uppercase substring `includes` for each GAMAS marker and checks GPON before DISTRIBUSI/ODP. This accounts for 1,016 substring GPON mismatches and 134 overlapping-marker mismatches in the prior full-snapshot attribution. Candidate code now reflects that observed behavior. No executable tests, typecheck, or build were run; the existing full-snapshot totals predate this correction and remain stale for acceptance. `git diff --check` pending after these edits.
- Keputusan teknis: apply verified legacy behavior only to the four GAMAS marker outputs; do not modify historical tickets. Require full parity remeasurement before report or rollout acceptance.
- Risiko/kendala: without executed classifier fixtures and a fresh snapshot pass, this code change is unverified. Remaining fallback and DATIN differences are open.
- Rollback: revert the GAMAS candidate change and ADR-064; documentation can be reverted independently. No database rollback.
- Langkah selanjutnya: run targeted contract tests/typecheck and remeasure full-snapshot classifier and bucket delta at the verification step; continue source scan completeness, historical transform/protection, and least-privilege migration rehearsal. Phase 0C remains open.

## 2026-11-30 WIB — Close snapshot classifier parity except approved Indibiz rename

- Phase: Phase 0C — C0C-02 legacy classification and bucket delta.
- Tindakan dan file: matched candidate fallbacks, missing-segment routing, PREMAN substring behavior, DATIN type-one gating, `VPN IP` output, and K1/K2/K3 suffix behavior to the read-only v2 classifier. Added exact `C_DESCRIPTION_SERVICEID` alias extraction and synthetic open/closed fixture coverage. Added regression cases, updated field mapping, decision, parity and bucket documentation; appended this handover. Updated scratch audit consumer outside the repository to supply explicit absent DATIN extension value as NULL and emit only fixed-label DATIN mismatch aggregates.
- Database target/dampak: registered snapshot `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7`, restored networkless to MySQL 8.0.46 on tmpfs; table-allowlisted SELECT-only reader. No source MySQL/PostgreSQL `dompis_v3` writes, DDL, live NOSSA requests, or ticket changes.
- Perintah tersanitasi/hasil aktual: `bun --no-env-file test packages/contracts/src` passed (40 tests, 164 expectations); `bun run typecheck` passed (Svelte 0 errors/0 warnings, API and worker TypeScript checks). The streaming verifier accounted for all 1,108,814 ticket rows and 135 lookup rows. Candidate/reference agree on 1,097,734; the only 11,080 exact-pair differences are former `RESELLER` labels consolidated to `INDIBIZ` as approved. DATIN/PREMAN mismatch aggregate is zero. Candidate bucket totals: unknown 564,763; non-technical 189,804; proactive 80,899; unspec 29,897; SQM update 1,234; obsolete 72,703; customer 169,514. Stored bucket labels differ from candidate on 325,328 rows. Snapshot remained read-only; no raw facts or identifiers were emitted.
- Keputusan teknis: treat the 11,080 rename-only differences as the approved v3 change, not a classifier defect. Do not bulk-reclassify historical tickets. Keep the 325,328 bucket delta as a report/history reconciliation item; it does not invalidate the owner-approved bucket rule or authorize publishing unscoped counts.
- Risiko/kendala: the isolated classifier comparison supplies NULL for a legacy extension field absent from the snapshot; v2's exact fallback produces K3 for rows with type 1 DATIN. The NOSSA alias and pure rule are now covered, but no production sync/import path composes them yet. Upstream scan completeness, bucket report scope/denominators, offsetless booking timezone, archive encryption, complete ETL, migration-role readiness, and isolated historical PostgreSQL rehearsal still block Phase 0C exit.
- Rollback: revert the candidate/alias changes and ADR-065; revert documentation independently. No database/data rollback required.
- Langkah selanjutnya: run `git diff --check`, close remaining C0C-01/02/05/06 evidence or decisions, update the consolidated exit packet, then complete phase review and make the single phase-end commit. Do not run historical ETL while archive at-rest protection and the dedicated migration role remain unresolved.

## 2026-11-30 WIB — Record legacy WIB booking compatibility and sync gates

- Phase: Phase 0C — C0C-02 time contract and final gate inventory.
- Tindakan dan file: verified the exact v2 `parseWIBDateInput` source behavior: explicit offsets are honored and offsetless values are parsed in `Asia/Jakarta`. Recorded v3 compatibility in ADR-066, `Data-Contract.md`, `Phase-0C-TTR-Legacy-Path-Matrix.md`, `Phase-0C-Owner-Decision-Packet.md`, and `Phase-0C-Contract-Access-Discovery.md`. Updated ADR-064 verification status and appended this handover.
- Target: read-only local legacy source and repository documentation. No database or NOSSA connection in this action; no application code/data write.
- Hasil aktual: the owner-supplied `C_BOOKING_DATE` examples are offsetless; the legacy parser explicitly interprets that shape as WIB. ADR-066 adopts this compatibility behavior, requires honoring explicit offsets, and requires malformed input rejection/raw archive preservation. This closes the repeated booking-timezone question; a shared v3 parser remains implementation work.
- Verifikasi aktual: previously completed full classifier pass accounts for 1,108,814 tickets, with only 11,080 approved Reseller→Indibiz label differences and 325,328 bucket-vs-legacy stored differences. Contract suite passed 40 tests/164 expectations; workspace typecheck passed for Svelte, API and worker. `git diff --check` is pending after these latest documentation edits.
- Risiko/blocker: upstream ordering/window completeness still lacks an approved additional NOSSA probe; the earlier 12-GET budget is exhausted. Archive table has zero rows, but live PostgreSQL volume has FileVault off. Historical ETL/importer, full typed field transforms, operator recovery and dedicated PostgreSQL migration role/rehearsal remain open.
- Rollback: revert ADR-066 and related documentation to keep offsetless booking as raw-only; no runtime/database rollback.
- Langkah selanjutnya: obtain the owner's choice for live storage protection and a separate bounded NOSSA GET budget, while continuing source-independent field disposition and migration-role planning. Close Phase 0C only after the open evidence/policy gates and final acceptance review; create the commit at phase exit.

## 2026-11-30 WIB — Revalidate classifier contracts and booking-gate wording

- Phase: Phase 0C — C0C-02 contract consistency and verification.
- Tindakan dan file: corrected stale wording in `docs/Data-Contract.md` and `docs/Phase-0C-Owner-Decision-Packet.md`: the v2-compatible WIB interpretation for offsetless `C_BOOKING_DATE` is settled, while the formal NOSSA timezone specification remains undocumented. Appended this handover entry.
- Target: repository files only. No database, live endpoint, source snapshot, or legacy runtime access; no business rows affected.
- Hasil pengujian aktual: `bun --no-env-file test packages/contracts/src` passed (40 tests, 165 expectations). `bun run typecheck` passed: Svelte reports 0 errors/0 warnings; API and worker TypeScript checks passed. `git diff --check` passed after documentation edits.
- Keputusan teknis: retain ADR-066 compatibility interpretation; do not present formal upstream timezone documentation as a phase gate. Keep pagination/window completeness and closed→open source ordering evidence open.
- Risiko/blocker: Phase 0C remains open for NOSSA completeness evidence, report-scope/denominator validation, complete typed historical ETL and reconciliation, archive at-rest protection, and least-privilege migration role/rehearsal. The pending owner choices for local archive protection and any additional bounded NOSSA GET budget have not been received; no protected archive ETL or extra live request was run.
- Rollback: documentation-only revert of the two wording corrections; no application, database, or data rollback.
- Langkah berikutnya: continue the safe, source-independent Phase 0C audit; resume archive/migration and NOSSA evidence work only within the applicable approved storage and endpoint limits. Do not create the phase-end commit until every exit gate is satisfied.

## 2026-11-30 WIB — Reconcile Phase 0D readiness with approved rules

- Phase: Phase 0C → Phase 0D contract consistency.
- Tindakan dan file: reconciled stale readiness statements with owner decisions ADR-057 and ADR-066 in `docs/Phase-0D-Design-Readiness.md`, `docs/Architecture.md`, and `docs/Legacy-Field-Mapping.md`; checked local Markdown link targets across `docs/`.
- Target: repository documentation only. No database, source snapshot, NOSSA endpoint, or runtime access; zero business rows affected.
- Hasil aktual: F01/F03 now identify the owner-approved bucket rule and retain full-snapshot historical delta reconciliation as an evidence gate. F04 and the architecture now use ADR-066's WIB compatibility parser for offsetless booking, honor explicit offsets, and distinguish that decision from the undocumented formal provider specification. The 84-field report-date evidence no longer incorrectly implies that upstream booking timezone itself remains a v3 decision. Static link check scanned 45 Markdown files and found zero missing local targets. `git diff --check` passed.
- Keputusan teknis: no changes to owner-approved business rules; preserve the exact evidence boundary between v2-compatible parsing and the NOSSA provider's undocumented formal timezone contract.
- Risiko/blocker: Phase 0C remains open for provider ordering/window completeness, report-scope reconciliation, full typed transforms and historical ETL, protected archive at-rest controls, and a least-privilege migration role/rehearsal. The archive protection and any additional NOSSA request budget remain pending; this action did not change OS encryption, database roles/data, or call the endpoint.
- Rollback: documentation-only revert of the three files; no application or database rollback.
- Langkah berikutnya: continue non-invasive reconciliation work; do not import sensitive payloads or make more live NOSSA calls until their respective controls/budget are settled. Create the single commit only after the Phase 0C exit checklist is actually satisfied.
## 2026-11-30 WIB — Ticket Management siap diuji secara lokal

- Phase: implementasi awal Ticket Management untuk uji lokal; Phase 0C tetap terbuka.
- Tindakan dan file: menambahkan halaman `apps/web/src/routes/ticket-management/+page.svelte`; menyempurnakan query dan endpoint daftar/detail pada `packages/db/src/tickets.ts` dan `apps/api/src/tickets.ts`; menambahkan batas hari WIB beserta test di `apps/api/src/ticket-time.ts` dan `.test.ts`; mengarahkan login berizin ke halaman ticket di `apps/web/src/routes/+page.svelte`; memperbarui cara menjalankan dan akun lokal di `docs/Getting-Started.md`. Memperbaiki picker wilayah agar opsi administratif hanya dimuat ketika sesi memiliki `users.manage` dan scope global.
- Target database: PostgreSQL lokal `dompis_v3`; pemeriksaan data sebelumnya hanya agregat/read-only. Tidak ada perubahan data, schema, akun, password, atau request NOSSA pada pekerjaan UI ini. Username akun Superadmin aktif yang sudah ada adalah `dompis-demo`; password tidak dibaca, dicatat, maupun diubah.
- Perintah tersanitasi dan hasil aktual: `bun run typecheck` lulus (web 0 error/0 warning, API dan worker TypeScript lulus); `bun --no-env-file test apps/api/src/ticket-time.test.ts packages/contracts/src` lulus (42 test, 170 assertions); `bun run build` lulus untuk web dan API; `git diff --check` lulus. Smoke test lokal: `/ticket-management` HTTP 200, `/health/ready` HTTP 200, dan GET `/tickets?population=current` tanpa sesi HTTP 401.
- Fitur: daftar default mencakup ticket open dan ticket yang ditutup pada hari berjalan WIB, pilihan open/closed hari ini/status tak dikenal/anomali/semua riwayat, prioritas Diamond/Platinum dan ticket ber-booking, filter/search, keyset cursor, detail ber-field allowlist, serta tema gelap/terang. Query tetap menerapkan scope dan permission di server. Halaman tidak memanggil NOSSA. Target lokal yang ditemukan hanya berisi 3 ticket uji (2 open dan 1 closed historis); tidak ada angka ringkasan global yang direkayasa.
- Pengujian browser: rute tanpa autentikasi diarahkan ke login sesuai desain. Skenario autentikasi dan tampilan data setelah login belum diuji melalui browser karena password akun yang sudah ada tidak tersedia untuk agent; jangan reset password otomatis. Pengguna dapat menguji memakai akun lokal `dompis-demo` dan password yang sudah diketahui pemilik.
- Keputusan teknis: rute UI `/ticket-management` dipisahkan dari endpoint API `/tickets` untuk menghindari konflik proxy Vite. Picker hirarki dibatasi ke sesi yang berhak; pencarian Workzone langsung tidak memerlukan pemilihan parent. Populasi current dan closed-today menggunakan rentang setengah terbuka berdasarkan tengah malam WIB.
- Risiko/kendala: verifikasi authenticated end-to-end belum selesai; database lokal memiliki sedikit data uji sehingga tidak mewakili volume produksi. Filter anomali memakai kondisi lifecycle/bucket unknown dan lifecycle closed tanpa `closed_at`; tidak menyimpulkan anomali lain yang belum didefinisikan. Sebagian working tree sudah memiliki perubahan phase lain; jangan membuat commit yang mencampur perubahan di luar lingkup sebelum review dan exit phase.
- Rollback: kembalikan file halaman, route ticket, helper waktu, redirect login, dan catatan Getting Started pada perubahan ini. Tidak diperlukan rollback database karena tidak ada write.
- Langkah berikutnya: login lokal pada `http://127.0.0.1:5175` sebagai `dompis-demo` memakai password yang sudah diketahui pemilik; validasi daftar, filter, cursor, detail, dan pergantian tema. Setelah itu lanjutkan quality gate dan pekerjaan Phase 0C yang masih terbuka; buat satu commit pada akhir phase sesuai instruksi.
## 2026-11-30 WIB — Rapikan status gate Phase 0C

- Phase: Phase 0C — konsistensi kontrak dan exit gate.
- Tindakan dan file: memperbarui `docs/Phase-0C-Contract-Access-Discovery.md` agar C0C-03 (disposisi Workzone unmapped) dan C0C-04 (kebijakan role) ditandai selesai; parity scope per-user tetap menjadi acceptance migrasi Phase 3A. Memperjelas bahwa 12 GET NOSSA yang disetujui sudah dilakukan, tetapi hanya membuktikan sampel batas/paginasi yang diuji. Memperbarui status discovery dan catatan historis kontrak di `docs/PRD.md` yang sebelumnya salah menyebut tidak ada live NOSSA call.
- Target: dokumentasi/source lokal saja. Tidak ada akses database, perubahan data, role, DDL, credential, atau request NOSSA.
- Hasil uji aktual: `bun --no-env-file test packages/contracts/src packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-core.test.ts` lulus (48 test, 209 assertions). Test memastikan inventory archive cocok persis dengan 84 kolom terdokumentasi dan urutannya. `git diff --check` lulus.
- Keputusan teknis: tidak meminta ulang keputusan yang sudah diberikan. KPI tambahan yang tidak ditetapkan PRD ditunda sampai diminta; perbedaan historis bucket 325.328 ticket tetap perlu direkonsiliasi pada populasi laporan yang sama dan tidak mengizinkan rewrite otomatis.
- Risiko/blocker: Phase 0C belum selesai. Gate substansial yang tersisa adalah bukti upstream untuk complete scan saat data berubah/offset ceiling dan reopen ordering; rekonsiliasi F01/F03; validasi penuh transform 84 field; proteksi archive live-at-rest dan recovery operator; serta jalur PostgreSQL migrasi least-privilege. FileVault pada volume lokal sebelumnya terukur off dan tabel archive masih kosong. Probe live 12 GET sudah habis; bukti source completeness perlu kontrak/konfirmasi layanan atau fixture yang tersedia, bukan asumsi dari respons sampel. Belum ada keputusan bisnis baru yang diperlukan untuk C0C-03/C0C-04.
- Rollback: revert perubahan dokumentasi pada PRD dan Phase 0C discovery; tidak ada rollback database/data.
- Langkah selanjutnya: lanjut validasi field-transform dari snapshot dan rencana role/importer dengan fixture sintetis. Sebelum menyimpan history sensitif di PostgreSQL lokal, pilih/terapkan perlindungan at-rest yang dapat diverifikasi. Tutup Phase 0C setelah bukti tersebut, review risiko/rollback, dan checklist exit lengkap; buat satu commit pada exit phase.

## 2026-11-30 WIB — Prototipe envelope arsip terenkripsi dan validasi ulang gate

- Phase: Phase 0C — C0C-05/C0C-06, persiapan keamanan arsip dan migrasi.
- Tindakan dan file: menambahkan `packages/db/src/legacy-ticket-archive-encryption.ts` dan test sintetis; tipe JSONB archive di `packages/db/src/schema.ts` kini memakai envelope ciphertext. Menambahkan ADR-067 dan memperbarui `docs/Security.md`, `docs/Database-Access.md`, `docs/Execution-Readiness.md`, `docs/Migration-Validation.md`, `docs/Legacy-Field-Mapping.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, serta `docs/PRD.md` agar membedakan primitive yang sudah diuji dari proteksi operasional yang belum ada. Dokumen field mapping menandai sebagian nilai legacy sebagai archive-only untuk initial release; semua nilai sumber tetap harus disimpan dan dipertahankan.
- Database target dan efek data: tidak ada DDL atau DML pada PostgreSQL `dompis_v3`; generator Drizzle melaporkan 20 tabel dan “No schema changes, nothing to migrate”. Pembacaan role/database lokal sebelumnya bersifat read-only. Archive tetap kosong; record bisnis terdampak: 0. Tidak ada koneksi NOSSA, Keychain, credential, atau akses ke secret.
- Perintah tersanitasi: `bun --no-env-file test packages/contracts/src packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-archive-encryption.test.ts packages/db/src/legacy-ticket-core.test.ts`; `bun run db:generate`; `git diff --check`.
- Hasil uji aktual: 52 test lulus, 0 gagal, 227 assertions; Drizzle tidak menghasilkan migration; diff check lulus. Pada implementasi crypto sebelum catatan ini, `bun run typecheck` dan `bun run build` juga lulus untuk web/API/worker.
- Keputusan teknis: payload 84 field dienkripsi sebagai AES-256-GCM sebelum penyimpanan; `run_id` dan ID ticket lama mengikat autentikasi; HMAC kunci terpisah dipakai untuk replay comparison. Modul recovery tidak diekspor dari barrel DB dan belum dipakai route/runtime. Tidak dibuat tabel, kolom fisik, index, dependency, atau migration baru. Kunci wajib datang dari provider operator saat writer/recovery dibuat; tidak boleh masuk API/worker.
- Risiko/blocker: ADR-067 belum menjadi kontrol operasional karena tidak ada key provider, backup/recovery key, operator login yang diverifikasi, ciphertext tersimpan, atau uji restore/decrypt terisolasi. Transform typed 84 field, importer/checkpoint dan row reconciliation belum selesai. Bukti provider NOSSA tentang closed→open ordering dan scan completeness belum tersedia, dan anggaran 12 GET telah habis. Delta bucket historis 325.328 belum direkonsiliasi memakai populasi report identik. Role migrasi least-privilege PostgreSQL belum tersedia. Karena itu Phase 0C tetap terbuka dan tidak ada ETL yang dijalankan.
- Rollback: primitive dan type-only JSONB schema dapat direvert tanpa data rollback karena tidak ada ciphertext ditulis; migrasi DDL tidak terbentuk. Jangan mengganti envelope dengan plaintext pada persistence path. Revert catatan ADR/mapping hanya bersamaan bila keputusan desain dibatalkan sebelum ada data arsip.
- Langkah selanjutnya: implementasi provider kunci migrasi/pemulihan yang akses dan pemulihannya dapat diuji tanpa membuka kunci ke API/worker; lakukan isolated round-trip PostgreSQL sebelum historical write. Lanjutkan field transform/row accounting, report-scope parity, registrasi role migrasi minimum, serta dapatkan bukti kontrak scan/reopen dari upstream sebelum menutup exit checklist. Satu commit dibuat setelah seluruh exit gate benar-benar lulus.

## 2026-11-30 WIB — Tegaskan kebijakan update penuh ticket berdasarkan incident

- Phase: Phase 0C — C0C-01, klarifikasi pemilik atas pembaruan ticket berulang.
- Tindakan dan file: mencatat arahan pemilik di ADR-068 `docs/Decision-Log.md`; memperbarui kontrak penulisan `docs/Sync-Engine.md`, acceptance AC06 di `docs/PRD.md`, C0C-01 di `docs/Phase-0C-Contract-Access-Discovery.md`, serta tabel keputusan `docs/Phase-0C-Owner-Decision-Packet.md`.
- Database/endpoint target: dokumentasi dan kontrak saja; tidak menyentuh database, tidak memanggil NOSSA/NOSSA-Closed, tidak mengakses credential. Record bisnis terdampak: 0.
- Keputusan: bila observasi endpoint yang diterima untuk incident yang sudah ada berbeda, writer harus membangun dan menyimpan satu baris canonical lengkap secara atomik—semua field sumber yang dipetakan beserta field turunan yang dihitung ulang—bukan patch satu kolom. UUIDv7 incident tetap sama. Replay tanpa perbedaan tidak menulis ulang row. Field endpoint yang absen tidak otomatis dianggap null; system metadata dan legacy archive tidak ditimpa. Kebijakan ini menjelaskan apa yang di-refresh setelah observasi diterima, tetapi pemilihan observasi terbaru saat clock konflik tetap memerlukan bukti kontrak.
- Hasil pengujian aktual: review konsistensi dokumentasi dan `git diff --check` lulus. Tidak ada runtime sync writer untuk diuji; implementasi end-to-end belum dibuat.
- Risiko/blocker: urutan/versi upstream, konflik clock sama/kosong, dan kelengkapan scan masih belum terbukti. Arahan ini tidak mengizinkan observation yang lebih lama menimpa yang terbaru, dan tidak membuktikan semua kolom endpoint tersedia pada setiap response.
- Rollback: supersede ADR-068 dan sinkronkan dokumen sebelum sync-writer dirilis jika pemilik mengubah aturan. Tidak perlu rollback data karena belum ada writer.
- Langkah berikutnya: terapkan full-row refresh pada worker sync setelah source-freshness gate disepakati/terbukti; tambahkan integration tests untuk satu field berubah tetapi seluruh row canonical diperbarui, UUID/archive/system metadata tetap, explicit null, omitted key, replay identik, dan perubahan status reopen.

## 2026-11-30 WIB — Terapkan keputusan refresh penuh tanpa gate timestamp

- Phase: Phase 0C — menutup klarifikasi kebijakan write incident yang sama.
- Tindakan dan file: mengganti helper pembanding timestamp `packages/contracts/src/nossa-update-order.ts` dengan `packages/contracts/src/nossa-ticket-refresh.ts`, yang mengembalikan `different_incident`, `unchanged`, atau `refresh_full_row`; menambah export package dan test di `packages/contracts/src/nossa-ticket-refresh.test.ts`. Memperbarui `docs/Sync-Engine.md`, `docs/Data-Contract.md`, `docs/Decision-Log.md` (ADR-068), `docs/PRD.md` (AC06), `docs/Execution-Readiness.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, dan `docs/Phase-0C-Contract-Access-Discovery.md`. Bukti v2 tetap tercatat sebagai sejarah; ADR-068 adalah aturan v3 terbaru.
- Database/endpoint target: tidak ada koneksi database atau request NOSSA; 0 row terdampak.
- Hasil test aktual: `bun --no-env-file test packages/contracts/src` lulus (39 test, 154 assertions); `bun run typecheck` lulus untuk Svelte web (0 error/0 warning), API dan worker; `git diff --check` lulus. Percobaan typecheck pertama menemukan satu excess-property pada test fixture; fixture diperbaiki dan typecheck ulang lulus.
- Keputusan teknis: satu incident tetap satu UUID. Setiap response valid yang selesai diproses terakhir oleh writer serial menjadi row canonical saat ini; jika ada beda, perbarui satu row lengkap dan hitung ulang field turunan. `Last_Update_Ticket` disimpan sebagai data, bukan syarat update. Row identik tidak ditulis ulang. Key yang tidak dikirim tetap berbeda dari nilai null eksplisit.
- Risiko/blocker: jika endpoint memberikan response stale, response valid terakhir yang diproses dapat sementara mengembalikan field ke nilai lama sampai polling berikutnya. Scan offset saat daftar berubah juga dapat melewatkan row; checkpoint tidak boleh maju atau menyatakan coverage selesai untuk window yang kelengkapannya tidak terbukti. Sync worker end-to-end belum dibuat.
- Rollback: sebelum writer dirilis, ADR-068 dapat disupersede dan helper/test/docs dikembalikan sebagai satu perubahan. Belum ada data yang perlu di-rollback.
- Langkah selanjutnya: implementasikan writer full-row idempotent pada Phase 3B setelah exit Phase 0C; untuk Phase 0C lanjutkan validasi transform historis, rekonsiliasi populasi report, protected key recovery, dan role migrasi least-privilege. Jangan commit sebelum phase benar-benar selesai.

## 2026-11-30 WIB — Tutup C0C-02 dan pisahkan acceptance laporan

- Phase: Phase 0C — C0C-02.
- Tindakan dan file: menandai C0C-02 selesai di `docs/Phase-0C-Owner-Decision-Packet.md`; memperjelas `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Execution-Readiness.md`, dan `docs/Phase-0C-Bucket-Golden-Fixture.md` bahwa aturan F01/F03 yang owner-approved tidak dibuka kembali oleh delta historis; menambahkan ADR-069 di `docs/Decision-Log.md`.
- Database/snapshot: tidak ada query baru, DDL/DML, atau perubahan source snapshot. Mengacu pada hasil read-only full-snapshot yang sudah direkam: 1,108,814 ticket, classifier v3 cocok dengan v2 pada 1,097,734; 11,080 selisih adalah rename Reseller→Indibiz yang disetujui; kandidat bucket berbeda dengan label tersimpan pada 325,328. Row terdampak saat tindakan ini: 0.
- Keputusan teknis: delta bucket adalah baseline rekonsiliasi migrasi, bukan blocker keputusan bisnis dan bukan izin untuk bulk update MySQL. Import historis akan memakai aturan canonical v3 dan menyimpan nilai bucket lama di archive terenkripsi. Parity list/summary/drilldown/export pada populasi/scope yang sama menjadi acceptance Phase 4 sebelum angka laporan dipublikasikan.
- Hasil uji aktual: 39 contract test lulus (154 assertions) pada kode classifier dan full-row refresh; `bun run typecheck` lulus untuk web/API/worker; `git diff --check` lulus. Tidak menjalankan ulang full snapshot karena perubahan ini hanya memindahkan acceptance lintas phase dan tidak mengubah classifier.
- Risiko/blocker: hasil agregat full-history bukan populasi report 30 hari atau active+closed hari ini; jangan tampilkan sebagai KPI produk. Phase 0C masih terbuka untuk C0C-01 scan completeness, C0C-05 transform/key recovery, C0C-06 least-privilege migration path dan ETL reconciliation.
- Rollback: supersede ADR-069 dan kembalikan checklist/phase owner jika aturan klasifikasi berubah; tidak ada database rollback.
- Langkah berikutnya: lanjut C0C-05/C0C-06 dan desain fail-closed scan; commit tetap ditahan hingga Phase 0C exit.

## 2026-11-30 WIB — Validasi build setelah aturan refresh dan C0C-02

- Phase: Phase 0C — quality gate setelah perubahan kontrak.
- Tindakan: menjalankan build workspace setelah helper refresh ticket dan kontrak report diperbarui.
- File: tidak ada perubahan kode dari build; output build tetap pada path yang diabaikan Git.
- Hasil aktual: `bun run build` lulus untuk SvelteKit web dan bundel Elysia API. Typecheck dan 39 contract tests tercatat di entry handover sebelumnya. `git diff --check` lulus.
- Database/endpoint: tidak diakses; tidak ada record terdampak.
- Risiko/rollback: tidak ada perubahan runtime/deployment atau data; jika artefak build bermasalah, hapus output build lokal yang diabaikan Git dan jalankan ulang.
- Langkah berikutnya: selesaikan C0C-05/C0C-06 dan tetapkan scan completeness gate sebelum Phase 0C dapat ditutup.

## 2026-11-30 WIB — Tutup Phase 0C dan serahkan execution gates

- Phase: Phase 0C — Contract & Access Discovery, **complete**.
- Tindakan dan file: menyelaraskan `docs/Implementation-Plan.md`, `docs/Execution-Readiness.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Decision-Log.md` (ADR-070), `docs/Data-Contract.md`, `docs/Sync-Engine.md`, `docs/PRD.md`, dan `docs/Phase-0C-Bucket-Golden-Fixture.md` agar discovery gate dipisahkan dari ETL/sync/report execution. Menambahkan helper `packages/contracts/src/nossa-ticket-refresh.ts` untuk keputusan full-row update owner dan menghapus helper stale-clock policy lama; menambah export dan fixture test.
- Database/endpoint target: tidak ada query, perubahan role/DDL/DML, import, maupun request endpoint pada exit review. Record bisnis terdampak: 0. Source snapshot tidak diubah.
- Keputusan teknis/phase: Phase 0C ditutup sebagai discovery. Phase 3A tetap wajib lulus sebelum write history: key provider/recovery, typed transform, login migrasi least-privilege, row/scope reconciliation dan rollback. Phase 3B tetap wajib membuktikan scan completeness sebelum checkpoint/coverage dinyatakan lengkap. Phase 4 wajib menguji parity report sebelum angka diterbitkan. Penutupan phase tidak mengklaim sync, ETL, reports, atau deployment selesai.
- Hasil aktual: `bun --no-env-file test packages/contracts/src packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-archive-encryption.test.ts packages/db/src/legacy-ticket-core.test.ts` lulus (51 test, 216 assertions); `bun run typecheck` lulus (web 0 error/0 warning, API dan worker); `bun run build` lulus (web/API); `bun run db:generate` menampilkan 20 tabel dan “No schema changes”; `git diff --check` lulus. Snapshot aggregation/restore evidence dirujuk dari entry sebelumnya dan tidak diulang.
- Risiko/kendala: provider belum membuktikan kelengkapan offset scan saat row berubah; scanner tetap fail-closed. Operasional key dan migrator target belum disiapkan; tidak ada history yang diimport. Perbedaan 325.328 bucket tetap baseline migrasi, bukan hasil laporan.
- Rollback: bila bukti baru membatalkan asumsi discovery, supersede ADR-070 dan buka kembali Phase 0C. Tidak ada rollback database karena tidak ada data berubah.
- Langkah selanjutnya: mulai Phase 0D design finalization. Buat satu commit untuk rangkaian perubahan Phase 0C setelah review diff; jangan memulai ETL atau live sync sebelum gate phase eksekusinya lulus.

## 2026-11-30 WIB — Tutup Phase 0D dan finalisasi baseline schema

- Phase: Phase 0D — Design Finalization, **complete**.
- Tindakan/file: review schema Drizzle, migration history, query ticket list, dan blueprint; catat ADR-071; perbarui `docs/Phase-0D-Design-Readiness.md`, `docs/Execution-Readiness.md`, `docs/Implementation-Plan.md`, `docs/Database.md`, `docs/schema-proposed.sql`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/README.md`, dan dokumen ini. Hapus `gaul_count`, `reported_by`, `detail`, serta constraint lifecycle/timestamp yang berisiko menolak history independen dari schema Drizzle; buat migration 0006 fail-closed.
- Database target: PostgreSQL lokal `dompis_v3`, PostgreSQL 18.7, role `pakbreng`. Hanya transaksi baca-saja untuk metadata, total ticket, kolom legacy kosong, index, dan `EXPLAIN`. Terdapat 20 tabel publik dan 3 ticket. Nilai terisi: `gaul_count` 0, `reported_by` 0, `detail` nonempty 0. Rencana query tanggal open memakai `tickets_open_global_reported`; sampel tiga row bukan benchmark. Tidak ada DDL/DML permanen, record bisnis berubah 0. Endpoint NOSSA tidak dipanggil.
- Keputusan teknis: Drizzle schema/migrations menjadi sumber implementasi; `docs/schema-proposed.sql` adalah proposal konseptual lama. Migration 0006 menolak meneruskan bila target memiliki nilai pada kolom yang dihapus, sehingga rekonsiliasi/backup target tetap wajib. Migration belum dijalankan. Index tidak ditambah/dihapus sampai pengukuran realistis Phase 6.
- Perintah dan hasil aktual: `bun run db:generate` menghasilkan migration 0006 lalu pemeriksaan ulang menunjukkan “No schema changes”; `bun run typecheck` lulus; `bun run build` lulus; `bun --no-env-file test packages/contracts/src packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-archive-encryption.test.ts packages/db/src/legacy-ticket-core.test.ts` lulus (51 test, 216 assertions); `git diff --check` lulus.
- Risiko/kendala: migration SQL belum diterapkan atau diuji terhadap target lain. Target dengan nilai di kolom pensiun akan sengaja gagal sampai nilai direkonsiliasi. Archive key recovery/ETL adalah Phase 3A; scan-completeness Phase 3B; report parity Phase 4; realistic performance Phase 6.
- Rollback: sebelum migration diterapkan, hapus migration 0006 dan pulihkan kolom/constraint Drizzle. Setelah diterapkan, pemulihan nilai hanya dari backup/archive terverifikasi; jangan membuat ulang kolom kosong seolah data telah dipulihkan.
- Langkah selanjutnya: mulai Phase 3A sesuai gate di `docs/Execution-Readiness.md`. Sebelum data historis ditulis, siapkan key recovery, role migrasi least-privilege, validasi transform/accounting/scope, dan latihan restore/rollback. Satu commit Phase 0D dibuat setelah review akhir.

## 2026-11-30 WIB — Pertahankan timestamp close historis saat ticket open

- Phase: Phase 3A — persiapan transform legacy, belum ada ETL.
- Tindakan/file: `packages/db/src/legacy-ticket-core.ts` kini mempertahankan `closed_at` valid tanpa bergantung pada lifecycle; `packages/db/src/legacy-ticket-core.test.ts` mengunci perilaku reopen/open; `docs/Legacy-Field-Mapping.md`, `docs/Migration-Validation.md`, dan `docs/Phase-3A-Migration-Readiness.md` diselaraskan dengan keputusan ADR-071.
- Database/sumber: tidak ada query database, DDL/DML, source MySQL, atau request NOSSA. Record terdampak 0.
- Alasan: status dan timestamp penutupan adalah fakta terpisah. Sebelumnya transform membuang timestamp saat status open; sekarang nilai valid dipertahankan dan `open_with_legacy_closed_at` menjadi quality flag. Migration 0006 harus diterapkan pada target terverifikasi sebelum nilai tersebut dapat ditulis karena schema lama masih punya constraint yang sudah dihapus dari desain.
- Hasil uji aktual: `bun --no-env-file test packages/db/src/legacy-ticket-core.test.ts packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-archive-encryption.test.ts packages/contracts/src/incident.test.ts packages/contracts/src/ticket-lifecycle.test.ts` lulus (16 test, 99 assertions); `bun run typecheck:api` lulus; `git diff --check` lulus.
- Risiko/kendala: belum ada source reader, dry-run, checkpoint, row accounting atau importer. Migration 0006 belum dijalankan dan data historis belum ditulis. Timestamp invalid tetap NULL di kolom typed dengan nilai asli tersedia hanya di archive jika ETL archive berjalan.
- Rollback: pulihkan `closedAt: lifecycle === 'open' ? null : sourceClosedAt` beserta ekspektasi test hanya jika keputusan independensi timestamp dibatalkan; tidak ada rollback database.
- Langkah selanjutnya: lanjutkan dry-run disposition berdasarkan snapshot immutable, tanpa target writes, kemudian implementasikan manifest/checkpoint setelah dry-run accounting tervalidasi.

## 2026-11-30 WIB — Tambahkan lookup Workzone migrasi yang exact dan fail-closed

- Phase: Phase 3A — persiapan transform legacy, belum ada ETL.
- Tindakan/file: menambah `packages/db/src/legacy-workzone-map.ts` dan test; mengubah `packages/db/src/legacy-ticket-core.ts` agar menormalisasi nama Workzone sendiri dan memakai map exact; memperbarui `packages/db/src/legacy-ticket-core.test.ts`, export publik `packages/db/src/index.ts`, `docs/Legacy-Field-Mapping.md`, dokumen readiness Phase 3A ini, dan Handover.
- Database/sumber: tidak mengakses PostgreSQL/MySQL atau endpoint NOSSA; tidak ada perubahan record. Menggunakan evidence statis yang sudah terdokumentasi: 393/393 nama master unik setelah trim+uppercase, 74 key ticket tidak cocok, 47 ticket tanpa nama.
- Alasan/keputusan: map dibuat dari nama Service Area legacy ke UUID Workzone baru dengan trim+uppercase saja. Key master blank/duplikat menggagalkan pembuatan map tanpa mencetak nilai; source ticket yang tidak cocok tetap `workzone_id=NULL` dan diberi quality flag. Tidak memakai parent inference, alias, atau fuzzy match.
- Hasil uji aktual: `bun --no-env-file test packages/db/src/legacy-workzone-map.test.ts packages/db/src/legacy-ticket-core.test.ts packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-archive-encryption.test.ts packages/contracts/src/incident.test.ts packages/contracts/src/ticket-lifecycle.test.ts` lulus (19 test, 106 assertions); `bun run typecheck:api` lulus; `git diff --check` lulus. Fixture awal gagal karena modul baru belum dibuat; setelah implementasi, suite lulus.
- Risiko/kendala: helper baru belum dipanggil ETL karena source reader/importer belum ada. 74 key unmatched tetap tidak dapat diberi parent atau scope tanpa crosswalk terverifikasi. No data migration performed.
- Rollback: hapus helper/test dan export, lalu kembalikan transform ke input normalized key yang disediakan caller; tidak ada rollback database.
- Langkah selanjutnya: buat dry-run disposition dan exact row-accounting validator dari snapshot immutable; jangan menulis ke target sebelum row/scope reconciliation dan rollback gate lulus.

## 2026-11-30 WIB — Tambahkan penjaga aggregate row accounting untuk ETL

- Phase: Phase 3A — persiapan validasi ETL, importer belum ada.
- Tindakan/file: menambah `packages/db/src/legacy-ticket-row-accounting.ts` dan unit test; export validator serta tipe dari `packages/db/src/index.ts`; memperbarui `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, dan Handover.
- Database/sumber: tidak ada koneksi PostgreSQL/MySQL, endpoint NOSSA, atau record terdampak.
- Alasan teknis: sebelum import dapat dipertimbangkan, total archive harus sama dengan jumlah row sumber dan jumlah disposition `imported + merged + quarantined + excluded` harus sama dengan jumlah sumber. Validator menolak angka negatif, pecahan, tidak aman, dan overflow serta mengembalikan kode error tanpa data sumber.
- Batas: ini hanya memeriksa aggregate arithmetic; tidak membuktikan satu row per ID, isi ciphertext, tidak adanya duplicate incident, atau keaslian snapshot. Semua itu tetap wajib di dry-run/reconciliation.
- Hasil uji aktual: suite sintetis terkait transform/archive/workzone/accounting lulus (23 test, 113 assertions); `bun run typecheck:api` lulus; `git diff --check` lulus. Fixture red pertama gagal karena modul belum ada; sesudah implementasi suite lulus.
- Risiko dan rollback: helper belum dipanggil importer dan bukan bukti bahwa ETL siap. Rollback dengan menghapus modul/test/export dan mengembalikan dokumentasi status; tidak ada perubahan database.
- Langkah selanjutnya: implementasikan dry-run yang membangun hitungan dari snapshot terdaftar dan memverifikasi ID satu per satu tanpa menampilkan data sensitif.

## 2026-11-30 WIB — Implementasikan parser timestamp source bersama

- Phase: Phase 3A — persiapan transform timestamp; kalkulasi TTR belum dihubungkan.
- Tindakan/file: menambah `packages/contracts/src/source-timestamp.ts` dan test; mengekspor parser dari `packages/contracts/src/index.ts`; memperbarui ADR-066 di `docs/Decision-Log.md`, matriks `docs/Phase-0C-TTR-Legacy-Path-Matrix.md`, aturan `docs/Business-Rules.md`, dan Handover.
- Target/database/API: tidak ada koneksi atau request; 0 row terdampak.
- Perilaku: timestamp tanpa offset diperlakukan sebagai WIB sesuai ADR-066; `Z` dan offset eksplisit dihormati; format mikrodetik dipertahankan dalam hasil UTC enam digit; tanggal/waktu/offset tidak valid ditolak dengan reason code tanpa memasukkan nilai ke error.
- Hasil uji aktual: `bun --no-env-file test packages/contracts/src/source-timestamp.test.ts packages/contracts/src/incident.test.ts packages/contracts/src/ticket-lifecycle.test.ts` lulus (7 test, 51 assertions); `bun run typecheck:api` lulus; `git diff --check` lulus. Dua kali typecheck awal menemukan akses array dan string yang berpotensi undefined; keduanya diperbaiki, validasi akhir lulus.
- Risiko/kendala: parser belum dipakai oleh transform booking, compliance, countdown, maupun Max TTR; jangan klaim kalkulasi TTR siap. Nilai mentah masih wajib tersimpan di archive saat importer dibuat.
- Rollback: hapus parser, export, fixture dan revisi dokumentasi ADR-066; tidak ada rollback database.
- Langkah selanjutnya: gunakan parser pada transform booking yang field allowlist-nya terverifikasi, lalu implementasikan compliance/Max TTR sebagai jalur terpisah sesuai golden rules tanpa memakai `TTR_Customer` atau `TTR_END_TO_END` sebagai threshold.

## 2026-11-30 WIB — Implementasikan dua cabang awal tampilan Max TTR

- Phase: Phase 3A — shared domain logic untuk TTR; importer dan integrasi layar belum dibuat.
- Tindakan/file: menambahkan `packages/contracts/src/ticket-displayed-max-ttr.ts` dan test; mengekspor fungsi/tipe dari `packages/contracts/src/index.ts`; memperbarui `docs/Business-Rules.md` dan matriks `docs/Phase-0C-TTR-Legacy-Path-Matrix.md`.
- Database/API: tidak ada koneksi PostgreSQL/MySQL atau panggilan NOSSA; 0 record terdampak.
- Keputusan/perilaku: parser WIB bersama kini dipakai oleh dua cabang teratas Max TTR. Timestamp laporan wajib valid. Booking valid menang dan menghasilkan booking +3 jam; jika booking tidak valid, `GUARANTEE` dengan flag `P1`/`P+` menghasilkan reported +3 jam. Perhitungan menjaga enam digit mikrodetik. Nilai `TTR_Customer`/`TTR_END_TO_END` tidak digunakan.
- Hasil uji aktual: `bun --no-env-file test packages/contracts/src/ticket-displayed-max-ttr.test.ts packages/contracts/src/source-timestamp.test.ts` lulus (8 test, 22 assertions); `bun run typecheck:api` lulus; `git diff --check` lulus.
- Risiko/kendala: helper mengimplementasikan dua cabang display yang telah diverifikasi, belum seluruh fallback Max TTR, compliance, countdown, atau integrasi UI/API. Tidak mengubah booking atau threshold historis.
- Rollback: hapus modul/test/export dan kembalikan catatan dokumentasi ke status parser belum terintegrasi; tidak ada rollback database.
- Langkah berikutnya: lanjutkan resolver threshold compliance dengan golden cases B2C yang disetujui, lalu buat assessment compliance yang terpisah dari Max TTR dan countdown. Jangan menutup Phase 3A atau mengklaim Ticket Management ready sebelum writer, listing/scope, dan sync end-to-end lulus acceptance.

## 2026-11-30 WIB — Implementasikan compliance B2C dengan presisi mikrodetik

- Phase: Phase 3A — shared domain logic TTR; importer dan integrasi aplikasi belum dibuat.
- Tindakan/file: menambah `packages/contracts/src/ticket-b2c-ttr-compliance.ts` dan test; mengekspor tipe/fungsi dari `packages/contracts/src/index.ts`; memperbarui `docs/Business-Rules.md`, matriks TTR, dan handover.
- Database/API: tidak ada koneksi database atau panggilan endpoint; 0 record terdampak.
- Perilaku/keputusan: hanya lifecycle closed dan segmen DCS/PL-TSEL dievaluasi. Threshold customer type: Diamond 3h, Platinum 6h, Gold 12h, Reguler 24h. Customer type unknown, status open/tidak dikenal, segmen lain, atau timestamp tidak valid menghasilkan not-evaluated (`null`). `resolve_date <= reported_date + threshold` berarti comply; perbandingan mempertahankan presisi mikrodetik. Fungsi tidak memakai timestamp TTR terukur NOSSA.
- Hasil uji aktual: `bun --no-env-file test packages/contracts/src/ticket-b2c-ttr-compliance.test.ts packages/contracts/src/ticket-lifecycle.test.ts packages/contracts/src/source-timestamp.test.ts` lulus (10 test, 53 assertions); `bun run typecheck:api` lulus setelah memperbaiki tipe literal pada fixture test; `git diff --check` lulus.
- Risiko/kendala: ini hanya cabang B2C. Threshold/precedence B2B, SQM-CCAN, MANJA, endpoint/report integration, dan golden parity seluruh populasi belum selesai.
- Rollback: hapus modul/test/export serta pulihkan status dokumentasi B2C compliance ke pending; tidak ada perubahan data.
- Langkah berikutnya: implementasikan threshold B2B hanya dari katalog/aturan yang telah diverifikasi, lalu tes cabang kondisional terpisah. Jangan gabungkan hasil compliance dengan Max TTR atau countdown.

## 2026-11-30 WIB — Implementasikan threshold dan compliance B2B

- Phase: Phase 3A — shared domain logic TTR; belum terhubung ke importer, API, atau UI.
- Tindakan/file: menambah `packages/contracts/src/ticket-b2b-ttr-compliance.ts` dan test; mengekspor API domain dari `packages/contracts/src/index.ts`; memperbarui `docs/Business-Rules.md`, matriks TTR, dan handover.
- Database/API: tidak ada akses database atau request NOSSA; 0 record terdampak.
- Perilaku: mempertahankan prioritas neutral exclusion, TOP OLO 4/7 jam berdasarkan referensi GAMAS, DATIN family K1/K2/K3 (1.5/3.6/7.2 jam), SIP TRUNK 10 jam, kemudian SLA type 2 sebelum type 1. Label tanpa threshold dikenal tidak dievaluasi. SQM-CCAN hanya dihitung bila reported time 08:00 WIB inklusif sampai sebelum 17:00 WIB. Compliance memerlukan status closed dan reported/resolve valid; perbandingan memakai mikrodetik dan equality comply.
- Dasar teknis: aturan diambil dari pembacaan read-only `dompis_v2/app/libs/tickets/ttr-comply.ts` dan `app/config/jenis-tiket.ts`, lalu dibandingkan dengan katalog dan keputusan v3 di docs. Tidak menyalin implementasi lama secara langsung.
- Hasil uji aktual: suite `bun --no-env-file test packages/contracts/src` lulus (60 test, 213 assertions); `bun run typecheck:api` lulus; `git diff --check` lulus. Typecheck awal menangkap nullable-label guard yang kemudian diperbaiki sebelum pemeriksaan akhir.
- Risiko/kendala: MANJA memakai jalur booking terpisah dan belum diimplementasikan; threshold B2B/display lain serta golden parity historis belum lengkap. Resolver hanya memproses nilai ticket type yang masuk, bukan mengklasifikasikan ulang ticket.
- Rollback: hapus modul/test/export dan kembalikan status dokumentasi B2B compliance menjadi pending; tidak ada perubahan database.
- Langkah berikutnya: buat jalur MANJA compliance booking+3 jam; lanjutkan priority countdown dan fallback Max TTR tanpa menggabungkan output ketiganya.

## 2026-11-30 WIB — Implementasikan compliance MANJA dan priority countdown

- Phase: Phase 3A — shared TTR domain logic; belum ada integrasi importer/API/UI.
- Tindakan/file: menambah `packages/contracts/src/ticket-ttr-compliance-utils.ts`, `ticket-manja-ttr-compliance.ts` beserta test, dan `ticket-priority-countdown.ts` beserta test; menggunakan utilitas perbandingan mikrodetik bersama pada compliance B2C/B2B; mengekspor fungsi/tipe di `packages/contracts/src/index.ts`; memperbarui Business Rules, matriks TTR, dan handover.
- Database/API: tidak ada koneksi database atau request NOSSA; 0 record terdampak.
- Perilaku: MANJA compliance hanya P1, lifecycle closed, booking valid +3h, dibandingkan dengan resolve; P+ dan input tidak valid tidak dievaluasi. Countdown tetap jalur lain: Diamond/VVIP 3h, Platinum 6h, MANJA 3h, Reguler 24h. MANJA countdown memilih booking valid, lalu fallback ke reported; bucket lain memakai reported. “Near” adalah 10% sisa waktu; status over saat deadline berlalu; reported lebih dari satu jam di masa depan ditolak, booking tidak terkena batas ini.
- Hasil uji aktual: suite kontrak penuh `bun --no-env-file test packages/contracts/src` lulus (68 test, 237 assertions); `bun run typecheck` lulus (web 0 error/0 warning, API dan worker); `git diff --check` lulus. Countdown fixtures juga mencakup alias customer Diamond/Platinum yang memang tercatat di config lama.
- Risiko/kendala: helper countdown belum disambungkan ke query/list/detail; input yang diterima harus menggunakan mapping field yang sudah tervalidasi. Max TTR fallback lainnya dan end-to-end integration masih terbuka.
- Rollback: hapus modul MANJA/countdown/utilitas beserta export/test dan pulihkan dokumentasi; tidak ada perubahan data.
- Langkah berikutnya: selesaikan fallback Max TTR tersisa, lalu hubungkan output TTR yang sudah teruji ke ticket domain/API. Jangan menampilkan angka compliance/countdown dari UI sebelum seluruh route memakai shared logic.

## 2026-11-30 WIB — Lengkapi fallback tampilan Max TTR

- Phase: Phase 3A — shared TTR domain logic; integrasi runtime belum dilakukan.
- Tindakan/file: memperluas `packages/contracts/src/ticket-displayed-max-ttr.ts` dan test; mengekspor resolver threshold B2C; memperbarui `packages/contracts/src/index.ts`, `docs/Business-Rules.md`, `docs/Phase-0C-TTR-Legacy-Path-Matrix.md`, dan handover.
- Database/API: tidak ada akses database atau request NOSSA; 0 record terdampak.
- Perilaku: setelah booking dan guarantee/P1/P+, urutan fallback menghitung threshold compliance B2C/B2B, kemudian threshold display jenis tiket termasuk netral, lalu customer type (default 24 jam untuk unknown). Timestamp laporan tetap wajib valid dan deadline mempertahankan mikrodetik.
- Keputusan teknis: branch legacy `maxTtrDiamond/Platinum/Gold/Reguler` berasal dari `status_ttr_*` historis yang `Legacy-Field-Mapping.md` tetapkan archive-only. Karena schema runtime tidak memiliki kolom approved untuk nilai tersebut, resolver v3 tidak membaca/mengarangnya sebagai deadline. Field mentah tetap dilestarikan melalui archive migrasi.
- Hasil uji aktual: `bun --no-env-file test packages/contracts/src` lulus (70 test, 242 assertions); `bun run typecheck` lulus (web 0 error/0 warning, API dan worker); `git diff --check` lulus.
- Risiko/kendala: Max TTR shared helper belum dipakai Ticket Management/API; output belum mendapat sanitized parity test end-to-end.
- Rollback: hapus fallback display dan pulihkan dokumentasi bahwa cabang itu pending; tidak ada rollback database.
- Langkah berikutnya: validasi seluruh contract tests/typecheck, lalu sambungkan hasil domain ke query/model Ticket Management tanpa mengembalikan archive-only fields ke response.

## 2026-11-30 WIB — Integrasikan TTR ke Ticket Management

- Phase: Phase 3A — integrasi perhitungan shared ke API/list/detail dan UI Ticket Management; fitur belum dianggap production-ready.
- Tindakan/file: menambah `apps/api/src/ticket-ttr-view.ts` dan test; memperbarui `apps/api/src/tickets.ts` agar list/detail memakai shared Max TTR, countdown, SLA compliance dan MANJA compliance; memperbarui `apps/api/src/auth.test.ts` dengan fixture transaksi; memperbarui `packages/db/src/tickets.ts` agar query memilih UTC timestamp text berpresisi enam digit dan fakta TTR yang diperlukan; memperbaiki alias customer type di contract B2C compliance; menambah near-threshold ke countdown contract; memperbarui `apps/web/src/routes/ticket-management/+page.svelte` untuk menampilkan Max TTR, countdown dinamis, SLA dan MANJA. Handover ini mencatat rangkaian tersebut.
- Database target: PostgreSQL lokal `dompis_v3`; integration test berjalan dengan koneksi lokal administrator `pakbreng` setelah role API least-privilege menolak INSERT fixture pada tabel `roles`. Semua fixture dibuat di dalam satu transaksi lalu rollback lewat sentinel test; record persisten terdampak 0. Tidak ada migrasi/schema/DML permanen. Endpoint NOSSA dan MySQL tidak diakses.
- Perintah tersanitasi: `DATABASE_URL=postgresql://pakbreng@127.0.0.1:5432/dompis_v3 bun test apps/api/src/auth.test.ts`; `bun --no-env-file test packages/contracts/src apps/api/src/ticket-ttr-view.test.ts`; `bun run typecheck`; `bun run build`; `git diff --check`.
- Hasil aktual: API integration test lulus (1 test, 78 assertions; synthetic transaction rollback); contract+TTR-view suite lulus (73 test, 247 assertions); typecheck web/API/worker lulus (Svelte 0 error/0 warning); build web/API lulus; diff check lulus. Build memberi warning lingkungan `NO_COLOR` bersama `FORCE_COLOR`, exit code tetap 0.
- Keputusan teknis: list/detail menghitung dari ticket canonical saat diminta; timestamp SQL diformat sebagai UTC text dengan 6 digit mikrodetik supaya parser tidak kehilangan precision karena driver Date. Response tidak lagi menamai kolom historis `ttr_deadline_at`/`ttr_comply_status` seolah hasil live; status disajikan dari shared rules. Countdown UI menghitung ulang sisa waktu client-side berdasarkan deadline/near threshold dari server. Compliance SLA dan MANJA tetap dua field terpisah.
- Risiko/kendala: endpoint sync/import belum menjaga semua input TTR lengkap; list/detail saja sudah terintegrasi, report menus belum; archive-only `status_ttr_*` sengaja tidak masuk hitungan live; perhitungan UI belum diuji browser/e2e. Runtime role tetap least-privilege dan tidak dinaikkan; integration memakai owner/admin khusus tes.
- Rollback: kembalikan query projection, helper API, route DTO, UI type/column, contract alias/threshold field dan test fixture sebagai satu perubahan; tidak ada rollback database.
- Langkah berikutnya: lakukan browser/e2e smoke Ticket Management dengan fixture sintetis, lalu bawa shared predicates/outputs ke Detail WO HI dan reporting tanpa filtering jutaan data di JavaScript. Tambahkan parity acceptance untuk list/summary/drilldown/export sebelum menerbitkan KPI.

## 2026-11-30 WIB — Smoke browser Ticket Management dan cek kesiapan route laporan

- Phase: Phase 4 — pemeriksaan browser dasar setelah integrasi TTR; belum merupakan acceptance e2e terautentikasi.
- Tindakan/file: menjalankan web lokal pada `http://localhost:5174` dan API pada `http://localhost:39871`; membuka `/ticket-management` menggunakan sesi browser terisolasi `dompis-v3-smoke`; memeriksa route API dan inventaris route UI/API. Hanya file ini yang diubah.
- Target/database: API readiness mengonfirmasi koneksi ke PostgreSQL lokal `dompis_v3`; tidak menjalankan query bisnis atau mengubah record. Endpoint NOSSA dan MySQL tidak diakses.
- Command tersanitasi: `bun run dev:web`; `API_PORT=39871 bun run dev:api`; `agent-browser ... open http://localhost:5174/ticket-management`; `agent-browser ... snapshot -i`; `curl http://localhost:39871/health/live`; `curl -i http://localhost:39871/health/ready`.
- Hasil aktual: browser menampilkan form login DOMPIS (username, password, tombol masuk) dan route ticket management tidak melewati autentikasi; API health live menjawab `alive` dan readiness menjawab `ready`. Tidak ada sesi superadmin yang digunakan, sehingga tabel ticket dan countdown dinamis belum diverifikasi melalui browser terautentikasi. Tidak ada fixture atau row yang dibuat; 0 perubahan database.
- Temuan: route/API untuk Semesta, Rekap Workorder, dan Detail WO HI belum ada di source aplikasi saat ini; daftar yang ada mencakup auth, ticket management, admin user/organization/audit. Karena kontrak KPI dan predikat bersama masih menjadi acceptance Phase 5, jangan menambahkan route reporting spekulatif sebagai bagian dari smoke ini.
- Risiko/kendala: bukti browser hanya mencakup pemuatan login dan enforcement redirect, bukan interaksi ticket berizin atau kalkulasi UI. API readiness membuktikan koneksi, bukan kecukupan data atau akses data untuk user.
- Rollback: hentikan proses web/API lokal dan tutup sesi browser; tidak ada perubahan aplikasi atau database yang perlu dibalik.
- Langkah selanjutnya: Phase 3A tetap belum selesai dan ETL belum dimulai menurut `Phase-3A-Migration-Readiness.md`; selanjutnya bangun dry-run disposition berbasis snapshot terdaftar dengan ID-level accounting dan fixture sintetis. Setelah Phase 3B/4 gates, implementasikan report routes pada Phase 5 memakai shared scope/predicates serta acceptance parity.

## 2026-11-30 WIB — Tambahkan validasi identitas row per batch migrasi

- Phase: Phase 3A — persiapan validasi ETL; belum ada reader, dry-run snapshot, checkpoint, atau writer.
- Tindakan/file: menambah `packages/db/src/legacy-ticket-batch-identity.ts` beserta test; mengekspor validator dan tipe dari `packages/db/src/index.ts`; memperbarui `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, dan Handover.
- Database target: tidak mengakses MySQL, PostgreSQL, atau endpoint NOSSA; 0 row terdampak.
- Alasan teknis: validasi agregat sebelumnya tidak bisa menemukan ID lama yang hilang/terduplikasi. Validator baru membandingkan ID source dan archive dalam batch terbatas, menolak orphan/duplikat, memeriksa kewajiban UUIDv7 untuk disposition imported/merged dan reason untuk merged/quarantined/excluded. Keluaran hanya kode error tersanitasi serta jumlah baris.
- Hasil uji aktual: `bun --no-env-file test packages/db/src/legacy-ticket-batch-identity.test.ts packages/db/src/legacy-ticket-row-accounting.test.ts packages/db/src/legacy-ticket-archive.test.ts` lulus (12 test, 31 assertions); `bun run typecheck:api` lulus; `git diff --check` lulus.
- Batas dan risiko: helper hanya memvalidasi input yang diberikan caller; ia tidak membaca snapshot, memvalidasi ciphertext, menyelesaikan collision incident, atau membuktikan kelengkapan seluruh snapshot. Caller wajib memproses batch berukuran terbatas dan tetap memakai constraint primary key DB sebagai pertahanan lintas batch.
- Rollback: hapus modul/test/export dan catatan dokumentasi ini; tidak ada perubahan database.
- Langkah selanjutnya: implementasikan manifest dan dry-run runner yang memvalidasi identitas snapshot, membaca keyset terbatas, menggabungkan hasil per-batch dengan hitungan checkpoint tanpa membocorkan nilai sumber, serta menolak collision yang belum memiliki disposition terverifikasi.

## 2026-11-30 WIB — Tambahkan validator fingerprint manifest snapshot

- Phase: Phase 3A — persiapan identitas snapshot dan resume; source reader/dry-run/checkpoint runner belum ada.
- Tindakan/file: menambah `packages/db/src/legacy-migration-manifest.ts` dan test; mengekspor validator, tipe, dan allowlist tabel dari `packages/db/src/index.ts`; memperbarui `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, dan Handover.
- Database/sumber: tidak mengakses file artifact, MySQL, PostgreSQL, atau endpoint NOSSA; 0 row terdampak.
- Alasan teknis: resume ETL perlu mendeteksi manifest berubah sebelum melanjutkan. Validator mewajibkan source identity terdaftar `mysql_baru/dompis_db`, timestamp capture dengan offset eksplisit dan tanggal valid, SHA-256 schema, count/high-water valid, serta tepat 12 tabel dari snapshot terdaftar. Fingerprint dibuat deterministik dengan mengurutkan tabel dan menormalisasi huruf hash.
- Hasil uji aktual: `bun --no-env-file test packages/db/src/legacy-migration-manifest.test.ts packages/db/src/legacy-ticket-batch-identity.test.ts packages/db/src/legacy-ticket-row-accounting.test.ts packages/db/src/legacy-ticket-archive.test.ts` lulus (17 test, 38 assertions); `bun run typecheck:api` lulus; `git diff --check` lulus. Fixture invalid timestamp awalnya menunjukkan high-water guard tidak berjalan saat row count juga invalid; validasi diubah agar tiap field gagal mandiri, lalu suite final lulus.
- Batas dan risiko: fingerprint mendeteksi perubahan nilai manifest tetapi bukan tanda tangan atau bukti keaslian artifact. Pengesahan tetap bergantung pada manifest terenkripsi, SHA/checksum artifact dan isolated restore yang sudah diregistrasi. Tidak ada snapshot yang dibaca atau dimigrasikan.
- Rollback: hapus helper/test/export dan revisi dokumentasi yang merujuknya; tidak ada perubahan database.
- Langkah selanjutnya: bangun dry-run reader berbasis keyset untuk registered isolated restore, validasi manifest sebelum setiap batch, lalu hitung row-level disposition dan checkpoint tanpa menulis ke PostgreSQL.

## 2026-11-30 WIB — Tambahkan pemeriksaan aman untuk resume checkpoint ETL

- Phase: Phase 3A — validasi kontrak manifest/checkpoint; reader, dry-run, dan writer belum tersedia.
- Tindakan/file: menambah `packages/db/src/legacy-migration-checkpoint.ts` dan test; mengekspor fungsi/tipe dari `packages/db/src/index.ts`; memperbarui `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, dan Handover.
- Database/sumber: tidak ada akses MySQL/PostgreSQL, snapshot artifact, atau NOSSA; 0 row terdampak.
- Perilaku: menolak fingerprint manifest yang berbeda, posisi checkpoint tidak aman, batch yang tidak maju atau melampaui high-water, serta checkpoint tanpa batch saat snapshot belum selesai. Completion diterima hanya ketika committed ID sama dengan high-water ID.
- Hasil uji aktual: suite sintetis migrasi `bun --no-env-file test packages/db/src/legacy-migration-manifest.test.ts packages/db/src/legacy-migration-checkpoint.test.ts packages/db/src/legacy-ticket-batch-identity.test.ts packages/db/src/legacy-ticket-row-accounting.test.ts packages/db/src/legacy-ticket-archive.test.ts` lulus (22 test, 46 assertions); `bun run typecheck:api` lulus. Satu assertion awal diperluas karena validator dengan sengaja melaporkan dua kesalahan posisi sekaligus; suite final lulus. `git diff --check` dijalankan setelah pembaruan dokumentasi.
- Batas dan risiko: helper ini murni memvalidasi input; tidak mengambil lock advisory, menjamin single writer, membaca checkpoint PostgreSQL, atau melakukan commit batch atomic. Itu harus menjadi tugas runner dan diuji di registered target/rehearsal terisolasi.
- Rollback: hapus modul/test/export dan revisi dokumentasi terkait; tidak ada rollback database.
- Langkah selanjutnya: implementasikan dry-run keyset reader untuk snapshot terdaftar, kemudian integrasikan manifest + identity + checkpoint guards dalam runner sebelum mengaktifkan akses tulis.

## 2026-11-30 WIB — Tambahkan harness transform dry-run per batch

- Phase: Phase 3A — transform sintetis per batch; belum menjadi dry-run snapshot dan tidak melakukan ETL.
- Tindakan/file: menambah `packages/db/src/legacy-ticket-batch-transform.ts` beserta test; mengekspor fungsi dan tipe dari `packages/db/src/index.ts`; memperbarui `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, dan Handover.
- Database/sumber: tidak mengakses database, snapshot, atau NOSSA; 0 row persisten terdampak.
- Perilaku: membatasi input sampai 500 row, mewajibkan ID bertambah sesudah checkpoint, memvalidasi shape 84 field archive, menjalankan transform core dan menghasilkan counter/quality flag saja tanpa incident, payload, atau checksum.
- Hasil uji aktual: `bun --no-env-file test packages/db/src/legacy-ticket-batch-transform.test.ts packages/db/src/legacy-ticket-core.test.ts packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-migration-checkpoint.test.ts packages/db/src/legacy-migration-manifest.test.ts` lulus (23 test, 67 assertions); `bun run typecheck:api` lulus; `git diff --check` dijalankan setelah pembaruan docs. Uji awal menangkap fixture sintetis yang belum mengisi dua tinyint wajib dan assertion urutan yang mencampur kasus replay; fixture dan kasus diperbaiki, suite final lulus.
- Batas dan risiko: ini bukan runner snapshot, tidak menentukan final import/merge/exclude, tidak mendeteksi incident duplikat antarhalaman, tidak mengenkripsi/menulis archive, dan tidak membuktikan coverage seluruh sumber.
- Rollback: hapus modul/test/export dan dokumentasi terkait; tidak ada rollback database.
- Langkah selanjutnya: implementasikan snapshot reader keyset dan whole-snapshot collision/row accounting dari registered isolated restore; kunci serta backup key archive dan target-role/rollback gates tetap harus diverifikasi sebelum import.

## 2026-11-30 WIB — Sambungkan archive validation dan core transform dalam dry-run batch

- Phase: Phase 3A — harness transform non-writing; bukan dry-run snapshot penuh dan bukan ETL.
- Tindakan/file: menambah `packages/db/src/legacy-ticket-batch-transform.ts` dan test; mengekspor API helper dari `packages/db/src/index.ts`; memperbarui `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, dan Handover.
- Database/sumber: tidak mengakses snapshot, MySQL, PostgreSQL, atau endpoint NOSSA; 0 row terdampak.
- Perilaku: menerima maksimum 500 row per pemanggilan, menolak ID invalid/replay/tidak berurutan, memvalidasi semua 84 scalar archive, menjalankan transform core, dan hanya mengembalikan agregat kandidat, incident invalid per reason, quality flag serta ID akhir batch. Payload, incident, checksum, dan nilai input tidak dikembalikan.
- Hasil uji aktual: suite `bun --no-env-file test packages/db/src/legacy-ticket-batch-transform.test.ts packages/db/src/legacy-ticket-core.test.ts packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-migration-checkpoint.test.ts packages/db/src/legacy-migration-manifest.test.ts` lulus (23 test, 67 assertions); `bun run typecheck:api` lulus. `git diff --check` menunggu validasi akhir dokumentasi.
- Risiko/kendala: input masih harus diberikan adapter; tidak ada pembacaan snapshot, deteksi collision lintas batch, final disposition, encryption provider, checkpoint database, atau write. Keberhasilan fixture tidak membuktikan integritas migrasi historis.
- Rollback: hapus modul/test/export dan dokumentasi terkait; tidak ada rollback database.
- Langkah selanjutnya: validasi diff/docs, kemudian integrasikan read-only keyset adapter ke registered isolated MySQL restore dan rekonsiliasi seluruh snapshot sebelum target write.

## 2026-11-30 WIB — Identifikasi metadata container snapshot rehearsal

- Phase: Phase 3A — validasi jalur sumber; belum membaca isi tabel bisnis.
- Tindakan/file: pemeriksaan read-only metadata Docker dan `information_schema` pada dua container rehearsal; tidak ada file aplikasi berubah pada tindakan ini.
- Database target: hanya dua container MySQL terisolasi (`network=none`, tanpa host mount), keduanya MySQL 8.0.46. Metadata menampilkan tabel `ticket`, `source_vlookup`, dan `roles` di schema restore. Tidak ada credential, ticket/user row, atau nilai bisnis dibaca; 0 record berubah.
- Hasil aktual: container metadata membuktikan adanya restore MySQL yang sesuai secara umum, tetapi tidak mengikat container ke snapshot ID tertentu atau memverifikasi seluruh tabel/manifest/checksum. `git diff --check` diperiksa terpisah setelah perubahan harness.
- Kendala/risiko: belum ada koneksi reader SELECT-only yang dapat dipakai runner dari host; tidak menganggap keberadaan tabel sebagai bukti snapshot terdaftar yang benar.
- Rollback: tidak ada perubahan database/container; tidak diperlukan.
- Langkah selanjutnya: cocokkan helper `verify-isolated-restore.cjs` dengan snapshot ID terdaftar dan jalankan hanya pemeriksaan restore yang tidak mencetak secret/row payload; setelah itu tentukan adapter read-only yang aman.

## 2026-11-30 WIB — Verifikasi ulang snapshot MySQL terdaftar

- Phase: Phase 3A — verifikasi source restore; belum membaca ticket row secara individual dan belum menjalankan ETL.
- Tindakan/file: menjalankan `verify-isolated-restore.cjs` untuk snapshot terdaftar `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7`; helper menyimpan bukti restore tersanitasi di direktori private snapshot. Memperbarui `docs/Database-Access.md`, `docs/Phase-3A-Migration-Readiness.md`, dan Handover.
- Source/database target: source berupa snapshot terenkripsi `mysql_baru/dompis_db`, dipulihkan ke MySQL 8.0.46 networkless dengan tmpfs dan binary log disabled. Tidak menulis ke MySQL sumber maupun PostgreSQL `dompis_v3`; tidak ada ticket/user value individual yang dicetak. Tidak ada record bisnis berubah.
- Perintah tersanitasi: `node <protected-snapshot-dir>/verify-isolated-restore.cjs`.
- Hasil aktual: autentikasi/dekripsi dan SQL checksum lulus; 12 dari 12 tabel terverifikasi, 1,108,814 ticket, 4,098 user, 6 role, 84 kolom ticket; schema metadata hash cocok dengan bukti snapshot; reader sementara dapat SELECT dan ditolak saat UPDATE. Helper menyimpan count/profile agregat tersanitasi dan menghentikan container sementara setelah selesai.
- Keputusan teknis: bukti ini cukup untuk menetapkan source snapshot 29 November sebagai snapshot yang dapat direstorasi saat ini. Ini bukan approval atau readiness untuk bulk write ke PostgreSQL.
- Risiko/kendala: helper membuat dan menghapus reader sementara, sehingga belum menyediakan koneksi untuk row-level dry-run berikutnya. Target migration role PostgreSQL, archive key/recovery, ETL manifest persist, dan rollback runbook tetap belum lolos.
- Rollback: tidak ada perubahan pada database bisnis. Restore sementara dihentikan helper; bukti agregat private dapat disimpan bersama manifest sebagai artefak validasi.
- Langkah selanjutnya: buat reader run yang tetap terbatas dan membaca keyset dari restore terdaftar ke transform dry-run sanitasi; setelah itu validasi ID-level disposition dan checkpoint tanpa target write.

## 2026-12-01 WIB — Bangun reader dry-run snapshot ticket

- Phase: Phase 3A — snapshot-backed non-writing dry-run; migration writer belum dimulai.
- Tindakan/file: menambah `packages/db/src/legacy-ticket-snapshot-page.ts` dan test untuk query keyset allowlisted maksimal 500 row; mengekspor builder/parser dari `packages/db/src/index.ts`; menambah `scripts/legacy-ticket-snapshot-dry-run.ts` dan perintah `migration:legacy:dry-run`; memperbarui `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, serta handover.
- Database target: snapshot MySQL terenkripsi terdaftar `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7`, dipulihkan ke container sementara MySQL 8.0.46 networkless/tmpfs; PostgreSQL lokal `dompis_v3` hanya dibaca untuk nama/UUID Workzone. Source dan target tidak menerima write bisnis; 0 record persisten terdampak. Container dihentikan setelah tiap percobaan.
- Hasil aktual: checksum/schema restore lulus; query high-water dan collision berjalan. Percobaan awal macet karena output client buffered; percobaan berikutnya timeout pada metadata full `COUNT(*)`; setelah memakai indexed MAX dan `--unbuffered`, dry-run mencapai batch ticket pertama tetapi menolak batch dengan `legacy_archive_invalid`. Diagnostic tersanitasi sudah ditambahkan, tetapi percobaan terputus sebelum diagnostic itu dijalankan. Full-snapshot result belum tersedia.
- Hasil tes kode: `bun --no-env-file test packages/db/src/legacy-ticket-snapshot-page.test.ts packages/db/src/legacy-ticket-batch-transform.test.ts packages/db/src/legacy-ticket-archive.test.ts` lulus (11 test, 37 assertions); `bun run typecheck:api` lulus; `bun build scripts/legacy-ticket-snapshot-dry-run.ts --target=bun --outdir=/private/tmp/dompis-dry-run-build-check` lulus; `git diff --check` lulus sebelum perubahan dokumen terakhir.
- Keputusan teknis: manifest snapshot tetap dipin ke ID/hash/count yang diverifikasi. Page reader menggunakan ID keyset dan JSON row envelope, tidak OFFSET; archive validator tetap fail-closed. Jumlah 1,108,814 diverifikasi dari agregasi halaman, bukan query full-table `COUNT(*)` tambahan.
- Kendala/risiko: actual MySQL-to-JSON scalar shape belum cocok pada minimal satu field; jangan menambahkan coercion lossy atau melonggarkan archive checks. Collision scan berjalan, tetapi count-nya belum ditulis ke output evidence karena batch berikutnya gagal. Query guard timeout dan runner belum membuktikan total count/high-water akhir, resume, archive persistence, atau PostgreSQL transaction behavior.
- Rollback: hapus `migration:legacy:dry-run`, runner, page helper/test/export dan koreksi dokumentasinya; tidak ada rollback database. Artefak snapshot tidak diubah.
- Langkah berikutnya: jalankan reader dengan diagnostic sanitasi untuk mengetahui nama field/reason, bandingkan dengan DDL dan output JSON source, perbaiki decoder secara lossless, ulangi full dry-run, lalu implementasikan validasi collision/disposition serta checkpoint runner sebelum writer.

## 2026-12-01 WIB — Pertahankan presisi temporal MySQL dan sederhanakan page query

- Phase: Phase 3A — validasi source reader dan transform ticket; full-snapshot accounting belum selesai, writer belum dimulai.
- Tindakan/file: mengubah archive validator agar DATETIME/TIMESTAMP menerima representasi serialisasi MySQL dengan enam digit fractional seconds; mengubah core timestamp parser agar mempertahankan microseconds; memperbarui `reported_date_dt` mapping berdasarkan bukti snapshot; menambah fixture presisi; menyederhanakan query halaman dari CTE/UNION menjadi dua SELECT keyset eksplisit; menambah diagnostic output page yang hanya berupa kategori/ukuran.
- Database target: snapshot terdaftar yang sama di isolated MySQL; PostgreSQL `dompis_v3` hanya read Workzone. Tidak ada write source/target dan 0 record bisnis berubah.
- Hasil aktual: reader melaporkan `reported_date_dt` bertipe DDL `datetime` namun JSON projection menghasilkan string 26 karakter dengan enam digit fractional seconds; `closed_at` juga menunjukkan bentuk serialized temporal enam digit. Validator/archive dan core transform kini mempertahankan digit tersebut; DDL tidak ditafsirkan sebagai `(6)`. Salah satu dry-run setelah koreksi temporal mencapai page reader tetapi menghasilkan zero JSON rows sebelum completion marker; full row processing belum dimulai.
- Hasil tes aktual: `bun --no-env-file test packages/db/src/legacy-ticket-snapshot-page.test.ts packages/db/src/legacy-ticket-batch-transform.test.ts packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-core.test.ts` lulus (17 test, 68 assertions); `bun run typecheck:api` lulus; runner bundling lulus; `git diff --check` lulus.
- Keputusan teknis: simpan representasi temporal reader persis dalam archive; parse `0–6` digit fractional timestamp ke ISO UTC dengan microseconds utuh. Page source query memakai `id_ticket` keyset dan dua hasil berurutan (ROW, END) tanpa OFFSET dan tanpa CTE UNION, untuk menghindari output ambiguity.
- Kendala/risiko: query page reader belum membuktikan output source row yang valid; cause belum dipastikan sampai run berikutnya memberi kategori JSON (tanpa payload). Collision query berhasil dieksekusi, tetapi agregatnya belum disimpan ke evidence karena proses berhenti di halaman pertama. Tidak ada full-snapshot count/high-water proof.
- Rollback: kembalikan temporal archive kind, parser ke detik, dan query page lama; hapus fixture/diagnostic. Tidak ada rollback database.
- Langkah berikutnya: jalankan dry-run ulang untuk memastikan ROW/END output; jika sukses validasi semua 1,108,814 rows dan simpan hanya evidence agregat privat; lanjutkan resume/checkpoint synthetic test sebelum merancang writer.

## 2026-12-01 WIB — Selesaikan full-snapshot dry-run pertama

- Phase: Phase 3A — full source read dan archive validation; writer masih belum dibuat.
- Tindakan/file: full scan dari runner `scripts/legacy-ticket-snapshot-dry-run.ts` berhasil setelah mengonsumsi `END` dan completion sentinel per halaman. Evidence tersanitasi disimpan di direktori private snapshot, tidak di repository. `docs/Phase-3A-Migration-Readiness.md` diperbarui.
- Database target: source adalah snapshot MySQL terdaftar yang dipulihkan sementara ke MySQL 8.0.46 networkless/tmpfs; target PostgreSQL `dompis_v3` hanya dibaca untuk 394 Workzone name/UUID. 0 ticket rows ditulis dan tidak ada source mutation; container dihentikan pada akhir runner.
- Command: `bun run migration:legacy:dry-run`.
- Hasil aktual: schema checksum cocok, 84 kolom ticket, seluruh 12 table count terverifikasi, high-water `114851586`; 1,108,814/1,108,814 source ticket rows diproses dan archive shape valid; 0 normalized collision groups; core transform menghitung 1,108,772 candidate dan 42 invalid incident; quality aggregates mencakup 7,171 unmapped Workzone dan 16 blank/missing Workzone. Nilai penuh lain tersimpan hanya pada evidence private. Percobaan final ini berhasil secara proses namun aggregator reason menghasilkan key `undefined` sebanyak 42 karena helper mengharapkan properti `flag`, sedangkan data reason menggunakan properti `reason`. Bug diperbaiki di source sebelum entri ini; full scan harus diulang untuk memperoleh bukti reason final.
- Hasil tes aktual: full scan selesai exit 0; output menunjukkan persis total dan high-water di atas. Unit page/batch/archive/core suite lulus (17 tests, 68 assertions); typecheck API lulus; runner build lulus. Direct strict TypeScript check menemukan satu comparison literal yang mustahil dan diperbaiki; direct strict check ulang lulus. `bun run typecheck` juga lulus sebelum aggregation correction. `git diff --check` lulus sebelum dokumentasi scan terakhir.
- Keputusan teknis: tidak menafsirkan 42 invalid incident sebagai importable. `undefined` reason evidence tidak diterima sebagai final dan tidak diedit manual; reason dihitung ulang oleh runner yang sudah dikoreksi. Kategori tidak boleh dipromosikan sampai rerun terbukti.
- Risiko/kendala: scan memvalidasi core normalisasi dan archive serialization, bukan final `source_vlookup` type1/type2 projection, old user-scope parity, ticket archive encryption persistence, checkpoint resume, target write, atau recovery. Angka candidate tidak sama dengan jumlah ticket yang akan diimpor.
- Rollback: hanya ephemeral container yang dihapus otomatis; tidak ada perubahan database. Hapus runner/helper/tests/docs bila harus membatalkan persiapan ini.
- Langkah berikutnya: rerun dry-run setelah perbaikan agregator, verifikasi reason counts bukan `undefined`, rekonsiliasi semua aggregate evidence, lalu siapkan retry/resume checkpoint di PostgreSQL disposable sebelum migration writer.

## 2026-12-01 WIB — Rekonsiliasi hasil dry-run penuh dan reason quarantine

- Phase: Phase 3A — source scan lengkap tervalidasi; migration writer dan checkpoint DB runner belum dibuat.
- Tindakan/file: menjalankan ulang `bun run migration:legacy:dry-run` setelah memperbaiki agregator reason/flag; memvalidasi kembali evidence privat yang dibuat runner; memperbarui `docs/Phase-3A-Migration-Readiness.md` dan Handover.
- Database target: registered snapshot MySQL terenkripsi dipulihkan sementara ke container 8.0.46 dengan `network=none`, tmpfs, binary log disabled; `dompis_v3` hanya dibaca untuk Workzone (394 row). 0 source mutation, 0 target ticket writes, 0 record persisten terdampak. Container dihentikan setelah sukses.
- Evidence privat (tidak di-commit): `~/Library/Application Support/DOMPIS v3/Snapshots/dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7/ticket-dry-run-1796091400240.json`, permission mode 0600. Hanya count, quality reason codes, snapshot fingerprint, dan schema metadata; tidak memuat row payload.
- Hasil aktual: snapshot `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7`; manifest fingerprint `e4d09575c6cbd0e81cce9eae67e5b13e9385b911ccb1b6d6ceb3dd16bbf3b804`; source ticket count 1,108,814; ticket columns 84; schema SHA-256 `a5bc1b12b6c7301aacec9c830c987f815793fac13734926118214df2238481ca`; high-water ID 114851586; `processedRows=archiveValidatedRows=1108814`; 1,108,772 normalized core candidates; 42 invalid incidents with `invalid_characters`; normalized collision groups 0. Quality counts: 7,171 unmapped Workzone, 16 blank Workzone, 409 closed-before-reported, 9,975 closed-without-closed-at, 8 missing report time, 10,057 open-with-legacy-closed-at, 7 resolved-before-reported, 9 unknown status. The evidence JSON was re-read through a sanitizer and its reason count verified as `invalid_characters:42`.
- Hasil tes aktual: full snapshot dry-run exit 0. `bun --no-env-file test packages/db/src/legacy-ticket-snapshot-page.test.ts packages/db/src/legacy-ticket-batch-transform.test.ts packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-core.test.ts` lulus (17 tests, 68 assertions); direct strict TypeScript check for the runner lulus; `bun run typecheck` lulus (web 0 error/0 warning, API, worker); runner bundling lulus; `git diff --check` lulus sebelum update dokumen ini.
- Batas hasil: ini membuktikan snapshot read/page/84-field archive shape dan core incident/workzone transform, bukan final 84-field target projection, source_vlookup type1/type2 application, disposition/archive encryption DB, UUIDv7 old-ID mapping, master/user import, access-set parity, checkpoint resume, or write/replay/idempotency.
- Risiko/kendala: invalid incidents tidak boleh dibuat canonical ticket; archive/quarantine writer masih perlu menyimpan alasan dan seluruh 84 original values. 7,171 unmapped rows tetap tak boleh diberi scope Workzone.
- Rollback: hanya container sementara yang dihentikan otomatis; tidak ada data database yang perlu di-rollback. Jangan hapus artefak private sampai evidence/backup retention workflow mendokumentasikan pemindahannya.
- Langkah berikutnya: audit row/master counts and schema on the authorized local `dompis_v3` target, verify migration login/grants and snapshot-to-target master/scope parity; then design/run transactional checkpoint replay against an isolated PostgreSQL target before any persistent migration writer.

## 2026-12-01 WIB — Audit ulang role, journal, dan schema PostgreSQL lokal

- Phase: Phase 3A — target readiness audit; belum menjalankan ETL atau write ticket.
- Tindakan/file: menjalankan query metadata dan aggregate read-only pada `dompis_v3`; membandingkan katalog PostgreSQL dengan Drizzle journal, migration 0006 dan `docs/Database-Access.md`; memperbarui `docs/Phase-3A-Migration-Readiness.md` dan Handover.
- Database target: local PostgreSQL 18.7 `dompis_v3`, session `pakbreng` (SUPERUSER); seluruh query di dalam transaksi `READ ONLY`, statement timeout 15 detik; 0 record berubah.
- SQL tersanitasi: `BEGIN READ ONLY; SELECT ... FROM pg_roles/information_schema/pg_constraint/drizzle.__drizzle_migrations; ROLLBACK;` Tidak ada credential atau nilai ticket/customer dibaca.
- Hasil aktual: target berisi 4 regions, 2 areas, 17 branches, 132 service areas, 394 workzones, 4,099 users, 0 user scopes, 135 source_vlookup, 3 demo tickets, dan 0 ticket legacy archive; terdapat 6 journal entries. Role `dompis_api` non-superuser dan tidak mempunyai hak DDL/role/database/BYPASSRLS; `dompis_archive_writer` dan `dompis_backup_operator` tersedia sebagai NOLOGIN; `dompis_worker` NOLOGIN; tidak ada membership role `dompis_%` yang ditemukan. Tidak ada `dompis_migrate` role. API hanya memiliki ticket SELECT; archive writer memiliki INSERT payload dan SELECT atas kolom rekonsiliasi (legacy ID, ticket ID, row hash), tidak memiliki SELECT payload; backup operator memiliki SELECT payload.
- Discrepancy/blocker: journal mencatat enam migration termasuk 0006, tetapi katalog `tickets` masih memiliki `gaul_count`, `reported_by`, `detail`, dan `tickets_lifecycle_closed_date_check`, yang seharusnya dihapus oleh `0006_retire_unused_ticket_fields.sql`. Jangan menganggap journal membuktikan DDL berhasil; selidiki cara drift ini terjadi dan buat rekonsiliasi yang dapat diverifikasi sebelum ETL. Tidak ada dedicated migration checkpoint table; `sync_checkpoints` adalah kandidat yang sudah ada. Role ETL login juga belum tersedia. Data target persistent dan mengandung demo data, bukan disposable.
- Hasil pengujian: kedua query audit read-only selesai tanpa menulis. Satu percobaan query metadata awal menggunakan nama kolom `role_name` yang salah dan berhenti pada statement itu; transaksi read-only terputus tanpa efek. Query koreksi berhasil. `git diff --check` dan regression tests dijalankan terpisah setelah catatan ini.
- Keputusan teknis: tidak menjalankan migrasi DDL atau menambah role. Perbedaan journal/catalog diperlakukan sebagai blocker, bukan diperbaiki manual pada target. Checkpoint candidate tetap `sync_checkpoints` dengan stream `legacy_migration:<snapshot-id>` sesuai desain Migration.md, menunggu rehearsal terbatas.
- Risiko: migration journal dapat tidak merepresentasikan keadaan schema aktual; meneruskan importer akan gagal atau melanggar invariant tanpa rekonsiliasi. API role `dompis_api` berbeda batas aksesnya dengan owner/admin. Archive payload tetap PII berpotensi sensitif dan key/recovery live write belum terverifikasi.
- Rollback: tidak ada perubahan DB; tidak diperlukan. Untuk perubahan schema berikutnya gunakan backup lokal terverifikasi, target guard, diff metadata pre/post, dan forward/restore runbook.
- Langkah berikutnya: cari bukti penyebab drift antara migration journal, SQL migration, dan schema saat provision; validasi isi target kolom sebelum 0006 hanya jika diperlukan dan tersanitasi. Setelah drift diselesaikan, jalankan migration/constraint test pada PostgreSQL disposable, validasi role login dan checkpoint replay, lalu baru pertimbangkan writer snapshot dengan count/predicate serta rollback yang eksplisit.

### Koreksi audit journal/schema — 2026-12-01 WIB

Enam entry pada `drizzle.__drizzle_migrations` mewakili migration `0000` sampai `0005`; file `0006_retire_unused_ticket_fields.sql` adalah migration ketujuh dan memang belum tercatat. Karena itu keberadaan `gaul_count`, `reported_by`, `detail`, dan constraint `tickets_lifecycle_closed_date_check` sesuai dengan keadaan sebelum 0006, bukan schema drift. Pemeriksaan katalog aktual menemukan 3 ticket rows; prasyarat 0006 menghasilkan 0 row dengan `gaul_count IS NOT NULL`, 0 row dengan `reported_by IS NOT NULL`, dan 0 row dengan `detail <> '{}'::jsonb`. Migration belum dijalankan: penghapusan kolom adalah DDL destruktif dan tetap memerlukan approval khusus serta backup terverifikasi. Catatan audit di atas yang menyebut “enam entry termasuk 0006” dan schema drift dicantumkan sebagai temuan awal yang telah dikoreksi oleh bukti ini.

Tes tindak lanjut setelah audit: `bun --no-env-file test packages/db/src/legacy-migration-manifest.test.ts packages/db/src/legacy-migration-checkpoint.test.ts packages/db/src/legacy-ticket-batch-identity.test.ts packages/db/src/legacy-ticket-snapshot-page.test.ts packages/db/src/legacy-ticket-batch-transform.test.ts packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-core.test.ts` lulus, 32 tests / 89 assertions. `git diff --check` lulus. Tidak ada database write.

### Rehearsal aman migration 0006 — 2026-12-01 WIB

- Tindakan/file: jalankan file SQL migration 0006 pada TEMP table di dalam transaksi, bukan pada `public.tickets`; dokumentasikan bukti di `docs/Migration-Validation.md` dan Handover.
- Target: sesi lokal `dompis_v3`, tetapi seluruh DDL menyentuh hanya TEMP `tickets` dengan `search_path` temporary-first; transaksi berakhir `ROLLBACK`, tidak ada persistent DDL/DML.
- Perintah tersanitasi: `psql -X -d dompis_v3 -v ON_ERROR_STOP=1 -c "BEGIN; CREATE TEMP TABLE tickets (...matching retirement constraints...); INSERT ...;" -f packages/db/drizzle/0006_retire_unused_ticket_fields.sql -c "SELECT catalog assertions; ROLLBACK;"`.
- Hasil aktual: percobaan pertama gagal karena fixture tidak mendefinisikan dua constraint lain yang juga di-drop oleh SQL migration (`tickets_gaul_count_check`, `tickets_detail_object_check`); koneksi berhenti dan transaksinya otomatis rollback. Fixture diperbaiki untuk mencerminkan constraint aktual. Percobaan kedua menjalankan `DO` sukses; catalog assertion menghasilkan `retired_columns_removed=true` dan `retired_constraint_removed=true`; diakhiri `ROLLBACK`.
- Hasil test lainnya: rangkaian 7 file test migrasi/transform lulus 32 tests / 89 assertions; `git diff --check` lulus setelah penambahan catatan. Aggregate preflight pada persistent table menunjukkan tiga demo tickets dengan nol nilai non-null/ nonempty pada tiga kolom pensiun.
- Keputusan/risiko: file migration menjalankan operasi yang ditujukan ke TEMP relation pada koneksi ini dan sukses pada fixture shape yang sesuai. Migration belum diaplikasikan ke `public`; ini tidak menggantikan backup atau persetujuan untuk destructive DDL. Tetap pastikan schema owner dan backup restore sebelum eksekusi persistent.
- Rollback: transaksi test sudah di-rollback oleh perintah; tidak ada perubahan DB persisten. Percobaan pertama yang berhenti pada error juga otomatis rollback saat koneksi tutup.
- Langkah berikutnya: siapkan approval/backup gate untuk migration 0006, lalu audit serta implementasikan source_vlookup projection pada dry-run tanpa mengubah arsip sumber; setelah itu bangun runner write yang role-restricted dengan manifest/checkpoint dan crash replay.

## 2026-12-01 WIB — Profil klasifikasi `source_vlookup` terhadap ticket historis

- Phase: Phase 3A — validasi klasifikasi snapshot tanpa target write.
- Tindakan/file: menambah decoder/query terbatas untuk 135 baris `source_vlookup` (`packages/db/src/legacy-source-vlookup-snapshot.ts` + test); menambah agregator parity ticket type yang memakai resolver dan classifier bersama (`packages/db/src/legacy-ticket-classification-audit.ts` + test); menghubungkan keduanya ke `scripts/legacy-ticket-snapshot-dry-run.ts`; ekspor helper dari `packages/db/src/index.ts`; memperbarui `docs/Migration-Validation.md`, `docs/Legacy-Field-Mapping.md`, `docs/Phase-3A-Migration-Readiness.md` dan Handover.
- Database target: MySQL snapshot terdaftar `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7`, dipulihkan ke MySQL 8.0.46 network-isolated/tmpfs; PostgreSQL lokal `dompis_v3` hanya dibaca untuk 394 Workzone UUID/name. 0 source/target business write; 0 record persisten berubah.
- Perintah tersanitasi: `bun run migration:legacy:dry-run` (dengan akses lokal Docker/Keychain yang disetujui); query statis hanya memilih `value_id`, `jenis_tiket`, `customer_type_key`, `jenis_tiket_2_val`, `realm_b2b`, `flag_1`, dan ticket page allowlist. Output hanya hitungan agregat.
- Hasil aktual: checksum/schema dan 12 tabel terverifikasi; catalog 135/135, ticket 1,108,814/1,108,814, 84 source columns, high-water ID 114,851,586, 0 normalized incident collision groups, 42 invalid incidents (`invalid_characters`), archive shape valid seluruhnya. Klasifikasi: pasangan kandidat sama dengan stored history 965,364 dan berbeda 143,450; type 1 sama 1,042,569 / beda 66,245 / stored kosong 36,124; type 2 sama 968,203 / beda 140,611 / stored kosong 56; 9,363 baris memiliki perbedaan `RESELLER`→`INDIBIZ` (dapat overlap dengan selisih lain); reason counts `catalog=591,164`, `catalog_miss=157,652`, `override=320,863`, `unsupported_route=39,135`. Runner sekarang memberi status `review_required` bila ada pair difference. Agregat tersanitasi disimpan mode 0600 di direktori snapshot privat, tidak masuk repository.
- Interpretasi/batas: ini membandingkan kandidat saat ini langsung dengan dua kolom lama yang tersimpan. Ini berbeda dari parity sebelumnya terhadap evaluator classifier v2 (1,097,734/1,108,814), bukan konflik hitungan: baseline evaluasinya berbeda. Snapshot tidak memiliki `C_DESCRIPTION_SERVICEID`; kandidat DATIN tier diberi NULL sesuai batas profil lama. Perbedaan stored value bukan izin mengubah history; gunakan archive dan selesaikan field disposition/provenance sebelum menulis kandidat ke target.
- Hasil pengujian: 21 tests / 79 assertions lulus untuk lookup decoder, sanitasi audit, page, archive, core dan batch. Strict TypeScript check runner lulus; `bun run typecheck` lulus (web 0 error/0 warning, API, worker); full dry-run kedua exit 0; `git diff --check` lulus setelah catatan ini.
- Kendala/risiko: kandidat-vs-history masih berbeda untuk 143,450 pasangan; hasil profile tidak menetapkan apakah perbedaan karena legacy data, manual changes, atau classifier inputs. `C_DESCRIPTION_SERVICEID` absent dari snapshot. Ini bukan write-ready typed projection dan tidak menjalankan archive encryption/persistence.
- Rollback: hapus helper audit dan snapshot loader, ekspor, serta dry-run classification integration/docs delta; tidak ada rollback database. Source snapshot/evidence privat tidak diubah.
- Langkah berikutnya: putuskan implementasi migrasi untuk `jenis_tiket_1/2` sebagai nilai kandidat berbasis aturan v2 yang sudah disetujui sambil mempertahankan nilai stored di archive, lalu lanjutkan projection manifest dan encrypted archive writer dengan UUIDv7/row disposition; sebelum persistent write, tutup role migration dan checkpoint transaction/replay gates.

### Verifikasi akhir dry-run klasifikasi — 2026-12-01 WIB

Setelah menambah rekonsiliasi invariant (classification `rows`, pair match+difference, dan masing-masing type match+difference harus sama dengan jumlah ticket yang dibaca), snapshot dry-run final selesai exit 0 dan menghasilkan kembali hitungan persis: pair 965,364/143,450, type 1 1,042,569/66,245, type 2 968,203/140,611, classification rows 1,108,814, catalog rows 135, 0 incident collisions, 42 invalid incidents, dan 1,108,814 archive rows tervalidasi. Status final `review_required`. Tidak ada source/target business write. Evidence aggregate-only tersimpan private dengan mode 0600; jangan salin ke Git.

Validasi tambahan: `bun build scripts/legacy-ticket-snapshot-dry-run.ts --target=bun --outdir=/private/tmp/dompis-dry-run-build-check` lulus; `git diff --check` lulus. Percobaan broad `bun --no-env-file test packages/db/src packages/contracts/src` mengembalikan 117 pass dan dua error pada `audit.test.ts`/`authorization.test.ts` karena keduanya memerlukan `DATABASE_URL`; tidak diset karena target `dompis_v3` persistent dan bukan DB integration disposable. Tidak ada sesi test database dibuat. Suite terarah dan full workspace typecheck di atas lulus.

## 2026-12-01 WIB — Tambahkan source_vlookup projection helper untuk ETL

- Phase: Phase 3A — domain projection dan snapshot audit; writer PostgreSQL belum diimplementasikan.
- Tindakan/file: menambah `packages/db/src/legacy-ticket-type-projection.ts` dan test untuk memetakan field fakta legacy ke shared v2-compatible candidate classifier; refactor `legacy-ticket-classification-audit.ts` agar memakai helper yang sama; mengekspor helper; mengekspor tipe classifier dari `packages/contracts/src/index.ts`; menambahkan ADR-072 dan memperbarui `Legacy-Field-Mapping.md`, `Migration-Validation.md`, `Phase-3A-Migration-Readiness.md`, Handover.
- Database target: source snapshot MySQL terdaftar, restore MySQL 8.0.46 terisolasi/networkless/tmpfs; PostgreSQL lokal `dompis_v3` hanya dibaca untuk Workzone map. Semua perubahan database persisten: 0.
- Keputusan: untuk kolom canonical `tickets.jenis_tiket_1/2`, gunakan classifier bersama dan `source_vlookup` dari snapshot yang sama; exact legacy type values tetap tersimpan dalam encrypted archive. Rule classifier memakai explicit `NULL` untuk `C_DESCRIPTION_SERVICEID` yang tidak ada di snapshot. Source MySQL tidak dikoreksi.
- Hasil pengujian: projection unit cases untuk B2C lookup, B2B realm/DATIN K3 fallback, dan invalid type lulus. Test gabungan 5 file lulus (13 tests, 65 assertions); direct strict TypeScript check, workspace `bun run typecheck` (web 0 error/0 warning, API/worker), runner bundling, dan `git diff --check` lulus. Full snapshot dry-run final exit 0: 1,108,814/1,108,814 rows, 135/135 lookup rows, exact count/high-water, 0 normalized incident collision groups, archive validated 1,108,814, classification pairs 965,364 match / 143,450 differ from legacy stored types, type 1 matches/differences 1,042,569/66,245, type 2 968,203/140,611, 42 invalid incidents (`invalid_characters`). Candidate-vs-stored difference is the documented reconciliation baseline; `sourceValidationStatus=validated` because row accounting completed and no normalized collisions were found.
- Batas/risiko: this helper only projects type 1/type 2; it is not a complete target ticket row. `kpi_seg` has no approved implemented projection yet; operational bucket and other field transforms, encrypted archive storage/key recovery, incident collision dispositions, legacy ID→UUIDv7 mapping, checkpoint/replay writer, migration login and user-scope parity remain open. Invalid incident rows still require retained archive/quarantine disposition.
- Rollback: revert the helper, exports/refactor, ADR-072, and documentation changes; no database rollback.
- Langkah berikutnya: implementasikan canonical ticket projection incrementally from approved field rules, starting with `kpi_seg` contract gap and field-level null/date handling; do not connect a persistent writer until migration role, archive key/recovery, UUID mapping, disposition accounting and checkpoint atomicity are exercised with a restricted role on disposable PostgreSQL.

## 2026-12-01 WIB — Perjelas nama lokal pada helper klasifikasi

- Phase: Phase 3A — helper proyeksi dan audit klasifikasi; writer migrasi belum dibuat.
- Tindakan/file: mengganti nama variabel lokal yang terlalu umum pada `legacy-ticket-type-projection.ts`, `legacy-ticket-classification-audit.ts`, dan `legacy-source-vlookup-snapshot.ts` menjadi `sourceVlookupResolver`, `ticketTypeFacts`, `ticketTypeCandidate`, `projectedTicketType`, `sourceValue`, dan `parsedSnapshotRow`. Tidak mengubah kontrak atau perilaku.
- Database target: tidak ada koneksi database pada tindakan ini; perubahan database 0.
- Hasil pengujian aktual: 16 test terarah lulus dengan 78 assertions; `bun run typecheck` lulus (Svelte 0 error/0 warning, API dan worker lulus); `git diff --check` lulus.
- Keputusan teknis: nama generik diganti bila domain variable bisa disebut langsung; istilah standar koleksi seperti `sourceRows` dan `outputLines` dipertahankan karena konteksnya eksplisit.
- Kendala/risiko: Phase 3A tetap terbuka; ticket projection selain klasifikasi, KPI segment, encrypted archive persistence/key recovery, disposition, UUID mapping, restricted checkpoint/replay dan writer belum diselesaikan. Keputusan `kpi_seg` yang ditanyakan sebelumnya masih menunggu jawaban.
- Rollback: kembalikan rename pada tiga helper; tidak ada perubahan data atau schema.
- Langkah berikutnya: lanjutkan proyeksi canonical ticket berbasis mapping yang sudah disetujui dan dokumentasikan field yang masih memerlukan keputusan bisnis, tanpa menulis ke database persisten.

## 2026-12-01 WIB — Audit nama classifier dan transform batch

- Phase: Phase 3A — konsolidasi projection helper; writer migrasi belum dibuat.
- Tindakan/file: memperjelas parameter dan variabel pada `packages/contracts/src/ticket-type-candidate.ts`, `packages/db/src/legacy-ticket-batch-transform.ts`, dan `packages/db/src/legacy-ticket-core.ts`. Contohnya `ticketTypeFacts`, `sourceVlookupResolver`, `normalizedCustomerSegment`, `isBusinessToConsumerTicket`, `createTicketTypeOverrideCandidate`, `sourceRow`, dan `transformedCoreTicket`. Perubahan hanya rename tanpa perubahan aturan.
- Database target: tidak ada koneksi database; perubahan persisten 0 record/schema.
- Hasil pengujian aktual: 22 test pada classifier, lookup, projection, audit, batch transform, dan timestamp core lulus dengan 96 assertions; `bun run typecheck` lulus (Svelte 0 error/0 warning, API dan worker lulus); pencarian residu nama lama serta `git diff --check` lulus.
- Keputusan teknis: istilah domain dieja secara eksplisit; nama yang menjadi bagian kontrak publik tidak diubah kecuali parameter fungsi internal. Tidak ada business rule yang diubah.
- Kendala/risiko: kpi_seg dan field-level complete ticket projection masih perlu diselesaikan; encrypted archive masih primitive murni dan belum punya key provider/persistence/recovery; checkpoint/ETL writer belum dibuat.
- Rollback: revert rename dalam tiga file sumber; tidak perlu rollback data atau schema.
- Langkah berikutnya: selesaikan gate transform yang memiliki dasar dokumentasi terlebih dahulu, lalu siapkan migrasi data hanya setelah validasi aturan dan role/backup yang dibutuhkan.

## 2026-12-01 WIB — Validasi build dan ketersediaan lint

- Phase: Phase 3A — validasi perubahan helper; writer migrasi belum dibuat.
- Tindakan/file: menjalankan pemeriksaan produksi workspace dan memeriksa script root. Tidak ada file aplikasi berubah pada tindakan validasi ini; catatan handover ini menambahkan hasil aktual.
- Database target: tidak ada database yang diakses; perubahan data 0.
- Command dan hasil aktual: `bun run build` lulus untuk SvelteKit static build dan bundle API (472 modules). `bun run lint` tidak dapat dijalankan sebagai lint project: root `package.json` tidak mendefinisikan script `lint`, sehingga Bun menjalankan executable eksternal bernama `lint` yang menolak pemanggilan dengan usage exit code 2. Tidak ada file yang diubah oleh percobaan tersebut. `bun run typecheck` dan 22 test terarah lulus pada validasi sebelumnya.
- Keputusan teknis: tidak menambahkan tool/lint config hanya untuk menghilangkan status tersebut; belum ada konvensi lint project di package/lockfile. Ini dicatat sebagai celah tooling untuk fase engineering quality, bukan temuan lint source.
- Kendala/risiko: quality gate lint belum tersedia; build menunjukkan hasil bundling saja, tidak menggantikan lint atau migration integration test.
- Rollback: tidak diperlukan; build output berada pada direktori build yang diabaikan Git. Tidak ada rollback database.
- Langkah berikutnya: lanjutkan validasi transform yang dapat dilakukan dengan fixture sintetis, dan pertimbangkan konfigurasi lint terpadu hanya jika fase/tooling scope menetapkan ESLint/Biome dan aturan yang dipakai.

## 2026-12-01 WIB — Implementasi proyeksi KPI segment dan audit snapshot

- Phase: Phase 3A — projection rules and source reconciliation; persistent migration writer remains unimplemented.
- Tindakan/file: menambah `packages/contracts/src/ticket-kpi-segment.ts` beserta golden tests; menggabungkan `kpiSegment` ke hasil `legacy-ticket-type-projection`; menambah audit agregat candidate/stored `kpi_seg` di `legacy-ticket-classification-audit`; memperluas invariant/output `scripts/legacy-ticket-snapshot-dry-run.ts`; mengubah `Decision-Log.md` (ADR-073), `Business-Rules.md`, `PRD.md`, `Legacy-Field-Mapping.md`, dan `Phase-3A-Migration-Readiness.md` untuk menyelaraskan aturan dan menghapus wording yang menyebut keputusan masih terbuka.
- Database target: MySQL snapshot terdaftar dipulihkan ke container MySQL 8.0.46 networkless/tmpfs; PostgreSQL lokal `dompis_v3` dibaca read-only untuk daftar Workzone. Tidak ada source/target business writes. Evidence aggregate-only tersimpan privat dengan mode 0600.
- Keputusan teknis: input segmen ialah canonical type 2 dari snapshot-pinned `source_vlookup`; type aliases berasal dari katalog legacy v2. Netral eksplisit menang dulu; `PERMINTAAN` memakai DCS/PL-TSEL untuk B2C dan lainnya B2B; type kosong/unrecognized menghasilkan v3 `unknown`. NOSSA numeric `Segment` dan stored legacy `kpi_seg` tidak dipakai sebagai input. Nilai historis tetap di encrypted archive.
- Hasil pengujian aktual: 74 contract tests/263 assertions lulus; 51 test `legacy-*.test.ts`/138 assertions lulus; 28 combined projection tests/121 assertions lulus; `bun run typecheck`, `bun run build` (web static + API 473 modules), strict Bun-target runner typecheck, runner bundle 16 modules, dan `git diff --check` lulus. `bun run lint` tidak tersedia pada root package (catatan di entri sebelumnya).
- Hasil dry-run snapshot awal: 1,108,814/1,108,814 rows diproses, 135 lookup rows, 0 incident collision, semua archive shape tervalidasi, 42 incident invalid (`invalid_characters`), tanpa write. Hasil classification awal: candidate KPI segment b2c 780,770 / b2b 128,804 / netral 199,219 / unknown 21; stored legacy b2c 433,462 / b2b 441,932 / netral 233,420; match 690,524 dan beda 418,290. Hasil ini **preliminary**, karena beberapa alias lookup ditambahkan setelah scan dimulai.
- Status saat handover ini ditulis: dry-run kedua dengan alias classifier terbaru sudah restore snapshot, memvalidasi metadata, katalog 135 rows dan collision query; scan ticket masih berjalan. Jangan gunakan angka awal sebagai final reconciliation sampai dry-run kedua selesai.
- Kendala/risiko: selisih besar candidate-vs-stored membandingkan rule v3 runtime dengan historical generated values; bukan izin untuk mengubah MySQL. Lengkapi final counts dan jelaskan selisihnya sebelum historical writes/report publication. Full canonical ticket mapping, protected archive persistence/key recovery, final disposition, old ID→UUIDv7 mapping, migration role, checkpoint/replay writer dan isolated rollback rehearsal masih terbuka.
- Rollback: revert helper/tests/exports, dry-run integration, ADR-073 dan dokumentasi terkait; tidak perlu rollback DB karena tidak ada persistent write.
- Langkah berikutnya: selesaikan scan kedua dan catat hasilnya; lanjutkan proyeksi field canonical lainnya dengan mapping yang telah diverifikasi, kemudian kunci exact row disposition dan archive recovery sebelum merancang/menjalankan writer.

## 2026-12-01 WIB — Isolasi tes database dan rehearsal migration PostgreSQL bersih

- Phase: Phase 3A — validasi schema/migration dan perlindungan test database; writer ETL legacy belum dimulai.
- Tindakan/file: menambah `packages/db/src/test-database-guard.ts` beserta empat unit test; mengganti guard target database di `packages/db/src/audit.test.ts`, `packages/db/src/authorization.test.ts`, serta lima tes API (`auth`, `audit`, `users`, `organization-impact`, `organization-move`) agar memakai aturan yang sama; mencatat bukti di `docs/Migration-Validation.md` dan mengoreksi status serta next action pada `docs/Phase-3A-Migration-Readiness.md`.
- Database target: membuat database scratch lokal `dompis_v3_test_phase3a_20261201`, menerapkan schema di sana, lalu menghapusnya setelah tes. `dompis_v3` tidak disentuh. Tidak ada akses ke MySQL sumber dalam tindakan ini.
- Perintah tersanitasi: `MIGRATION_DATABASE_URL=<local-scratch-postgresql-url> bun run db:migrate`; `DATABASE_URL=<same-scratch-url> DOMPIS_TEST_DATABASE_NAME=dompis_v3_test_phase3a_20261201 bun --no-env-file test`; `psql -X -d dompis_v3_test_phase3a_20261201 ...` untuk katalog; `dropdb dompis_v3_test_phase3a_20261201` setelah verifikasi. Tidak ada credential yang dicatat.
- Hasil aktual: seluruh tujuh migration `0000`–`0006` berhasil pada DB kosong; katalog menunjukkan 20 public base tables, tujuh migration journal rows, native `uuidv7()` tersedia, tiga retired ticket columns tidak ada, dan 16 constraint pada archive. Full suite lulus: 144 tests / 598 assertions di 41 file. `bun run typecheck`, `bun run build`, dan `git diff --check` lulus. Empat tes guard memastikan database persisten, nama tak cocok, host remote, dan URL malformed ditolak.
- Kegagalan awal yang relevan: koneksi TCP gagal sebab server lokal hanya mendengarkan Unix socket; koneksi socket dalam sandbox ditolak; setelah memakai jalur socket dengan akses lokal yang disetujui, migration dan suite berhasil. Satu test run awal menolak URI socket tanpa hostname valid; tidak ada test yang berjalan dari percobaan itu. Semua fixture API/DB berhasil pada run final dan dikurung transaksi.
- Keputusan teknis: test database harus berupa DB lokal yang namanya diberi eksplisit melalui `DOMPIS_TEST_DATABASE_NAME`, cocok persis dengan path `DATABASE_URL`, dan mengikuti `dompis_v3_test_` prefix. Helper tidak menciptakan atau mengosongkan DB. Migration scratch dijalankan sebagai owner, sehingga bukti ini mengonfirmasi clean-install, bukan kelayakan hak akses ETL least-privilege.
- Risiko/blocker: Phase 3A tetap terbuka. Belum ada importer source-to-target yang utuh, mapping semua kolom target, disposition persisten untuk 42 incident invalid, per-row UUID stabil dan archive pairing, pemulihan key enkripsi, atau migrasi user-scope tervalidasi. DDL 0006 di `dompis_v3` juga belum diaplikasikan; rehearsal scratch tidak menggantikan approval/backup untuk perubahan tersebut.
- Rollback: DB scratch sudah dihapus; perubahan source test guard dapat dibatalkan dengan revert file/helper tersebut dan mengembalikan guard lama, tanpa perubahan DB aplikasi. Tidak ada data rollback.
- Langkah selanjutnya: selesaikan typed source-to-ticket field map dan disposition planner; integrasikan candidate ticket + encrypted archive + UUID mapping + checkpoint di satu transaksi pada DB disposable dan role terbatas; lakukan crash/replay/reconciliation, lalu lanjutkan validasi pengguna/scope dan backup/recovery gates. Jangan klaim Phase 3A selesai sebelum MV01–MV15 serta ORG-M01–ORG-M06 yang berlaku memiliki bukti.

### Koreksi hasil akhir guard dan suite — 2026-12-01 WIB

Saat meninjau URL test, ditemukan `host`/`hostaddr` query parameter dapat mengoverride tujuan koneksi walau hostname URL tampak lokal. Test-first regression ditambahkan; versi awal guard gagal pada kasus `host` remote, lalu guard diperketat untuk menolak `hostaddr` dan `host` yang bukan direktori Unix socket lokal. Lima unit test guard lulus. Migration dijalankan ulang pada scratch baru; full suite final lulus 145 tests / 600 assertions di 41 file. Pemeriksaan katalog: 20 public base tables, tujuh migrations, `uuidv7()` tersedia, nol retired columns, 16 archive constraints; tidak ada audit fixture tersisa. Scratch DB kembali dihapus. `bun run typecheck`, `bun run build` (API 473 modules) dan `git diff --check` lulus. `dompis_v3` tetap 3 tickets, 0 archives, enam migration entries; pemeriksaan dilakukan pada transaksi read-only lalu rollback. Dokumentasi `Migration-Validation.md` dan `Phase-3A-Migration-Readiness.md` diperbarui agar memakai hitungan final ini; status drift enam tipe diperbarui menjadi partial karena inventory dan source archive shape sudah terbukti, sementara transform typed tetap terbuka. Tidak ada perubahan DB persistent; rollback source cukup mengembalikan helper dan pemanggilannya, rollback data tidak diperlukan. Phase 3A tetap terbuka dengan gap importer, mapping/disposition lengkap, key recovery, persistent restricted role dan row-level migration reconciliation.

## 2026-12-01 WIB — Phase 3A, transaksi importer pertama

- Jalur baru pada scripts/legacy-ticket-import-rehearsal.ts, packages/db/src/legacy-ticket-import-page.ts dan legacy-ticket-attributes.ts menghubungkan reader snapshot, klasifikasi, arsip AES-GCM, ID lama dan checkpoint. Dokumen Migration-Validation menjelaskan target, key dan persiapan login. Audit/runner dry-run menghitung kesesuaian operational_bucket. Raw history tetap memakai encoder 84 field.
- Sasaran uji dompis_v3_test_import_page_31482 di PostgreSQL lokal. Perintah tersanitasi berupa db:migrate dan bun test pada URL scratch. Uji transaksi dengan satu tiket valid dan satu incident invalid lulus 9 assertion termasuk pemulihan arsip, replay, konflik, pemetaan dan checkpoint. Fixture dibersihkan. Dua suite klasifikasi dan suite transform lulus 12 tes. Pemeriksaan TypeScript strict runner lulus. Inspeksi read-only dompis_v3 menunjukkan tiga tiket dan nol nilai yang menghalangi 0006.
- Nilai status_date tanpa offset ditandai sampai zona waktu historis dikonfirmasi. Salinan snapshot dipulihkan di MySQL terisolasi untuk audit agregat. Belum ada write historis ke dompis_v3. Pemetaan TTR, privilege operator, backup/recovery dan verifikasi importer dengan snapshot penuh masih terbuka. Revert perubahan runner, helper, pengujian dan docs untuk rollback kode. Ulangi dengan role terbatas sebelum menerapkan ke target persisten.

Validasi lanjutan pada database scratch menghasilkan 147 tes lulus dengan 610 assertion. Dry-run bucket selesai exit 0 pada 1.108.814 baris. Perbandingan label langsung menghasilkan 523.268 cocok dan 585.546 berbeda, termasuk label lama NULL yang dibandingkan dengan nilai eksplisit v3. Baseline laporan 325.328 memakai konvensi berbeda (NULL ditampilkan sebagai unknown). Kedua angka memiliki arti yang berbeda. Ada 42 incident invalid dan nol tabrakan setelah normalisasi. Scan dimulai sebelum perubahan pada transform atribut, sehingga angka ini membuktikan proyeksi bucket saja. Data historis persisten yang ditulis 0. Scratch hanya dipakai untuk fixture. Tahap berikut memerlukan recovery key di luar host, pembuktian mapping waktu dan perhitungan SLA, serta eksekusi writer terbatas. Perubahan belum di-commit.

Penutupan validasi kode: typecheck workspace sempat menemukan callback tanpa tipe di test importer. Setelah anotasi ditambahkan, typecheck web/API/worker, build dan git diff --check lulus. Database scratch dompis_v3_test_import_page_31482 sudah dihapus. Pemulihan arsip penuh dari salinan kunci terpisah masih perlu dibuktikan.

## 2026-12-01 WIB — Tetapkan interpretasi WIB untuk timestamp dan tunda recovery arsip sampai persiapan produksi

- Phase: Phase 3A — keputusan interpretasi waktu ditutup; importer historis dan acceptance data tetap terbuka.
- Tindakan/file: memperbarui `packages/db/src/legacy-ticket-batch-transform.test.ts`, `docs/Legacy-Field-Mapping.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Migration-Validation.md`, `docs/Decision-Log.md`, dan catatan handover ini. Kode `projectLegacyTicketAttributes` sudah menerapkan WIB untuk `status_date` dan `booking_date`; helper parser bersama sudah menerapkan WIB bila timestamp tanpa offset.
- Database target: tidak mengakses database pada tindakan ini; 0 record terdampak, tidak ada credential/key dibaca atau ditulis.
- Hasil pengujian aktual: pemeriksaan awal yang juga menjalankan importer integration test berhenti pada target guard dengan `test_database_target_rejected` karena tidak diberikan database scratch yang eksplisit. Tidak ada database yang disentuh. Sesudah memperbaiki assertion yang masih mengharapkan `status_date_timezone_unverified`, `bun test packages/contracts/src/source-timestamp.test.ts packages/db/src/legacy-ticket-batch-transform.test.ts` lulus 9 tes/23 assertion. `bun run typecheck` melaporkan 0 error dan 0 warning Svelte serta menjalankan typecheck API dan worker; `git diff --check` dijalankan pada rangkaian yang sama.
- Keputusan teknis: timestamp dari endpoint NOSSA/NOSSA-closed (`status_date`, `reported_date`, `resolve_date`) tanpa offset diperlakukan sebagai WIB (+07:00); offset eksplisit dihormati. Aturan yang sama berlaku untuk `status_date` dan `booking_date` legacy. Simpan instant dalam `timestamptz` dan pertahankan teks sumber di archive terenkripsi. `reported_date_dt` legacy tetap memakai bukti UTC yang sudah terdokumentasi. Prosedur pemulihan kunci arsip ditunda selama mesin hanya untuk development. Sebelum mengimpor archive historis sungguhan atau persiapan produksi, kunci operator yang dapat dipulihkan dan uji restore terisolasi wajib tersedia. Tes sintetis boleh menggunakan kunci sekali pakai.
- Risiko/blocker: Phase 3A belum selesai. Jangan menyimpan ciphertext archive historis sungguhan menggunakan kunci yang tidak dapat dipulihkan. Pemetaan seluruh kolom canonical, disposition seluruh baris, importer/checkpoint penuh, role migrasi terbatas, dan rekonsiliasi persisten masih terbuka.
- Rollback: perubahan ini hanya kode test dan dokumentasi; revert catatan/ADR/test expectation bila pemilik mengubah aturan. Tidak ada rollback database.
- Langkah selanjutnya: lanjutkan typed field projection dan row disposition planner dengan fixture sintetis; setelah rancangan baris lengkap, uji writer/checkpoint pada database scratch eksplisit. Recovery operasional tetap release gate, bukan blocker untuk pekerjaan development non-persisten.

## 2026-12-01 WIB — Samakan kontrak timezone pada blueprint

- Phase: Phase 3A — konsolidasi dokumentasi keputusan WIB; ETL data sungguhan tetap belum dijalankan.
- Tindakan/file: menyelaraskan `docs/Architecture.md`, `docs/Data-Contract.md`, `docs/Field-Mapping.md`, `docs/Phase-0D-Design-Readiness.md`, dan `docs/Legacy-Field-Mapping.md` dengan ADR-074. Memisahkan kebijakan aplikasi WIB yang dipilih pemilik dari spesifikasi formal NOSSA yang belum ditemukan.
- Database target: tidak ada database yang diakses; 0 record/schema berubah.
- Hasil aktual: `git diff --check` lulus. Pencarian seluruh dokumen blueprint tidak menemukan lagi enam frasa lama yang menyatakan offsetless status/booking hanya raw, tidak dikenal, atau wajib menunggu keputusan zona waktu.
- Keputusan teknis: offsetless endpoint `status_date`/`reported_date`/`resolve_date` diparse WIB; legacy `status_date`/`booking_date` mengikuti WIB; legacy `reported_date_dt` tetap UTC berdasarkan bukti snapshot. Timestamp dengan offset eksplisit tetap memakai instant dari offset tersebut. Archive menjaga representasi aslinya.
- Risiko/kendala: penyelarasan dokumentasi bukan bukti bahwa source adapter runtime sudah menyimpan timestamp; implementasi NOSSA sync masih Phase 3B. Format legacy booking non-ISO yang tidak didukung parser harus tetap diberi quality flag dan tidak boleh ditebak.
- Rollback: revert perubahan dokumentasi pada lima file tersebut jika ADR-074 diganti; tidak ada rollback database.
- Langkah selanjutnya: lanjutkan Phase 3A dari proyeksi typed field dan disposition lengkap. Setelah ETL selesai, implementasikan timestamp normalization dalam adapter Phase 3B dan uji fixture open/closed sintetis tanpa memanggil endpoint live.

## 2026-12-01 WIB — Simpan ticket manual sebagai quarantine archive

- Phase: Phase 3A — menutup disposition awal untuk ticket legacy manual; review kelayakan bisnis final tetap dibutuhkan bila snapshot memilikinya.
- Tindakan/file: menambah assertion integrasi pada `packages/db/src/legacy-ticket-import-page.test.ts`; mengubah `packages/db/src/legacy-ticket-import-page.ts` agar `is_manual=1` mendapat encrypted archive `quarantined` dengan alasan `manual_ticket_pending_eligibility_review`, tanpa insert ke canonical `tickets`; memperbarui `docs/Legacy-Field-Mapping.md`, `docs/Migration-Validation.md`, dan handover.
- Database target: PostgreSQL scratch lokal `dompis_v3_test_manual_archive_20261201`; dibuat untuk rehearsal, bukan `dompis_v3`. Tiga row sintetis diuji dan dibersihkan oleh fixture. Database scratch akan dihapus setelah suite final; tidak ada perubahan pada database aplikasi.
- Perintah tersanitasi: migrasi scratch melalui `MIGRATION_DATABASE_URL=<URL socket lokal ke database scratch> bun run db:migrate`; uji melalui `DATABASE_URL=<URL socket lokal ke database scratch> DOMPIS_TEST_DATABASE_NAME=dompis_v3_test_manual_archive_20261201 bun --no-env-file test packages/db/src/legacy-ticket-import-page.test.ts`.
- Hasil aktual: test merah sebelum kode karena importer melempar `manual_ticket_review_required`. Setelah quarantine diimplementasikan, test integrasi lulus 1 test/12 assertion: ticket canonical valid terinsert, incident invalid dan manual tersimpan sebagai archive quarantine, payload manual dapat didekripsi pada test, checkpoint memajukan ID final, replay diverifikasi dan collision rollback diuji.
- Keputusan teknis: manual provenance tidak otomatis dianggap layak sebagai ticket canonical. Quarantine beralasan mempertahankan seluruh histori dan memungkinkan checkpoint maju tanpa menghapus atau menyamarkan baris. Quarantine ini tidak sama dengan keputusan akhir mengecualikan data; jika sumber aktual memiliki `is_manual=1`, jumlahnya perlu direview.
- Risiko/kendala: snapshot terdaftar sebelumnya menunjukkan nol `is_manual=1`; bukti tersebut tidak menjamin snapshot mendatang juga nol. Fixture memakai owner database pada disposable scratch, belum membuktikan restricted migration role. Kunci tes dibuat sekali pakai dan tidak disimpan.
- Rollback: revert branch manual pada importer dan fixture; tidak ada persistent business data yang perlu di-rollback. Hapus scratch database setelah verifikasi final.
- Langkah selanjutnya: jalankan full suite dan typecheck terhadap scratch yang sama; kemudian lanjutkan pemetaan typed fields dan checkpoint/reconciliation end-to-end.

### Hasil validasi final disposition manual — 2026-12-01 WIB

Scratch berisi 0 ticket, 0 archive, 0 sync run, dan 0 checkpoint sesudah test cleanup; database scratch kemudian dihapus. Full suite lulus: 147 test / 613 assertion di 42 file. `bun run typecheck` lulus (Svelte 0 error/0 warning; API dan worker selesai). `bun run build` lulus untuk SvelteKit static output dan API bundle (474 modules). `git diff --check` lulus. Tidak ada perubahan pada `dompis_v3` dan belum ada commit.

## 2026-12-01 WIB — Ulangi full snapshot dry-run setelah transform WIB dan atribut

- Phase: Phase 3A — snapshot-wide bounded transform verification; historical writer and persisted reconciliation remain open.
- Tindakan/file: menjalankan ulang `bun run migration:legacy:dry-run` pada kode terbaru; memperbarui `docs/Phase-3A-Migration-Readiness.md`, `docs/Migration-Validation.md`, dan Handover ini dengan hasil final. Tidak mengubah source application code pada tindakan ini.
- Database target: snapshot MySQL terdaftar `dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7` dipulihkan ke container MySQL 8.0.46 sementara tanpa jaringan. PostgreSQL `dompis_v3` hanya dibaca read-only untuk 394 Workzone nama/UUID. Container yang dipakai runner berhenti otomatis; dua container dry-run yatim dari percobaan sebelumnya dihentikan. Tidak ada source atau PostgreSQL business writes; record terdampak 0.
- Command tersanitasi: `bun run migration:legacy:dry-run`.
- Hasil aktual: exit 0; manifest/schema checksum cocok; source table count sesuai; 84 kolom ticket; 135/135 `source_vlookup`; high-water 114,851,586; `processedRows=archiveValidatedRows=1,108,814`; core candidates 1,108,772; invalid incidents 42 (`invalid_characters`); collision groups 0; source validation status `validated`. Quality aggregates terbaru: `invalid_booking_date=7,329`, `unmapped_workzone=7,171`, `missing_workzone=16`, `closed_before_reported=409`, `closed_without_closed_at=9,975`, `missing_reported_at=8`, `open_with_legacy_closed_at=10,057`, `resolved_before_reported=7`, `unknown_status=9`. Candidate-vs-stored type pair 965,364 match/143,450 differ; operational bucket 523,268 match/585,546 differ; KPI segment 690,545 match/418,269 differ. Hasil penuh hanya aggregate dan tersimpan privat di samping snapshot, tidak di Git.
- Keputusan teknis: valid `booking_date` diparse tanpa host-timezone fallback; 7,329 nilai yang tidak cocok strict format tidak ditebak menjadi instant, tetapi tetap dipertahankan di archive dan diberi `invalid_booking_date`. Angka `sourceValidationStatus=validated` menyatakan scan snapshot/count/high-water/collision checks selesai; bukan berarti semua kolom ticket lolos tanpa quality flag atau candidate type/KPI setara data tersimpan.
- Risiko/kendala: dry-run tidak menguji setiap field pada full target row, write/replay per-batch untuk 1,1 juta baris, least-privilege migration login, atau persistensi seluruh quarantine. 42 incident invalid masih belum direkonsiliasi pada writer penuh. Transform booking invalid tidak memblokir kandidat karena kolomnya nullable, tetapi perlu dibawa ke review kualitas sebelum UI/reporting.
- Rollback: tidak ada rollback database. Runner menghentikan container aktif saat selesai. Jika perlu, source/doc evidence dapat diregenerasi; file agregat private tidak dipindahkan ke repository.
- Langkah selanjutnya: lengkapi pemetaan nullable canonical fields dan row-disposition accounting; uji full importer page/checkpoint/replay pada scratch dengan role terbatas, lalu bandingkan semua old IDs dengan satu outcome archive sebelum menilai Phase 3A. Tidak membuat commit.

## 2026-12-01 WIB — Proyeksikan compliance TTR historis dengan shared rules

- Phase: Phase 3A — implementasi projection untuk field compliance; full historical import dan reconciliation masih terbuka.
- Tindakan/file: menambahkan `packages/contracts/src/ticket-ttr-compliance-projection.ts` dan golden tests; menghubungkan hasilnya ke `packages/db/src/legacy-ticket-import-page.ts`; memperluas `packages/db/src/legacy-ticket-import-page.test.ts` untuk memastikan nilai threshold, deadline, dan status tersimpan; memperbarui `docs/Business-Rules.md`, `docs/Field-Mapping.md`, `docs/Legacy-Field-Mapping.md`, `docs/Decision-Log.md` (ADR-075), dan Handover ini.
- Database target: PostgreSQL scratch lokal `dompis_v3_test_ttr_projection_20261201`. Test menggunakan row sintetis; `dompis_v3` tidak diakses/diubah. Setelah tes, query verifikasi menunjukkan 0 ticket, 0 archive, 0 sync run, 0 checkpoint; scratch kemudian dihapus. Perubahan data persisten: 0.
- Perintah tersanitasi: `DATABASE_URL=<URL socket lokal scratch> DOMPIS_TEST_DATABASE_NAME=dompis_v3_test_ttr_projection_20261201 bun --no-env-file test packages/db/src/legacy-ticket-import-page.test.ts`; full suite dengan target scratch yang sama; `bun run typecheck`; `bun run build`; `git diff --check`; `psql -X -d dompis_v3_test_ttr_projection_20261201 ...`; `dropdb dompis_v3_test_ttr_projection_20261201` setelah hitungan semua tabel uji bernilai nol.
- Hasil pengujian aktual: test integration importer lulus 1 test/15 assertion. Domain projection lulus 5 test/5 assertion setelah satu expected deadline di test TOP OLO diperbaiki dari 14:00Z menjadi 10:00Z; perhitungan 7 jam dari report time 03:00Z menghasilkan 10:00Z. Full suite lulus 152 test/621 assertion di 43 file. `bun run typecheck` lulus (Svelte 0 error/0 warning, API dan worker selesai). `bun run build` lulus (SvelteKit static + API 475 modules). `git diff --check` lulus. Output auth test memuat satu event `auth_session_store_unavailable` yang diharapkan oleh jalur fallback; test tetap lulus.
- Keputusan teknis: `sla_seconds` menyimpan threshold compliance yang diketahui; `ttr_deadline_at` menyimpan `reported_at + threshold` hanya bagi tiket closed yang lolos evaluator; `ttr_comply_status` hanya berisi hasil compliance eligible, batas tepat waktu bernilai comply. Untuk open ticket threshold dapat diketahui sementara deadline/status compliance tetap NULL. MANJA compliance tetap terpisah. Deadline Max TTR dan countdown tidak disimpan dalam kolom compliance. Nilai legacy turunan disimpan apa adanya di encrypted archive dan tidak dijadikan input hasil v3. Keputusan ini ditulis pada ADR-075.
- Risiko/blocker: belum ada snapshot-wide agregat proyeksi TTR untuk mengetahui berapa row bertreshold, eligible closed, tidak eligible, dan berbeda dari nilai lama. Importer belum memetakan semua canonical field dan belum menjalankan end-to-end import/checkpoint dari 1.108.814 source rows. Key recovery arsip historis ditunda karena mesin hanya development; jangan simpan ciphertext archive historis persisten dengan key yang tidak recoverable.
- Rollback: sebelum import persisten, revert helper/export/importer mapping/tests/docs; tidak ada data rollback. Sesudah import, perubahan rule perlu migrasi re-projection berversi dengan aggregate sebelum/sesudah dan rollback plan.
- Langkah selanjutnya: tambahkan audit aggregate TTR pada bounded full-snapshot dry-run menggunakan shared projection, tanpa mengeluarkan nilai ticket; lanjutkan sisa typed projection dan complete row accounting, lalu jalankan rehearsal dengan role terbatas serta uji crash/replay/reconciliation di scratch. Tidak membuat commit.

### Hasil audit TTR seluruh snapshot — 2026-12-01 WIB

- Phase: Phase 3A — bounded snapshot dry-run dan audit aggregate TTR.
- Tindakan/file: menambah `packages/db/src/legacy-ticket-ttr-audit.ts` beserta test aggregate-only; mengintegrasikan audit ke `scripts/legacy-ticket-snapshot-dry-run.ts` dengan invariant jumlah baris; memperbarui `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, dan Handover ini.
- Database target: snapshot MySQL terdaftar dipulihkan sementara ke MySQL 8.0.46 networkless; PostgreSQL lokal `dompis_v3` hanya dibaca dalam transaksi untuk 394 Workzone keys. Ticket/archive PostgreSQL writes: 0. Container snapshot runner berhenti otomatis; container lain yang tampak di `docker ps` sudah berjalan sebelumnya dan tidak disentuh.
- Command tersanitasi: `bun run migration:legacy:dry-run`; tidak ada payload, incident, atau PII ditampilkan.
- Hasil aktual: exit 0 pada `verifiedAt=2026-12-01T05:30:19.998Z`. 1,108,814 rows diproses, 1,108,814 archive shapes tervalidasi, 1,108,772 valid incident candidates, 42 invalid incident quarantine, 0 collision group, 135 lookup rows dan high-water 114,851,586. Audit TTR: threshold diketahui 780,712; threshold tidak diketahui/netral/tidak eligible 328,060; compliance eligible 328,722; comply 214,568; not comply 114,154; tidak dievaluasi 780,050; manual 0. Invariant hitungan candidate, threshold, evaluator dan total lulus. Hasil hanya aggregate, tidak berisi data ticket.
- Keputusan teknis: audit memakai projection type dan core timestamp yang sama dengan importer; `reported_date_dt` digunakan sebagai companion UTC yang telah tervalidasi. Historical `ttr_deadline_at`/`ttr_comply_status` tidak dibandingkan atau dijadikan input karena versi/semantik historis bukan sumber aturan v3. Baris tidak eligible tetap dikelompokkan unavailable, bukan compliant.
- Risiko/blocker: aggregate ini belum direkonsiliasi dengan report counts/denominator v2 atau dipersistenkan; 84-field archive encryption dan full ticket canonical row masih belum diuji end-to-end pada seluruh snapshot. Phase 3A tetap terbuka.
- Rollback: tidak ada target business writes. Revert audit helper/runner/docs bila projection rule berubah; hasil aggregate privat dapat dibuat ulang dari snapshot terdaftar.
- Langkah berikutnya: uji full suite pada fresh scratch setelah audit runner berubah, kemudian lanjutkan pemetaan typed source fields dan target row completeness. Belum membuat commit.

### Validasi akhir integrasi audit TTR — 2026-12-01 WIB

- Phase: Phase 3A — verifikasi full suite setelah audit agregat TTR.
- Tindakan/file: perubahan code/docs pada entry TTR di atas diverifikasi; tidak ada perubahan source setelah verifikasi akhir selain catatan Handover ini.
- Database target: fresh scratch PostgreSQL lokal `dompis_v3_test_phase3a_ttr_20261201`; seluruh tujuh migration diterapkan. Fixture tests membersihkan transaksinya. Query akhir menghasilkan 0 ticket, 0 archive, 0 sync run, 0 checkpoint; scratch dihapus. `dompis_v3` tidak ditulis.
- Command tersanitasi: `MIGRATION_DATABASE_URL=<URL socket scratch> bun run db:migrate`; `DATABASE_URL=<URL socket scratch> DOMPIS_TEST_DATABASE_NAME=dompis_v3_test_phase3a_ttr_20261201 bun --no-env-file test`; `bun run typecheck`; `bun run build`; `git diff --check`; validasi row counts lalu `dropdb` pada scratch kosong.
- Hasil aktual: full suite lulus 153 tests/623 assertions di 44 files; typecheck lulus (Svelte 0 errors/0 warnings, API dan worker selesai); SvelteKit static build dan API bundle lulus (475 modules); `git diff --check` lulus. Auth integration mengeluarkan event fallback `auth_session_store_unavailable`, tetapi tes yang memeriksa fallback lulus.
- Keputusan teknis: audit tidak mengeluarkan data ticket; snapshot-wide angka dicatat pada Migration-Validation dan readiness docs sebagai candidate projection, bukan report resmi atau parity approval.
- Risiko/blocker: Phase 3A tetap belum selesai. Pemetaan semua kolom tiket belum komplit; full target row reconciliation, old ID-to-UUID mapping yang persisten, role ETL terbatas, crash/restart batch, full snapshot import dan user effective-scope parity belum terbukti. 42 incident invalid punya quarantine test, tetapi full-snapshot persisted disposition belum berjalan. Archive key recovery tetap release gate sebelum data historis sungguhan disimpan.
- Rollback: scratch sudah dihapus dan database aplikasi tidak berubah. Perubahan kode dapat di-revert bersama ADR/dokumentasi jika aturan owner berubah; tidak ada data target yang perlu di-rollback.
- Langkah berikutnya: lanjutkan matriks typed mapping hingga seluruh target column punya derivasi atau disposition yang disahkan, kemudian tambah aggregate reconciliation untuk seluruh field yang diproyeksikan sebelum writer penuh. Belum membuat commit.

## 2026-12-01 WIB — Petakan referensi GAMAS ke kolom ticket canonical

- Phase: Phase 3A — melengkapi satu field source-to-target terverifikasi.
- Tindakan/file: menambahkan `gamas_incident` dari sumber legacy `ticket_id_gamas` pada `packages/db/src/legacy-ticket-attributes.ts`; menambah `packages/db/src/legacy-ticket-attributes.test.ts`; memperjelas disposition di `docs/Legacy-Field-Mapping.md`; menulis catatan ini.
- Database target: pengujian dilakukan pada scratch `dompis_v3_test_phase3a_gamas_20261201`; seluruh tujuh migration diterapkan, lalu full suite memakai fixture/transaksi yang membersihkan data. `dompis_v3` tidak ditulis.
- Perintah tersanitasi: `MIGRATION_DATABASE_URL=<URL socket scratch> bun run db:migrate`; full suite dengan `DATABASE_URL=<URL socket scratch>` dan `DOMPIS_TEST_DATABASE_NAME=dompis_v3_test_phase3a_gamas_20261201`; `bun run typecheck`; `bun run build`; `git diff --check`; query count sebelum `dropdb`.
- Hasil pengujian aktual: uji baru menunjukkan RED karena `gamas_incident` sebelumnya tidak diproyeksikan, lalu lulus setelah pemetaan: 2 test/3 assertion pada file attributes; full suite lulus 155 test/626 assertion di 45 file; typecheck web/API/worker lulus; SvelteKit static build dan API bundle 475 modules lulus; `git diff --check` lulus. Scratch terverifikasi 0 ticket/archive/sync_runs/checkpoints dan dihapus. Percobaan awal test importer tanpa explicit scratch berhenti di guard `test_database_target_rejected` dan tidak menyentuh DB.
- Keputusan teknis: simpan `ticket_id_gamas` sebagai nullable text `gamas_incident`; tidak memerlukan baris parent yang cocok dan tidak membuat foreign key atau validasi parent. Ini mempertahankan referensi mentah yang sama dengan input aturan TOP OLO. Tidak mengubah source MySQL.
- Risiko/blocker: snapshot-wide profile format/validitas nilai GAMAS parent belum dilakukan; field disimpan sebagai string saja. Field mapping canonical lain dan end-to-end historis masih terbuka.
- Rollback: revert satu attribute mapping, test, dan baris docs; tidak ada data persistent untuk di-rollback.
- Langkah berikutnya: audit remaining target columns against 84-source mapping and annotate each as source-derived, rule-derived, intentionally NULL, or archive-only; then test completeness invariant before a full import. Belum membuat commit.

## 2026-12-01 WIB — Tegakkan kontrak kelengkapan kolom ticket historis

- Phase: Phase 3A — target-column disposition contract and importer row-shape validation.
- Tindakan/file: menambahkan `packages/db/src/legacy-ticket-target-contract.ts` dan test; menghubungkan guard ke `packages/db/src/legacy-ticket-import-page.ts`; mengekspor kontrak melalui `packages/db/src/index.ts`; memperjelas mapping di `docs/Legacy-Field-Mapping.md`, hasil di `docs/Migration-Validation.md`, dan status `docs/Phase-3A-Migration-Readiness.md`.
- Database target: PostgreSQL scratch lokal `dompis_v3_test_ticket_contract_20261201`; migration 0000–0006 diterapkan. Full suite membersihkan semua data fixture. Verifikasi sebelum drop: 0 tickets, 0 archives, 0 sync runs, 0 checkpoints; scratch dihapus. `dompis_v3` tidak ditulis.
- Perintah tersanitasi: `MIGRATION_DATABASE_URL=<URL socket scratch> bun run db:migrate`; `DATABASE_URL=<URL socket scratch> DOMPIS_TEST_DATABASE_NAME=dompis_v3_test_ticket_contract_20261201 bun --no-env-file test`; `bun run typecheck`; `psql -X` untuk row counts, lalu `dropdb` pada target scratch kosong.
- Hasil pengujian aktual: schema contract test memastikan semua kolom Drizzle mendapat tepat satu disposition dan mengecek row projection menolak nama kolom hilang/ekstra. Full suite lulus 158 tests/638 assertions di 46 files; typecheck lulus (Svelte 0 error/0 warning, API dan worker selesai); scratch migration/transaction tests lulus. Auth fallback menghasilkan satu sanitized event yang memang diuji; tes tetap pass.
- Keputusan teknis: kategori target dibedakan menjadi core projection, legacy field projection, derived rule, metadata migrasi, database defaults, provenance NULL, endpoint-only NULL, serta legacy field yang belum terbukti ekuivalensinya dan tetap archive-only (`actual_solution`). Kolom target tanpa sumber legacy tidak diisi dengan tebakan. Perubahan schema baru atau perubahan row-projection yang tidak disertai pembaruan contract akan gagal sebelum/beserta tes dan sebelum SQL insert page.
- Risiko/blocker: kontrak ini memastikan kelengkapan daftar kolom, bukan validitas semantik seluruh transform atau nilai full dataset. Beberapa kolom intentionally NULL untuk sejarah legacy; value mapping actual solution belum terverifikasi. Full persisted source disposition/reconciliation, limited role, crash/replay dan user-scope parity masih terbuka.
- Rollback: revert guard/contract/test/docs bersama; tidak ada persistent row yang ditulis dan scratch dihapus.
- Langkah berikutnya: selesaikan profil field source yang masih menjadi kandidat (terutama `description_actual_solution` dan semua null/invalid rules), lalu perkuat reconciliation writer untuk memastikan setiap source ID tercatat tepat sekali dengan UUID atau quarantine reason. Tidak membuat commit.

## 2026-12-01 WIB — Full historical writer rehearsal dengan role terbatas dan replay

- Phase: Phase 3A — validasi full snapshot ETL writer dan full replay pada database disposable.
- Tindakan/file: memperluas diagnostik aman pada `scripts/legacy-ticket-import-rehearsal.ts` agar kegagalan mencatat stage, exception class, dan kode error yang tersanitasi; mencetak progress hanya berupa row count/high-water. Memutakhirkan `docs/Phase-3A-Migration-Readiness.md` dan catatan ini dengan hasil writer penuh.
- Database target: snapshot MySQL terdaftar dipulihkan ke container 8.0.46 tanpa jaringan. Read-only `dompis_v3` dipakai untuk menyalin master organisasi ke `dompis_v3_test_full_import_20261201`; 2 areas, 4 regions, 17 branches, 132 service areas, 394 workzones. Writer menulis hanya ke scratch. Temporary login `dompis_migraterehearsal` tidak elevated, tidak memiliki table-wide INSERT pada tickets, dan tidak dapat SELECT payload terenkripsi archive. Full scratch yang sempat mencapai sekitar 5.8 GB, scratch test writer terpisah, temporary login, archive key 32-byte, dan dump organisasi dihapus setelah pemeriksaan. `dompis_v3` tetap berisi 3 demo tickets dan 0 archive; source-vlookup dan master count tidak berubah.
- Perintah tersanitasi: `pg_dump --data-only` untuk lima master tabel; `psql -X -f <private temporary master dump>` ke scratch; `bun run db:migrate` ke scratch; `DOMPIS_TEST_DATABASE_NAME=<scratch> LEGACY_IMPORT_ROLE=<restricted login> LEGACY_IMPORT_SOCKET=/tmp LEGACY_ARCHIVE_KEY_FILE=<owner-only temporary key> bun scripts/legacy-ticket-import-rehearsal.ts` dijalankan dua kali; aggregate `psql -X` untuk rekonsiliasi; scratch dan role dibersihkan. Tidak ada row ticket/archive yang ditulis ke `dompis_v3`.
- Hasil aktual full first pass dan replay: kedua proses exit 0 dan membaca 1,108,814 source rows, high-water ID 114,851,586, snapshot fingerprint `e4d09575c6cbd0e81cce9eae67e5b13e9385b911ccb1b6d6ceb3dd16bbf3b804`, serta schema checksum yang terdaftar. Persisted scratch: 1,108,772 tickets; 1,108,814 archive rows (1,108,772 `imported`, 42 `quarantined` dengan reason `invalid_characters`); 0 duplicate incident groups; 0 imported archive tanpa ticket; 0 quarantine dengan ticket link; checkpoint high-water tepat. Replay penuh dari source awal tidak menambah row atau mengubah ticket `version`. Effective test role terbukti false untuk elevated attributes dan `SELECT` atas archive payload. Tidak ada mismatch row accounting.
- Hasil pengujian aktual: targeted test lulus 30 tests/97 assertions pada scratch `dompis_v3_test_writer_gate_20261201`; `bun run typecheck` lulus (web 0 errors/warnings, API dan worker lulus); `bun run build` lulus (SvelteKit static dan API bundle 476 modules). Percobaan test awal tanpa explicit test DB berhenti pada guard `test_database_target_rejected` (29 test lulus, integration test tidak menyentuh DB); rerun dengan scratch yang diizinkan lulus. Percobaan writer awal di sandbox gagal sebelum SQL karena akses socket Bun diblokir (`ERR_POSTGRES_CONNECTION_REFUSED`); setelah menjalankan proses lokal di luar sandbox, first pass dan replay berhasil. `git diff --check` menunggu pemeriksaan final setelah doc update.
- Keputusan teknis: full first pass dan full replay sekarang menjadi bukti end-to-end pada scratch, bukan bukti migrasi persisten. Setiap source ID mendapat satu archive disposition; 42 incident invalid dipertahankan di encrypted quarantine dan tidak menjadi canonical ticket. Replay membandingkan source row hash, disposition, mapping ticket, serta reason tanpa mengganti UUID atau mengulang insert.
- Risiko/kendala: belum diuji process kill pada checkpoint tengah (replay dilakukan setelah full import); archive key masih sementara dan tidak dapat dipakai untuk pemulihan data permanen; candidate canonical field/report parity dan user effective-scope parity tetap terbuka; migration 0006 belum diterapkan pada `dompis_v3` dan belum dibuat/diuji backup restore untuk perubahan itu. Karena itu persistent historical ticket import belum dijalankan.
- Rollback: full scratch, test scratch, login role, ephemeral key, dan dump master dihapus. `dompis_v3` tidak berubah; tidak diperlukan rollback data aplikasi. Untuk mengulang rehearsal, jalankan prosedur ini dari snapshot terdaftar dengan scratch baru dan ephemeral key owner-only.
- Langkah berikutnya: tutup validasi transform/disposition kolom ticket dan scope user; uji penghentian proses pada checkpoint tengah; verifikasi backup/restore disposable untuk `dompis_v3` sebelum menerapkan migration 0006; ikuti keputusan owner untuk menunda recovery key permanen. Jangan menulis archive historis persisten sebelum kunci dapat dipulihkan. Tidak membuat commit.

## 2026-12-01 WIB — Resume ETL dari checkpoint tengah

- Phase: Phase 3A — menguji checkpoint setelah batch committed dan resume hingga akhir snapshot.
- Tindakan/file: menambah `parseRehearsalStopAfterRows` serta stop boundary yang hanya aktif dengan env rehearsal khusus pada `scripts/legacy-ticket-import-rehearsal.ts`; menambah test di `scripts/legacy-ticket-import-rehearsal.test.ts`; menyelaraskan status dalam `docs/Execution-Readiness.md`, `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, dan catatan ini.
- Database target: database `dompis_v3_test_mid_resume_20261201` yang baru dibuat, dimigrasikan dari 0000–0006, dan dimuat dengan master organisasi `dompis_v3` dalam read-only dump. Import hanya menulis scratch. Role `dompis_migratepartialrehearsal` non-elevated, tanpa table-wide ticket INSERT dan tanpa archive payload SELECT; key sementara owner-only. Sesudah verifikasi, database, role, key, dan dump dihapus. `dompis_v3` tetap tidak ditulis.
- Perintah tersanitasi: `bun --no-env-file test scripts/legacy-ticket-import-rehearsal.test.ts`; migration scratch; runner pertama dengan `LEGACY_IMPORT_REHEARSAL_STOP_AFTER_ROWS=50000`, kemudian runner dengan env pause dihilangkan; query counts/checkpoint dan grant; cleanup scratch/key/role.
- Hasil aktual: test helper RED (`parseRehearsalStopAfterRows` belum diekspor) lalu GREEN 1 test/6 assertion. Run pertama mengimpor tepat 50.000 arsip, terdiri dari 49.959 ticket dan 41 quarantine, checkpoint `lastCommittedLegacyTicketId=32281327`; 0 mapping salah. Run kedua memvalidasi ulang manifest/checksum/full source, replay hash sampai checkpoint, lalu menyelesaikan seluruh 1.108.814 source rows. Hasil akhir: 1.108.772 ticket, 1.108.814 arsip (1.108.772 imported, 42 quarantine), 0 duplicate incidents, 0 invalid archive links, checkpoint 114,851,586. Role tetap tidak elevated, tidak dapat membaca payload arsip dan tidak memiliki table-wide ticket insert. Full-source output aggregate-only. `bun run typecheck`/build sebelum penambahan stop hook lulus; targeted importer/domain tests 30/97 lulus. Pemeriksaan strict script dan suite pasca-helper telah dijalankan ulang setelah catatan ini diperbarui.
- Keputusan teknis: rehearsal dapat berhenti hanya pada batas batch 500-row dan memvalidasi row count archive serta checkpoint sebelum keluar; nilai non-page boundary, di luar high-water, atau non-numeric ditolak. Pengaturan ini hanya berada di operator rehearsal, bukan di runtime worker atau aplikasi.
- Risiko/kendala: ini membuktikan resume setelah checkpoint committed, bukan forced process kill tepat di antara database commit dan caller acknowledgment. Phase 3A masih terbuka untuk field/scope parity, recovery key permanen, persistent target backup/restore, dan data import target.
- Rollback: helper stop boundary dapat dihapus bersama test-nya; tidak ada perubahan database persisten untuk rollback. Seluruh scratch/temp secret sudah dibersihkan.
- Langkah berikutnya: jalankan test/typecheck final setelah helper ini; lanjutkan disposition field dan scope comparison; backup/restore `dompis_v3` dan migration 0006 tetap gate terpisah. Belum membuat commit.

### Verifikasi final setelah checkpoint-resume hook — 2026-12-01 WIB

Test helper lulus 1 test/6 assertion pada RED→GREEN cycle. Sesudah rehearsal mid-checkpoint/resume, suite domain/importer non-DB lulus 30 tests/88 assertions; strict `tsc` runner dan helper lulus; `bun run typecheck` lulus dengan Svelte 0 error/0 warning serta API/worker lulus; `bun run build` sukses untuk SvelteKit static dan API bundle (476 modules); `git diff --check` bersih. Pemeriksaan akhir memastikan `dompis_v3` tetap 3 tickets, 0 archives, 394 workzones, 4.099 users; kedua scratch database dan role temporary tidak tersisa. Satu probe setup awal setelah restore dump gagal karena pg_dump sengaja mengosongkan `search_path`, sehingga query `workzones` tanpa schema tidak resolve; data master sudah ter-load dan probe berikutnya memakai `public.workzones` mengonfirmasi 394 row. Tidak ada dampak data; tidak ada commit.

### Cross-check field classifier dan actual solution terhadap v2 — 2026-12-01 WIB

Read-only search pada source `dompis_v2` dan dokumen v3 tidak mengubah file source/DB. ADR-065 memang mendokumentasikan classifier v2: DATIN memakai suffix K1/K2 hanya jika nilai service description tepat cocok; fallback v2 adalah K3 saat type 1 DATIN. Runner full snapshot tetap mendapati `C_DESCRIPTION_SERVICEID` tidak ada pada 84 kolom ticket history, jadi nilai tier tidak dapat direkonstruksi langsung dari legacy ticket row; perubahan fallback tidak dilakukan. `description_actual_solution` ditemukan pada field import legacy dan dipakai ticket detail UI v2, tetapi bukti belum menunjukkan nilainya identik dengan fakta endpoint NOSSA `Actual_Solution`; pertahankan raw value dalam archive dan jangan isi `tickets.actual_solution` tanpa sumber/equivalency proof. Phase 3A tetap terbuka pada transform/parity yang belum terbukti dan persistent archive recovery/target gates.
## 2026-12-01 WIB — Verifikasi backup dan restore fresh PostgreSQL lokal

- Phase: Phase 3A — gate rollback schema target.
- Tindakan/file: memeriksa database target dan migration 0006; memperbarui `docs/Execution-Readiness.md`; menambahkan catatan handover ini.
- Database target: sumber baca-only PostgreSQL lokal `dompis_v3` (18.7). Database scratch sementara `dompis_v3_restore_probe_20261201` dibuat khusus untuk restore lalu dihapus. Tidak ada DDL/DML pada `dompis_v3`.
- Perintah tersanitasi: `pg_dump --no-owner --no-privileges -Fp -h /tmp -d dompis_v3`; dump diproses dalam memori dengan AES-256-GCM ephemeral; stream hasil autentikasi dipulihkan melalui `psql` ke scratch; query aggregate menghitung public tables/tickets/users/migration journal; `dropdb` hanya pada database scratch bernama tetap.
- Hasil aktual: identitas target `dompis_v3`, PostgreSQL 18, owner session `pakbreng`, ukuran DB 11,073,215 byte; enam migration tercatat; 3 ticket dan 0 baris memuat nilai kolom retired. Restore menghasilkan 20 public tables, 3 tickets, 4,099 users, dan 6 migration entries; SHA-256 dump dan hasil decrypt cocok (`1ef61a7b4937a37b0ba3664467dc337e4ecc2ffe4d5b0a5b2ff7f49da37e259f`). Tidak ada plaintext dump pada disk dan kunci ephemeral tidak disimpan. Percobaan restore custom-format dari stdin gagal karena `pg_restore` memerlukan input yang dapat di-seek; percobaan SQL stream berikutnya berhasil.
- Keputusan teknis: restore rehearsal membuktikan jalur dump/enkripsi/dekripsi/pemulihan, tetapi bukan rollback artifact yang tahan lama. Tidak menerapkan migration 0006 karena belum ada backup terenkripsi durable dengan kunci pemulihan yang tetap tersedia. Archive key tetap ditunda sesuai keputusan owner; ini berbeda dari kunci backup PostgreSQL.
- Risiko/kendala: enam migration terdaftar sedangkan katalog masih memiliki tiga kolom retired, sesuai keadaan sebelum 0006. Penghapusan kolom tetap menunggu backup durable. Migration dan historical rows tidak berubah; jumlah record yang terdampak pada target = 0.
- Rollback: database scratch sudah dihapus; tidak ada perubahan target untuk dipulihkan. Jika perubahan schema nanti dilakukan, gunakan backup terenkripsi durable dan prosedur restore teruji sebelum eksekusi.
- Langkah berikutnya: sediakan backup terenkripsi PostgreSQL persisten dengan recovery key tersimpan secara aman; kemudian backup/restore-verifikasi, terapkan 0006 pada `dompis_v3`, validasi katalog dan row counts. Setelah itu, lanjutkan pengujian crash commit/ack dan tentukan penyelesaian field parity. Tidak membuat commit.

## 2026-12-01 WIB — Uji hard-crash setelah commit sebelum acknowledgment

- Phase: Phase 3A — crash/replay migration writer dan koreksi kebijakan scope di validation docs.
- Tindakan/file: menambahkan `packages/db/src/legacy-ticket-import-crash-boundary.test.ts`; memperbarui `docs/Execution-Readiness.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Migration-Validation.md`, dan Handover ini. Memperjelas bahwa legacy scope parity tidak diperlukan karena scope v3 ditetapkan eksplisit oleh Superadmin.
- Database target: PostgreSQL scratch `dompis_v3_test_crash_boundary_20261201`, migration 0000–0006; test memasukkan satu ticket sintetik, satu arsip terenkripsi, satu run dan checkpoint. Scratch sudah dihapus. Target persisten `dompis_v3` hanya dibaca dan diverifikasi tetap berisi 3 tickets, 0 archives, 4,099 users, 394 workzones, 0 user_scopes, 6 migration entries, dan 0 baris berisi nilai kolom retired.
- Perintah tersanitasi: `createdb` scratch; `MIGRATION_DATABASE_URL=<local socket URL> bun packages/db/src/migrate.ts`; `DATABASE_URL=<scratch URL> DOMPIS_TEST_DATABASE_NAME=<scratch> bun --no-env-file test`; `bunx tsc --noEmit --strict --target ESNext --module ESNext --moduleResolution bundler --skipLibCheck packages/db/src/legacy-ticket-import-crash-boundary.test.ts`; `bun run typecheck`; `dropdb` scratch; query `psql -X` read-only terhadap `dompis_v3`; `git diff --check`.
- Hasil pengujian aktual: child importer commit ticket/archive/checkpoint lalu melakukan `SIGKILL` sebelum caller menerima hasil. Setelah restart, writer menerima batch yang sama sebagai replay; UUIDv7 ticket tetap satu, version tetap `1`, archive count tetap satu, dan checkpoint menunjuk legacy ID yang sama. Test terfokus lulus 1 test/8 assertions. Full suite pada scratch lulus 160 tests/652 assertions di 48 file. Root typecheck lulus: Svelte 0 error/0 warning, API dan worker lulus. Strict TypeScript check untuk test baru dan `git diff --check` lulus. Percobaan awal test gagal karena child belum membangun ulang resolver `source_vlookup`; harness diperbaiki. Percobaan berikutnya mengungkap `version` dikembalikan driver sebagai string; assertion diperbaiki sesuai tipe aktual. Scratch kemudian terhapus.
- Keputusan teknis: crash boundary sudah direproduksi dengan proses OS yang benar-benar mati, bukan hanya retry setelah fungsi normal kembali. User-scope parity legacy dikeluarkan dari acceptance migrasi; user migrasi tetap inactive dan zero-scope, lalu scope v3 dibuat Superadmin secara eksplisit.
- Risiko/kendala: Phase 3A belum selesai. `dompis_v3` masih belum memiliki durable encrypted backup/restore artifact, migration 0006 tetap pending, dan historical encrypted archive key sengaja belum diprovisikan sesuai keputusan owner. Disposition/semantic parity seluruh kolom canonical belum ditutup; snapshot tidak mempunyai `C_DESCRIPTION_SERVICEID`, dan kesetaraan legacy `description_actual_solution` dengan NOSSA `Actual_Solution` belum terbukti. Migration tickets belum dijalankan pada target persisten.
- Rollback: tidak ada perubahan pada target persisten. Test scratch dan seluruh fixture dihapus; perubahan test/docs dapat dibalik sebagai satu perubahan jika implementasi kontrak writer berubah.
- Langkah berikutnya: buat dan uji backup PostgreSQL terenkripsi yang durable memakai recovery key lokal yang aman; baru sesudahnya terapkan 0006 pada target lokal. Selanjutnya tutup disposition field yang dapat dibuktikan dan tandai secara eksplisit field yang tetap archive-only/NULL; lanjutkan ke Phase 3B setelah gate data historis diputuskan. Tidak membuat commit.

## 2026-12-01 WIB — Backup durable, restore teruji, dan schema migration 0006 lokal

- Phase: Phase 3A — tutup gate keamanan perubahan schema target.
- Tindakan/file: membuat backup PostgreSQL terenkripsi di penyimpanan privat DOMPIS dan kunci di macOS Keychain; memulihkan backup ke scratch; menerapkan migration 0006 pada `dompis_v3`; memperbarui `docs/Database-Access.md`, `docs/Execution-Readiness.md`, `docs/Phase-3A-Migration-Readiness.md`, dan catatan ini. Migration membuang kolom retired `gaul_count`, `reported_by`, `detail`, serta tiga constraint terkait yang memang telah dipensiunkan oleh ADR-071.
- Database target: target tulis hanya PostgreSQL lokal `dompis_v3` (18.7), role `pakbreng`, setelah identitas, backup dan predicate diverifikasi. Restore rehearsal ke `dompis_v3_test_backup_restore_20261201` cocok dan scratch dihapus. Migration tidak mengubah ticket/archive/user/master rows.
- Backup/rollback: identifier `dompis-v3-pg-dev-2026-12-01`; artifact berada di `~/Library/Application Support/DOMPIS v3/PostgreSQL Backups/dompis-v3-pg-dev-2026-12-01/database.dump.gcm`, AES-256-GCM, mode 0600; recovery key tersedia di macOS Keychain service `DOMPIS v3 PostgreSQL backup`, account `dompis-v3-pg-dev-2026-12-01`. SHA-256 plaintext `062dc2ae04328346d2350eaabe1b2331fa8822974e5cde39b91f2760dbcacab2`. Key diambil kembali via Keychain pada proses terpisah; autentikasi dan checksum lulus. Dump plain SQL diproses di memori dan tidak ditulis sebagai plaintext. Restore excludes ownership/ACLs, jadi role harus direview/re-provision secara terpisah pada rollback penuh.
- Perintah tersanitasi: `pg_dump --no-owner --no-privileges -Fp -h /tmp -d dompis_v3`; AES-256-GCM envelope; retrieval via `SecKeychainFindGenericPassword`; `psql -X` restore ke scratch; aggregate queries; `MIGRATION_DATABASE_URL=<socket URL for dompis_v3> bun packages/db/src/migrate.ts`; read-only catalog and row-count query afterward.
- Hasil aktual: restore cocok pada 20 public tables, 3 tickets, 4,099 users dan enam migration entries sebelum migration. Migration 0006 selesai tanpa error. Post-check: tujuh migration entries, nol retired columns/constraints, 3 tickets, 0 archives, 4,099 users, 394 workzones, 0 scopes, 0 nilai retired sebelum DDL. Ticket/archive/user/master affected rows = 0.
- Kendala/risiko: dua percobaan backup helper berhenti sebelum restore karena kesalahan quoting dan tipe buffer Keychain; artifact yang dibuat pada percobaan kedua tetap terenkripsi, lalu verifikasi dilanjutkan dengan pembacaan binary yang benar. Ada satu orphan Keychain item dari percobaan helper pertama yang berhasil menambah key sebelum gagal membaca key kembali; item tersebut tidak terikat ke artifact dan tidak memiliki nilai pengguna. Catatan ini tidak mencatat material key. Backup artifact tidak menyimpan ACL/ownership. Archive key terpisah tetap belum diprovisikan.
- Langkah berikutnya: periksa/bersihkan orphan Keychain item dengan cara aman; lanjutkan disposition source-to-canonical dan acceptance report parity. Jangan import historical ciphertext sampai archive key dapat dipulihkan. Phase 3A tetap berjalan; jangan tandai migrasi history selesai hanya karena schema 0006 telah diterapkan. Tidak membuat commit.

## 2026-12-01 WIB — Verifikasi akhir schema setelah migration 0006

- Phase: Phase 3A — sinkronisasi Drizzle schema dan katalog target.
- Tindakan/file: menjalankan generator schema dan pemeriksaan whitespace/diff; memperbarui catatan ini.
- Database target: generator tidak menulis database. Sebelumnya target lokal `dompis_v3` telah diverifikasi read-only pada tujuh migration dan tidak berubah sejak penerapan 0006.
- Perintah tersanitasi: `bun run db:generate`; `git diff --check`.
- Hasil aktual: Drizzle membaca 20 tabel, termasuk `tickets` dengan 67 kolom; `No schema changes, nothing to migrate`. `git diff --check` lulus. Tidak ada migration baru atau record bisnis yang terdampak.
- Risiko/kendala: sinkronisasi schema lokal tidak menyelesaikan validasi source-to-canonical, recovery key arsip historis, endpoint scan completeness, atau acceptance report/performance.
- Rollback: tidak ada perubahan untuk di-rollback.
- Langkah berikutnya: lanjutkan implementasi/testing Phase 3B dengan fixture offline dan fail-closed scan coverage; historical ETL tetap ditunda sampai archive key dan disposition field memenuhi kebijakan retensi. Tidak membuat commit.

## 2026-12-01 WIB — Rekonsiliasi status phase dan migration docs

- Phase: Dokumentasi Phase 0D dan 3A setelah schema migration lokal.
- Tindakan/file: menyelaraskan status migration 0006 dan batas legacy scope di `docs/Implementation-Plan.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/Migration-Validation.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Execution-Readiness.md`, `docs/Database-Access.md`, dan Handover.
- Database target: tidak ada koneksi atau perubahan database pada pekerjaan dokumentasi ini. Status memakai hasil post-check lokal `dompis_v3` yang tercatat di handover sebelumnya.
- Perintah tersanitasi: pencarian konsistensi status `rg`; `git diff --check`.
- Hasil aktual: referensi aktif yang menyatakan migration 0006 masih pending telah diperbarui; catatan historis bertanggal dibiarkan sebagai rekaman keadaan saat itu. Dokumen kini menyatakan legacy scope parity bukan gate, user impor nonaktif/zero-scope, dan migration 0006 diterapkan lokal setelah backup.
- Risiko/kendala: Phase 3A tetap belum selesai karena ticket history belum diimpor dan archive key recoverable serta canonical field disposition belum diselesaikan. Keputusan defer archive recovery tetap berlaku.
- Rollback: revert perubahan dokumentasi bila keputusan owner berubah; tidak ada data/schema rollback.
- Langkah berikutnya: lanjutkan ke Phase 3B dengan mock/sanitized fixtures tanpa live endpoint; pertahankan scanner fail-closed sampai provider completeness dibuktikan. Tidak membuat commit.

## 2026-12-01 WIB — Perjelas crosswalk user scope sesuai keputusan owner

- Phase: Phase 3A — klarifikasi mapping entitas legacy ke v3.
- Tindakan/file: memperbarui crosswalk dan aturan scope pada `docs/Master-Data-Migration.md`; menambahkan catatan handover ini. Tabel kini membedakan migrasi identitas user dari pemberian scope v3.
- Database target: tidak ada koneksi atau perubahan database.
- Perintah tersanitasi: pencarian referensi dokumen dan `git diff --check`.
- Hasil aktual: baris lama `user_region/user_branch/user_area/user_sa → user_scopes` tidak lagi menyatakan scope tersebut akan dimigrasikan. Dokumen menetapkan akun impor inactive/zero-scope; scope v3 diberikan eksplisit oleh Superadmin. Master crosswalk region/branch/area/service_area tetap seperti keputusan owner.
- Risiko/kendala: 3A tetap belum selesai; mapping master dan field ticket terdokumentasi, tetapi historical ticket belum dijalankan pada database persisten.
- Rollback: revert dokumentasi jika owner mengubah kebijakan; tidak ada data yang perlu dipulihkan.
- Langkah berikutnya: cek ulang keselarasan crosswalk dengan `Legacy-Field-Mapping.md` dan schema aktual; lanjutkan historical migration hanya setelah archive recovery dan disposition field siap. Tidak membuat commit.

## 2026-12-01 WIB — Proyeksikan actual solution dari field legacy

- Phase: Phase 3A — penyelarasan disposition field historical ticket berdasarkan keputusan pemilik.
- Tindakan/file: menambahkan proyeksi `description_actual_solution` → `tickets.actual_solution` di `packages/db/src/legacy-ticket-attributes.ts`; menambah test nilai terisi dan NULL; mengubah disposition kolom di `packages/db/src/legacy-ticket-target-contract.ts` beserta ekspektasi test; memperbarui `docs/Legacy-Field-Mapping.md`; mencatat ADR-076 di `docs/Decision-Log.md`.
- Database target: tidak ada koneksi atau perubahan database.
- Perintah tersanitasi: `bun test packages/db/src/legacy-ticket-attributes.test.ts packages/db/src/legacy-ticket-target-contract.test.ts packages/db/src/legacy-ticket-import-page.test.ts`; `bun run typecheck`; `git diff --check`.
- Hasil aktual: test atribut dan target contract lulus (6 test, 17 assertion); typecheck web/API/worker lulus dengan 0 diagnostic Svelte. Test integrasi importer berhenti di guard `test_database_target_rejected` karena URL dan nama database disposable tidak diberikan; tidak ada database yang disentuh. Test kontrak actual solution sebelumnya RED (nilai `undefined`), lalu GREEN setelah proyeksi ditambahkan.
- Keputusan teknis: konfirmasi pemilik menetapkan `description_actual_solution` setara dengan NOSSA `Actual_Solution`; nilai teks diproyeksikan tanpa transformasi ke `actual_solution` dan tetap terarsip. Ini tidak mengubah output API/UI atau kebijakan field sensitif. Catatan handover sebelumnya yang menyatakan ekuivalensi belum terbukti disupersede oleh keputusan ini.
- Risiko/kendala: test end-to-end importer belum dieksekusi karena guard membutuhkan database disposable eksplisit. Baris historis yang mungkin sudah pernah diimpor tidak otomatis di-backfill; sebelum re-import, diperlukan migrasi auditable bila memang ada data terdampak.
- Rollback: sebelum impor historis, revert atribut, test, disposition, ADR-076 dan mapping docs; tanpa rollback database. Setelah impor, pulihkan melalui migrasi yang direview dengan backup dan rekonsiliasi.
- Langkah berikutnya: jalankan integration test importer hanya dengan target database disposable yang diverifikasi; lanjutkan daftar disposition field Phase 3A lainnya. Tidak membuat commit.

## 2026-12-01 WIB — Tambah penyimpanan input tingkat DATIN dari NOSSA

- Phase: Phase 3A — menutup gap schema untuk input classifier dari endpoint.
- Tindakan/file: menambahkan `tickets.c_description_serviceid` pada `packages/db/src/schema.ts`; menambah disposition legacy `endpoint_only_null_on_legacy_import`; response contract `packages/contracts/src/nossa-incident-response.ts` kini membawa alias yang sudah divalidasi; test response dan target contract diperbarui. Drizzle menghasilkan `packages/db/drizzle/0007_majestic_piledriver.sql` dan snapshot metadata. Memperbarui `docs/Field-Mapping.md`, `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, ADR-077 di `docs/Decision-Log.md`, dan catatan ini.
- Database target: PostgreSQL lokal `dompis_v3`, role `root` untuk migration; sebelum perubahan terverifikasi ada 3 ticket, 0 archive, 7 migration entries, dan kolom belum ada. Role runtime `dompis_api` tidak berhak menjalankan migration, sehingga migration diterapkan transaksional sebagai database owner; tidak mengubah row ticket/archive.
- Perintah tersanitasi: `bun run db:generate`; `bun test packages/contracts/src/nossa-incident-response.test.ts packages/contracts/src/nossa-row-aliases.test.ts packages/db/src/legacy-ticket-target-contract.test.ts`; `bun run typecheck`; migration SQL 0007 di dalam transaksi; post-check katalog/count.
- Hasil aktual: 10 test/38 assertion lulus; typecheck web/API/worker lulus; `git diff --check` lulus sebelum catatan handover; migration 0007 terdaftar sebagai entry ke-8. Post-check: `c_description_serviceid` adalah nullable text, 3 ticket tetap, 0 archive, 0 nilai field terisi, 8 migration entries. Response sanitizer mengembalikan nilai `C_DESCRIPTION_SERVICEID` dari fixture open/closed, termasuk literal `null`.
- Keputusan teknis: v2 memakai nilai tepat K1/K2 hanya saat type 1 DATIN; nilai lain termasuk literal teks `null` menghasilkan fallback K3. Snapshot tabel ticket MySQL tak memiliki field ini, maka import historis NULL; NOSSA endpoint menyediakan input ini. Tidak dimasukkan ke API/UI.
- Risiko/kendala: kontrak response dan kolom DB siap, tetapi live endpoint-to-ticket upsert belum dibuat sehingga polling belum menulis field ini ke tabel. Migrator biasa gagal karena DATABASE_URL fallback ke least-privilege `dompis_api`; migrasi lokal owner dilakukan hanya setelah memverifikasi target `dompis_v3`, kolom belum ada, dan row count. Tidak ada credential dicatat.
- Rollback: selama nilai masih 0, rollback development dapat revert source/docs dan menghapus kolom nullable serta entry migration secara terkontrol; jangan drop setelah writer mulai mengisi.
- Langkah berikutnya: integrasikan response observation ke endpoint writer dalam task sync; contoh malformed booking dan Workzone di final bersifat sintetis, sedangkan audit terdokumentasi berisi aggregate 7,329 invalid booking, 7,171 unmatched Workzone, dan 16 Workzone kosong. Tidak membuat commit.

## 2026-12-01 WIB — Verifikasi parity DATIN dan tandai batas data lokal

- Phase: Phase 3A — verifikasi ulang aturan klasifikasi/TTR dan koreksi klaim kualitas sumber.
- Tindakan/file: membandingkan `dompis_v2/app/libs/tickets/ttr-comply.ts` dan `app/config/jenis-tiket.ts` secara read-only dengan `packages/contracts/src/ticket-type-candidate.ts` serta `ticket-b2b-ttr-compliance.ts`. Memperjelas direct Workzone matching pada `docs/Legacy-Field-Mapping.md`; menandai seluruh aggregate snapshot sebagai data local-dev/non-production pada `docs/Migration-Validation.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Legacy-Classification-TTR-Reference.md`, dan `docs/Phase-3A-Migration-Readiness.md`; menambahkan catatan koreksi ini.
- Database target: tidak ada koneksi atau perubahan database.
- Perintah tersanitasi: source inspection `rg`/`sed`; `bun test packages/contracts/src/ticket-type-candidate.test.ts packages/contracts/src/ticket-b2b-ttr-compliance.test.ts packages/contracts/src/nossa-incident-response.test.ts`; `bun run typecheck`; `git diff --check`.
- Hasil aktual: v2 dan v3 sama untuk DATIN tier classification: hanya `K1`/`K2` yang dipakai eksplisit; input lain mengarah ke suffix `K3` ketika candidate type-1 adalah DATIN. Threshold comply sama: K1/default 1.5 jam, K2 3.6 jam, K3 7.2 jam; SIP TRUNK memakai aturan 10 jam terpisah. Test lulus 15 tests/72 assertions; web/API/worker typecheck lulus (Svelte 0 error/0 warning); `git diff --check` lulus setelah koreksi dokumentasi. Tidak ada production DB atau endpoint yang diakses.
- Koreksi evidence: angka 7.329 invalid booking, 7.171 unmatched Workzone, dan 16 blank Workzone berasal dari snapshot database lokal `dompis_db`, yang bukan produksi. Sesuai klarifikasi owner, angka itu bisa berasal dari kesalahan data saat pembuatan/import v2 lokal; jangan jadikan klaim atau kriteria data produksi. Bukti contoh tanggal sintetik ditandai sebagai contoh parser, bukan raw source. Workzone tetap dicocokkan langsung terhadap master tanpa parent/fuzzy lookup.
- Risiko/kendala: production source belum diprofilkan. Kolom `c_description_serviceid` dan response observation sudah ada, tetapi upsert live NOSSA ke `tickets` belum diimplementasikan; nilai tetap belum otomatis tersimpan dari polling.
- Rollback: ubah kembali label lingkungan/statistik dokumen hanya jika ada snapshot produksi terdaftar yang membuktikan kondisi lain; aturan bisnis tidak berubah. Tidak ada database rollback.
- Langkah berikutnya: lanjutkan integrasi writer NOSSA agar response observation memasok input classifier dan nilai kolom ticket; profile production only after a separately authorized and registered snapshot. Tidak membuat commit.

## 2026-12-01 WIB — Revalidasi Phase 3A setelah mapping ticket diperbarui

- Phase: Phase 3A — full-snapshot revalidation dan integrasi field mapping ke importer.
- Tindakan/file: menambah assertion end-to-end pada `packages/db/src/legacy-ticket-import-page.test.ts` untuk memastikan `description_actual_solution` tersimpan sebagai `actual_solution` dan field endpoint-only `c_description_serviceid` tetap NULL pada import historis. Memperbarui `docs/Execution-Readiness.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Migration-Validation.md`, dan catatan ini.
- Database target: snapshot lokal `dompis_db` dipulihkan ke container MySQL disposable oleh runner; PostgreSQL integration test memakai database disposable `dompis_v3_test_phase3a_fields_20261201`, schema 0000–0007. Sebelum drop: 0 tickets, 0 archives, 0 migration runs, 0 checkpoints. Scratch dihapus. Persistent PostgreSQL `dompis_v3` tidak ditulis dan tetap 3 demo tickets/0 archives.
- Perintah tersanitasi: `bun run migration:legacy:dry-run`; `createdb` dari `template0`, `psql -f` migrations 0000–0007; `DATABASE_URL=<local scratch socket URL> DOMPIS_TEST_DATABASE_NAME=<scratch> bun test packages/db/src/legacy-ticket-import-page.test.ts`; query count sebelum `dropdb`; `bun run typecheck`; `git diff --check`.
- Hasil aktual: full dry-run exit 0 atas 1,108,814 source rows, 84 kolom, 1,108,772 candidate, 42 invalid incident, 0 normalized collision, dan 135 source_vlookup; hasil hanya agregat dan tidak ada row target ditulis. Integration test lulus 1 test/17 assertions: actual solution tersimpan dari source sintetis; c_description_serviceid NULL untuk legacy; compliance, archive/replay dan quarantine assertions lulus. Typecheck web/API/worker lulus; diff check lulus. Current local disk headroom setelah dry-run: 5.6 GiB; rehearsal full writer sebelumnya pernah memakai sekitar 5.8 GB sebelum WAL/backup.
- Keputusan teknis: mapping baru telah diverifikasi pada transform database aktual di disposable. DATIN tier logic telah dibandingkan langsung dengan v2 dan tes shared classifier/TTR lulus. Hasil quality dari MySQL `dompis_db` lokal bukan klaim production.
- Risiko/kendala: persistent historical import masih belum dijalankan karena pemilik secara eksplisit menunda archive recovery pada development Mac; kapasitas disk saat ini juga kurang dari footprint full writer rehearsal ditambah WAL/backup. Tidak menulis data archive yang tidak recoverable dan tidak memaksakan import yang dapat memenuhi disk.
- Rollback: integration test membersihkan row di dalam finally; scratch diperiksa kosong lalu dihapus. Tidak ada perubahan business data pada `dompis_v3` atau MySQL.
- Langkah berikutnya: Phase 3A masih terbuka pada persistent history import. Sebelum dapat ditutup, diperlukan archive key yang dapat dipulihkan sesuai keputusan pemilik serta disk headroom dan backup/restore terkini yang memadai; setelah itu jalankan satu import terbatas/reconciled pada `dompis_v3`. Tidak membuat commit.

## 2026-12-01 WIB — Rekonsiliasi gate migrasi historis dan status backup

- Phase: Phase 3A — audit kelanjutan setelah validasi field import.
- Tindakan/file: meninjau ulang kontrak target kolom Drizzle, pemetaan 84 field, status writer/replay, kebijakan pemulihan arsip yang sudah diputuskan pemilik, dan bukti backup PostgreSQL. Mengoreksi `docs/Execution-Readiness.md` serta `docs/Phase-3A-Migration-Readiness.md` agar membedakan kelengkapan bentuk kolom dari parity semantik/report, dan agar tidak menyebut backup enam-migration sebagai backup schema terkini 0000–0007.
- Database target: tidak ada koneksi atau perubahan database pada tindakan ini. Ruang Data lokal dicek dengan `df -h /System/Volumes/Data`: tersedia 4.5 GiB. Bukti terakhir `dompis_v3` tetap delapan migration, 3 demo tickets, 0 archive; tidak dibaca ulang pada tindakan ini.
- Perintah tersanitasi: `git diff --check`; `df -h /System/Volumes/Data`; inspeksi statis `sed`/`rg` atas readiness, migration mapping, dan database access runbook.
- Hasil aktual: `git diff --check` lulus. Dokumentasi kini menyatakan backup yang sudah dipulihkan adalah sebelum migration 0006/0007; restore backup untuk schema terkini belum diverifikasi. Kontrak setiap kolom target dan shape row importer sudah eksplisit serta integration-tested berdasarkan hasil sebelumnya, tetapi parity semantik seluruh value/report tetap belum terbukti. Tidak ada test aplikasi dijalankan karena perubahan kali ini hanya dokumentasi.
- Keputusan teknis: tidak menulis history terenkripsi persisten dengan key yang belum bisa dipulihkan, sesuai keputusan pemilik menunda recovery arsip. Dengan 4.5 GiB tersedia dan rehearsal writer sebelumnya menggunakan sekitar 5.8 GB sebelum overhead WAL/backup, full historical import tidak aman untuk dijalankan.
- Risiko/kendala: Phase 3A belum selesai. Persistent history import menunggu pemilik membuka kembali keputusan recovery key, headroom disk dan rollback backup schema 0000–0007; canonical semantic/report parity juga tetap harus direkonsiliasi. Tidak ada live NOSSA/produksi yang diakses.
- Rollback: perubahan dokumentasi dapat direvert per dua file readiness dan entri handover ini; tidak ada rollback database/runtime.
- Langkah berikutnya: setelah keputusan key recovery berubah dan kapasitas memadai, buat serta uji encrypted backup/restore schema terkini, kemudian jalankan import bertahap pada `dompis_v3` dengan accounting/reconciliation. Sampai itu terjadi, lanjutkan pekerjaan Phase 3A yang tidak membutuhkan historical writes. Tidak membuat commit.

## 2026-12-01 WIB — Owner meniadakan backup baru sebagai syarat impor lokal

- Phase: Phase 3A — koreksi gate operasional berdasarkan keputusan pemilik.
- Tindakan/file: mengoreksi `docs/Execution-Readiness.md` dan `docs/Phase-3A-Migration-Readiness.md` agar backup penuh schema PostgreSQL terbaru tidak lagi dicantumkan sebagai prasyarat import ke database lokal development; memperjelas bahwa backup tetap dicatat sebagai opsi pemulihan, bukan blocker untuk pekerjaan ini.
- Database target: tidak ada akses atau perubahan database. `dompis_v3` tetap tidak ditulis dalam tindakan ini.
- Perintah tersanitasi: inspeksi `rg` pada gate backup; `git diff --check`.
- Hasil aktual: keputusan owner kini tercermin di readiness docs. `git diff --check` lulus. Tidak ada test aplikasi dijalankan karena perubahan hanya dokumentasi.
- Keputusan teknis: idempotent checkpoint/replay menjadi mekanisme recovery proses ETL yang terputus pada target local-dev. Keputusan ini tidak mengubah kebutuhan agar data arsip historis sensitif tetap dapat didekripsi; owner sebelumnya menunda recovery key. Ruang disk terbaru 4.5 GiB masih di bawah footprint rehearsal sekitar 5.8 GB.
- Risiko/kendala: Phase 3A tetap terbuka pada kunci arsip yang dapat dipulihkan, disk headroom, parity/reconciliation, serta persistent import. Tidak mengakses NOSSA atau produksi.
- Rollback: revert perubahan readiness dan entri handover ini jika keputusan owner berubah; tidak ada data/schema/runtime rollback.
- Langkah berikutnya: lanjutkan persiapan yang tidak menulis data historis; sebelum import, tunggu key recovery yang owner izinkan dan ruang disk yang cukup. Tidak membuat commit.

### Koreksi kapasitas disk pada pemeriksaan akhir 2026-12-01

- Pemeriksaan ulang `df -h /System/Volumes/Data` setelah update dokumen menunjukkan 3.6 GiB tersedia (sebelumnya pada sesi ini 4.5 GiB). Nilai readiness diperbarui ke pengukuran terbaru. Penyebab perbedaan tidak diinvestigasi dan tidak ada file yang dihapus.

## 2026-12-01 WIB — Phase 3A ditutup untuk ETL engineering dan rehearsal development

- Phase: Phase 3A — penutupan berdasarkan perubahan scope owner ADR-078.
- Tindakan/file: mencatat keputusan pemilik untuk tidak menyalin seluruh history dari snapshot lokal MySQL ke database development; memindahkan persistent production history migration, recoverable archive operation, dan source/report reconciliation ke Phase 7. Memperbarui `docs/Decision-Log.md`, `docs/Implementation-Plan.md`, `docs/Execution-Readiness.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0D-Design-Readiness.md`, `docs/README.md`, serta catatan ini.
- Database target: tidak ada akses atau perubahan DB pada tindakan penutupan ini. Status target terakhir yang telah diverifikasi: local PostgreSQL `dompis_v3`, 8 migrations, 3 demo tickets, 0 legacy archives. Tidak ada ticket/history MySQL yang disalin ke target persisten.
- Perintah tersanitasi: `bun --no-env-file test packages/db/src/legacy-ticket-target-contract.test.ts packages/db/src/legacy-ticket-attributes.test.ts packages/db/src/legacy-ticket-core.test.ts packages/db/src/legacy-ticket-type-projection.test.ts packages/db/src/legacy-ticket-ttr-audit.test.ts packages/contracts/src/ticket-type-candidate.test.ts packages/contracts/src/ticket-kpi-segment.test.ts packages/contracts/src/ticket-ttr-compliance-projection.test.ts`; `bun run typecheck`; `git diff --check`.
- Hasil aktual: 28 targeted tests lulus dengan 108 assertions; Svelte check menemukan 0 error dan 0 warning, API/worker TypeScript typecheck selesai; `git diff --check` lulus. Bukti rehearsal sebelumnya mencakup full-snapshot dry-run 1,108,814 rows, isolated writer/replay/checkpoint recovery dan crash-after-commit replay. Ini membuktikan tooling/rehearsal, bukan pemindahan history ke `dompis_v3`.
- Keputusan teknis: Phase 3A ditutup khusus untuk ETL engineering/rehearsal sesuai ADR-078. Local development menggunakan demo tickets dan sanitized fixtures. Pemindahan riwayat persisten tetap wajib sebelum cutover, dan hanya memakai snapshot produksi yang disetujui. Tidak membuat archive key, tidak membuat backup baru, dan tidak menjalankan bulk import.
- Risiko/kendala: Phase 7 cutover masih memerlukan snapshot produksi, recoverable archive key, ruang penyimpanan memadai, parity/reconciliation, dan persetujuan cutover. Phase 3B sync, Phase 4 reporting, dan tahap sesudahnya belum selesai. Database development tidak merepresentasikan history lama.
- Rollback: perubahan ini hanya mengubah scope/workflow documentation; dapat disupersede lewat ADR jika pemilik meminta import lokal kembali. Tidak ada data/schema rollback.
- Langkah berikutnya: mulai Phase 3B sesuai Implementation Plan, memakai sanitized NOSSA fixtures dan tanpa live endpoint call sampai budget/credential disetujui. Tidak membuat commit.

## 2026-12-01 WIB — Phase 3B: pemisahan window saat offset NOSSA jenuh

- Phase: Phase 3B — helper pagination adaptif pertama.
- Tindakan/file: menambahkan `splitNossaWindowAtMaximumOffset` di `packages/contracts/src/nossa-window-scan.ts`, mengekspos kontrak publiknya dari `packages/contracts/src/index.ts`, menambah test RED→GREEN di `packages/contracts/src/nossa-window-scan.test.ts`, dan mendokumentasikan batas jaminan di `docs/Sync-Engine.md`.
- Database target: tidak ada koneksi database dan tidak ada perubahan DB.
- Perintah tersanitasi: `bun --no-env-file test packages/contracts/src/nossa-window-scan.test.ts`; `bun run typecheck`; `git diff --check`.
- Hasil aktual: tes awal gagal karena export belum ada; setelah implementasi, 6 test/16 assertions lulus. Typecheck web menemukan 0 error/0 warning; API dan worker `tsc` selesai dengan exit 0. `git diff --check` lulus.
- Keputusan teknis: split memakai integer epoch seconds pada interval half-open. Batas split menjadi akhir eksklusif child pertama dan awal inklusif child kedua, sehingga tidak ada gap/overlap. Window 1 detik menghasilkan `minimum_window_width_reached`; helper tidak menyatakan coverage lengkap.
- Risiko/kendala: provider memakai batas `date_from/date_to` inclusive dan bukti boundary/fractional-second masih tidak cukup untuk menerjemahkan interval internal menjadi request. Short page juga tetap tidak membuktikan kelengkapan coverage. Tidak ada endpoint live dipanggil.
- Rollback: hapus helper/export/test dan catatan `Sync-Engine.md`; tidak ada schema/data rollback.
- Langkah berikutnya: implementasikan request builder/list-response validator dengan fixture; pastikan observasi yang berhasil tetap bisa diproses tanpa memajukan checkpoint jika coverage belum terbukti. Tidak membuat commit.

### Hasil verifikasi lengkap dan cleanup — 2026-12-01 WIB

- Tindakan/file tambahan: menyelaraskan status Phase 3A scope ADR-078 di `docs/Implementation-Plan.md`, `docs/Execution-Readiness.md`, `docs/Phase-3A-Migration-Readiness.md`, `docs/Phase-0C-Contract-Access-Discovery.md`, `docs/Phase-0C-Owner-Decision-Packet.md`, `docs/Phase-0D-Design-Readiness.md`, dan `docs/README.md`.
- Database target: scratch PostgreSQL `dompis_v3_test_phase3b_window_20261201`, dibuat dari `template0`, dimigrasikan 0000–0007, digunakan hanya untuk full test suite lalu dihapus. `dompis_v3` tidak disentuh.
- Hasil aktual: full suite `bun --no-env-file test` dengan explicit guarded scratch target lulus 164 tests/662 assertions. Percobaan awal tanpa explicit target ditolak oleh guard seperti yang diharapkan. Percobaan pertama dengan URL scratch dari sandbox mendapat `ERR_POSTGRES_CONNECTION_REFUSED`; readiness/socket read outside sandbox dan pengulangan full suite escalated lalu berhasil. Scratch DB berhasil dihapus. `bun run typecheck`, split helper tests (6/16 assertions), dan `git diff --check` lulus.
- Keputusan/risiko: Phase 3A berstatus complete hanya untuk engineering dan isolated rehearsal; tidak ada historical ticket copy ke local `dompis_v3`. Production history migration tetap Phase 7. Phase 3B baru memulai helper split; request boundary/response mapping/checkpoint writer belum dibuat. Tidak ada live endpoint call.
- Rollback: tidak ada data persisten untuk rollback; dokumen dapat disupersede melalui ADR baru, helper dapat dihapus sebelum dipakai runtime.

## 2026-12-01 WIB — Phase 3B: validasi response halaman NOSSA

- Tindakan/file: menambahkan `validateNossaWindowPageResponse` dan tipe request/hasil di `packages/contracts/src/nossa-window-response.ts`; test fixture di `packages/contracts/src/nossa-window-response.test.ts`; export publik di `packages/contracts/src/index.ts`; serta memperbarui `docs/Sync-Engine.md`. Validator memeriksa envelope, resource teramati, bentuk filter, limit/offset/count, incident, status, tipe source clock dan alias konflik; requested resource dan observed resource tetap terpisah.
- Database target: tidak ada endpoint live atau `dompis_v3` diakses. Full-suite integration memakai scratch `dompis_v3_test_phase3b_window_20261201`, dibuat dari template0 dan dimigrasikan 0000–0007, lalu dihapus. Target persisten tidak berubah.
- Perintah tersanitasi: `bun --no-env-file test packages/contracts/src/nossa-window-response.test.ts`; `DATABASE_URL=<guarded local socket URL for scratch> DOMPIS_TEST_DATABASE_NAME=<scratch> bun --no-env-file test`; `bun run typecheck`; `git diff --check`; migration SQL 0000–0007/`dropdb` pada scratch.
- Hasil aktual: validator lulus 4 tests/16 assertions; full suite lulus 168 tests/678 assertions; typecheck web/API/worker lulus (Svelte 0 error/0 warning); `git diff --check` lulus. Ekspektasi awal untuk duplicate row dipindahkan ke inspector scan yang memang memeriksa pengulangan; validator response tetap fokus pada envelope dan identitas per row.
- Keputusan teknis: parser mengembalikan source row hanya untuk penggunaan internal worker; jangan paparkan ke DTO atau log. Ini validasi envelope/identitas minimum, bukan full canonical projection dan bukan bukti coverage.
- Risiko/kendala: mapping penuh, request builder untuk date boundary inclusive, HTTP transport/retry/rate budget, checkpoint transaction dan ticket writer belum diimplementasikan. Provider pagination/boundary completeness tetap belum terbukti; worker wajib fail-closed. Tidak ada live NOSSA call.
- Rollback: hapus module/test/export dan pembaruan `Sync-Engine.md`; tidak ada schema/data rollback.
- Langkah berikutnya: implementasikan projection allowlist per field dan request builder dari kontrak yang tersedia; kemudian scan driver yang dapat memproses observasi tanpa memajukan checkpoint saat coverage belum terbukti. Tidak membuat commit.

### Revalidasi metadata optional dan suite penuh — 2026-12-01 WIB

- Perubahan lanjutan: page validator sekarang memeriksa tipe optional `matched_by`, `is_induk`, dan `induk_gamas`. Test baru gagal pada nilai bertipe salah lalu lulus setelah validasi metadata dipisahkan dari envelope validation.
- Hasil aktual final: `bun --no-env-file test` pada scratch lulus 168 tests/680 assertions; `bun run typecheck` lulus untuk web/API/worker; `git diff --check` lulus. Scratch `dompis_v3_test_phase3b_window_20261201` dihapus sesudah tes. Tidak ada data target persisten berubah.

## 2026-12-01 WIB — Phase 3B: request target window NOSSA yang bounded

- Phase: Phase 3B — pembentukan target request list-window.
- Tindakan/file: menambahkan `buildNossaWindowPageRequestTarget` di `packages/contracts/src/nossa-window-request.ts`, test di `packages/contracts/src/nossa-window-request.test.ts`, export publik di `packages/contracts/src/index.ts`, dan batas perilakunya di `docs/Sync-Engine.md`.
- Database target: suite memakai PostgreSQL scratch lokal `dompis_v3_test_phase3b_request_20261201`, dibuat dari `template0` dan migrations 0000–0007; full suite selesai dan scratch dihapus. Database persisten `dompis_v3` tidak diakses/diubah. Tidak ada endpoint NOSSA live dipanggil.
- Perintah tersanitasi: `bun test packages/contracts/src/nossa-window-request.test.ts packages/contracts/src/nossa-window-response.test.ts packages/contracts/src/nossa-window-scan.test.ts`; `DATABASE_URL=<localhost scratch URL> DOMPIS_TEST_DATABASE_NAME=<scratch> bun test`; `bun run typecheck`; `git diff --check`; migrasi SQL 0000–0007 dan `dropdb` pada scratch.
- Hasil aktual: tes kontrak terarah 12/12 lulus dengan 39 assertions. Full suite lulus 170 tests/685 assertions. Typecheck web/API/worker exit 0 dan Svelte melaporkan 0 error/0 warning. `git diff --check` lulus sebelum catatan ini ditambahkan. Percobaan suite tanpa nama URL yang lolos guard dan percobaan dari sandbox menghasilkan penolakan guard/koneksi seperti yang diharapkan; full suite berhasil saat dijalankan dengan akses lokal yang disetujui terhadap scratch.
- Keputusan teknis: resource dibatasi ke `nossa` dan `nossa_closed`, path tetap, date filters divalidasi dan query di-encode melalui `URLSearchParams`, limit maksimum 1000 dan offset maksimum 5000. Input tanggal merupakan batas provider inclusive yang diberikan caller; builder tidak mengubah half-open window menjadi inclusive karena perilaku batas pecahan detik belum terverifikasi. Builder tidak melakukan HTTP dan tidak membuktikan coverage.
- Risiko/kendala: list fixture nyata, boundary behavior, kontrak completeness/sort provider, transport/retry, canonical projection, transaction writer dan checkpoint belum tersedia/terimplementasi. Worker tetap harus fail-closed dan tidak memajukan checkpoint dari halaman parsial/uncertain.
- Rollback: hapus module/test/export dan paragraf terkait di `docs/Sync-Engine.md`; tidak ada rollback schema atau data.
- Langkah berikutnya: lanjutkan ke projection source-row allowlist dan validasi tipe per field menggunakan `Field-Mapping.md`; jangan menyatakan data halaman siap ditulis sebelum seluruh field mapping/canonical clear semantics lulus fixture.

## 2026-12-02 WIB — Phase 3B: typed source projection offline

- Phase: Phase 3B — allowlist projection dari response NOSSA menjadi source fields canonical.
- Tindakan/file: menambahkan `packages/contracts/src/nossa-ticket-projection.ts` dan test sintetisnya; mengekspor kontrak dari `packages/contracts/src/index.ts`; mendokumentasikan batas helper di `docs/Sync-Engine.md`; memperbarui status workstream di `docs/Execution-Readiness.md`. Perubahan request/response/window helper yang sudah ada di working tree dipertahankan.
- Database/upstream: tidak ada akses database, endpoint live, atau worker. Tidak ada perubahan pada `.DS_Store` meski file itu sudah modified sebelum pekerjaan ini.
- Perilaku: hanya memetakan typed source fields yang telah ditetapkan di `Field-Mapping.md`; timestamp eksplisit/offsetless dinormalisasi ke UTC (offsetless memakai WIB), numeric string diparse ketat dan JSON numeric dibatasi 15 digit signifikan, boolean obsolete menerima boolean/0/1 yang didukung. Field hilang tetap tidak hadir; explicit null tetap null; nilai invalid ditolak; field di luar allowlist diabaikan.
- Perintah/verifikasi: `bun --no-env-file test packages/contracts/src/nossa-ticket-projection.test.ts packages/contracts/src/nossa-window-request.test.ts packages/contracts/src/nossa-window-response.test.ts packages/contracts/src/nossa-window-scan.test.ts` — 16 tests/60 assertions lulus; `bun run typecheck` — web Svelte 0 error/0 warning, API dan worker TypeScript sukses; `git diff --check` bersih.
- Siklus test: test projection pertama dijalankan sebelum modul ada dan gagal karena import hilang; setelah implementasi, assertion awal menampakkan dua input fixture yang tidak valid/ambang presisi yang longgar; test diperbaiki untuk menguji kontrak yang dimaksud dan suite target lulus.
- Batas/risiko: projection belum merupakan canonical ticket row. Belum ada derivasi source_vlookup/workzone/lifecycle/bucket/KPI, hashing, HTTP transport/retry/rate limiter, writer database changed-only, checkpoint/revision transaction, atau SSE. Beberapa semantik provider tetap tidak diketahui. Short page dan offset pagination tidak membuktikan coverage; worker tetap harus fail-closed.
- Rollback: hapus projection module/test/export dan catatan Sync-Engine/Execution-Readiness/Handover bila kontrak berubah; tidak ada rollback data/schema.
- Langkah berikutnya: bangun mapper derived-field dengan fixture serta fake transport dan writer/checkpoint integration di database disposable; lanjutkan tanpa memanggil endpoint live sampai izin/budget baru tersedia. Phase 3B belum selesai dan tidak boleh dinyatakan release-ready.

## 2026-12-02 WIB — Phase 3B: bounded HTTP adapter dan fail-closed page driver

- Phase: Phase 3B — fetch satu halaman dengan retry terbatas dan kumpulkan halaman berurutan tanpa mengklaim coverage.
- Tindakan/file: menambahkan `apps/worker/src/nossa-client.ts` serta fake-fetch tests, `apps/worker/src/nossa-window-driver.ts` serta pagination tests; worker mendeklarasikan dependency workspace `@dompis/contracts` di `apps/worker/package.json` dan `bun.lock` diperbarui. `docs/Sync-Engine.md` dan `docs/Execution-Readiness.md` kini mencatat perilaku/batas tersebut.
- Upstream/database: semua test memakai fixture sanitasi dan fake fetch. Tidak ada live NOSSA atau PostgreSQL digunakan. `pg_isready` melaporkan `/tmp:5432 - no response`, sehingga full DB-backed suite tidak dijalankan pada giliran ini. Worker entrypoint tetap disabled secara default dan belum menghubungkan client/driver ke writer.
- Perilaku adapter: timeout default 15 detik (maksimal 30 detik); total attempt dibatasi 3 (konfigurasi maksimal 5); network error/5xx retry dengan backoff; 401 berhenti; 429 menunggu `Retry-After` sampai lima menit atau mengembalikan delay untuk scheduler bila lebih lama. Error tidak membawa payload/header credential. Base URL dengan userinfo ditolak.
- Perilaku driver: halaman offset sequential divalidasi, duplikat dan mismatch dihentikan; observasi yang telah diterima dikembalikan saat error berikutnya, tetapi setiap hasil selalu `coverageProven=false` dan `checkpointEligible=false`. Offset 5000 yang jenuh menghasilkan `split_required`; driver belum membuat request child karena penerjemahan internal half-open ke filter inclusive provider belum terbukti.
- Verifikasi final: fake client + driver dan kontrak terkait lulus 29 tests/98 assertions; `bun run typecheck` lulus untuk Svelte (0 error/0 warning), API, dan worker; `git diff --check` lulus. Percobaan RED import client awal gagal karena module belum ada; setelah implementasi tiga test success gagal karena fixture envelope menggunakan pembungkus dan page limit yang salah, lalu fixture dikoreksi. Driver test awal mengharapkan fetch setelah short page; kontrak yang benar berhenti di observed-end, jadi skenario diubah untuk memicu fetch error setelah full page. Test tambahan mengungkap header Retry-After malformed diterima sebagai tanggal oleh parser umum serta nilai delta-seconds sangat besar tidak boleh fallback ke retry cepat; parser kini menerima hanya delta-seconds/HTTP-date yang dikenal dan mempertahankan penundaan besar dalam bentuk bounded numeric result. Suite target kemudian hijau.
- Dependency install: `bun install` awal ditolak sandbox karena cache di luar workspace; rerun melalui jalur escalated yang disetujui berhasil memperbarui lockfile tanpa perubahan versi dependency.
- Risiko/blocker: belum ada canonical row derivation dari source_vlookup/workzone/lifecycle/bucket/KPI; ticket/status-event/quarantine/revision/checkpoint transactional writer belum dibuat; no-loss checkpoint integration dan SSE belum diuji. Split child fetch dan provider completeness masih open. Probe live terdahulu sudah habis; permintaan budget baru belum dijawab.
- Rollback: hapus client/driver/test files, hapus dependency workspace worker lalu jalankan `bun install`, dan pulihkan doc updates; tidak ada schema/data rollback.
- Langkah berikutnya: implementasikan canonical derive/write boundary dan checkpoint transaction di scratch database setelah PostgreSQL lokal tersedia; lanjutkan dengan izin budget probe baru untuk validasi inclusive boundary, offset shifting/completeness. Phase 3B belum complete/release-ready.

## 2026-12-02 WIB — Phase 3B: transactional canonical batch writer

- Phase: Phase 3B tetap **in progress**, belum release-ready.
- Tindakan/file: menambahkan `packages/db/src/nossa-ticket-writer.ts` dan tes integrasi sintetis. Writer memakai transaksi Bun SQL, advisory lock tunggal yang sama dengan importer, validasi sync run aktif, merge source fields allowlist, callback derived-fields eksplisit, insert/update batch dengan perbandingan null-safe, pertahankan UUID dan `first_source_seen_at`, status-event, revision/NOTIFY, dan counter run atomik. Perubahan dokumentasi di `docs/Sync-Engine.md`, `docs/Execution-Readiness.md`, serta `docs/Implementation-Plan.md` mencatat cakupan implementasi dan gap yang tersisa.
- Database target: PostgreSQL scratch lokal `dompis_v3_test_phase3b_writer_20261202`, dibuat dari `template0` dan dimigrasikan 0000–0007. `dompis_v3` persisten tidak disentuh; tidak ada endpoint live atau customer data.
- Perilaku: gagal tertutup untuk batch invalid, incident duplikat, writer lock sibuk, dan sync run yang bukan `running`. Satu batch yang berubah menulis tiket, event, data revision, notification transactional dan progres run dalam satu commit. Replay identik tidak menambah versi/revision/event. Writer sengaja tidak membuat atau memajukan checkpoint karena seluruh hasil driver sekarang `checkpointEligible=false`.
- Perintah/verifikasi: `bunx tsc --noEmit --strict --target ESNext --module ESNext --moduleResolution bundler --skipLibCheck packages/db/src/nossa-ticket-writer.ts packages/db/src/nossa-ticket-writer.test.ts` lulus; integrasi `bun --no-env-file test` dengan `DATABASE_URL` dan `DOMPIS_TEST_DATABASE_NAME` menunjuk hanya ke scratch lulus 1 test/11 assertions; full suite pada scratch lulus 191 tests/767 assertions; `bun run typecheck` lulus (Svelte 0 error/0 warning); tujuh file kontrak/worker terkait lulus 32 tests/110 assertions; `git diff --check` lulus sebelum perubahan entry ini.
- Risiko/gap: derive lengkap berdasar semua source_vlookup/workzone/field semantics belum disambungkan; durable quarantine, checkpoint transaction, coverage/completeness proof, child-window fetch, SSE consumer/runtime wiring dan live source boundary evidence masih terbuka. Live probe sebelumnya habis dan user belum memberi bounded budget baru; tidak ada live call dibuat. Phase sebelumnya, 3A, tetap complete hanya untuk engineering/rehearsal; import persisten ke development DB defer ke Phase 7.
- Cleanup: scratch DB masih ada pada saat entry ini ditulis dan harus dihapus setelah final verifikasi. Tidak ada persistent schema/data changes.
- Rollback: hapus writer dan test serta dokumentasi status implementasi; tidak ada schema/data rollback.
- Langkah berikutnya: setelah verifikasi akhir, hapus scratch; lanjutkan offline derive/checkpoint/SSE only where contracts are settled. Provider completeness gate stays open pending bounded authorization and evidence. Tidak membuat commit.

## 2026-12-02 WIB — Phase 3B: approved canonical derivation

- Phase: Phase 3B masih **in progress**.
- Tindakan/file: menambahkan `packages/contracts/src/nossa-ticket-derived.ts` beserta fixture sintetis dan export publik. Deriver menggabungkan lifecycle, `source_vlookup` ticket-type, KPI segment, dan operational-bucket rules; `rule_version` menyertakan versi semua classifier. Tes writer integrasi memakai deriver ini. `docs/Field-Mapping.md`, `docs/Sync-Engine.md`, `docs/Implementation-Plan.md`, dan `docs/Execution-Readiness.md` kini membedakan derivasi offline yang siap dari sync runtime yang belum siap.
- Batas semantik: tidak mengarang NOSSA mapping untuk `classification_flag`, `classification_path`, atau `sqm_update_reason`; classifier menggunakan fakta kanonik yang telah ada dan input hilang mengikuti aturan explicit-match/unknown. Catalog harus diberikan dari `source_vlookup` snapshot otoritatif; runtime loader dengan bukti snapshot belum dibuat.
- Database target: scratch PostgreSQL `dompis_v3_test_phase3b_derived_20261202`, dibuat dari `template0`, dimigrasikan 0000–0007, dipakai untuk writer test dan full suite, lalu dihapus. Database persisten `dompis_v3` tidak disentuh; tidak ada endpoint live dipanggil.
- Verifikasi aktual: domain derivation tests lulus 3 tests/4 assertions; writer integration lulus 1 test/11 assertions; full suite lulus 194 tests/771 assertions; `bun run typecheck` lulus (Svelte 0 error/0 warning); strict TS untuk derivation/writer lulus; `git diff --check` lulus sebelum entry ini.
- Yang masih menghalangi penyelesaian Phase 3B: provenance loader source catalog; keputusan/kontrak field untuk classification flag/path dan clear/omission; bounded quarantine; checkpoint transaction yang hanya menerima proof coverage; runtime scan-to-writer/SSE; provider-inclusive child-window execution; serta provider pagination/completeness evidence. Worker tetap disabled. Probe NOSSA baru membutuhkan budget request/durasi yang disetujui; tidak ada percobaan live.
- Rollback: hapus deriver dan test/export serta catatan dokumen; tidak ada schema/data rollback.
- Langkah berikutnya: lanjutkan implementasi hanya pada input mapping yang sudah disahkan; jangan aktifkan checkpoint/runtime sampai sumber catalog dan provider completeness gate terbukti. Tidak membuat commit.

## 2026-12-02 WIB — Phase 3B: follow-up probe authorized, credentials unavailable

- Persetujuan: owner menyetujui maksimum 6 GET dalam 5 menit untuk pemeriksaan boundary dan pagination provider.
- Preflight: konfigurasi lokal hanya memuat nama variabel `DATABASE_URL`, `SYNC_ENABLED`, `TZ`, dan `APP_ORIGIN`; `QOSMIC_BASE_URL`/`QOSMIC_API_KEY` tidak ada di `.env` atau environment proses. Pemeriksaan hanya mencetak nama variabel dan metadata aman; nilai secret tidak dibaca/dicetak.
- Hasil: **0 GET dikirim**. Tidak ada retry, endpoint request, database access, atau payload NOSSA yang diambil. Perubahan scope hanya pada catatan `docs/Data-Contract.md` dan `docs/Execution-Readiness.md`; `dompis_v3` tidak disentuh.
- Gate: budget approval tetap berlaku; untuk menjalankan probe, pemilik perlu mengonfigurasi base URL dan API key melalui secret store/environment lokal (jangan kirim credential ke chat). Probe dibatasi tepat 6 GET/5 menit, tanpa retries, hanya mencatat pagination/date metadata yang disanitasi. Hasil sample tetap tidak membuktikan completeness saat concurrent updates.
- Verifikasi: belum ada test karena dokumentasi approval/preflight saja; `git diff --check` perlu dijalankan setelah entry ini.
- Langkah berikutnya: jalankan probe setelah konfigurasi lokal tersedia; jangan mengaktifkan worker atau memajukan checkpoint berdasarkan approval saja.

## 2026-12-02 WIB — Phase 3B: bounded NOSSA boundary/pagination probe

- Approval/budget: owner authorized up to 6 GETs in 5 minutes. The local `.env` was then configured with bridge URL and key; neither value was printed, copied into output, or added to docs.
- Requests: five upstream requests returned HTTP 200; one initial sandbox transport attempt failed before any HTTP response and was counted conservatively against the 6-operation ceiling. No retries. Queries used only `/nossa-closed`, the 2026-11-29 day window, and one exact WIB second; query shapes were page offsets 0/3, repeated 0, and exact-second offsets 0/1. No incident identifiers or source payload fields were logged or stored.
- Sanitized result: page offsets 0 and 3 each returned 3 rows and matching `meta.count/limit/offset`; observed resource `nossa_closed`; offset-3 timestamps were nonincreasing. Repeated offset 0 returned 3 rows and the same first `Status_Date`, but incident identity/order was not retained for comparison. Exact-second boundary returned one row exactly at the requested second for offset 0; offset 1 was empty.
- Conclusion/limit: this validates page metadata and one inclusive exact-second observation. It does not prove incident order stability, dense-tie behavior, offset-ceiling coverage, or completeness under concurrent updates. `checkpointEligible` remains false; Phase 3B is not complete/release-ready.
- Database: none accessed. No ticket/customer/source payload was persisted. `.env` remains untracked/unchanged by agent.
- Verifikasi: `git diff --check` will be run after this entry; no code or tests changed for the probe.
- Next: continue offline work on runtime/checkpoint/quarantine/SSE gaps without advancing coverage. Any further provider probe requires a new bounded approval. No commit made.

## 2026-12-02 WIB — Phase 3B: authenticated ticket revision SSE

- Tindakan/file: menambahkan `packages/db/src/index.ts::listenForTicketChanges`, `apps/api/src/ticket-revision-stream.ts`, dan route `GET /api/tickets/events` di `apps/api/src/ticket-revision-events.ts`, lalu memasangnya di `apps/api/src/app.ts`. SSE memerlukan `tickets.read`, mengirim event ID/current revision saja, melakukan catch-up setelah reconnect, mengabaikan payload invalid/non-monotonic, menggabungkan antrean ke revision terbaru, dan melepas listener saat koneksi berakhir. Tidak ada ticket facts di stream; client tetap memakai route baca ber-scope.
- Database target: PostgreSQL scratch `dompis_v3_test_phase3b_sse_20261202`, dibuat dari `template0`, dimigrasikan 0000–0007, digunakan untuk integration/full suite lalu dihapus. `dompis_v3` persisten tidak disentuh. Listener test memicu hanya `pg_notify` sintetis.
- Verifikasi: test fokus stream + route auth + database LISTEN/NOTIFY lulus 5 tests/21 assertions; full suite lulus 199 tests/792 assertions; `bun run typecheck` lulus (Svelte 0 error/0 warning; API/worker TypeScript pass); `git diff --check` lulus sebelum entry ini.
- Risiko/gap: browser EventSource consumer belum dibuat; worker scan-to-writer belum di-wire; checkpoint tetap tertahan. Provider probe 2026-12-02 hanya membuktikan page metadata dan satu inclusive second, bukan completeness. Worker tetap disabled.
- Cleanup: scratch DB dihapus sesudah pengujian; tidak ada data ticket yang ditulis. Tidak ada live NOSSA call pada langkah SSE ini.
- Langkah berikutnya: implementasikan checkpoint/quarantine dan worker pipeline hanya setelah mapping/catalog provenance tersedia; jangan memajukan coverage sampai bukti provider memadai. Tidak membuat commit.

## 2026-12-02 WIB — Phase 3B: Ticket Management SSE consumer

- Tindakan/file: `apps/web/src/routes/ticket-management/+page.svelte` kini membuka same-origin `EventSource` hanya setelah session memiliki `tickets.read`. Consumer memvalidasi revision numerik dan monotonic, me-refresh halaman list aktif serta detail yang sedang dipilih melalui endpoint scoped yang sudah ada, menggabungkan refresh bersamaan, dan menutup EventSource saat route dilepas.
- Data boundary: SSE hanya dipakai sebagai sinyal perubahan; client tidak membaca payload ticket dari stream dan tidak mengubah scope/filter.
- Verifikasi: `bun run typecheck` lulus termasuk Svelte 0 error/0 warning dan API/worker TypeScript; `git diff --check` lulus. API/DB/SSE suite penuh 199 tests/792 assertions lulus pada langkah sebelumnya sebelum perubahan consumer; tidak ada test browser khusus di repo.
- Batas: worker belum memproduksi runtime writes; karena itu consumer belum menerima notifikasi sync NOSSA yang nyata. Coverage/checkpoint tetap fail-closed.
- Langkah berikutnya: selesaikan worker-to-writer/quarantine/checkpoint only when catalog provenance, field clear semantics, and provider completeness gates are resolved. Tidak membuat commit.

## 2026-12-02 WIB — Phase 3B: durable safe rejection records

- Tindakan/file: menambahkan `packages/db/src/nossa-rejection-writer.ts` dan mengekspornya melalui `packages/db/src/index.ts`. Writer memakai advisory lock yang sama dengan writer tiket, hanya menerima batch hingga 500 dan run berstatus `running`, membatasi reason ke tiga kode projection, mensyaratkan digest 32 byte, dan menulis `payload=NULL`. `sync_runs.rejected` bertambah hanya untuk quarantine baru; replay idempotent. Checkpoint tidak disentuh.
- Test: menambahkan integration test `packages/db/src/nossa-rejection-writer.test.ts` untuk replay/counter/payload-null dan validasi digest. Test DB belum dijalankan karena `pg_isready` melaporkan `/tmp:5432 - no response`; guard mewajibkan PostgreSQL disposable lokal dengan nama DB eksplisit.
- Verifikasi yang dijalankan: `bun run typecheck:api` lulus; `bun run typecheck:worker` lulus; `bunx tsc --noEmit --target ES2022 --module preserve --moduleResolution bundler --strict --types bun packages/db/src/nossa-rejection-writer.ts packages/db/src/nossa-rejection-writer.test.ts` lulus; `git diff --check` lulus.
- Data/keamanan: tidak ada koneksi database atau NOSSA live. Tidak ada payload mentah, field sumber bebas, atau secret yang ditulis dalam log/dokumen.
- Status/gap: implementasi quarantine kini tersedia tetapi belum dihubungkan ke scanner worker. Phase 3B belum selesai: katalog `source_vlookup` berprovenance snapshot, semantik `classification_flag/path` dan clear/omission, worker scan-to-writer, checkpoint yang membuktikan coverage, child-window execution, serta bukti provider completeness masih terbuka. Worker tetap disabled dan probe budget sebelumnya tetap exhausted.
- Rollback: revert file writer/test, export, baris readiness, dan entry handover ini; tidak ada perubahan schema/data.
- Langkah berikutnya: siapkan scratch PostgreSQL terverifikasi untuk menjalankan test; lanjutkan integrasi worker menggunakan dependency catalog yang tervalidasi. Jangan hidupkan worker atau checkpoint sebelum gate mapping dan coverage ditutup. Tidak membuat commit.

## 2026-12-02 WIB — Reconcile owner-provided NOSSA response shape

- Tindakan: menambahkan alias eksplisit `Induk_Gamas` → `Induk_gamas` untuk variasi spelling pada resource closed. Menambahkan tes alias sintetis dan mencatat bahwa kedua contoh owner menunjukkan page pertama penuh (100/100), sehingga belum membuktikan pagination lengkap.
- Data: hanya bentuk key/metadata yang dipakai; isi payload pelanggan tidak disalin ke repository, fixture, atau log.
- Verifikasi: `bun test packages/contracts/src/nossa-row-aliases.test.ts packages/contracts/src/nossa-ticket-projection.test.ts packages/contracts/src/nossa-window-response.test.ts` lulus (12 tests, 48 assertions); `git diff --check` lulus.
- Status: parser shape tambahan siap. Refresh realtime belum aktif: worker entrypoint masih disabled/not implemented; scan-to-writer belum dirangkai; snapshot `source_vlookup`, omission/clear semantics, dan bukti pagination masih menjadi gate. Tidak ada live HTTP request atau database write pada tugas ini.
- Langkah berikutnya: tutup gate tersebut, hubungkan worker scan ke transactional writer, lalu jalankan worker dengan interval polling yang dikonfigurasi; SSE akan membuat layar aktif memuat ulang sesudah commit. Tidak membuat commit.

## 2026-12-02 WIB — Compose bounded NOSSA scan and projection cycle

- Tindakan: menambahkan `apps/worker/src/nossa-sync-cycle.ts` untuk menyusun pemindaian halaman berurutan, projection allowlist, batching maksimum 500 observasi melalui `writeNossaTicketBatch`, serta rejection melalui `writeNossaRejections` yang hanya menyimpan incident, reason code, dan SHA-256 digest. Hasil coverage driver tidak diubah dan checkpoint tetap selalu tidak eligible.
- Tes: menambahkan tes sintetis untuk dispatch observasi dan sink rejection; `bun test apps/worker/src/nossa-sync-cycle.test.ts` lulus 2 tests/9 assertions; `bun run typecheck:worker` lulus.
- Batas: cycle kini terikat ke writer database, tetapi belum runtime-to-DB activation. Entry point tetap `sync_worker_not_implemented`; pembuatan/penyelesaian run, loader snapshot katalog, polling schedule, provider completeness, child windows, dan checkpoint transaction belum selesai. Tidak ada database atau endpoint live yang diakses.
- Perubahan docs: `docs/Sync-Engine.md` menjelaskan cakupan helper dan gap aktivasi.
- Next: sambungkan dependency injection ke worker runtime setelah katalog lookup dan pembuktian cakupan ditutup; minta batas request live baru sebelum validasi/aktivasi terhadap endpoint.

## 2026-12-02 WIB — Add bounded NOSSA derivation catalog snapshot

- Tindakan: menambahkan `apps/worker/src/nossa-catalog.ts`. Loader mengambil maksimum 1.000 baris `source_vlookup` dalam satu query terurut; snapshot kosong, oversize, malformed, atau key lookup duplikat ditolak. Row diurutkan dan dibekukan di memori, lalu SHA-256 snapshot dimasukkan ke `rule_version` setiap derivasi.
- Tes: `bun test apps/worker/src/nossa-catalog.test.ts` lulus 2 tests/5 assertions; `bun run typecheck:worker` lulus.
- Batas: PostgreSQL loader belum dijalankan terhadap DB karena layanan PG lokal belum terverifikasi tersedia; snapshot belum disambungkan ke sync run atau worker entrypoint. Tidak ada DB/HTTP live access.
- Validasi skema: `rule_version` bertipe `text`, jadi digest tidak dibatasi panjang `varchar`.
- Next: verifikasi batas kolom `rule_version`, uji loader pada scratch PostgreSQL, lalu rangkai run lifecycle/poll scheduler dengan auth header NOSSA yang terverifikasi. Endpoint belum boleh dipanggil tanpa batas GET baru.

## 2026-12-02 WIB — Phase 3B: wire disabled polling runtime and adaptive child scans

- Tindakan/file: worker kini memiliki `nossa-adaptive-window.ts` untuk membagi window jenuh menjadi child request inclusive per detik (maksimal 16 window), `nossa-catalog.ts` untuk snapshot `source_vlookup` yang deterministik dan hash-versioned, `nossa-sync-run.ts` untuk lifecycle durable run, `nossa-poll-scheduler.ts` untuk poll open 2 menit dengan overlap 15 menit dan closed 5 menit dengan lookback 7 hari, serta `apps/worker/src/index.ts` yang tetap disabled-by-default. Sync cycle menghubungkan projection ke transactional ticket writer dan digest-only rejection writer. `packages/db` mengekspor boundary writer yang dipakai worker. `.env.example` mendokumentasikan variabel tanpa credential.
- Semantik coverage: page offset yang jenuh memicu pemindaian child ranges tanpa gap/overlap pada detik integer; dedupe mempertahankan observasi terakhir yang diproses. Semua hasil tetap `coverageProven=false`, `checkpointEligible=false`, dan run berstatus `partial`, termasuk bila hasil child tampak lengkap. Tidak ada checkpoint write.
- Verifikasi aktual: `bun run typecheck` lulus (web: 0 error/0 warning, API dan worker TypeScript lulus); `bun test apps/worker/src/nossa-runtime-config.test.ts apps/worker/src/nossa-poll-scheduler.test.ts apps/worker/src/nossa-adaptive-window.test.ts apps/worker/src/nossa-sync-run.test.ts apps/worker/src/nossa-sync-cycle.test.ts apps/worker/src/nossa-catalog.test.ts packages/contracts/src/nossa-row-aliases.test.ts` lulus 16 tests/48 assertions; `git diff --check` lulus. Test DB untuk run/writer/quarantine belum berjalan; `pg_isready` sebelumnya tidak menemukan PostgreSQL lokal pada `/tmp:5432`.
- Batas/gate: worker tidak dijalankan. Tidak ada koneksi database, perubahan data, atau request live di tahap ini. Batas header auth NOSSA belum terverifikasi; `classification_flag/path`, clear semantics field, resolusi workzone ke scope kanonik, provenance katalog otoritatif, dan bukti pagination/completeness belum tuntas. Probe 6 operasi sebelumnya membuktikan metadata halaman dan satu inclusive second saja; budget itu sudah habis. Child-window encoding tidak membuktikan kelengkapan saat offset bergeser atau data berubah bersamaan.
- Status: Phase 3B tetap **in progress**, belum memenuhi gate selesai/release. Ticket Management akan reload list/detail scoped saat revision SSE berubah setelah commit, tetapi runtime belum menghasilkan update nyata karena tetap disabled dan belum diuji dengan DB.
- Rollback: revert runtime/scheduler/catalog/adaptive-scan/sync-run/cycle files, perubahan export/dependency/config sample, dan catatan docs; tidak ada migrasi atau data rollback.
- Langkah berikutnya: verifikasi loader dan run lifecycle di scratch PostgreSQL; selesaikan mapping auth/workzone dan semantik null/omission dari kontrak otoritatif; baru setelah persetujuan budget baru, lakukan probe bounded untuk stabilitas pagination/completeness. Jangan enable worker atau checkpoint sebelum gate tersebut tertutup. Tidak membuat commit.

## 2026-12-02 WIB — Phase 3B: integration verification availability check

- Pemeriksaan: `pg_isready` mengembalikan `/tmp:5432 - no response`; perintah lanjutan tidak dijalankan karena tidak ada server PostgreSQL disposable untuk test. Tidak mencoba membuat database, menyalakan service, mengakses `dompis_v3`, atau menjalankan runtime worker.
- Status kerja: typecheck dan unit suite offline dari entry sebelumnya tetap menjadi verifikasi terakhir yang tersedia; DB integration belum terverifikasi. Tidak ada perubahan kode pada pemeriksaan ini.
- Gate yang memerlukan input/bukti eksternal tetap: koneksi scratch PostgreSQL yang eksplisit, kontrak header NOSSA/workzone dan null/omission yang otoritatif, serta batas GET baru untuk probe pagination/completeness. Tidak ada live request dikirim.

## 2026-12-02 WIB — Phase 3B: offline production bundle verification

- Verifikasi: `bun run build` lulus untuk SvelteKit static build dan API bundle; `bun build apps/worker/src/index.ts --target bun --outdir /private/tmp/dompis-v3-worker-build` lulus untuk worker bundle. `git diff --check` lulus. Build web mengeluarkan warning environment NO_COLOR/FORCE_COLOR, tanpa kegagalan.
- Batas: ini hanya membuktikan compile/bundle. Worker tidak dieksekusi, sehingga tidak ada kemungkinan DB/API request yang dibuat oleh runtime. PostgreSQL tetap tidak tersedia di `/tmp:5432`; DB integration, live auth, mapping dan completeness masih belum terbukti.
- Status: Phase 3B tetap in progress dan runtime tetap disabled-by-default; tidak ada deployment/commit.

## 2026-12-02 WIB — Phase 3B: disposable PostgreSQL integration pass

- Infrastruktur: membuat cluster PostgreSQL 18.7 sementara dan database `dompis_v3_test_phase3b`, menjalankan migrasi 0000–0007, lalu menghapus database, menghentikan cluster, dan membersihkan direktori/bundle temporary. Database persisten `dompis_v3` tidak disentuh; tidak ada NOSSA HTTP call.
- Perubahan yang dipicu tes: `nossa-rejection-writer.test.ts` kini menghapus baris quarantine sebelum sync run agar memenuhi FK; `nossa-rejection-writer.ts` menghitung semua rejection observations ke `fetched` pada replay, sementara `rejected` tetap hanya menghitung quarantine row baru. Menambahkan integration test `apps/worker/src/nossa-sync-run.integration.test.ts` yang menjalankan loader katalog→scan fake→projection→ticket writer→finalisasi run dan memastikan hasil `partial` tanpa checkpoint.
- Verifikasi aktual: integrasi writer/quarantine lulus 3 tests/16 assertions; integrasi worker run lulus 1 test/4 assertions; full `bun --no-env-file test` pada DB disposable lulus 215 tests/841 assertions; `bun run typecheck` lulus (web 0 error/0 warning, API/worker pass); `bun run build` lulus untuk web/API dan `bun build apps/worker/src/index.ts --target bun` lulus; `git diff --check` lulus.
- Dokumen diperbarui: `Sync-Engine.md`, `Implementation-Plan.md`, `Execution-Readiness.md` kini membedakan integrasi disposable yang sudah terbukti dari runtime/bridge live yang belum diuji.
- Temuan awal: tes pertama mengungkap urutan cleanup quarantine yang salah dan counter replay `fetched` yang kurang; keduanya diperbaiki dan tes diulang hijau. Tes awal guard juga menolak nama database yang tidak mengikuti pola `dompis_v3_test_*`; tes kemudian dijalankan di database terverifikasi yang benar.
- Batas/gate: Phase 3B **belum complete/release-ready**. Tidak ada bukti live bahwa pagination stabil/lengkap saat concurrent updates; budget GET terdahulu sudah habis. Auth header NOSSA, explicit-null clear semantics, `classification_flag/path`, registered catalog provenance, workzone-to-scope mapping dan runtime deployment config/role belum diverifikasi. Worker tetap disabled; hasil scan selalu partial dan checkpoint tidak maju.
- Next: minta budget GET bounded baru untuk mengumpulkan bukti pagination/completeness; tetapkan kontrak auth-header dan field semantics dari sumber otoritatif; validasi workzone mapping/catalog provenance; setelah itu jalankan rehearsal runtime dengan konfigurasi non-production dan tetap non-checkpoint sampai seluruh coverage gate terbukti. Tidak membuat commit.
## 2026-12-02 WIB — Reconcile NOSSA bridge documentation

- Sumber kontrak: dokumentasi bridge yang ditempel pemilik untuk `/nossa`, `/nossa-closed`, dan `/ticket-by-service`; tidak ada request live.
- Perubahan: runtime kini membentuk `Authorization: Bearer <key>` tetap, mempertahankan default konservatif lokal 20 request/menit (di bawah batas provider 50/menit), base URL contoh memakai origin, dan builder window `nossa_closed` menolak tanggal sebelum 2026-01-01 serta window lebih dari 31 tanggal kalender. Batas limit 1.000/offset 5.000 dan scope provider REG-4/REG-5 tetap sesuai kontrak. Polling berkala tidak mengirim filter incident/status.
- Verifikasi: test fokus request-window dan runtime-config lulus 7 tests/16 assertions; `bun run typecheck` lulus; `git diff --check` lulus.
- Kontrak terbuka: deskripsi `/nossa` menyebut open/in-progress, tetapi respons GET nyata yang diberikan pemilik berisi CLOSED/RESOLVED. Tanpa konfirmasi semantik populasi dan bukti pagination stabil/completeness, hasil run tetap partial dan checkpoint dilarang. Dokumentasi juga mendefinisikan fallback exact incident untuk induk GAMAS; jalur polling window tidak memakai fallback tersebut.
- Keamanan/status: worker tetap disabled; tidak ada endpoint live, database, payload pelanggan, atau credential yang diakses/disalin. Tidak ada deployment atau cutover.
- Berikutnya: tutup semantik source population/status dan mapping/catalog/clear rules; validasi role deployment; baru susun bounded provider completeness plan dan aktivasi terkontrol. Phase 3B masih berjalan. Tidak membuat commit.
## 2026-12-02 WIB — Enforce confirmed NOSSA stream lifecycle

- Keputusan owner: `/nossa` membawa status open; `/nossa-closed` membawa status closed. Lifecycle yang dipakai tetap daftar eksplisit BR-01; status lain unknown.
- Temuan: payload GET `/nossa` yang diberikan owner mencakup status `CLOSED`/`RESOLVED`, bertentangan dengan kontrak stream. Ini diperlakukan sebagai anomali per-row, bukan alasan mengubah definisi stream.
- Perubahan: sync cycle sekarang memverifikasi status hasil projection terhadap stream. Baris unknown atau beda lifecycle tidak ditulis; quarantine hanya menyimpan reason `stream_lifecycle_mismatch`, incident ternormalisasi, dan digest SHA-256. Tidak ada migrasi karena `sync_quarantine.reason` sudah bertipe text tanpa enum/check allowlist.
- Verifikasi: test sintetis membuktikan baris closed pada stream open tidak mencapai writer dan masuk rejection sink. Hasil typecheck dan focused tests dicatat setelah dijalankan.
- Batas: mismatch masih membuat coverage/checkpoint tidak layak; pagination completeness, clear semantics, mapping/catalog provenance, dan konfigurasi role deployment tetap terbuka. Worker disabled; tidak ada endpoint live/DB runtime yang dipanggil.

## 2026-12-02 WIB — Support exact-incident GAMAS parent fallback

- Kontrak: docs bridge menyatakan pencarian incident dapat fallback ke induk GAMAS dan mengembalikan tiket-tiket anak dengan `is_induk=true`.
- Perubahan: `validateNossaExactIncidentResponse` kini menerima multi-row child response, mengecek konsistensi metadata induk dan seluruh row, serta mengembalikan daftar observasi plus parent context. Lookup exact biasa tetap memastikan incident row cocok; respons induk menolak incident induk muncul sebagai tiket anak.
- Verifikasi: tes red mengonfirmasi parser lama menolak fallback dengan `unexpected_lookup_mode`; setelah implementasi `bun test packages/contracts/src/nossa-incident-response.test.ts` lulus 6 tests/20 assertions.
- Batas: exact-incident helper tidak dipakai oleh periodic sync; tidak menambah budget, melakukan request live, atau menyentuh database. Semantik relasi selain metadata API yang eksplisit tidak diasumsikan.

## 2026-12-02 WIB — Reconcile Phase 3B docs and regression pass

- Audit: menghapus pernyataan lama yang menyiratkan `/nossa` boleh memuat status closed dan memperbarui catatan bahwa scan-to-writer sudah dirangkai namun tetap provisional. Menjaga gate yang belum terbukti tetap tercantum.
- Verifikasi kumulatif offline: NOSSA contracts, adaptive windows, HTTP scheduler/config, sync-cycle, run lifecycle, dan lifecycle tests lulus `bun test` terarah — 52 tests/193 assertions; `bun run typecheck` lulus (web 0 errors/0 warnings; API/worker TypeScript pass); `git diff --check` lulus.
- Tidak dijalankan: full suite karena integration tests mensyaratkan target PostgreSQL disposable eksplisit yang belum disiapkan pada giliran ini. Tidak ada DB, endpoint, atau worker runtime yang dijalankan.
- Status/gate: Phase 3B belum selesai. Masih diperlukan bukti pagination/completeness provider untuk checkpoint; keputusan sumber yang otoritatif untuk `classification_flag/path` dan clear semantics; verifikasi provenance katalog/workzone mapping serta role runtime di deployment target. Worker tetap disabled, run tetap partial, checkpoint tetap tidak eligible.
- Berikutnya: minta keputusan/bukti untuk gate tersebut, lalu jalankan DB-backed integration dan bounded provider verification sesuai budget baru sebelum mengaktifkan runtime. Tidak ada commit.

## 2026-12-02 WIB — Guard worker DB identity and profile local role blocker

- Read-only target: PostgreSQL 18.7 `dompis_v3`, `BEGIN READ ONLY`, statement timeout 5 seconds; no data changes or endpoint requests.
- Aggregate evidence: `source_vlookup` 135 rows, `workzones` 394, `regions` 4, demo tickets 3. The 26 distinct Workzone codes from the owner-provided sample resolve uniquely by local workzone code. Count parity for source_vlookup does not prove exact content provenance.
- Runtime-role evidence: `dompis_worker` exists but is NOLOGIN, non-superuser, and lacks required catalog/ticket/run privileges. No privilege or hierarchy changes were authorized or made.
- Implementation: added `nossa-worker-database-readiness.ts`; worker startup now fails before starting scheduler unless `current_user` is exactly `dompis_worker`, LOGIN, non-superuser/non-BYPASSRLS, not a member of other roles, does not own sync tables, and has the required source catalog/ticket/run/status-event/revision/quarantine privileges. Errors log a fixed event only.
- Tests: worker role validator passed 1 test/9 assertions; worker typecheck passed. Cumulative NOSSA regression suite is recorded separately; worker bundle check and `git diff --check` are pending after documentation edits.
- Gate/status: this prevents unsafe activation but does not provision the absent grants. Provider completeness, classification flag/path and explicit-null clear semantics remain open. Worker stays disabled and no checkpoint can advance.
- Full disposable verification: created `dompis_v3_test_phase3b_final_20261202` from `template0`, applied migrations 0000–0007, ran the complete suite outside the sandbox after sandbox socket access was refused, then dropped the scratch DB. Result: `bun --no-env-file test` — 220 tests/860 assertions pass; no live/local business database was used. The earlier sandbox attempts are not the final test result.
- Final build: `bun run typecheck` passed (Svelte 0 errors/0 warnings; API/worker TypeScript pass); `bun run build` passed for web/API; `bun build apps/worker/src/index.ts --target bun --outdir /private/tmp/dompis-v3-worker-build` passed; `git diff --check` passed. Build emitted only the existing NO_COLOR/FORCE_COLOR environment warning.

## 2026-12-02 WIB — Correct bridge scope interpretation

- Owner clarification: REG-4/REG-5 are labels in the NOSSA bridge API's fixed Area-3 filter, not identifiers in the application's region hierarchy.
- Correction: removed the mistaken local hierarchy compatibility gate from active Phase 3B readiness docs. The read-only mapping count above is historical diagnostic evidence only; it is not an application blocker or a reason to alter local master data.
- Remaining blockers are the runtime database role/grants, upstream completeness evidence, unresolved field semantics, and authoritative catalog provenance. No hierarchy or grants were changed.

## 2026-12-02 WIB — Stage least-privilege worker grants

- Audit finding: `scripts/provision-local-database-roles.sql` created `dompis_worker` as NOLOGIN but omitted the table grants required by the implemented worker preflight and writers. Its unconditional `CREATE ROLE` also prevented safely rerunning it after the role already existed.
- Change: added only `source_vlookup`, `tickets`, `sync_runs`, `sync_revision`, `ticket_status_events`, and `sync_quarantine` privileges. The script now creates absent roles and fails closed if existing roles have unsafe attributes or worker memberships. It grants no archive, user, or session access. `dompis_worker` remains NOLOGIN.
- Contract clarification: ADR-079 applies the documented full-row `SELECT *` response semantics: explicit JSON null clears nullable mapped source fields; an omitted key preserves prior value. `classification_flag/path` are absent from the bridge response and remain unknown; they do not block ingestion. Existing bucket tests assert unknown where required input is absent.
- Docs: updated `Execution-Readiness.md`, `Sync-Engine.md`, `Data-Contract.md`, `Decision-Log.md`, and corrected the stale source-profile note in `Database-Access.md` that incorrectly described API REG labels as an application hierarchy mismatch.
- Verification: focused projection/merge/bucket tests passed (23 tests/54 assertions); `git diff --check` passed after the SQL script edit. No database grant script was executed; effective privileges remain unverified on the persistent target.
- Remaining Phase 3B gates: provider pagination/completeness evidence and runtime role credential/effective-privilege verification on the intended target. API REG-4/REG-5 labels are not app region identifiers. Worker remains disabled and checkpoints remain ineligible.

## 2026-12-02 WIB — Verify role provisioning on disposable PostgreSQL

- Target: fresh PostgreSQL 18.7 cluster and database `dompis_v3` under `/private/tmp/dompis-v3-role-validation-20261202`; migrations 0000–0007 applied. This was isolated from persistent `dompis_v3`.
- Verification: `scripts/provision-local-database-roles.sql` completed twice successfully against the same scratch database, proving rerun behavior with existing roles. Aggregate privilege query showed `dompis_worker` remains NOLOGIN, non-superuser, NOINHERIT, and has no role memberships; every required catalog/ticket/run/status-event/revision/quarantine privilege was true; archive SELECT was false.
- Cleanup: scratch PostgreSQL server stopped and its temporary directory removed. Persistent local database and role state were not touched.
- Results: focused projection/merge/operational-bucket tests passed 23 tests/54 assertions. Final `git diff --check` is recorded after this documentation update.
- Catalog evidence review: the owner-authorized local import record documents the registered 135-row source snapshot's exact eight-column SHA-256 matching before/after commit and on replay, with zero rows inserted on replay. The current API database URL is intentionally denied SELECT on `source_vlookup`; no privilege escalation was made for a new hash query. The sync worker receives catalog SELECT in the reviewed script, verified on scratch.
- Remaining Phase 3B gates: obtain provider pagination/completeness evidence under a newly approved GET budget; provision/verify runtime credentials and effective grants on the intended target. Worker remains disabled and checkpoint-ineligible.

## 2026-12-02 WIB — Final Phase 3B documentation reconciliation

- Audit: reviewed the current Phase 3B readiness row, implementation-plan status, sync-engine contract, and latest verification records. Corrected stale sync-engine text that still treated null/omission semantics and authoritative catalog mapping as unresolved after ADR-079 and the registered catalog checksum evidence. Clarified that API REG-4/REG-5 labels are provider scope metadata and do not participate in app workzone resolution.
- Local status: implementation and disposable PostgreSQL role-grant verification are committed; persistent `dompis_worker` remains NOLOGIN/ungranted, and the worker remains disabled. Latest recorded full verification is 220 tests/860 assertions, typecheck and builds passing; this change is docs-only.
- Remaining external gates: provider-backed stable pagination/completeness evidence sufficient to make a coverage/checkpoint claim, requiring a fresh bounded GET authorization and credential; runtime credential provisioning and effective worker grants on the intended non-production target. Current runs must remain `partial`; no checkpoint may advance and no live endpoint/worker activation was performed.
- Next action: resume after the GET request budget/credential and target provisioning method are supplied/authorized, then execute bounded provider and target-runtime rehearsal. Suggested commit message: `docs(sync): reconcile Phase 3B contract status`.

## 2026-12-02 WIB — Derive technical category from Symptom

- Owner decision: parse only the exact category in the second `|`-delimited `Symptom` segment; `TECHNICAL`, `NONTECHNICAL`, and `NON TECHNICAL` are recognized after case/whitespace normalization. Missing/other category remains unknown. Existing non-empty source `classificationFlag` has precedence.
- Implementation: added `classifyNossaSymptomCategory` and `resolveNossaClassificationCategory`; derived operational buckets now use Symptom only as a fallback. No inferred `classification_flag` is persisted. Bumped `operational-bucket-v2` and `nossa-derived-v2`.
- Reclassification: an existing ticket gets the new derived result on its next accepted NOSSA observation. No bulk history reclassification or DB mutation was performed; any broad reclassification needs a separate bounded plan and approval.
- Verification: focused tests passed 25 tests/38 assertions; full contract suite passed 109 tests/355 assertions; `bun run typecheck`, `bun run build`, worker bundle, and `git diff --check` passed. Build emitted only the existing NO_COLOR/FORCE_COLOR warning. No live NOSSA request or persistent DB operation.
- Commit message: `feat(sync): derive ticket category from NOSSA symptom`.

## 2026-12-02 WIB — Re-audit Phase 3B after Symptom rule

- Readiness audit: provider pagination driver intentionally returns `coverageProven=false` and `checkpointEligible=false` for all current outcomes; local code cannot prove live offset stability or completeness. Worker startup remains disabled by default and checks a dedicated least-privilege runtime role.
- Verification: worker NOSSA tests passed 27 tests/89 assertions across adaptive windows, catalog, HTTP client/retry handling, scheduler, runtime config, sync cycle/run, window driver, and DB role preflight. Prior contract run passed 109 tests/355 assertions; typecheck, web/API build, worker bundle, and `git diff --check` passed.
- No live API call, database grant, persistent DB mutation, or deployment performed. Current git checkout was clean before this handover entry; latest implementation commit is `e618933` (`feat(sync): derive ticket category from NOSSA symptom`).
- Remaining gates at the time of that audit: a new bounded provider GET budget and explicit authorization for the local worker grant script. The provider budget was subsequently approved and executed using the existing `QOSMIC_API_KEY` as recorded below. Persistent DB grant authorization is still outstanding; worker stays disabled and checkpoints do not advance.

## 2026-12-02 WIB — Bounded QOSMIC pagination probe

- Authorization/config: owner approved 12 GET total over five minutes and clarified to use the existing `QOSMIC_API_KEY`. The key and base URL were present in `.env`; no secret value was printed. Worker config already reads `QOSMIC_API_KEY`. `SYNC_ENABLED` is false and `SYNC_DATABASE_URL` is absent, so the worker runtime was not started.
- Requests: two initial sandbox transport failures were conservatively counted against the 12-request cap. The remaining 10 GETs succeeded with HTTP 200: `/nossa` offsets 0–400 and `/nossa-closed` offsets 0–400, limit 100. Requests were sequential with no retry. Probe completed inside five minutes.
- Aggregate result: each successful page returned exactly 100 rows and matching metadata; no repeated incident IDs occurred within or across pages; Status_Date values were descending within pages and across page boundaries. `/nossa-closed` returned only CLOSED among these 500 rows. `/nossa` returned 29 rows in closed lifecycle states (CLOSED, MEDIACARE, FINALCHECK) among these 500; the existing stream-lifecycle quarantine must remain enabled.
- Limit: all sampled pages were full, only offsets through 400 were inspected, and there was no known terminal row count or repeated-page snapshot check. This is evidence of observed page shape/order, not proof of stable pagination or complete coverage. Budget is exhausted; no further GET was sent. Payload rows and incident IDs were not retained in the repository or logs.
- Remaining: additional provider evidence under a newly approved budget is still needed before any checkpoint can advance. Persistent local worker grants/credentials also remain unprovisioned; no DB or worker activation occurred.

## 2026-12-02 WIB — Repeat-page probe reporting failure

- Follow-up authorization: owner approved 12 additional GETs to compare offsets 0, 100, and 200 on each resource, then repeat offsets 0 and 100 after about one minute. A first sandbox transport failure was conservatively counted against this budget; 10 remaining GETs were sent after network escalation and returned successful JSON responses with matching resource/offset/limit metadata.
- Reporting issue: the in-memory aggregate step then threw `ReferenceError: firstCrossPageDuplicates is not defined`. No comparison result was emitted, and no response payload or incident IDs were retained. Do not use this attempt as evidence for page stability or duplicates.
- Budget: 11 of the additional 12 request cap were consumed/countable (one sandbox transport failure plus ten successful requests); one remains, which is insufficient to repeat the comparison. Do not send further requests without a new bounded approval. Correct the aggregate script before the next probe.
- No local source or persistent database was modified; worker remained disabled. Existing evidence remains the first probe only: five full pages per stream, no observed duplicate IDs or timestamp-order regressions, and 29 closed-lifecycle rows in the `/nossa` sample.

## 2026-12-02 WIB — Correct repeated-page probe and fail closed on ordering

- URL and authorization: all probe requests used only the owner-confirmed URLs `https://qosmic.solusee.id/api/metabase-bridge/nossa` (open) and `https://qosmic.solusee.id/api/metabase-bridge/nossa-closed` (closed), with the existing `QOSMIC_API_KEY`. The approved 12 additional GET budget is considered exhausted; no further request was made.
- Corrected probe result: the open stream's offset-0 page changed completely between passes (intersection 0/100), while offsets 100 and 200 remained identical in the sampled comparison. Its first-pass pages also had a cross-page `Status_Date` ordering regression. The closed stream's sampled pages remained identical across passes; no sampled duplicate or ordering regression was found. These limited samples do not prove completeness.
- Code: `NossaWindowPage` now optionally carries source `Status_Date` values. `inspectNossaWindowScan` rejects within-page and cross-page descending-order regressions; the driver returns `invalid_sequence`, preserves deduplicated observations, and keeps `checkpointEligible=false`. This prevents accepting a visibly shifted open-stream offset scan as a clean sequence.
- Verification: focused driver tests passed (12 tests, 40 assertions); full contract suite passed (110 tests, 357 assertions); `bun run typecheck` passed; `git diff --check` passed. Worker suite ran 29 tests: 28 passed and its single DB integration test stopped at the expected `test_database_target_rejected` guard because no explicitly approved disposable test database was configured. No DB integration was attempted against a persistent target.
- Runtime/gates: worker remains disabled; no database grants, persistent writes, or deployment occurred. Completeness strategy and intended-target runtime credentials/grants remain unresolved, so Phase 3B remains in progress and checkpoints must not advance.
- Suggested commit message after full local verification: `fix(sync): reject NOSSA status date pagination regressions`.

## 2026-12-02 WIB — Finish local Phase 3B pagination verification

- Exact-path guard: added contract coverage for both supported stream resources. `nossa` maps to `/api/metabase-bridge/nossa`; `nossa_closed` maps to `/api/metabase-bridge/nossa-closed`.
- Integration verification: created scratch database `dompis_v3_test_phase3b_probe_order_20261202` from `template0`, applied migrations 0000–0007, and ran the full repository suite with the explicit database-name guard. Result: 229 tests passed, 0 failed, 880 assertions. The scratch database was dropped after the run. No application database was used.
- Final focused verification after adding exact-path assertions: 16 tests passed, 0 failed, 51 assertions across the window request, window scan, and worker driver suites. `bun run typecheck` passed (web: zero errors/warnings; API and worker TypeScript passed); `git diff --check` passed.
- Phase state: local implementation/test work for observed offset ordering is complete. Phase 3B remains in progress because repeated GETs demonstrated a moving `/nossa` offset page and there is not yet a provider-approved completeness strategy. Worker remains disabled and checkpoint-ineligible. The approved QOSMIC GET budget is exhausted; no further live request, persistent worker-role grant, deployment, or commit occurred.
- Suggested commit message: `fix(sync): reject NOSSA status date pagination regressions`.

## 2026-12-02 WIB — Narrow-window QOSMIC probe and local worker provisioning

- Live request authorization: owner approved exactly 12 GETs over five minutes using `QOSMIC_API_KEY`. All 12 requests used only `https://qosmic.solusee.id/api/metabase-bridge/nossa` and `https://qosmic.solusee.id/api/metabase-bridge/nossa-closed`; the script guarded origin/path and sent no retries. All responses were HTTP 200. No incident IDs or payload rows were printed or retained.
- Probe shape/result: the fixed `2026-12-02 10:00:00`–`10:02:00` window returned 3 open rows and 18 closed rows at offset 0; offset 100 was empty for both. Repeating all four requests after one minute returned identical offset-0 incident sets (100% overlap), with nonincreasing `Status_Date` order. All pages were below the 100-row limit. Adjacent first-minute requests (`10:00:00`–`10:00:30`, `10:00:31`–`10:01:00`) returned 0 and 1 open rows, and 4 and 9 closed rows. These observations validate sparse sampled windows and stable repeated pages in that interval; they do not prove coverage under backdated changes, dense timestamp ties, or all concurrent updates.
- Response-label reconciliation: `/nossa-closed` returned the documented envelope resource `nossa_closed` (underscore), distinct from the hyphen in the URL. The aggregate `ok` flag was false; one known check compared the response label to the hyphenated URL spelling. That flag combined the resource and metadata checks, so closed-page metadata equality was not independently emitted and is not claimed from this probe. HTTP status, data-array lengths and the observed resource label were retained in aggregate only. The alias matches `Data-Contract.md` and the response validator.
- Local runtime provisioning: the first run of `scripts/provision-local-database-roles.sql` rolled back before grants because its role-state guard incorrectly required `dompis_api` to be NOLOGIN. The guard now expects `dompis_api` LOGIN, allows the separately authorized `dompis_worker` LOGIN state, and still rejects elevated role attributes/memberships; role grants then applied successfully twice on exact local target `dompis_v3`. A random worker password was stored only in ignored `.env` as `SYNC_DATABASE_URL` (mode 0600); `SYNC_ENABLED=false` remains unchanged.
- Runtime verification: the actual `checkNossaWorkerDatabaseReadiness` passed through the `dompis_worker` connection; archive SELECT was denied. No scheduler, live sync cycle, ticket write, or deployment was started.
- Verification/gates: focused endpoint/scan/driver tests and typecheck pass; the full suite on disposable DB passed 229 tests/880 assertions before the exact-path test was added, and focused tests after it passed 16/51. The 12-GET budget is exhausted. Phase 3B remains in progress until a provider completeness strategy is approved; the worker remains disabled and checkpoints remain ineligible.
- Suggested commit message for remaining tracked changes: `fix(sync): validate local worker role provisioning`.


## 2026-12-02 WIB — Apply owner sync policy and attempt local worker startup

- Owner reconfirmed the /nossa query contract: exact incident/status filters, inclusive Status_Date bounds, `Status_Date DESC`, limit max 1,000, offset max 5,000, with offset pagination potentially moving during live updates. Owner approved local-development polling and ticket writes, and confirmed source `null`/`0` values must be stored faithfully; omission remains distinct under ADR-079. Local development is the initial runtime target.
- Set the ignored local `.env` `SYNC_ENABLED=true` temporarily, keeping the exact bridge base URL, existing `QOSMIC_API_KEY`, `SYNC_DATABASE_URL`, and a 20 requests/minute cap. Reverted `SYNC_ENABLED=false` after startup was blocked, to avoid latent polling. The `bun run dev` wrapper did not pass root `.env` into its watch child; running Bun with the explicit root env path reached DB preflight.
- Both worker startups exited before creating a bridge request. The local PostgreSQL server at `127.0.0.1:5432` was stopped. `pg_ctl` start was attempted but failed because a pre-existing shared-memory block is still in use. Did not remove shared-memory state or touch DB records. GET count for this attempt: zero.
- Reconfirmed offline tests (16 passing, 51 assertions), `bun run typecheck` (web/API/worker pass), and `git diff --check`. Current limits: local PostgreSQL service restoration is required before worker readiness or any ticket write can be exercised. Provider evidence still does not justify complete coverage/checkpoint advancement. No commit made for this attempt; recommended message after service recovery and verified activation: `feat(sync): start local NOSSA polling worker`.


## 2026-12-02 WIB — Start best-effort local NOSSA polling and fix quarantine grant

- Runtime target/config: local PostgreSQL `dompis_v3`; exact API base/path uses owner-approved `QOSMIC_BASE_URL` and `QOSMIC_API_KEY`; `.env` is mode 0600 and ignored. `SYNC_ENABLED=true` for local development. One non-watch worker process remains active. Shared per-process rate gate is 20 GET/minute; open scans every 2 minutes over 15-minute overlap, closed reconciliation every 5 minutes over 7 days.
- Startup diagnosis: PostgreSQL was running/listening; sandbox connections were blocked. Outside-sandbox DB preflight reached `dompis_worker`. First open run failed because `sync_quarantine` INSERT with `ON CONFLICT(run_id,fingerprint,reason) ... RETURNING id` also needs SELECT on conflict and returned columns. The local provisioning script now grants only `SELECT(id,run_id,fingerprint,reason)`; checks confirmed the worker still cannot SELECT `incident` or `payload`. Preflight then returned `{ok:true}`.
- Live local results: open runs complete as `partial` with stream mismatch/source validation rejects quarantined; latest recorded open run fetched 2,000 in 3 pages, inserted 47, updated 137, rejected 112. Latest closed run fetched 36,616 in 82 pages and ended `partial/child_window_limit`. Current local totals at last aggregate read: 44,721 canonical tickets, 1,129 quarantine rows. These are real local business-data writes authorized by owner; no payloads or incident identifiers were printed in logs or recorded here.
- Coverage: every run remains partial/checkpoint-ineligible. The closed 7-day scan reaches the configured 16-window/offset bounds; this costs about 82 GETs per closed run at the observed density. The open/closed probes also show live offset results can move. No claim of complete source coverage; no checkpoint advancement. Only one worker process was present at the latest process check.
- Verification after code change: readiness unit test passed (10 assertions), worker TypeScript check passed, local worker readiness passed, `git diff --check` passed before the latest doc update. Final targeted verification passed 26 tests/81 assertions; full `bun run typecheck` passed for web, API, and worker; `git diff --check` passed.
- Commit message for the grant/preflight fix and runtime docs: `fix(sync): grant quarantine conflict column reads`. No commit has been created.


## 2026-12-02 WIB — Local NOSSA polling, grant fix, and rolling closed window

- Owner reconfirmed the `/nossa` API contract and approved local-development polling/writes. Source nullable JSON `null` is applied, `0` is preserved, and omission preserves the prior value under ADR-079. Local worker uses the existing QOSMIC API key, exact bridge URLs, a 20 requests/minute cap, open overlap 15 minutes, and closed polling every 5 minutes. `.env` remains ignored, mode 0600, and has `SYNC_ENABLED=true` for the active local worker.
- Startup diagnosis found the quarantine writer requires SELECT on `sync_quarantine` conflict/return columns. The provisioning SQL and worker readiness now require/grant only `id`, `run_id`, `fingerprint`, and `reason`; checks confirm `incident` and `payload` remain unreadable. Local readiness passed.
- A 7-day closed scan took 82 pages at the observed density and blocked the serialized scheduler for several minutes. Routine closed polling now uses a rolling 24-hour window to include today; previously stored rows remain untouched. Historical closed reconciliation is still separate and not complete.
- Latest observed run: open 11 pages, 6,098 fetched, 34 inserted, 141 updated, 254 quarantined; closed 15 pages, 7,377 fetched, 752 inserted, 0 rejected. Both remain provisional; closed ended `coverage_unproven`. Aggregate local totals at that check: 45,725 tickets and 2,057 quarantine rows. One worker process remains active.
- Verification: targeted sync suites passed 27 tests/83 assertions, `bun run typecheck` passed for web/API/worker, and `git diff --check` passed. No extra GET was used for the code change itself; live responses came from the owner-approved polling process.
- Phase 3B still cannot claim complete source coverage or advance checkpoints because offsets can move under live updates. No commit made. Suggested messages: `fix(sync): grant quarantine conflict column reads`; `perf(sync): narrow live closed polling window`.


## 2026-12-02 WIB — Phase 3B local polling follow-up

- Reconciled `Implementation-Plan.md` with actual local state: the default remains disabled, but the separately configured owner-approved development worker is active with `QOSMIC_API_KEY`. Polling is strictly local; no manual diagnostic GET was sent.
- Confirmed the existing worker session remains active. Subsequent cycles observed open runs of 13–14 pages (6,619–6,659 projected; 146–227 rejected) and closed runs of 15 pages (7,299 projected; 0 rejected). These results remain provisional with `coverage_proven=false`; they do not justify a checkpoint.
- Fresh validation: `git diff --check`; six targeted test files, 27 tests/83 assertions; `bun run typecheck` across web, API, and worker. All passed.
- Phase 3B local polling and write integration is operational. The phase cannot be marked complete under its documented coverage gate because the bridge exposes offset pagination without a stable snapshot/cursor, and observed live offset drift remains. Keep all scans partial and checkpoints disabled. No commit made.
- Suggested commit messages: `fix(sync): grant quarantine conflict column reads`; `perf(sync): narrow live closed polling window`.

## 2026-12-02 WIB — Apply incident status across both NOSSA endpoints

- ADR-081 removes endpoint-based lifecycle rejection from polling. Valid observations use their incident status and retain their endpoint as provenance. A valid unrecognized status maps to `unknown`. Existing quarantine entries remain audit records. Tickets previously rejected by the old rule can update on a later valid observation.
- Three new regression cases failed under the old rule. Focused cycle and lifecycle suites passed after the change (13 tests, 51 assertions). The PostgreSQL integration test with synthetic responses verified OPEN → CLOSED with the same UUID, a status event, and provenance `nossa` (1 test, 8 assertions). The isolated test database was dropped and its PostgreSQL instance stopped.
- Scope: this corrects the current polling path and defines the rule for future incident lookups. The local cursors and exact-incident scheduler are separate work. Suggested commit: `fix(sync): derive NOSSA lifecycle from incident status`.

## Local NOSSA reconciliation cursors

- Wired old-incident lookup and seven-day review into the serial polling scheduler. Applied local cursor provisioning and restarted the worker with the status-based lifecycle rule.
- The PostgreSQL regression test found a JSON double-encoding error during resume. The corrected writer passed the scratch integration test for retry, window splitting, resource switching, fallback and missing-ticket preservation.
- Previously unknown open tickets whose Status_Date is outside seven days still require broader discovery. Source coverage remains provisional.
- Runtime verification after restart: the open scan projected 6,757 observations with zero rejects. Both local cursor rows contained their expected JSON object position and NULL covered_until. Complete suite: 234 tests passed, 901 assertions. Workspace typecheck, build and diff whitespace checks passed. No seven-day pass or upstream completeness is claimed.

## 2026-12-02 WIB — Continue local Phase 3B reconciliation

- Confirmed the existing worker session is still running; did not start a second worker or issue a manual QOSMIC request. Its live polling output showed successful `nossa` and `nossa_closed` observations with `coverage_proven=false`, alongside occasional closed scan failures. Logs do not include source rows or ticket identifiers.
- Confirmed both local review cursor rows exist via the restricted worker view. The weekly cursor has a pinned seven-day range and resource position; cursor progress/completion is not inferred from row existence. The incident cursor stores its opaque resume key, which was not read into output.
- Updated `Execution-Readiness.md` to remove the stale instruction to keep the worker disabled and to reflect the owner-approved local polling, exact-incident review, weekly two-resource review, and status-based lifecycle. The prior bounded manual GET budget remains exhausted; the separately approved local worker continues under its 20 requests/minute limit.
- Phase 3B remains open as a completeness/release gate. Offset drift was observed upstream; all local runs remain provisional and checkpoints do not advance. Occasional closed scan failures are not yet classified from runtime logs, so investigate sanitized failure reasons before relying on that stream's reconciliation progress.
- Validation: `git diff --check` passed. Documentation-only update; no schema, code, manual upstream request, or additional ticket write was made.
- Suggested commit message: `docs(sync): reconcile Phase 3B runtime status`.

## 2026-12-02 WIB — Add sanitized scan failure reason and record restart blocker

- Added `failure_reason` to the structured sync-run summary and a focused test. Only the internally generated scan reason is logged; response bodies and ticket identifiers are excluded. The existing long-running worker was stopped to load the change.
- Restart attempts using both `bun --env-file=.env apps/worker/src/index.ts` and `bun --env-file=.env run dev:worker` exited before polling with `sync_worker_database_role_unsafe`. A direct call to `checkNossaWorkerDatabaseReadiness` using the same `SYNC_DATABASE_URL` returned `{ok:true}`. The entrypoint currently collapses a thrown readiness query and failed validation into the same event; the discrepancy is unresolved. Worker is currently stopped. Do not weaken the role gate or infer it is active.
- No manual QOSMIC GET was sent. Existing observed runs before shutdown were provisional (`coverage_proven=false`). Local ticket data and review cursor rows were not modified by the restart attempts.
- Verification: targeted offline worker suites passed 22 tests/66 assertions; workspace typecheck passed; `git diff --check` passed. Production web/API build passed. The review cursor integration test was not run in this invocation because its mandatory disposable-database guard rejected the missing test target. It must be rerun on an explicitly disposable DB. A readiness-only direct check passed separately.
- Phase 3B is not complete: runtime entrypoint readiness discrepancy and unproven provider pagination coverage remain. Suggested commit message for tracked changes: `fix(sync): expose sanitized scan failure reasons`.

## 2026-12-02 WIB — Resolve local worker startup and verify reconciliation integration

- Root cause: launching `bun --env-file=.env apps/worker/src/index.ts` from the restricted command path could not open the local PostgreSQL socket and produced `ERR_POSTGRES_CONNECTION_REFUSED`. `pg_isready` and the preflight query succeeded under the approved inline Bun path. No DSN or database privilege change was needed. Started exactly one worker with `bun --env-file=.env -e 'import "./apps/worker/src/index.ts"'`; it passed readiness and remains active. Initial logged runs completed for both resources and still correctly report `coverage_proven=false`; one later failure was classified as `transport_exhausted`.
- Startup now reports `sync_worker_database_unavailable` separately from `sync_worker_database_role_unsafe` and includes only a regex-validated internal error code. Added startup helper tests for unavailable DB, malformed error-code redaction, and unsafe role preservation.
- Cursor verification: restricted view confirms a pinned seven-day range. Its start advanced one hour, with the cursor currently on the closed-resource pass for that slice. This demonstrates cursor progress; it does not mean the full seven-day review is finished. The incident cursor key was not emitted.
- Database integration: created empty `dompis_v3_test_nossa_review_20261202`, applied migrations 0000–0007, ran the cursor integration test (1 test, 6 assertions), then dropped the database and verified it was absent. A first sandboxed test invocation was refused by the local PostgreSQL socket; the guarded rerun on the same disposable database passed with elevated local DB access. No test targeted `dompis_v3`.
- Full verification: `bun --no-env-file test` against the disposable target passed 238 tests and 905 assertions. Focused worker suites passed 22 tests/66 assertions; `bun run typecheck` and `bun run build` passed; `git diff --check` passed.
- Phase 3B local operation is restored and cursor review is progressing. It remains provisional because the bridge's moving offset pages prevent proof of complete coverage; checkpoints remain ineligible. The prior manual GET probe budget remains exhausted; no manual QOSMIC GET was sent in this work.
- Suggested commit message: `fix(sync): distinguish worker database startup failures`.

## 2026-12-02 WIB — Increase reconciliation turn cadence

- The pinned seven-day review was advancing one hourly slice slowly because the serial scheduler alternated old-incident and weekly review every 15 seconds, giving each review stream a turn every 30 seconds. Changed the shared review-task interval to 10 seconds. The existing single 20-GET/minute limiter remains authoritative and applies to routine polls, exact incident checks, and weekly slices together.
- Added a cadence regression assertion. `bun test apps/worker/src/nossa-poll-scheduler.test.ts`: 3 tests, 4 assertions passed. `bun run typecheck:worker` and `git diff --check` passed.
- Restarted exactly one worker through the approved inline Bun invocation. Startup passed; latest logged open scan returned successfully with `coverage_proven=false`. The restricted cursor check showed the weekly cursor eight hours into its pinned seven-day range, currently on the open-resource slice. Fourteen local old-open tickets matched the exact-incident review predicate; the queue is dynamic.
- The cadence change uses remaining capacity under the shared limiter, which still ensures the upstream ceiling is not exceeded. This prioritizes reconciliation responsiveness but cannot prove global coverage from moving offset pages. No manual GET was sent.
- Phase 3B local reconciliation remains active and provisional. Suggested commit message: `perf(sync): increase reconciliation review cadence`.
## 2026-12-02 WIB — Phase 4 scoped ticket overview API

- Added `GET /tickets/overview` with the existing `tickets.read` permission and the same lifecycle/population, dimension, exact search, and workzone filters used by `GET /tickets`. List and overview now share one SQL predicate builder, including the authorization scope predicate.
- The API returns a single-statement aggregate for total, lifecycle, operational bucket, `kpi_seg`, and non-additive MANJA/DATIN overlays. Unknown lifecycle/bucket/segment values remain visible in their own counts. No ticket free text or customer identifiers are returned. This endpoint is local API work only; it does not make upstream sync coverage complete or realtime.
- Connected the aggregate to Ticket Management. Counts refresh with the current URL filters and after ticket revision notifications; bucket chips set/clear the matching list filter. Segment breakdown and overlapping MANJA/DATIN overlays are labeled separately from the total.
- Added an integration assertion that the scoped total excludes an out-of-scope ticket, lifecycle totals are correct, and `kpi_seg` breakdown sums to total. The auth integration test passed against disposable database `dompis_v3_test_ticket_overview_20261202` (1 test, 83 expectations); the initial guard rejection without explicit disposable DB name and later least-privilege role setup failure were resolved without using `dompis_v3`.
- Verification: `bun run typecheck:api`, `bun run typecheck:worker`, `bun run typecheck:web`, `bun run build`, and `git diff --check` passed. No migration or dependency change. The disposable DB is dropped after verification.
- Remaining Phase 4 work: reconcile wider overview/drilldown counts; expose freshness and unknown-quality state; verify SSE/UI behavior in-browser; obtain/record the required F01 field allowlist approval before further ticket DTO/UI release. No upstream GET was made.
- Suggested commit: `feat(tickets): add scoped overview aggregates`.

## 2026-12-02 WIB — Phase 4 sync health and scope-safe quarantine count

- Added `GET /tickets/sync-health` for authorized ticket readers. It reports latest open/closed run status, start/finish times, last successful run time, and pending quarantine aggregate. UI refreshes the indicator every 30 seconds and after ticket revision notifications; it labels `partial` distinctly and does not claim realtime.
- Scope review caught that rejected and pending-quarantine counts are global aggregates with no trusted mapping from rejected rows to application workzone scope. They are now `null` for non-global authorization contexts; global-scope users may see them. Ticket rows, quarantine incident, payload, reason, and run ID never appear in the response. UI distinguishes unavailable scoped counts from zero.
- The local role provisioner now grants `dompis_api` only the sync-run columns needed for operational metadata and `sync_quarantine.run_id/resolved_at` for counting pending rows. Applied the idempotent provisioner to local development `dompis_v3`. Privilege checks confirmed incident and payload SELECT remain denied. A live local DB-role read returned two source states and `quarantinePending: null` in the scoped path.
- Integration regression test first failed with 404 before the endpoint existed. After implementation, the disposable auth integration test passed (1 test, 87 expectations), including verification that scoped users receive null for global rejected/quarantine counts. Earlier exact incident search parity fixture also passes.
- Verification: full `bun run typecheck` passed (web 0 errors/0 warnings, API and worker passed); `bun run build` passed for web/API; `git diff --check` passed; final auth integration passed on disposable `dompis_v3_test_ticket_parity_20261202` (1 test, 87 expectations), then the DB was dropped. A sandboxed retry was refused by local socket access; the guarded rerun under approved elevated local DB access passed. Local worker-role query ran under `dompis_api`; column privilege checks confirmed sync status/count columns allowed while quarantine incident/payload remain denied.
- Remaining Phase 4: product-approved freshness threshold is still needed before labeling a source `stale`; status and last attempt/success times are shown without guessing a threshold. Continue broader overview/drilldown parity, quality panels, and field allowlist approval. No QOSMIC request was made.
- Suggested commit: `feat(tickets): show scope-safe sync health`.

## 2026-12-02 WIB — Phase 4 local UI verification attempt

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / AC IDs: Phase 4 follow-up; AC04/AC07 rendered-state verification.
- Status: partial; unauthenticated UI route verified, ticket data and SSE behavior not verified.
- Actions: started local API at `127.0.0.1:39871` and web dev server at `127.0.0.1:8765`; initial screenshot showed the Vite proxy still targeted its default API port `3000` and `/auth/me` failed with `ECONNREFUSED`. Restarted web with `API_PORT=39871`; Chrome then rendered the expected login page for the unauthenticated session. This is expected authorization behavior, not an application regression. No credentials were guessed or entered.
- Verification: Chrome headless screenshot saved outside the repository at `/private/tmp/dompis-ticket-management.png`; visually confirmed login form. `curl` to `/ticket-management` returned 200 shell HTML; `/health` returned 404 because that path is not an API health route. Local dev servers were stopped after the check. No upstream NOSSA GET, DB mutation, source data, or new dependency.
- Blockers: a valid local user session is needed to inspect the authenticated dashboard, overview, sync-health refresh, and SSE/polling behavior. F01 field-output allowlist and a product freshness threshold are still not approved; do not invent either. Browser automation CLI from the `agent-browser` skill is absent, so this check used the already-installed headless Chrome after explicit local-access approval.
- Rollback: none; runtime processes stopped, screenshot remains in `/private/tmp` only.
- Next action: continue synthetic integration parity for scoped overview/list/drilldown; obtain the F01 output allowlist and stale-age policy before extending ticket fields or applying a stale label; repeat authenticated browser verification when an approved local test session is available.
- Suggested commit for the existing Phase 4 code changes: `feat(tickets): show scope-safe sync health`.

## 2026-12-02 WIB — Phase 4 overview/list scope parity coverage

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / AC IDs: Phase 4 AC05; scoped overview/list parity.
- Status: completed for the tested synthetic cases; Phase 4 remains in progress.
- Changes: extended `apps/api/src/auth.test.ts` with checks that overview total equals list membership for the same bucket/status filters, and that a requested sibling workzone outside the caller's scope yields zero overview rows. Existing test coverage also asserts exact incident search parity and detail returns 404 for an out-of-scope incident. No production code, schema, migration, or dependency changed.
- Test: `bun --no-env-file test apps/api/src/auth.test.ts` on disposable local PostgreSQL `dompis_v3_test_ticket_phase4_20261202`: 1 test passed, 91 expectations. The test fixture rolls back; disposable database dropped afterward and absence verified (`0` matching databases). `bun run typecheck:api` passed; `git diff --check` passed.
- Setup note: initial migration attempt failed because `dompis_api` lacked CREATE on the new disposable database. Temporary CREATE/USAGE grants were restricted to that DB and schema; the target DB was dropped after the test. Local development `dompis_v3` was not the test target.
- Risks / remaining gates: this verifies representative filter and scope cases, not the complete F01 filter matrix or browser/SSE flow. An authenticated browser session, F01 output-field allowlist, and approved freshness threshold are still needed. No QOSMIC GET was made.
- Rollback: revert only the added assertions if needed; no persistent database state remains.
- Next action: continue completing the F01 filter/summary/drilldown parity matrix using synthetic cases. Do not release further DTO fields or label sync as stale without the corresponding owner decisions.
- Suggested commit for the existing implementation changes: `feat(tickets): show scope-safe sync health`.

## 2026-12-02 WIB — Fix overview parity for ambiguous exact search tokens

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / AC IDs: Phase 4 AC05; shared list/overview search predicate.
- Status: completed for search and representative scoped filters; Phase 4 remains in progress.
- Finding: `/tickets` adds both normalized `incident` and exact `serviceNo` for a search token accepted by the incident syntax; the shared DB predicate intentionally ORs those matches. `/tickets/overview` had only added `serviceNo` when the token was not incident-shaped. With uppercase input where a second synthetic ticket's service number equaled the incident token, the list returned two rows but overview counted one.
- Change: `/tickets/overview` now supplies the exact `serviceNo` search alongside normalized incident exactly like `/tickets`. This preserves the existing list behavior and lets the shared predicate builder determine results consistently. It does not change DTO fields or search semantics in the list.
- Test: added assertions for status+bucket parity, sibling workzone scope exclusion, and ambiguous search parity. The new search assertion failed against the old overview behavior (list count 2, overview count 1), then passed after the correction. Final disposable auth integration: 1 test, 96 expectations passed on `dompis_v3_test_ticket_phase4_20261202`. `bun run typecheck:api` passed. The disposable DB was dropped and absence verified; `git diff --check` passed.
- Test setup: temporary CREATE/USAGE grants were limited to the disposable database/schema after the app role could not create the migration schema. No persistent development DB was used. Fixture is synthetic; no live NOSSA requests or dependency/schema changes.
- Risk / next: ambiguous values that are valid under both incident and service-number syntax intentionally match either field, as they already do in `/tickets`; a separate precedence rule would require an explicit product contract. Continue the rest of the filter/drilldown parity matrix. Authenticated browser/SSE verification, F01 output allowlist and stale threshold remain open.
- Rollback: revert the overview filter mapping and its regression assertions together; no persistent DB state remains.
- Suggested commit: `fix(tickets): align overview exact search filters`.

## 2026-12-02 WIB — Expand synthetic Ticket Management parity matrix

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / AC IDs: Phase 4 AC05; list/overview population, filter, and scope parity.
- Status: completed for representative population and combined-filter cases; Phase 4 remains in progress.
- Changes: enriched an existing synthetic ticket with classification/owner/flag values; added a combined-filter assertion spanning lifecycle, bucket, status, both ticket-type fields, classification flag, owner group, MANJA/DATIN flags, source workzone, and all five hierarchy IDs. Added list-versus-overview count checks for `current`, `open`, `closed_today`, `unknown`, `anomaly`, and `all` populations. No runtime/schema/dependency changes this turn.
- Verification: auth integration on disposable local PostgreSQL `dompis_v3_test_ticket_phase4_20261202` passed: 1 test, 118 expectations. `bun run typecheck:api` and `git diff --check` passed. Disposable database dropped and absence verified (`0` matching DBs); local development database was not the test target.
- Test setup: temporary migration grants were scoped to the disposable DB/schema. Fixtures contain synthetic values and roll back. No QOSMIC requests or customer data.
- Remaining: these representative checks do not complete report/export parity or authenticated UI/SSE verification. F01 output allowlist and freshness threshold remain owner decisions; don't infer either.
- Rollback: revert the synthetic fixture fields and assertions; no persistent DB state remains.
- Next action: inspect filter validation and list detail scope edge cases, then continue with authenticated SSE/UI verification when a valid test session is available.
- Suggested commit for the changes from this stage: `test(tickets): expand overview parity matrix`.

## 2026-12-02 WIB — Prepare F01 output allowlist for owner review

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / AC IDs: Phase 4 F01 output-field allowlist gate.
- Status: proposal prepared; approval pending; no API/UI behavior changed.
- Actions: audited the fields emitted by ticket list/detail and the fields the current Svelte page reads. Added a proposed minimal output set and explicit exclusions to `docs/Field-Mapping.md`. The proposal keeps fields needed for visible status, classification, dates, SLA/countdown behavior, quality notices, and workzone display; it proposes removing the internal row UUID, source fallback, row-level KPI segment, unused countdown duplicates, workzone UUID, and data-version line after corresponding UI changes. It calls out `customerType` for explicit category visibility approval.
- Evidence: confirmed current UI references in `apps/web/src/routes/ticket-management/+page.svelte` and response schemas/mapping in `apps/api/src/tickets.ts`. No test, API call, database action, or source-data handling was performed; docs-only diff passed `git diff --check`.
- Decision needed: owner approval or edits to the exact proposed list before changing DTO/UI output. Do not interpret the draft as approval or release authorization.
- Next action: after owner decision, implement and test the approved DTO/UI field set; then settle the source freshness threshold before labeling status as stale.
- Rollback: revert the proposal section; no application or database state changed.
- Suggested commit if accepted and implemented: `feat(tickets): minimize F01 output fields`.

## 2026-12-02 WIB — Implement owner-approved F01 DTO allowlist

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / AC IDs: Phase 4 Ticket Management, F01 output-field allowlist.
- Status: implemented and verified locally; Phase 4 remains in progress.
- Actions: applied the owner-approved exact list/detail DTO key set in `apps/api/src/tickets.ts`; removed internal ticket/workzone IDs, source-workzone fallback, row-level KPI segment, duplicate countdown fields, and version from ticket DTOs. Updated the ticket-management UI to key rows by unique incident, display mapped workzone code, and omit the version line. Kept `customerType` and overview aggregate `kpiSeg`. Added exact-key API regression assertions for list, detail, and nested workzone; updated Field-Mapping and Implementation-Plan.
- Evidence: `bun --env-file=.env -e '…'` ran `bun test apps/api/src/auth.test.ts` against disposable database `dompis_v3_test_ticket_allowlist_20261202`: 1 pass, 0 fail, 120 expect calls. `bun run typecheck:api` and `bun run typecheck:web` passed; `bun run build` passed. `git diff --check` passed. `bun run lint` did not run a project linter: there is no `lint` script in root `package.json`, and the bare executable exited with usage code 2. No live bridge calls or production data were used.
- Database: the dedicated disposable regression database was dropped after verification; no persistent schema/data change.
- Risks / remaining gates: exact DTO allowlist is now covered. Phase 4 still needs broader filter/detail/export parity, an owner-defined freshness threshold for `stale`, and authenticated SSE/UI verification. Quality flags already appear in the list and detail UI (see the follow-up audit below). Provider completeness remains a Phase 3B release gate. Build output is generated locally by the existing scripts.
- Rollback: revert the API schema/mapping, UI contract updates, assertions, and corresponding docs together; no migration is needed.
- Next action: proceed with the remaining Phase 4 acceptance gates; do not mark Phase 4 complete until they are verified.
- Suggested commit: `feat(tickets): minimize F01 output fields`.

## 2026-12-02 WIB — Reconcile Phase 4 quality-flag checklist

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / AC IDs: Phase 4 quality presentation status.
- Status: audit complete; no application change required.
- Findings: the ticket list already shows “Perlu pemeriksaan” when `qualityFlags` is non-empty, and the detail drawer displays each flag with underscores converted to spaces. Updated `docs/Implementation-Plan.md` to remove quality presentation from the remaining gates.
- Verification: source inspection only; no new test needed because no code changed. `git diff --check` is the final documentation check.
- Remaining Phase 4 gates: broader filter/detail/export parity, owner-defined freshness threshold for `stale`, and authenticated SSE/UI verification. Do not infer the stale threshold.
- Rollback: revert the checklist wording only.
- Suggested commit remains: `feat(tickets): minimize F01 output fields`.

## 2026-12-02 WIB — Align status normalization between ticket list and overview

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / AC IDs: Phase 4 AC05; identical list and overview filters.
- Status: fix implemented; representative filter parity verified; Phase 4 remains in progress.
- Change: both `GET /tickets` and `GET /tickets/overview` trim status before validation/query. Both reject status values that become empty after trimming. The list cursor filter signature uses the normalized status so equivalent whitespace-padded requests cannot bind a cursor to different filter semantics.
- Regression evidence: the padded-status list/overview test failed against the old behavior (list count 0 while overview matched); it passed after the fix. A whitespace-only status test also failed against the old behavior (200 instead of expected 400) and passed after validation was added. The disposable full suite recorded 71 files, 239 passed, 0 failed, 954 expectations. Fresh `bun run typecheck` passed for web/API/worker; `bun run build` passed for web and API; `git diff --check` passed.
- Browser gate: authenticated UI/SSE verification remains unverified. The approved local Chrome executable exists, but the agent-browser CLI is absent and local PostgreSQL `127.0.0.1:5432` was not accepting connections for the synthetic login fixture. Previous unauthenticated login-shell check is not evidence for authenticated behavior. No upstream endpoint was called.
- Remaining Phase 4 gates: complete detail/report/export predicate parity where those surfaces are in scope; owner decision for the numeric freshness threshold before adding a `stale` label; authenticated UI/SSE rendered-state verification. Export/report work that belongs to Phase 5 remains a separate phase acceptance item and should not be introduced into Phase 4 without matching product scope.
- Rollback: revert status normalization/validation and the two corresponding regression cases together; no schema or data migration.
- Suggested commit: `fix(tickets): align status filters across list and overview`.

## 2026-12-02 WIB — Complete Phase 4 Ticket Management acceptance

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / AC IDs: Phase 4 F01; scoped list/overview/detail, source freshness, and revision SSE.
- Status: Phase 4 implementation complete locally. Report matrix/drilldown/export parity is retained as a Phase 5 acceptance gate; provider-backed source completeness remains a Phase 3B release gate.
- Changes: added API-side per-resource freshness based on the last successful scan and response `asOf`. Using the documented scheduler intervals and Architecture alert policy, data is `stale` after two missed cycles: 4 minutes for `nossa` and 10 minutes for `nossa_closed`. Missing, invalid, or future timestamps are `unknown`. UI keeps latest run state separate and displays “data tertunda” or “data segar”. Added boundary tests. Earlier status normalization fix keeps list and overview behavior identical and rejects whitespace-only status.
- Decision: recorded ADR-082 in `docs/Decision-Log.md`; it applies the existing “alert after 2 missed planned cycles” rule to the UI freshness label using each actual poll interval. No new scheduler or upstream-call behavior.
- Verification: the full database-backed suite passed on a newly initialized disposable PostgreSQL cluster: 72 files, 241 pass, 0 fail, 960 expectations. `bun run typecheck` passed for web/API/worker; `bun run build` passed for web/API; `git diff --check` passed. Browser QA with mocked session/API responses rendered both stale and fresh source labels and verified that a revision-only `tickets_changed` event at `/api/tickets/events` causes a ticket-list refetch. Separate database-backed tests cover actual API authorization and revision-only SSE payloads. The browser UI portion is a mocked client-state check, not a full browser-to-PostgreSQL login session. No upstream endpoint or customer data was used.
- Cleanup: the temporary test database was dropped and its PostgreSQL cluster stopped automatically. Local Vite/Chrome processes were stopped. No QOSMIC GET, migration to the development DB, schema change, or dependency change.
- Remaining gates: Phase 5 report/drilldown/export parity and Phase 3B provider completeness. These do not block completion of the F01 Ticket Management implementation; do not describe upstream sync as complete or fully current based on local polling.
- Rollback: revert `ticket-sync-freshness.ts`, its test, the sync-health/API and UI freshness fields, ADR-082, and the phase/handover updates together. Existing run status and last-success timestamps remain independently available.
- Suggested commit: `feat(tickets): surface source freshness and align filters`.

## 2026-12-02 WIB — Phase 5 scoped Semesta and Rekap API foundation

- Agent / branch / commit: Codex; current worktree; no commit created.
- Status: Phase 5 remains in progress. This change does not satisfy the full report phase gate.
- Changes: added WIB Semesta range normalization (30-day default, 31-day maximum, invalid/incomplete range rejection), scoped Semesta headline and KPI segment counts, and SQL trends by ticket type and workzone using the same authorization and date predicates. Added a daily Rekap Workorder aggregate by workzone, operational bucket and canonical lifecycle, plus hourly close counts based on `closed_at` WIB. Unknown lifecycle is not coerced into open or closed. Routes require `tickets.read` and are no-store.
- Verification: `bun run typecheck` passed; `bun run build` passed; `git diff --check` passed. The auth/API integration test passed on disposable database `dompis_v3_test_reports_phase5_20261202` (1 test, 135 assertions), including child-scope exclusion, Semesta segment/trend total parity, 31-day rejection, and Rekap matrix parity. The disposable database was created and migrated locally for this test; `dompis_v3` was not the test target. No live NOSSA GET or customer payload was used.
- Remaining Phase 5 gates: Detail WO HI list and filters, Rekap cell drilldown parity, streaming CSV implementation with 50,000-row preflight and safe fields/formula handling, Semesta list integration, report UI/navigation, cross-report parity tests and browser verification. No CSV endpoint was added because a bounded in-memory response would violate the approved streaming export contract.
- Schema / dependencies: no migration or dependency changes. No query-plan-based index changes.
- Rollback: revert `apps/api/src/reports.ts`, `apps/api/src/report-time.ts` and its test, `packages/db/src/reports.ts`, ticket predicate date support, app registration, integration assertions, package exports and this documentation entry as one report-foundation change set.
- Suggested commit message: `feat(reports): add scoped Semesta and workorder aggregates`.

## 2026-12-03 WIB — Complete Phase 5 local reports

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / acceptance: Phase 5 F02 Semesta, F03 Rekap Workorder, F04 Detail WO HI and scoped CSV exports.
- Status: Phase 5 local implementation complete against synthetic acceptance. No production rollout or upstream call was made.
- Changes: completed report routes and UI for Semesta summary/trends/list, daily Rekap matrix and cell drilldown, Detail WO HI, and CSV downloads. Report date ranges and daily close boundaries use WIB. Lists/drilldowns use authorization-bound keyset cursors. All data reads apply `tickets.read` hierarchy scope and shared predicates; response data excludes ticket summary and service/customer identifiers. CSV uses a read-only repeatable-read transaction, preflights at most 50,000 rows, emits bounded keyset batches, allowlists report columns, quotes CSV values and neutralizes spreadsheet formulas. Drilldown only accepts the open/closed lifecycle cells present in the active + closed-today matrix. A partial Semesta date range is rejected visibly rather than silently ignored.
- Verification: full `bun test` on disposable database `dompis_v3_test_reports_full_20261203`: 246 pass, 0 fail, 1,005 expectations across 74 files. `bun run typecheck`: passed (web 0 diagnostics, API and worker TypeScript checks passed). `bun run build`: passed (web and API). `git diff --check`: passed. Integration assertions cover scope exclusion, Semesta headline/trend/list total parity, Rekap matrix/drilldown parity, Detail WO HI population, CSV header/body and scoped exclusion, invalid date range, and invalid lifecycle cell. The test database received `CREATE` on `public` only to satisfy the worker integration test setup; it is disposable and will be dropped after verification. No API key or live NOSSA endpoint was used.
- Limitations: no dedicated browser automation harness is installed in this workspace, so UI acceptance is backed by Svelte diagnostics/build and API integration coverage rather than a browser-driven authenticated session. Phase 6 still owns load/query-plan and broader performance/security measurements. Phase 3B upstream coverage remains provisional because the bridge exposes moving offset pages; this phase does not claim upstream completeness or production readiness.
- Schema / dependencies: no migration or dependency changes. Added `closed_at` to the report list projection; no new query/index claim is made.
- Rollback: revert the report route/CSV/UI changes, report-specific integration coverage, `closed_at` projection and Phase 5 documentation updates together. No persisted report state exists.
- Suggested commit message: `feat(reports): complete scoped reporting and exports`.

## 2026-12-03 WIB — Phase 6 synthetic performance and security baseline

- Agent / branch / commit: Codex; current worktree; no commit created.
- Task / acceptance: Phase 6 EXPLAIN/query performance and access/restore security regression baseline.
- Status: partial; performance gate failed at 20 VU and query-mitigation choice is pending. No product source, Drizzle schema, migration, or persistent database was changed.
- Scratch target: new PostgreSQL 18.7 cluster in `/private/tmp/dompis-pgphase6`, port 55440, database `dompis_phase6`; max_connections=220, shared_buffers=1GB, work_mem=16MB, fsync and synchronous_commit on. Synthetic hierarchy: 20 areas, 100 regions, 400 branches, 2,000 service areas, 10,000 workzones. Ticket volumes: 1.2m and 3.5m. `tickets` plus indexes measured 979 MB at 1.2m and 2,573 MB at 3.5m. No source/customer payloads or endpoint calls.
- Query evidence: baseline global list limit 51 took 1,144 ms with parallel seq scan + top-N sort; one-workzone list took 324 ms with parallel seq scan. Scratch-only expression index experiments changed those to 3.2 ms global and 1.9 ms scoped. Baseline Rekap grouping took 1,868 ms; a scratch open-only index without query rewrite took 1,721 ms; an equivalent `UNION ALL` query with an explicit open lifecycle literal used index-only scan and took 671 ms. Overview aggregate took 583 ms; Semesta type trend took 173 ms. Candidate index sizes were 166 MB + 226 MB + 18 MB. A 1,000-row rolled-back INSERT WAL comparison was inconclusive because full-page-image/cache behavior differed; do not infer write-cost impact.
- API checks on the 3.5m scratch DB after candidate indexes: one sample each returned 200; list 8 ms, overview 1.215 s, detail 4.9 ms, Rekap 3.890 s, Semesta 31d 527 ms, Detail WO HI 927 ms. These are single samples, not percentiles.
- k6 2.4.0 mixed workload: 1 VU/60s = 33 requests, 0% failures, p95 3.07s. 20 VU/60s baseline indexes = 89 requests, 74.15% failed/timeouts, p95 15.0s. 20 VU/60s with candidate scratch indexes = 137 requests, 21.16% failed/timeouts, p95 15.0s. Threshold was <1%; both 20 VU runs failed. Per Phase 6 stop policy, did not run 80/200 VU or concurrent ingestion. No cold OS-cache measurement.
- Security: scratch-only `phase6_api` role is LOGIN, non-superuser, no createdb/createrole/inherit/replication/BYPASSRLS. It could read synthetic tickets; PostgreSQL rejected its SELECT of `ticket_legacy_archive.legacy_payload`. On separate empty disposable database `dompis_v3_test_phase6`, auth/scope integration passed 2 tests and 167 expectations. Initial attempt against 3.5m DB hit the test's five-second fixture cap; it passed once tests and benchmark data were separated. Disposable test DB was dropped. Existing encrypted restore and archive recovery evidence was not repeated; production key/storage controls remain unverified.
- Host evidence: arm64, 10 CPU cores, 16 GiB RAM, SSD/APFS; FileVault off on local Data volume. Do not treat this local host as production storage/security evidence.
- Risks / blockers: global overview and Rekap remain over initial targets; 20 VU has unacceptable errors. Candidate index storage is measurable, but write cost needs a controlled comparison. User is choosing between indexed ordering + matrix rewrite and a two-pass list rewrite before product changes. Phase 3B provider completeness and Phase 7 cutover are unchanged.
- Rollback / cleanup: all candidate indexes, tickets and roles exist only in scratch `dompis_phase6`; the disposable security test DB was dropped. Stop API and PostgreSQL scratch processes and remove scratch files after phase measurements are finished. No rollback to `dompis_v3` is needed.
- Next action: after mitigation selection, write a short design and plan, implement/test on scratch, rerun query and write-cost measurements, then rerun 20 VU. Continue to 80/200 only if 20 VU passes without abnormal load.
