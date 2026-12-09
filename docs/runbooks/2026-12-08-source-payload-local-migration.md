# Runbook: retain NOSSA source payloads in local development

## Authorization and scope

- Owner authorization: conversation on 2026-12-08 to continue the feature, apply its migration, and test complete ticket-row persistence.
- Target: local persistent PostgreSQL database `dompis_v3`; no production target and no upstream HTTP calls.
- Intended migration: `packages/db/drizzle/0013_parallel_human_robot.sql`, which adds one nullable JSONB column without a default or backfill. The repository migration runner applies every pending migration, so it also applied `0012_mixed_hawkeye.sql` (sync request gate) before `0013`.
- Explicitly out of scope: worker restart, live NOSSA synchronization, payload backfill, role/privilege provisioning, or production deployment.

## Preflight evidence

Before the change, read-only checks confirmed PostgreSQL 18.7, database `dompis_v3`, session role `pakbreng`, 12 applied Drizzle migrations ending at `0011_stale_corsair`, 1,221,480 ticket rows, and no `tickets.source_payload` column. The configured `MIGRATION_DATABASE_URL` role did not have migration schema privileges. After verifying the target identity and migration chain, the local administrative role applied pending `0012` and `0013`. `0012` creates/seeds `sync_request_gate`; `0013` adds `ALTER TABLE tickets ADD COLUMN source_payload jsonb`. Neither migration rewrites ticket rows.

## Change and rollback boundary

The approved local execution used the verified administrative socket session because the configured migration role lacked schema privileges. The runner applied all pending migrations (`0012` and `0013`). A future run must inspect the pending chain first; do not assume the runner applies only the migration named in this task. Set a one-second lock timeout and a 15-second statement timeout. Stop if the target identity differs, if the migration count/hash changed, or if the lock cannot be acquired within the bound.

Post-migration aggregate verification: 14 migration records, latest hash `a1638f1ed804bd89f4b87b9a60b0d6fb1da8c07984d0626498f84a03dea4acd2`, 1,221,480 tickets (unchanged), 1,221,480 NULL source payloads, 0 populated payloads, and one `sync_request_gate` row. The persistent target received no synthetic ticket rows. The disposable database `dompis_v3_test_source_payload_20261208` passed the focused writer round-trip test and was dropped. Before any real payload is written, rollback is `ALTER TABLE public.tickets DROP COLUMN source_payload`; verify `count(*) FILTER (WHERE source_payload IS NOT NULL)=0` first. After any source payload exists, do not drop the column; use a reviewed forward fix or restore procedure.

The read-only privilege check found `dompis_api` had SELECT on `source_payload` through its table-level grant. After the owner explicitly authorized the local privilege update on 2026-12-09, the table grant was revoked and the same typed-column SELECT allowlist from `scripts/provision-local-database-roles.sql` was granted. Post-change verification confirmed `dompis_api` cannot SELECT the table or `source_payload`, can SELECT `incident` and `needs_validation`, and a `SET ROLE dompis_api` query on typed columns succeeds while a payload SELECT raises `insufficient_privilege`. `dompis_worker` retains payload SELECT. This changes only the ticket SELECT grants for `dompis_api`; no other role or table grants were modified.

No full backup is required for this bounded additive DDL because it makes no existing row changes and can be reverted while the new column is empty. The row count and migration journal are the rollback evidence. A disposable database is used for integration testing, including insertion, readback, update, and cleanup of synthetic payloads.

## Verification

Tests passed: 29 focused contract/worker tests (81 assertions) and the PostgreSQL writer round-trip test (14 assertions). The fixture used the full set of field names from the supplied sample with synthetic values; JSONB readback matched deeply, including NULLs, numbers, booleans, nested objects, and an unknown future field. The DB test also verified replacement on a later observation and idempotent replay. The disposable database was removed after testing. No live NOSSA endpoint was called.
