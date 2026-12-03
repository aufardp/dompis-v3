# Rekap query optimization — design

## Intent

Reduce repeated work in the Phase 6 Rekap Workorder path so the 20 VU workload can be measured without hiding latency behind additional pages. The current API computes a scoped overview and a workzone/bucket/lifecycle matrix concurrently over the same active-plus-closed-today population. The synthetic 3.5m-row run measured a 583 ms overview scan, a 1.87 s matrix aggregation, and a 3.89 s request sample. A scratch-only `UNION ALL` matrix experiment with an open-only partial index completed in 671 ms.

## Goals

- Preserve the exact active + closed-today population, WIB close-day boundary, authorization scope, dimensions, bucket/lifecycle counts, hourly close values, and response shape.
- Avoid the redundant full population scan used only to produce the Rekap headline summary.
- Let PostgreSQL plan open tickets separately from closed-today tickets, then combine the grouped output.
- Keep a narrow, measured index change only if its storage and write cost are acceptable.
- Rerun query plans and the 20 VU benchmark before considering higher load.

## Non-goals

- No change to ticket classification, status, scope, date semantics, or report membership.
- No additional page/tab as a performance workaround; the reports page already loads one selected view at a time.
- No cache, materialized view, worker, or persistent rollup in this change.
- No production or persistent `dompis_v3` migration during the scratch evaluation.

## Approaches considered

1. **Split the report into more pages or tabs.** This helps only when users do not open the expensive section. It does not lower the cost of a request that still computes summary and matrix, and the current report tabs already load on selection.
2. **Reuse the matrix aggregate for the summary, then split open and closed-today query branches.** The summary counts can be derived from the grouped matrix rows because both use the same authorization predicate, joins, and population. Separate branches preserve membership while allowing a partial open index and the existing closed-date index to participate. This is the selected approach: it removes one full scan and the scratch plan reduced matrix time from 1.87 s to 671 ms.
3. **Maintain a stored rollup.** This can reduce repeated aggregate work further, but requires transactionally correct updates for reopen/status changes, source corrections, workzone moves, and rule reclassification. Defer unless the query-first change still misses the measured target.

## Implementation outline

- Derive the Rekap `summary.total` and lifecycle counts from the matrix aggregate returned by `getWorkorderMatrix`; remove the separate `getTicketOverview` call from the Rekap route.
- Build two scoped branches from the shared ticket predicates: all open tickets and closed tickets within the existing half-open WIB day range. Emit a literal lifecycle for each branch, combine with `UNION ALL`, and group by workzone, bucket, and lifecycle. Do not filter out unknown buckets or change scope predicates.
- Evaluate one partial index for open matrix grouping, keyed by workzone and operational bucket with the literal predicate `lifecycle='open'`. Keep the existing closed-date index for the closed-today branch. Do not add the two large ticket-order expression indexes in this change.
- Keep hourly closed counts on the current bounded closed-date query. Preserve the HTTP DTO and current UI behavior.

## Acceptance and measurement

- Synthetic integration fixtures prove the response summary equals the sums of matrix rows for all lifecycle values, including empty populations and multiple scopes; matrix/drilldown counts remain equal and no sibling workzone leaks.
- Compare before/after `EXPLAIN (ANALYZE, BUFFERS)` for global and narrow scopes at 1.2m and 3.5m rows. Confirm planner behavior, index size, and controlled insert/update WAL cost for the proposed index.
- Recheck endpoint latency and rerun the same 20 VU k6 mix. Require less than 1% failed requests and no abnormal resource impact before progressing to 80/200 VU. Report target misses even if SQL plan improves.
- Run targeted integration coverage, typecheck, build, and `git diff --check`; keep all DB changes in disposable scratch until evidence is reviewed.

## Risks and limits

The 671 ms scratch result used synthetic data, a warmed local cache, and a scratch-only index after `VACUUM`; production data skew, visibility-map coverage, continuous writes, and storage will differ. The same semantics may yield a different plan under prepared statements. A passing single-query plan does not by itself prove 20 VU capacity.
