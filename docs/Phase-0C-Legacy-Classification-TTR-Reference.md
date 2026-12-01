# Phase 0C — Legacy Classification and Time/TTR Reference

Status: **owner-provided legacy maximum-hour catalogue recorded; code-path parity and KPI calculations still require fixtures**. This page reorganizes the classification/TTR findings relayed by the application owner from an audit of `dompis_v2`. Counts/distributions remain snapshot-only evidence and have not been independently reproduced. Do not seed `source_vlookup`, calculate a KPI, or clean source values from count tables alone.

**Environment boundary:** all full-snapshot candidate counts and stored-value comparisons below use the owner's local development snapshot, not production. Do not interpret them as production classification or data-quality results.

## 1. Provenance and count reconciliation

The relayed report says it queried `dompis_db.ticket` (about 2.67 million rows) and reviewed `app/config/jenis-tiket.ts`, `app/config/customer-types.ts`, and `app/libs/tickets/ttr-comply.ts`. Exact SQL, filter predicates, snapshot identity, query timestamp, and output artifact were not supplied. Treat its figures as owner-provided secondary evidence, not a reproduced database result.

This differs materially from the registered local discovery read recorded in `Phase-0C-Contract-Access-Discovery.md`: that bounded audit counted exactly **1,108,814** rows in `ticket`. The two figures must not be combined or treated as the same population. Reconcile database identity/provenance, snapshot time, row filters, and whether archive/other tables were included before using either as a migration baseline. The current database registration is not an immutable migration snapshot.

| Evidence | Reported population | Status |
|---|---:|---|
| Owner-relayed other-agent audit | about 2.67 million `ticket` rows | Exact count and predicates unavailable; not reproduced |
| Registered local discovery audit | 1,108,814 `ticket` rows | Exact bounded read in prior discovery; source provenance still unclassified |

## 2. Classification flow and `source_vlookup`

The old classifier is a chain of rules and lookups, not a direct one-column mapping. Legacy behavior reviewed in source indicates direct overrides can precede lookup. The lookup paths include channel/value ID to `jenis_tiket`; B2C `customer_type_key` to `jenis_tiket_2_val`; and B2B `service_type` through `realm_b2b`/flags before deriving the second type. The old application loaded mapping rows into in-memory Maps; that is evidence of implementation shape, not an instruction to reproduce it.

The owner has selected the legacy database's `source_vlookup` table as authoritative for generating `jenis_tiket_1` and `jenis_tiket_2`, matching the old application. The checked-in seed is only a historical seed artifact and must not replace database rows when they differ. The v3 Drizzle table exists but is not populated; tickets should retain classification snapshots so later mapping edits do not silently rewrite history. The bounded profile found no duplicate keys under tested normalization, but precedence and golden outputs still need fixture coverage. No fuzzy lookup or guessed parent is allowed.

### Additional legacy source audit: mapping rows are not the whole classifier

Read-only inspection of the legacy Prisma model, seed script, and classifier, plus a bounded aggregate profile of the registered local MySQL table on 2026-11-27, shows:

- The legacy `source_vlookup` primary key is an auto-increment `id`; `value_id`, `customer_type_key`, `realm_b2b`, and the output fields have ordinary non-unique indexes. The DDL/model therefore does not guarantee one row per lookup key.
- A checked-in seed script contains mappings for multiple key families in the same table and uses MySQL `ON DUPLICATE KEY UPDATE`. A static parse of that script found 134 rows, 134 distinct `value_id` values, 19 populated `customer_type_key` values, and 40 populated `realm_b2b` values. Under trim+uppercase comparison, the populated key columns had no duplicate key groups or conflicting mapped outputs in this seed. This is a static seed profile, not proof that the deployed table equals the live table or that it is the authoritative mapping set. The seed was inspected, not executed or imported.
- A bounded read-only aggregate on the registered local `dompis_db.source_vlookup` found 135 rows, 135 distinct `value_id` values, 20 populated/distinct normalized customer-type keys, and 40 populated/distinct normalized realm keys. Duplicate-group, excess-row, and conflicting-output counts were zero for all three lookup families using exact numeric `value_id` and trim+uppercase text keys. Metadata reported 9 columns and 6 indexes (one unique index, five non-unique). No mapping values were emitted. Compared with the checked-in seed, the live table has one additional row and one additional distinct customer-type key; the identity/value of that difference was not queried.
- The classifier reads all rows without an explicit ordering and constructs three in-memory Maps. If actual table rows contain repeated `value_id`, uppercased `customer_type_key`, or uppercased `realm_b2b` keys, a later row overwrites an earlier Map entry. The checked-in seed profile had no such repeated keys under trim+uppercase, but no unique constraint protects the live table and the deployed rows have not been profiled. Duplicate-key classification could therefore depend on returned row order if live duplicates exist.
- Key normalization is not uniform: `customer_type_key` and `realm_b2b` are uppercased while building Maps; the inspected code does not trim those stored keys there. Lookup inputs are normalized differently by path. A v3 normalized key contract must be explicit and tested rather than inferred from this behavior.
- The classifier applies ordered direct overrides before B2C/B2B lookup branches. Inspected override families include content/nontechnical symptom, TSEL service/summary, GAMAS summary, PREMAN, InfraCare marker, non-numbering, billing, and B2C unspec. Override ordering can change both output fields; `source_vlookup` alone cannot reproduce the classifier.
- B2C lookup uses `channel → value_id → jenis_tiket` and `customer_type → customer_type_key → jenis_tiket_2_val`, with pass-through/default cases. B2B has classification-path and service/source/realm branches, derives type 1 from type 2, and may append a K-tier suffix. These are observed implementation paths, not v3-approved rules.

