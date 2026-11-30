# Sync Engine — implementation specification

## Kebijakan v1.3 (berlaku atas seluruh dokumen)
Pemilik mengizinkan agent lokal mengakses MySQL dan PostgreSQL, read dan write. Akses aktual bergantung pada credential, jaringan, privilege dan sandbox agent; jangan mengakali kontrol. Gunakan Database-Access.md sebagai kebijakan otoritatif. Read produksi yang ringan dan write rutin terukur dalam target yang telah didaftarkan tidak memerlukan konfirmasi per query. Operasi produksi berisiko tinggi, perubahan schema produksi, bulk correction, freeze/cutover dan tindakan irreversible memerlukan persetujuan runbook khusus. Source legacy tetap read-only; database bukan source code. Discovery tidak mengubah data bisnis produksi. Semua rancangan teknis termasuk DDL, jumlah tabel/index dan alias adalah kandidat, bukan kontrak tetap. Direct matching Workzone diutamakan; buktikan keunikan global setelah normalisasi, jika ambigu gunakan pembeda yang terverifikasi, jangan menebak. Alias hanya bila terbukti diperlukan. Requirement bisnis, integritas historis, keamanan dan stack tetap wajib. Lihat Discovery-Protocol.md dan Decision-Log.md.


One Bun worker, one shared request budget, no Redis, no projection queue. The worker holds the PostgreSQL advisory lock on a dedicated connection and executes guarded writes on that connection. Loss of the connection stops the worker and rolls back its uncommitted work. The migration importer uses the same lock key on the same database. See [Migration Validation](Migration-Validation.md#lost-commit-acknowledgement-and-shared-writer-guard) for the synthetic handoff proof. API never calls upstream directly. Source scope fixed REG-4/REG-5. Manual refresh is a bounded worker request, not a synchronous fetch.

## Scheduling and coverage
The owner confirmed that reopen is a rare status transition on the same incident and that any changed fetched row must refresh the full ticket row. Continue polling ordinary open and closed streams. Keep the same incident key and UUID across transitions. The lifecycle code evaluates status groups after validating each observation. Process validated responses serially; a changed row replaces the current canonical row regardless of source-clock ordering. Expose source endpoint, source timestamps and last successful scan so operators can see the data provenance and freshness.
- Initial open bootstrap: scan bounded Status_Date windows across all accessible active history, including old active tickets; no assumption that last 7 days covers open backlog. Ask upstream owner about earliest open date and completeness. Do not mark bootstrap complete without coverage evidence.
- Live open stream: every 2 minutes, closed every 5 minutes initially. Poll bounded overlapping windows (start with 15-minute overlap, extend if late changes measured); fixed upper bound per run. The bridge filters Status_Date, NOT Last_Update_Ticket. Edits that do not change Status_Date require periodic reconciliation of open history and rolling closed history; no guaranteed CDC.
- Historical closed backfill from 2026-01-01, windows <=7 days initially, split as needed; dates earlier than floor unsupported for bulk import. Maintain contiguous coverage per stream, never advance across incomplete windows. Prioritize live over historical requests; reserve at most 6/min for backfill from initial 20/min local budget; documented upstream max 50/min configurable. Honor Retry-After globally; one active fetch, no parallel key sharding.
- No source absence-based closing or deletion. Flag stale/inconsistent active records for bounded incident lookup. Source status CLOSED observed in /nossa; stream label is not lifecycle. GAMAS lookup rows use each Incident independently, not requested parent. Track coverage gaps rather than fabricate completeness.

## Pagination algorithm
```text
scan(stream, from, to):  # internal half-open second-aligned window
  validate bounds, convert to source timezone (verify WIB)
  offset = 0
  while offset <= 5000:
    fetch limit=1000, offset, date_from=from, date_to=to-1 second
    validate response and actual applied filters
    validate each row, verify dates inside window, canonical merge
    if page length < 1000: finish provisional coverage; break
    if offset == 5000:
      if window width <= 1 second: record unresolved gap; stop
      split window in halves; rescan both (writes idempotent); stop
    offset += 1000
  reconcile boundary seconds and overlapping windows
  only advance contiguous coverage after all pages and splits succeed
```
The upstream order is Status_Date DESC; ties and concurrent updates can shift offsets. A short page is not proof of snapshot completeness. Detect repeats, out-of-window data, metadata mismatch and boundary density; replay overlap, report uncertain coverage; seek provider secondary sort/snapshot support for strict completeness. Verify inclusive fractional-second behavior; if upper bound cannot include all fractions use overlapping inclusive next boundary and dedupe. Do not silently mark dense same-second windows complete. Checkpoint on restart from window start, not stale offset. Quarantine required-field rejects and mark partial.

The Phase 0C fixture inspector in `packages/contracts/src/nossa-window-scan.ts` checks an observed attempt for sequential offsets, stable limit, consistent page count and repeated incidents. A full result at the offset ceiling requires a split. A shorter page reports an observed end, which carries no coverage guarantee. It has no checkpoint update path. The split strategy and external proof of coverage remain separate from this inspection.

## Canonical write
Fetch and validate outside transaction. Deduplicate by normalized incident, sort keys, merge batches 200–500 rows. Serialize writes with the worker lock. Insert with UUIDv7 only for a new incident; preserve UUID on update. For an existing incident, compare the complete normalized canonical row: if any ticket value differs, replace the complete row from the latest fully validated observation and recompute all dependent derived fields. `Last_Update_Ticket` is stored as a ticket value but is not a gate that suppresses this owner-required refresh; an older, equal, missing or invalid clock does not turn changed data into a no-op. The row processed last under the single-writer lock wins. Do not claim that this timestamp policy proves the upstream response is current; this is the owner's explicit refresh rule. Missing response keys remain distinct from explicit null until a field-specific clear rule is proven. Preserve UUID, unrelated local creation/audit metadata, and legacy archive. A changed row advances version/revision once and records a lifecycle event only when status/lifecycle changed. An identical full row is a no-op. Lifecycle uses the owner-approved open and closed groups in BR-01; a later observation can move the same incident between those groups. Closed date remains NULL until approved closure timestamp mapping; exclude it from close-date KPI. TTR source values remain numeric without unit assumption. Rule-version changes remain explicit maintenance work. Compare all canonical ticket values with null-safe equality; source_hash alone is not a no-op guard. The transaction commits changed tickets, status events, revision and page progress together, and publishes compact PostgreSQL NOTIFY transactionally. A crash before commit rolls the unit back; replay remains safe. Durable rejected rows are bounded and redacted.

### Owner-confirmed same-incident refresh rule (2026-11-30)

When a validated NOSSA or NOSSA-Closed observation has an `incident` already in `tickets` and its ticket data differs, refresh the ticket's complete canonical current-state row from that observation in one transaction; do not update only the one field that happened to differ. Preserve the existing UUIDv7 and incident. Normalize the response through the approved field map first, and recompute all derived ticket columns that depend on its current facts (including source_vlookup classification and the approved bucket/rule outputs). Compare the resulting complete canonical row to the stored row; if no value differs, skip the ticket UPDATE. A changed row advances the canonical version/revision once and writes any applicable status event atomically. Apply observations in validated fetch-completion order under the serialized writer; source timestamps are retained as row data but never suppress a changed-row refresh.

“Complete row” means all source-backed fields represented by that normalized observation plus deterministic derived columns and system-maintained metadata. It does not mean copying endpoint data into unrelated creation/audit fields, rewriting the encrypted legacy archive, or clearing a value just because its key was omitted. An explicit source `null` is handled according to the approved mapping/clear semantics; omission remains distinct from `null` until the upstream contract proves that omission means empty. Never synthesize a close or reopen from absence. Preserve ticket ID and archive, and keep all reports/API reads on the same canonical row.

This settles **what to update** and the write order when observations differ: the latest fully validated response processed by the single writer becomes current, regardless of source-clock equality or availability. It does not prove that the provider returned a complete/current snapshot or that offset pagination cannot miss rows while the result set changes. Keep coverage incomplete when the scan cannot be proven complete. No end-to-end sync writer currently exists, so this rule is a required implementation and integration-test contract, not a claim of implemented behavior.

Normalize source property names only through the explicit aliases in `Field-Mapping.md`: observed casing variants and the two exact CRLF-prefixed closed keys. If an alias and canonical key coexist, compare canonicalized values and quarantine conflicts. Do not generically case-fold or trim property names. Preserve absent-vs-null distinction; explicit null clears only a field with an approved clear semantic, while omission never clears by itself. Parse numeric strings strictly and validate the JSON parser's precision before binding decimal values to PostgreSQL `numeric`.

### Incident update comparison candidate

`packages/contracts/src/nossa-ticket-refresh.ts` applies the owner-approved full-row refresh decision. `Last_Update_Ticket` and `Status_Date` remain distinct source fields and may be displayed/audited as data, but neither blocks a changed-row refresh. The legacy v2 timestamp comparison remains in `Technical-Debt-Audit.md` as historical behavior and is superseded for v3 write acceptance by ADR-068. The sync writer must preserve timestamp precision when storing those source fields; it must not use a locally generated timestamp as a substitute for a missing source value.

## Tests required
Replay same page twice, out-of-order closed/open, reopen, full-row refresh with older/equal/missing source clocks, explicit null versus omitted field, GAMAS fallback, 1000/6000 overflow, single-second saturation, page drift, inclusive boundaries, 429 Retry-After, 401 stop, 502 retry, crash before/after commit, lost advisory lock, stale SSE reconnect, partial checkpoint, source update without status change. Use fake upstream and synthetic rows; no production data in tests.

## v1.3 reconciliation of migrated tickets
- Migration initializes historical tickets with `data_origin=legacy`, `source_endpoint=NULL`, `source_hash=NULL`, `first_source_seen_at=NULL`, and no synthetic upstream version/events. Legacy observed dates are not proof of upstream version. `migrated_at` is never a merge clock. Preserve archive unchanged during live sync.
- First live observation of a migrated incident follows ADR-068: any valid fetched row differing from the canonical current row refreshes the full row in serialized processing order, regardless of whether the source clock is older/equal/missing. Preserve historical-only fields in the encrypted archive, and preserve the UUID. Identical full rows are no-op. Set first_source_seen_at once; source_endpoint/source timestamps/hash are updated as current provenance fields. No fabricated status event for unchanged status. Omitted keys do not clear prior values; explicit null follows approved field clear semantics. Version and revision advance once per changed row.
- Legacy closure evidence and source closure date are distinct; preserve verified historical dates until a confirmed reopen or authoritative correction. Never close from absence. Manual/unknown legacy tickets not matched upstream stay last-known historical/unknown pending explicit policy; UI label provenance and freshness. `legacy_migration` checkpoint independent of open/closed/backfill; migration must not claim upstream coverage. Prioritize open reconciliation + recent closed overlap after import, then backfill gaps from 2026 only. No unnecessary re-fetch of all historical tickets.
- Test migrated open -> closed, migrated closed -> reopen, stale backfill, missing fields, old-only pre-2026, unknown status/scope, identical first source then replay, long incident, collisions, no history fabrication. Migration and worker share lock; default worker off during import. See Migration-Validation.md.

## v1.3 scope mapping and corrections
Validate fixed REG-4/REG-5 contract and match normalized Workzone directly if unique; otherwise use verified source triplet/alias during normalization. Bulk resolve once per batch; no auto-create master hierarchy or grants. Unknown or conflicting geography flagged, retained for privileged review and not visible to normal scope; do not fabricate source values. Source change may move canonical ticket to a different approved workzone only under freshness/conflict policy. Master/alias correction is explicit audited bounded maintenance, not ordinary ingestion; review affected tickets, recompute derived scope with no fabricated source timestamp, bump canonical version/revision when changed, coordinate writer lock. Scope revision invalidates authorized lists independently of data revision. No broadening of upstream scope from new area hierarchy.

### Status replay write probe

A disposable PostgreSQL 18.7 cluster compared a 10,000-row batch against a 100,000-row synthetic table with a UUIDv7 primary key and an incident unique index. Exactly 100 statuses changed. This probe isolates database write behavior and excludes production payloads, ticket indexes, status history and concurrent readers.

| Pattern | Rows updated | Statement time | WAL bytes |
|---|---:|---:|---:|
| Unconditional conflict update | 10,000 | 72.101 ms | 4,022,231 |
| Conflict update guarded by status difference | 100 | 25.497 ms | 572,000 |
| Guarded update on identical replay | 0 | 24.627 ms | 540,000 |
| Batch prefilter plus guarded update | 100 | 13.388 ms | 37,400 |
| Batch prefilter on identical replay | 0 | 12.427 ms | 5,276 |

The conflict predicate prevented row updates on identical replay, although conflict handling still locked candidate rows. The batch prefilter reduced conflicts but its plan scanned the full 100,000-row table. For Phase 3B, compare bounded lookup on the incident index with the conflict predicate at the planned 200–500 row batch size and realistic table cardinality. Keep freshness and presence checks in the merge. Skip unchanged writes only after comparing all accepted canonical values and provenance. Confirm lock behavior with the documented single writer policy.

### Bounded incident lookup at snapshot scale

A follow-up used 1,100,000 synthetic rows and the same minimal table shape. Each method received disjoint batches of 200 and 500 existing incident keys spread across the table, with one percent of statuses changed. Each batch was immediately replayed. PostgreSQL used the incident unique index for each key in the prefilter's nested loop, without scanning the full ticket table.

| Batch | Pattern | Initial conflicts / replay conflicts | Initial time / replay time | Initial WAL / replay WAL |
|---|---|---:|---:|---:|
| 200 | Guarded upsert | 200 / 200 | 2.428 / 0.554 ms | 11,456 / 108 bytes |
| 200 | Indexed prefilter and guarded upsert | 2 / 0 | 0.551 / 0.311 ms | 382 / 0 bytes |
| 500 | Guarded upsert | 500 / 500 | 2.201 / 1.396 ms | 28,262 / 270 bytes |
| 500 | Indexed prefilter and guarded upsert | 5 / 0 | 1.526 / 0.780 ms | 959 / 0 bytes |

The final table had 1,100,000 rows. All 14 changed rows advanced their version once and replay advanced none. The comparison used one run per scenario in the same cluster, with varying cache state between runs. The time figures are local observations. The lower conflict count and absence of a full table scan support the indexed prefilter as a candidate for sparse updates. Phase 3B still needs the full ticket schema, accepted canonical fields and provenance in the comparison, representative mixes of new and changed rows, and verification under concurrent readers and the shared writer lock.
