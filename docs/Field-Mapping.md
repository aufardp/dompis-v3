# Field Mapping — NOSSA (103 observed keys)

## Kebijakan v1.3 (berlaku atas seluruh dokumen)
Pemilik mengizinkan agent lokal mengakses MySQL dan PostgreSQL, read dan write. Akses aktual bergantung pada credential, jaringan, privilege dan sandbox agent; jangan mengakali kontrol. Gunakan Database-Access.md sebagai kebijakan otoritatif. Read produksi yang ringan dan write rutin terukur dalam target yang telah didaftarkan tidak memerlukan konfirmasi per query. Operasi produksi berisiko tinggi, perubahan schema produksi, bulk correction, freeze/cutover dan tindakan irreversible memerlukan persetujuan runbook khusus. Source legacy tetap read-only; database bukan source code. Discovery tidak mengubah data bisnis produksi. Semua rancangan teknis termasuk DDL, jumlah tabel/index dan alias adalah kandidat, bukan kontrak tetap. Direct matching Workzone diutamakan; buktikan keunikan global setelah normalisasi, jika ambigu gunakan pembeda yang terverifikasi, jangan menebak. Alias hanya bila terbukti diperlukan. Requirement bisnis, integritas historis, keamanan dan stack tetap wajib. Lihat Discovery-Protocol.md dan Decision-Log.md.


Each row is mapped explicitly. Separately, ADR-091 stores the complete parsed NOSSA `data[]` object in `tickets.source_payload`; a `—` below means “no typed canonical column,” not “discarded.” This sensitive snapshot stays out of normal DTOs and logs; only guarded full Semesta exports may access it. `detail.<key>` remains a possible allowlisted operational metadata key, not the source snapshot; no `detail.*` key is enabled by default. All fields default nullable unless DDL requires identity/status. Source field aliases are case-aware; conflicting aliases quarantine. Preserve leading zeros. Numeric fields accept a finite JSON number or a complete decimal string, parse strictly (never `parseFloat` on malformed input), and bind PostgreSQL `numeric` values as decimal strings.

Scope reconciliation with PRD: `service_no` is a typed exact-search key because F01 explicitly requires exact incident/service-number search; resolve the result through the normal scope predicate and do not log the input. ADR-111 permits the raw GAUL value only in the exact-ticket detail view. IOFN WHF computes its own scope-bound GAUL counts from ticket history under [the approved WHF methodology](fixed-broadband-whf.md). PII, internal actor references, and unclassified free text are retained only in `source_payload`, not copied into the hot detail projection or returned to users.

A typed storage candidate is not automatically API output approval. In particular, `summary`, `Symptom`, `Actual_Solution`, and solution/diagnostic text can contain incidental personal or infrastructure identifiers. Keep them out of ordinary list/report DTOs and logs; full Semesta export is separately owner-approved and globally gated. ADR-111 separately approves a fixed `display_details` projection and selected canonical fields for the scope-checked exact-ticket detail endpoint only. It does not expose raw `source_payload`, and it does not authorize the fields in ordinary lists, reports, exports, or SSE. SN ONT, ONT type, RX Power, and LAPUL are not in the verified V3 field map and remain unavailable.

## Semesta export allowlist