Implication for v3: the current local table profile and checked-in seed both show no duplicate keys for the three lookup families under the tested canonicalization, but the deployed mapping differs from the seed and its data provenance is unclassified. This is useful key-integrity evidence for this local database only; it is not an immutable migration snapshot or owner approval of mapping values. Before importing any mapping set, establish which source is authoritative and profile its exact rows under the approved normalization. Define key semantics and rule precedence, then add only constraints supported by that approved contract. Implement an explicit, versioned precedence table and golden fixtures separately from the mapping storage. The current v3 Drizzle schema intentionally has no lookup indexes or seed data pending source/provenance and normalization approval.

### Verified lookup resolver contract

`packages/contracts/src/source-vlookup.ts` builds separate Maps from the supplied batch catalog. A positive numeric channel matches `value_id` for type 1. The B2C customer type matches `customer_type_key` for `jenis_tiket_2_val`. The B2B service type matches the catalog's legacy `realm_b2b` field for `flag_1`. The ticket realm remains an input to upstream rule selection and is not the key passed to this lookup. The resolver uses exact normalized keys, treats blank output as missing, and converts the former Reseller output to INDIBIZ. Duplicate keys stop resolver construction. A malformed numeric channel is not partially parsed.

This is a shared lookup primitive. The classification pipeline still needs to choose the right path, apply verified exceptions, and reconcile against the stored historical types. No table was seeded and no ticket was reclassified by this code.

### Catalog transfer rehearsal

The SELECT-only reader on the registered 12-table snapshot returned 135 rows. The resolver loaded all rows without a duplicate key. It exercised 135 positive integer channel keys, 20 customer type keys and 40 service type keys. These key counts overlap. The rehearsal inserted the eight non-ID values exactly into the PostgreSQL 18.7 schema and read them back under native UUIDv7 IDs. Every field matched its source value, including blanks and nulls. Rebuilding the resolver from the stored rows succeeded. The disposable database returned to zero catalog rows on rollback. The actual local `dompis_v3.source_vlookup` also had zero rows at the time of the read-only check. This verifies transfer of the lookup catalog. Full classification parity still needs the legacy overrides and the correct source inputs.

After owner authorization, all 135 rows from that snapshot were committed to local `dompis_v3.public.source_vlookup`. The exact eight-column checksum matched both before and after commit. A replay then inserted zero rows. The source label values remain as recorded in the catalog, and the resolver applies the approved Indibiz consolidation when looking up the output. Ticket classification integration and historical parity remain separate work.

### Snapshot comparison of direct lookup and stored types

A SELECT-only audit on the catalog-complete immutable snapshot profiled 1,108,814 tickets and 135 catalog rows. The three candidate key families had zero duplicate normalized keys. Channel profiling used trimmed input of one to nine digits and text comparisons used binary equality after trim and uppercase.

| Path under comparison | Lookup output found | Matches stored type | Differs from stored type |
|---|---:|---:|---:|
| B2C channel to type 1 | 785,324 | 678,061 | 107,263 |
| B2C customer type to type 2, among stored Reguler/Regular tickets | 277,528 | 260,715 | 16,813 |
| B2B Customer service type through `realm_b2b` to type 2, after excluding obvious branch overrides | 31,001 | 16,220 | 14,781 |

Of 855,869 B2C tickets, 70,540 had a missing channel or did not match the audit's numeric shape. Five had a numeric channel without a populated output. The B2C type-2 cohort held 378,661 stored Reguler/Regular tickets. The B2B service path had 31,666 candidates based on service number, source, realm and classification path. Cohorts and differences can overlap across lookup families.

