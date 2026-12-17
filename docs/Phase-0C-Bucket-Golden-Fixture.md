# Phase 0C — Operational bucket golden cases

Rule version `operational-bucket-v5`. ADR-057 approved the shared F01/F03 rule on 2026-11-29 WIB; ADR-108 adds channel 28 for technical Proactive SQM/SQM-CCAN while preserving the Unspec type split. All examples are synthetic. The overlaps exercise precedence after each candidate predicate has independently matched.

| Fixture | Relevant facts or matched candidates | Expected bucket |
|---|---|---|
| Unspec uses type 1 | PROACTIVE, 28, TECHNICAL, type 1 UNSPEC, type 2 REGULER | `non_kpi_unspec` |
| Unspec B2B | PROACTIVE, 28, TECHNICAL, type 1 UNSPEC B2B | `non_kpi_unspec` |
| Type 2 alone cannot enter Unspec | PROACTIVE, 28, TECHNICAL, ineligible type 1, type 2 UNSPEC, no other match | `unknown` |
| Proactive channel 50 | PROACTIVE, 50, TECHNICAL, type 1 SQM, no update reason | `kpi_proactive` |
| Proactive channel 83 | PROACTIVE, 83, TECHNICAL, type 1 SQM-CCAN, no update reason | `kpi_proactive` |
| Proactive channel 28 SQM | PROACTIVE, 28, TECHNICAL, type 1 SQM, no update reason | `kpi_proactive` |
| Proactive channel 28 SQM-CCAN | PROACTIVE, 28, TECHNICAL, type 1 SQM-CCAN, no update reason | `kpi_proactive` |
| Channel 28 UNSPEC remains Unspec | PROACTIVE, 28, TECHNICAL, type 1 UNSPEC | `non_kpi_unspec` |
| Channel 28 UNSPEC B2B remains Unspec | PROACTIVE, 28, TECHNICAL, type 1 UNSPEC B2B | `non_kpi_unspec` |
| Channel 50 UNSPEC B2B is not Proactive | PROACTIVE, 50, TECHNICAL, type 1 UNSPEC B2B | `unknown` |
| Customer Technical | CUSTOMER, TECHNICAL, type 1 REGULER, no other match | `kpi_customer` |
| Customer without flag | CUSTOMER, flag NULL, type 1 REGULER, no other match | `unknown` |
| Obsolete beats SQM Update | Obsolete, SQM Update, Proactive all match | `obsolete` |
| SQM Update beats Proactive | SQM Update and Proactive both match | `sqm_update` |
| SQM Update beats Non Technical | SQM Update and Non Technical both match | `sqm_update` |
| Non Technical beats Unspec | Non Technical and Unspec both match | `non_technical` |
| Unspec beats Proactive | Unspec and Proactive both match in precedence test input | `non_kpi_unspec` |
| Proactive beats Customer | Proactive and Customer both match in precedence test input | `kpi_proactive` |
| No predicate matches | Empty match set | `unknown` (Belum diklasifikasikan) |

Some precedence tests intentionally inject a set of candidate matches even when current field predicates make that combination unreachable. They pin rule order independently of fact extraction. Apply the same accepted bucket result to list, summary and drilldown under the same scoped population. The shared TypeScript classifier and companion Bun tests are in `packages/contracts/src/operational-bucket.ts` and `operational-bucket.test.ts`. The executable tests cover the approved precedence plus exact input matching, blank reasons, missing flags and the Reseller-to-Indibiz mapping. Review the full-table preview and real-data transition counts before applying a production backfill or publishing resulting counts.

## Read-only snapshot delta

A SELECT-only query over the catalog-complete snapshot evaluated the v1 candidate using the **stored legacy type 1** as input. All 1,108,814 source tickets were counted. Existing blank buckets are shown as unclassified in this comparison.

| Bucket | Legacy count | Candidate count |
|---|---:|---:|
| Obsolete | 72,703 | 72,703 |
| SQM Update | 1,332 | 1,230 |
| Non Technical | 295,294 | 155,444 |
| Unspec | 79,459 | 29,897 |
| Proactive | 239,776 | 80,525 |
| Customer | 156,129 | 168,393 |
| Belum diklasifikasikan | 264,121 | 600,622 |
| Total | 1,108,814 | 1,108,814 |