The full CSV ZIP/XLSX export uses the V2 header set: `Ticket`, `Summary`, `Reported Date`, `Owner Group`, `Customer Segment`, `Service Type`, `Witel`, `Workzone`, `Status`, `Status Date`, `Ticket ID Gamas`, `Contact Phone`, `Contact Name`, `Booking Date`, `Source Ticket`, `Channel`, `Customer Type`, `Customer Name`, `Service No`, `Incident Domain`, `Symptom`, `Solution`, `Description Actual Solution`, `Description Solution Dompis`, `Device Name`, `Worklog Summary`, `Classification Flag`, `Realm`, `TSC Result`, `SCC Result`, `SN ONT`, `Tipe ONT`, `RK Information`, `Classification Path`, `LAPUL`, `GAUL`, `ONU RX`, `Pending Reason`, `Guarantee Status`, `Status Insera`, `Status Dompis`, `Jenis Tiket 1`, `Jenis Tiket 2`, `Address`, `Flagging Manja`, `Flagging`, `Pending Dompis`, `SQM Update Reason`, `RCA`, `Sub RCA`, `Technician`, `Technician User ID`, `Closed At`, `Age / SLA`. Values are selected from v3 canonical fields first, then the latest source payload where available. Fields without a corresponding v3 or upstream source value are blank; technician and technician user ID are blank because v3 has no technician assignment feature. Closed-ticket age stops at `resolved_at`. This sensitive export requires global scope plus `sync.manage`, while the ordinary ticket scope and selected report filters still apply. CSV cells are escaped and protected from spreadsheet formula evaluation.

The separately labeled `source_zip` archive contains one JSONL envelope per ticket with its complete latest accepted `data[]` object from `/nossa` or `/nossa-closed` plus the source endpoint. It is creator-only and requires active global scope plus `sync.manage`; worker and download recheck authorization, the ordinary ticket scope/filter predicates still apply, queue/download are audited without source values, and artifacts expire after 24 hours. JSONL preserves long and nested values that a spreadsheet cell cannot reliably represent. It includes only accepted source objects retained in `tickets.source_payload`; it does not reconstruct response-level `meta` or rejected/quarantined rows.

## F01 output allowlist — owner approved 2026-12-02

The owner approved this minimal list for ticket row/detail DTOs on 2026-12-02. It is implemented locally; this approval does not imply production release authorization.

| Surface | Approved output fields |
|---|---|
| List and detail identity/status | `incident`, `status`, `lifecycle` |
| Classification | `operationalBucket`, `jenisTiket1`, `jenisTiket2`, `customerType`, `classificationFlag` |
| Times | `reportedAt`, `statusAt`, `bookingAt`; detail also `sourceUpdatedAt`, `resolvedAt`, `closedAt` |
| TTR view | `displayedMaxTtrAt`, `displayedMaxTtrSource`, `priorityCountdownAt`, `priorityCountdownState` (final untuk Closed), `priorityCountdownNearThresholdMilliseconds`, `ttrComplianceStatus`, `manjaTtrComplianceStatus` |
| Data quality | `qualityFlags` |
| Workzone path | `workzone.code`, `workzone.name`, `workzone.serviceArea`, `workzone.branch`, `workzone.region`, `workzone.area` |
| Detail, Validasi list, and Semesta table | `lastUpdatedWorkLog` (scope-checked detail endpoint; scoped list projection only when `needsValidation=true`; scoped Semesta ticket-table projection) |
| Exact-ticket detail only (ADR-111) | selected canonical detail fields plus typed `displayDetails` allowlist, returned only after incident and ticket scope checks |

The ordinary ticket DTO excludes `summary`, service number, customer name/contact, diagnostic/free text, internal ticket UUID, `workzone.id`, row-level `kpiSeg`, source-only workzone fallback, countdown bucket, live countdown state, remaining-value duplicates, and backend `version`. `lastUpdatedWorkLog` is returned by the scoped detail endpoint, scoped ticket list only when explicit Validasi is active, and scoped Semesta table. `actualSolution` is returned only by the Semesta table and approved Rekap drilldown. Both Semesta fields use the ordinary ticket read scope and are not included in exports or SSE by this table change. The UI keys rows by `incident`, displays mapped workzone code, and omits the version line. `customerType` remains because the priority marker depends on its category and the drawer displays it.

The overview aggregate still returns its separately scoped `kpiSeg` counts. This approval concerns ticket-row and detail DTOs only. Synthetic regression assertions require exact keys for both DTOs and nested workzone.