The comparison deliberately excludes full override precedence and compares stored historical labels literally after normalization. It cannot assign each difference to an override, alias, tier, updated catalog or data anomaly. Preserve stored historical types until the full rule and source facts have been reconciled. Keep the catalog authoritative for lookups and compare runtime outputs with approved fixtures before recomputing bucket counts.

### Override inputs and precedence risks

The legacy classifier applies a series of overrides before it consults the catalog. The v3 catalog resolver intentionally contains only lookup behavior. Keep these paths independently traceable before deciding which verified facts drive the v3 classifier.

| Fact family | Observed legacy behavior | V3 acceptance boundary |
|---|---|---|
| Content and nontechnical symptom markers | These checks precede all other overrides and can assign PERMINTAAN to both types. | Golden cases should exercise conflicting symptom and catalog inputs, with no raw symptom output in fixtures or reports. |
| Service, source and summary markers | SITE/TSEL, DWS/TOP OLO, GAMAS, PREMAN and InfraCare can preempt later source and catalog branches. | Validate each required marker and precedence. Preserve text in restricted history. Avoid fuzzy matching and distinguish marker evaluation from permission to display source text. |
| Numbering and request path | The legacy checks inspect service, symptom, path and sometimes service identifier. The B2B type-1 and type-2 branches order the UNSPEC and PERMINTAAN path candidates differently. | Test the two outputs independently for overlap. Treat legacy ordering as evidence of behavior. Product parity needs one explicit disposition for a ticket matching both paths. |
| DATIN tier suffix | The legacy mapper appends a suffix only when the derived type 1 is exactly `DATIN`; `C_DESCRIPTION_SERVICEID` equal to K1/K2 selects that suffix, all other values select K3. | The v3 candidate now follows that verified v2 fallback. The observed NOSSA response contains `C_DESCRIPTION_SERVICEID`; its supplied example has the literal `null` string and therefore resolves to K3 under v2. Never rewrite historical ticket fields from this rule. |

Raw summary, symptom and service identifier values remain subject to the existing field-retention and exposure rules. A verified derived output can be stored independently. The source-field approval and provenance determine whether these checks can run for ongoing NOSSA data.

### Candidate classification with the local catalog

`packages/contracts/src/ticket-type-candidate.ts` exercises the documented precedence with explicit case-normalized markers. It evaluates request/nontechnical markers before SITE/DWS, GAMAS, PREMAN, InfraCare, non-numbering, billing and B2C Unspec. Then it selects the B2C channel and customer type route or the supported B2B source and service type route with the catalog. Golden overlap tests cover content with SITE/billing, SITE severity and DWS, GAMAS with PREMAN, and non-numbering with billing.

TSEL severity matching follows the owner-approved v2 behavior: case-insensitive matching after separator removal, using substring search and the legacy priority order. Thus `SLOW` contains the `LOW` marker and maps to `TSEL LOW`. Catalog misses use the v2 `UNKNOWN` fallback; a Reguler customer-type miss uses type 2 `REG`. Missing customer segment follows the v2 non-B2C route. Conflicting B2B paths preserve v2's independent type-1/type-2 precedence. DATIN suffixes follow the exact v2 gate and K1/K2/K3 fallback. No historical values are overwritten by these rules. A read-only local check exercised all 135 channel inputs and 20 customer-type keys with the migrated catalog, plus synthetic override cases.

### Full snapshot comparison — first pass (2026-11-30)

A streaming, read-only pass compared the v3 candidate and an audit-only evaluator of the legacy classifier against all **1,108,814** rows in the registered 12-table snapshot. The evaluator used the snapshot's 135 `source_vlookup` rows. It did not write ticket data or emit ticket facts, mapping values, or identifiers. Labels were compared after trim and uppercase only; no display-family equivalence was applied.

| Comparison | Rows |
|---|---:|
| Candidate pair equals stored pair | 835,128 |
| Legacy evaluator pair equals stored pair | 974,268 |
| Candidate and legacy evaluator agree | 877,335 |
| Candidate and legacy evaluator differ | 231,479 |
| Difference is type 1 only | 1,237 |
| Difference is type 2 only | 105,475 |
| Difference is both types | 124,767 |
| Candidate result reason: catalog miss | 157,651 |
| Candidate result reason: unsupported route | 54,059 |
| Candidate result reason: recognized DATIN base, tier unverified | 7,514 |

