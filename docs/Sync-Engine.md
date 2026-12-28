# Sync Engine — implementation specification

## Kebijakan v1.3 (berlaku atas seluruh dokumen)
Pemilik mengizinkan agent lokal mengakses MySQL dan PostgreSQL, read dan write. Akses aktual bergantung pada credential, jaringan, privilege dan sandbox agent; jangan mengakali kontrol. Gunakan Database-Access.md sebagai kebijakan otoritatif. Read produksi yang ringan dan write rutin terukur dalam target yang telah didaftarkan tidak memerlukan konfirmasi per query. Operasi produksi berisiko tinggi, perubahan schema produksi, bulk correction, freeze/cutover dan tindakan irreversible memerlukan persetujuan runbook khusus. Source legacy tetap read-only; database bukan source code. Discovery tidak mengubah data bisnis produksi. Semua rancangan teknis termasuk DDL, jumlah tabel/index dan alias adalah kandidat, bukan kontrak tetap. Direct matching Workzone diutamakan; buktikan keunikan global setelah normalisasi, jika ambigu gunakan pembeda yang terverifikasi, jangan menebak. Alias hanya bila terbukti diperlukan. Requirement bisnis, integritas historis, keamanan dan stack tetap wajib. Lihat Discovery-Protocol.md dan Decision-Log.md.


