# Phase 5 Reports Design

## Intent

Implement the approved Semesta, Rekap Workorder, Detail WO HI, and scoped CSV export workflows over canonical PostgreSQL ticket facts. Users should see report totals and drilldowns built from the same authorization and filter predicates.

## Goals

- Semesta: `reported_at` WIB dates, default 30 days, maximum 31 days for interactive requests; shared window for cards, breakdowns, trends, list, and export.
- Rekap Workorder: default active tickets plus tickets closed today in WIB; group by workzone, service area, or branch; separate open, closed, and unknown; hourly close uses `closed_at`.
- Detail WO HI: same active plus closed-today population; display the approved operational ticket fields and allow scoped export.
- Reuse validated filters, hierarchy scope, lifecycle, bucket and KPI segment rules. Group and count in SQL.
- Export safe allowlisted CSV, formula-injection protection, maximum 50,000 rows, bounded streaming and the same scope/filter population as its corresponding report.
- Preserve read-only ticket behavior; use synthetic data for tests and browser checks.

## Non-goals

- MTTR, GAUL/recurring, technician/assignment metrics, historical daily snapshots, archive reads, upstream refresh, persistence of report data, XLSX, or new KPI definitions.
- Persistent historical migration, production publishing, performance claims at production cardinality, or changing canonical classification.

## Approaches considered

1. Add each route with separate query logic. Rejected because it invites count/drilldown/export membership drift.
2. Build a shared scoped report predicate and typed repository queries, then reuse it for aggregates, drilldowns, lists, and CSV. Selected because PRD AC05/AC08 and Query-Standards require identical scope and membership.
3. Materialize or cache report results. Deferred because no measured bottleneck or approved infrastructure need exists.

## Design

- Extend the existing ticket repository, which already centralizes the F01 authorization predicate, with report-specific date/population filters and bounded group aggregates.
- Build one report query contract per menu. Return `asOf` on aggregates and drilldowns. Use stable keyset pagination for ticket lists; never offset-scan local tickets.
- Use explicit timestamp boundaries computed once in `Asia/Jakarta` and half-open ranges. Semesta summary/trend/list/export share one normalized window.
- Rekap matrix rows carry the grouping level/ID and safe display labels, bucket counts split by lifecycle, and closed-by-hour counts. A cell drilldown converts the cell's group/bucket/lifecycle into the same list predicate.
- Detail WO HI shares the daily population and list predicate with its export.
- CSV selects only report-approved columns, escapes formula-leading cells, uses a repeatable-read read-only transaction for count and stream, rejects counts above 50,000 before emitting a partial file, and honors response backpressure/cancellation.
- New routes require `tickets.read`, resolve current scope on every request, return no-store responses, and never log filters containing service identifiers or ticket data.
- UI follows the existing Ticket Management shell and Design-System: URL-backed filters, explicit loading/error/empty states, safe counts for scoped users, keyboard-accessible tables and drilldown links.

## Acceptance

- On identical synthetic scope, filters, and `asOf`: Semesta headline totals equal list membership; Semesta breakdowns sum to total; Rekap matrix totals equal drilldown counts; hourly counts equal closed-today membership; Detail WO HI and its CSV have identical rows.
- A child-scope user never sees sibling aggregate counts, rows, or exports. Empty scope returns empty values, not a wider fallback.
- Date boundaries test WIB midnight and half-open next-day edges. CSV tests formula injection, null serialization, cancellation/backpressure, and the 50,000-row ceiling.
- Full suite, typecheck, build, browser fixture checks, and `git diff --check` pass. No migration/index is added without measured query evidence.

## Implementation order

1. Shared report filters, time windows, repository aggregates and unit/integration tests.
2. Authenticated API routes and matching membership tests.
3. CSV stream, bounded limit, formula-safety tests.
4. Semesta, Rekap Workorder and Detail WO HI UI with shared query state per report.
5. Synthetic browser QA, phase documentation and handover.
