# Data Contract — QOSMIC Metabase Bridge v1.0

## Kebijakan v1.3 (berlaku atas seluruh dokumen)
Pemilik mengizinkan agent lokal mengakses MySQL dan PostgreSQL, read dan write. Akses aktual bergantung pada credential, jaringan, privilege dan sandbox agent; jangan mengakali kontrol. Gunakan Database-Access.md sebagai kebijakan otoritatif. Read produksi yang ringan dan write rutin terukur dalam target yang telah didaftarkan tidak memerlukan konfirmasi per query. Operasi produksi berisiko tinggi, perubahan schema produksi, bulk correction, freeze/cutover dan tindakan irreversible memerlukan persetujuan runbook khusus. Source legacy tetap read-only; database bukan source code. Discovery tidak mengubah data bisnis produksi. Semua rancangan teknis termasuk DDL, jumlah tabel/index dan alias adalah kandidat, bukan kontrak tetap. Direct matching Workzone diutamakan; buktikan keunikan global setelah normalisasi, jika ambigu gunakan pembeda yang terverifikasi, jangan menebak. Alias hanya bila terbukti diperlukan. Requirement bisnis, integritas historis, keamanan dan stack tetap wajib. Lihat Discovery-Protocol.md dan Decision-Log.md.


Source: owner-supplied summary of Metabase Bridge API OAS 3.0 dated 25 Nov 2026; supplied 100-row `/nossa` sample and same-incident lookup samples from `/nossa` and `/nossa-closed`. The original versioned OAS file is not present in this repository, so the exact document revision/hash and full schema cannot be independently rechecked here. The original discovery was based on supplied evidence. A later owner-authorized live probe is recorded below.

## Endpoints
Base URL `https://qosmic.solusee.id/api/metabase-bridge`; server-side Bearer API key. Scope fixed REG-4 and REG-5. GET `/nossa` and `/nossa-closed` only. `/ticket-by-service` documented but excluded by product scope. Search service_no in local database.

| Parameter | Contract |
|---|---|
| incident | exact, letters/numbers/-/_, max 32; fallback GAMAS parent returns children |
| status | exact status, omit for ingestion |
| date_from/date_to | inclusive Status_Date, YYYY-MM-DD or YYYY-MM-DD HH:mm:ss; date-only upper covers whole day |
| limit | default 100, max 1000 |
| offset | max 5000 |
| closed date window | default 7 days, max 31 days without incident |
| closed history floor | 2026-01-01 for non-incident scans; earlier date clamped, wholly earlier range 422 |
| rate | documented 50/min/key, configurable; local start 20/min, increase only after approval and measurement |

`ORDER BY Status_Date DESC` is not a total order when timestamps tie. No server cursor or secondary sort documented. `meta.count` is interpreted as page count, observed as 100 in the 100-row sample; do not assume it is a total. Resource evidence differs by supplied artifact: the 100-row `/nossa` sample contains `resource=nossa` even for rows whose status is closed, while the owner's incident lookup on `/nossa-closed` returns `resource=nossa_closed`. Preserve the endpoint requested and observed resource as provenance; do not derive lifecycle from either label. No other resource alias is verified. `filters` is an object in the owner incident samples and OAS, while a no-filter sample used `[]`; accept only those documented shapes and validate according to request mode. `is_induk`, `matched_by`, and `induk_gamas` are optional; validate when present. `generated_at` is envelope time, never row version.

## Errors
401 stop stream and alert; 422 reject parameters/no blind retries; 429 respect Retry-After (seconds), pause shared budget; 502 bounded retry with jitter; network/503/504 similarly bounded. HTTP 200 with ok=false or malformed envelope fails window. No upstream request in browser or API request path.

## Observations
100-row sample: 100 distinct incident IDs, union 103 keys. Status distribution: BACKEND 56, ANALYSIS 16, CLOSED 11, MEDIACARE 10, FINALCHECK 4, RESOLVED 3. REG-4 41 / REG-5 59. Every row in that sample has `resource=nossa`, including CLOSED statuses. The separate owner incident lookup pair returns `resource=nossa` for the open request and `resource=nossa_closed` for the closed request. Stream/resource labels are not a lifecycle contract. `C_RESOLVE_DATE` appears even in a non-CLOSED status in the 100-row sample; it is the owner's selected compliance comparison field, but no automatic closed timestamp alias is inferred from it. `Last_Update_Ticket` and `Status_Date` must be retained separately; neither `inserted_date` nor `generated_at` is a safe modification cursor.

