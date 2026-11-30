# Execution Readiness — 2026-11-29

## Status

The discovery and contract-validation work is complete. **Phase 0C closed on 2026-11-30; Phase 0D design finalization is next.** This does not approve data migration, live NOSSA calls beyond the exhausted probe budget, production schema changes, or cutover.

| Workstream | State | What can run next |
|---|---|---|
| Phase 0A–0B discovery | Complete per recorded evidence | Reopen only if new source evidence contradicts the documented findings |
| Phase 0C contract/access | **Complete as discovery** | Exit record is in `Phase-0C-Owner-Decision-Packet.md`; residual execution gates are below and are not claims of completed ETL/sync |
| Phase 0D design | Static review complete; final design/data-readiness gate open | Reconcile candidate schema and migration plan against approved contracts; keep unresolved fields explicitly nullable/quarantined |
| Phase 1 foundation | Local gate complete | Use existing foundation; production/staging readiness is not implied |
| Phase 2 organization/auth | Implementation gate complete locally | Do not infer operational grants for deferred/equivalent roles |
| Phase 3A historical migration | Not ready | Do not start ETL until snapshot, field mapping/access, least-privilege, and restore gates pass |

## Confirmed owner decisions — do not ask again

- Lifecycle: open = `NEW`, `DRAFT`, `ANALYSIS`, `PENDING`, `BACKEND`; closed = `FINALCHECK`, `RESOLVED`, `MEDIACARE`, `SALAMSIM`, `CLOSED`; other values remain unknown. A listed closed state followed by a listed open state for the same incident is a reopen.
- Compliance: `reported_date + applicable maximum threshold` compared with `resolve_date`; equality is comply. Compliance, countdown, and displayed Max TTR are separate rules. Regular countdown is 24 hours. MTTR is deferred.
- Former `RESELLER` criteria are now `INDIBIZ`; live legacy `source_vlookup` is the authority for ticket type 1 and 2.
- Organization mapping: legacy `region→region`, `branch→branch`, `area→service_area`, `service_area→workzone`, within target hierarchy `Area→Region→Branch→Service Area→Workzone`. This is a table/level mapping, not a request for a row-by-row Area–Region owner crosswalk.
- Superadmin has full application control and is the only role allowed into User Management. `officer`, `team_leader`, `senior_leader` are equivalent with no operational capabilities granted yet. `helpdesk` and `teknisi` are deferred. No technician assignment is in scope.
- Semesta uses `reported_date`; Rekap Workorder and Detail WO HI default to active plus closed today; hourly close uses `closed_at` in WIB. MTTR stays deferred.
- Semesta's initial range is **30 days**, shared by summary and trend. GAUL/recurring is **deferred from the initial release** pending a separate definition.

Details and history remain in [Decision Log](Decision-Log.md), [Business Rules](Business-Rules.md), and [PRD](PRD.md).

The owner requires all historical ticket values, including sensitive legacy fields, to remain archived without automatic expiry. The initial release has no archive reader UI/API/export; access is denied in the app and reserved for authorized backup/recovery operators under infrastructure controls. Any later app reader needs an explicit scope change, field allowlist, capability, and audit. Details are in [Phase 0C Owner Decision Packet](Phase-0C-Owner-Decision-Packet.md). The owner has identified MySQL `dompis_db` in phpMyAdmin as the intended migration source. The consistent snapshot and isolated MySQL restore are verified. The isolated PostgreSQL restore also passed with synthetic data. Remaining technical gates cover the transform contract, protected archive implementation, and service roles on the migration target.

## Required gates before data execution or release

