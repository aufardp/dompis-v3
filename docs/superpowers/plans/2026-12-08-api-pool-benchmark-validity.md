# API Pool Benchmark Validity Implementation Plan

> **For agentic workers:** Execute the tasks in order. Each task ends with a focused verification.

**Goal:** Make the API SQL pool setting controllable for isolated benchmarks and ensure route-only runs preflight only selected routes.

**Architecture:** Keep the production default at four connections. Add a bounded `DATABASE_POOL_MAX` override (1–64) consumed by the API database client. Make the benchmark honor its route selection during preflight; do not change production defaults until matched measurements support a change.

**Tech Stack:** Bun 1.4.5 SQL, TypeScript strict, Bun tests, PostgreSQL disposable benchmark cluster.

**Spec:** `docs/synchronization/Sync-Performance.md`; this plan corrects the pool-sweep and route-subset measurement path.

## Global Constraints

- Do not raise the API pool default based on unverified measurements.
- Use only an explicitly named disposable PostgreSQL database for benchmarks.
- Do not send upstream requests or write to the application database.
- Preserve authorization, ticket ordering, cursor behavior, and API response semantics.
- Remove the disposable database and stop the isolated cluster after measurement.

## Review Focus

- Missing, malformed, zero, fractional, or over-limit pool values must fail safely or use the documented default.
- Benchmark route subsets must not accidentally require endpoints outside the selected set.
- PostgreSQL sessions observed during benchmark must reflect the selected API pool plus known harness sessions.
- A pool increase may worsen database contention; retain it only as a measurement option until repeated results justify a default change.

---

### Task 1: Bounded API pool configuration

**Files:**
- Create: `packages/db/src/connection-options.ts`
- Create: `packages/db/src/connection-options.test.ts`
- Modify: `packages/db/src/index.ts`
- Modify: `.env.example`

**Interface:** `getDatabasePoolMax(value: string | undefined): number`; default 4, valid explicit values 1–64, otherwise throw `invalid_database_pool_max`.

- [x] Write and run tests for default, valid values, and invalid values; verify RED before implementation.
- [x] Use the helper in the API SQL client constructor and document `DATABASE_POOL_MAX=4` as its default.
- [x] Run focused test and API/DB typecheck.

### Task 2: Route-scoped benchmark preflight

**Files:**
- Modify: `scripts/benchmark-sync-api-concurrent.ts`

- [x] Preflight only selected routes; require Semesta summary only for a selected Semesta route or parity-only Semesta run.
- [x] Run the List/Detail route-set preflight against the current API without relying on the Phase 6-only Semesta Workzone route.

### Task 3: Matched pool experiment

**Files:**
- Modify: `docs/synchronization/Sync-Performance.md`
- Modify: `docs/synchronization/Sync-Test-Plan.md`
- Modify: `docs/Decision-Log.md`
- Modify: `docs/Handover.md`

- [x] On fresh `dompis_v3_test_dase_api` databases, compare 80 VU List/Detail at pool 4, 16, and 32 using identical fixture and run parameters; expanded screen to pool48 due no initial candidate passing.
- [x] Record requests, errors, route p95, observed backend concurrency, waiting sessions, API CPU/RSS, and writer timing.
- [x] With no screening run clearing thresholds, repeated the best latency/resource trade-off (pool16) three times; diagnostic only, no production default change.
- [x] Drop each disposable database and stop the isolated cluster; retain pool default 4.

### Task 4: Final verification and documentation consistency

- [x] Review the configuration helper, SQL client wiring, route-scoped preflight, and diff for accidental behavior changes.
- [x] Run repository typecheck and production build; run the offline DASE suite (105 tests, 379 assertions); run `git diff --check`.
- [x] Correct the active benchmark report where the invalid historical pool ranking was still described as best.
- [x] Record open performance/API evidence gates in `Handover.md`; no rollout or commit performed.

