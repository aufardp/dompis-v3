# Superadmin Worker Control Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a superadmin page to inspect NOSSA worker health and control polling enablement and request rate without exposing provider secrets or managing systemd.

**Architecture:** Persist singleton sync-control settings and worker heartbeat in PostgreSQL. The API enforces `sync.manage`, reauthentication for resume, CSRF, transactional audit, and secret-free status responses. The separate worker reads control state before new provider requests and fails closed; systemd and provider credentials remain infrastructure-managed.

**Tech Stack:** Bun 1.4.5, strict TypeScript, Elysia, Drizzle ORM, PostgreSQL, SvelteKit/Svelte 5, existing audit and permission guard.

**Spec:** `docs/superpowers/specs/2026-12-11-superadmin-worker-control-design.md`

## Global Constraints

- Keep API and worker as separate Bun runtime processes; do not add infrastructure.
- Provider credentials and `SYNC_ENABLED` remain in the worker environment; the UI cannot read or modify them.
- Initial DB control state is paused with a rate of 20 requests/minute; accepted range is 1–50.
- Poll intervals remain fixed in code: open 2 minutes, closed 5 minutes.
- Only active global-scope superadmins with `sync.manage` can access the API; UI visibility is not authorization.
- Changes to control state and audit records commit atomically; metadata contains no secret, ticket payload, or PII.
- No production VPS/database command, role grant, deployment, or worker activation is part of this implementation.
- Follow repo conventions for migration, error codes, accessibility, and secret-free logs.

## Review Focus

- Anonymous and authenticated non-superadmin access must be denied by API. Pin in Task 3 authorization cases.
- Missing or invalid runtime control state must stop new provider requests. Pin in Task 2 fail-closed cases.
- Pause racing an in-flight request must allow that request to finish, then prevent the next request. Pin in Task 2 scheduler cases.
- Rate values at 1 and 50 must be accepted; 0, 51, non-integers, and unknown fields must be rejected. Pin in Tasks 1 and 3 validation cases.
- A stale heartbeat must show worker disconnected even when the polling setting says enabled; paused state must not be confused with an offline process. Do not infer whether the deployment gate is off or systemd stopped. Pin in Tasks 2 and 4 status cases.
- Resume while the worker is disconnected must be rejected so the panel cannot queue polling for a later service restart. Pin in Task 3 authorization/control cases and Task 4 action feedback.

---

### Task 1: Persist sync control and grant superadmin permission

**Files:**
- Modify: `packages/db/src/schema.ts`
- Modify: `scripts/bootstrap-first-user.ts`
- Create: `packages/db/drizzle/0017_superadmin_sync_control.sql`
- Create/update: `packages/db/drizzle/meta/0017_snapshot.json` and `packages/db/drizzle/meta/_journal.json`
- Create: `packages/db/src/sync-control.ts`
- Test: `packages/db/src/sync-control.test.ts`

**Interfaces:**
- Produces `SyncControlState` with `pollingEnabled: boolean`, `requestsPerMinute: number`, `updatedAt: Date`, and `revision: number`.
- Produces singleton tables `sync_control` and `sync_worker_heartbeats`; the latter stores worker ID, heartbeat timestamp, and last-applied control revision.
- Migration seeds the singleton as paused/rate 20 and adds permission `sync.manage` to the permission catalog and only the active `superadmin` role.

- [ ] **Step 1: Add schema and migration.** Use boolean/int/UUID/timestamptz typed columns; enforce singleton identity, enabled boolean, and rate check 1–50 in PostgreSQL. Keep heartbeat separate from mutable control settings.
- [ ] **Step 2: Add DB access functions.** Implement `readSyncControl(database)` and `updateSyncControl(database, patch)`; update with a row lock and monotonically increasing revision, never silently recreate a missing singleton during runtime.
- [ ] **Step 3: Add DB behavior tests.** Cover migration defaults, atomic revision increments, allowed rate boundaries 1/50, invalid rate rejection, and missing singleton failure.
- [ ] **Step 4: Generate and review migration metadata.** Run `bun run db:generate`, inspect generated SQL/snapshot/journal, and confirm no unrelated schema changes.
- [ ] **Step 5: Commit this task.** `feat(db): add sync control settings and heartbeat`

### Task 2: Make worker follow control state and publish heartbeat

**Files:**
- Modify: `apps/worker/src/index.ts`
- Modify: `apps/worker/src/nossa-poll-scheduler.ts`
- Modify: `apps/worker/src/nossa-request-gate.ts`
- Create: `apps/worker/src/nossa-sync-control.ts`
- Test: `apps/worker/src/nossa-sync-control.test.ts`
- Test: `apps/worker/src/nossa-poll-scheduler.test.ts`

**Interfaces:**
- Consumes DB `readSyncControl` from Task 1.
- Produces worker loop `runNossaPollScheduler({ database, config, signal })`, which refreshes control state before request admission and publishes heartbeat with the control revision it applied.
- Worker process remains alive while DB polling is paused; environment `SYNC_ENABLED=false` remains a hard deployment gate.