The difference categories overlap the reason counts. A first decomposition found 109,843 rows where the legacy evaluator emits `UNKNOWN` where the candidate is unresolved, 86,944 B2C rows where the legacy evaluator falls back to `REG` for type 2, and 11,078 rows explainable by the owner-approved `RESELLER`→`INDIBIZ` output change. The legacy-evaluator-to-candidate comparison also contains 7,514 DATIN rows whose tier source is absent from the snapshot; in 4,933, the only reference difference is the legacy K3 result produced when that unavailable field is treated as NULL. These counts do not prove the stored history should be rewritten.

These are exact-pair comparisons on this named snapshot, not release targets or proof that a current classifier can reconstruct every historical write. The snapshot does not contain `ticket_raw_bridge_ext.c_description_serviceid`; the legacy reference evaluator therefore receives NULL for that input and exercises the old K3 fallback. The 7,514 DATIN candidates are not proof of their historical tier, and no tier-specific reclassification is authorized by this comparison.

#### Corrected mismatch families (third pass, 2026-11-30)

The first family breakdown was withheld because its grouping applied B2B checks before the candidate's B2C short-circuit. A corrected aggregate-only pass used the same full snapshot and matched that order. The labels below are broad families; the `OTHER`/`UNKNOWN` names mean normalized label families, not new business classifications.

| Candidate route/family | Legacy stored family → candidate family | Rows |
|---|---|---:|
| B2C catalog route | `NULL → UNKNOWN` / `NULL → UNKNOWN` | 70,058 |
| B2C catalog route | `REGULER → REGULER` / `NULL → REGULER` | 86,944 |
| B2B catalog route | `OTHER → OTHER` / `INDIBIZ → RESELLER` | 11,078 |
| Unsupported source | both `NULL` → both `UNKNOWN` | 18,052 |
| Missing service number | both `NULL` → both `UNKNOWN` | 3,131 |
| B2B catalog route | DATIN family unchanged | 7,491 |
| Missing segment | both `NULL` → both `UNKNOWN` | 17,953 |
| Missing segment | both `NULL` → `SQM` family | 14,921 |
| B2B catalog route | both `NULL` → both `UNKNOWN` | 649 |
| GAMAS override | GAMAS family → GAMAS family | 1,150 |
| B2B catalog route | DATIN type 1 retained; type 2 `OTHER → OTHER` | 1 |
| B2B catalog route | DATIN type 1 retained; type 2 `DATIN → OTHER` | 21 |
| TSEL override | TSEL family → TSEL family | 27 |
| Missing segment | type 1 `NULL → OTHER`; type 2 `NULL → RESELLER` | 2 |
| B2B catalog route | both DATIN → both OTHER | 1 |
| **Total** |  | **231,479** |

The total reproduces the full-snapshot candidate/legacy difference. The family rows are mutually exclusive in this pass, while the earlier reason and directional counts overlap and must not be summed. The 157,002 B2C fallback/unknown rows (70,058 + 86,944) expose concrete legacy fallback behavior. The 11,078 `RESELLER`→`INDIBIZ` rows are the approved label change. DATIN remains bounded by the unavailable extension field.

#### GAMAS/TSEL marker attribution (fourth pass, 2026-11-30)

A further read-only pass emitted only allowlisted classification labels and marker-presence counts. This explains exact legacy/candidate outputs without recording summaries or ticket identifiers.

| Rule family | Marker presence | Candidate type 2 | Legacy type 2 | Rows |
|---|---|---|---|---:|
| GAMAS | GPON | GAMAS | GAMAS GPON | 1,016 |
| GAMAS | GPON + DISTRIBUSI | GAMAS DISTRIBUSI | GAMAS GPON | 76 |
| GAMAS | GPON + ODP | GAMAS ODP | GAMAS GPON | 46 |
| GAMAS | GPON + DISTRIBUSI + ODP | GAMAS DISTRIBUSI | GAMAS GPON | 12 |
| TSEL | LOW | TSEL | TSEL LOW | 18 |
| TSEL | LOW + MINOR | TSEL MINOR | TSEL LOW | 8 |
| TSEL | LOW + MAJOR | TSEL MAJOR | TSEL LOW | 1 |

The owner decided on 2026-11-30 to follow v2 for TSEL. The candidate uses separator-insensitive substring behavior and severity priority; `SLOW` therefore matches LOW by design for compatibility. The 27-row TSEL result is from the pre-adjustment parity pass and must be remeasured before treating it as current. Static inspection of the read-only v2 classifier confirms GAMAS uses case-insensitive substring matching through `like()` and the order FEEDER → GPON → DISTRIBUSI → ODP. The 1,150-row GAMAS attribution is explained by that code: 134 rows need the verified GPON-first precedence and 1,016 need substring matching for GPON. The v3 candidate now follows that observed rule. No stored tickets were changed; rerun full parity before claiming acceptance.

