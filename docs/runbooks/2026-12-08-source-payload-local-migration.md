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

## Follow-up: dedicated work-log column (2026-12-09 WIB)

- Owner request: add a separate column for the raw `last_updated_work_log` text; keep `Last_Work_Log_Date` too.
- Schema: `Last_Work_Log_Date` already maps to `tickets.last_work_log_at timestamptz`. Migration `0014_clever_whiplash.sql` adds nullable `tickets.last_updated_work_log text` without a default or backfill.
- Runtime: the NOSSA projection stores both fields. Explicit JSON null clears its typed column; omission preserves the previous value. The raw work-log text remains excluded from API/UI/export/SSE and from `dompis_api`'s column grants. `dompis_worker` can write it through its existing ticket privileges.
- Historical data: no text backfill is possible from current canonical rows; old snapshots are NULL and no raw work-log value was retained. New accepted NOSSA observations populate the column.
- Local persistent migration authorization: owner request on 2026-12-09 authorized applying only migration `0014` to local `dompis_v3`, after target/migration preflight. No production or live endpoint calls were authorized or made.
- Applied: migration `0014_clever_whiplash.sql` succeeded on local `dompis_v3`; latest migration hash `8cd546204990b380595a96d3d34135523630e33d845e25871bad4c9e3ea48a21`. Ticket count stayed at 1,221,480. The new work-log text column is NULL on all existing rows. API SELECT on that column is false; worker SELECT is true.
- Tests: full migration chain applied to disposable `dompis_v3_test_worklog_column_20261209`; the focused PostgreSQL writer test verified both `last_work_log_at` and `last_updated_work_log` round-trip and explicit NULL clearing. Targeted suite passed 37 tests / 131 assertions. Disposable database was dropped. A full suite run before the legacy-import disposition was updated reported 310 pass / 16 fail: 15 request-gate/rollup integration tests lacked runtime role grants on the disposable DB, and one legacy import column-accounting assertion failed because the new column was not yet listed. The latter was fixed and its focused test passes; the 15 role-grant dependent tests were not rerun.

## Follow-up: bounded work-log backfill (2026-12-09 WIB)

- Owner authorization: apply the minimum `dompis_worker` gate grants and send at most eight exact incident GETs for a local Validasi test.
- Grant applied on local `dompis_v3`: SELECT on `sync_request_gate`; UPDATE limited to `next_allowed_at`, `lease_token`, `lease_until`, `auth_paused`, `consecutive_failures`, `circuit_until`, and `updated_at`. Worker readiness passed afterward.
- Execution: eight serial `/nossa` exact lookups, each `limit=1`, `offset=0`, 15-second timeout, response cap 1 MiB, no retry/redirect, durable gate set to six requests/minute. All eight were exact matches and passed projection. They were written through `writeNossaTicketBatch`; run status remains partial because the probe does not prove full coverage.
- Result: eight existing tickets updated, zero inserted. Aggregates show eight non-null `last_updated_work_log`, eight source snapshots, and eight rows matching the Tech Closed validation marker. Total ticket count remains 1,221,480. API role still cannot read the work-log text. Request budget is exhausted; no additional calls were made.
