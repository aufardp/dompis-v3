# Invalid NOSSA Row Quarantine Implementation Plan

> **For agentic workers:** Execute this plan task-by-task in the current session. Keep every test cycle and verification result in Handover.md.

**Goal:** Preserve valid NOSSA rows and pagination when one source row is malformed, while quarantining only the malformed row without persisting its payload.

**Architecture:** The response validator returns `rowCount`, valid observations, and typed rejected rows. The worker scanner advances offsets using the upstream row count, hashes rejected source rows immediately, and returns only safe rejection metadata. The sync cycle writes valid rows and sends bounded batches of rejection fingerprints to the existing quarantine writer; all coverage remains provisional.

**Tech Stack:** Bun, strict TypeScript, shared contracts, PostgreSQL quarantine writer, Bun tests.

**Spec:** DASE Deep Discovery: invalid row behavior; changed-only ingestion, data integrity, bounded resources, and no raw payload logs/storage.

## Global Constraints

- Only NOSSA and NOSSA Closed are ticket facts.
- Never mark coverage verified from an observed end or rejected row.
- Never persist or log raw upstream payloads.
- Keep API page limits and offset bounds unchanged.
- Preserve replay idempotency and existing quarantine deduplication.
- Keep pagination based on the upstream row count, not the count of accepted rows.

## Review Focus

- Invalid status, timestamps, incident, aliases, and non-object array elements receive distinct safe handling.
- A full page containing rejects still advances by the page limit; a short source page ends pagination.
- Valid observations on the same page are written and rejected rows are quarantined without raw payload.
- Offset, repeated incident, or page ordering failure remains provisional and retains safe rejection metadata.
- Rejection batches stay within the quarantine writer's 500-row bound.

## Tasks

### 1. Contract response classification

- [x] Change the sanitized fixture test for a valid+invalid mixed page to expect an accepted response, `rowCount=2`, one valid observation, and one rejection with incident and reason.
- [x] Run the response test and confirm it fails because the current validator rejects the entire page.
- [x] Add typed `rejections` and upstream `rowCount` to the successful response result. Keep malformed row source data internal to the response object and classify it as `invalid_source_field`, `invalid_incident`, or `invalid_alias`.
- [x] Pass the focused contract test and existing contract suite.

### 2. Scanner pagination and safe fingerprinting

- [x] Add a failing scanner test where offset 0 has 2 source rows (1 accepted, 1 rejected) and offset 2 has a short final page; assert calls `[0,2]`, accepted incidents, row-level rejection metadata, and 32-byte fingerprint only.
- [x] Update page scan invariants to compare the declared source count with accepted rows (`accepted <= source count`), preserve source count for end/next-offset decisions, hash rejected source rows in memory, then discard the raw rows.
- [x] Carry rejection metadata through adaptive splitting and every partial/error result.
- [x] Pass focused driver/adaptive tests.

### 3. Bounded quarantine and ticket processing

- [x] Add a failing sync-cycle test with valid and rejected rows on one page; assert valid ticket write and batched rejection call, with no raw row in rejection metadata.
- [x] Batch rejection writes in chunks of at most 500 using the existing quarantine writer; count source rejects while keeping coverage provisional.
- [x] Pass sync-cycle tests and the existing quarantine writer integration test against a disposable database.

### 4. Final verification and documentation

- [x] Run the full worker and contract offline suites, root typecheck, and `git diff --check`.
- [x] Verify a live worker run stores the specific rejection reason and increments rejected count without exposing payload; use only the already configured development worker, not an extra manual GET. This observed one rejected row, not a mixed valid/rejected live page.
- [x] Update Sync-Discovery-Report, Sync-Monitoring, Sync-Test-Plan, and Handover with measured results and remaining risks.
- [x] Keep API, performance, operational, and rollout gates open unless independently proven.

## Execution Ledger

- Ruling: malformed rows are quarantined while accepted rows from that page continue through pagination. `data.length` drives offset progression; coverage remains partial whenever any row is rejected. Live evidence observed one `invalid_source_field` rejection with no payload stored. The mixed-page path is verified by integration test, not by that live sample.
- Verification: worker/contracts offline suites passed (156 tests, 499 expectations across 33 files); DASE offline suite passed (19 tests, 95 expectations); root typecheck passed (Svelte 0 errors/0 warnings; API and worker passed); disposable PostgreSQL integration passed (1 test, 9 expectations); `git diff --check` passed before the final documentation synchronization.
