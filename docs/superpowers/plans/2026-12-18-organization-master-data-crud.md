# Organization Master Data Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax so progress can be tracked.

**Goal:** Extend the existing Organization Management feature so an authorized administrator can inspect, add, edit, activate, and deactivate Area → Region → Branch → Service Area → Workzone records without weakening scope, ticket mapping, audit, or history guarantees.

**Architecture:** Extend the existing SvelteKit `/admin/organization` experience and Elysia organization APIs. Keep the existing child-creation impact preview and organization-move workflow; add a unified master-data list/detail/edit flow and transactional mutation endpoints. Permanent deletion is limited to inactive units with no children or protected references. Organization IDs stay stable, and ticket facts continue to reference `workzone_id`.

**Tech Stack:** Svelte/SvelteKit, strict TypeScript, Elysia, Drizzle ORM, PostgreSQL, existing session/permission/CSRF/reauthentication/audit utilities.

**Spec:** This plan follows `docs/Organization-Scope.md`, `docs/Security.md`, `docs/Design-System.md`, the current `apps/api/src/organization-impact.ts`, `apps/api/src/organization-move.ts`, and the existing organization administration pages. The current UI already supports child creation with an affected-user preview; movement has a separate preview/confirmation route. This work should extend those flows, not create a second administration module.

## Global Constraints

- Require authenticated active session, `organization.read` for browsing, and `organization.manage` plus explicit global scope and active superadmin status for mutations. Recheck actor, permission, scope and parent state inside each mutation transaction.
- Require exact Origin, CSRF validation and password reauthentication for sensitive mutations, following the existing organization endpoints.
- Preserve UUID identity and ticket history. Permanent deletion is allowed only for inactive, unreferenced units after reauthentication; never cascade ticket/scope data or regenerate IDs. Use active/inactive state for retirement.
- Enforce parent-child ordering. An active node must not be placed under an inactive parent; do not silently activate or deactivate descendants. If the existing policy does not define a safe operation for a requested state transition, reject it with a clear conflict and require the administrator to resolve descendants first.
- Preview the effective user/scope impact before create, move and deactivation. Bind confirmation to a short-lived signed preview token and revalidate the exact impact in the serialized transaction. A changed or expired preview must fail closed.
- Keep hierarchy matching deterministic. Preserve raw ticket geography. Do not auto-create hierarchy rows from ticket facts or guess aliases. Before allowing code changes, inspect whether direct workzone matching or approved aliases rely on that code; block a code change that would make source mapping ambiguous or unreviewed.
- Audit actor, operation, target ID, safe before/after hierarchy values, and impact counts; never log passwords, tokens, or ticket/customer payloads. Increment scope versions and invalidate affected sessions/streams as required by the existing policy.
- Do not add schema columns, aliases, indexes, or new infrastructure unless code/schema discovery proves they are needed. Any migration must have a tested rollback/forward-safety story and must not be run against production in this task.
- Do not change ticket membership, status, bucket, classification, or source fields as a side effect of hierarchy administration.

## Review Focus

- UI shows the selected hierarchy path clearly, distinguishes inactive nodes, and never presents a destructive delete action.
- API authorization is authoritative; forged IDs, stale previews, inactive parents, cross-scope requests, and duplicate codes fail safely.
- All mutations are transactional and audited; affected-user session/scope invalidation is complete and bounded.
- Workzone code edits cannot silently break direct matching or create ambiguous normalized mappings.
- Existing create and move flows continue to work, and all hierarchy reads used by scope pickers remain consistent with active-path policy.
- No user is granted access just by navigating the hierarchy. Parent navigation is not an implicit persisted scope grant.

## Current Behavior To Preserve

- `apps/web/src/routes/admin/organization/+page.svelte` has the child-create flow, parent selectors, affected-user preview, and reauthentication.
- `apps/api/src/organization-impact.ts` exposes child-impact preview and child creation with CSRF, reauthentication, transaction-level authorization checks, an impact token, and audit.
- `apps/web/src/routes/admin/organization/move/+page.svelte` and `apps/api/src/organization-move.ts` provide move preview/confirmation and scope-impact handling.
- The five hierarchy tables already have UUID IDs, parent FKs for non-root levels, `active`, and per-parent code uniqueness. Start without a schema migration unless implementation discovery identifies a required missing invariant.

## Proposed UI/UX

### Organization Management main page

