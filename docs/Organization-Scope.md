# Organization & Hierarchical Access — v1.3

## Kebijakan v1.3 (berlaku atas seluruh dokumen)
Pemilik mengizinkan agent lokal mengakses MySQL dan PostgreSQL, read dan write. Akses aktual bergantung pada credential, jaringan, privilege dan sandbox agent; jangan mengakali kontrol. Gunakan Database-Access.md sebagai kebijakan otoritatif. Read produksi yang ringan dan write rutin terukur dalam target yang telah didaftarkan tidak memerlukan konfirmasi per query. Operasi produksi berisiko tinggi, perubahan schema produksi, bulk correction, freeze/cutover dan tindakan irreversible memerlukan persetujuan runbook khusus. Source legacy tetap read-only; database bukan source code. Discovery tidak mengubah data bisnis produksi. Semua rancangan teknis termasuk DDL, jumlah tabel/index dan alias adalah kandidat, bukan kontrak tetap. Direct matching Workzone diutamakan; buktikan keunikan global setelah normalisasi, jika ambigu gunakan pembeda yang terverifikasi, jangan menebak. Alias hanya bila terbukti diperlukan. Requirement bisnis, integritas historis, keamanan dan stack tetap wajib. Lihat Discovery-Protocol.md dan Decision-Log.md.

Status: implementation contract for v3 scope behavior; the owner confirmed the hierarchy expansion rules. Legacy v2 grants are not automatically imported as v3 grants; imported accounts remain inactive until an authorized Superadmin assigns and reviews their v3 scopes.

## 1. Model
`area (1) → (N) region → branch → service_area → workzone`. Ticket stores one nullable workzone_id (NULL means unmapped). Each master has native UUIDv7 PK, code, name, active, created_at and updated_at; parent FK NOT NULL for non-root; code unique within parent, root code globally unique. No duplicated ancestor IDs on tickets. An authorized global Superadmin can deactivate an Area or any other unit; deactivation applies to every descendant through Workzone, while tickets and scope grants remain stored. Reactivating a parent affects only that parent; descendants must be activated explicitly from the desired level downward. Permanent deletion requires password reauthentication, exact Origin/CSRF and audit, and removes the selected subtree atomically only when every node is inactive and no grant, ticket, or other FK dependency refers to any part of it. No ticket/history/scope records are cascaded or deleted; database FK NO ACTION remains the final guard. The structural Area is non-grantable as a direct scope target, but can be deactivated; deactivation also makes its hierarchy unavailable until reactivated. Source geography raw values retained. `workzone_source_aliases` maps exact normalized (Regional, witel, Workzone) to approved workzone. REG-4/5 only. Source district/TIF names are evidence, not auto-mapping. No alias wildcard; missing tuple requires review, no auto-create.

## 2. Grants and permissions
One `user_scopes` row = one user + exactly one non-null target FK. Multiple rows allowed, even mixed levels. Unique NULLS NOT DISTINCT prevents identical grant; parent+child overlap allowed but deduped; no wildcard NULL. User role is action capability (RBAC), not geography. Authorization = authenticated active session AND permission AND scope AND requested filters. `global_scope` explicit administrative grant (not implied by role, missing grants or client request); grant changes only by authorized global superadmin at MVP; no delegated manager scope mutation until approved. Global doesn't imply PII/archive access. No users.area_id etc as second source of authorization. A user managing area A gets its active descendants, not area B. Scope of region R includes branches/SA/workzones; branch includes SA/workzones; SA includes workzones; a Workzone grant includes that Workzone only. **A user granted one Workzone does not also need a Region, Branch, or Service Area grant. Parent nodes used to navigate the hierarchy picker are navigation context only and are not saved as grants unless the Superadmin explicitly adds them.** To grant broad access, explicitly choose the desired parent level; to grant selected leaves, add only those Workzones. New children inherit effective access from an explicitly granted parent; preview affected users on every master create/move. User with mixed grants sees set union. Filters across dimensions AND/intersect, not union. No-grant user can login but gets empty list or 403 for restricted actions. Unknown tickets and inactive hierarchy excluded from ordinary reports; explicit remediation permission + approved global scope for review, separate endpoint, audit. Inactive flag does not delete history; historical access/report coverage changes documented. Default history grouping = current master path; effective-dated structure not MVP. **Legacy user scope tables and profile location fields are discovery evidence only; do not automatically copy them into v3 `user_scopes`.**

