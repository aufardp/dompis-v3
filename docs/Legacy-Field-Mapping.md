# Legacy Field Mapping — MySQL ticket → PostgreSQL v1.3

Sumber awal: `prisma.zip` → `prisma/schema.prisma`, model `ticket`, 84 scalar fields (relation navigation excluded). Read-only `information_schema` audit pada MySQL lokal `dompis_db` (2026-11-27) mengonfirmasi tepat 84 kolom dengan nama yang sama, `incident` unique, dan `operational_bucket`/`kpi_seg` sebagai STORED GENERATED. Enam tipe berbeda dari Prisma dicatat di `Phase-0A-Discovery.md`; metadata ini bukan validasi nilai, collation/semantics, source snapshot, atau bukti bahwa data berasal dari production. Owner requires historical ticket values retained without automatic expiry; each row below remains a proposed source transform/disposition until actual source contract and access controls are validated.

### Disposition interpretation for the initial v3 scope (owner-approved history retention; access remains restricted)

- A `tickets.*` target means a typed-column candidate only when the source meaning/transform has been verified and the field supports a PRD menu or a required integrity rule. Preserve every original source value in historical archive/provenance so typed conversion does not erase the source representation.
- Rows marked `Archive; optional approved typed/detail mapping` or `Archive; approved typed field/rule if required` mean **archive-only in the initial v3 scope**. They are not simultaneous archive-and-column instructions. Promote one later only if a concrete PRD field is missing, source equivalence is verified, and an ADR records tests and migration/reclassification impact.
- `Restricted offline backup / approved archive only` means no v3 hot column or application archive reader in the initial release. The owner requires historical ticket data to remain stored as history without automatic expiry; sensitive values therefore remain in restricted historical archive, but must not enter ordinary UI/API/export or fixtures/logs. Any future interactive reader requires an explicit scope change, field allowlist, capability, and audit review.
- No source field is marked `exclude` by this draft. The owner requires historical ticket data to remain preserved, including legacy-only fields and sensitive values. Invalid/colliding rows must remain in quarantine/archive with a reason rather than being silently discarded. Field eligibility and transforms still require validation; this draft does not authorize a live copy.

## 1. Complete scalar inventory