TTR fields contain decimals, strings (including .085), zero and null. Preserve their numeric value without assigning a seconds/hours unit unless a UI/use contract requires that semantic. `C_SLG_TTR` unit unknown. The samples represent numeric values as both JSON numbers and decimal strings; parse complete decimal strings strictly, reject malformed/non-finite values, bind PostgreSQL `numeric` using decimal strings, and validate JSON parser precision before implementation. Owner samples show explicit `+07:00` offsets on report/resolve/status fields and an offsetless `C_BOOKING_DATE`. The owner later approved the v3 policy: interpret offsetless NOSSA/NOSSA-closed `status_date`, `reported_date`, and `resolve_date` as WIB (`Asia/Jakarta`); continue applying WIB to offsetless booking; honor explicit offsets and preserve exact raw source text in the encrypted archive. This application policy does not claim the provider has published a formal timezone specification. Source numeric segment 1/2/3 is not equivalent to KPI segment without rules. `C_PARENT_ID` UUID is external metadata, not local PK or necessarily GAMAS parent; `Induk_gamas` is explicit source GAMAS reference.

The supplied incident pair demonstrates case variants between `/nossa` and `/nossa-closed` for `summary`, `channel`, `customer_segment`, `service_id`, `service_no`, `service_type`, `witel`, and `last_updated_work_log`. The closed row also contains two property names with a leading CRLF (`JML_TIKET_ANAK_GAMAS` and `TOTAL_INTERNET_INDIHOME`). Recognize only these observed aliases listed in [Field Mapping](Field-Mapping.md), including those exact CRLF-prefixed names. Reject or quarantine collisions created by normalization; do not apply broad case folding, whitespace trimming, or key rewriting to arbitrary unknown fields. This fixture-specific compatibility rule is not evidence that every upstream response contains malformed keys.

## Owner-authorized live probe — 2026-11-29 WIB

The owner approved at most 12 GET requests and 10 per minute. Exactly 12 requests returned HTTP 200 with valid object envelopes, spaced by at least 6.2 seconds between starts. No retry, mutation, credentials, incident identifiers, or raw payloads are included in the evidence below.

| Check | Observed result |
|---|---|
| Supplied incident lookup | `/nossa` returned zero rows, while `/nossa-closed` returned one matching closed row. This checks endpoint behavior at observation time. There is no captured reopen. |
| Closed day window | With limit 3, offsets 0 and 3 returned three distinct incidents each, with zero overlap. Repeating offset 0 returned the same incident order. The larger sample returned 40 distinct closed incidents in nonincreasing `Status_Date` order. |
| Equal-second inclusive bounds | A start and end set to the same WIB second returned a record at that second. A separate equal-second window contained at least two distinct incidents. With limit 1, offsets 0 and 1 returned different incidents at the same second. Repeating offset 0 returned the same first incident in this test. |
| NOSSA page offsets | Calls at offsets 0 and 3 each returned three records. The first contained three open statuses, and the later page contained two open and one closed. Keep endpoint and lifecycle separate. These calls were observed at different times and were not compared for overlap. |
| Pagination metadata | All probes reported the requested limit and offset. Within this sample, `meta.count` equaled the number of returned rows. |
| Source time fields | All sampled nonempty status timestamps arrived with offsets. Where both status and last-update timestamps were parsed, no difference was observed at second precision. Two responses had a booking value without an explicit offset. This does not prove booking timezone or make either clock an authoritative version. |

The observed ordering and boundary results apply only to the queried windows. The probe cannot establish snapshot stability across concurrent updates, complete coverage near the offset ceiling, or dense-tie termination. ADR-068 settles v3 row writes by processing order, so authoritative source-clock ordering is not a write gate; it remains useful diagnostic data. Keep coverage unadvanced when completeness cannot be established. A stronger upstream contract or corroborating evidence remains necessary for scan-completeness claims.

## Owner-authorized follow-up probe — 2026-12-02 WIB

The owner approved at most 6 GET requests in 5 minutes to validate boundary and pagination behavior. Five requests returned HTTP 200 with valid page envelopes. One initial sandbox transport attempt failed before receiving an HTTP response; it was conservatively counted against the six-operation cap. No retries were made, and only pagination/date metadata was retained; no incident IDs, source rows, or credentials were printed or written.

