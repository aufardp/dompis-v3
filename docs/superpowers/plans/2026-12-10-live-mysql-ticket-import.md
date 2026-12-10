# Direct MySQL Ticket Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an operator-run, one-time streaming importer that moves the frozen legacy MySQL `ticket` table into DOMPIS V3 PostgreSQL without writing a MySQL dump file.

**Architecture:** Add a bounded Bun.SQL MySQL source adapter for preflight metadata, allowlisted source lookup rows, and `id_ticket` keyset pages. Reuse existing legacy ticket transforms, archive encryption, PostgreSQL page writer, and checkpoint transaction; add a production-safe CLI orchestration layer with dry-run by default and explicit apply confirmation.

**Tech Stack:** Bun 1.4.5, strict TypeScript, Bun.SQL MySQL and PostgreSQL adapters, existing legacy migration contracts; no new dependency.

**Spec:** `docs/superpowers/specs/2026-12-10-live-mysql-ticket-import-design.md`

## Global Constraints

- Source MySQL stays read-only; allow access only from the migration runner over the private network. Owner confirmed `source_vlookup` exists and PostgreSQL production ticket table is empty before import.
- Do not write a full source dump or raw ticket payload to disk or logs.
- Page size is at most 500 rows and uses ascending `id_ticket` keyset pagination with a captured high-water ID. Do not merge with preexisting target incidents; initial target must be empty.
- Dry-run is the default; applying writes requires an explicit reviewed manifest and exact target confirmation.
- Ticket/archive/checkpoint writes must remain atomic, resumable, deterministic, and idempotent for one manifest.
- Never use PostgreSQL superuser for the page writer; archive key is separate and never enters API/worker environments.
- Tests use synthetic fixtures and disposable databases only; no VPS, customer payload, or persistent application database.
- Feature implementation does not execute production DDL/DML, import, or cutover.

## Review Focus

- Missing MySQL env, CLI, credentials, or inaccessible private port must fail before target writes; test source-config validation and child-process failure categories.
- Unexpected source schema, lookup set, or source high-water changes must invalidate the manifest; test schema/metadata mismatch and manifest mismatch.
- Target URL may point to the wrong host/database or stale schema; test identity guard and refusal before run registration.
- Interrupted/replayed pages must preserve ticket UUID, archive hash, and checkpoint; reuse crash/replay integration coverage with direct source pages.
- Secrets and source row values must not leak through logs or temp files; test redaction and cleanup paths where observable.

---

### Task 1: Bounded MySQL source adapter

**Files:**
- Create: `packages/db/src/legacy-ticket-live-source.ts`
- Create: `packages/db/src/legacy-ticket-live-source.test.ts`
- Modify: `packages/db/src/index.ts`
- Reuse: `packages/db/src/legacy-ticket-snapshot-page.ts`

**Interfaces:**
- Produce a pure config validator for host, port, database, username, secret-file location, and max page size.
- Produce fixed SQL builders for source identity/schema/count/high-water, `source_vlookup`, and ticket keyset page reads. Identifiers must be allowlisted; values are parameterized or constrained numeric values.
- Decode bounded JSON row output with the existing archive field contract; expose sanitized domain errors only.

- [x] **Step 1: Write source config/query/decoder tests.** Cover invalid host/port, forbidden table identifiers, non-integer or reversed page bounds, 500/501 page size, malformed output, row ordering, and valid empty/end page.
- [x] **Step 2: Run `bun test packages/db/src/legacy-ticket-live-source.test.ts` and confirm it fails because the source adapter module is missing.** Expected: test runner reports module-not-found.
- [x] **Step 3: Implement the pure source adapter and export only required public interfaces; use Bun.SQL with `max: 1`, bounded connection timeout, fixed identifiers, and parameterized values.**
- [x] **Step 4: Run `bun test packages/db/src/legacy-ticket-live-source.test.ts`.** Expected: 3 tests pass, 0 fail, 14 assertions.

### Task 2: Direct-source preflight and dry-run