One Bun worker, one shared request budget, no Redis, no projection queue. The worker holds the PostgreSQL advisory lock on a dedicated connection and executes guarded writes on that connection. Loss of the connection stops the worker and rolls back its uncommitted work. The migration importer uses the same lock key on the same database. See [Migration Validation](Migration-Validation.md#lost-commit-acknowledgement-and-shared-writer-guard) for the synthetic handoff proof. API never calls upstream directly. The NOSSA bridge applies its fixed provider-side scope labeled REG-4/REG-5; those labels do not map to the application's organization hierarchy. Manual refresh is a bounded worker request, not a synchronous fetch.

## Scheduling and coverage
The owner confirmed that reopen is a rare status transition on the same incident and that any changed fetched row must refresh the full ticket row. Continue polling ordinary open and closed streams. Keep the same incident key and UUID across transitions. The lifecycle code evaluates status groups after validating each observation. Process validated responses serially; a changed row replaces the current canonical row regardless of source-clock ordering. Expose source endpoint, source timestamps and last successful scan so operators can see the data provenance and freshness.
- Open inventory: operator-selected rolling 90-day `Status_Date` range, scanned in resumable windows of one to seven days. This is an application lookback choice, not a provider history limit or completeness guarantee. Dense windows shrink and sparse windows grow. After one full pass, inventory waits 24 hours before starting another rolling pass; meanwhile recent weekly review and exact refresh of known stale tickets continue. The scheduler caches the returned next-due time in memory to avoid rereading the checkpoint each inventory turn; after restart, the persisted JSON checkpoint restores the wait. No coverage checkpoint is advanced.
- For an in-progress inventory pass, the already-persisted cursor is reused without rewriting the same checkpoint before each request. A new pass persists its initial bounds; each successful, split, or failed request persists its resulting cursor/retry state. If the worker stops after ticket writes but before cursor persistence, the bounded slice replays idempotently.
- If the page budget is still exhausted at a one-second window, the review records an unsplittable-window warning and advances past that second instead of retrying the same range forever. Valid rows from fetched pages remain written; the skipped second is a provisional gap and can be revisited by the next rolling pass. No coverage checkpoint is advanced.
- Each completed inventory slice emits a sanitized progress event with requested date bounds, window width, elapsed time, page count, and projected/rejected counts. These measurements help tune inventory cadence and window sizes after runtime observation; they do not prove source completeness and contain no incident or ticket payload.
- The superadmin sync page reads the current inventory checkpoint through a narrow SQL view and shows the rolling 90-day cycle state, completed windows, unresolved windows, next cycle and retry time. The view deliberately excludes the incident cursor. Adaptive window sizes mean the UI reports window counts rather than a potentially misleading percentage.
- Each sync run stores one bounded aggregate of upstream attempts/statuses, request-gate and database-gate wait times, response times, retry-after/circuit/auth pauses, and existing ticket counters at run completion. The dashboard shows the latest 50 activities and a 24-hour aggregate; it does not write a metric row per request. Worker RSS, heap, external memory and uptime are sampled in the existing heartbeat row every 15 seconds. These operational metrics contain no upstream payload or ticket identifiers.
- Live polls target two minutes between open starts and five minutes between closed starts. The worker runs them serially and waits at least ten seconds after a run that exceeds its interval. Open scans look back 15 minutes. Closed scans normally look back 30 minutes, with a 24-hour reconciliation at worker startup and on the first due closed poll after each hourly interval. Automatic historical reviews and the 24-hour reconciliation use one HTTP attempt per page. Review failures use existing cooldowns. Data absence never deletes rows. Poll bounded overlapping windows (extend if late changes are measured); fixed upper bound per run. The bridge filters Status_Date, NOT Last_Update_Ticket. Edits that do not change Status_Date require periodic reconciliation of open history and rolling closed history; no guaranteed CDC.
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

The Phase 3B contract helpers in `packages/contracts/src/nossa-window-response.ts` and `nossa-window-scan.ts` validate list-page envelope/metadata, normalize incident keys, reject invalid row identity/status/clock types and known alias conflicts, inspect sequential offsets, detect repeated incidents, and split a saturated half-open window on an integer-second boundary. Requested endpoint and observed resource remain separate metadata. Under ADR-081, the incident status determines lifecycle. The requested resource identifies the source of the observation. Its internal source rows are never exposed or logged. Adjacent child windows share exactly one boundary and cover the parent without gaps or overlaps; a one-second window cannot be split and returns an explicit incomplete-window reason. A shorter page reports an observed end, which carries no coverage guarantee. The worker `nossa-client.ts` uses an injected Fetch API, request timeout, bounded retries for transport/5xx, stops on 401 and honors 429 `Retry-After`. A retry delay over five minutes is returned to the caller for scheduling instead of sleeping in-process. `nossa-window-driver.ts` fetches a sequential page attempt, retains accepted observations on partial failure, identifies repeat/page drift, and returns `checkpointEligible=false` for every outcome. `nossa-adaptive-window.ts` executes bounded recursive child scans by mapping internal integer-second half-open intervals to inclusive WIB bounds, capped at 16 windows. Synthetic tests prove adjacent bounds at the one-second split. This does not prove offset stability or upstream completeness while rows change; all outcomes remain provisional.

`packages/db/src/nossa-ticket-writer.ts` applies a bounded batch under a PostgreSQL transaction and the shared advisory writer lock. It requires a running sync run, merges only projected source fields, calls an injected deterministic derived-field resolver, preserves ticket identity and first-source-seen metadata, compares every inserted canonical field null-safely, skips exact replays, writes status events, increments the data revision once per changed batch, and emits transactional `tickets_changed` notification. The sync cycle disables the writer's batch-based page counter; after scanning, the run lifecycle records the actual provider pages fetched. Invalid projections increment fetched count and durable rejection count without storing payloads. `sync_runs.origin` distinguishes scheduled poll, weekly review, exact incident review, and open inventory; it is nullable for historical/legacy rows and does not prove coverage. New records also retain the requested time bounds and one compact run-level telemetry aggregate. No current driver outcome is checkpoint-eligible, provider pagination completeness remains unproven, and run completion therefore remains `partial`.

`GET /api/tickets/events` is the authenticated invalidation stream for clients with `tickets.read`. It listens on the shared PostgreSQL `tickets_changed` channel, sends the current monotonic revision on connect/reconnect, and emits only `{revision}` with the SSE event ID; it never sends ticket facts or bypasses scoped ticket reads. The mailbox coalesces queued notifications to the newest revision. `LISTEN` subscriptions are released when the client disconnects. Ticket Management consumes this event and reloads its scoped current page and selected detail, coalescing overlapping refreshes. The worker scan→projection→ticket/quarantine writer and durable run lifecycle have passed integration tests on a disposable PostgreSQL cluster using a fake page response. The worker subsequently ran authorized local polling. See [DASE discovery](synchronization/Sync-Discovery-Report.md) for the runtime sample and its coverage limits.

The owner-provided sanitized-shape examples for both bridge resources match the existing page envelope. The closed response additionally uses `Induk_Gamas`, while the open response uses `Induk_gamas`; the contract explicitly aliases that spelling. The known mixed-case fields (`Summary`, `Channel`, `Customer_Segment`, `Service_ID`, `Service_No`, and `Service_Type`) and the two exact CRLF-prefixed closed keys remain handled by explicit aliases. This confirms response shape only; both examples show a full first page (`count=limit=100`), so they do not establish pagination completeness. Do not retain raw response bodies or customer fields in fixtures/logs.

`apps/worker/src/nossa-sync-cycle.ts` composes adaptive bounded scans with allowlisted projection, writes valid observations in batches of at most 500 through the transactional ticket writer, and sends invalid projections to the digest-only quarantine writer. `nossa-sync-run.ts` creates and finalizes a durable run, loads the catalog, and marks every present-day scan `partial`; it never advances a checkpoint. `nossa-poll-scheduler.ts` implements the sequential polling and reconciliation schedule described above, interprets request bounds as WIB, and shares a conservative rate gate (default 20/min, provider maximum 50/min) across retries and both streams. Requests now use the documented `Authorization: Bearer <key>` header. Closed window scans are constrained to the provider's 2026-01-01 history floor and a maximum 31 calendar dates; the exact-incident route is the documented exception to date-window limits. Startup now inspects the connected PostgreSQL role and required grants, refusing any principal other than a dedicated, LOGIN, non-superuser, non-owner `dompis_worker` with no memberships in other roles and the required read/write privileges. The catalog loader and scan→writer→run composition passed a disposable-PostgreSQL integration test with a synthetic catalog row and injected fake page. The worker remains disabled unless explicitly enabled and requires a separate `SYNC_DATABASE_URL`. Local PostgreSQL is reachable outside the sandbox. After adding only the quarantine conflict/return column grants, worker readiness passed and local polling ran successfully; runs remain partial and checkpoints never advance. SSE will trigger UI reloads only after a changed ticket transaction commits.

The bridge may return a `CLOSED` or `RESOLVED` incident from `/nossa`. Apply every valid observation using its status and keep the observed endpoint as provenance. A valid unrecognized status maps to `unknown`. Malformed observations still follow existing validation and quarantine rules. The docs also confirm caller-independent scope `Regional IN ('REG-4','REG-5')`, offset ceiling 5,000, and a possible exact-incident GAMAS parent fallback that returns child tickets. The separate old-incident review uses exact lookup and validates this fallback.

`validateNossaExactIncidentResponse` also supports that exact-incident fallback: it validates parent metadata and pagination, returns every child observation, and rejects the parent incident appearing among its own children. It does not infer extra parent-child semantics from free text.

`apps/worker/src/nossa-catalog.ts` loads at most 1,000 rows from `public.source_vlookup` in one ordered query, rejects an empty/oversized or malformed set, builds the duplicate-checked resolver, and hashes the sorted snapshot. Its deriver adds that digest to `rule_version`, so tickets written from a catalog snapshot retain which mapping contents produced their classifications. The loader is called once per sync run. Unit coverage verifies deterministic hashing and fail-closed size checks; the PostgreSQL query and run composition were exercised against a disposable database with a synthetic row. The owner-authorized import of the registered 135-row snapshot into local `dompis_v3` verified the eight-source-column SHA-256 before/after commit and on replay; the application role still cannot read the catalog, while the reviewed worker grant was verified on a disposable cluster. The worker's own digest records the exact loaded contents used by each run.

The reviewed local role script grants `dompis_worker` SELECT on `source_vlookup`, `tickets`, `sync_runs`, and `sync_revision`; INSERT/UPDATE on `tickets`, `sync_runs`, and `sync_revision`; and INSERT on `ticket_status_events` and `sync_quarantine`. It grants no access to archive, user, or session tables. On a disposable PostgreSQL 18 cluster with migrations 0000–0007, the script ran twice and the resulting privilege profile matched the worker preflight; archive SELECT remained denied and the role remained NOLOGIN. The persistent development database was not changed. Runtime credential provisioning and effective-privilege verification on the intended target remain operational gates.

`packages/contracts/src/nossa-ticket-derived.ts` composes the approved lifecycle, `source_vlookup` ticket-type, KPI-segment, and operational-bucket classifiers. It accepts an immutable resolver supplied by the caller and includes every component rule version in `rule_version`. It does not invent NOSSA values for `classification_flag`, `classification_path`, or SQM update reason; missing inputs follow existing classifier `unknown`/explicit-match behavior. Bucket/report parity remains a release gate, and the catalog must come from the registered authoritative snapshot rather than checked-in seed data.

`packages/contracts/src/nossa-ticket-projection.ts` converts only the typed upstream allowlist from `Field-Mapping.md`. It preserves omitted fields as absent and explicit null as present/null; under ADR-079 the merge clears nullable mapped fields on explicit JSON null while preserving values for omitted keys. It normalizes approved timestamps to UTC (offsetless source timestamps use WIB), accepts strict decimal strings and bounded-precision JSON numbers, and rejects invalid typed values rather than coercing them. Sensitive/unapproved source keys are ignored. `classification_flag/path` are not fields in the documented bridge response and remain unpopulated by projection. Under ADR-080, the derived bucket uses an explicit category from the second `Symptom` segment only when no `classificationFlag` exists in canonical state; it does not infer from summary or `Classificationid`. Unknown labels may leave the bucket unknown. The helper does not resolve workzone IDs, lifecycle, bucket/KPI rules, source hash, or database metadata; callers must compute those using approved domain rules before any write. This projection is offline-tested only and is not an HTTP adapter or canonical upsert.

`packages/contracts/src/nossa-window-request.ts` builds a fixed-path, bounded GET target for `/nossa` or `/nossa-closed`, validating caller-provided date filters and safely encoding the query. The production URLs are `https://qosmic.solusee.id/api/metabase-bridge/nossa` (open stream) and `https://qosmic.solusee.id/api/metabase-bridge/nossa-closed` (closed stream). `nossa-adaptive-window.ts` splits saturated windows recursively, maps adjacent integer-second half-open ranges to inclusive WIB second bounds, caps traversal at 16 windows, and deduplicates a changing incident by the last processed child response. Synthetic tests verify no gap/overlap at a one-second split. The repeated-page live probe showed the open stream's offset-0 page changed completely between passes and a `Status_Date` regression crossed a page boundary. The scan validator now rejects timestamp-order regressions as an invalid sequence and retains observations without making the scan checkpoint-eligible. A subsequent fixed two-minute window returned 3 open rows and 18 closed rows, each below the 100-row limit; its repeated page was identical after one minute. A first-minute split sample returned 0+1 open and 4+9 closed rows. This supports sparse-window polling for the sampled interval only; it does not establish provider completeness under backdated changes or concurrent updates. Adaptive scans never mark coverage complete or advance a checkpoint.

## Canonical write
Fetch and validate outside transaction. Deduplicate by normalized incident, sort keys, merge batches 200–500 rows. Serialize writes with the worker lock. Insert with UUIDv7 only for a new incident; preserve UUID on update. For an existing incident, compare the complete normalized canonical row: if any ticket value differs, replace the complete row from the latest fully validated observation and recompute all dependent derived fields. `Last_Update_Ticket` is stored as a ticket value but is not a gate that suppresses this owner-required refresh; an older, equal, missing or invalid clock does not turn changed data into a no-op. The row processed last under the single-writer lock wins. Do not claim that this timestamp policy proves the upstream response is current; this is the owner's explicit refresh rule. Under ADR-079, explicit JSON null clears a nullable mapped source field and an omitted key preserves its stored value. Preserve UUID, unrelated local creation/audit metadata, and legacy archive. A changed row advances version/revision once and records a lifecycle event only when status/lifecycle changed. An identical full row is a no-op. Lifecycle uses the owner-approved open and closed groups in BR-01; a later observation can move the same incident between those groups. Closed date remains NULL until approved closure timestamp mapping; exclude it from close-date KPI. TTR source values remain numeric without unit assumption. Rule-version changes remain explicit maintenance work. Compare all canonical ticket values with null-safe equality; source_hash alone is not a no-op guard. The transaction commits changed tickets, status events, revision and page progress together, and publishes compact PostgreSQL NOTIFY transactionally. A crash before commit rolls the unit back; replay remains safe. Durable rejected rows are bounded and redacted.

### Owner-confirmed same-incident refresh rule (2026-11-30)

When a validated NOSSA or NOSSA-Closed observation has an `incident` already in `tickets` and its ticket data differs, refresh the ticket's complete canonical current-state row from that observation in one transaction; do not update only the one field that happened to differ. Preserve the existing UUIDv7 and incident. Normalize the response through the approved field map first, and recompute all derived ticket columns that depend on its current facts (including source_vlookup classification and the approved bucket/rule outputs). Compare the resulting complete canonical row to the stored row; if no value differs, skip the ticket UPDATE. A changed row advances the canonical version/revision once and writes any applicable status event atomically. Apply observations in validated fetch-completion order under the serialized writer; source timestamps are retained as row data but never suppress a changed-row refresh.

“Complete row” means all source-backed fields represented by that normalized observation plus deterministic derived columns and system-maintained metadata. It does not mean copying endpoint data into unrelated creation/audit fields, rewriting the encrypted legacy archive, or clearing a value just because its key was omitted. Under ADR-079, explicit JSON null clears a mapped nullable field, numeric zero is preserved, and an omitted key preserves the prior value. Never synthesize a close or reopen from absence. Preserve ticket ID and archive, and keep all reports/API reads on the same canonical row.

This settles **what to update** and the write order when observations differ: the latest fully validated response processed by the single writer becomes current, regardless of source-clock equality or availability. It does not prove that the provider returned a complete/current snapshot or that offset pagination cannot miss rows while the result set changes. Keep coverage incomplete when the scan cannot be proven complete. The transactional ticket batch writer, catalog snapshot loader, source mapping versioning, and local runtime scan-to-writer composition are implemented and scratch-tested. Provider completeness remains an operational gate; local runtime writes are verified, but this is not a claim of complete or production sync.

Normalize source property names only through the explicit aliases in `Field-Mapping.md`: observed casing variants and the two exact CRLF-prefixed closed keys. If an alias and canonical key coexist, compare canonicalized values and quarantine conflicts. Do not generically case-fold or trim property names. Preserve absent-vs-null distinction; explicit null clears only a field with an approved clear semantic, while omission never clears by itself. Parse numeric strings strictly and validate the JSON parser's precision before binding decimal values to PostgreSQL `numeric`.

### Incident update comparison candidate

`packages/contracts/src/nossa-ticket-refresh.ts` applies the owner-approved full-row refresh decision. `Last_Update_Ticket` and `Status_Date` remain distinct source fields and may be displayed/audited as data, but neither blocks a changed-row refresh. The legacy v2 timestamp comparison remains in `Technical-Debt-Audit.md` as historical behavior and is superseded for v3 write acceptance by ADR-068. The sync writer must preserve timestamp precision when storing those source fields; it must not use a locally generated timestamp as a substitute for a missing source value.

## Tests required
Replay same page twice, out-of-order closed/open, reopen, full-row refresh with older/equal/missing source clocks, explicit null versus omitted field, GAMAS fallback, 1000/6000 overflow, single-second saturation, page drift, inclusive boundaries, 429 Retry-After, 401 stop, 502 retry, crash before/after commit, lost advisory lock, stale SSE reconnect, partial checkpoint, source update without status change. Use fake upstream and synthetic rows; no production data in tests.

## v1.3 reconciliation of migrated tickets
- Migration initializes historical tickets with `data_origin=legacy`, `source_endpoint=NULL`, `source_hash=NULL`, `first_source_seen_at=NULL`, and no synthetic upstream version/events. Legacy observed dates are not proof of upstream version. `migrated_at` is never a merge clock. Preserve archive unchanged during live sync.
- First live observation of a migrated incident follows ADR-068: any valid fetched row differing from the canonical current row refreshes the full row in serialized processing order, regardless of whether the source clock is older/equal/missing. Preserve historical-only fields in the encrypted archive, and preserve the UUID. Identical full rows are no-op. Set first_source_seen_at once; source_endpoint/source timestamps/hash are updated as current provenance fields. No fabricated status event for unchanged status. Under ADR-079, omitted keys preserve prior values and explicit null clears a nullable mapped source field. Version and revision advance once per changed row.
- Legacy closure evidence and source closure date are distinct; preserve verified historical dates until a confirmed reopen or authoritative correction. Never close from absence. Manual/unknown legacy tickets not matched upstream stay last-known historical/unknown pending explicit policy; UI label provenance and freshness. `legacy_migration` checkpoint independent of open/closed/backfill; migration must not claim upstream coverage. Prioritize open reconciliation + recent closed overlap after import, then backfill gaps from 2026 only. No unnecessary re-fetch of all historical tickets.
- Test migrated open -> closed, migrated closed -> reopen, stale backfill, missing fields, old-only pre-2026, unknown status/scope, identical first source then replay, long incident, collisions, no history fabrication. Migration and worker share lock; default worker off during import. See Migration-Validation.md.

## v1.3 scope mapping and corrections
Normalize source `Regional`, `witel`, and `Workzone` against approved application master data; the provider's fixed REG-4/REG-5 labels are not application hierarchy identifiers or input to this resolution. Match normalized Workzone directly when unique; otherwise use a verified source triplet/alias. Bulk resolve once per batch; no auto-create master hierarchy or grants. Unknown or conflicting geography is flagged, retained for privileged review, and not visible to normal scope; do not fabricate source values. Source change may move canonical ticket to a different approved workzone only under freshness/conflict policy. Master/alias correction is explicit audited bounded maintenance, not ordinary ingestion; review affected tickets, recompute derived scope with no fabricated source timestamp, bump canonical version/revision when changed, coordinate writer lock. Scope revision invalidates authorized lists independently of data revision. No broadening of upstream scope from new area hierarchy.

The NOSSA writer applies `nossa-workzone-direct-v1` during the canonical transaction for both resources, including canary and exact replay. It strips surrounding spaces and folds ASCII case for exact code matching. It resolves at most one set of distinct codes per batch, using global uniqueness across active and inactive workzones and requiring every ancestor of the only candidate to be active. Existing assignments are retained when the effective source code is unchanged. A changed code is resolved again and an unresolved candidate leaves `workzone_id` null with `unmapped_workzone`. Ambiguous codes require a separately verified mapping. The worker uses the hierarchy column grants already installed by migration 0022 or role provisioning and checks them at startup.

For existing unmapped tickets, start with an exact replay through NOSSA Ingestion. Verify that the ticket keeps its UUID, gains the expected workzone, and is readable in the expected account scope. Replaying unchanged source data can repair a missing assignment through the same transaction, rollup and SSE notification path as other changes. Review the unresolved cohort separately before considering bulk reconciliation.

### Backfill workzone NOSSA

Run `bun --no-env-file scripts/backfill-nossa-workzone.ts` from the repository root. Set `NOSSA_WORKZONE_BACKFILL_DATABASE_URL` to the reviewed maintenance connection via a PostgreSQL Unix socket on the database host. The URL must use host `localhost`, database `dompis_v3`, and an explicit socket, for example `?host=%2Fvar%2Frun%2Fpostgresql`. Disposable rehearsal database names beginning with `dompis_v3_test_` are also accepted. Supply the connection securely. The runtime API credential is unsuitable for apply.

For interactive use, run `bun --no-env-file scripts/backfill-nossa-workzone.ts run`. The script shows the preview for an open batch of up to 250 tickets and asks for one confirmation. It keeps the preview token internally and prints the journal path before applying. It creates a private directory under the operator's home directory by default, or under an existing access-restricted directory specified by `NOSSA_WORKZONE_BACKFILL_JOURNAL_ROOT`. Use `run --lifecycle=closed` for closed tickets, and rerun the command for each next batch. Declining the confirmation leaves the database unchanged. Running without arguments still only previews.

Use `bun --no-env-file scripts/backfill-nossa-workzone.ts run-all` to process the eligible open and closed tickets in one invocation with one confirmation. The preview fixes the list of approved ticket UUIDs, versions, and target workzones. Open tickets are processed first. `--limit` controls rows per transaction (250 by default, maximum 500). Each committed batch has its own rollback journal in the printed directory. Use the regular `rollback --journal=...` for individual batches if needed. If a candidate changes after preview, the script skips it and shows a `skipped` count. If a batch fails, later batches are left pending and earlier commits remain. Run a fresh preview before rerunning. Follow the production bulk repair procedure and schedule a maintenance window so active polling can be paused while applying.

```bash
bun --no-env-file scripts/backfill-nossa-workzone.ts preview --lifecycle=open --limit=100
bun --no-env-file scripts/backfill-nossa-workzone.ts apply --lifecycle=open --limit=100 --token=TOKEN_DARI_PREVIEW --journal=/path/private/workzone-batch-001.json
bun --no-env-file scripts/backfill-nossa-workzone.ts rollback --journal=/path/private/workzone-batch-001.json
```

Preview is the default and reports aggregate outcomes for open and closed tickets, plus the size and token of the next eligible batch. It uses a read-only transaction and never lists incident IDs. It counts only synced tickets with no assigned workzone. Apply uses the same normalized master-code rule as the live writer and runs one batch per invocation, up to 500 rows. Process open first, then preview with `--lifecycle=closed` separately. The token binds the target, lifecycle, and exact selected rows, versions, and proposed workzones. Run another preview for the next batch or if the token is rejected.

Apply shares the writer advisory lock and takes short hierarchy locks to verify the mapping while committing. It updates only workzone assignment, the mapping quality flag and rule version, and normal version/timestamp/revision metadata. Existing rollup maintenance and SSE notification run in the same transaction. The script writes a private journal before applying DML. Store journals in an existing access-restricted directory using a fresh filename for each batch. The journal contains internal UUIDs and prior mapping metadata, so keep it outside Git. Rollback checks every current version and assigned workzone. If any row changed after apply, the whole rollback fails for review. This preserves subsequent ticket updates. Use the production bulk repair procedure in [Database Access](Database-Access.md) before applying on production.

### Reclassify operational buckets

`packages/contracts/src/operational-bucket.ts` defines rule `operational-bucket-v5`. A `PROACTIVE` technical ticket with type 1 `SQM` or `SQM-CCAN` now matches Proactive on channel 28, 50, or 83. On channel 28, type 1 `UNSPEC` or `UNSPEC B2B` matches Unspec. Existing precedence and other bucket predicates are unchanged. The classifier uses stored type fields and resolves a missing classification flag from the approved Symptom category segment.

Run `bun --no-env-file scripts/backfill-operational-buckets.ts` for a read-only preview of channel 28 rows: source `PROACTIVE`, `TECHNICAL`, and type 1 `SQM`, `SQM-CCAN`, `UNSPEC`, or `UNSPEC B2B`. Type 1 SQM/SQM-CCAN is eligible for Proactive; type 1 UNSPEC/UNSPEC B2B is eligible for Unspec. Existing higher precedence rules remain authoritative: if the calculated bucket is different from the type-specific target (for example SQM Update), the row is counted as `skippedByPrecedence` and is not updated. Other channels, sources, categories, and types are outside this targeted backfill. It prints only aggregate counts/transitions; the internal UUID high-water mark is never printed, and ticket identifiers or source text are not exposed. `run-all` acquires the shared ticket-writer advisory lock before calculating the preview, holds it while awaiting one confirmation and through all batches, then updates only actionable rows whose bucket or bucket-rule version changes. It scans up to the captured high-water mark, leaves later inserts for normal NOSSA processing, increments ticket version and `sync_revision`, and lets the existing rollup trigger maintain aggregates. Per-batch transactions are bounded; default size is 1,000 and maximum is 2,500. Each changed batch gets a mode-0600 journal in a mode-0700 directory.

The same script has a separate TOP OLO cohort. It is limited to rows currently `unknown` where source is `CUSTOMER`, type 1 is `TOP OLO`, and the shared category resolver returns `TECHNICAL` (including its approved Symptom fallback). Channel is not a condition. Higher-precedence outcomes are skipped. Preview and apply this cohort with `--cohort=top-olo`; the default remains the existing channel-28 cohort. Preview separates `unknown -> kpi_customer` transitions by lifecycle so Open and Closed impact is visible before confirmation. The TOP OLO apply sets the bucket-rule component to v8, updates in bounded batches, increments ticket version/revision, and writes the same private rollback journal. It does not change lifecycle, status, timestamps, source payload, or ticket type. The apply command requires an interactive confirmation after showing the aggregate preview.

The `all-unknown` cohort scans every ticket currently in bucket `unknown` and applies the shared deterministic classifier. It does not infer missing source, category, or ticket-type facts. Preview reports total candidates, classifiable rows by lifecycle/target bucket, and rows that remain unknown. Apply uses the rule version selected by the shared classifier (v5/v6/v7/v8), rather than stamping all tickets with one version. It acquires the shared advisory writer lock for each bounded transaction only, so NOSSA/ticket writes can proceed between batches. If a batch cannot acquire the lock within three seconds, the run stops; rerun preview and apply to continue with the remaining unknown rows. A partial run is safe to rerun because applied rows no longer match the unknown predicate. The same private journal and optimistic version checks support rollback. For staged rollout, use `all-unknown-open` and then `all-unknown-closed`; each preview/apply is independently bounded by lifecycle.

Set `NOSSA_BUCKET_BACKFILL_DATABASE_URL` to an administrative maintenance connection over the local PostgreSQL Unix socket on the database host. The target must be `dompis_v3` or a named disposable `dompis_v3_test_*` database; the script rejects TCP connections and other database names. Do not use the runtime API role. For production, compile the script on the app CT with Bun, transfer the binary through the Proxmox host as for the workzone backfill, and execute it on the DB CT where Bun is unavailable. Use a verified backup, a maintenance window, and a reviewed preview before confirmation; the writer lock temporarily blocks NOSSA writes and ticket actions that share that lock.

```bash
bun --no-env-file scripts/backfill-operational-buckets.ts preview
bun --no-env-file scripts/backfill-operational-buckets.ts preview --cohort=top-olo
bun --no-env-file scripts/backfill-operational-buckets.ts preview --cohort=all-unknown
bun --no-env-file scripts/backfill-operational-buckets.ts preview --cohort=all-unknown-open
bun --no-env-file scripts/backfill-operational-buckets.ts preview --cohort=all-unknown-closed
bun --no-env-file scripts/backfill-operational-buckets.ts run-all --limit=1000
bun --no-env-file scripts/backfill-operational-buckets.ts run-all --cohort=top-olo --limit=500
bun --no-env-file scripts/backfill-operational-buckets.ts run-all --cohort=all-unknown --limit=250
bun --no-env-file scripts/backfill-operational-buckets.ts run-all --cohort=all-unknown-open --limit=250
bun --no-env-file scripts/backfill-operational-buckets.ts run-all --cohort=all-unknown-closed --limit=250
bun --no-env-file scripts/backfill-operational-buckets.ts rollback --journal-directory=/var/lib/postgresql/.dompis-bucket-backfill-XXXXXX
```

Rollback processes journal batches in reverse order and restores the previous bucket/rule-version values only when each ticket still has the exact post-apply version and values. It increments ticket version/revision and sends the normal change notification; it does not rewind timestamps or erase later updates. Any conflict stops that journal and requires review. A process interruption leaves already committed batches in the private journal directory; rerun `preview` before considering another apply. The target is intentionally narrow: this script does not reclassify the remaining `unknown` historical population or apply unrelated bucket corrections.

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

### Local reconciliation after the fast polls

The worker rotates background tasks under the shared quota described in the priority section below. The weekly cursor pins a seven-day interval and now starts with slices up to one day (legacy one-hour cursors upgrade once); a full page halves the range, while sparse successful slices grow back toward one day. A dense one-second window is reported as unresolved when it exceeds the background page budget. Transport, invalid-sequence, and unresolved-page failures retain their position with backoff. If a bounded window reaches its observed end but contains rejected rows, valid observations are already written and rejected rows are quarantined; the cursor logs the partial window and continues so one malformed source row cannot block later windows or the other resource. The rolling seven-day cycle revisits that window on its next pass. Neither advancing this review cursor nor an observed end proves provider coverage; the durable coverage checkpoint remains unchanged. A continuously saturated second can delay later weekly slices.

The incident cursor walks locally open tickets by incident key where Status_Date is older than seven days or missing and the key meets the bridge lookup contract. It restarts from the beginning after each pass. The first endpoint is /nossa. On a validated miss the worker tries /nossa-closed. Valid observations use their Status on either endpoint. Missing incidents and failed attempts come around again on the next pass. A GAMAS response can update children while the parent remains unconfirmed.

The provisioning script seeds two rows in sync_checkpoints and grants the worker access through the restricted nossa_review_positions view. The worker saves its position after ticket writes. A restart between those steps replays the work. Neither cursor establishes covered_until.

## DASE research lane

[Discovery](synchronization/Sync-Discovery-Report.md), [measured baseline](synchronization/Sync-Benchmark-Report.md), and the [candidate design and gates](synchronization/Sync-Implementation-Plan.md) distinguish current behavior from proposed changes. Continue using ADR-068 for the current runtime. The DASE conflict policy is evaluated in shadow before any approved change to canonical writes.

## Superadmin exact-incident batches
An exact-incident batch is manual reconciliation, not a window scan or data import. The API atomically enqueues at most 200 normalized unique IDs. The existing worker prioritizes due open/closed polls, then at most one manual incident per scheduler turn, then historical review. Manual lookups use the shared request gate and can pause globally with scheduled sync. The worker checks NOSSA then NOSSA-closed on validated misses and applies observations through the canonical writer. A validated miss does not mutate a ticket. Batch state and item leases are durable; stale leases permit safe replay and the writer's incident identity/upsert semantics make replay idempotent. Item results expire 24 hours after batch completion; queued work expires 24 hours after creation. Exact sync runs remain `partial`, do not claim coverage and never advance checkpoints.

Superadmin can inspect an aggregate live queue summary and their own active batch list. The aggregate contains counts only; incident IDs remain creator-scoped. Queue cancellation marks a batch `cancelling`, prevents new claims, and lets an already-running provider request settle. The worker then marks remaining queued items `cancelled` and closes the batch. Cancellation does not interrupt an HTTP call already sent upstream and does not roll back an observation that completed before the cancellation was observed. Migration 0041 adds the cancellation states and counters; it must be applied before deploying this behavior.

Kontrol **Fokus tarik incident** menyimpan waktu berakhir di `sync_control` (15, 30, 60 atau 120 menit). Saat aktif, worker mengutamakan antrean manual pada giliran background yang tersedia dan menaikkan batas bersama pekerjaan background dari 8 menjadi 10 request per menit. Polling Open dan Closed yang jatuh tempo selalu mendapat giliran pertama. Polling terlambat atau tidak sehat, auth pause, cooldown dan gangguan gate menahan request background. Jika tidak ada item manual yang siap, rotasi pekerjaan background tetap berjalan. Superadmin global dapat menghentikan mode ini. Waktu berakhir tersimpan lintas restart.

### Pengukuran dan percepatan discovery open

Worker membaca NOSSA_DISCOVERY_MODE saat startup. Nilai bawaan off. Mode shadow dan canary menambah maksimal satu GET halaman teratas /nossa (limit 100, offset 0, tanpa filter tanggal dan tanpa retry) sebelum setiap scheduled open poll. Request tetap melewati durable gate termasuk cooldown bersama. Shadow memproyeksikan di memori. Canary menunggu commit writer dan quarantine yang sama sebelum mengambil window reguler. Perubahan berikutnya mengikuti ADR-068/079. Kegagalan HTTP atau urutan halaman discovery tercatat tersendiri dan scheduler tetap mencoba scan reguler sesuai gate. Kesalahan transaksi menghentikan run dan tercatat sebagai kegagalan.

Log nossa_sync_run_finished memuat first_page_to_commit_ms untuk waktu sejak penerimaan halaman reguler pertama hingga commit batch reguler pertama. Nilai null berarti tahap itu tidak teramati. discovery.fetchToCommitMs mengukur tahap yang sama untuk halaman teratas pada canary. committed menghitung observasi yang diserahkan ke writer dan transaksi berhasil, termasuk unchanged. outsideScan menghitung incident valid pada head yang tidak lolos proyeksi pada scan reguler run yang sama. Saat scan parsial, angka ini juga dapat mencerminkan batas pagination. pages_fetched mencakup halaman discovery yang berhasil diterima. Status cakupan hanya berasal dari scanner reguler.

Aktifkan shadow dahulu pada worker dengan migrasi dan gate deployment yang sudah terpenuhi. Bandingkan distribusi waktu, volume sampel, outsideScan, request dan dampak pada jadwal closed. Setelah target p95 dan anggaran disetujui, gunakan canary pada worker terbatas. Rollback dengan mengembalikan mode ke off dan restart worker, lalu rekonsiliasi interval canary bila diperlukan.

`discovery.inserted` menghitung tiket baru yang benar-benar diinsert oleh writer dari halaman discovery. `discovery.fetchToFirstInsertMs` mengukur waktu dari respons halaman discovery diterima hingga batch pertama yang memuat insert berhasil commit. Nilainya null bila halaman itu tidak menghasilkan insert. Kedua field tersimpan di `sync_runs.discovery_summary` dan log `nossa_sync_run_finished`. Ringkasan dari versi lama belum mempunyai kedua field ini.

Gunakan query berikut setelah merilis worker untuk membaca pengukuran terbaru. `run_inserted` adalah total insert dari seluruh run, sedangkan `discovery_inserted` berasal dari halaman discovery.

```sql
WITH recent AS (
    SELECT started_at, inserted, error_code,
           CASE WHEN jsonb_typeof(discovery_summary) = 'string'
                THEN (discovery_summary #>> '{}')::jsonb
                ELSE discovery_summary
           END AS discovery
    FROM public.sync_runs
    WHERE origin = 'scheduled_poll' AND stream = 'open'
      AND finished_at IS NOT NULL
    ORDER BY started_at DESC
    LIMIT 20
)
SELECT started_at, error_code, inserted AS run_inserted,
       discovery->>'failure' AS discovery_failure,
       (discovery->>'inserted')::int AS discovery_inserted,
       (discovery->>'fetchToFirstInsertMs')::int AS fetch_to_first_insert_ms
FROM recent
WHERE discovery->>'mode' = 'canary'
ORDER BY started_at DESC;
```

Latensi ini dimulai setelah worker menerima respons dan belum mencakup jeda polling, respons upstream, atau waktu sampai tiket tampil di UI. Untuk menilai peningkatan latensi tiket baru, bandingkan pengamatan pada sampel yang memuat insert dengan baseline yang mengukur tahap yang sama.

## Mengukur dampak perubahan jadwal

Bandingkan periode dengan beban serupa sebelum dan sesudah deploy. Untuk journal worker, gunakan event `nossa_sync_run_finished` dan kolom `database_write_ms` untuk waktu penulisan. Query berikut menunjukkan jarak antar-start open, durasi dan jumlah request, serta lebar jendela closed untuk membedakan polling rutin dari rekonsiliasi.

```sql
SELECT started_at, stream, error_code,
       round(extract(epoch FROM started_at - lag(started_at) OVER (
           PARTITION BY stream ORDER BY started_at, id
       )), 1) AS start_gap_s,
       round(extract(epoch FROM finished_at - started_at), 1) AS run_s,
       extract(epoch FROM window_to - window_from) / 60 AS window_minutes,
       upstream_attempts, inserted, updated, unchanged
FROM public.sync_runs
WHERE origin = 'scheduled_poll'
  AND stream IN ('open', 'closed')
  AND started_at >= now() - interval '1 hour'
ORDER BY started_at DESC;
```

Di Ticket Management, commit perubahan memicu event SSE. Daftar, detail yang sedang dibuka, dan status sync diperbarui bersamaan melalui API sesuai scope akun. Waktu tampil tetap bergantung pada koneksi SSE dan waktu respons query.

Rancangan dan perilaku implementasi untuk memantau tiket sampai status sumber CLOSED, memulihkan gap, serta melihat throughput rekonsiliasi tersimpan di [Rekonsiliasi dan backfill](synchronization/Sync-Reconciliation.md#rancangan-20-desember-2026--pantau-tiket-sampai-status-closed).

## Prioritas request dan kuota NOSSA

NOSSA membatasi 50 request per menit per API key. Worker DOMPIS memakai nilai
`sync_control.requests_per_minute` dengan batas efektif 40. Deploy mempertahankan
setelan yang lebih rendah. Angka 40 menyisakan 10 request untuk variasi jendela
kuota, dan pemakaian API key yang sama di luar DOMPIS perlu diperhitungkan terpisah.

Polling Open dan Closed yang sudah jatuh tempo dikerjakan lebih dahulu. Rekonsiliasi,
recovery, review mingguan, inventory, dan batch incident berbagi batas latar 8
request per menit dalam mode biasa dan 10 saat Mode Fokus aktif. Jeda 7,5 atau 6 detik
dihitung dari awal request setelah gate memberi slot. Saat Fokus berakhir, request
background menunggu hingga memenuhi kembali batas 8 dalam satu menit berjalan.
Setiap giliran memproses satu halaman atau lookup. Worker menahan pekerjaan
latar hingga kedua stream polling kembali sehat setelah gangguan. Polling yang
terlambat juga memicu jeda minimal satu menit. Jika gate belum siap, request latar
ditunda. Deadline request latar menyisakan waktu untuk giliran polling berikutnya.
Batch incident menyimpan hasil Open yang kosong sebelum mengantrekan pemeriksaan Closed.
Respons GAMAS yang masih memiliki halaman lanjutan ditandai hasil parsial.
Observasi valid dari halaman pertama tetap diproses, dan batch tersebut tidak mengklaim hasil lengkap atau tiket tidak ditemukan.
Timeout, kegagalan validasi, dan penundaan mempertahankan kebutuhan verifikasi.

HTTP 429 menghentikan run tersebut. Gate menyimpan `Retry-After` di PostgreSQL,
atau 60 detik jika provider tidak memberi durasi yang dapat dipakai. Gate menyimpan
jeda 401 seperti sebelumnya. Timeout fisik beruntun di polling memicu circuit breaker.
Kegagalan jaringan lookup latar ditangani di jalur latar sendiri.

Setelah deploy, amati p95 jarak polling, request latar, 429, network error,
dan perubahan jumlah tiket jatuh tempo. Ukur ETA dari jumlah tiket yang benar-benar
terverifikasi per jam. Delapan request per menit adalah batas atas, dan satu tiket
dapat memerlukan dua endpoint. Pastikan satu proses NOSSA Scheduler per database
dan koordinasikan seluruh konsumen API key. Jika perlu rollback, jeda polling,
hentikan worker, kembalikan versi sebelumnya, lalu lanjutkan polling dan verifikasi
angka sebelum mengaktifkan rekonsiliasi.

## Pemeriksaan status historis tiket Customer

Superadmin global dengan `sync.manage` menggunakan Admin → Sinkronisasi → **Periksa tiket lama**. Pilih bulan laporan yang sudah berakhir dalam WIB, mulai Januari 2026. Worker mengumpulkan tiket lokal Customer dengan lifecycle open memakai cursor `(reported_at, id)`. Satu pekerjaan dapat aktif atau dijeda pada satu waktu. Mulai dan lanjutkan meminta konfirmasi password, dan setiap perubahan kontrol dicatat dalam audit.

Worker membaca `/nossa` dan `/nossa-closed` per bulan **Status_Date**, berurutan sejak awal bulan laporan terawal sampai cutoff yang ditetapkan saat pekerjaan dibuat. Setiap halaman mencocokkan incident dengan ID kandidat lokal. Writer kanonis menjaga versi status di dalam transaksi yang juga menyimpan hasil dan checkpoint. Tiket tanpa observasi tetap memakai status lokal. Status selesai di panel berarti akhir pemindaian menurut respons yang diterima, dengan batas paginasi provider yang tetap berlaku. Jendela yang melampaui offset, mengulang incident, atau berubah urutan dapat dipecah. Subrentang yang tak bisa ditangani dicatat sebagai perlu diperiksa.

Scheduler mendahulukan polling Open/Closed. Pemindaian historis mendapat satu giliran dalam rotasi pekerjaan latar dan maksimal satu request sumber per menit, memakai gate yang sama dan sisa waktu sebelum polling berikutnya. Bila tidak ada slot sehat, progres menunggu. Pause menghentikan penerapan halaman yang klaimnya dibatalkan. Setelah worker restart, klaim kedaluwarsa dapat diambil ulang dari checkpoint terakhir.

Terapkan migrasi `0040_nossa_historical_scan.sql` sebelum memperbarui proses API dan worker. Fitur menunggu tindakan **Mulai pemeriksaan** dari admin. Jalankan pilot satu bulan dengan anggaran provider yang disetujui dan bandingkan p95 jarak polling per stream serta 429 sebelum memperluas pekerjaan. Untuk menghentikan pilot, gunakan **Jeda pemeriksaan** agar posisi dapat dilanjutkan. Aktivitas historis tercatat dengan origin `historical_review`.
