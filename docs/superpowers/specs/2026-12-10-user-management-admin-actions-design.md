# User Management Admin Actions Design

**Date:** 2026-12-10
**Status:** Approved by owner; implemented in isolated worktree pending final verification

## Goal

Make User Management match the owner’s intended superadmin workflow: activate/deactivate another account, reset its password to the account username as a temporary credential, and edit its access scopes.

## Current behavior

- User Management can create, search, view, change scopes, reset to an operator-entered password, and deactivate users.
- There is no reactivation action.
- Password reset currently requires the acting superadmin’s current password and the operator to choose/confirm a new password.
- The local `dompis_v3` account check confirmed `dompis-demo` is active, has active `superadmin` role, `global_scope=true`, and `users.manage`/`users.read`. The remaining reset-specific blocker in the existing contract is current-password reauthentication (or the request’s Origin/CSRF/session state).
- Login accepts the submitted password and creates a normal session. There is no forced password-change flag or route yet.

## Approved reset behavior

- Reset sets the target’s password hash to its canonical username and sets `must_change_password=true` in one transaction.
- Reset applies to another user only, including an inactive target. It does not require the acting superadmin’s current password; it still requires an authenticated active global superadmin with `users.manage`, exact Origin, CSRF, actor revalidation, and an atomic audit event.
- Revoke all live target sessions at reset. The target signs in with username/username. The password is temporary: after login, the target may only use logout, session/authentication inspection, and the password-change flow until a new password of 8–1024 characters is set.
- Because usernames currently allow 4–7 characters, the temporary username credential is explicitly exempt from the normal 8-character password minimum. The chosen replacement password must be at least 8 characters. Never include the temporary credential in an API response or audit metadata.
- Successful password change clears `must_change_password`, updates the Argon2id hash, revokes the current and any other live sessions, expires the browser session cookie, and returns the user to login. The next login uses the replacement password.

## Account status actions

- Add an explicit active/inactive control for another user. Both directions require active global superadmin, `users.manage`, exact Origin, CSRF, and transactional actor revalidation.
- Deactivation refuses self-deactivation and protects the last active global superadmin; it revokes live sessions and audits `user.deactivated`.
- Activation sets `active=true`, does not restore old sessions, and audits `user.activated`. Repeated requests for the current state are idempotent and do not create duplicate audit rows.
- The existing scope editor remains the mechanism for scope changes, including its current-password reauthentication, session revocation, version bump, and audit behavior.

## Forced password-change enforcement

- Add `users.must_change_password BOOLEAN NOT NULL DEFAULT FALSE` through a forward-only additive migration. Existing accounts remain unaffected.
- Include the flag in the trusted authorization context and `/auth/me` response.
- Enforce the restriction in the server-side permission guard so a pending account cannot call ticket, report, admin, export, or stream APIs. Permit only `/auth/me`, `/auth/logout`, and the dedicated password-change endpoint.
- Add a password-change page and route login/session navigation to it when the flag is true. Directly opening other pages must not bypass API enforcement.
- Password change requires an authenticated session, exact Origin, matching CSRF, and 8–1024 character matching new-password fields; it cannot change username, role, or scope.

## Audit and privacy

- Status and password changes are transactional with audit records. Use target ID, action, request ID, and allowlisted non-secret metadata only. Do not log or return password values/hashes or session tokens.
- Reset revokes the target’s live sessions. Activation never restores sessions revoked by prior deactivation.

## Acceptance criteria

1. An active global superadmin can activate and deactivate another user; self-deactivation and removal of the last active global superadmin remain blocked.
2. Activation/deactivation are idempotent, audited only when state changes, and activation does not restore sessions.
3. Password reset writes an Argon2id hash of the target username, marks forced change, revokes live sessions, and succeeds without asking for the actor’s current password.
4. On next login after reset, the target cannot access protected application APIs until a matching replacement password of at least 8 characters is set.
5. Password change clears the forced-change flag, revokes its session and requires re-login with the replacement password.
6. The existing scope-change behavior remains available with its current authorization, reauthentication, revocation, and audit checks.
7. Existing users are not forced to change passwords; no bulk credential reset occurs.

## Rollout and rollback

- Deploy the additive migration before the API that reads `must_change_password`.
- Rollback must first stop routing users to forced-change flow and restore the prior API. The new column can remain unused; do not reset any password or clear flags automatically during rollback. Accounts whose reset was completed must keep their selected new hash.

## Open implementation note

The owner selected the temporary username password with mandatory replacement on next login. This design keeps reauthentication on scope edits but removes it from password reset as part of the simpler superadmin workflow. Review the design before implementation.