**Files:**
- Create: `scripts/legacy-ticket-live-import.ts`
- Create: `scripts/legacy-ticket-live-import.test.ts`
- Modify: `package.json`
- Reuse: `packages/db/src/legacy-ticket-batch-transform.ts`, `legacy-ticket-classification-audit.ts`, `legacy-ticket-ttr-audit.ts`, `legacy-migration-manifest.ts`, and `legacy-workzone-map.ts`.

**Interfaces:**
- CLI modes: `preflight` and `dry-run`; no target writes in either mode.
- `preflight` verifies MySQL identity, expected table/column metadata, read-only grants, source row count/high-water ID, source lookup catalog, PostgreSQL identity/schema, and Workzone mapping.
- `dry-run` streams all source pages, runs existing transform/classification/TTR audits, reconciles row counts and normalized incident collisions, and emits aggregate-only evidence plus manifest fingerprint.
- Read the MySQL URL from an owner-only env file; construct the Bun.SQL client without logging the URL or secrets and close it in `finally`.

- [x] **Step 1: Write CLI config/mode/manifest and sanitized failure tests.** Cover default dry-run, rejection of implicit apply, required source and target identities, and redaction of credentials and raw row fields.
- [x] **Step 2: Run the targeted tests and confirm they fail.**
- [x] **Step 3: Implement preflight and dry-run orchestration by composing the source adapter with existing audits.** Keep one page in memory at a time and preserve the reviewed manifest as aggregate metadata only.
- [ ] **Step 4: Run targeted tests; add a disposable MySQL source integration case if the repository harness supports MySQL, and verify no PostgreSQL business writes occur in dry-run.** No disposable direct-source MySQL harness was available; no production database was contacted.

### Task 3: Explicit apply, run registration, and resume

**Files:**
- Modify: `scripts/legacy-ticket-live-import.ts`
- Create or modify: focused tests under `scripts/legacy-ticket-live-import.test.ts`
- Reuse: `packages/db/src/legacy-ticket-import-page.ts` and `packages/db/src/legacy-migration-checkpoint.ts`.

**Interfaces:**
- Apply requires `--apply`, the exact preflight manifest fingerprint, explicit expected target database identity, a separately provided target control/writer URL, and archive key file/key ID.
- Create or resume only the matching `legacy_migration:<snapshot-id>` run/checkpoint. Reject unrelated existing stream state, running sync writers, changed source fingerprint, mismatched target identity, invalid grants, nonempty conflicting target rows, or unresolved incident collisions.
- Import at most 500 rows per transaction; the existing page writer commits ticket/archive/disposition/checkpoint atomically. Replays verify archive hashes and preserve UUIDs.
- On completion, mark run terminal and emit aggregate reconciliation; on failure, preserve committed checkpoint and sanitized error code.

- [x] **Step 1: Add unit tests for explicit apply arguments, target endpoint identity, direct manifest validation/fingerprinting, and sanitized identity helpers.**
- [x] **Step 2: Run the targeted unit tests and verify the implemented contracts.**
- [x] **Step 3: Implement guarded run registration/resume and bounded page application with existing writer contracts.**
- [ ] **Step 4: Run targeted tests on an explicitly disposable PostgreSQL target; verify atomic rollback, restart resume, same-manifest replay, and no duplicate ticket/archive.** No disposable direct-source integration target was used; no production database was contacted.

### Task 4: Operational documentation and final review

**Files:**
- Create: `docs/runbooks/live-mysql-ticket-import.md`
- Modify: `docs/Migration.md`
- Modify: `docs/Execution-Readiness.md`
- Modify: `docs/Handover.md`

- [x] Document network ACLs for MySQL→runner and runner→PostgreSQL, minimum roles, secret files, dry-run/apply workflow, checkpoint recovery, report fields, rollback, and explicit production gates. Include a small checksum manifest, not source row payloads.
- [x] Record that the MySQL source is frozen by owner statement but not yet contacted/verified; do not mark source preflight, migration, or cutover complete.
- [x] Review the final diff for accidental secrets, PII, hidden source mutations, broad grants, unbounded buffering, and scope expansion.
- [x] Run targeted tests, `bun run typecheck`, applicable build, and `git diff --check`; report any blocked integration tests and why.
