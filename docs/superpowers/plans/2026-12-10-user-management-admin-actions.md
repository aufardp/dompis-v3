# User Management Admin Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an authorized superadmin activate/deactivate users, reset a user's password to a temporary username credential, require password replacement on next login, and retain scope editing.

**Architecture:** Add an additive `must_change_password` flag to users and expose it in authorization context. Restrict protected API routes while the flag is set, with one authenticated CSRF-protected password-change endpoint exempted. Add audited status transitions and revise reset to hash the canonical username, flag mandatory change, and revoke target sessions.

**Tech Stack:** SvelteKit/Svelte 5, Bun, Elysia, TypeScript, Drizzle ORM, PostgreSQL.

**Spec:** `docs/superpowers/specs/2026-12-10-user-management-admin-actions-design.md`

## Global Constraints

- Admin mutations require active global superadmin, `users.manage`, exact Origin, CSRF, and actor revalidation in a transaction.
- Reset sets an Argon2id hash of the target username and `must_change_password=true`; it never returns or audits the credential.
- Temporary username passwords may be 4–7 characters; replacement passwords must be 8–1024 characters.
- Pending users may use only `/auth/me`, logout, and the password-change flow; enforce this server-side.
- Activation never restores revoked sessions. Self-deactivation and deactivating the last active global superadmin remain prohibited.
- Scope editing keeps its current reauthentication, scope-version bump, session revocation, and audit behavior.
- No application data backfill; existing users default to `must_change_password=false`.

## Review Focus

- A pending account must be denied by every permission-protected API, including detail, reports, admin, exports, and SSE; test the shared guard.
- The password-change route must remain usable while pending, require a session plus Origin/CSRF, and reject mismatched or short passwords.
- Changing the password must clear the flag and revoke sessions, requiring a fresh login with the replacement credential.
- Activation must not revive prior sessions; self-deactivation and removal of the last global superadmin must fail.
- Resetting an inactive user must not activate it; resetting must never include username-as-password in the response or audit metadata.

---

### Task 1: Add forced-change state and auth gate

**Files:**
- Modify: `packages/db/src/schema.ts`
- Create: `packages/db/drizzle/0016_*.sql` and generated journal/snapshot
- Modify/Test: `packages/db/src/authorization.ts` and `packages/db/src/authorization.test.ts`
- Modify: `apps/api/src/permission-guard.ts`
- Modify/Test: `apps/api/src/auth.ts` and `apps/api/src/auth.test.ts`

**Interfaces:**
- `AuthorizationContext.mustChangePassword: boolean`
- `/auth/me` returns `mustChangePassword: boolean`
- `POST /auth/change-password` accepts `{ password, passwordConfirm }` and returns `{ status: 'password_changed' }`, then expires the current session cookie.
- The shared permission guard returns 403 `{ error: 'password_change_required' }` while pending.

- [x] **Step 1: Add failing authorization tests** proving the flag is loaded from the session user's row and defaults false for existing users.
- [x] **Step 2: Run those tests** on the registered disposable PostgreSQL database and confirm failure for the missing field.
- [x] **Step 3: Add the additive schema migration** with `must_change_password BOOLEAN NOT NULL DEFAULT FALSE`; update Drizzle snapshot/journal.
- [x] **Step 4: Extend authorization context and `/auth/me`** to include the flag; rerun authorization tests.
- [x] **Step 5: Add failing API tests** for the shared permission-guard denial and the allowed password-change route, including CSRF/Origin rejection, seven-character rejection, mismatch, successful hash/flag update, session revocation, and no credential in audit/response.
- [x] **Step 6: Implement the password-change endpoint** with exact Origin, CSRF, active session, current pending flag, Argon2id hash, transaction, flag clearing, active-session revocation, and session-cookie expiry.
- [x] **Step 7: Enforce the pending flag in the shared permission guard** and verify normal protected routes return `password_change_required` while `/auth/me`, logout, and password change remain usable.

### Task 2: Add reset and activation/deactivation actions

**Files:**
- Modify/Test: `apps/api/src/users.ts` and `apps/api/src/users.test.ts`
- Modify: `apps/web/src/routes/admin/users/+page.svelte`

**Interfaces:**
- `POST /api/admin/users/:id/reset-password` accepts an empty object; the server loads target username, hashes it, sets `must_change_password=true`, revokes active target sessions, and returns only `{ status: 'password_reset' }`.
- `PATCH /api/admin/users/:id/status` accepts `{ active: boolean }`; returns `{ status: 'activated' | 'deactivated' | 'unchanged' }`.
- Status transitions and password reset are audited atomically, without password values or hashes in metadata.

- [x] **Step 1: Add failing integration cases** for reset-to-username plus forced-change flag, no actor reauthentication, inactive-target preservation, self/missing target, live-session revocation, and safe audit/response.
- [x] **Step 2: Add failing status cases** for activate/deactivate, idempotence, revocation on deactivation, no session restoration on activation, and self-deactivation. The last-superadmin invariant remains enforced transactionally; a valid global-superadmin actor is itself another active global superadmin, so a last-admin deactivation case cannot be reached through this API.
- [x] **Step 3: Implement reset semantics** in the existing route and remove operator-entered target password/current-admin password fields from the UI.
- [x] **Step 4: Implement the status route** with transactional actor validation, target row lock, guarded deactivation, activation, and allowlisted audit events; update the UI control.
- [x] **Step 5: Run the user-admin integration test** against a disposable database and confirm all status/reset assertions pass with rollback fixtures.

### Task 3: Add forced-change page and finish docs

**Files:**
- Create: `apps/web/src/routes/password-change/+page.svelte`
- Modify: `apps/web/src/routes/+page.svelte`
- Modify: `docs/Security.md`, `docs/PRD.md`, `docs/Decision-Log.md`, `docs/Handover.md`
- Test: web helper/UI tests as needed

**Interfaces:**
- Login/session check redirects pending accounts to `/password-change` before ticket or admin navigation.
- The page submits matching 8–1024 character passwords, clears inputs after completion, and directs the user to sign in again.

- [x] **Step 1: Add tests** for login navigation when `mustChangePassword=true` and normal navigation otherwise.
- [x] **Step 2: Implement the forced-change page and login redirect**; show no protected account data while pending.
- [x] **Step 3: Replace reset/deactivate UI with reset, activate/deactivate controls** and preserve the existing scope editor.
- [x] **Step 4: Update Security, PRD, Decision Log, and Handover** with the approved temporary-credential policy and server-side restriction.
- [x] **Step 5: Run focused tests, all package typechecks, build, migration consistency, and `git diff --check`; review the complete diff.**

## Self-review

- Spec coverage: migration, auth context, server-side pending gate, password-change route/page, reset, status transitions, scope preservation, audits, and rollback are assigned to Tasks 1–3.
- Failure modes: short usernames, pending API access, mismatched/short replacement, session revocation, inactive resets, repeated status updates, self-deactivation, and last-admin protection have explicit test steps.
- The plan adds no forced-change behavior to existing users and requires no user-data backfill.