| Check | Observed result |
|---|---|
| Closed day window, 2026-11-29 | At `limit=3`, `offset=0` and `offset=3` each returned 3 rows; `meta.count`, `meta.limit`, and `meta.offset` matched each page. The observed resource was `nossa_closed`. The offset-3 page's three `Status_Date` values were nonincreasing. |
| Repeated page start | Repeating `offset=0` returned 3 rows and the same first `Status_Date` as the earlier offset-0 response. Incident identity/order was not retained for comparison. |
| Exact-second inclusive boundary | For `date_from=date_to=2026-11-29 23:59:15`, `limit=1`, `offset=0` returned one row whose `Status_Date` was exactly that second. `offset=1` returned zero rows. This window did not contain a second row at that timestamp. |

This sample confirms request/page metadata correlation and one inclusive exact-second result. It does not prove stable incident ordering across repeated requests, dense-tie pagination, completeness near the offset ceiling, or coverage under concurrent updates. Keep checkpoints ineligible; the Phase 3B completeness gate remains open.

An executable offline counterexample demonstrates the remaining coverage risk. A list starts as A, B, C, D and the client reads A and B. A leaves the window before the next request. The list is now B, C, D, so offset two returns only D. The scan sees a short final page and zero duplicates while missing C. This is a property of offsets over a changing list. Stable ordering alone does not prevent it. A source snapshot, a compatible immutable-key cursor, or another upstream confirmation of complete coverage is needed before advancing a durable coverage watermark.

## Release gates

The legacy application's two update modes are traced in [Technical Debt Audit](Technical-Debt-Audit.md#incident-update-rules-in-dompis_v2). Those are historical implementation facts. For v3, the owner's later ADR-068 supersedes timestamp-based rejection: any valid changed observation for the same incident refreshes the full canonical row in serialized processing order, even when `Last_Update_Ticket` is older/equal/missing/invalid. Provider-side pagination completeness during live mutation remains unproven; the scanner must not advance coverage when it cannot establish a complete window.

The Phase 0C exact incident response validator in `packages/contracts/src/nossa-incident-response.ts` checks the expected resource, lookup mode, incident filter, returned incident and page metadata against a request. The sanitized owner pair and synthetic negative cases exercise it. The narrow result retains status and the two source clock fields separately, with missing and explicit null distinguishable. An empty exact lookup yields no observation. A GAMAS fallback or multirow result needs its own separately validated handling. This validator is isolated from the worker. The full-row refresh decision is tested separately in `packages/contracts/src/nossa-ticket-refresh.test.ts`; provider pagination/window completeness remains open.

The owner-provided sanitized incident pair already supplies a closed response and demonstrates the open→closed endpoint shape change; do not request that pair again. A sanitized closed→open response may improve parser coverage but is no longer an owner decision gate; the lifecycle transition is synthetic-tested. Closed-window completeness and stable pagination still need provider evidence before reporting a completed historical scan. ADR-066 records offsetless booking as WIB compatibility behavior. Owner lifecycle taxonomy and compliance inputs/comparison are already recorded in ADR-048/050/052 and PRD AC09; fixtures validate mapping/replay, not reopen those decisions. Preserve upstream `TTR_Customer`/`TTR_END_TO_END` values without assigning units; determine unit/rounding only if v3 displays or consumes them. Test multiple pages and dense same-second timestamps using synthetic fixtures; no live call without a separate approved runbook. Under ADR-079, a present JSON null clears a nullable mapped source field; an omitted key preserves the stored value. Do not publish unverified KPI as zero or compliant. Original samples contain customer identifiers and free text; deliberately excluded from distributable blueprint.

## v1.3 historical coverage
API bulk history floor is not a data retention floor for local PostgreSQL. Existing pre-2026 data must be migrated from MySQL if eligible; do not delete it or label it verified by NOSSA. Legacy incident VARCHAR(100) may exceed upstream lookup limit; do not call endpoint for incompatible identifiers. The sanitized owner-supplied open/closed incident fixture is available; the remaining source gates are closed→open/version ordering and pagination/window completeness. Offsetless NOSSA timestamps use the owner-approved WIB policy in ADR-074; the formal provider timezone contract remains undocumented. Owner lifecycle and compliance rules are recorded separately and are not pending repeat approval.

## v1.3 boundary
New top-level area/region hierarchy is internal master data; upstream remains fixed REG-4/REG-5 and no additional endpoint. `Regional`, `witel`, `Workzone`, TIF fields do not define trusted application authorization. Verify aliases with owner; do not send internal area IDs to upstream or assume organization name maps automatically.