Drawer detail mengelompokkan field operasional yang diizinkan ke Ringkasan, SLA & TTR, Aktivitas, Pelanggan & layanan, dan Teknis. Ringkasan gangguan, keterangan diagnosis, serta petugas yang tercatat mengikuti allowlist detail ADR-111. Riwayat gangguan tersedia melalui endpoint terpisah yang memeriksa scope setiap tiket. Usia tiket Close berakhir pada `resolvedAt`. `closedAt` ditampilkan sebagai field sumber di Ringkasan.

| Source key | Target | Handling | Non-null sample rows* |
|---|---|---|---:|
| `Incident` | `incident` | typed column | 100 |
| `Customer_Name` | — | retained only inside `source_payload`; restricted and not exposed in any DTO | 0 |
| `summary` | `summary` | typed candidate; free-text output requires field-level review and explicit DTO allowlist | 100 |
| `Last_Work_Log_Date` | `last_work_log_at` | nullable `timestamptz` typed column | 79 |
| `last_updated_work_log` | `last_updated_work_log`, `validation_reason`, and `source_payload` | Nullable `text` typed column stores the full latest work-log text. Returned in the scope-checked ticket detail API/UI and in the scoped list only when the explicit Validasi filter is active; excluded from other list/export/report/SSE DTOs. The marker `last_updated_work_log_contains_tech_closed` supports the Validasi rule. The full source object remains in `source_payload`. | 79 |
| `Source` | `source_ticket` | typed column | 100 |
| `Segment` | `source_segment` | typed column | 100 |
| `channel` | `channel` | typed column | 99 |
| `customer_segment` | `customer_segment` | typed column | 96 |
| `service_id` | — | restricted identifier; no initial PRD use | 96 |
| `service_no` | `service_no` | typed exact-search key required by F01; enforce scope and avoid logging | 96 |
| `service_type` | `service_type` | typed column | 96 |
| `Top_Priority` | `source_payload` dan metadata internal `display_details.tselTopPriority` | Fallback untuk SITE tanpa penanda kelas pada Summary. Hanya LOW, MINOR, MAJOR, dan PREMIUM diterima. | 1 |
| `Slg` | `detail.Slg` | allowlist only if needed | 3 |
| `Datek` | `tickets.display_details.datek` | fixed detail-only operational field; returned only by the scoped ticket detail API | 2 |
| `RK` | `tickets.display_details.rkInformation` | fixed detail-only operational field; returned only by the scoped ticket detail API | 77 |
| `Technology` | `technology` | typed column | 84 |
| `Induk_gamas` | `gamas_incident` | typed column | 2 |
| `Reported_Date` | `reported_at` | typed column | 100 |
| `TTR_Customer` | `ttr_customer_raw` | typed column | 76 |
| `TTR_Nasional` | `detail.TTR_Nasional` | allowlist only if needed | 76 |
| `TTR_Regional` | `detail.TTR_Regional` | allowlist only if needed | 76 |
| `TTR_Witel` | `detail.TTR_Witel` | allowlist only if needed | 0 |
| `TTR_Mitra` | `detail.TTR_Mitra` | allowlist only if needed | 76 |
| `TTR_Agent` | `detail.TTR_Agent` | allowlist only if needed | 76 |
| `Status` | `status` | typed column | 100 |
| `OSM_Resolved_Code` | `detail.OSM_Resolved_Code` | allowlist only if needed | 0 |
| `Last_Update_Ticket` | `source_updated_at` | typed column | 100 |
| `Status_Date` | `status_at` | typed column | 100 |
| `Closed/Reopen_By` | — | retained only inside `source_payload`; restricted actor reference, not exposed | 8 |
| `Resolved_By` | — | retained only inside `source_payload`; restricted actor reference, not exposed | 8 |
| `Owner` | — | source owner/actor reference; no initial PRD use | 71 |
| `Owner_Group` | `owner_group` | typed column | 100 |
| `Workzone` | `source_workzone` | typed column | 100 |
| `witel` | `source_witel` | typed column | 99 |
| `Regional` | `source_region` | typed column | 100 |
| `Symptom` | `symptom` | typed column | 100 |
| `Solution_Segment` | `solution_segment` | typed column | 49 |
| `Actual_Solution` | `actual_solution` | typed column | 38 |
| `reportedpriority` | `detail.reportedpriority` | allowlist only if needed | 0 |
| `AssignedOwnerGroup` | `detail.AssignedOwnerGroup` | allowlist only if needed | 100 |
| `Customer_ID` | — | restricted identifier; no initial PRD use | 0 |
| `Classificationid` | `classification_id` | typed column | 100 |
| `Impacted_Site` | `tickets.display_details.impactedSite` | fixed detail-only operational field; returned only by the scoped ticket detail API | 1 |
| `RCA` | `tickets.display_details.rca` | fixed detail-only operational field; returned only by the scoped ticket detail API | 0 |
| `ReportedBy` | — | restricted reporter identity; no initial PRD use | 96 |
| `Name` | — | restricted identity; no initial PRD use | 2 |
| `Ttr_Pending` | `ttr_pending_raw` | typed column | 0 |
| `INCIDENT_DOMAIN` | `tickets.display_details.incidentDomain` | fixed detail-only operational field; returned only by the scoped ticket detail API | 15 |
| `ASSIGN_TO` | `tickets.assign_to` | typed source identifier; shown as-is in Ticket Management and Semesta. If its trimmed, lowercase value exactly matches `users.username`, append that user's `display_name`; unmatched IDs remain unchanged. Display only; no assignment actions or workflow. | 62 |
| `TKNODE` | `tickets.display_details.tknode` | fixed detail-only operational field; returned only by the scoped ticket detail API | 0 |
| `HOSTNAME` | `tickets.display_details.deviceName` | fixed detail-only operational field; returned only by the scoped ticket detail API | 81 |
| `CUSTOMER_TYPE` | `customer_type` | typed column | 70 |
| `EXTERNALSYSTEM_TICKETID` | — | external identifier; no initial PRD use | 90 |
| `ROOTCAUSE` | `tickets.display_details.rootCause` | fixed detail-only operational field; returned only by the scoped ticket detail API | 0 |
| `RESOLUTION` | `detail.RESOLUTION` | allowlist only if needed | 0 |
| `GAUL` | `tickets.display_details.gaul` | raw detail-only value; does not participate in KPI/classification | 100 |
| `TICKET_DETAILS` | — | unclassified free text; no initial PRD use | 0 |
| `C_PARENT_ID` | — | external identifier; relationship semantics not approved for local use | 100 |
| `CONTACT_EMAIL` | — | PII; no initial PRD use | 0 |
| `ISOBSOLETE` | `is_obsolete` | typed column | 100 |
| `C_RESOLVE_DATE` | `resolved_at` | typed column | 26 |
| `C_PENDING_STATUS` | `pending_reason` | typed column | 0 |
| `C_DESCRIPTION_ASSIGMENT` | — | assignment metadata; technician assignment is out of scope | 59 |
| `C_DESCRIPTION_SERVICEID` | `tickets.c_description_serviceid` | The validated NOSSA response observation captures this nullable source text; the canonical column stores it for the v2-compatible DATIN K1/K2/K3 tier rule. Historical MySQL ticket rows do not contain this field, so it remains NULL on legacy imports. The offline transactional batch writer is implemented, but the runtime endpoint-to-ticket sync is not wired or enabled. Keep it out of API/UI output. | 94 |
| `TTR_END_TO_END` | `ttr_end_to_end_raw` | typed column | 76 |
| `C_MYCX_RESULT` | `tickets.display_details.mycxResult` | fixed detail-only operational field; returned only by the scoped ticket detail API | 88 |
| `C_HOSTNAME_OLT` | `tickets.display_details.oltHostname` | fixed detail-only operational field; returned only by the scoped ticket detail API | 81 |
| `C_GUARANTE_STATUS` | `guarantee_status` | typed column | 78 |
| `C_SERVICE_CATEGORY` | `tickets.display_details.serviceCategory` | fixed detail-only operational field; returned only by the scoped ticket detail API | 0 |
| `SERVICE_IMPACT_GAMAS` | `tickets.display_details.serviceImpactGamas` | fixed detail-only operational field; returned only by the scoped ticket detail API | 0 |
| `C_BOOKING_DATE` | `booking_at` | typed column | 18 |
| `C_SLG_TTR` | `ttr_slg_raw` | typed column | 3 |
| `C_PRIORITY` | `detail.C_PRIORITY` | allowlist only if needed | 83 |
| `C_WORKING_HOUR` | `tickets.display_details.workingHour` | fixed detail-only operational field; returned only by the scoped ticket detail API | 98 |
| `C_PACKAGE` | `detail.C_PACKAGE` | allowlist only if needed | 6 |
| `C_REALM` | `realm` | typed column | 55 |
| `C_IBOOSTER_ALERT_ID` | `detail.C_IBOOSTER_ALERT_ID` | allowlist only if needed | 7 |
| `TOTAL_SERVICE_INDIBIZ` | `detail.TOTAL_SERVICE_INDIBIZ` | allowlist only if needed | 100 |
| `TOTAL_SERVICE_INDIHOME` | `detail.TOTAL_SERVICE_INDIHOME` | allowlist only if needed | 100 |
| `TOTAL_SERVICE_NODEB` | `detail.TOTAL_SERVICE_NODEB` | allowlist only if needed | 100 |
| `TOTAL_ALL_SERVICE` | `detail.TOTAL_ALL_SERVICE` | allowlist only if needed | 100 |
| `TOTAL_LIS_INDIHOME` | `detail.TOTAL_LIS_INDIHOME` | allowlist only if needed | 100 |
| `TOTAL_LIS_INDIBIZ` | `detail.TOTAL_LIS_INDIBIZ` | allowlist only if needed | 100 |
| `TOTAL_SERVICE_DATIN` | `detail.TOTAL_SERVICE_DATIN` | allowlist only if needed | 100 |
| `TOTAL_SERVICE_VULA` | `detail.TOTAL_SERVICE_VULA` | allowlist only if needed | 100 |
| `TOTAL_SERVICE_SDWAN` | `detail.TOTAL_SERVICE_SDWAN` | allowlist only if needed | 100 |
| `TOTAL_SERVICE_WIFI` | `detail.TOTAL_SERVICE_WIFI` | allowlist only if needed | 100 |
| `C_SOLUTION_DESCRIPTION` | `tickets.display_details.solutionDescription` | fixed detail-only operational field; returned only by the scoped ticket detail API | 12 |
| `C_AREA_TIF` | `detail.C_AREA_TIF` | allowlist only if needed | 99 |
| `C_DISTRICT_TIF` | `source_district` | typed column | 99 |
| `C_REGIONAL_TIF` | `source_tif_region` | typed column | 99 |
| `C_TSC_RESULT` | `tickets.display_details.tscResult` | fixed detail-only operational field; returned only by the scoped ticket detail API | 10 |
| `C_SCC_RESULT` | `tickets.display_details.sccResult` | fixed detail-only operational field; returned only by the scoped ticket detail API | 16 |
| `C_TSC_RESULT_CATEGORY` | `tickets.display_details.tscResultCategory` | fixed detail-only operational field; returned only by the scoped ticket detail API | 6 |
| `C_SLG_NCX` | `tickets.display_details.slgNcx` | fixed detail-only operational field; returned only by the scoped ticket detail API | 3 |
| `inserted_date` | `source_inserted_at` | typed column | 100 |
| `C_CTS_CAUSE` | `tickets.display_details.ctsCause` | fixed detail-only operational field; returned only by the scoped ticket detail API | 0 |
| `C_CTS_RESOLUTION` | `tickets.display_details.ctsResolution` | fixed detail-only operational field; returned only by the scoped ticket detail API | 0 |
| `JML_TIKET_ANAK_GAMAS` | `detail.JML_TIKET_ANAK_GAMAS` | allowlist only if needed | 100 |
| `C_SOLUTION_CODE` | `solution_code` | typed column | 12 |
| `TOTAL_INTERNET_INDIHOME` | `detail.TOTAL_INTERNET_INDIHOME` | allowlist only if needed | 0 |
| `C_DC_TYPE` | `tickets.display_details.dcType` | fixed detail-only operational field; returned only by the scoped ticket detail API | 83 |