## 3. Examples (synthetic)
Area A contains R1/R2, R1 contains B1/B2, B1 contains SA1/SA2, SA1 contains W1/W2, SA2 contains W3. R2 contains W4 via its own branch/SA; B2 contains W5 via its own SA. Area B contains W6 via its own chain.

| User grants | Effective workzones |
|---|---|
| Area A | W1,W2,W3,W4,W5 |
| R1 | W1,W2,W3,W5 |
| B1 | W1,W2,W3 |
| SA1 | W1,W2 |
| W1 | W1 (no Region/Branch/Service Area grant required) |
| W1 + W4 | W1,W4 |
| B1 + W1 | W1,W2,W3 (no duplicate) |
| none | none |
| global explicit | all active mapped workzones, including W6 |

The owner confirmed Region, Branch and Workzone grants follow this hierarchy. An authorized Superadmin sets each grant in User Management. Ancestors shown to navigate to a Workzone are not implicitly selected or granted. A ticket filter applies only inside the user's assigned locations. A Branch grant cannot include a sibling Branch under the same Region. A Workzone grant cannot include even the Workzone next to it in the same Service Area. The regression test covers those boundaries and the Service Area level.

## 4. Query contract
Example parameterized SQL for non-global request; $1 user UUID derived from session (not client). Validate action permission/session before query; in same transaction for consistency, re-check current permission/scope version where needed. The optional filters below are examples; build only supplied predicates using validated UUID bindings in Drizzle, not arbitrary SQL. Use `EXISTS`/semi-join, not ticket-to-grants fanout.

```sql
WITH allowed AS (
 SELECT w.id
 FROM workzone w
 JOIN service_area sa ON sa.id=w.service_area_id
 JOIN branch b ON b.id=sa.branch_id
 JOIN region r ON r.id=b.region_id
 JOIN area a ON a.id=r.area_id
 WHERE w.is_active AND sa.is_active AND b.is_active AND r.is_active AND a.is_active
   AND EXISTS (
     SELECT 1 FROM user_scopes g
     WHERE g.user_id=$1::uuid AND (
       (a.is_scope_grantable AND g.area_id=a.id) OR g.region_id=r.id OR g.branch_id=b.id
       OR g.service_area_id=sa.id OR g.workzone_id=w.id
     )
   )
   -- Append only supplied filter predicates on a/r/b/sa/w IDs.
)
SELECT t.id,t.incident,t.status,t.reported_at,t.workzone_id
FROM tickets t
WHERE t.workzone_id IN (SELECT id FROM allowed)
  AND t.lifecycle='open' AND t.reported_at IS NOT NULL
ORDER BY t.reported_at DESC,t.id DESC
LIMIT 50;
```
Global uses the same active dimension query without grant EXISTS only when server authorizes global explicitly; never arbitrary `WHERE TRUE` bypass. For leaf-only detail use same scope predicate; 404 outside scope. For list pagination add tuple cursor predicate. For reports group by joined master IDs after scope; never join grants into result multiplicity. Measure narrow, medium and broad plans; small hierarchy scan is reasonable. One hierarchy resolver shared by list, detail, filters, counts, export and reports. Cursor binds filter/sort/scope fingerprint and signed scope version. Do not persist per-user expanded workzone rows for every ancestor unless profiling proves necessary.

## 5. Admin and revocation
Proposed endpoints scoped hierarchy GETs, privileged CRUD, guarded permanent delete, and GET/PUT user grants with optimistic scope_version check. Permanent delete is limited to inactive, unreferenced units and follows ADR-109. In grant transaction lock user, validate target exists and active ancestry, diff and audit, increment scope_version, revoke or invalidate active access. Prevent self-escalation and last global security admin lockout; require reauth for sensitive changes. Master edits serialized, preview effective scope/rollup changes, explicit approval; transaction updates hierarchy/alias and audit, increments all affected users' scope_version (all users initially acceptable for rare change). On hierarchy move all existing grants follow current ancestry automatically; compare before/after, no surprise access. Alias changes use reviewed correction job with ticket writer lock; no alias auto-discovery. Avoid permission caches initially; reauthorize every request; SSE sends generic revision only, terminate/revalidate at heartbeat; export per chunk; invalidate signed cursor/UI cached data. Existing in-flight response cannot be recalled; bound duration and recheck scope version before emitting sensitive result. Audit no raw customer data.

