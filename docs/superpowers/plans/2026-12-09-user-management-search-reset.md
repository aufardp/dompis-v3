# User Management Search and Password Reset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add case-insensitive user search by username/display name and a secure administrator reset-password action with an 8-character minimum.

**Architecture:** Extend the existing paginated `/api/admin/users` route and the existing User Management page. Add a dedicated protected reset route that reauthenticates the global superadmin, stores only an Argon2id hash, revokes target sessions, and writes its audit event in one transaction.

**Tech Stack:** Svelte 5, Elysia, TypeScript, Drizzle ORM, PostgreSQL, Bun Argon2id password hashing.

**Spec:** `docs/superpowers/specs/2026-12-09-user-management-search-reset-design.md`

## Global Constraints

- Preserve `users.read`/`users.manage`, global scope, strict Origin, CSRF, and superadmin revalidation.
- Search only username and display name; do not add NIK or schema fields.
- Search uses bounded case-insensitive substring matching, escapes SQL LIKE wildcards, and retains the 50-row cursor pagination.
- New and reset passwords accept 8–1024 characters, with arbitrary composition; confirm equality and store Argon2id only.
- Reset applies to another user only, requires the administrator's current password, revokes the target's active sessions, and audits atomically.
- Do not include passwords, PII, tokens, or secrets in responses, logs, audit metadata, or fixtures.

## Review Focus

- `%`, `_`, and `\` in search must be literal characters, not unbounded SQL wildcards; test escaped search.
- Search changes must clear a stale cursor and selection; test a new query after moving to a later page.
- Exactly 8 characters must be accepted while 7 is rejected; test both create and reset validation.
- Invalid CSRF/Origin or wrong admin password must make no change; test each reset rejection.
- Self-reset and unknown target must fail without changing password, session, or audit rows; test both.

---

### Task 1: Add server-side username/name search

**Files:**
- Modify: `apps/api/src/users.ts`
- Test: `apps/api/src/users.test.ts`
- Modify: `apps/web/src/routes/admin/users/+page.svelte`

**Interfaces:**
- `GET /api/admin/users?search=<term>&limit=50&after=<uuid>` returns the existing `{ users, nextCursor }` shape.
- Search matches `username` or `displayName`, case-insensitive, with escaped contains matching.

- [ ] **Step 1: Write failing API tests** for matching partial username, partial display name with different case, literal wildcard characters, cursor pagination scoped to the same search, and unchanged permission/global-scope denial.
- [ ] **Step 2: Run `bun test apps/api/src/users.test.ts`** against a registered disposable database and confirm the new search assertions fail for the missing query parameter.
- [ ] **Step 3: Implement bounded search in `apps/api/src/users.ts`**. Add optional `search` validation (trimmed, max 80); escape `\`, `%`, `_`; combine `ilike` predicates with the existing cursor predicate; keep stable descending ID order and `limit + 1` pagination.
- [ ] **Step 4: Add the search control in the user list page**. Submitting a query resets cursor and selection, loads page one, and displays an empty-result state. Do not send a request for an empty query.
- [ ] **Step 5: Verify API search tests and Svelte typecheck** with `bun test apps/api/src/users.test.ts` and `bun run typecheck:web`.

### Task 2: Add protected password reset and 8-character minimum

**Files:**
- Modify: `apps/api/src/users.ts`
- Test: `apps/api/src/users.test.ts`
- Modify: `apps/web/src/routes/admin/users/+page.svelte`

**Interfaces:**
- `POST /api/admin/users/:id/reset-password` accepts `{ password, passwordConfirm, currentPassword }` and returns `{ status: 'password_reset' }`.
- Existing user-creation password fields change from minimum 12 to minimum 8; maximum remains 1024.

- [ ] **Step 1: Write failing API tests** for an 8-character successful reset, 7-character rejection, mismatch, wrong reauthentication, bad CSRF/Origin, self-reset, missing target, successful session revocation, Argon2id verification, and exactly one audit event.
- [ ] **Step 2: Run `bun test apps/api/src/users.test.ts`** on a disposable database and confirm the reset tests fail because the route is missing and create still requires 12 characters.
- [ ] **Step 3: Implement the reset endpoint in `apps/api/src/users.ts`** with `users.manage`, global scope, mutation security, and current-password verification. In a transaction, serialize user administration, revalidate the active global superadmin, lock the target row, reject self/missing target, hash the confirmed password with Argon2id, revoke all live target sessions, and append `user.password_reset` audit event with no personal data or credential metadata.
- [ ] **Step 4: Change API creation validation and schema minimums** from 12 to 8 characters; keep maximum 1024 and confirmation equality.
- [ ] **Step 5: Verify reset integration tests** including rollback of DB fixtures and unchanged state for all rejected requests.

### Task 3: Add reset UI and update security/operations docs

**Files:**
- Modify: `apps/web/src/routes/admin/users/+page.svelte`
- Modify: `docs/Security.md`
- Modify: `docs/Decision-Log.md`
- Modify: `docs/Handover.md`
- Test: `apps/api/src/users.test.ts` and repository typecheck/build

**Interfaces:**
- User detail offers a reset form only for a selected user other than the current admin.
- Form fields are new password, confirmation, and current admin password; success clears all secret input state and reports only completion.

- [ ] **Step 1: Implement the reset form** in selected-user details; browser fields require 8–1024 characters and confirmation, ask for current admin password, disable while submitting, render sanitized API errors, clear password values after the request, and state that the target must sign in again.
- [ ] **Step 2: Update `docs/Security.md`** to document the owner-approved 8-character minimum, Argon2id storage, reauthentication, session revocation, reset audit, and no self-reset.
- [ ] **Step 3: Record the decision and append Handover** with affected files and measured verification results.
- [ ] **Step 4: Run focused API tests, `bun run typecheck`, `bun run build`, and `git diff --check`**; confirm no password/PII values occur in logs or docs.

## Self-review

- Spec coverage: search and pagination are Task 1; secure reset and password policy are Task 2; UI, docs, audit, and final verification are Task 3.
- Failure modes: wildcard escaping and stale cursor are tested in Task 1; password bounds, auth/CSRF, missing/self target, sessions, and audit are tested in Task 2; UI secret clearing is tested in Task 3.
- Scope remains limited to username/name search and resetting another user; no NIK field, bulk changes, or schema migration.