*Non-null counts are raw JSON non-null, including literal null strings; not population quality rates.

## Sanitized incident-pair contract findings

The checked-in sanitized pair is a deliberately reduced fixture (36 keys in its open row and 41 in its closed row), not a complete schema or proof that omitted properties are absent from the live endpoint. It validates representative field names and types only. The owner's full sample pair additionally demonstrates these source variants:

- Same logical fields change property casing between resources: `summary`/`Summary`, `channel`/`Channel`, `customer_segment`/`Customer_Segment`, `service_id`/`Service_ID`, `service_no`/`Service_No`, `service_type`/`Service_Type`, `witel`/`Witel`, `last_updated_work_log`/`Last_Updated_Work_Log`, and `Induk_gamas`/`Induk_Gamas`.
- Two closed-resource keys contain a leading CRLF: `\r\nJML_TIKET_ANAK_GAMAS` and `\r\nTOTAL_INTERNET_INDIHOME`. Normalize these exact known key variants to the mapped names. If both a canonical and alias key occur in one row, accept only equal normalized values; conflicting values quarantine that incident. Do not trim/rename arbitrary property names.
- `TTR_END_TO_END` appears as a JSON number in the open sample and a decimal string in the closed sample. Numeric totals also appear as number/string variants. Validate JSON numeric precision before choosing the parser; decimal strings must be parsed completely and must not be routed through JavaScript `number` before binding to PostgreSQL `numeric`.
- Null-to-value changes on `C_RESOLVE_DATE`, `Closed/Reopen_By`, `Resolved_By`, and `Actual_Solution` are expected in the supplied open→closed pair. They are state changes, not field alias conflicts. `nossa_closed` also has closed-state values (`C_RESOLVE_DATE`, `C_TSC_RESULT`, `C_TSC_RESULT_CATEGORY`, `C_DC_TYPE`) that may not exist in an open record.
- The pair demonstrates open→closed only. It does not define whether fields omitted from a response are unchanged, cleared, or unavailable; the live adapter must follow the documented source contract and must not clear an existing value merely because a key is absent.

