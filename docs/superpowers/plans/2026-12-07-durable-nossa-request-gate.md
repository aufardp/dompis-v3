# Durable NOSSA Request Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Keep each step in checkbox (`- [ ]`) form and append measured results to `Handover.md`.

**Goal:** Enforce one durable NOSSA request budget, in-flight lease, authentication pause, Retry-After cooldown, and recovery circuit across all worker instances sharing a PostgreSQL database.

**Architecture:** Persist one fixed provider gate row in PostgreSQL. Claim/release it in short transactions using `SELECT … FOR UPDATE`, database time, and an attempt UUID; never hold a transaction open during HTTP. A claim reserves one request and lease before network I/O. Worker crash leaves only a bounded lease. A provider 401 pauses the shared key until an explicit operator reset; 429 and circuit cooldown are durable. Keep the current in-process limiter as an optimization/fallback guard, but the durable gate is authoritative for inter-process spacing and single-flight.

**Tech Stack:** Bun SQL tagged templates, PostgreSQL 18, strict TypeScript, existing NOSSA HTTP client and worker scheduler.

**Spec:** `docs/synchronization/Sync-Architecture.md` if present; otherwise `docs/synchronization/Sync-Implementation-Plan.md`, `Sync-Failure-Recovery.md`, `Sync-Monitoring.md`, and `AGENTS.md`.

## Global Constraints

- Do not send live upstream GETs during this work; the prior live probe budget is exhausted.
- Do not restart the running worker or cut over runtime behavior in this phase.
- Do not apply schema changes to persistent `dompis_v3` until migration chain `0000`–`0011` is reconciled and disposable rehearsal passes.
- One shared provider budget; no additional API keys or service process.
- Fail closed when the admission database is unavailable; never send an unadmitted GET.
- Keep one short DB transaction per request admission/completion; no transaction spans network I/O.
- Do not log the key, its hash, URL, request headers, incident, payload, or raw provider error.
- DB application identity is `dompis_worker`; minimum grants only, readiness fails closed if missing.

## Review Focus

- Two processes request concurrently: only one obtains the slot; test with two DB connections and simultaneous claim.
- Process dies after claim: no later request starts before lease expiry; test restart/reclaim at just-before and exact expiry.
- HTTP 429 / Retry-After: cooldown is shared and survives a new connection; test seconds and HTTP-date forms.
- HTTP 401: every worker lane stops until explicit administrative reset; test persisted pause and reset.
- Circuit opens/recovery: three consecutive transport/5xx failures create shared cooldown; one expired probe is admitted; failed probe reopens; test with two connections.

## Files and Interfaces

- Modify: `packages/db/src/schema.ts` and a new migration only after migration lineage reconciliation.
- Modify: `scripts/provision-local-database-roles.sql` for the exact worker grants and operator reset instructions.
- Modify: `apps/worker/src/nossa-worker-database-readiness.ts` to require gate privileges.
- Create: `apps/worker/src/nossa-request-gate.ts` exporting `createNossaRequestGate(database, options)` and the `fetchImpl` adapter; DB clock is authoritative.
- Modify: `apps/worker/src/nossa-poll-scheduler.ts` to route every physical request, including retries/review, through the durable gate.
- Test: `apps/worker/src/nossa-request-gate.integration.test.ts` and focused scheduler/client tests on a named disposable PostgreSQL database.
- Update: `docs/synchronization/Sync-Configuration.md`, `Sync-Failure-Recovery.md`, `Sync-Monitoring.md`, `Sync-Test-Plan.md`, `docs/Decision-Log.md`, and `Handover.md`.

## Tasks

### Task 1: Reconcile migration lineage before adding schema

- [x] Inspect journal/source against the 12 local `dompis_v3` rows. Exact Phase-6 SQL/snapshots were recovered from the existing dirty rekap worktree without changing that worktree; SQL hashes and `created_at` match DB rows 9–11 exactly. DASE `sync_runs.origin` SQL hash/timestamp matches row 12.
- [x] Restore canonical source order: Phase-6 migrations `0008`–`0010`, then DASE origin migration `0011`. Drizzle generation reports no schema changes; `drizzle-kit check` passes. Do not infer SQL from database state alone.
- [x] Apply all 12 migrations to named empty disposable database and replay the migrator. Fresh install has 22 public tables, 3 triggers, zero tickets; all 12 `__drizzle_migrations` hashes/timestamps match checked-in SQL/journal. No data from persistent `dompis_v3` was copied.
- [x] Inspect `dompis_worker` on disposable DB. It is a cluster login; `SET ROLE dompis_worker` confirms no access to `sync_runs` and no gate table exists, so each DB needs explicit provisioning after migration. Do not alter grants on persistent DB during this plan.