- Use one page with level tabs/filters: Area, Region, Branch, Service Area, Workzone. Keep the existing page title and visual language.
- The list supports search by code/name, parent-path filters, active/inactive filter, cursor pagination, and columns for code, name, parent path, status, and last-updated date. Show counts only when backed by a defined API result; do not imply totals from a limited page.
- Selecting a row opens a detail panel (side panel on desktop, full-height sheet/dialog on narrow screens) with its full Area → Workzone breadcrumb, status, direct children count, mapped-ticket count only if a safe scoped count is implemented, and available actions.
- Actions: “Tambah turunan” opens the existing child-create flow with the selected node prefilled as parent; “Edit” opens a form; “Pindahkan” links to the existing move preview; “Nonaktifkan” or “Aktifkan” invokes a state-transition impact preview. Inactive nodes may show “Hapus permanen” only if API proves they have no children or protected references; confirm by password and recheck all guards transactionally.
- Create/edit form fields: level, parent selector (except Area), code, name, and active state only in the explicit activation workflow. Show immutable UUID and created/updated metadata as read-only details, not editable controls.
- For edit, show a before/after hierarchy summary. Parent changes must route through the existing move preview/confirm flow, not a plain form save. Separate descriptive name edits from code edits so code mapping impact is explicit.
- Deactivation confirmation modal summarizes the selected node, active descendants, affected users/grants, and any ticket/reference counts the API can prove. If impact cannot be enumerated or preview token is stale, disable confirmation and ask for a fresh preview. Require reauthentication at final confirmation.
- Use clear states: loading skeleton, no results, no children, inactive node, validation conflict, stale preview, permission denied, and retryable service error. Keep focus in dialogs, support Escape where safe, provide visible keyboard focus, and announce mutation outcomes accessibly.
- Mobile layout stacks filters/list/detail; destructive-looking inactive actions use warning styling but remain labeled “Nonaktifkan”. Preserve horizontal scrolling or responsive card rows for dense hierarchy tables.

### API and system behavior

- Add a list/read contract that can return active and inactive hierarchy nodes for authorized administrators, including stable IDs, level, parent ID/path, active state, and timestamps. Keep ordinary scope option endpoints restricted to eligible active nodes.
- Add a detail read contract, or extend the list result only if it can return the full ancestor path without unbounded fanout.
- Add edit and active-state transition routes with level-specific validated schemas. Avoid a generic dynamic SQL table selector; map each level to explicit Drizzle table/column operations.
- Normalize and validate submitted codes consistently with existing creation behavior, enforce the current uniqueness constraint, and map unique violations to a stable conflict response. Preserve case/trim behavior documented by source-matching rules; do not introduce a different canonicalization rule without fixture evidence.
- For name edits, update only the selected master row and audit before/after values. For code edits, additionally check source matching and alias dependencies; if no deterministic, reviewed migration path exists, return a stable `organization_code_change_requires_review` conflict.
- For deactivation, calculate descendants and effective user impact; prevent deactivation while active descendants remain unless an explicitly approved descendant transition model is established. Do not cascade status changes. Activation requires an active parent, except root Area.
- For any change affecting user scope resolution, lock/serialize using the existing admin writer lock, re-evaluate affected users and scope versions in the same transaction, revoke/invalidate sessions and emit the existing generic revision notification. Ensure the impact token fingerprint includes the relevant node/descendant state, not only a count.
- Use the existing audit and security helpers, stable error codes, no-store responses, and least-privilege DB writer boundaries. Do not expose ticket PII in organization preview APIs.

## Implementation Tasks

### Task 1: Lock the current contract and hierarchy invariants

**Files:** `docs/Organization-Scope.md`, `docs/Security.md`, `packages/db/src/schema.ts`, migrations/source mapping code, `apps/api/src/organization-impact.ts`, `apps/api/src/organization-move.ts`.

- [ ] Trace all current hierarchy reads, scope resolution, workzone matching, and alias lookups. Record whether any code edit can change matching for future NOSSA ingestion.
- [ ] Confirm current database unique constraints and FK delete behavior for all five levels; identify whether uniqueness is case-sensitive and what normalization existing matching applies.
- [ ] Confirm current session invalidation, `sync_revision`/event notification, audit, and admin serialization mechanisms. Use these mechanisms; do not invent parallel ones.
- [ ] Write synthetic fixtures for the five-level tree and edge cases used in later tests. Do not use production/customer records as fixtures.

**Acceptance:** implementation decisions use one documented source of truth for parent/activity rules, matching, impact, and audit; unresolved code-mapping semantics block code mutation rather than guessing.

### Task 2: Define validated organization-admin DTOs and database operations

**Files:** `apps/api/src/organization-admin.ts` (new if it cleanly owns CRUD), `apps/api/src/app.ts`, `packages/db/src/organization.ts` (only if a reusable repository boundary is needed), API unit tests.

- [ ] Define strict request/response types for level, filters, paginated rows, detail path, update fields, and activation preview.
- [ ] Implement explicit per-level query/mutation branches for `areas`, `regions`, `branches`, `serviceAreas`, and `workzones`.
- [ ] Support cursor pagination with deterministic `id` tie-break/order; validate parent IDs and return full canonical path.
- [ ] Include inactive rows in admin list/detail while keeping regular scope selectors governed by their current active-path semantics.
- [ ] Map unique/FK/activity conflicts to stable API error codes; avoid leaking SQL or sensitive data.
- [ ] Wire routes into `apps/api/src/app.ts` without changing unrelated route behavior.

**Acceptance:** unauthorized requests are denied by API; all five levels have deterministic list/detail results; the UI never needs to synthesize parent paths from untrusted client state.

### Task 3: Add transactional edit and active-state mutations

**Files:** organization API module, `apps/api/src/organization-move.ts` if shared transaction helpers are appropriate, organization API integration tests.