The Phase 0C alias reader handles the nine casing variants and two exact CRLF aliases listed above. It retains original scalar values for later field-specific decoding and preserves the distinction between a missing key, explicit null, and an empty string. Identical duplicate scalar values are accepted. Distinct representations such as a number and its string form are held as conflicts until a numeric equality contract is verified. The exact-incident validator rejects a row with an invalid or conflicting known alias. It returns only the incident, status and source clocks. The alias reader does not establish a storage or API exposure rule for any source field.

These findings do not establish pagination, timestamp tie ordering, closed-window completeness, or closed→open replay ordering. Keep those Phase 0C gates open until source-backed evidence exists. Fixture keys/counts above were checked locally from sanitized JSON; no live request or database access was made.

## Derived/local fields
`id` UUIDv7 local; `workzone_id` approved dimension mapping via region/witel/workzone (TIF district separate); `lifecycle` rule-derived, not endpoint-derived; `closed_at` NULL until closure timestamp rule verified; `operational_bucket`, `kpi_seg`, `jenis_tiket_1/2`, `classification_flag/path`, `flagging_manja/datin`, `sqm_update_reason`, `needs_validation`, `validation_reason`, `sla_seconds`, `ttr_deadline_at`, `ttr_comply_status` derived only from approved ported rules. For compliance, `sla_seconds` is the applicable threshold when known; `ttr_deadline_at` is reported time plus that threshold for a closed, evaluable ticket; and `ttr_comply_status` is populated only when the approved evaluator has both dates and an eligible closed ticket. Displayed Max TTR and countdown follow separate rules and are not stored in these compliance columns. If a rule/input is unavailable, leave the result NULL or retain a quality flag; do not fabricate it. `source_endpoint` records winning stream; hash covers normalized accepted upstream facts (including authorized source detail), excluding legacy-only data; compare canonical state and rule version separately. `version`, `created_at`, `updated_at` local only.

