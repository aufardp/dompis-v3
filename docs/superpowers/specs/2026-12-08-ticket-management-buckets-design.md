# Ticket Management bucket navigation

## Intent

Bring the useful navigation and grouping pattern from DOMPIS v2 into v3 while retaining v3's quieter burgundy design and existing ticket API behavior.

## Design

- Keep `/ticket-management` as the cross-bucket overview.
- Give each API-supported operational bucket its own route and table view.
- Show bucket links under Ticket Management in the persistent desktop sidebar and mobile drawer.
- Keep one shared table implementation so scope, filters, detail, cursor pagination, and SSE refresh remain consistent.
- Add Semua/B2C/B2B table tabs backed by the stored `kpi_seg` field and a Validasi tab backed by v3's owner-approved `needs_validation` rule; keep `population` as a separate filter for other tabs.
- Keep the bucket filter locked by the route. The overview retains its bucket selector and counts linking to bucket pages; links preserve active population and non-bucket filters while resetting the cursor.
- The Validasi rule is v3-owned: `Last_Updated_Work_Log` contains `Tech Closed` and raw `Status` is not `CLOSED`, `RESOLVED`, `SALAMSIM`, `MEDIACARE`, or `FINALCHECK`.

## Alternatives considered

- One global table with only a bucket dropdown: simple, but loses the direct per-bucket navigation requested by the owner.
- Separate implementations and queries per bucket: duplicates table behavior and raises consistency risk.
- Shared page component behind per-bucket routes: selected because it supplies distinct bucket pages while reusing the existing scoped query and table.

## Constraints and acceptance

- Keep the full accepted NOSSA `data[]` row in internal `tickets.source_payload`; expose neither the raw source snapshot nor `validation_reason` through DTOs.
- Expose the stored KPI segment and `needs_validation` filter through the scoped list/overview predicates, using the existing seven bucket values.
- Preserve permission checks and server-enforced scope.
- Keep navigation available across routes and allow mobile sidebar scrolling.
- Unknown-classification tickets remain discoverable under the explicit “Belum terklasifikasi” route.
- Typecheck/build must pass. Test suites are not run for this task.