- [ ] Implement name edits with stable IDs, reauthentication, exact Origin/CSRF, transaction serialization, and audit before/after.
- [ ] Implement guarded code edits only after Task 1 proves a safe deterministic mapping policy. Enforce uniqueness and preserve ticket FKs/history. If mapping dependency cannot be safely updated, reject code edits with a review-required conflict.
- [ ] Keep reparenting exclusively on the existing move-preview and move-confirm route.
- [ ] Implement activation/deactivation preview and confirmation. Preview active descendants, users whose effective access changes, and available reference counts; bind the payload to a short-lived token/fingerprint.
- [ ] Implement permanent deletion of an inactive subtree. Require password reauthentication, API authorization, per-node audit in the delete transaction, and reject any scope/ticket/foreign-key dependency. Never cascade into tickets, scope grants, or history.
- [x] Deactivation applies to every descendant through Workzone. Reactivation applies only to the selected node so descendants remain inactive until explicitly enabled; no active descendant can remain under an inactive parent after the cascade.
- [ ] Revalidate actor, permission, node, parent, descendants, preview fingerprint, and impact under the transaction lock before commit.
- [ ] Increment scope versions, invalidate access, emit generic revision notification, and append audit atomically for scope-affecting transitions.

**Acceptance:** stale or forged previews cannot commit; no mutation broadens or silently removes scope; FK-referenced records remain intact; audit and invalidation match the committed mutation.

### Task 4: Extend the Organization Management page

**Files:** `apps/web/src/routes/admin/organization/+page.svelte`, optionally focused components under `apps/web/src/lib/components/admin/organization/`.

- [ ] Add hierarchy level filter, active-state filter, search, cursor pagination, and selectable rows using the new admin API.
- [ ] Add a detail panel showing canonical ancestry and status, with clear links to child creation and the existing move page.
- [ ] Add edit form for supported fields with explicit before/after values; direct parent changes link to the existing move workflow.
- [ ] Add activation/deactivation preview and confirmation modal with impact summary, reauthentication, stale preview handling, and accessible focus behavior.
- [ ] Keep the current child-creation preview flow and its behavior; connect “Tambah turunan” to its existing form/context.
- [ ] Add responsive layout, keyboard behavior, loading/empty/error/success states, and prevent double-submit while saving.

**Acceptance:** administrator can inspect and manage every level without leaving the hierarchy context; mobile and keyboard flows remain operable; unsupported or unsafe code changes are clearly explained and cannot be submitted.

### Task 5: Regression, authorization, and data-integrity coverage

**Files:** organization API unit/integration tests, `apps/web` component/page tests if established patterns exist, `docs/Organization-Scope.md` only for confirmed policy changes.

- [ ] Test list/detail for each level, parent-path correctness, inactive visibility in admin only, pagination without duplicates, search escaping, and duplicate-code conflicts.
- [ ] Test create compatibility, name edit, safe/blocked code edit, move compatibility, activation and deactivation previews, stale impact, active-descendant rejection, FK retention, and no cascade.
- [ ] Test unauthorized role/global scope, permission changes during preview, wrong password, Origin/CSRF failure, guessed IDs, stale session/scope versions, and audit redaction.
- [ ] Test mixed/overlapping grants and ensure navigation never persists an implicit grant. Verify affected users are invalidated exactly as documented.
- [ ] Run only on a disposable PostgreSQL database with synthetic hierarchy/users/tickets; do not execute production SQL or migration as part of implementation verification.

**Acceptance:** tests prove API authority, stable historical references, zero unapproved scope widening, and compatibility with the existing create/move flows.

### Task 6: Documentation, rollout, and handover

**Files:** `docs/Organization-Scope.md`, `docs/Security.md`, `docs/Handover.md`, relevant admin/API documentation.

- [ ] Document final API contracts, activity transition rules, code edit policy, audit events, and rollback/recovery procedure based on implemented behavior.
- [ ] If schema change is proven necessary, add a numbered migration and a safe rollback/forward plan; do not run it against production.
- [ ] Append a handover entry with changed files, checks actually run, limitations, and deployment prerequisites. Do not claim production readiness or deployment.
- [ ] Review the final diff for accidental PII/secrets, authorization bypass, unrelated edits, and generated artifacts.

**Acceptance:** docs agree with implementation; production rollout has an explicit migration/backup and single-runtime-process restart plan if required; all unverified gates are stated.

## Risks and Decisions to Resolve During Implementation

- **Workzone code dependencies:** code is used for source matching and may be represented in approved aliases. Treat as immutable until source matching and references prove a safe edit contract.
- **Deactivation effects:** inactive ancestry changes ordinary visibility and scope resolution. Preview and transactional invalidation are mandatory; do not cascade or silently unmap tickets.
- **Large hierarchy lists:** workzone inventory may be large. Use bounded keyset pages and server filters; inspect query plans before proposing new indexes.
- **Existing page coupling:** child creation and move already have distinct preview/token protocols. Reuse these instead of replacing their security behavior wholesale.
- **Master edit vs historical reporting:** reports use current hierarchy. The plan preserves that contract and does not fabricate effective-dated history.
