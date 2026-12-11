# Superadmin Bulk NOSSA Ingestion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let active global superadmins request bounded bulk exact-incident lookups from NOSSA, monitor per-incident results, and safely retry work through a durable PostgreSQL queue handled by the existing worker.

**Architecture:** The API validates and atomically records an idempotent batch and its items. The existing single worker prioritizes scheduled open/closed polling, then claims at most one manual item per scheduler turn, and uses the same exact lookup, request gate, canonical writer, and derived-field pipeline. PostgreSQL stores ownership, progress, leases, expiry, and results; no Redis or extra process is added.

**Tech Stack:** Bun 1.4.5, TypeScript, Elysia, Drizzle ORM, PostgreSQL, Svelte 5/SvelteKit, existing `sync.manage` permission, audit helper, NOSSA exact lookup client and ticket writer.

**Spec:** `docs/superpowers/specs/2026-12-12-superadmin-bulk-nossa-ingestion-design.md`

## Global Constraints

- Only active global `superadmin` with `sync.manage` may create or read batches; API checks authorization on every request.
- Maximum 200 unique incident IDs within the API's existing 16 KB body limit; text input is bounded to 8,000 characters/400 tokens. Normalize only ASCII case/outer spaces, validate `[A-Z0-9_-]{1,32}`, deduplicate, and reject the entire list if any ID is invalid.
- The same creator + UUID request ID + same normalized-list hash replays the existing batch; a different hash conflicts with HTTP 409.
- Keep all provider requests inside the existing single worker and shared `sync_request_gate`; no parallelism, Redis, new worker process, API provider calls, or provider-secret changes.
- Scheduled open/closed polls outrank manual jobs; manual work outranks background review; worker claims at most one incident per scheduler turn.
- `polling_enabled=false` pauses all new provider requests, including manual items. An item older than 24 hours before claim expires and is not sent upstream.
- Use the existing exact-lookup validator and canonical ticket writer. Missing provider rows never change ticket lifecycle/status or delete records; exact lookup runs never advance coverage checkpoints.
- Report items are creator-only; audit/log metadata never includes incident lists, raw provider payloads, credentials, PII, or raw exception messages.
- Session instruction forbids adding or running tests unless the user explicitly asks; rely on strict source review and `git diff --check` only, and report the verification limitation.
- Do not apply generated migration to local or production databases, deploy, activate worker, or commit unless separately authorized.

## Review Focus

- A duplicate/replayed request must never create another batch or duplicate canonical ticket; same request ID with changed IDs must return 409.
- One invalid ID rejects the whole batch before any rows are inserted; IDs beyond the v3 exact-lookup limit are rejected and never truncated.
- A user who is not active global superadmin, lacks `sync.manage`, or is not the batch creator cannot read the incident list/status.
- Worker crash after canonical ticket commit but before item completion must safely replay the incident without regenerating the ticket UUID or duplicate status event.
- Paused polling, expired queued items, worker absence, provider not-found, invalid exact response, and per-incident failure must each have distinct safe report states and must not alter unrelated ticket facts.

---

### Task 1: Persist idempotent batch and item queue

**Files:**
- Create: `packages/contracts/src/nossa-incident-batch-input.ts`
- Modify: `packages/contracts/src/index.ts`
- Modify: `packages/db/src/schema.ts`
- Create: generated migration `packages/db/drizzle/0018_superadmin_bulk_nossa_ingestion.sql` and matching snapshot/journal entry
- Create: `packages/db/src/sync-ingestion-batches.ts`
- Modify: `packages/db/src/index.ts`
- Modify: migration role grants in the generated SQL

**Interfaces:**
- Produces `parseNossaIncidentBatchInput(input)` from contracts for identical web/API normalization and validation; it returns a discriminated success/error result with ordered unique IDs, duplicate count, and invalid IDs.
- Produces `IncidentBatchInput = { createdBy: string; requestId: string; incidents: readonly string[] }`, `IncidentBatchSummary`, and `IncidentBatchItem`.
- Produces Drizzle API helpers `createOrResumeIncidentBatch(db, input)` and `getIncidentBatchForCreator(db, creatorId, requestId)`. Worker claim/completion/expiry use raw Bun.SQL in the focused worker repository, matching the worker's current database runtime rather than exposing a second adapter from the DB package.
- Batch identity is unique on `(created_by, request_id)`; item identity is unique on `(batch_id, incident)`.
- Batch stores input hash, state, counters and timestamps. Item stores canonical incident, state, attempt count, worker lease, retry/expiry timestamps, safe outcome counts, source endpoint and `sync_runs` reference. No raw source data.
- Runtime grants: API can insert/read its batch rows and items but cannot read other creators' rows through repository queries; worker can select/claim/update queue rows; worker still uses existing ticket-write grants. Migration must grant only required columns/operations conditionally when runtime roles exist.

