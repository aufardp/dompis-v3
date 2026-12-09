# Closed Ticket Age Design

## Intent

Show ticket age as elapsed time from `reportedAt` to now while lifecycle is open, then freeze it at `resolvedAt` when lifecycle is closed. Apply this to Ticket Management and Detail WO HI.

## Decision

- Approaches considered: calculate through `resolvedAt` only; use `resolvedAt` and fall back to `closedAt`; use `closedAt` only.
- Chosen: use `resolvedAt` only for closed tickets. The owner clarified that `closedAt` represented technician closing in DOMPIS v2, a workflow that does not exist in v3.
- If a closed ticket has no `resolvedAt`, show `Usia belum tersedia`; do not use `closedAt` or keep age running.
- Open tickets continue to calculate age through the current time.

## Scope and constraints

- Expose the existing nullable `resolvedAt` value on the ticket list DTO so the table and detail drawer use the same age rule. The report DTO already includes it.
- Keep lifecycle, timestamps, and stored ticket rows unchanged. No database backfill is needed.
- Preserve existing hour/day formatting and invalid or negative date handling.
- Keep the open-ticket age display reactive to the current time on Ticket Management. Detail WO HI uses the report response's `asOf` snapshot.
