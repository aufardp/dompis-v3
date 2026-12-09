# Ticket Close Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` or `superpowers:subagent-driven-development` to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Separate Ticket Management open tickets from all-history closed tickets with URL-backed tabs.

**Architecture:** Reuse existing lifecycle filters: `population=open&lifecycle=open` for Semua (open), B2B, B2C, and Validasi; `population=all&lifecycle=closed` for Close. Load Close's badge from a separate overview request using the closed filter, preserving shared filters and server scope. Add a small pure view-parameter helper so tab transitions preserve other filters and can be tested independently.

**Tech Stack:** Svelte 5, SvelteKit, TypeScript, Bun test, Elysia API, PostgreSQL/Drizzle existing ticket query.

**Spec:** `docs/superpowers/specs/2026-12-09-ticket-close-tab-design.md`

## Global Constraints

- The five statuses `FINALCHECK`, `RESOLVED`, `MEDIACARE`, `SALAMSIM`, `CLOSED` already map to lifecycle `closed`; do not duplicate or modify that mapping.
- Preserve server-side scope, URL filters, pagination, and ticket DTO allowlists.
- Close includes all history; it does not mean closed today.
- All other segment views stay restricted to open tickets even when their URL or filters are edited.
- No schema, dependency, or status mapping changes.

## Review Focus

- Switching from Validasi, B2B, or B2C to Close must clear the prior view predicate while preserving search, bucket, status, and hierarchy filters; test the helper’s query parameters.
- Switching from Close to any other view must restore lifecycle `open` and not carry a closed population; test view transitions.
- Reloading a Close URL must retain Close and the all-history population; test parse/encode round-trip.
- The API response and overview count must remain aligned for closed lifecycle; test with synthetic closed and open tickets.
- Pagination must not carry a cursor from the previous tab; verify the existing filter-apply path resets cursors.
- User scope must still apply to closed rows; exercise the existing scoped API integration test with a closed ticket in and out of scope.

---

### Task 1: URL-backed Close view and scoped list coverage

**Files:**
- Create: `apps/web/src/lib/components/ticket-management/ticket-management-view.ts`
- Test: `apps/web/tests/ticket-management-view.test.ts`
- Modify: `apps/web/src/lib/components/ticket-management/TicketManagementPage.svelte`
- Test: `apps/api/src/auth.test.ts`
- Modify: `docs/Handover.md`

**Interfaces:**
- `TicketManagementView`: `'all' | 'b2c' | 'b2b' | 'validation' | 'close'`.
- `applyTicketManagementView(parameters: URLSearchParams, view: TicketManagementView): URLSearchParams` preserves unrelated filters, clears prior view keys, and writes the selected view. Close writes `population=all&lifecycle=closed`; other views write `population=open&lifecycle=open`.
- `readTicketManagementView(parameters: URLSearchParams): TicketManagementView` resolves Close before validation/segment and defaults to the existing all view.

- [x] **Step 1: Write failing helper tests**

Add tests asserting that Close sets `population=all` and `lifecycle=closed`, removes `kpiSeg` and `needsValidation`, preserves search, bucket, status, and hierarchy filters, and round-trips from a serialized URL. Add tests that switching to Validasi, B2C, B2B, or Semua (open) sets both population and lifecycle to open while retaining other filters. Test that Close uses its separately supplied closed count instead of the active overview total.

- [x] **Step 2: Run helper tests and confirm expected failure**

Run: `bun test apps/web/tests/ticket-management-view.test.ts`
Expected: FAIL because the helper module/exports do not exist.

- [x] **Step 3: Implement the pure view helper**

Create the typed functions in `ticket-management-view.ts`. Do not alter unrelated parameters; clear only `kpiSeg`, `needsValidation`, and `lifecycle` before applying the new view. Close forces `population=all&lifecycle=closed`; every other view forces `population=open&lifecycle=open`.

- [x] **Step 4: Run helper tests and confirm pass**

Run: `bun test apps/web/tests/ticket-management-view.test.ts`
Expected: PASS.

- [x] **Step 5: Write API integration coverage**

In the existing `apps/api/src/auth.test.ts` synthetic-ticket scenario, request both `/tickets?population=all&lifecycle=closed` and `/tickets?population=open&lifecycle=open`, plus their matching overview routes. Assert the in-scope closed ticket appears only in the former, open fixtures only in the latter, unknown fixtures in neither, both overview totals equal list lengths, and an out-of-scope closed fixture remains denied.

- [x] **Step 6: Integrate Close into Ticket Management**

In `TicketManagementPage.svelte`, use the helper for URL parsing and tab parameter construction. Rename `Semua` to `Semua (open)` and add `Close`; make all non-Close tabs use open lifecycle and disable the population selector so closed tickets cannot appear there. Bind active/pressed state to the parsed view, clear pagination through existing `applyFilters`, and keep existing list loading, scope predicates, DTO, and sorting unchanged.

- [x] **Step 7: Run focused tests and typecheck**

Run: `bun test apps/web/tests/ticket-management-view.test.ts apps/api/src/auth.test.ts`
Run: `bun run typecheck`
Expected: all focused tests pass; web, API, and worker typechecks pass.

- [x] **Step 8: Review and document**

Review the diff for scope parity, stale cursor handling, URL round-trip, and unchanged lifecycle rules. Append the completed implementation and measured verification results to `docs/Handover.md`; run `git diff --check`.