#### GAMAS candidate correction (2026-11-30)

The v2 source function `checkGamasOverride` documents and implements the marker priority and calls `like(summary, marker)`, where `like` is `toUpperCase().includes(...)`. Updated `packages/contracts/src/ticket-type-candidate.ts` to use those exact semantics for the four fixed uppercase markers. This evidence supports matching the existing classifier behavior for ongoing ticket classification; it does not authorize rewriting historical values. The full-snapshot GAMAS figures above describe the earlier candidate and are not a post-correction measurement. Targeted executable parity and a fresh aggregate pass remain outstanding.

### Full snapshot after verified v2 matching and fallback alignment (2026-11-30)

After matching TSEL/GAMAS/PREMAN marker rules, v2 unknown/REG fallbacks, and DATIN behavior, the read-only snapshot verifier processed all 1,108,814 tickets with the 135-row `source_vlookup` catalog. Candidate and legacy evaluator agree on **1,097,734 rows (99.00%)**; **11,080** exact pairs differ. Every residual is the approved `RESELLER`→`INDIBIZ` label change:

| Residual | Rows | Disposition |
|---|---:|---|
| Former `RESELLER` output normalized to `INDIBIZ` | 11,080 | Owner-approved v3 label consolidation; expected difference from stored legacy label |
| **Total** | **11,080** | No other exact-pair differences observed in this candidate/reference pass |

The snapshot omits `ticket_raw_bridge_ext.c_description_serviceid`; the candidate/reference pass therefore supplied NULL to both implementations, and the verified v2 behavior selected K3 only for rows whose type 1 was DATIN. The owner-provided open and closed NOSSA examples both contain `C_DESCRIPTION_SERVICEID` (their value is the literal `null`). The alias extractor and validated response observation now carry that field, and `tickets.c_description_serviceid` is the nullable canonical storage target. The live endpoint-to-ticket upsert is not implemented yet; synthetic K1/K2/K3 tests cover the tier rule. Preserve raw legacy values.

The same pass recalculated bucket candidates over the full snapshot. Totals: `unknown` 564,763; `non_technical` 189,804; `kpi_proactive` 80,899; `non_kpi_unspec` 29,897; `sqm_update` 1,234; `obsolete` 72,703; `kpi_customer` 169,514. **325,328** stored bucket labels differ from the v3 candidate. This remains a separate candidate-vs-history reconciliation, not an acceptance: the owner-approved classifier intentionally changes legacy membership, and report scope predicates/denominators still need validation. No ticket or bucket was written.

### Snapshot evidence for differences from a direct lookup

The catalog-complete MySQL snapshot was restored without networking. A SELECT-only query revisited the 107,263 B2C channel differences and allocated each row to the first selected marker whose expected label agreed with the stored type. The marker check provides historical compatibility evidence. It does not prove which classifier or input version originally wrote the result.

| Selected signal compatible with stored B2C type | Rows |
|---|---:|
| Content or nontechnical symptom leading to PERMINTAAN | 101,536 |
| Non-numbering inputs | 4,768 |
| Billing symptom | 439 |
| Request classification path | 221 |
| SITE service and TSEL type | 14 |
| No selected matching evidence | 285 |
| Total | 107,263 |

A separate comparison revisited the 14,781 differences on the tested B2B service lookup path. In 4,559 rows, removing one terminal K1, K2 or K3 suffix gave the catalog label. In 1,212 rows, the only label difference was RESELLER versus INDIBIZ. The remaining 9,010 rows need further reconciliation. The audit did not emit summaries, symptoms, customer values, incident IDs or catalog values.

Use these aggregates to prioritize golden inputs. They support preserving verified stored classifications during migration. They leave provenance of the historical suffixes, the remaining B2B behavior and the B2C customer-type differences open.

### Residual comparison and acceptance cases

Separate exact stored-label equality from legacy display-family equivalence. The legacy display catalog groups `HVC_GOLD`, `HVC_PLATINUM` and `HVC_DIAMOND` under HVC. It groups `REG`, `REGULER`, `REGULAR` and explicit aliases under Reguler. Use those groupings to explain historical comparisons. Preserve the original labels, and continue evaluating B2C compliance from the approved customer type and threshold rather than a display family.

The following synthetic cases define what the reconciliation should be able to distinguish.