349,607 rows changed bucket after accounting for the legacy NULL-to-unclassified display equivalence. The transition totals include 159,251 Proactive and 126,744 Non Technical rows moving to unclassified, and 13,106 former Non Technical rows moving to Customer. The full aggregate transition matrix is stored alongside the private snapshot manifest.

This result is a candidate SQL comparison at snapshot scale. It uses MySQL text normalization and legacy type 1. The eventual report baseline must validate the runtime result using the authoritative `source_vlookup` and shared scope predicates. No bucket was updated in MySQL or PostgreSQL.

## Full-snapshot candidate using the owner-selected `source_vlookup` resolver (2026-11-30)

A second aggregate pass evaluated the current v3 ticket-type candidate from the snapshot's 135 authoritative `source_vlookup` rows, then passed its type 1 into the shared `operational-bucket-v1` classifier. It compared all 1,108,814 results with the normalized legacy stored bucket. Only allowlisted bucket labels and counts were emitted; the snapshot remained read-only.

| Bucket | Legacy stored | Current v3 candidate using `source_vlookup` |
|---|---:|---:|
| `obsolete` | 72,703 | 72,703 |
| `sqm_update` | 1,332 | 1,212 |
| `non_technical` | 295,294 | 104,066 |
| `non_kpi_unspec` | 79,459 | 29,897 |
| `kpi_proactive` | 239,776 | 80,897 |
| `kpi_customer` | 156,129 | 169,514 |
| `unknown` (legacy NULL shown as unknown) | 264,121 | 650,525 |
| **Total** | **1,108,814** | **1,108,814** |

**402,690 rows** differ from the stored legacy bucket. Exact aggregate transitions were:

| Legacy → candidate bucket | Rows |
|---|---:|
| `unknown → unknown` | 263,919 |
| `kpi_proactive → unknown` | 159,253 |
| `non_technical → unknown` | 176,652 |
| `sqm_update → sqm_update` | 1,209 |
| `sqm_update → unknown` | 123 |
| `kpi_proactive → kpi_proactive` | 80,523 |
| `non_kpi_unspec → unknown` | 49,562 |
| `non_kpi_unspec → non_kpi_unspec` | 29,897 |
| `non_technical → sqm_update` | 3 |
| `non_technical → non_technical` | 103,313 |
| `unknown → non_technical` | 200 |
| `obsolete → obsolete` | 72,703 |
| `non_technical → kpi_customer` | 14,952 |
| `kpi_customer → kpi_customer` | 154,560 |
| `non_technical → kpi_proactive` | 374 |
| `kpi_customer → unknown` | 1,016 |
| `kpi_customer → non_technical` | 553 |
| `unknown → kpi_customer` | 2 |
| **Total** | **1,108,814** |

This is a provisional candidate baseline, not a release or reclassification acceptance. The 231,452 classifier differences were measured before the verified v2 TSEL and GAMAS behavior was aligned in the current candidate. Remaining fallback differences and DATIN tier inputs absent from the snapshot are still unresolved, and this bucket pass must be rerun against the current candidate before it can support report reconciliation. Some bucket deltas also reflect upstream classification gaps as well as the owner-approved bucket rule. Preserve the stored bucket in the archive and do not bulk-update tickets from this aggregate.

## Re-measured with v2 marker and fallback behavior (2026-11-30)

The same registered snapshot was re-streamed after updating the candidate to the observed v2 GAMAS/TSEL matching and fallback behavior. All 1,108,814 rows were accounted for. Candidate bucket counts are `unknown` 564,763; `non_technical` 189,804; `kpi_proactive` 80,899; `non_kpi_unspec` 29,897; `sqm_update` 1,234; `obsolete` 72,703; and `kpi_customer` 169,514. Stored labels differ on 325,328 rows. The exact transition matrix is recorded in the private aggregate artifact; only summary counts are retained here.

The classifier now agrees with the legacy evaluator on 1,097,734 rows; the only 11,080 differences are the approved Reseller→Indibiz label change. DATIN K3, `VPN IP`, and PREMAN edge behavior were aligned to the v2 source and included in the latest full pass. The 325,328 stored-label differences are the migration reconciliation baseline for applying the owner-approved v3 rule to canonical historical rows; retain each original label in the encrypted archive. No database rows were changed. This full-history aggregate is not a current Semesta/Rekap report. Phase 4 must verify identical scoped predicates and denominators for list, summary and drilldown before publishing report counts.