- [ ] **Step 1: Add worker control reader and heartbeat writer.** Validate the singleton and heartbeat updates; sanitized events only.
- [ ] **Step 2: Test fail-closed behavior.** Assert missing DB row, invalid config, or DB read error prevents provider fetches and does not log secrets.
- [ ] **Step 3: Make durable request spacing use the latest configured rate.** Refresh rate before admission; retain the shared PostgreSQL lease and retry-after/circuit behavior.
- [ ] **Step 4: Test live pause and rate updates.** Pause after one request and prove no next request starts; resume and prove the scheduler continues; assert new rate applies to the next admission.
- [ ] **Step 5: Add heartbeat lifecycle.** Publish heartbeat at most every 15 seconds while idle, running, or paused; stop heartbeat on process shutdown without altering prior run records.
- [ ] **Step 6: Commit this task.** `feat(worker): follow admin sync controls`

### Task 3: Add protected admin API and audit

**Files:**
- Create: `apps/api/src/sync-control.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/src/sync-control.test.ts`
- Reuse: `apps/api/src/permission-guard.ts`, `packages/db/src/audit.ts`

**Interfaces:**
- `GET /api/admin/sync-control` returns non-secret control values, worker status/heartbeat, cadence constants, and bounded latest open/closed run summaries.
- `PATCH /api/admin/sync-control` accepts only `{ pollingEnabled?: boolean, requestsPerMinute?: number, currentPassword?: string }`; resume requires a valid current password.
- Produces audit actions `sync.polling_changed` and `sync.request_rate_changed`, committed in the same transaction as the corresponding control update.

- [ ] **Step 1: Add API contract and route.** Require `sync.manage`, `globalScope`, active superadmin role, no-store, strict body validation, and existing CSRF/Origin protections for mutation.
- [ ] **Step 2: Test access and input validation.** Cover unauthenticated, non-superadmin, missing global scope, invalid rate boundaries, extra fields, and missing/incorrect password on resume.
- [ ] **Step 3: Add transactional update and audit.** Recheck the actor in the transaction; audit only before/after enabled and rate values, request ID, and actor ID.
- [ ] **Step 4: Test atomicity and response privacy.** Assert update and audit rollback together; status excludes API key, URLs, incident, payload, raw errors, and stack traces; latest run summaries contain only the approved counters/status.
- [ ] **Step 5: Commit this task.** `feat(api): add audited sync control endpoints`

### Task 4: Add superadmin sync control page

**Files:**
- Create: `apps/web/src/routes/admin/sync/+page.svelte`
- Modify: `apps/web/src/lib/components/AppShell.svelte`
- Test: `apps/web/src/routes/admin/sync/sync-page.test.ts` (or the existing established web test location)

**Interfaces:**
- Consumes `/api/admin/sync-control` GET/PATCH from Task 3.
- Adds `/admin/sync` navigation only when session is global and includes `sync.manage`.

- [ ] **Step 1: Build status display.** Show distinct states for process disconnected, polling paused, polling active, stale/partial/failed runs, heartbeat age, open/closed cadence, request limit, and sanitized run counters.
- [ ] **Step 2: Add pause/resume and rate controls.** Resume requires password confirmation; use `/auth/csrf` token for mutation; show server validation and unavailable-worker errors clearly.
- [ ] **Step 3: Test route states and controls.** Cover permission denial, stale heartbeat, paused/active status, 1/50 rate bounds, resume confirmation, and mutation error feedback.
- [ ] **Step 4: Check responsive and keyboard behavior.** Ensure accessible labels, visible focus, table overflow handling, and no dependency on theme-specific color alone for status.
- [ ] **Step 5: Commit this task.** `feat(web): add superadmin sync control page`

### Task 5: Update deployment guidance and handover

**Files:**
- Modify: `docs/Deployment-aaPanel-Proxmox.md`
- Modify: `docs/Architecture.md`
- Modify: `docs/Security.md`
- Modify: `docs/Handover.md`

- [ ] **Step 1: Document migration deployment.** Explain migration application and exact least-privilege grants for API and worker control/heartbeat tables; do not reuse importer roles.
- [ ] **Step 2: Document staged rollout.** Worker remains disabled by default; prerequisites are dedicated role, server-side credentials, verified monitoring, and explicit owner operational approval.
- [ ] **Step 3: Record limitations.** UI pause is cooperative and lets an in-flight request complete; OS service stop remains a system operator action; provider coverage remains best-effort.
- [ ] **Step 4: Review docs and diff.** Confirm no instruction says the panel can start systemd or expose credentials.
- [ ] **Step 5: Commit this task.** `docs: document superadmin sync operations`

### Final review

- [ ] Verify every acceptance criterion in the design against the implementation and inspect the final diff for SQL grants, permission checks, audit contents, secret leakage, stale-status behavior, and UI accessibility.
- [ ] Run the targeted DB/API/worker/web checks and typechecks after the owner explicitly requests implementation verification; do not run them against production data.
- [ ] Do not deploy, run migrations on VPS, create production roles, or activate the worker as part of this plan.