| Legacy column | Prisma type (live MySQL drift in parentheses where verified) | Nullable | Target/disposition | Rule |
|---|---|---|---|---|
| `id_ticket` | Int | no | ticket_legacy_archive.legacy_ticket_id | Old ID retained as bigint mapping; UUID generated once per canonical incident. |
| `incident` | VarChar(100) | no | tickets.incident | Uppercase/trim only after profiling collision; no truncation; invalid or conflicting values quarantine. |
| `summary` | Text | yes | tickets.summary | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `reported_date` | VarChar(100) | yes | tickets.reported_at | Preserve the text and use verified format-specific normalization. For legacy ISO without offset, interpret as WIB before converting to UTC. With an explicit offset, respect the offset. Verify against the stored companion at second precision. |
| `reported_date_dt` | Prisma Timestamp(0); MySQL DATETIME | yes | tickets.reported_at | Timezone-naive MySQL storage. Snapshot evidence supports UTC semantics for both ISO and slash report-date formats below. Preserve both source representations. Unverified formats and conflicts require an explicit disposition. |
| `operational_bucket` | VarChar(20) | yes | tickets.operational_bucket | Recompute using owner-approved shared v3 classifier ADR-057 from verified inputs, including `source_vlookup` output; archive the original generated/legacy value. Missing/unsupported facts remain `unknown`; compare the full snapshot delta before reporting or reclassification. |
| `kpi_seg` | VarChar(10) | yes | tickets.kpi_seg | Derive from the owner-approved v3 segment rule, not from a legacy default; archive the original generated/legacy value. Validate vocabulary and source fact mapping, and reconcile the full snapshot delta. |
| `owner_group` | VarChar(50) | yes | tickets.owner_group | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `customer_segment` | VarChar(100) | yes | tickets.customer_segment | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `service_type` | VarChar(50) | yes | tickets.service_type | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `witel` | VarChar(100) | yes | tickets.source_witel | Preserve as observed; region inferred only from approved master mapping. |
| `workzone` | VarChar(100) | yes | tickets.source_workzone + workzone_id | Approved witel/branch/region mapping; ambiguous stays unmapped, deny normal scope. |
| `status` | VarChar(100) | yes | tickets.status + lifecycle | Preserve text; signed-off lifecycle mapping; null -> UNKNOWN with quality flag; no terminal inference from endpoint. |
| `status_date` | VarChar(100) | yes | tickets.status_at | Parse/validate exact semantics and timezone; retain original in archive. Do not infer closure or SLA from unrelated dates. |
| `ticket_id_gamas` | VarChar(100) | yes | tickets.gamas_incident | Verify parent incident semantics; not the child primary key. |
| `contact_phone` | VarChar(50) | yes | Restricted historical archive | Preserve without automatic expiry per owner decision; no archive reader UI/API/export in initial release. |
| `contact_name` | VarChar(100) | yes | Restricted historical archive | Preserve without automatic expiry per owner decision; no archive reader UI/API/export in initial release. |
| `booking_date` | VarChar(100) | yes | tickets.booking_at | Parse/validate exact semantics and timezone; retain original in archive. Do not infer closure or SLA from unrelated dates. |
| `source_ticket` | VarChar(100) | yes | tickets.source_ticket | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `channel` | VarChar(20) | yes | tickets.channel | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `customer_type` | VarChar(100) | yes | tickets.customer_type | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `customer_name` | VarChar(100) | yes | Restricted historical archive | Preserve without automatic expiry per owner decision; no archive reader UI/API/export in initial release. |
| `service_no` | VarChar(100) | yes | tickets.service_no | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `incident_domain` | VarChar(100) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `symptom` | Text | yes | tickets.symptom | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `solution` | Text | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `description_actual_solution` | Text | yes | tickets.actual_solution (candidate) | Verify equivalence with NOSSA Actual_Solution; otherwise archive-only; never silently conflate with solution. |
| `device_name` | VarChar(100) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `worklog_summary` | VarChar(100) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `classification_flag` | Prisma VarChar(20); MySQL VARCHAR(50) | yes | tickets.classification_flag | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `realm` | VarChar(100) | yes | tickets.realm | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `tsc_result` | VarChar(100) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `scc_result` | VarChar(100) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `sn_ont` | VarChar(30) | yes | Restricted historical archive | Preserve without automatic expiry per owner decision; no archive reader UI/API/export in initial release. |
| `tipe_ont` | VarChar(20) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `rk_information` | VarChar(100) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `classification_path` | VarChar(100) | yes | tickets.classification_path | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `lapul` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `gaul` | VarChar(10) | yes | Archive-only for initial v3 | GAUL/recurring is deferred by owner for the initial release. Preserve the original string without numeric conversion; do not expose or calculate it in current menus. |
| `onu_rx` | Prisma VarChar(20); MySQL VARCHAR(50) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `pending_reason` | VarChar(255) | yes | tickets.pending_reason | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `guarantee_status` | VarChar(50) | yes | tickets.guarantee_status | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `status_update` | VarChar(50) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `jenis_tiket_1` | VarChar(50) | yes | tickets.jenis_tiket_1 | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `jenis_tiket_2` | VarChar(50) | yes | tickets.jenis_tiket_2 | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `alamat` | Text | yes | Restricted historical archive | Preserve without automatic expiry per owner decision; no archive reader UI/API/export in initial release. |
| `flagging_manja` | VarChar(10) | yes | tickets.flagging_manja | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `flagging_datin` | VarChar(10) | yes | tickets.flagging_datin | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `hours` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `durasi_ticket` | VarChar(20) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `jam_expired` | VarChar(20) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `manja_expired` | VarChar(20) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_manja` | Prisma VarChar(10); MySQL VARCHAR(100) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_ttr_12_gold` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_ttr_3_diamond` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_ttr_24_reguler` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_ttr_6_platinum` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_ttr_datin_k1` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_ttr_datin_k2` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_ttr_datin_k3` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_ttr_indibiz_4_jam` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `status_ttr_reseller_6_jam` | VarChar(10) | yes | Archive as historical source value | Keep the legacy value unchanged for history; former Reseller classification is INDIBIZ in v3. Do not expose a separate Reseller type or reuse this flag as a new TTR rule. |
| `status_ttr_wifi_id` | VarChar(10) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `pending_dompis` | VarChar(255) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `sqm_update_reason` | VarChar(300) | yes | tickets.sqm_update_reason | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `description_solution_dompis` | VarChar(255) | yes | Archive-only for initial release | Historical local or derived value without an approved initial menu output or predicate. Preserve it unchanged in the encrypted archive; do not recompute or default it. |
| `rca` | VarChar(100) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `sub_rca` | VarChar(100) | yes | Archive-only for initial release | No field in the approved initial menu output or persisted domain predicate needs this source value as a typed ticket column. Preserve the exact source value in the encrypted archive; reconsider promotion only with an explicit product requirement. |
| `teknisi_user_id` | Int | yes | Restricted historical archive | Preserve as historical attribution without automatic expiry; do not restore technician assignment workflow or expose through general DTOs. |
| `needs_validation` | Boolean | no | tickets.needs_validation | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `validation_reason` | VarChar(64) | yes | tickets.validation_reason | Preserve validated meaning; local values keep provenance and archive; never let absent upstream keys clear them. Review reporting use and authority. |
| `validation_flagged_at` | Prisma Timestamp(0); MySQL DATETIME(6) | yes | Archive; approved typed field/rule if required | Historical local/derived facts; preserve as recorded. Preserve microseconds and timezone-naive source representation; audit KPI/report predicate dependencies before production. |
| `closed_at` | Timestamp(0) | yes | tickets.closed_at | Parse/validate exact semantics and timezone; retain original in archive. Do not infer closure or SLA from unrelated dates. |
| `resolve_date` | Timestamp(0) | yes | tickets.resolved_at | Parse/validate exact semantics and timezone; retain original in archive. Do not infer closure or SLA from unrelated dates. |
| `technician` | VarChar(255) | yes | Restricted historical archive | Preserve as historical attribution without automatic expiry; do not restore technician assignment workflow or expose through general DTOs. |
| `ttr_comply_status` | VarChar(20) | yes | tickets.ttr_comply_status | Normalize only approved values; else NULL; preserve original in archive. No recomputation before KPI approval. |
| `ttr_deadline_at` | Prisma Timestamp(0); MySQL DATETIME | yes | tickets.ttr_deadline_at | Parse/validate exact semantics without assuming timezone; retain original in archive. Do not infer closure or SLA from unrelated dates. |
| `is_manual` | Boolean | no | Archive; explicit manual eligibility review | Manual provenance/notes not upstream facts; retain eligible incident with legacy origin; exclude only with signed reason. Restrict free text. |
| `manual_category` | VarChar(50) | yes | Archive; explicit manual eligibility review | Manual provenance/notes not upstream facts; retain eligible incident with legacy origin; exclude only with signed reason. Restrict free text. |
| `manual_notes` | Text | yes | Archive; explicit manual eligibility review | Manual provenance/notes not upstream facts; retain eligible incident with legacy origin; exclude only with signed reason. Restrict free text. |
| `manual_created_by` | Int | yes | Restricted historical archive | Preserve as historical attribution without automatic expiry; no archive reader UI/API/export in initial release. |
| `sync_date` | Date | yes | Archive metadata | Local legacy sync metadata only; not upstream version, not new live checkpoint. |
| `synced_at` | Timestamp(0) | yes | Archive metadata | Local legacy sync metadata only; not upstream version, not new live checkpoint. |
| `import_batch` | VarChar(50) | yes | Archive metadata | Local legacy sync metadata only; not upstream version, not new live checkpoint. |

## 2. Data rules
- Preserve every original scalar ticket value, including sensitive, local/manual and generated fields, in historical archive/provenance; never silently omit or expire it. Typed ticket columns are additional queryable representations only after transforms are validated. Keep backups encrypted and access-controlled as disaster-recovery copies; backup lifecycle must not trigger automatic deletion of ticket history. Never copy relational arrays as columns.
- `reported_date_dt` is a parallel backfilled DATETIME companion in the deployed local metadata and source comments. It carries no timezone by type. The snapshot comparisons below verify UTC for all nonempty report-date rows in the registered snapshot. Other source timestamps and future formats require their own evidence. Preserve fractional precision where supported; reject invalid/zero dates, record nulls and conflicts.
- `operational_bucket` and `kpi_seg` are confirmed STORED GENERATED in deployed local metadata; read them for the immutable source baseline, never write back to legacy. The owner approved the v3 operational bucket rules and precedence in ADR-057; derive v3 membership with the shared versioned classifier from verified source facts, retain the original legacy generated values in the archive, and reconcile the exact snapshot delta before publishing. Do not let legacy NULL `operational_bucket` silently violate v3 NOT NULL or force a guessed category; use the approved classifier and explicit `unknown` when required facts do not match. `status_update` is local workflow, not canonical lifecycle.
- Archive-only does not mean safe to omit from reporting. For each retained menu trace field usage in legacy SQL/JS, decide typed promotion vs derived rule or intentional retirement; add schema migration before implementation if required. `status_update`, `pending_dompis`, `sqm_update_reason`, local flags and historical SLA statuses are priority gates. No per-ticket JSONB filtering in hot reports without measured/approved design.
- New fields absent in legacy (source_segment, service_id, classification_id, source_updated_at, source raw TTR etc.) NULL unless equivalent source evidence approved. Set origin=legacy, migrated_at, source_endpoint/hash/first_source_seen_at NULL, rule_version explicit e.g. legacy-import-v1, version=1, quality_flags as applicable. UUID is stable across replay. `created_at/updated_at` local commit times not original reported date.
- Verify status/closed date consistency. If lifecycle=open but old closed_at populated, preserve old closure in archive; do not discard or clear before documented reconciliation. If ambiguity persists use unknown/quarantine rather than violating constraint.
- Long legacy IDs up to 100 characters allowed only if canonical format valid; upstream exact lookup restricted to 32. Manual record eligibility separate, cannot pretend it is live.
- If actual schema adds columns, extend this matrix; dry-run fails closed for unknown columns until disposition reviewed.

## 3. Implemented transform coverage — Phase 0C code inventory (2026-11-30)

This section distinguishes an archive serializer from a ticket importer. The existence of an archive field definition does not mean that the source has been transformed into a canonical v3 ticket.

| Code path | Implemented source inputs / outputs | Evidence boundary |
|---|---|---|
| `legacyTicketArchiveFields` + `encodeLegacyTicketArchive` | Enumerates all 84 MySQL scalar fields in the documented order; preserves explicit null, text/integer values, and source date representations accepted by the field-kind validator; returns an ordered-value SHA-256 checksum for the in-memory serialization step. | Verifies shape and lossless serialization for previously sampled rows. The plain serializer must not be persisted directly. It does not derive operational columns, decide ticket eligibility, or prove a complete import. |
| `encryptLegacyTicketArchive` / `decryptLegacyTicketArchive` | Encrypts/decrypts the complete 84-field object as an AES-256-GCM envelope; binds ciphertext to migration `run_id` and old ticket ID; stores a keyed HMAC for deterministic replay comparison. Key bytes are caller-supplied and are not loaded by API/worker code. | Synthetic crypto primitive only. Key provider, operator recovery tool, key backup/rotation and isolated PostgreSQL restore drill are still required. No archive rows or keys were written to the local DB/Keychain. |
| `createLegacyWorkzoneIdByNormalizedName` / `normalizeLegacyWorkzoneName` | Builds a direct normalized legacy Service Area name → target Workzone UUID map using trim+uppercase; rejects blank and duplicate keys without logging source names. | Backed by the audited global unique-name profile (393/393); 74 unmatched ticket keys remain unmapped. Does not use parent inference, aliases, or fuzzy matching. |
| `transformLegacyTicketCore` | Canonical incident; raw status plus owner-approved lifecycle/unknown flag; reported timestamp from the separately verified UTC `reported_date_dt` companion; raw UTC `resolve_date` and `closed_at` values; exact normalized Workzone lookup; quality flags for invalid/missing/out-of-order values. | Function requires a Workzone map. It does not query MySQL/PostgreSQL, resolve source timezone, or write a ticket/archive row. |
| Ticket legacy importer | **Not implemented.** No repository ETL path currently composes the 84-field archive encoder with the core transform, classifies tickets from `source_vlookup`, maps other approved typed fields, or advances a real migration checkpoint. | Do not treat synthetic core/encoder probes or the 1,087-row serializer sample as ticket migration or full-field transform acceptance. |

The core transform currently emits nine fields: `incident`, `status`, `lifecycle`, `reported_at`, `resolved_at`, `closed_at`, `source_workzone`, `workzone_id`, and `quality_flags`. `reported_at` uses the UTC companion only when the original report text is nonblank; a missing/invalid companion becomes NULL plus a quality flag. A valid historical `closed_at` is retained independently from lifecycle, including on an open/reopened row; the row receives `open_with_legacy_closed_at` for review. The schema no longer rejects this combination. Unknown lifecycle values are preserved in `status` and map to lifecycle `unknown`. Workzone is exact-match only; no fuzzy or parent inference is performed. The archive JSONB contract is now a ciphertext envelope; the migration writer must encrypt the serializer output before INSERT and use only a keyed row hash for replay checks.

The remaining draft typed-target mappings are not covered by an importer. In particular, bucket/KPI values, `jenis_tiket_1/2`, customer/service attributes, booking semantics, TTR/SLA derivations, local annotations, and the classification snapshot still need their field-level source, null/invalid, precedence, and version rules validated. Keep the 84-field source archive authoritative for preserving historical scalar values while those projections are reviewed. No historical ticket row has been migrated by this code inventory.

## 4. Snapshot value profile (2026-11-28)

The registered encrypted snapshot was restored to isolated MySQL 8.0.46. A SELECT-only reader returned the following aggregate evidence from 1,108,814 ticket rows.

| Check | Observed | Validation impact |
|---|---:|---|
| `reported_date` null / empty | 0 / 39 | Preserve the original empty text. Test the disposition before promoting a date to the canonical table. |
| `reported_date_dt` null / zero date | 39 / 0 | Row-level predicates confirmed that all 39 matched the same empty text rows. Preserve both original values. |
| Blank or null Workzone | 47 | Preserve source values and leave the ticket unmapped. |
| Incident differs after uppercase and trim | 28 | Preserve the original and test stable key accounting on import. |
| `operational_bucket` null | 264,121 | Legacy generated field is nullable while v3 uses an approved non-null classified bucket. Derive using ADR-057 rules; missing/unmatched facts map to `unknown`. Reconcile the full snapshot delta before publishing or reclassifying. |
| `kpi_seg` null | 0 | Source baseline is non-null, but the v3 mapping/vocabulary still needs full snapshot reconciliation. |

These checks cover specific field risks. They leave length, encoding, precision, source timestamp equivalence, restricted archive representation and the remaining scalar transforms for the full validation.

### Legacy report-date comparison

The legacy backfill and projection use a parser that treats offsetless report-date inputs as WIB and explicit offsets as authoritative. A second comparison on the restored snapshot used typed MySQL DATETIME conversion and `TIMESTAMPDIFF`, with the connection timezone fixed to UTC. All comparisons were to second precision because the companion column lacks fractional precision.

| `reported_date` format | Rows | UTC conversion matches companion |
|---|---:|---:|
| ISO, no offset, interpreted as WIB | 964,158 | 964,158 |
| ISO, explicit numeric offset | 62,065 | 62,065 |
| ISO, explicit Z | 3,224 | 3,224 |
| Empty with NULL companion | 39 | The same rows were empty in both representations. |
| Slash date | 79,328 | 79,328 under the observed legacy WIB parser. |

The slash-date comparison adjusted the stored UTC companion to the WIB wall clock and rebuilt a comparable string from source components. All 79,328 rows matched. In 32,274 cases both leading components were at most 12. The verified legacy behavior was day-first for ambiguous input and used the second component as the day when it exceeded 12 and the first component was a valid month. The raw slash text carried nonzero seconds in 30,814 rows. The legacy parser normalized slash dates to minute precision. Keep the raw text unchanged in the archive. For historical parity, the candidate canonical transform uses the verified UTC companion at its stored precision. It does not reconstruct seconds or apply this legacy slash rule to incoming NOSSA timestamps.

For an otherwise eligible ticket with empty report text and a NULL companion, leave `tickets.reported_at` NULL and record a data-quality reason. Keep the empty string and explicit NULL in the archive. Creating a ticket and including it in a date-bounded report are separate acceptance checks.

The SQL probe first attempted string equality after timezone conversion. A typed comparison supersedes that preliminary result. For slash input, the original typed conversion probe exited without a result. The calendar-component comparison supersedes that unsuccessful probe. This evidence is for the restored MySQL dataset and the legacy report-date pair only. The formal NOSSA booking-timezone specification remains undocumented; for v3 compatibility, ADR-066 adopts the verified v2 parser behavior for offsetless `C_BOOKING_DATE` (WIB) and requires explicit offsets to be honored.

### Timestamp lineage from the legacy implementation

- The legacy projection stores `status_date` and `booking_date` as input text. Treat each field as a separate source format. The companion proof for `reported_date_dt` does not establish their timezone.
- Legacy `resolve_date` comes from `C_RESOLVE_DATE` after parsing. Its parser respects explicit offsets and interprets offsetless external resolve text as WIB. Archive the MySQL TIMESTAMP read in UTC. Keep it distinct from the local close time used for hourly reporting.
- Legacy `closed_at` can be stamped when the projection observes a close, preserved from earlier local state, cleared by a legacy reopen path, or filled from `resolve_date` by the resolve-to-close path. Preserve the historical values with provenance and do not substitute either timestamp for the other during import. Source status was also rewritten by that legacy path, so its output provides no independent NOSSA event sequence.
- Legacy `ttr_deadline_at` and `ttr_comply_status` are derived together from the prior TTR rules. Preserve both as historical values. Their presence alone does not authorize publishing a v3 compliance result or using either as a live countdown input.

### Other historical timestamps and lifecycle

A reader with SELECT-only grants profiled all 1,108,814 tickets in the verified snapshot. MySQL TIMESTAMP comparisons were performed in a UTC session.

| Check | Snapshot evidence | Migration implication |
|---|---|---|
| `status_date` | 79,375 NULL. Among the rest, 62,042 fit numeric-offset ISO, 3,224 UTC ISO and 964,173 offsetless ISO. | Preserve raw text. Numeric offsets give a candidate instant after strict calendar validation. The format audit cannot establish the timezone or row ordering for offsetless status values. |
| `booking_date` | 992,023 NULL, 72,228 blank, 44 UTC ISO, 37,188 offsetless ISO, 7,144 slash and 187 other. | Preserve raw text and defer any unverified instant. Evidence about legacy parsing does not resolve NOSSA `C_BOOKING_DATE` semantics. |
| `closed_at` vs `resolve_date` | 994,202 local close timestamps and 385,439 resolve timestamps. For rows with both, close was earlier in 1,424, equal in 316 and later in 383,699. Another 608,763 have only close. | Preserve each existing timestamp with its provenance. Never use local close time as the stop-clock input or use resolve time to fill missing hourly close. |
| Exact owner open and closed groups | 114,654 open, 994,120 closed and 40 unknown. Open includes 10,057 rows with legacy `closed_at` and zero with a resolve time. Closed includes 9,975 rows without `closed_at` and 608,681 without resolve. | Preserve open status/lifecycle and any valid legacy `closed_at`; add `open_with_legacy_closed_at`. Keep closed rows without local close as anomalies. Reports continue filtering on lifecycle. |
| Negative historical durations | 409 local close values and seven resolve values precede the verified report companion. Counts can overlap. | Preserve source values. Negative duration is a quality issue. Exclude invalid timings from derived durations and compliance. |
| Stored compliance and deadline | 335,661 rows have both; zero have only one, and none have a stored deadline earlier than the report companion under the comparison. | Preserve as legacy derived values. V3 compliance must derive from the approved threshold and the valid reported/resolve pair. |
| `is_manual` and `needs_validation` | Zero `is_manual=1` and neither field has a value outside 0/1. | Represent the original integer exactly in the archive. This finding does not remove the manual-row disposition check for later sources. |

### Incident key reconciliation

The invalid-character scan examined the entire ASCII-trimmed key. It confirmed 42 keys with characters outside the supported alphabet, zero blank keys, and zero overlength keys. Of the 42, 37 contain whitespace and 16 contain a slash. Those categories can overlap. Neither control characters nor multibyte characters were found in the rejected keys. The earlier collision check found zero groups among the valid keys.

| Key disposition before other eligibility checks | Open | Closed | Unknown | Total |
|---|---:|---:|---:|---:|
| Valid canonical key candidate | 114,643 | 994,120 | 9 | 1,108,772 |
| Invalid characters, retain original row in quarantine/archive | 11 | 0 | 31 | 42 |
| Source rows | 114,654 | 994,120 | 40 | 1,108,814 |

The key filter does not discard rows or determine final eligibility. Keep each of the 42 original rows under its legacy ID and record its reason. A corrected incident requires a verified mapping that can be reconciled to the original ID. Report the 9 valid-key tickets with unknown lifecycle separately. The separate metric of 28 keys changed by uppercase/trim must not be added to the 42 as a disjoint count.

### Core transform candidate

`packages/db/src/legacy-ticket-core.ts` applies the verified incident, lifecycle, report companion, historical resolution and closure rules. It uses exact Workzone lookup against a verified key-to-UUID map built from the migrated master. The caller must produce keys using the same normalization as the audited MySQL joins. Unknown Workzone keys leave the UUID unset. The original Workzone text remains available. Preserve the source row through the archive encoder independently of the candidate result.

Only the registered snapshot's verified UTC report companion is eligible for this path. Audit the source text and companion again for each new snapshot before using the transform. Resolution and closure receive UTC strings from the MySQL reader and each timestamp passes strict date validation. Flag missing dates, invalid dates, duration anomalies, and historical closure values on open tickets. On open tickets the canonical closure field stays empty. Stored legacy compliance, booking and status-time text require separate decisions before being promoted. The result is a candidate for later eligibility, collision and scope checks.

The full snapshot audit streamed 1,108,814 rows in strictly increasing legacy ID order through this transform. The 1,108,772 candidates and 42 invalid-incident quarantines reconcile to the source count. Candidates comprise 114,643 open, 994,120 closed and nine unknown. Using 393 unique normalized master keys, 1,101,585 candidates matched exactly, 7,171 remained unmapped and 16 had empty keys. Workzone hits used legacy master IDs as rehearsal markers.

The candidate flags counted 10,057 open tickets with a historical closure, 9,975 closed tickets with no closure, eight missing report dates, 409 closures before report, and seven resolutions before report. No invalid UTC timestamp was flagged among the candidates. These are candidate-population counts after the incident quarantine. The 39 missing report dates and 47 empty Workzone keys reported in source profiling count all source rows. The audit wrote no target rows.

## Archive scalar encoding candidate

The registered snapshot contains 66 VARCHAR, six TEXT, three INT, two TINYINT, three DATETIME, three TIMESTAMP, and one DATE field. The value inventory matches all 84 documented keys. None of the 72 text fields contained a NUL byte in this snapshot. The field profile covers SQL NULL, empty text, byte length and embedded NUL for text, and microseconds for DATETIME(6).

| Source types | JSON representation in the restricted archive |
|---|---|
| VARCHAR, TEXT | UTF-8 strings as read, including spaces, empty strings, and leading zeros. Validate source decoding and preserve exact code points. |
| INT, TINYINT | Exact JSON integers. Retain source tinyint numerics independently of any canonical boolean mapping. The observed source integer types fit within safe JavaScript integer precision. |
| DATE, DATETIME | Source calendar/time strings. Preserve declared fractional precision and leave timezone-free values timezone-free in the archive. |
| TIMESTAMP | Read with explicit UTC session settings. Use the returned UTC datetime string in the payload and identify its source type and session timezone in the versioned field manifest. |
| NULL across types | JSON null under the original key. Missing key is an extraction error. |

The Phase 0 encoder in `packages/db/src/legacy-ticket-archive.ts` uses the v1 manifest order from the inventory above. It requires every source key and preserves nullable fields as explicit JSON nulls. The SHA-256 input is the UTF-8 encoding of `JSON.stringify` of the ordered array of [column name, scalar value] pairs. Recompute the checksum with the same manifest after a JSONB read, regardless of property order. Persist the snapshot identity and schema fingerprint with the protected migration manifest. Reject a checksum conflict for the same legacy ID and leave its checkpoint unchanged pending reconciliation.

The reader must provide signed MySQL INT and TINYINT values as numbers and DATE, DATETIME and UTC TIMESTAMP values as strings at their declared precision. The encoder validates date string shape without applying calendar corrections or timezone conversions. Source date anomalies remain available for reconciliation. Incompatible strings, including embedded NUL or unpaired surrogates, fail before JSONB persistence. Errors identify the field and category without including the input value.

The archive preserves source values separately from normalized runtime fields. For example, an offsetless date remains a timezone-free string in the archive even if a verified rule converts it to an instant in `tickets.reported_at`. The encoder still requires an end-to-end integration check using the actual MySQL reader, PostgreSQL archive writer, restore and complete row accounting. If a later snapshot has text that PostgreSQL cannot represent losslessly, keep the protected source unchanged and stop promotion for the affected row until a compatible archive representation is approved.

## v1.3 master data crosswalk
The ticket scalar mapping above is retained. `workzone_id` now references singular `workzone` migrated from old `service_area`, under new `service_area` (old `area`). `witel` and source region are raw facts, not equivalent to the internal branch/region without approved crosswalk. See Master-Data-Migration.md for actual legacy Prisma master and user fields; verify deployed DDL drift. Old numeric IDs namespaced by source table in manifest.

## Legacy endpoint exposure is not v3 field approval

The legacy Detail WO HI route selects customer contact/address data, user attribution, technician tracking, local workflow status, GAUL/duration values, legacy Max-TTR flags, DOMPIS solution text, and RCA fields. This is an audit of what the old route returned, not a requirement to expose or type every selected field in v3. The v3 F04 PRD is the allowlist for its initial output; sensitive values remain in restricted history, and technician assignment/operator attribution stay outside the current product scope. See `Phase-0C-Contract-Access-Discovery.md` §1C for the field groups and source path.

In particular, legacy persisted `status_ttr_*` values are retained as history and cannot override the owner-approved v3 Max-TTR display rule. Legacy `status_update` is not NOSSA lifecycle. `booking_date` may not be interpreted as a typed instant until its offsetless source timezone is established. Keep all source representations available for reconciliation without returning archive-only values through normal list/detail/export APIs.