**Task 1 result:** complete. The canonical migration chain is now reproducible in this worktree and a disposable DB; keep the persistent `dompis_v3` schema untouched.

### Task 2: Specify the gate schema and least-privilege boundary

- [x] Write a failing readiness test for required worker gate privileges; verify the role check fails closed before implementation and passes after.
- [x] Add typed Drizzle schema and additive migration `0012_mixed_hawkeye.sql`. Persist the required state with paired lease nullability, key, failure-count and circuit-state checks.
- [x] Seed the fixed row in the migration. Worker grant is SELECT plus scoped UPDATE only; no INSERT/DELETE. Operator reset instructions are documented; no broad reset privilege is granted to worker/API.
- [x] Fresh-install migration chain `0000`–`0012` and replay on named disposable PostgreSQL `dompis_v3_test_migration_reconcile`; verify journal/file hashes and migration checks. Persistent `dompis_v3` unchanged. Singleton lock plan is Seq Scan of one row under LockRows, execution 0.093 ms.

**Task 2 result:** schema, seed, least-privilege grants, readiness check and disposable migration path pass. Explicit rollback rehearsal remains open.

### Task 3: Implement atomic admission and completion

- [x] Add assertions for two-session single-flight, 20/minute spacing, persisted 401/429/circuit, abort, forced-expiry/stale-token fencing, one failed recovery probe across sessions, and a real child-process SIGKILL followed by successor admission after the 30-second lease expires.
- [x] Implement short transaction claim and completion using `clock_timestamp()` and `SELECT … FOR UPDATE`. Reserve before HTTP; state completion is fenced by the matching UUID token.
- [x] Use a 30-second lease over the 15-second HTTP attempt timeout. A waiting caller polls at a bounded 500 ms; abort before request avoids transport, and abort after reservation releases neutrally.
- [x] Admission and completion DB errors fail closed as a marked terminal response; HTTP client does not retry because completion commit may be uncertain.

### Task 4: Integrate the physical HTTP adapter

- [x] Add full-scheduler adapter assertion for scheduled open, closed, exact incident-review, and weekly-review lanes. Disposable integration sends five synthetic requests through one persisted key; client tests cover transient retry/cooldown on the same injected fetch path. No provider traffic.
- [x] Route scheduler fetch transport through the durable gate, with process-local limiter retained as a fast second guard.
- [x] Persist 401 across sessions and document credential repair/operator reset; restart does not clear database pause.
- [x] Verify marked circuit and DB-gate failure responses terminate client retries; scheduler integration confirms open/closed empty windows remain partial (`coverage_unproven`) after real gate admission.

### Task 5: Validate and benchmark without upstream traffic

- [x] Run crash/restart and actual 30-second lease-expiry test on named disposable PostgreSQL. A child worker reserved a lease then received SIGKILL; a fresh child began synthetic transport after 30.075 seconds and cleared the lease. No provider request.
- [x] Benchmark serial claim+completion p50/p95/p99 versus process-local baseline on disposable PostgreSQL. Measured 1.10/1.27/1.36 ms vs 0.0014/0.0031/0.0054 ms for 50 samples each; no provider GET. It does not measure configured 20/min connection contention.
- [ ] Measure DB pool wait and sustained contention across more than two sessions at configured 20 admitted requests/minute; no provider traffic.
- [x] Run focused worker/client/scheduler and DASE tests, request-gate + scheduler + readiness integrations, root typecheck, Drizzle generate/check, and `git diff --check` (see `Sync-Test-Plan.md` and `Handover.md` for counts; one strict TypeScript issue in new test was corrected and full typecheck rerun successfully).
- [ ] Keep runtime rollout blocked until provider evidence budget is renewed, migration `0012` has an approved application-DB migration/rollback path, operational alerts and runtime health are available, remaining reliability/performance gates pass, and explicit rollout approval is recorded. Disposable migration replay and scheduler adapter coverage are already verified; they do not authorize activation.

### Task 6: Document operations and evidence

- [x] Update monitoring, failure recovery, config, decision log, database documentation and test plan with measured behavior, reset procedure, worker grants, rollback, and residual risk. Append Handover entry after final verification.
- [x] Keep reliability `PARTIAL`: scheduler adapter lanes and application-process kill/restart are verified; sustained multi-process fairness/pool wait, PostgreSQL server outage/commit ambiguity, exact lease boundary, and operational alerts remain open.
- [x] Provide the requested commit message; no commit or deployment performed.