| Stored type 2 | Direct lookup | Other evidence | Reconciliation outcome |
|---|---|---|---|
| HVC_GOLD | HVC | B2C Reguler | Different stored labels in the same display family. Preserve original tier/label and calculate compliance separately. |
| REG | REGULER | B2C Reguler | Same Reguler display family. Preserve both comparisons in the migration audit. |
| REG | HVC | B2C Reguler | Actual family difference. Inspect prior fallback, catalog version or decoded input before applying a change. |
| ASTINET K2 | ASTINET | B2B Customer | Tier suffix explains the label difference. Keep stored K2. The lookup alone cannot recreate that suffix. |
| PERMINTAAN | ASTINET | Verified content/nontechnical symptom marker | Stored label is compatible with a known override. Marker match does not reconstruct the original write. |
| UNKNOWN | WIFI-ID | No verified explanation | Preserve the stored value and record the unresolved difference. Do not treat the lookup hit as confirmation of historical intent. |

#### Results on the catalog-complete snapshot

Among the **16,813** B2C Reguler customer type differences, **16,767** stored type-2 values were empty, UNKNOWN, or `#N/A`, and **46** had a stored Reguler label with an output outside its display family. No difference was explained solely by the tested HVC or Reguler aliases. The first cohort is missing historical classification despite a current catalog hit. It needs a deliberate reclassification policy before changing history.

Of the **9,010** B2B differences that remained after accounting for tier suffix and the Indibiz rename:

| Current fact and stored-label compatibility | Rows |
|---|---:|
| SITE with stored TSEL type | 6,180 |
| Content or nontechnical marker with stored PERMINTAAN | 385 |
| Billing marker with stored BILLING | 381 |
| Empty, UNKNOWN, or `#N/A` stored type | 856 |
| No selected explanation | 1,208 |
| Total | 9,010 |

Thus **6,946** matched a selected override and **2,064** still need a disposition, including the 856 unclassified rows. These observations describe compatibility of available facts and historical labels. They do not prove an original classifier version. The source row is unchanged, and this evidence does not authorize backfilling the missing historical type from the current catalog.

## 3. Reported classification inventory — snapshot profile, not a fixed target

The other-agent report states that its queried population had 20 distinct `jenis_tiket_1`, 46 distinct `jenis_tiket_2`, and 62 observed pairs, with 1,072,690 rows containing a type. The following type-1 distribution is retained only as a **reported snapshot profile** that may help reconcile the same source snapshot and exact query predicates. These counts are not a product requirement, expected count for a future/live database, or a release acceptance threshold. They will naturally change as tickets arrive, change, or are filtered differently.

The listed type-1 counts sum arithmetically to 1,072,690. This checks only the supplied list's addition; it does not validate the query or population. Before using this profile for migration reconciliation, establish the database/snapshot identity, extraction time, eligibility/filter predicates, classification version, and null/unknown treatment. Compare source and target aggregates only for that same frozen population and rule version; investigate any unexplained delta rather than forcing the target to these numbers. The previously recorded 1,108,814-row local audit remains a separate, unreconciled population.

| `jenis_tiket_1` | Reported tickets |
|---|---:|
| Reguler | 378,661 |
| SQM | 230,133 |
| PERMINTAAN | 110,244 |
| UNKNOWN | 79,983 |
| UNSPEC | 73,047 |
| INFRACARE | 58,145 |
| NON DATIN | 43,536 |
| SQM-CCAN | 38,553 |
| NON NUMBERING | 12,715 |
| TSEL | 11,566 |
| GAMAS | 11,530 |
| UNSPEC B2B | 11,093 |
| DATIN | 5,946 |
| PREMAN | 3,350 |
| DIGITAL_SPBU | 1,402 |
| VPN IP | 1,127 |
| BILLING | 902 |
| TOP OLO | 741 |
| DWDM | 11 |
| REG | 5 |
| **Total (reported)** | **1,072,690** |

## 4. Separate time and TTR concepts

The owner has already supplied the maximum hours allowed for ticket types to close; this is the threshold catalogue in §4.1–4.3 and is not being requested again. The `TTR_Customer` and `TTR_END_TO_END` values returned by NOSSA are current ticket values, not the maximum threshold. Do not collapse the following into one “TTR rule”: legacy implementation and the owner-relayed report describe separate outputs and clocks. Counts remain snapshot-only and are not threshold rules.

### 4.1 B2C compliance threshold

For reported `customer_segment` DCS/PL-TSEL, the report says threshold selection is from `customer_type`, rather than `jenis_tiket_2`:

| `customer_type` | Reported threshold |
|---|---:|
| HVC_DIAMOND | 3 hours |
| HVC_PLATINUM | 6 hours |
| HVC_GOLD | 12 hours |
| REGULER | 24 hours |
| blank/unrecognized | 24 hours per relayed report |