- [ ] **Step 1: Add shared input parsing.** Implement `parseNossaIncidentBatchInput` in contracts: trim ASCII edge spaces, uppercase ASCII, split on whitespace/comma/semicolon, validate `[A-Z0-9_-]{1,32}`, deduplicate in input order, reject any invalid ID and cap unique IDs at 200. Keep raw input within the existing 16 KiB API server limit; any maximum valid 200-ID list fits this limit.
- [ ] **Step 2: Add typed PostgreSQL schema.** Define checked state values, UUID keys/FKs, 32-byte request hash, attempt/counter constraints, item uniqueness, `created_at`, `expires_at`, `lease_until`, and partial queue/expiry indexes only for claim/cleanup predicates.
- [ ] **Step 3: Generate and review migration 0018.** Seed no user permission: reuse `sync.manage`. Add conditional least-privilege role grants and matching Drizzle snapshot/journal. Confirm migration is additive and leaves tickets/checkpoints unchanged.
- [ ] **Step 4: Implement atomic batch create/replay and creator-scoped report.** Normalize input before persistence; serialize `(created_by, request_id)` races; compare normalized-input SHA-256; return existing batch for same hash; reject changed input; insert all items in one transaction. Status helper always filters by creator.
- [ ] **Step 5: Implement worker raw-SQL claim/completion/expiry in Task 2's worker repository.** Select one item with `FOR UPDATE SKIP LOCKED`, reclaim stale leases, set a bounded lease and attempt count, and commit before provider calls. Completion updates item and aggregate batch counters atomically; expiry prevents any unclaimed item older than 24 hours from running.
- [ ] **Step 6: Implement retention cleanup in the worker.** When terminal batch item data has been retained 24 hours, delete incident-bearing item rows and retain the batch's non-identifying aggregate summary. Do not purge an active/in-flight batch.

### Task 2: Process manual exact lookups in the existing worker

**Files:**
- Modify: `apps/worker/src/nossa-poll-scheduler.ts`
- Modify: `apps/worker/src/nossa-review.ts` or extract a focused worker module `apps/worker/src/nossa-manual-incident-ingestion.ts`
- Reuse: `apps/worker/src/nossa-client.ts`, `apps/worker/src/nossa-sync-run.ts`, `apps/worker/src/nossa-request-gate.ts`, `packages/db/src/nossa-ticket-writer.ts`
- Modify: `apps/worker/src/index.ts` only if graceful shutdown needs a new queue loop lifecycle hook

**Interfaces:**
- Produces `processNextManualIncident(database, workerId, config, fetchImpl): Promise<'processed' | 'idle' | 'paused'>`.
- Uses Task 1 `claimNextIncidentBatchItem` and `completeIncidentBatchItem`.
- Exact lookup runs NOSSA then NOSSA-closed if no validated row was found, with one-item request bounds and no date-window/checkpoint advancement.
- Every HTTP attempt flows through the existing request gate. Polling disabled or control read failure prevents the claim from reaching a provider call.

- [ ] **Step 1: Add exact-incident processing wrapper.** Reuse existing request URL, response validator, exact lookup behavior, catalog derivation and canonical write path; do not duplicate provider parsing or ticket upsert rules.
- [ ] **Step 2: Separate batch outcome from coverage outcome.** Record item found/applied, not_found, failed, or expired. Preserve `sync_runs.origin='incident_review'` and its coverage-ineligible partial semantics; do not mark an exact lookup as a full sync success.
- [ ] **Step 3: Add scheduler priority.** Keep due open/closed scheduled work first, then one manual item, then weekly/stale review. Re-evaluate due polls after each manual item. Keep one provider request in flight and obey the durable shared rate limit and global pause.
- [ ] **Step 4: Make replay safe.** If provider write committed but batch result did not, repeated processing must use the existing unique incident/canonical writer and converge item outcome without duplicate ticket UUID/status event. Per-item failure must not prevent later items.
- [ ] **Step 5: Handle worker shutdown and stale leases.** Stop claiming on abort, let the current bounded request finish or abort according to existing worker behavior, and allow a new worker lease to reclaim an unfinished item after lease expiry.

### Task 3: Add protected batch API and audit

