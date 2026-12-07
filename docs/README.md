# DOMPIS Next Generation — Blueprint v1.3

## Kebijakan v1.3 (berlaku atas seluruh dokumen)
Pemilik mengizinkan agent lokal mengakses MySQL dan PostgreSQL, read dan write. Akses aktual bergantung pada credential, jaringan, privilege dan sandbox agent; jangan mengakali kontrol. Gunakan Database-Access.md sebagai kebijakan otoritatif. Read produksi yang ringan dan write rutin terukur dalam target yang telah didaftarkan tidak memerlukan konfirmasi per query. Operasi produksi berisiko tinggi, perubahan schema produksi, bulk correction, freeze/cutover dan tindakan irreversible memerlukan persetujuan runbook khusus. Source legacy tetap read-only; database bukan source code. Discovery tidak mengubah data bisnis produksi. Semua rancangan teknis termasuk DDL, jumlah tabel/index dan alias adalah kandidat, bukan kontrak tetap. Direct matching Workzone diutamakan; buktikan keunikan global setelah normalisasi, jika ambigu gunakan pembeda yang terverifikasi, jangan menebak. Alias hanya bila terbukti diperlukan. Requirement bisnis, integritas historis, keamanan dan stack tetap wajib. Lihat Discovery-Protocol.md dan Decision-Log.md.

26 November 2026 · Greenfield Rewrite, Hierarchical Access Control & Migration Ready. Supersedes v1.1. Planning blueprint, not runnable software. SvelteKit / Bun / ElysiaJS / TypeScript / Drizzle / PostgreSQL 18 UUIDv7. Five-level master hierarchy, multi-grant users, 17 candidate tables (16 if aliases unnecessary), 7 candidate ticket secondary indexes. Mandatory historical MySQL ticket/master/user migration; then only NOSSA/NOSSA Closed. No assignment, piloting, permanent raw table, Redis or separate projection. Legacy source `/Users/pakbreng/Projects/dompis_v2` read-only; author reviewed uploaded archives, not live Mac checkout.

| Order | Documents |
|---|---|
| 1 | [Getting-Started](Getting-Started.md), [Engineering-Principles](Engineering-Principles.md), [Discovery-Protocol](Discovery-Protocol.md) |
| 2 | [PRD](PRD.md), [Implementation-Plan](Implementation-Plan.md), [Business-Rules](Business-Rules.md), [Legacy-Reference](Legacy-Reference.md) |
| 3 | [Architecture](Architecture.md), [Database](Database.md), [Organization-Scope](Organization-Scope.md), [Query-Standards](Query-Standards.md), [schema-proposed.sql](schema-proposed.sql) |
| 4 | [Data-Contract](Data-Contract.md), [Field-Mapping](Field-Mapping.md), [Sync-Engine](Sync-Engine.md) |
| 5 | [Migration](Migration.md), [Master-Data-Migration](Master-Data-Migration.md), [Legacy-Field-Mapping](Legacy-Field-Mapping.md), [Migration-Validation](Migration-Validation.md) |
| 6 | [Security](Security.md), [Design-System](Design-System.md), [Source-Audit](Source-Audit.md), [Quality-Gates](Quality-Gates.md), [Execution-Readiness](Execution-Readiness.md), [Handover](Handover.md) |

Current readiness (2026-12-01): Phases 0A–0D discovery/design, local Phase 1 foundation, Phase 2 organization/auth, and Phase 3A ETL engineering/rehearsal are complete. By owner decision, full legacy ticket history is not copied into local development `dompis_v3`; the persistent production history migration is a Phase 7 cutover gate. Phase 3B sync is next and remains gated on provider-backed scan completeness. Phase 4 report parity and Phase 6 performance/security acceptance remain ahead. See [Execution Readiness](Execution-Readiness.md). Latest owner decisions in `Decision-Log.md`, `Business-Rules.md`, and PRD v1.3 supersede older unresolved notes in historical handovers. No persistent historical ticket import, ongoing NOSSA sync worker, reports release, or cutover is claimed. No raw PII, source payloads or credentials in this package.

## v1.3 additional mandatory reading
- [Database-Access.md](Database-Access.md)
- [Engineering-Principles.md](Engineering-Principles.md)
- [Discovery-Protocol.md](Discovery-Protocol.md)
- [Decision-Log.md](Decision-Log.md)
- [Technical-Debt-Audit.md](Technical-Debt-Audit.md)
- [Performance-Standards.md](Performance-Standards.md)
- [Quality-Gates.md](Quality-Gates.md)

## DASE synchronization research

- [Discovery and database baseline](synchronization/Sync-Discovery-Report.md)
- [API behavior and upstream limits](synchronization/API-Behavior-Report.md)
- [Synthetic benchmark and scoring protocol](synchronization/Sync-Benchmark-Report.md)
- [Candidate methods, architecture, rollout, and quality gates](synchronization/Sync-Implementation-Plan.md)
- [Architecture and synchronization algorithm specification](Sync-Engine.md) — consolidated here to avoid duplicate architecture/algorithm documents.
- [Recovery writer dan replay](synchronization/Sync-Failure-Recovery.md)
- [Performa writer, WAL, dan query bersamaan](synchronization/Sync-Performance.md)
- [Scheduler admission dan monitoring](synchronization/Sync-Monitoring.md)
- [Kebijakan konflik versi untuk shadow test](synchronization/Conflict-Resolution.md)
- [Quality gates dan rencana pengujian](synchronization/Sync-Test-Plan.md)
# DASE engineering evidence

Dokumen investigasi dan status gate DASE berada di [`synchronization/Sync-Implementation-Plan.md`](synchronization/Sync-Implementation-Plan.md), [`synchronization/Sync-Test-Plan.md`](synchronization/Sync-Test-Plan.md), serta laporan discovery, API, benchmark, decision matrix, integrity, GAMAS, reconciliation, configuration, performance, monitoring, recovery, dan upstream limitations di folder yang sama. Seluruh status gate harus dibaca dari bukti aktual; dokumen desain tidak berarti fitur telah di-rollout.