The report estimates PL-TSEL at about 853,745 tickets, roughly 80% of that report's population. A behavior discrepancy remains: code inspection documented in `Business-Rules.md` says the legacy compliance path returns not-evaluated/null for an unrecognized B2C customer type, while a helper/display fallback may show 24 hours. Confirm the exact path and denominator before treating 24h as a compliance fallback.

### 4.2 Type/segment thresholds reported for other paths

| Type or family | Reported behavior | Reported count / qualification |
|---|---|---|
| REG / REGULER, SQM, HVC | 3 / 6 / 12 / 24h selected by B2C customer type | 299,900 / 243,002 / 14,436 respectively |
| UNKNOWN | 24h display; neutral and excluded from compliance | 160,040 |
| PERMINTAAN | 24h | 110,424 |
| UNSPEC | 24h | 74,080 |
| INFRACARE | 24h display; neutral and excluded from compliance | 58,145 |
| SQM-CCAN | 4h; only when reported time is 08:00–17:00 WIB | 39,953 |
| INDIBIZ | 24h maximum close threshold in the owner-provided catalogue; former Reseller criteria are consolidated into INDIBIZ. Keep the conflicting older matrix entry as historical discrepancy, not a request to choose the label again. | 33,081 |
| NON NUMBERING | 24h display; neutral | 12,715 |
| UNSPEC B2B | 24h | 11,093 |
| Former `RESELLER` label → v3 `INDIBIZ` | 24h maximum close threshold in the owner-provided catalogue; no separate Reseller type remains in v3. The older matrix's 6h entry is retained only as legacy discrepancy evidence. | 9,569 rows reported under the old label |
| WIFI-ID | 24h | 3,006 |
| TSEL / TSEL LOW | 24h | 5,407 / 4,971 |
| TSEL MINOR / MAJOR / CRITICAL | 16h / 8h / 4h | 1,092 / 67 / 53 |
| TSEL PREMIUM SITE | 2h | 0 reported rows |
| GAMAS | 4h display; neutral/excluded from compliance | 764 |
| GAMAS DISTRIBUSI / FEEDER / GPON / ODP | 4h / 10h / 1h / 3h display; reported neutral | 4,283 / 940 / 983 / 4,560 |
| PREMAN / DIGITAL_SPBU / BILLING | 24h display; reported neutral | 3,350 / 1,402 / 902 |
| TOP OLO | 4h, or 7h when `ticket_id_gamas` is present | 764 |
| DWDM / SIP TRUNK | 7.2h / 10h | 11 / 1 |

The counts above are heterogeneous report outputs and must not be added as if their predicates were mutually exclusive. Several overlap the type-1 inventory and/or represent type-2 counts.

### 4.3 DATIN-family tiers

The report describes a family rule for `jenis_tiket_1 = DATIN` or `jenis_tiket_2` in DATIN/ASTINET/VPN-IP/METRO-E/IP-TRANSIT family:

| Tier | Reported threshold |
|---|---:|
| no suffix / K1 | 1.5 hours |
| K2 | 3.6 hours |
| K3 | 7.2 hours |
| SIP TRUNK | 10 hours, stated exception |

Reported examples include ASTINET K1 1,151, K2 764, K3 2,855; METRO_E K1 226; VPN IP K1 1,187; IP_TRANSIT K1 2. Confirm suffix parsing, family membership, precedence, and the population because example counts do not reconcile to the preceding type-2 summary as presented.

### 4.4 Conditional clocks and other metrics

| Case | Relayed legacy behavior | Clock basis / open validation |
|---|---|---|
| MANJA with `flagging_manja = P1` | 3h | `booking_date`; confirm missing booking handling |
| Guarantee with P1/P+ flag | 3h | `reported_date`; confirm exact flag predicates and precedence |
| SQM-CCAN | 4h in work hours | `reported_date`, 08:00–17:00 WIB; exact endpoint inclusivity/work calendar needs confirmation |
| TOP OLO | 4h or 7h with GAMAS ticket reference | `reported_date`; confirm source field and null/empty semantics |
| TTR compliance | Compares resolve time with threshold deadline; legacy source review says equality is compliant | Exact eligibility, date fields, pause rules, denominator, and v3 metric approval remain open |
| Priority countdown | Separate priority buckets/countdown | Not the same metric as compliance; candidate legacy values are documented in `Business-Rules.md` |
| Displayed Max TTR | Separate display precedence/fallback | A UI value is not necessarily an SLA result |
| MTTR | Legacy duration path recorded in the source matrix | Deferred by owner; not an active v3 rule or Phase 0C blocker |