User Management can search an active Workzone directly without choosing its Area, Region, Branch, or Service Area. The case-insensitive search matches a code or name prefix, returns at most 50 rows per keyset page, and includes the hierarchy path in each option to disambiguate duplicate names. Only the selected Workzone ID is submitted as the grant. Other scope levels continue to use parent navigation to browse their children. The direct search does not include inactive Workzones or Workzones under an inactive ancestor.

### Structural Area migration guard

The structural Area represents a parent for legacy Regions. A separate marker controls whether an Area can become a scope grant target. The isolated probe used `areas.is_scope_grantable` defaulting to true and set the structural parent to false. Runtime admin forms and write endpoints should leave this marker outside editable fields. Deactivating the structural Area is allowed, but also deactivates its full descendant tree and makes that tree unavailable until explicitly reactivated from the desired level down.

| Path | Required behavior |
|---|---|
| Scope picker in `GET /api/admin/scope-options` | Keep the structural parent in the Area navigation list and mark it non-selectable as a grant. Region lookup continues to accept its parent ID. Workzone grants use the direct searchable lookup documented above and do not require selecting any ancestor. |
| User create and scope replacement | Reject a direct structural Area target in `activeScopeTargetsExist` inside the existing admin transaction. Preserve new Region, Branch, Service Area and Workzone grants below it. Apply the same validation to migration writes. An invalid target must leave all prior grants unchanged. |
| Runtime ticket access | Apply the marker to the direct Area match within the shared scope predicate. Ignore injected structural grants. Keep global Superadmin and exact descendant grants, and retain the existing active-path and capability checks. |
| Child-create and reparent impact | Exclude structural Area grants from the affected-user set, scope labels and preview fingerprint, and use the same predicate when applying the mutation. Preserve global and exact descendant impact. |
| Organization navigation | Keep the Area visible as a hierarchy node and allow its active descendants to be browsed independently from grant eligibility. |

The PostgreSQL probe used three Workzones, two under the structural Area and one under a business Area. An injected structural-only grant yielded zero Workzones. A user with that invalid grant and overlapping legitimate Region/Workzone grants received exactly one Workzone. A normal Area grant reached its valid leaf. Explicit global access reached all three. An unscoped user got zero. The SELECT eligible to populate direct Area grant targets returned only the business Area, while both Regions under the technical parent remained browsable. This verifies the database predicate shape and candidate marker. The application now enforces this marker in scope writes, ticket authorization, scope options, child impact and reparent impact. The UI uses the Area option grantability flag to disable direct selection while preserving Region navigation. The migration runner must still create the technical parent as non-grantable and validate its imported grants. The database migration must precede loading the updated application. A PostgreSQL upgrade test applied migration 0005 after a business Area was already present and verified that the Area stayed grantable. API regression tests also verified that saved structural grants stay out of child and move previews and do not cause an unrelated scope-version change.

Authenticated Chromium QA on a disposable PostgreSQL instance verified the complete picker flow. At Area level the structural option and its add action were disabled. At Region level, the same parent could be selected for navigation and its Region was added and persisted for a synthetic Officer. Editing the account preserved that Region and added a valid business Area. Reloading the account detail returned both grants.

## 6. Acceptance tests
Synthetic multi-area tree; each level, union overlapping, disjoint leaves, empty/disabled grant, duplicate and invalid FK/NULL constraints, explicit global, global without PII permission, client forged scope, cross-sibling report/detail/export/SSE, nested filter intersection, unauthorized admin mutation, reparent and revocation, cursor tampering/version mismatch, unmapped ticket isolation, alias collision. Compare rollups to distinct ticket membership at every level; compare effective workzones per migrated user; assert no unapproved widening. Benchmark using actual generated SQL on staging. No runtime validation done in blueprint.