**Files:**
- Create: `apps/api/src/incident-ingestion-batches.ts`
- Modify: `apps/api/src/app.ts`
- Modify: `apps/api/src/sync-control.ts` only if shared superadmin authorization helper extraction reduces duplication without broad refactor
- Reuse: `apps/api/src/permission-guard.ts`, `apps/api/src/auth.ts`, `packages/db/src/audit.ts`

**Interfaces:**
- `POST /api/admin/nossa/incident-batches` body `{ requestId: string, incidents: string | string[] }`, response 202 `{ batch: IncidentBatchSummary }`.
- `GET /api/admin/nossa/incident-batches/:requestId` response 200 `{ batch: IncidentBatchReport }`; 404 when missing or owned by another actor.
- `IncidentBatchReport` contains batch state, aggregate counters, timestamps, and per-item incident/state/attempts/safe code/source/outcome counts only.

- [ ] **Step 1: Add bounded request validation.** Require UUID request ID, JSON content type, existing body <=16 KB, text/list input within parser bounds, <=200 unique valid IDs, and no unknown object fields. Invalid list is rejected as a whole.
- [ ] **Step 2: Protect both routes.** Require `sync.manage`, active global superadmin and current creator for status. Do not treat request UUID as a bearer token. Apply no-store response headers and existing mutation CSRF/Origin checks.
- [ ] **Step 3: Make submit idempotent.** Route calls Task 1 transaction and returns 202 for newly accepted or replayed identical batches; changed ID list with same request ID returns 409.
- [ ] **Step 4: Add report projection and rate limits.** Read only one creator's bounded batch (max 200 items), never query payload fields, and apply bounded submit/status API rate limits.
- [ ] **Step 5: Add safe audit.** Record batch creation/retry with actor, batch/request UUID, item count and action only; ensure incident list and raw provider messages cannot enter audit metadata or logs.

### Task 4: Add superadmin batch UI

**Files:**
- Create: `apps/web/src/routes/admin/nossa-ingestion/+page.svelte`
- Create: focused component/helper files under `apps/web/src/lib/components/admin/` only if existing route becomes too large
- Modify: `apps/web/src/lib/components/AppShell.svelte`

**Interfaces:**
- Consumes only the Task 3 same-origin API. The route is visible and operable only for global sessions carrying `sync.manage`; API authorization remains authoritative.
- UI states: draft, submitting, queued, processing, terminal with per-item `found/applied`, `not_found`, `failed`, or `expired`.

- [ ] **Step 1: Build incident input and validation display.** Match API normalization, show valid unique count and duplicates, list invalid IDs safely, and disable submission until the whole input passes.
- [ ] **Step 2: Build durable request recovery.** Generate request UUID once, keep normalized submission locally under actor-specific session storage, and replay same request UUID/list after lost response; reload must never POST automatically.
- [ ] **Step 3: Build progress/results and controls.** Poll status at a bounded interval only while page visible and batch nonterminal; show aggregate and per-item outcomes. Add status refresh, continue same batch, retry failed as new batch, and reset/new list.
- [ ] **Step 4: Explain pause/priority/expiry.** Tell the operator manual work waits while global polling is paused, scheduled polls have priority, and unclaimed work expires at 24 hours.
- [ ] **Step 5: Match application accessibility and responsive patterns.** Use semantic labels/live status, keyboard focus, no payload or secret, and handle 200 results without page overflow.

### Task 5: Update docs and handover

**Files:**
- Modify: `docs/Architecture.md`
- Modify: `docs/Database.md`
- Modify: `docs/Database-Access.md` if it records runtime role grants
- Modify: `docs/Security.md`
- Modify: `docs/Sync-Engine.md`
- Modify: `docs/Getting-Started.md`
- Modify: `docs/Handover.md`

- [ ] **Step 1: Document API, queue states, rate/pause interaction, and retention.** Keep manual exact lookups distinct from CSV import and full-window coverage.
- [ ] **Step 2: Document least-privilege migration grants and rollout.** State that the migration must be applied separately; do not change VPS or activate worker.
- [ ] **Step 3: Append handover.** Record changed files, migration number, verified commands, tests not run because of session instruction, and explicit production/deployment limitations.

## Implementation checks (subject to session instruction)

- Do not add or run tests, typecheck, or build unless the user explicitly requests verification. During implementation perform focused manual source review and `git diff --check` only.
- Do not apply a database migration, access live NOSSA, activate worker, deploy, or commit. Report these as pending operator actions.
- Preserve unrelated worktree changes, including legacy importer, sync control feature, previous handover/deployment work, and the just-approved design document.