The owner-supplied maximum-hour thresholds are recorded as business inputs. NOSSA's numeric TTR fields remain separate measurements: the supplied example shows `TTR_Customer` 4.056 then 4.06 and `TTR_END_TO_END` numeric then string, but does not define their unit, rounding, clock basis, or precedence. Per ADR-066, v3 interprets offsetless `C_BOOKING_DATE` as WIB for compatibility with v2 and honors explicit offsets; preserve the raw value in the archive.

Direct source inspection now separates compliance, priority countdown and displayed Max TTR paths, with synthetic parity cases, in [TTR Legacy Path Matrix](Phase-0C-TTR-Legacy-Path-Matrix.md). MTTR source behavior is retained for historical reference but deferred for v3. That code trace does not turn unapproved menu KPI definitions into business policy.

## 5. Reported source-data anomalies

| Value/pattern | Reported amount | Safe treatment during discovery |
|---|---:|---|
| `#N/A` in type 2 | 2,227 | Preserve as observed evidence; determine whether lookup miss, source literal, or export artifact |
| `Reguler` / `REG` / `REGULER` | counts differ by field/context | Do not merge or rewrite until canonical mapping and historical snapshot policy are approved |
| `DATIN - DATIN - K2` | 3 | Malformed-looking value; inspect sanitized source and mapping behavior |
| `CCAN` | 4 | Report says expected `SQM-CCAN`; requires source-backed confirmation before correction |
| `InfraCare` vs `INFRACARE` | 216 `InfraCare` | Case/value variation; do not normalize destructively |
| `CUSTOMER SEGMENT`, `tes`, `21/01/1900` | 3 total | Possible sheet/header/test/date artifacts; eligibility/disposition requires evidence |

## 6. Reconciliation checklist before implementation

- [ ] Identify which database/snapshot and exact row predicate produced the approximately 2.67m figure; reconcile with the local 1,108,814-row audit.
- [ ] Obtain sanitized SQL/aggregate definitions for unique values, pairs, ticket counts, and every per-rule count.
- [ ] Verify all 46 type-2 values and all 62 pairs, including null/blank handling; current relayed report lists only the rule-relevant subset.
- [x] Bounded local aggregate profile found no duplicate lookup keys or conflicting outputs under tested normalization; no raw mapping values were emitted. Actual table is the owner-selected authority; its content differs from the non-authoritative checked-in seed.
- [ ] Capture exact authoritative mapping rows/hash/version from the approved consistent source snapshot; verify null and override outcomes with sanitized golden cases.
- [x] Mapping authority: owner selected legacy database `source_vlookup`; checked-in seed is secondary when it differs. No legacy seed was executed. Snapshot provenance/content capture remains a separate C0C-06 gate.
- [ ] Prove deterministic results for duplicate normalized keys and override precedence; add only evidence-backed v3 uniqueness constraints and indexes.
- [x] Label conflict: owner directed that all former `RESELLER` classification becomes `INDIBIZ`; it is not a separate v3 type. Threshold conflict is recorded separately: executable legacy config is 24h for both labels and is the parity candidate, while old matrix values are stale evidence; do not ask the owner to repeat the label decision.
- [x] Legacy blank/unrecognized B2C customer type behavior is distinguished by path: compliance not-evaluated/null; display fallback 24h only. Add a synthetic parity fixture before implementation acceptance.
- [x] Owner supplied the maximum-hour threshold catalogue; do not ask for it again. Keep the values separate from compliance, countdown, display Max TTR, and MTTR implementations.
- [ ] Validate which legacy calculation path consumes each threshold, its clock start/stop fields, eligibility and metric denominator; retain each product surface separately.
- [ ] Confirm work-hour calendar, timezone, boundary inclusivity, booking/guarantee/GAMAS predicates, suffix parsing, and tier family membership.
- [ ] Build sanitized golden fixtures and expected outputs after business rules are approved; record rule version and reclassification/rollback plan.

The owner-provided maximum-hour catalogue is an approved threshold input; it does not by itself approve the implementation of classifier precedence, compliance eligibility, date/clock basis, countdown, Max TTR display, MTTR, or report KPI behavior. Counts remain discovery-only. Do not implement those separate calculations until their sanitized golden cases and source semantics are validated.

## Related documents

- `Business-Rules.md` — candidate business rules and legacy implementation conflicts.
- `Phase-0B-Discovery.md` — source-code evidence paths and broader legacy findings.
- `Phase-0C-Owner-Decision-Packet.md` — owner decisions and missing approvals.
- `Phase-0C-Contract-Access-Discovery.md` — source registration and migration baselines.
- `Database.md` / `schema-proposed.sql` — candidate `source_vlookup` storage; no mapping data is seeded.
