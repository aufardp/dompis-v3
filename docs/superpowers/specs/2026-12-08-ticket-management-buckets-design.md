# Ticket Management bucket navigation

## Intent

Bring the useful navigation and grouping pattern from DOMPIS v2 into v3 while retaining v3's quieter burgundy design and existing ticket API behavior.

## Design

- Keep `/ticket-management` as the cross-bucket overview.
- Give each API-supported operational bucket its own route and table view.
- Show bucket links under Ticket Management in the persistent desktop sidebar and mobile drawer.
- Keep one shared table implementation so scope, filters, detail, cursor pagination, and SSE refresh remain consistent.
- Use the existing `population` API filter as the table tabs: current, open, closed today, unknown lifecycle, anomaly, and all history.
- Keep the bucket filter locked by the route. The overview retains its bucket selector and counts linking to bucket pages; links preserve active population and non-bucket filters while resetting the cursor.
- Do not add v2-specific B2C/B2B/validation tabs until v3 has an approved list-filter contract for those segments.

## Alternatives considered

- One global table with only a bucket dropdown: simple, but loses the direct per-bucket navigation requested by the owner.
- Separate implementations and queries per bucket: duplicates table behavior and raises consistency risk.
- Shared page component behind per-bucket routes: selected because it supplies distinct bucket pages while reusing the existing scoped query and table.

## Constraints and acceptance

- No schema or API changes; use the existing seven bucket values and population filters.
- Preserve permission checks and server-enforced scope.
- Keep navigation available across routes and allow mobile sidebar scrolling.
- Unknown-classification tickets remain discoverable under the explicit “Belum terklasifikasi” route.
- Build/typecheck must pass; no test suite is run for this UI-only layout change unless requested.
