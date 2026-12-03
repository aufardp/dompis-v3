# Rekap Query Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce Rekap Workorder's repeated work while preserving the exact scoped active-plus-closed-today response.

**Architecture:** Use the grouped workzone/bucket/lifecycle matrix as the source for the headline total and lifecycle counts, removing the separate overview scan. Split matrix input into open and closed-today branches with the same shared scope predicate; add one partial open-matrix index only if the controlled write/storage comparison remains acceptable.

**Tech Stack:** Bun 1.4.5, strict TypeScript, Drizzle ORM 0.45.4, PostgreSQL 18.7, k6 2.4.0.

**Spec:** `docs/superpowers/specs/2026-12-03-rekap-query-optimization-design.md`

## Global Constraints

- Preserve active + closed-today membership and WIB half-open day bounds.
- Every matrix branch uses `tickets.read` and the same hierarchy scope predicate.
- Unknown bucket and lifecycle values are never silently dropped or recast.
- No page split, cache, materialized view, worker, or new infrastructure in this change.
- Keep all schema and performance experiments on disposable PostgreSQL until evidence is reviewed; do not write to production or run the Phase 7 cutover.
- Do not add the large ticket-order expression indexes from the prior scratch-only experiment.

## Review Focus

- **Empty authorized population:** summary values are zero and the matrix is empty. Pin with a fixture where the scope has no tickets.
- **Narrow/multiple grants:** matrix totals exclude sibling workzones and do not duplicate tickets. Pin with the existing auth integration fixture and two authorized workzones.
- **WIB close boundary:** closed rows at `closedAtFrom` are included and rows at `closedAtBefore` are excluded. Pin with exact-boundary synthetic dates.
- **Open and closed-today disjointness:** each ticket contributes to one lifecycle group and the summary equals all matrix counts. Pin with both branches populated.
- **Unknown values:** unknown buckets remain in matrix rows; current population continues to exclude unknown lifecycle. Pin both with all-population predicate coverage where applicable and current Rekap response assertions.

---

### Task 1: Pin Rekap aggregation parity with integration tests

**Files:**
- Modify: `apps/api/src/auth.test.ts`
- Test target: disposable PostgreSQL database named `dompis_v3_test_phase6_rekap`

**Interfaces:**
- Consumes: current `GET /reports/rekap-workorder` response `{ summary, rows, hourlyClosed }`.
- Produces: assertions that the summary is exactly derivable from the grouped matrix and that scope/population boundaries are unchanged.

- [ ] **Step 1: Add failing assertions** for total, open, closed, unknown, no-row, sibling-scope exclusion, and closed-at lower/upper WIB bounds. Assert `summary.total === sum(rows.count)` and each lifecycle total equals the sum for that lifecycle.
- [ ] **Step 2: Run the focused integration test** against the named disposable database.

Run: `DATABASE_URL=<disposable-local-url> DOMPIS_TEST_DATABASE_NAME=dompis_v3_test_phase6_rekap bun --no-env-file test apps/api/src/auth.test.ts`

Expected: new summary parity/boundary assertion fails before the implementation change; existing auth/scope assertions pass.

### Task 2: Remove the duplicate summary scan and use branchable matrix predicates

**Files:**
- Modify: `packages/db/src/reports.ts`
- Modify: `packages/db/src/schema.ts`
- Modify: `apps/api/src/reports.ts`
- Generate: `packages/db/drizzle/0008_*.sql` and its metadata snapshot only if the index passes Task 3's write/storage gate
- Test: `apps/api/src/auth.test.ts`

**Interfaces:**
- `getWorkorderMatrix(database, context, filters)` continues to return `{ rows, hourlyClosed }`; row keys and counts remain unchanged.
- Rekap route continues returning `{ asOf, population, summary, rows, hourlyClosed }`; `summary` is derived from `rows` and has `{ total, lifecycle: { open, closed, unknown } }`.

- [ ] **Step 1: Implement two grouped branches** for the existing `current` population using `buildTicketPredicates` for `open` and `closed_today`; preserve the exact authorization predicate, joins, dimensions, WIB bounds, and literal lifecycle labels. Combine grouped rows without deduplicating distinct bucket/workzone cells.
- [ ] **Step 2: Derive the route summary from grouped rows** and remove the Rekap-only `getTicketOverview` call. Keep hourly closed counts on their current bounded query.
- [ ] **Step 3: Add the candidate partial index** `(workzone_id, operational_bucket) WHERE lifecycle='open'` in Drizzle only after comparing scratch query plans and controlled write/storage measurements. Generate the migration; do not apply it to persistent `dompis_v3` during this plan.
- [ ] **Step 4: Run the focused test** and confirm it passes, including list/matrix/drilldown population parity.

Expected: no response-contract change; all fixtures preserve the same scoped ticket counts and boundary behavior.

### Task 3: Verify query plans, write cost, and the 20 VU gate

**Files:**
- Update: `docs/Phase-6-Performance-Security.md`
- Update: `docs/Execution-Readiness.md`
- Append: `docs/Handover.md`

**Interfaces:**
- Consumes: Task 2 implementation and the existing synthetic Phase 6 fixture generator/k6 scenario.
- Produces: measured before/after plans, candidate-index footprint/write cost, endpoint latency, and k6 result with limitations.

- [ ] **Step 1: Capture SELECT plans** at 1.2m and 3.5m rows for global and narrow-scope Rekap. Confirm both branch plans and index-only/heap-fetch behavior after the documented vacuum state.
- [ ] **Step 2: Compare controlled write cost** for a fixed synthetic insert/update batch with and without the candidate index. Repeat equivalent cache/checkpoint conditions; discard the index if storage/write overhead is not justified by measured latency.
- [ ] **Step 3: Run serial endpoint measurements and the same 20 VU k6 mix.** Require `<1%` failed requests and no abnormal resource impact before considering 80/200 VU. Do not proceed to 80/200 if 20 VU still fails.
- [ ] **Step 4: Run typecheck, build, focused integration test, and `git diff --check`;** record exact results and leave production/local persistent databases untouched.

Expected: the report states whether initial targets (list 350 ms, overview/Rekap 1 s, Semesta 31 days 2 s) are met; misses remain explicit and block phase completion until a measured mitigation is approved.