## Normalization requirements
- Exact incident trim uppercase, regex; never substitute parent or source UUID.
- Strict date parse: honor explicit offsets; interpret offsetless NOSSA `status_date`, `reported_date`, and `resolve_date` as WIB (+07:00) under the owner-approved application policy. Interpret legacy `status_date` and `booking_date` as WIB; keep the verified UTC companion as authoritative for legacy `reported_at`. Invalid values become null with a quality flag or quarantine when required. Never use the host timezone.
- Missing != explicit null; null clear only documented authoritative field. Placeholder strings handled per field; do not erase meaningful composite symptom text like `null | TECHNICAL | ...`.
- Zero numeric is not missing; boolean flags accept approved 0/1 encodings only. GAUL is deferred from initial v3: do not map it to a live typed field or KPI; preserve only the legacy MySQL value in `ticket_legacy_archive`.
- Preserve raw TTR units; do not convert or equate resolution vs closure before sign-off.
- Customer text, names, contact information, internal hosts can be sensitive even embedded in summary/logs. Redact API based on permissions, avoid storing unnecessary fields; use synthetic fixtures.

## v1.3 distinction
This mapping is for upstream only. Legacy MySQL field mapping is separate in Legacy-Field-Mapping.md. `source_endpoint`/`source_hash` are nullable for unverified legacy rows; first accepted source sets both and first_source_seen_at. Never treat legacy synced_at or generated_at as NOSSA version. Legacy archive unchanged by runtime ingestion. Local-only legacy values must survive missing fields; no implicit fallback that changes KPI meaning. Rule version/quality flags distinguish pending verification.

