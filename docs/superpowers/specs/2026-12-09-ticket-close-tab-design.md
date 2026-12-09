# Ticket Close Tab — Design

## Intent

Separate open and closed tickets in Ticket Management. Rename the `Semua` segment tab to `Semua (open)` and make `Semua (open)`, `B2B`, `B2C`, and `Validasi` show only lifecycle `open`. The `Close` tab shows lifecycle `closed`, whose approved statuses are `FINALCHECK`, `RESOLVED`, `MEDIACARE`, `SALAMSIM`, and `CLOSED`.

## Design

Use the canonical ticket lifecycle rather than duplicating a status list in the UI. The approved lifecycle rules already map those five statuses to `closed`. Selecting `Close` sets the population to all history and filters lifecycle to `closed`, so older closed tickets are included. All other segment tabs set population and lifecycle to `open`; the population control cannot widen them to include closed tickets. Validasi remains filtered by its `needsValidation` rule and lifecycle `open`. Existing server-side scope and filters remain in force. The selected view must be reflected in the URL and reset pagination when changed.

The existing overview remains unchanged unless its current shared filters naturally reflect the selected lifecycle. No schema, status mapping, or ticket DTO changes are needed.

## Approaches

- **Canonical lifecycle filter (recommended):** query all history with lifecycle `closed`; reuses the established mapping and scope-safe server filters.
- **Explicit status list:** query five statuses directly; duplicates lifecycle rules and can drift from overview/report semantics.
- **Closed today population:** only tickets with a close timestamp in today's Jakarta date window; too narrow for the requested status-based tab.

## Constraints and acceptance

- `Semua (open)`, `B2B`, `B2C`, and `Validasi` contain only canonical lifecycle `open` tickets.
- `Close` contains all-history tickets in canonical lifecycle `closed`, corresponding to the five specified statuses under current rules.
- The population control cannot expose closed tickets on any tab except `Close`.
- Existing scope checks, filters, pagination, and URL-backed state remain active.
- Switching tabs clears cursor history so results do not leak across populations.
- No change to other tabs or to how tickets become `closed`.

## Builder decisions

- Label the new tab `Close` as requested.
- Keep the current list sort and page size.
- Show a Close badge count from an independent all-history closed overview query; never reuse the currently selected population's total.
- Add focused coverage for selecting Close and preserving the lifecycle filter in the generated list query.