1. **NOSSA contract evidence:** the owner-defined reopen is a status change on the same incident. ADR-068 now says any changed valid observation refreshes the full canonical row in serialized response-processing order; `Last_Update_Ticket` is retained as source data but does not gate the update. This supersedes the v2 stale/equal/missing clock behavior described in `Technical-Debt-Audit.md`. No repeat business decision is needed. Remaining evidence is provider pagination/window completeness while records change and offset-ceiling behavior. A sanitized closed→open sample is optional additional parser coverage. Until scan completeness is evidenced, scanner must fail closed and never mark uncertain coverage complete. Interpret offsetless `C_BOOKING_DATE` as WIB per ADR-066. The 12 approved GETs validated only representative behavior and tested bounds; no new live calls are authorized by this note.
2. **Semesta/report contract:** owner-approved bucket logic, precedence, lifecycle, KPI thresholds and date/population defaults are complete for discovery; Semesta defaults to 30 days and GAUL/MTTR are deferred. The classifier has synthetic golden cases and full-snapshot parity with the legacy evaluator on 1,097,734/1,108,814 rows; the 11,080 remaining type-label differences are the approved Reseller→Indibiz rename. The 325,328 difference from stored legacy buckets is a known migration reconciliation baseline, not an unresolved owner decision and not authorization for live bulk reclassification. Shared scoped predicates and list/summary/drilldown/export parity are Phase 4 acceptance tests before results are published. No additional KPI should be added without its definition and denominator.
3. **Historical field integrity and protection:** the archive encoder enumerates all 84 source keys and accepted a 1,087-row isolated serialization sample, including 64 microsecond timestamp rows. ADR-067 adds a synthetic-tested AES-256-GCM ciphertext envelope and keyed replay hash without changing the physical schema. It is not operational yet: no key provider, persisted ciphertext, restore/recovery rehearsal or full typed transform/import exists. Preserve historical values without automatic expiry. A 2026-11-30 grant audit confirmed API/worker cannot access archive payloads, archive-writer is INSERT-only, backup-operator is SELECT-only; both operator roles are NOLOGIN and `root` retains payload SELECT/INSERT. FileVault is **off**, offline backups are encrypted, and `ticket_legacy_archive` has zero rows. Before sensitive history writes, provision a migration/recovery-only key source, back it up and rehearse decrypt/restore; keep the key out of API/worker, verify grants with actual operator logins, implement/validate field transforms and exact row accounting, and keep archive reads unavailable through app UI/API/export. Reconcile stale `gaul_count`/excluded NOSSA `reported_by` before freezing schema. The 37/8/39 disposition counts remain draft groupings.
4. **Migration source and safe rehearsal:** MySQL `dompis_db` in the owner's phpMyAdmin is the selected source. A registered encrypted 12-table MySQL snapshot restored successfully to isolated MySQL 8.0.46; its table-allowlisted SELECT-only reader passed and UPDATE was denied. The capture used an administrative principal, so no standing source migration login is approved. On the persistent local PostgreSQL 18.7 `dompis_v3` target, a 2026-11-30 read-only check found six migrations applied, `dompis_api` LOGIN/non-superuser, and worker/archive-writer/backup-operator NOLOGIN; the owner connection is SUPERUSER and cannot run migration ETL. Register and verify a dedicated least-privilege migration role, then validate transforms and reconcile historical ETL against the registered snapshot using an isolated PostgreSQL rehearsal. The isolated PostgreSQL synthetic restore passed on 2026-11-28 (see [Phase 0D evidence](Phase-0D-Design-Readiness.md)). Never use the current PostgreSQL superuser for application or ETL runtime.
5. **Phase 0D design review:** review source contracts, snapshot-backed field transforms, archive controls, synthetic validation, and the proposed rollback. Historical ID accounting, migrated scope parity, ETL replay and rollback acceptance are Phase 3A execution gates against the verified snapshot.

## Safe work that can proceed now

- Static implementation design, API/schema contract reconciliation, synthetic fixture authoring from sanitized examples, and migration tooling design without connecting to external endpoints or copying customer data.
- Phase 1/2 maintenance using disposable/synthetic data and documented local safeguards.
- Candidate schema and index review using query shapes and synthetic plans; do not freeze fields whose transform, access, or business semantics are open. Ticket-history retention without automatic expiry is already owner-approved.

## Prohibited until gates are evidenced

- Historical ETL, snapshot creation from the unclassified source, bulk copy/archive of PII, runtime MySQL connection, further live NOSSA calls without a new bounded approval, production DDL/DML, role grants on a shared/production DB, or cutover.
- Treating unmatched Workzone values as grounds to drop tickets. Preserve the ticket and original key; unmatched rows remain unmapped and outside ordinary scoped reporting until a verified mapping exists.
- Treating Phase 0C discovery completion as ETL, runtime sync, data migration, or release approval.

## Validation recorded 2026-11-29

- Root docs index links point to files present in the repository.
- README, implementation plan, and phase readiness documents agree on phase state and next gates.
- Owner-approved facts are separated from technical evidence and unresolved policies.
- `git diff --check`, current package contract tests, typecheck, and production build passed.
- The full `bun --no-env-file test` suite passed in one process on a disposable PostgreSQL 18.7 cluster with an explicit socket connection. The latest suite ran 41 tests and 290 assertions. The test process owns the shared connection pool, and individual fixtures roll back their own transactions.
- The core transform and archive encoder ran together against a separate PostgreSQL rehearsal database through a restricted writer login. The synthetic insert and replay retained one canonical UUID and an unchanged archive checksum. The execution target role requires its own verification.
- The approved local rollout applied migrations through `0005` and verified that the API runs as `dompis_api` with archive payload reads and inserts denied. The worker, archive writer and recovery roles are staged with login disabled. Their activation and final importer checkpoint grants remain execution gates. See [Database Access](Database-Access.md#approved-local-development-rollout).
- No dependency, persistent database, or upstream endpoint was changed or accessed by this readiness update.

## Rollback

This is documentation-only. Revert this file and the linked documentation changes as a single documentation change set; no data/schema/runtime rollback is needed.