## v1.3 geographic resolution
`Regional` + `witel` + `Workzone` are source attributes; prefer verified direct Workzone matching; fallback to normalized exact tuple in `workzone_source_aliases` if needed. `C_AREA_TIF`, `C_DISTRICT_TIF`, `C_REGIONAL_TIF` are alternative source organizational facts, not direct parent FK. No fuzzy name match or auto-create masters/grants. Alias table explicitly approved after resolving region/branch/SA/workzone mapping. Unknown remains NULL + quality flag and privileged review; preserve source values. Resolve mapping for whole batch (single bounded query or loaded small master snapshot with version invalidation), not N+1. Never clear a known mapping because a partial payload omits an alias component; conflicting new complete mapping needs approved resolution.

## Rincian induk GAMAS

Rute detail induk melalui Monitoring GAMAS memakai izin `tickets.read` dan scope yang sama dengan daftar grup. Rute membaca Summary, kategori, RCA, solusi dan worklog dari proyeksi tiket yang telah ada untuk induk yang boleh dilihat. Daftar dan SSE tidak membawa rincian itu. Perangkat dari Summary dan TKNODE ditampilkan bersama asal informasinya tanpa mengasumsikan hubungan topologi.

`tickets.display_details.gamas` menyimpan proyeksi angka layanan, angka anak dan ID Ibooster dari NOSSA. Hitungan menggunakan bilangan bulat nonnegatif. Field yang tidak dikirim mempertahankan nilai sebelumnya. Nol eksplisit tetap nol dan nilai tidak valid menjadi kosong. Hitungan anak sumber hanya muncul untuk akses global tanpa filter wilayah. Endpoint detail tiket biasa mengecualikan objek tambahan tersebut. Tiket lama yang belum memiliki proyeksi baru dapat menampilkan rincian yang sudah tersedia.
