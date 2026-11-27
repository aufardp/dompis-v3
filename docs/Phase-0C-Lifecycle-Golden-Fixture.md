# Phase 0C — Synthetic lifecycle golden fixture

Status: **owner-approved status mapping plus sanitized samples from both incident lookup endpoints**. The sanitized endpoint sample is in `Phase-0C-NOSSA-Incident-Fixture-Sanitized.json`; it records one incident observed open in `/nossa` and closed in `/nossa-closed`. It validates observed response envelopes/fields and an open→closed current-state change, but is not a post-close reopen sample and does not establish pagination completeness or conflict ordering.

## Status-to-lifecycle cases

| Synthetic case | Current upstream status | Expected lifecycle | Expected reopen transition |
|---|---|---|---|
| `open_new` | `NEW` | `open` | none |
| `open_draft` | `DRAFT` | `open` | none |
| `open_analysis` | `ANALYSIS` | `open` | none |
| `open_pending` | `PENDING` | `open` | none |
| `open_backend` | `BACKEND` | `open` | none |
| `closed_finalcheck` | `FINALCHECK` | `closed` | none |
| `closed_resolved` | `RESOLVED` | `closed` | none |
| `closed_mediacare` | `MEDIACARE` | `closed` | none |
| `closed_salamsim` | `SALAMSIM` | `closed` | none |
| `closed_closed` | `CLOSED` | `closed` | none |
| `legacy_open_unlisted` | `OPEN` | `unknown` | none |
| `legacy_close_unlisted` | `CLOSE` | `unknown` | none |
| `unrecognized_status` | `NEW_VENDOR_STATE` | `unknown` | none |
| `missing_status` | `NULL` | `unknown` | none |

## Synthetic same-incident transition cases

| Case | Previously observed status | Newly observed status | Expected current lifecycle | Expected transition |
|---|---|---|---|---|
| `closed_to_open_reopen` | `CLOSED` | `BACKEND` | `open` | `reopen` |
| `finalcheck_to_new_reopen` | `FINALCHECK` | `NEW` | `open` | `reopen` |
| `closed_to_closed` | `RESOLVED` | `CLOSED` | `closed` | no reopen |
| `open_to_open` | `PENDING` | `ANALYSIS` | `open` | no reopen |

## Synthetic transport and pagination cases

These expected cases are derived from the supplied OAS summary and sanitized owner pair; they are test requirements, not evidence that the live service has passed them.

| Case | Synthetic input | Expected adapter outcome |
|---|---|---|
| `requested_resource_matches` | Request `/nossa` or `/nossa-closed`; envelope resource matches that endpoint even if the row status looks different | Accept only after validating envelope and per-row incident shape; never infer lifecycle from `resource` |
| `incident_filter_mismatch` | Exact-incident request returns a row whose normalized incident differs from requested key | Reject/quarantine response; do not write a different incident or report a false match |
| `missing_or_invalid_pagination_meta` | Missing/non-object `meta`, invalid `count`/`limit`/`offset`, or count inconsistent with the response under the documented page-count contract | Fail the page and do not advance checkpoint/coverage |
| `wrong_resource_or_malformed_envelope` | Wrong resource, `ok=false`, non-array `data`, non-object row, or missing required envelope key | Fail the page; do not accept partial coverage |
| `inclusive_from_and_to_boundary` | Rows exactly at `date_from`, `date_to`, and each split midpoint; OAS says both bounds are inclusive | No missing timestamp; boundary overlap is either removed by exact duplicate reconciliation or produces an explicit version conflict, never silent last-arrival wins |
| `offset_ceiling_split_mutation` | Same incident changes between initial page scan and split-window rescan after overflow | Keep coverage incomplete/ambiguous unless an authoritative source version/order selects a winner; payload hash alone is not a version rule |
| `dense_same_second_pages` | More than one page has rows with equal `Status_Date` | Preserve deterministic tie handling or fail closed; do not infer order from page position |
| `metadata_count_is_page_count` | `meta.count` reflects only the returned page, not total rows | Continue only according to actual `data.length`/validated offset contract; do not treat `count` as total-window completeness |

The legacy adapter's envelope validator is too shallow for these requirements, and its window code currently yields rows before overflow handling. Implement these cases as synthetic tests only after the v3 adapter exists; this Phase 0C document does not claim they have run.

## Deliberate coverage limits

- Case/status values are the exact labels supplied by the owner. No case folding, trimming, aliasing, or additional status value is assumed.
- Unlisted or null status remains `unknown`; never infer lifecycle from a new label or endpoint name. `OPEN` and `CLOSE` are not added because they are absent from the owner's explicit sets.
- A reopen requires observations for the same incident in closed then open groups. This fixture does not establish how either NOSSA endpoint exposes that transition or how to order conflicting source rows.
- No closure timestamp is derived from status. `resolved_at`, `closed_at`, timezone, source version/conflict, TTR/SLA, and KPI eligibility are outside this fixture. Ticket-history retention was later decided by the owner as no automatic expiry (ADR-054); this lifecycle fixture does not validate that migration policy.

These cases are the golden expected outcomes for the enumerated owner-approved lifecycle rule. The two endpoint payload shapes are now represented by a sanitized owner-supplied sample. A closed→open observation for the same incident is still needed to prove the source evidence/order used for an actual reopen; the business rule itself is already decided.
