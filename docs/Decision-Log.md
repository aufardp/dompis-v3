# Architecture decision log (append-only)
| ID | Decision | Status | Evidence / review |
|---|---|---|---|
| ADR-001 | Greenfield stack and historical migration | Owner requirement | conversation |
| ADR-002 | Five-level hierarchy, multi-scope | Owner requirement | conversation; effective access validation pending |
| ADR-003 | Direct workzone matching first | Proposed | prove normalized uniqueness and coverage |
| ADR-004 | 17-table candidate, 7 ticket secondary indexes | Proposed | benchmark; remove aliases if unnecessary |
| ADR-005 | MySQL/PG read-write access | Owner authorized | Database-Access.md; actual credentials not verified |
| ADR-006 | Current hierarchy for historical reports | Proposed | owner must validate reparenting semantics |
| ADR-007 | Phase 2 organization/auth schema: five master levels, generic role/permission catalog, typed `user_scopes` with exactly-one target and NULLS NOT DISTINCT uniqueness; supersedes ADR-004's 17-table count | Implemented candidate on local `dompis_v3`; production approval pending | Owner hierarchy/multi-scope requirements; `docs/Phase-2-Organization-Auth.md`; PG18 constraint checks |
| ADR-008 | Basic HTTP auth uses opaque DB-backed sessions, strict Origin + double-submit CSRF, Argon2id, bounded in-process login throttling, and a per-route permission macro | Implemented locally; production/session operations review pending | `apps/api/src/auth.ts`, `apps/api/src/permission-guard.ts`; synthetic PostgreSQL integration tests; limiter is single-process only |
| ADR-009 | Vite development proxy target follows `API_PORT` with a default of 3000 | Implemented locally | Local port 3000 collision; proxy smoke check succeeded with API on 39871 |
| ADR-010 | Apply baseline anti-sniffing, anti-framing, and no-referrer headers to every API request | Implemented locally; deployment CSP/TLS controls remain separate | `apps/api/src/app.ts`; API typecheck passed |
| ADR-011 | Normalize unhandled API errors and correlate them with opaque request IDs | Implemented locally | Context7 Elysia error-hook docs; API typecheck/build passed |
| ADR-012 | Attach one server-generated request ID to every API response and related operational logs | Implemented locally | Loopback HTTP smoke checks; API typecheck/build passed |
| ADR-013 | Compute login throttle `Retry-After` from limiter bucket expiry | Implemented locally | Static limiter review; API typecheck/build |
| ADR-014 | Validate CSRF token base64url alphabet before constant-time comparison | Implemented locally | Malformed-token review; API typecheck/build |
| ADR-015 | Propagate password verifier failures to sanitized API error handling | Implemented locally | Static error-path review; API typecheck/build |
| ADR-016 | Expire session cookie using the same `__Host-` attributes as issuance | Implemented locally | Elysia 1.4.32 cookie implementation and API typecheck/build |
| ADR-017 | Validate opaque session token format consistently before hashing or lookup | Implemented locally | Shared auth guard review; API typecheck/build |
| ADR-018 | Include valid auth origin in API readiness | Implemented locally | APP_ORIGIN validation path; API typecheck/build |
| ADR-019 | Bound API request body size to 16 KiB | Implemented locally | Context7 Elysia/Bun server docs; current auth schema bounds; API typecheck/build |
| ADR-020 | Reserve login attempts before async verification to enforce concurrency limit | Implemented locally | Static auth flow/race review; API typecheck/build |
| ADR-021 | Do not report logout success when session revocation cannot run | Implemented locally | Auth route failure-path review; API typecheck/build |
| ADR-022 | Declare permission-guard error responses in ticket detail contract | Implemented locally | Route/guard response comparison; API typecheck/build |
| ADR-023 | Declare global validation and internal-error responses on existing API routes | Implemented locally | App error-handler/route-schema comparison; API typecheck/build |
| ADR-024 | Disable caching of dynamic API readiness responses | Implemented locally | Readiness state review; API typecheck/build |
| ADR-025 | Prevent caching of all global API error responses | Implemented locally | Error-hook path review; API typecheck/build |
| ADR-026 | Normalize logged error type to a fixed safe label | Implemented locally | Error log review; API typecheck/build |

| ADR-098 | Ticket type pair PREMAN/PREMAN enters operational bucket Proactive | Implemented locally; 3,989 existing tickets backfilled | `packages/contracts/src/operational-bucket.ts`; targeted tests; encrypted rollback snapshot |

## ADR-098 — PREMAN/PREMAN operational bucket (2026-12-09)

- Decision: when normalized `jenisTiket1` and `jenisTiket2` are both `PREMAN`, include `kpi_proactive` in operational bucket classification. Existing bucket precedence continues to apply when multiple bucket rules match. KPI segment classification is unchanged, so PREMAN remains `netral`.
- Versioning: operational bucket rule becomes `operational-bucket-v3`; composed NOSSA derived rule becomes `nossa-derived-v3`.
- Reclassification scope: rows where `upper(btrim(jenis_tiket_1))='PREMAN' AND upper(btrim(jenis_tiket_2))='PREMAN'`; the current local `dompis_v3` read-only preview found 3,989 candidates, all currently `unknown` and none already `kpi_proactive`.
- Backfill: owner requested and approved. In local `dompis_v3`, 3,989 matching rows were updated in one transaction after row-level rollback evidence was captured and authenticated from an AES-256-GCM encrypted artifact. The ticket writer advisory lock was acquired; target identity and exact snapshot cohort were rechecked under row locks. Ticket `version` and `updated_at` advanced; the existing workzone-rollup trigger maintained aggregates; `sync_revision` advanced to 7220 and `tickets_changed` was notified once.
- Rollback evidence: backup ID `dompis-v3-preman-backfill-2026-12-09T153427-594Z`, at the owner's private PostgreSQL Backups directory; 3,989 rows, mode 0600, plaintext SHA-256 `e094dd95ac6441634ef98504ba855db303633e70f36baa76b8f6fa7421aafdcf`. The backup key is retrieved from the existing PostgreSQL backup Keychain item. The artifact was decrypted in memory and its hash and row count verified before the write.
- Validation: targeted rule tests passed (41 tests, 47 assertions). Post-write aggregate confirmed exactly 3,989 matching rows in `kpi_proactive`, 0 remaining `nossa-derived-v2` versions, 715 rows on derived v3 and 3,274 retained `legacy-import-v1`. `sync_revision` is 7220.

## ADR-007 details — 2026-11-26

- Context: scaffold had only `regions → branches → workzones`, direct `user_workzones`, and hardcoded role strings; required model is five levels, multiple scopes and role/action separation. The registered local project database contained no business rows before migration.
- Evidence: schema migration generated by Drizzle and applied with the Bun SQL Drizzle migrator; local PostgreSQL 18.7 reports 19 public tables, 21 FKs, a `NULLS NOT DISTINCT` scope unique index, and the exactly-one-target check. Synthetic insert/rejection checks passed inside a rolled-back transaction.
- Decision: represent `area → region → branch → service_area → workzone`; scope grant targets exactly one typed FK; use a role-permission catalog rather than legacy role enum. Leave roles, permissions, master data, users and grants unseeded until policy/crosswalk decisions are approved. No Workzone aliases are introduced without evidence.
- Consequences: current scope handles overlap at the data model and prevents duplicate identical grants; application resolver and deny-by-default API enforcement are still required. Total table count is now 19, not 17, because of separate new hierarchy and RBAC entities. Existing scaffold-only columns/tables are removed by migration `0001`; the migration is unsafe for a database containing data and must not be promoted as-is.
- Rollback: no down migration is generated. On the empty local database, a reset requires verified target identity and a reviewed reverse/recreate procedure. For any nonempty database, create a reviewed additive data-preserving migration and backup first.
- Validation: `bun run typecheck`, `bun run build`, `bun run db:generate`, `bun run db:migrate` (including repeat run), PG catalog checks, and synthetic transactional scope-constraint assertions passed. No owner approval of role mapping, crosswalk, or production rollout is implied.

## ADR-008 details — 2026-11-26

- Context: schema and shared authorization lookup existed, but API had only health routes. Security.md requires opaque hashed sessions, Argon2id, strict Origin and CSRF checks, generic login failures, throttling, and active identity revalidation.
- Evidence: Elysia 1.4.32 and Bun 1.4.5 are pinned in the project; Context7 docs were checked for Elysia cookie/app.handle behavior and Bun 1.4.2 password APIs. Synthetic integration tests against local PostgreSQL exercised CSRF/Origin rejection, Argon2id login, cookie flags, session read/revocation, generic invalid credentials, and throttling.
- Decision: add `/auth/csrf`, `/auth/login`, `/auth/logout`, `/auth/me`; store only SHA-256 of random 32-byte session tokens; keep credential/session SQL in the DB package. CSRF uses a random cookie/header double-submit pair with constant-time comparison and exact configured Origin validation. Use bounded process-memory account/IP counters with a conservative 10 failures per 15 minutes while deployment remains one API process; do not trust forwarded IP headers.
- Consequences: no new dependency or schema object. Login requires a configured `APP_ORIGIN`. Permission resolution is current per `/auth/me`, but protected product routes and administrative mutations still need shared guards. The limiter resets on restart and cannot coordinate replicas; scaling out is blocked until a durable shared approach is reviewed.
- Rollback: revert `apps/api/src/auth.ts`, `apps/api/src/app.ts`, `apps/api/src/index.ts`, `packages/db/src/authentication.ts`, exports and tests, plus this ADR and Phase 2/Handover notes. No migration or persistent business data change; tests roll back their transaction.
- Validation: `bun run typecheck`, `bun run build`, `git diff --check`, and `bun --env-file=.env test apps/api/src/auth.test.ts` passed; the auth test reported 1 pass and 28 expectations. `packages/db/src/authorization.test.ts` also passed (1 test, 9 expectations). Database user/role/session counts remained 0 after rollback. Production deployment and horizontal scaling are not approved by this decision.
- Follow-up: `createPermissionGuard` adds Elysia's `requirePermission` macro; a protected route receives the fresh authorization context only after session+permission checks. It sets `Cache-Control: private, no-store`. Integration coverage includes missing-session 401, authorized 200, missing-permission 403, and no-store. This remains a reusable extension; no business route exists or is protected yet.

Append ID/date/status/context/evidence/alternatives/decision/consequences/test/rollback/owner approval if required. Supersede rather than erase decisions. Update schema, docs and Handover in same change.

## ADR-009 — Configurable local API proxy (2026-11-26)

- Status: implemented locally; development-only.
- Context: local login uses same-origin Vite proxies for `/auth`, `/tickets`, and `/health`. API port 3000 was occupied by an unrelated/unidentifiable listener during local verification.
- Evidence: API and web started on loopback ports 39871 and 5173; proxied `GET /auth/csrf` returned 200 and proxied `GET /auth/me` returned the expected 401 for anonymous access. No login credentials or DB writes were used.
- Alternatives: stop the listener on 3000 (not safe because its owner was not identified); keep a fixed proxy and leave local login unavailable while the port is occupied.
- Decision: derive Vite proxy target from `process.env.API_PORT`, with 3000 as the default; both local processes receive the same override.
- Consequences: local development can avoid the port conflict without changing browser origin, CSRF validation, cookies, or production deployment. No dependency or runtime API changes.
- Validation: `bun run typecheck:web`, `bun run build:web`, desktop Chrome render, proxied CSRF/session smoke checks, and `git diff --check` passed. Interactive login/logout with a provisioned synthetic user remains unverified.
- Rollback: restore the fixed `http://127.0.0.1:3000` proxy target and remove the local setup note. No database rollback.

## ADR-010 — Baseline API response security headers (2026-11-26)

- Status: implemented locally.
- Context: Security.md requires `nosniff` and a restrictive referrer policy; the JSON API had no shared hook applying headers to every route, including health and not-found responses.
- Evidence: Elysia 1.4.32 is installed. Its local type declarations and lifecycle reference confirm `onRequest` runs before routing and exposes `set`; API typecheck passed after adding the hook.
- Alternatives: duplicate headers in each route (easy to miss) or configure at deployment proxy only (not all local execution paths use that proxy).
- Decision: set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer` in a global `onRequest` hook before route registration.
- Consequences: all API responses receive these baseline headers without changing payloads, auth decisions, cookies, or schemas. CSP and HSTS remain deployment-layer controls; do not enable HSTS until TLS is validated.
- Validation: `bun run typecheck:api` and `git diff --check` passed. No HTTP response assertion was run in this slice.
- Follow-up validation: local API on `127.0.0.1:39871` returned the three headers on both `GET /health/live` (200) and an unknown route (404); process stopped after the check.
- Rollback: remove the global hook and this ADR entry; no DB or persistent state changes.

## ADR-011 — Generic API error responses (2026-11-26)

- Status: implemented locally.
- Context: Security.md requires generic errors with request IDs and prohibits query/stack disclosure. Elysia's default development error response can include implementation detail, and validation/not-found errors did not have a consistent correlation ID.
- Evidence: Context7 documentation for Elysia `onError` says returning a value replaces the default response and context supplies error code, error and status. Current API route errors are returned as typed values; thrown/validation/framework errors flow through the app hook.
- Alternatives: rely on production-mode Elysia redaction (does not provide a consistent request ID and is environment-dependent); add handlers per route (easy to miss).
- Decision: global error hook preserves valid 4xx/5xx status, returns only `not_found`, `invalid_request`, or `internal_error` plus a random UUID request ID, and sets `X-Request-ID`. It logs only 5xx event, request ID, framework error code and error type; it never logs message/stack/body/query.
- Consequences: thrown errors, parsing/validation failures and unknown routes no longer reveal framework details through their response. Explicit business errors returned by route handlers keep their existing documented shape.
- Validation: `bun run typecheck:api` and `bun run build:api` passed. Local API smoke checks on `127.0.0.1:39871` verified unknown route HTTP 404 returns only `not_found` and request ID, while invalid login body HTTP 422 returns only `invalid_request` and request ID. The process was stopped after the checks. No synthetic thrown-500 request was run.
- Rollback: remove the global error hook and this ADR entry; no database change.

## ADR-012 — Request correlation on every API response (2026-11-26)

- Status: implemented locally.
- Context: request ID existed only on errors handled by `onError`; handled readiness failures and successful requests lacked a response ID to correlate with operational records.
- Evidence: global Elysia `onRequest` runs before route handlers and can assign response headers. The API's readiness failure handler logs a sanitized event and can reuse the same header value.
- Alternatives: generate separate IDs in each endpoint (inconsistent); rely on proxy-generated IDs (not guaranteed in local execution).
- Decision: generate a UUID in the global request hook, add `X-Request-ID` to every API response, reuse it in generic error body and sanitized readiness-failure log.
- Consequences: API consumers can reference a stable per-request ID on successful and handled-error responses; no response payload, auth, business query, or DB schema change.
- Validation: `bun run typecheck:api`, `bun run build:api`, and loopback checks of a success route, 404, and invalid request confirmed an ID header on each; error body IDs match the header. No database request was made.
- Rollback: remove request ID generation/reuse from app hooks and this ADR entry; no persistent state changes.

## ADR-013 — Accurate login throttle retry interval (2026-11-26)

- Status: implemented locally; production deployment remains subject to ADR-008's single-process limitation.
- Context: the login limiter blocked a request when an account or IP bucket reached its threshold, but always returned `Retry-After: 900`, even when the affected bucket would reset sooner.
- Evidence: static review of `LoginLimiter` showed each bucket already records its reset timestamp; the response discarded that timestamp and used the full configured window.
- Decision: calculate the maximum remaining reset interval among blocked account/IP buckets. If the bounded in-memory bucket map is full and a new key cannot be admitted, also account for the earliest bucket expiration that frees capacity. Return a minimum of one second and expose no bucket keys or counters.
- Consequences: rate limit policy and thresholds remain unchanged; clients receive a retry interval consistent with the limiter state. No dependency, database, schema, response body, or logging changes.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No automated test or runtime DB interaction was performed in this change.
- Rollback: restore the fixed 900-second header calculation and boolean limiter check; no database or persistent state rollback is needed.

## ADR-014 — CSRF token encoding validation (2026-11-26)

- Status: implemented locally.
- Context: the double-submit CSRF check verified JavaScript string length before calling `timingSafeEqual`. Equal character counts can encode to buffers with different byte lengths; Node throws on a length mismatch instead of returning a comparison result.
- Evidence: the generated token is 32 random bytes encoded as unpadded base64url, exactly 43 ASCII characters from `[A-Za-z0-9_-]`; the previous guard accepted other same-character-length strings.
- Decision: require both cookie and header to match the generated token alphabet and exact 43-character form before constant-time comparison. Malformed encodings fail closed as CSRF rejection.
- Consequences: valid generated tokens retain identical behavior; malformed input no longer reaches a throwing comparison. No schema, dependency, response body, or business policy change.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No runtime request or automated test was performed in this slice.
- Rollback: restore the previous length-only guard; no database or persistent state rollback is needed.

## ADR-015 — Preserve password verifier failures (2026-11-26)

- Status: implemented locally.
- Context: login caught every exception from `Bun.password.verify` and converted it to `passwordMatches=false`, making verifier/runtime or malformed stored-hash failures indistinguishable from a normal bad password.
- Evidence: the catch block swallowed all exceptions; the API already has a global error handler that maps unexpected exceptions to a generic 500 response with a request ID and logs only sanitized error type/code.
- Decision: allow verifier exceptions to propagate to the global handler. A normal `false` verification result remains a generic 401; unexpected verifier failure becomes sanitized 500.
- Consequences: no exception details or credential material are exposed; monitoring can distinguish infrastructure/hash failures from routine failed login attempts. No schema, dependency, or business policy change.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No automated test or runtime request was performed in this slice.
- Rollback: restore the catch that converts verifier exceptions to `false`; no database or persistent state rollback is needed.

## ADR-016 — Explicit session cookie expiration attributes (2026-11-26)

- Status: implemented locally.
- Context: login sets the session cookie with `Path=/`, `Secure`, `HttpOnly`, and `SameSite=Lax`; logout called Elysia `Cookie.remove()`, which sets an empty value and expiration but does not explicitly set those cookie attributes.
- Evidence: the installed Elysia 1.4.32 `Cookie.remove()` implementation sets only `expires`, `maxAge`, and `value`; the auth route's cookie schema does not declare issuance attributes as defaults. Context7 Elysia cookie docs confirm `remove()` expires the cookie while attributes are configured separately.
- Decision: logout emits the expired cookie with the same `Path=/`, `Secure`, `HttpOnly`, and `SameSite=Lax` attributes used at login, plus `Max-Age=0` and empty value.
- Consequences: makes deletion target the same host/path/security cookie as issuance, including `__Host-` prefix requirements. Session revocation remains unchanged.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No runtime cookie response or automated test was performed in this slice.
- Rollback: restore `cookie[SESSION_COOKIE]?.remove()`; no database or persistent state rollback is needed.

## ADR-017 — Consistent opaque session token validation (2026-11-26)

- Status: implemented locally.
- Context: `/auth/me`, logout, and the permission macro checked only that a cookie had 43 characters, while issued tokens are 32 random bytes encoded as base64url.
- Evidence: source inspection found three separate length-only guards; malformed 43-character values could reach token hashing and unnecessary session database lookups.
- Decision: add one shared type guard for the 43-character base64url session token format and use it before session lookup/revocation in all three paths.
- Consequences: valid issued tokens behave unchanged; malformed cookies fail closed without a DB operation, and token format cannot drift between auth and protected routes. No schema, dependency, or business policy change.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No automated test or runtime request was performed in this slice.
- Rollback: restore the three local length/type checks and remove the shared type guard/ADR-017; no database or persistent state rollback is needed.

## ADR-018 — Authentication origin readiness check (2026-11-26)

- Status: implemented locally.
- Context: login requires a configured exact Origin, but `/health/ready` checked only database connectivity and could report ready while authentication was unavailable due to missing or malformed `APP_ORIGIN`.
- Evidence: `createAuthRoutes` returns 503 when the origin is absent and rejects all Origin values that do not exactly match; the readiness handler previously did not inspect that configuration.
- Decision: accept `APP_ORIGIN` only when it is an exact HTTP(S) origin (`URL.origin` equals the configured value); pass only a valid value to auth routes. Readiness returns `auth_origin_not_configured` or `auth_origin_invalid` after the database check.
- Consequences: an operational health probe no longer marks the API ready when login is disabled by origin configuration. The configured origin value is not exposed in the response/log. HTTP remains valid for documented local development; TLS policy is unchanged.
- Validation: `bun run typecheck`, `bun run build`, and `git diff --check` passed. No runtime health request or automated test was performed in this slice.
- Rollback: restore direct `Bun.env.APP_ORIGIN` pass-through and remove the readiness origin checks, contract variants, and ADR-018; no database or persistent state rollback is needed.

## ADR-019 — API request body limit (2026-11-26)

- Status: implemented locally; future routes with larger payloads require an explicit contract review.
- Context: Elysia's Bun server default allows request bodies up to 128 MiB. The current API accepts only small JSON auth bodies, so the default permits unnecessary memory and parsing work before field-level validation.
- Evidence: Context7 Elysia serve-option documentation and Bun server references identify `maxRequestBodySize` in bytes with a 128 MiB default. Current login schema limits username to 160 characters and password to 1,024 characters; no API upload or sync payload route exists.
- Decision: configure the API server maximum request body at 16 KiB. This leaves headroom for escaped UTF-8 JSON while bounding malformed oversized requests. Keep upstream ingestion in the separately bounded worker.
- Consequences: oversized API bodies are rejected by the server before route schema handling; no dependency, DB, route payload schema, or business behavior changes. Any future larger request must revisit this limit with its payload contract.
- Validation: `bun run typecheck`, `bun run build`, and `git diff --check` passed. No oversized runtime request or automated test was performed in this slice.
- Rollback: remove `MAX_REQUEST_BODY_BYTES` and the Elysia `serve.maxRequestBodySize` setting, and remove the Security.md requirement/ADR-019; no database rollback is needed.

## ADR-020 — Concurrent login attempt reservation (2026-11-26)

- Status: implemented locally; limiter remains bounded and process-local per ADR-008.
- Context: the login limiter previously incremented failures only after the asynchronous identity query and password verification. Parallel requests could all pass the threshold check before any failure was recorded.
- Evidence: source flow awaited identity lookup and Argon2id before calling `failed`; there was no in-flight count or reservation.
- Decision: reserve one account/IP attempt synchronously before DB/hash work. Block when failed attempts plus in-flight reservations reach 10. Finish each reservation as invalid credentials, successful account authentication, or release on unexpected error. Success clears account failures while retaining IP failures; unexpected errors release slots without counting as bad credentials.
- Consequences: concurrency cannot bypass the configured per-account/IP cap; Retry-After reports at least one second for requests blocked only by in-flight work. No DB schema, dependency, password policy, or threshold changes.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No concurrency runtime request or automated test was performed in this slice.
- Rollback: restore the prior limiter check/failure update flow and remove the in-flight reservation/finalization; no database or persistent state rollback is needed.

## ADR-021 — Logout requires configured session storage (2026-11-26)

- Status: implemented locally.
- Context: `/auth/logout` skipped `revokeSession` when the database was unconfigured but still returned `signed_out`, implying server-side revocation had succeeded.
- Evidence: the route conditionally wrote the session revocation and unconditionally removed the cookie/returned HTTP 200; session validation and protected routes are unavailable without the database.
- Decision: return HTTP 503 `authentication_unavailable` before origin/CSRF processing when session storage is not configured. Only return `signed_out` after configured storage has processed revocation (or no valid session cookie was present).
- Consequences: clients no longer receive a false success during an unavailable-auth state. On DB query errors, the existing generic 500 handler remains responsible; no session cookie is cleared before successful revocation.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No runtime request or automated test was performed in this slice.
- Rollback: remove the initial database guard, conditional revocation guard, and 503 response schema; no database or persistent state rollback is needed.

## ADR-022 — Ticket detail authorization response contract (2026-11-26)

- Status: implemented locally.
- Context: the ticket detail route response schema declared 404 and `ticket_data_unavailable` 503 only, while its permission guard can return 401 `unauthenticated`, 403 `forbidden`, or 503 `authorization_unavailable`.
- Evidence: compared `apps/api/src/tickets.ts` with `apps/api/src/permission-guard.ts`; guard outcomes were absent or mismatched in the route response schema.
- Decision: declare 401 and 403 guard responses and make 503 a union of authorization and ticket-data unavailable errors.
- Consequences: route typing/OpenAPI response contract matches the authorization macro and ticket handler. No permission grant or business behavior changed; access remains deny-by-default.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No HTTP response/runtime request or automated test was performed in this slice.
- Rollback: restore the prior route response schema; no database or persistent state rollback is needed.

## ADR-023 — Shared generic API error response contracts (2026-11-26)

- Status: implemented locally.
- Context: the global API error handler returns `invalid_request` plus `requestId` for validation errors and `internal_error` plus `requestId` for unexpected exceptions, but explicit auth/ticket route response schemas did not declare these outcomes.
- Evidence: compared `apps/api/src/app.ts` error handling with response schemas in `auth.ts` and `tickets.ts`; Elysia 1.4.32's local `ParseError` uses status 400, TypeBox validation uses 422, and async handlers can reach generic 500.
- Decision: declare matching 400/422/500 schemas on routes with applicable parsing/validation/async operations, and declare 500 on CSRF, logout, and session-read routes. Reuse local schema constants within each module.
- Consequences: route response typing now describes the generic error contract without changing runtime error bodies or status mapping. No business, authorization, or DB behavior changed.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No HTTP error request or automated test was performed in this slice.
- Rollback: remove the generic 422/500 response entries and local schema constants; no database or persistent state rollback is needed.

## ADR-024 — Readiness response cache policy (2026-11-26)

- Status: implemented locally.
- Context: `/health/ready` reports dynamic database and auth-origin configuration state. A caching proxy or client could reuse a prior `ready` response after the dependency/configuration became unavailable, or retain `not_ready` after recovery.
- Evidence: the route returns different states based on current environment configuration and a live database ping; it did not set a cache policy.
- Decision: set `Cache-Control: no-store` at the start of every readiness request, covering both 200 and 503 responses.
- Consequences: readiness consumers must obtain current state from the API; no payload, status, DB behavior, or auth policy changes.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No HTTP cache-header request or automated test was performed in this slice.
- Rollback: remove the readiness `cache-control` assignment and ADR-024/Security entry; no database rollback is needed.

## ADR-025 — No-store policy for global API errors (2026-11-26)

- Status: implemented locally.
- Context: auth routes set `private, no-store` in handlers, but malformed JSON and schema validation can fail before those handlers and pass through the global `onError` response without a cache policy.
- Evidence: Elysia parse/validation errors enter the application error hook; the hook previously set status and request ID but not `Cache-Control`.
- Decision: set `Cache-Control: no-store` on every response produced by the global error handler.
- Consequences: generic 4xx/5xx error payloads and request IDs are not stored by downstream caches; successful response behavior is unchanged.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No HTTP error response or automated test was performed in this slice.
- Rollback: remove the global error cache header and ADR-025/Security entry; no database or persistent state rollback is needed.

## ADR-026 — Stable error type labels in API logs (2026-11-26)

- Status: implemented locally.
- Context: the global error and readiness handlers logged `error.name`, a mutable free-form string on JavaScript errors.
- Evidence: source inspection found both log paths emitted arbitrary `error.name` values despite the security rule to avoid raw/untrusted log content.
- Decision: map errors through `instanceof` checks to fixed labels for TypeError, RangeError, SyntaxError, generic Error, or unknown; keep the framework error code and request ID as the other correlation fields.
- Consequences: logs cannot include an attacker- or library-supplied custom error name; generic DB/runtime errors remain classed as `Error`. Response payloads and status handling do not change.
- Validation: `bun run typecheck:api`, `bun run build:api`, and `git diff --check` passed. No runtime log event or automated test was produced in this slice.
- Rollback: restore `error.name` usage in both log paths and remove ADR-026/Security entry; no database or persistent state rollback is needed.

## ADR-027 — Owner-approved role names (2026-11-26)

- Status: naming decision approved by the application owner; name-only catalog seed implemented locally; authorization mapping remains pending.
- Context: legacy source uses `admin` and `admin_branch`, while the owner selected new names for the rebuilt application.
- Decision: the DOMPIS v3 target role-name set is `superadmin`, `team_leader`, `helpdesk`, `teknisi`, `senior_leader`, and `officer`. Rename `admin` to `team_leader` and `admin_branch` to `officer`; retain the other four names.
- Consequences: documentation, candidate schema role lists, and the local role catalog use the target names. This decision does not transfer legacy IDs, permissions, scopes, global access, account activation, or user assignments. Technician assignment remains outside product scope. User provisioning and capability grants wait for their owner-approved policies.
- Validation: local development database identity verified as `dompis_v3`, PostgreSQL 18.7, current role `pakbreng`; before migration, `roles`, `permissions`, `role_permissions`, and `users` each contained zero rows. Migration uses `ON CONFLICT (code) DO NOTHING`; post-migration verification recorded in Handover. `git diff --check` passed.
- Rollback: migration is additive; if needed on a disposable database, delete only these six role rows after verifying none are referenced, or restore the verified pre-migration backup. Do not delete referenced roles; production rollout requires a separate reviewed runbook.

## ADR-028 — Guarded local first-user bootstrap (2026-11-26)

- Status: implemented locally; the command has not been run and no user was created.
- Context: HTTP login is implemented, but the development database has no user. Creating an admin endpoint before capability approval would invent administrative authority; leaving no safe first-account path also prevents local authentication QA.
- Evidence: the local role catalog has six approved names and no permission/grant/user rows; `users`, `roles`, and `audit_events` support an explicit role FK, default-false global access, and audit events.
- Decision: add `bun run auth:bootstrap`, restricted to loopback PG18 `dompis_v3`, a first run with no users/permissions/role grants/prior bootstrap event, and an explicit one-of-six role selection. Password is entered in hidden terminal mode and stored only as Argon2id hash. User creation and a PII-minimal audit event commit in one transaction. The account gets no scope, global grant, or role permission.
- Consequences: an operator can provision a local account for login QA without implicitly granting product access. The command is not a general user-management interface and does not run during application startup. It refuses production configuration and repeat bootstrap.
- Validation: Bun 1.4 docs lookup confirmed parameterized SQL and `SQL.begin` transaction/rollback behavior; strict TypeScript check, Bun bundle, root typecheck/build, and `git diff --check` passed (see Handover). The CLI was not executed, and no account/password was created.
- Rollback: remove `auth:bootstrap` from package scripts and delete `scripts/bootstrap-first-user.ts`; no database rollback because command has not been run. If it is run later, remove the user/audit record only through a reviewed local rollback after checking sessions/references.

## ADR-029 — Bootstrap uses application database credentials (2026-11-26)

- Status: implemented locally.
- Context: the first-user bootstrap initially preferred `MIGRATION_DATABASE_URL`, which may have broader schema privileges than the application database role.
- Decision: use only `DATABASE_URL` in the bootstrap CLI; do not fall back to `MIGRATION_DATABASE_URL`. Retain the loopback host, port, database-name, and PostgreSQL-major-version guards.
- Consequences: bootstrap does not inherit the migrator credential. If the application role lacks the minimum local insert/lock rights, it fails closed and the local role configuration must be reviewed; it never silently escalates.
- Validation: strict TypeScript, workspace typecheck/build, and `git diff --check` passed as recorded in Handover. No database or account mutation was performed.
- Rollback: reverting the environment-variable selection would restore the migrator credential fallback; no DB rollback is needed.

## ADR-030 — Clear rejected session cookies (2026-11-26)

- Status: implemented locally.
- Context: `/auth/me` rejected malformed or stale session tokens but left the cookie in the browser, causing repeated unauthenticated requests to resend it.
- Decision: expire a present malformed token and any token that does not resolve to a current active session, using the same `__Host-` cookie path/security attributes. For valid-format rejected tokens, revoke any still-live matching session record before clearing the cookie. Preserve cookies on the database-unavailable 503 path.
- Consequences: stale/revoked/expired/inactive sessions are cleared by the normal session check; an inactive account/role cannot regain an old session if reactivated. Temporary database outages do not sign users out locally. Logout uses the same cookie-expiration attributes.
- Validation: API typecheck/build and `git diff --check` passed; no test suite or database access in this slice.
- Rollback: remove cookie expiration from `/auth/me`; keep the shared expiration attributes used by logout. No DB rollback is needed.

## ADR-031 — Return current-user label from session endpoint (2026-11-26)

- Status: implemented locally.
- Context: after reload, the login screen knew only that `/auth/me` succeeded and displayed a generic name despite the API resolving the authenticated user.
- Decision: include the current session user's own username/display name in the existing `/auth/me` DTO; use the display name to restore the signed-in screen. Identity remains selected by the opaque session token, never by a client-supplied user ID.
- Consequences: session UI is consistent before and after reload. No additional profile endpoint, permission, scope, or user data access was added.
- Validation: API/DB/web typecheck and workspace build passed; no test suite or database access in this slice.
- Rollback: remove the two identity fields from authorization context/API response and restore the generic label in Svelte; no DB rollback is needed.

## ADR-032 — Honor login throttle Retry-After in the form (2026-11-26)

- Status: implemented locally.
- Context: API login throttling returned a `Retry-After` value, but the UI showed a vague wait message and left submit enabled, allowing repeated requests during the lockout interval.
- Decision: display a countdown from a valid positive integer `Retry-After`, disable submit until it expires, cap the client timer at the server's 15-minute policy maximum, and clear the timer when the page unmounts. Keep the alert text stable; expose the changing second count visually without repeated screen-reader announcements.
- Consequences: the UI communicates the server wait and avoids retries that cannot succeed. Server throttling remains authoritative; malformed/missing header keeps the generic error path.
- Validation: Svelte typecheck/build and `git diff --check` passed; no automated test or HTTP runtime request was performed.
- Rollback: remove the countdown state/helper, onMount cleanup, and submit-disable condition; no server/database rollback.

## ADR-033 — Preserve sessions during authentication-store outages (2026-11-26)

- Status: implemented locally.
- Context: `/auth/me` documentation promises 503 with the existing browser cookie preserved when PostgreSQL is unavailable, but a thrown lookup/revocation error was passed to the global error handler and became 500.
- Evidence: the regression test first reproduced HTTP 500 using a synthetic unavailable DB. After the change, the test observed HTTP 503 and no session-cookie expiry; a separate synthetic query failure with a successful connectivity probe still returns 500.
- Decision: on a failed session lookup or stale-session revocation, probe PostgreSQL once. If the probe also fails, log only a fixed event and request ID, return 503 `authentication_unavailable`, and do not mutate the cookie. If PostgreSQL responds, rethrow the original error so application/query faults retain generic 500 handling.
- Consequences: transient store failure no longer appears as a valid anonymous session and does not clear client state. The extra DB probe occurs only on an exceptional auth lookup/revocation path.
- Validation: auth integration test passed with 38 expectations on local PostgreSQL using rollback-only synthetic fixtures; workspace typecheck/build and `git diff --check` passed. No live account or production database was used.
- Rollback: restore direct lookup/revocation behavior in `/auth/me` and remove the regression cases and this ADR; no schema or database rollback is required.

## ADR-034 — Share transaction-aware audit event insertion (2026-11-26)

- Status: implemented locally; admin mutations do not use it yet.
- Context: the audit table and one bootstrap writer exist, while the next organization/user mutations must record audit events in the same transaction as state changes. Duplicated raw insert statements would make field handling and metadata safety inconsistent.
- Decision: add a small DB package `appendAuditEvent` function that accepts the caller's Drizzle database/transaction handle, required actor/action/target/request identifiers, and scalar-only metadata. Do not add a table, index, event taxonomy, retention policy, or audit read permission in this change.
- Consequences: future mutation code can append in the existing transaction and the helper can be tested without persistent fixtures. Event actions and metadata still require per-operation allowlists; the helper is not database-level append-only enforcement and does not grant read access.
- Validation: local PostgreSQL integration test inserted and read a synthetic event in a transaction, then confirmed it disappeared after rollback (1 test, 2 expectations); workspace typecheck/build and `git diff --check` passed.
- Rollback: remove `packages/db/src/audit.ts`, its test/export, and documentation entries; no migration or database rollback is needed.

## ADR-036 — Superadmin control and deferred role cohorts (2026-11-26)

- Status: owner-approved policy recorded; not implemented or seeded.
- Context: owner clarified that `superadmin` controls the application, User Management is superadmin-only for adding/removing users and administering each user's scope, `officer`/`team_leader`/`senior_leader` are equivalent for now, and `helpdesk`/`teknisi` are deferred.
- Evidence: static legacy inspection found the `/superadmin/users` page offers hierarchy, create, list, edit, delete, and reset-password flows. Legacy page access allows `superadmin`/`admin_branch`, while user APIs allow `admin`/`helpdesk`/`superadmin` plus separate scope checks. Legacy `deleteUser` removes scope joins and physically deletes the user; the old reset endpoint sets password to username. These behaviors are inconsistent or unsafe and are not copied.
- Decision: grant target `superadmin` all current in-scope application capabilities, including ticket/report reads, sync monitoring, organization management, user management, and audit reading. Interpret full application control as explicit global data scope, and let only superadmin grant/revoke global or hierarchical user scope. Restrict v3 User Management to superadmin. Implement user removal as deactivation/soft deletion to retain historical references and audit. Keep the three named middle roles equivalent to one another but grant them no capabilities until their common capability set is defined. Keep helpdesk and teknisi deny-by-default until later approval; technician assignment stays excluded.
- Boundaries: this does not activate or migrate legacy users/grants. Role changes and credential resets through User Management still need an explicit secure policy; never copy the legacy username-as-password reset. Enforce no self-demotion/self-scope removal and protect the last active global superadmin unless a reviewed recovery design replaces those safeguards. Audit metadata allowlist/retention remains open.
- Consequences: docs now contain a partial approved matrix; `role_permissions` remains empty and no User Management API/UI or database mutation was performed. If owner intended “full control” to exclude global ticket/report access, revise the global-scope interpretation before seeding grants.
- Validation: read-only source inspection only; no database access. `git diff --check` is the documentation validation for this change; no application test was run.
- Rollback: revert this ADR and corresponding approval entries in `Authorization-Capability-Discovery.md`, `Legacy-Role-Discovery.md`, `Phase-2-Organization-Auth.md`, and `Handover.md`; no application/database rollback is needed.
- Owner approval: current conversation, 2026-11-26 (superadmin full control, superadmin-only user management, three-role equivalence, helpdesk/teknisi deferred).

## ADR-037 — Seed only owner-approved superadmin capabilities (2026-11-26)

- Status: additive migration prepared; local application blocked by database transport; no migration rows or grants changed.
- Context: ADR-036 approved superadmin full control, while other role capabilities remain deferred. Protected routes currently deny all users because the permission catalog and grants are empty.
- Evidence: Drizzle reports no schema changes are required. Local PostgreSQL preflight through the verified `dompis_v3` socket showed one `superadmin` role, zero target permissions/grants, and zero users. The configured Bun migration URL resolves to `127.0.0.1:5432`, where TCP connection is refused; a later psql socket attempt was denied by the sandbox.
- Decision: add an idempotent data-only Drizzle migration that inserts the ten in-scope permission catalog entries and grants them only to role code `superadmin`. Do not change any user's `global_scope`, active status, password, or scope; do not assign permission to other roles. Use `ON CONFLICT DO NOTHING` so reruns do not duplicate or overwrite permission descriptions/grants.
- Consequences: once applied, future superadmin sessions resolve the approved capabilities; current zero-user database gains no user access, and non-superadmin roles remain denied. Migration is not applied until the configured DB transport is available and target is reverified.
- Validation: `bun run db:generate` reported 19 tables and no schema drift; workspace `bun run typecheck` and `bun run build` passed; `git diff --check` passed. `bun run db:migrate` failed before executing SQL with `ERR_POSTGRES_CONNECTION_REFUSED`; no DML occurred. No migration-specific database test could run because database connectivity was unavailable.
- Rollback: because migration has not run, remove its SQL file and Drizzle journal/snapshot entries. After a future apply, roll back only the ten corresponding superadmin role-permission rows and permission catalog entries after confirming none are referenced; never revoke via broad permission deletion if other roles/users have adopted them.
- Owner approval: ADR-036, current conversation, 2026-11-26.

### ADR-037 execution update — 2026-11-26

- The initial Bun migrator attempt failed before SQL execution because configured TCP `127.0.0.1:5432` refused connections. The reviewed migration was then applied transactionally to verified local PostgreSQL 18.7 `dompis_v3` using psql over the local socket, after explicit sandbox escalation.
- Actual affected rows: 10 permission catalog rows, 10 superadmin role grants, and 1 Drizzle migration ledger row. Post-apply verification: 10 target permissions, 10 superadmin grants, 0 grants to other roles, 0 users. No account/global-scope/user-scope data changed.
- The SQL and Drizzle journal checksum matched (`92e5ffbc951f6d530f7cc824117b0ef60c15a032aa72ede11cc8e6fb26b9f8c3`). Re-running the SQL is idempotent. The normal Bun migrator must be connectivity-verified before it is relied on for future migrations.
- Rollback: on this local development database, remove only role-permission rows for the ten ADR-037 permission codes, then remove those permission rows and the corresponding Drizzle ledger row in one reviewed transaction; no users or references existed at application time.

## ADR-038 — Bootstrap the first account as global superadmin (2026-11-26)

- Status: implemented locally; bootstrap command not executed and no account created.
- Context: ADR-036 grants superadmin full application control and global data scope, and ADR-037 has seeded its ten capabilities. The existing bootstrap would reject any non-empty permission catalog and create a first account without grants or scope, leaving no usable way to enter User Management.
- Decision: restrict the one-time local bootstrap to the `superadmin` role; require exactly the ten approved permission catalog entries/grants, all grants assigned to superadmin, zero users, and no prior bootstrap audit event. Create the initial account with `global_scope=true` and record only role code/global-scope boolean in its audit metadata. Password remains hidden and Argon2id-hashed; retain loopback PG18 database guards and one-transaction user/audit creation.
- Consequences: running `bun run auth:bootstrap` on the guarded local dev database provisions a usable initial administrator; it does not create defaults, migrate legacy accounts, or provide subsequent account management. No legacy data or credentials are read.
- Validation: strict standalone TypeScript check for `scripts/bootstrap-first-user.ts`, workspace typecheck/build and `git diff --check` passed. Bootstrap was not executed; no user was created. Database permission/grant preflight was verified separately under ADR-037.
- Rollback: restore ADR-028 bootstrap behavior and the earlier zero-capability account policy in `scripts/bootstrap-first-user.ts`, `docs/Getting-Started.md` and `docs/Security.md`; no database rollback because bootstrap was not run.
- Owner approval: ADR-036, current conversation, 2026-11-26.

## ADR-039 — Add superadmin-only User Management vertical slice (2026-11-27)

- Status: implemented locally; database-backed API and browser verification remain pending.
- Context: owner approved superadmin control and a superadmin-only user administration feature for creating/removing users and controlling their data scopes. The local permission catalog grants `users.read`, `users.manage`, and `organization.read` only to `superadmin`; the development database currently has no user to exercise those grants.
- Decision: add bounded, keyset-paginated user listing and detail, plus account creation, scope/global-scope replacement, and soft deactivation routes. Enforce capability and explicit global scope server-side; mutations require exact configured Origin and double-submit CSRF validation. Recheck the actor's active superadmin/global-scope/permission state in a serialized transaction. Use Argon2id for the operator-supplied initial password; only superadmin may receive global scope, and creation of a global account requires password reauthentication. Existing-account scope changes require reauthentication, revoke target sessions, increment `scope_version`, and are blocked for self; prevent self-deactivation and removal of the final active global superadmin. Commit each mutation with allowlisted, non-sensitive audit metadata. Add a responsive role-aware UI, while keeping the API authoritative.
- Boundary: role is selectable at creation, but changing an existing user's role and password reset/change are not implemented. Initial credentials must be conveyed through a separate secure channel. No users, scopes, sessions, or organization data were written in this work. No new table, index, worker, or runtime infrastructure was added.
- Consequences: superadmin can administer users once a first account is provisioned using the guarded bootstrap. Other roles remain denied by current capability grants. Organization mutation workflows, audit read/retention, and operational-role capabilities remain open.
- Validation: local `bun run typecheck`, `bun run build`, `bun test apps/api/src/user-security.test.ts`, and `git diff --check` passed. No DB-backed user route test or browser QA was run; the Bun API database transport was unavailable, and no user was provisioned.
- Rollback: remove `apps/api/src/users.ts`, its app composition and dependency declaration if not used elsewhere; remove the admin Svelte route and navigation/proxy changes; remove `validateMutationSecurity` export only if no other caller uses it; revert this ADR, Security/Phase 2/Handover entries. No database rollback is required.
- Owner approval: user administration scope and superadmin-only access approved in current conversation on 2026-11-27. Initial-password handoff and lack of role/password editing are implementation boundaries, not an approved credential recovery policy.

## ADR-040 — Verify User Management mutations with rollback-only PostgreSQL fixtures (2026-11-27)

- Status: implemented locally; the test requires the guarded local development database.
- Context: the User Management API had only Origin/CSRF unit coverage; transactions, hierarchy validation, audit writes, and session revocation had not been exercised through HTTP routes.
- Decision: add an integration test that refuses any database URL outside loopback `dompis_v3`, creates only synthetic role-linked users, sessions, and organization hierarchy inside a transaction, exercises list/create/detail/scope replacement/deactivation, verifies scope version/session revocation/audit actions/self-deactivation denial, then deliberately throws a sentinel to roll back every fixture. Keep test credentials synthetic and never log database URL or payload.
- Consequences: route behavior and transactionally written audit events are verified without persistent account/data changes. Browser behavior and failure cases requiring additional owner policy remain separate.
- Validation: `bun --env-file=.env test apps/api/src/users.test.ts` passed (1 test, 15 expectations) against local PostgreSQL development `dompis_v3`; the initial sandboxed attempt failed because TCP was blocked, and the same guarded test passed with approved DB access. `bun run typecheck:api` and `git diff --check` passed. No production target was accessed.
- Rollback: remove `apps/api/src/users.test.ts` and this ADR; no database rollback is needed because the test transaction is deliberately rolled back.

## ADR-041 — Browser QA with temporary local fixtures and verified cleanup (2026-11-27)

- Status: completed locally; QA fixtures removed.
- Context: User Management integration tests passed, but permission navigation and cascading scope controls had not been exercised in a real browser. A rollback-only DB transaction cannot be shared with separately running web/API processes.
- Decision: create temporary synthetic global-superadmin and five-level organization fixtures only in PostgreSQL development `dompis_v3` (loopback, PG18), perform browser login, verify the privileged navigation and list, create an officer with an Area grant, replace it with a Workzone grant, and deactivate the created user. Remove the exact fixture users, scope, related audit events and hierarchy rows after QA, then query exact fixture identifiers to prove cleanup. Stop local dev processes and close the browser session.
- Evidence/result: browser showed the superadmin User Management link, rendered the user list and create form, accepted Area scope, saved Workzone-only scope after removing Area, and the target account was `active=false` in PostgreSQL before cleanup. Cleanup removed 2 users, 1 scope, 4 related audit events, and 5 hierarchy rows. A post-cleanup query returned zero for each test username and hierarchy code. No ticket/business records were used.
- Boundaries: browser QA did not cover inactive-parent rejection, non-superadmin denial, theme persistence, or operator bootstrap. The wait for a guessed success message timed out after the deactivate click; the database state was independently checked and confirmed the account inactive. No screenshot was requested or saved.
- Rollback: no persistent application/database rollback remains; all temporary data was removed and both local servers/browser were stopped.

## ADR-042 — Separate admin API URLs from SvelteKit admin pages (2026-11-27)

- Status: implemented locally.
- Context: browser QA found that client-side navigation to `/admin/users` worked, but opening or reloading that URL was intercepted by Vite's `/admin` proxy and returned API JSON `{error: "forbidden"}` instead of the SvelteKit page. The same path prefix was used by both browser pages and API resources.
- Evidence: direct `agent-browser open http://localhost:5173/admin/users` initially returned the API forbidden response. After moving admin API endpoints to `/api/admin/*` and the Vite proxy to `/api/admin`, direct route navigation rendered the user page; an officer got page-level access denial, and `/api/admin/users` independently returned 403.
- Decision: keep UI routes at `/admin/*`; put admin API endpoints at `/api/admin/*`; proxy only `/api/admin` to Elysia. Update User Management UI calls, route integration tests, CSRF unit paths, Architecture and Getting Started docs. Avoid a broad `/admin` proxy.
- Consequences: direct open/reload and client-side navigation share the same SvelteKit page behavior; API authorization remains server-enforced on a distinct route namespace.
- Validation: workspace typecheck and build passed; `bun test apps/api/src/user-security.test.ts` passed (1 test, 5 expectations); rollback-only User Management PostgreSQL integration passed (1 test, 15 expectations). Browser verified role denial (API 403), inactive-parent scope rejection (400 `scope_target_unavailable`, zero inactive branch options), direct `/admin/users`, and light-theme persistence after reload. Temporary DB fixtures were removed and exact user/master counts verified zero. `git diff --check` passed.
- Rollback: restore API route paths and frontend fetch URLs to `/admin/*`, restore Vite `/admin` proxy, and revert docs/this ADR. This reintroduces the page/proxy collision. No schema or persistent data rollback is needed.

## ADR-043 — Preview inherited user impact before organization child creation (2026-11-27)

- Status: implemented locally as read-only API; no organization mutation is available yet.
- Context: creating a child beneath a scope-grant target implicitly expands that user's future data coverage because grants follow the active hierarchy. Organization mutations must show affected users before changing the hierarchy; no create/deactivate/reparent API existed.
- Decision: add `GET /api/admin/organization/child-impact?level=<child-level>&parentId=<active-parent-id>` (parent omitted for new Area). Require `organization.manage`, explicit global scope, and current active `superadmin` identity. Resolve and validate the entire active parent path. Return distinct active-user counts split into explicit global and inherited-scope users, plus a bounded UUID keyset page of affected usernames/display names/role and the exact matching ancestor grant levels. Overlapping grants produce one user row. For a new Area, only existing global users are affected. Do not mutate state or audit a read-only preview.
- Consequences: Superadmin can inspect the scope expansion footprint before a future create flow. Counts are a point-in-time snapshot and do not constitute a durable approval token. Any eventual mutation must recalculate the preview inside its transaction, compare the acknowledgement, serialize hierarchy/user-scope writes, audit the mutation, and invalidate affected scope versions/sessions. Do not implement reparenting without a reviewed reconciliation contract.
- Validation: API typecheck passed; `bun --env-file=.env test apps/api/src/organization-impact.test.ts` passed (1 test, 15 expectations) against local PostgreSQL `dompis_v3` using rollback-only synthetic users and hierarchy; full workspace build passed; `git diff --check` passed. No persistent records or schema changes.
- Rollback: remove `apps/api/src/organization-impact.ts`, its app composition and integration test, plus Security/Architecture/Phase 2/Handover docs. No database rollback is needed.

## ADR-044 — Bind hierarchy child creation to acknowledged impact and expose a minimal audit projection (2026-11-27)

- Status: implemented locally; audit retention and hierarchy deactivation policy remain open. Reparenting is covered by ADR-045.
- Context: a read-only impact page alone cannot safely authorize hierarchy creation because ancestor grants begin covering the new child and the affected set can change between preview and save. The audit table also contains free-form JSON metadata whose writers have not yet been normalized to one public catalog.
- Decision: issue a five-minute process-HMAC token from child-impact preview, bound to actor, level, parent, count, and sorted affected-user ID fingerprint. Creation requires Origin/CSRF and password reauthentication, serializes with user administration, recomputes impact and rejects stale tokens, inserts the child, increments impacted users' scope versions, revokes their live sessions, and writes audit in one transaction. Add `GET /api/admin/audit-events` with superadmin/global authorization and bounded actor-bound keyset pagination over UUIDv7 IDs. Return only ID, actor, action, target, request ID, and timestamp; never select `audit_events.metadata` or provide delete/export behavior.
- Consequences: stale or restarted preview tokens fail closed; all affected users, including a global administrator whose data universe expands, must log in again. The reader has a small explicit projection and cannot leak arbitrary metadata. The table retains data according to the database's current behavior; this ADR does not set a retention period.
- Validation: organization integration test passed (1 test/24 expectations), including stale preview, CSRF, transactional create/audit, scope-version increment and session revocation. Audit reader integration test passed (1 test/11 expectations), including role denial, keyset completeness, forged cursor rejection and metadata omission. Workspace typecheck/build and `git diff --check` passed.
- Rollback: remove `POST /api/admin/organization/children` and preview token issuance, revert the organization form and audit API/UI composition, and revert the documentation. No schema change or persistent fixture is part of this slice.

## ADR-045 — Preview and serialize hierarchy reparenting (2026-11-27)

- Status: implemented locally; parent deactivation remains excluded.
- Context: the Phase 2 gate requires hierarchy reparenting and access revocation tests. A parent change alters effective data coverage for users with grants on old/new ancestor paths and changes current hierarchy labels for users scoped directly to the moved subtree.
- Decision: allow move of Region, Branch, Service Area, and Workzone to a different active immediate parent; Area is a root and cannot move. Add bounded active-node search. Preview returns a bounded affected-user page and a five-minute actor/node/old-parent/new-parent-bound HMAC token containing the sorted affected-user count and SHA-256 fingerprint. Mutation requires exact Origin, CSRF, reauthentication, active global superadmin, active destination ancestry, and unchanged source parent. Under the same user-admin serialization lock, compare impact, update exactly the immediate parent FK, increment impacted scope versions, revoke sessions, and audit atomically. Destination natural-code conflicts return 409; no physical deletion or data rewrite occurs.
- Consequences: all affected users, including global users and grants inside the moved subtree, must log in again. Tickets continue referencing the same Workzone UUID; reports use the documented current hierarchy, so historical grouping labels may change. Moves do not fabricate ticket events or alter ticket rows.
- Validation: rollback-only PostgreSQL integration passed (1 test/15 expectations): active node search, impacted users from both parents and subtree, stale preview rejection, successful move, target parent update, scope-version increment, session revocation and audit event. Workspace typecheck passed. Browser authenticated move was not run; UI direct-route/unauthenticated denial was separately verified.
- Rollback: remove the move API/UI and revert the documented links/ADR; no schema migration exists. Do not reverse a production move by issuing another move without taking and reviewing a fresh preview/audit action.

## ADR-046 — Close Phase 2 technical gate; retain deny-by-default business policy (2026-11-27)

- Status: Phase 2 implementation gate complete locally; operational role grants remain pending owner policy.
- Context: the documented Phase 2 gate requires session/RBAC foundation, five-level organization, scope enforcement, revoke/reparent, audit, and tests. Authenticated browser verification was the remaining implementation QA item. Separate policy questions concern the common capability set for the equivalent middle-role cohort, audit retention, and possible organization-node deactivation; migration crosswalk belongs to Phase 0C/Phase 3.
- Decision: close the Phase 2 implementation gate after authenticated UI QA verifies organization child creation, impact-aware reparent, session revocation, and audit visibility, followed by exact synthetic-fixture cleanup. Keep `officer`, `team_leader`, and `senior_leader` with the same zero-grant role state until the owner defines their common operational capabilities; continue deferring `helpdesk` and `teknisi`. Do not treat audit retention, node deactivation, or migration crosswalk as implicit features or invent their policy.
- Consequences: Phase 2 technical foundation can be reviewed and used for local development, while non-superadmin application access remains denied. No production readiness, legacy parity, data migration, or cutover is implied.
- Validation: authenticated browser created one synthetic Area, moved one synthetic Region, observed two affected users, verified 1-session and 2-session revocations and both audit actions, and confirmed audit metadata was not exposed. Cleanup removed exactly 2 users, 1 scope, 1 region, 3 areas, and 2 audit events; exact post-cleanup fixture checks returned zero. Workspace typecheck and full build passed; organization impact/move/audit integration suites passed with 24/15/11 expectations; `git diff --check` passed. All DB work targeted local PostgreSQL 18 `dompis_v3`; no production access.
- Rollback: this is a status/policy record; revert the status wording and ADR if browser evidence is invalidated. There is no persistent fixture or schema migration to roll back.

## ADR-035 — Add scoped ticket list with signed keyset cursors (2026-11-26)

- Status: implemented locally; `tickets.read` remains an unseeded candidate pending owner approval.
- Context: Ticket Management had exact incident detail but no bounded list/search path. Lists, direct filters, and detail must enforce the same permission and hierarchical scope, and deep offset pagination is excluded by query standards.
- Decision: add `GET /tickets` with a 50-row default and 100-row maximum, exact incident/service-number search, exact stored status and operational bucket filters, canonical lifecycle filters, and optional hierarchy ID filters that only intersect access. Use the shared `ticketAccessPredicate` in the same Drizzle query; return an explicit projection without service number, summary, or detail. Do not add total-count queries.
- Cursor contract: order by `reported_at DESC NULLS LAST, id DESC`; preserve PostgreSQL microseconds as UTC text to avoid Date millisecond truncation. HMAC-sign cursor claims bound to user, permission set, global-scope bit, scope version, and normalized filters. Keep the signing key random and process-local; restarts invalidate cursors. Multi-replica deployments need a shared protected key before they can share cursors.
- Consequences: list and detail share the existing fail-closed authorization predicate and candidate permission. Missing scope yields no rows; missing permission still returns 403. Null reported dates remain pageable at the end. No index, migration, dependency, role grant, KPI rule, or database schema was added.
- Validation: API auth/ticket PostgreSQL integration test passed with 68 expectations and rollback-only synthetic records, including unauthenticated 401, no-permission 403/private-no-store list/detail denials, and 20 concurrent login failures producing exactly 10 verification attempts + 10 throttles; cursor unit tests passed (2 tests, 10 expectations); shared authorization integration test passed (1 test, 9 expectations); workspace typecheck/build and `git diff --check` passed. No large-dataset query plan or performance benchmark was run.
- Rollback: remove the list route and cursor codec/tests, revert `listTickets`/exports, and restore the Phase 2/Decision Log/Handover text. No migration or persistent fixture rollback is required.
## ADR-047 — Register legacy MySQL for bounded read-only discovery (2026-11-27)

- Status: approved for the current discovery task only; not migration-source approval.
- Context: Phase 0C needs current aggregate evidence for Workzone uniqueness and the full legacy user-scope baseline. The local target had been identified in Phase 0A but its data provenance was unclassified and it had not been registered for reads. Broad owner authorization allows local DB access; `Database-Access.md` requires target guard, bounded queries and no secret disclosure.
- Decision: register loopback MySQL `dompis_db`/`mysql_baru` as a local legacy discovery target with unclassified row provenance. Permit only metadata and aggregate read-only queries over named ticket/master/user-scope tables, with an explicit read-only transaction, statement timeout, target guard, and no raw user/ticket values in output. Do not treat it as disposable or as an immutable migration snapshot. Record the effective principal as overprivileged `root@%`; no write operation is allowed under this registration. A separate least-privilege migration role and consistent snapshot remain mandatory before ETL.
- Evidence: identity query verified `dompis_db`, loopback port 3306, MySQL 8.0.46 and `root@%`. One transaction confirmed six known MySQL column drifts; byte-exact normalized key aggregate found 393/393 unique `service_area.nama_sa`, 391/465 ticket keys matched, 74 unmatched (7,171 rows), 47 blank/null ticket rows. Legacy scope expansion found 17,969 junction pairs, 611,066 direct-FK pairs, 16,139 overlaps, 612,896 union pairs across 4,085 users, and 13/4,098 users with no derived leaf. No identifiers or row-level values were output.
- Consequences: C0C-03 and C0C-04 aggregate evidence is stronger, but official Workzone identity/crosswalk, role/global exceptions, per-user new-scope parity, owner policy and account activation are unresolved. A root credential was used only inside guarded read-only transactions; move future discovery to a least-privilege read role if available.
- Validation: identity/session verified; each query ran with MySQL `MAX_EXECUTION_TIME`, in `START TRANSACTION READ ONLY`, then rolled back. No database row/schema was written. Aggregate query was not a performance benchmark and did not create a durable snapshot.
- Rollback: remove this target registration and discovery-only query scope from `Database-Access.md`; no database rollback is needed. Do not revoke/change any shared credential as part of rollback without a separate approved operation.

## ADR-048 — Record owner-provided ticket lifecycle status groups (2026-11-27)

- Status: approved business mapping for the enumerated status values; source validation and remaining lifecycle/KPI rules remain open.
- Context: Phase 0C had no owner-approved mapping from upstream status to open/closed lifecycle or definition for a ticket returning from closed status to open status.
- Decision: map `NEW`, `DRAFT`, `ANALYSIS`, `PENDING`, and `BACKEND` to open; map `FINALCHECK`, `RESOLVED`, `MEDIACARE`, `SALAMSIM`, and `CLOSED` to closed. For the same incident, a transition from a listed closed status to a listed open status is a reopen. Preserve the exact listed labels as provided; do not infer case normalization, additional statuses, KPI eligibility, timestamps, source priority, or history representation.
- Evidence: explicit business rule provided by the application owner in the conversation on 2026-11-27.
- Consequences: this resolves only the enumerated status classification and conceptual reopen rule. Unknown/unlisted values remain unresolved; closure timestamp/timezone, source version/conflict and authoritative response-level transition evidence still require sanitized fixtures and owner decisions. KPI and reporting predicates remain separate and unapproved.
- Validation: enumerated cases are specified in `Phase-0C-Lifecycle-Golden-Fixture.md`; documentation consistency review and `git diff --check` passed. No code, database, endpoint, or automated test suite was run.
- Rollback: revert this ADR and the corresponding owner-provided mapping entries in `Business-Rules.md`, `Phase-0C-Contract-Access-Discovery.md`, `Phase-0C-Owner-Decision-Packet.md`, and `Handover.md`. No data migration or database rollback is required.

## ADR-049 — Add Drizzle schema for local source_vlookup mappings (2026-11-27)

- Status: schema and generated migration added locally; migration is not applied and mapping rows are not imported.
- Context: legacy ticket classification derives `jenis_tiket_1` and `jenis_tiket_2` using `source_vlookup` rows keyed by channel `value_id`, `customer_type_key`, and `realm_b2b`. The v3 ticket schema already stored the resulting type fields but lacked the local mapping table.
- Decision: add a Drizzle `source_vlookup` table with UUIDv7 row ID and legacy mapping columns/bounds. Keep classification inputs in a local reference table and store resulting classification values on ticket snapshots; do not add runtime FK from tickets. Do not create lookup indexes or natural-key uniqueness constraints until source duplicate/normalization checks and actual lookup workload are validated. Do not seed or migrate mappings under this schema-only change.
- Evidence: checked legacy Prisma `sourceVlookup`, its cache lookup paths, and the supplied seed script; mapping fields are `value_id`, `description`, `jenis_tiket`, `customer_type_key`, `jenis_tiket_2_val`, `realm_b2b`, `flag_1`, and `flag_2`. Static seed excerpt had unique normalized keys within each lookup family, but this does not prove live source-table uniqueness.
- Consequences: generated types and migration exist. The mapping authority was later resolved by ADR-050: use legacy database `source_vlookup`, not the checked-in seed when they differ. The bounded local aggregate duplicate audit is recorded in the Phase 0C reference. Before runtime classifier/ETL, still capture the authoritative mapping from a registered consistent snapshot and provide golden fixtures for lookup precedence/output; do not treat the earlier missing-owner-decision wording as current.
- Validation: `bun run db:generate` initially reported 20 tables and generated the schema-only SQL; named migration regeneration `bunx drizzle-kit generate --config=packages/db/drizzle.config.ts --name=source_vlookup` succeeded. No migration was applied to PostgreSQL. Typecheck and `git diff --check` are recorded in Handover.
- Rollback: remove `sourceVlookup` and inferred type exports, delete the generated `0004_source_vlookup.sql` and snapshot/journal entry, and revert SQL/readiness/packet documentation. No database rollback is needed because no DDL ran.

## ADR-050 — Apply owner clarifications for lifecycle and ticket-type mapping (2026-11-27)

- Status: owner-approved business clarifications; NOSSA source fixtures and historical migration snapshot remain separate technical gates.
- Context: prior discovery repeatedly asked the owner to reconfirm the lifecycle lists, source of ticket type mappings, and the Reseller label after the owner had already supplied these directions.
- Decision: use the owner-provided open set (`NEW`, `DRAFT`, `ANALYSIS`, `PENDING`, `BACKEND`) and closed set (`FINALCHECK`, `RESOLVED`, `MEDIACARE`, `SALAMSIM`, `CLOSED`). For the same incident, a transition from one of the listed closed states to one of the listed open states is a reopen. Any status outside those sets remains `unknown`; preserve its raw label and do not infer lifecycle. Legacy `OPEN`/`CLOSE` are not silently added to the owner-provided sets.
- Decision: `source_vlookup` in the registered legacy database is the authoritative mapping source for producing `jenis_tiket_1` and `jenis_tiket_2`; the checked-in seed is not authoritative when it differs. In the v3 classification output, former `RESELLER` values are consolidated into `INDIBIZ`; `RESELLER` is not a separate v3 ticket type. Keep classifier overrides and TTR outputs as separate rule paths. For the conflicting Indibiz threshold, preserve the executable legacy config behavior (24 hours) as the parity candidate; mark matrix values (Indibiz 4h / old Reseller 6h) as stale contradictory documentation, not a second simultaneous threshold. B2C unknown type remains not-evaluated in compliance; a 24h display fallback is display-only.
- Consequences: no additional owner decision is needed for the already provided status groups, reopen rule, mapping source, or Reseller→Indibiz rename. Source-backed closed/reopen API fixtures remain necessary to validate response shape and merge behavior. Mapping contents must be captured from the authoritative table in the approved snapshot; the current live local aggregate differs from the checked-in seed. TTR metrics remain separate: compliance, priority countdown, displayed Max TTR and MTTR must not be merged into one calculation.
- Evidence: owner messages on 2026-11-27; local aggregate profile of `dompis_db.source_vlookup` (135 rows, 20 customer-type keys, 40 realm keys; zero duplicate groups under tested normalization); executable legacy `jenis-tiket.ts` uses 24h for Indibiz/Reseller while the legacy SLA matrix lists 4h/6h.
- Later clarification: ADR-051 records the owner's maximum-close threshold catalogue as the intended input and confirms INDIBIZ 24h; the conflicting legacy matrix remains historical discrepancy evidence only.
- Validation: documentation and source-evidence cross-check; no code, database rows, schema, live API, or automated tests changed.
- Rollback: revert this ADR and associated owner-approved wording in business rules, phase discovery, owner packet, legacy field mapping and TTR reference. No database rollback is needed.

## ADR-051 — Record NOSSA incident samples and owner TTR maximums (2026-11-27)

- Status: owner-supplied technical examples and maximum-close threshold catalogue recorded; remaining endpoint ordering and metric implementation semantics stay open.
- Context: Phase 0C had no sanitized `/nossa-closed` response pair, and prior notes incorrectly asked the owner to resend the maximum hours per ticket type.
- Evidence: owner supplied one incident queried by incident from `/nossa` while `BACKEND` and later `/nossa-closed` while `CLOSED`; samples differ in casing, nullable fields, timestamp updates and scalar types. Values containing customer/employee identifiers and free text were removed in the checked-in synthetic fixture. Owner reconfirmed the previously supplied type TTR values are maximum hours allowed before close; old `RESELLER` criteria are under `INDIBIZ` per ADR-050.
- Decision: use the sanitized pair in `Phase-0C-NOSSA-Incident-Fixture-Sanitized.json` to validate representative envelope and row shape and current-state open→closed change. Treat the owner-provided maximum-hour catalogue in `Phase-0C-Legacy-Classification-TTR-Reference.md` as the threshold input; do not ask the owner to resend it. `TTR_Customer` and `TTR_END_TO_END` are source measurements and must not be mistaken for those thresholds. Preserve the former Reseller threshold/category as Indibiz according to the owner's supplied catalogue.
- Consequences: `nossa` versus `nossa_closed` have response key-case differences (including `summary`/`Summary`, `witel`/`Witel` and other fields), and the closed sample includes two property names prefixed by CRLF. The fixture demonstrates open then closed, not a closed→open reopen. Pagination completeness, tie ordering, source version/cursor, raw TTR field units/rounding, per-metric clock basis and archive/PII retention remain open.
- Validation: sanitized fixture JSON syntax and `git diff --check`; no API request, database access, or application test was run.
- Rollback: remove the sanitized fixture and revert this ADR and related discovery wording; no runtime/database changes.

## ADR-052 — Set Regular countdown to 24h and defer MTTR (2026-11-27)

- Status: owner-approved v3 product decisions; booking/guarantee source behavior verified by static inspection of the legacy checkout.
- Context: legacy priority countdown uses a 36h Reguler bucket, while the owner-provided maximum-close catalogue and compliance threshold use 24h. The owner explicitly changed the v3 countdown to 24h and asked to defer MTTR.
- Decision: v3 Regular priority countdown is 24h; do not carry over the legacy 36h countdown. MTTR is deferred and is not part of the current Phase 0C exit or implementation scope until the owner resumes it. Compliance remains based on `reported_date` plus the applicable maximum threshold and compares `resolve_date` to that deadline.
- Legacy Max TTR display evidence: `reported_date` must parse first. If `booking_date` parses, display deadline is booking +3h and this branch takes precedence regardless of guarantee or flag. Otherwise, if normalized guarantee is `GUARANTEE` and the raw flag is `P1` or `P+`, display deadline is reported +3h. Otherwise the legacy function tries stored customer max-TTR date, compliance-derived threshold, static ticket-type display threshold, then customer-type fallback. The guarantee branch does not run when a valid booking date exists. Preserve this as observed legacy behavior; do not infer a different condition.
- Consequences: compliance, priority countdown and displayed Max TTR remain separate. Legacy countdown remains documented as 36h solely for comparison; v3 override is 24h. Booking/guarantee display rules are source-backed. PRD and owner decisions establish compliance fields/comparison and high-level menu date/population defaults; remaining Semesta interval/granularity and non-SLA metric membership/denominators are tracked in Phase 0C. NOSSA raw TTR units are needed only if those measured values are displayed/used. MTTR source behavior remains in legacy notes but is deferred.
- Evidence: owner messages on 2026-11-27; read-only inspection of `dompis_v2/app/libs/tickets/effective.ts`, `dompis_v2/app/libs/priority/ttr.ts`, and `dompis_v2/app/config/priority-rules.ts` (`BOOKING_DEADLINE_HOURS=3`, `GUARANTEE_ESCALATION_HOURS=3`).
- Validation: static source trace and documentation review; no test/build, database, or API call.
- Rollback: revert ADR-052 and corresponding v3 countdown/MTTR documentation; no runtime/database change.

## ADR-053 — Set Semesta default and select migration source (2026-11-27)

- Status: owner-approved product/source-selection decisions; snapshot and migration execution remain gated.
- Context: Semesta summary and trend previously had inconsistent legacy defaults; GAUL semantics were not approved; the registered local MySQL database had an unclassified source purpose.
- Decision: Semesta opens to the most recent 30 days using `reported_date`, with summary and trend sharing that range. Defer GAUL/recurring from initial release until its definition is approved. Treat the MySQL database named `dompis_db` that the owner sees in phpMyAdmin as the intended source for historical migration.
- Consequences: no all-time headline vs bounded trend mismatch; GAUL is not an active implementation/KPI gate; no need to ask again whether this named database is the logical source. The source still needs an immutable consistent snapshot, provenance/restore evidence, least-privilege read role, PostgreSQL migration role, and isolated rehearsal before ETL.
- Evidence: owner message on 2026-11-27. No database or endpoint was accessed for this decision.
- Rollback: a future product change must supersede this ADR with an explicit owner decision and update PRD, Business Rules, and reports; source selection can only be changed before migration by registering the replacement source and a new snapshot. No runtime/schema/database change in this ADR.

## ADR-054 — Retain all ticket history without automatic expiry (2026-11-27)

- Status: owner-approved historical data-retention requirement; sensitive archive read permission remains deny-by-default pending explicit capability review.
- Context: the legacy ticket has 84 scalar fields across canonical facts, historical calculations, local/manual metadata, and sensitive customer/technician values. The owner clarified that ticket data must continue to be stored as history.
- Decision: retain all historical ticket records and original field values, including legacy-only and sensitive fields, without automatic expiry/deletion. No field is dropped solely because it is not shown in the four current menus. Invalid or colliding records retain their source values in a quarantine/archive record with a reason. Keep sensitive values out of ordinary UI/API/export and fixtures/logs; do not enable an archive reader until its explicit authorization and audit behavior are reviewed.
- Consequences: archive retention duration is no longer an open owner question. Migration/ETL must preserve source values and report exact ID accounting. `ticket_legacy_archive`/archive representation and the restricted read path still need source-field validation, least privilege, backup/restore, and capacity/security review. This decision does not authorize a data copy or production operation.
- Evidence: owner clarification on 2026-11-27. No database was accessed for this decision.
- Rollback: do not silently shorten or purge history; a future retention exception requires an explicit owner decision, impact inventory, backup and audited migration plan. No runtime/schema/database change in this ADR.

## ADR-055 — Normalize only verified NOSSA field aliases and decimal representations (2026-11-27)

- Status: discovery-backed adapter contract candidate; implementation remains gated on full upstream contract validation.
- Context: the sanitized open/closed pair and the owner's supplied full examples show casing differences between `/nossa` and `/nossa-closed`, two closed keys with a leading CRLF, and numeric values represented as either JSON numbers or decimal strings. The closed sample also populates some fields that are null in the open sample.
- Decision: recognize only the aliases listed in `Field-Mapping.md`, including the two exact CRLF-prefixed key spellings. When canonical and alias keys coexist, compare normalized values and quarantine conflicts. Parse approved numeric fields strictly from either finite JSON number or complete decimal string, reject malformed values, and bind PostgreSQL `numeric` using decimal strings. Validate JSON parser precision before implementation. Treat missing keys as distinct from explicit null; never clear an existing value due only to absence. Preserve the legacy history independently of these live-source normalization rules.
- Consequences: adapter behavior is deterministic for observed variants and malformed/unrecognized property names remain visible as contract gaps instead of being silently normalized. This does not define pagination, timestamp ordering, sparse-field semantics, closed-window completeness, or closed→open replay precedence. Decimal parser precision remains an implementation validation item.
- Evidence: checked-in sanitized fixture and owner-provided sanitized endpoint pair on 2026-11-27; read-only local comparison against `Field-Mapping.md` and `packages/db/src/schema.ts`. No live endpoint, database, or customer data was accessed.
- Validation: fixture key/type comparison and `git diff --check`; no tests/build run.
- Rollback: revert the documented aliases/parser contract if upstream contract evidence contradicts it, then version the replacement and update fixtures/mapping before adapter rollout. No runtime/schema/database change in this ADR.

## ADR-056 — Enforce the structural Area grant boundary before master migration (2026-11-29)

- Status: application guard implemented and tested on a disposable cluster. Migration rollout and master importer validation remain pending.
- Context: all imported legacy Regions need one technical Area parent. A PostgreSQL rehearsal with the existing v3 ticket scope predicate confirmed that a regular Area grant covers every active descendant. Regular grants to this particular migration parent would expand the holder's scope.
- Decision: keep the stable structural Area UUID in the migration manifest and give server-side authorization a stable way to recognize it. Reject ordinary grants to it at the admin API and migration write boundary. Ignore an existing grant to it when resolving effective user scope. Apply the same exclusion to impact previews, scope search and validation. Preserve explicit global access for the authorized Superadmin and valid grants below the structural Area.
- Evidence: the existing authorization integration test passed. The synthetic Region plus Workzone grants returned one ticket. Adding a grant to their shared Area expanded the result to two Regions. Both tests used a disposable PostgreSQL cluster. This establishes the current behavior and the acceptance condition. The subsequent implementation uses an Area grantability marker and preserves Region navigation.
- Candidate representation (2026-11-29): use a separate Area grantability marker with existing Areas grantable by default. The migration creates the structural Area as active and non-grantable. Apply the marker only to direct Area grants. Keep the Area visible for hierarchy navigation with an explicit non-selectable state, because Region lookup requires its parent ID. Regular admin payloads cannot modify the marker. The isolated PostgreSQL probe passed without new tables or indexes. See the implementation and acceptance notes in Organization-Scope.md.
- Rollback: before importing master rows, revert any proposed marker implementation if validation fails and keep accounts inactive. Deploy migration 0005 before the application changes. To roll back, revert the application first and keep the additive column until schema rollback is reviewed. Verify that no technical parent or grants depend on the guard before returning to older application code.

## ADR-057 — Use shared operational buckets and explicit precedence (2026-11-29 WIB)

- Status: owner approved. Classifier implementation and migration delta acceptance pending.
- Decision: use type 1 UNSPEC or UNSPEC B2B, source PROACTIVE, channel 28 and TECHNICAL for Unspec. Proactive uses source PROACTIVE, the configured SQM/SQM-CCAN types, channel 50 or 83 and TECHNICAL. Customer uses source CUSTOMER, an eligible type and TECHNICAL. Former Reseller terminology follows the approved INDIBIZ consolidation.
- Resolve simultaneous matches in this order: Obsolete → SQM Update → Non Technical → Unspec → Proactive → Customer. Expose no match as Belum diklasifikasikan. Bucket membership stays independent from lifecycle and compliance and is shared between Ticket Management and Rekap Workorder.
- Evidence: owner approval on 2026-11-29. Snapshot cohort evidence in the Owner Decision Packet captures known differences with legacy buckets. The proposed rule version is `operational-bucket-v1`.
- Acceptance and rollout: exercise golden fixtures and compare membership/count changes by bucket on the immutable snapshot before publishing results. Preserve the original legacy bucket in the restricted archive. Review the reclassification plan before applying it to migrated rows.
- Rollback: retain the previous rule and archived values. Recompute using the previous approved version if rollout is rolled back. This approval did not change any data.

## ADR-058 — Keep one current status per incident through reopen (2026-11-29 WIB)

- The owner confirmed that reopen is rare and occurs through a status change on the same incident. Regular synchronization keeps each incident current. Closed to open uses the existing lifecycle transition and preserves the ticket UUID and previous history.
- Shared lifecycle predicates implement the existing approved vocabulary. A reopen is recorded only after the same incident's incoming status has been accepted by the synchronization merge.
- Replay with identical accepted facts skips row updates. The bounded lookup path uses the same request budget as the other streams. An unresolved conflict keeps the last accepted status and exposes its freshness.
- The clarification settles product behavior. Provider evidence for conflicting observation order and complete scans still gates synchronization release.
- Validation uses executable lifecycle cases and a disposable PostgreSQL write comparison. Rollback before integration is limited to the shared functions and their documentation.

## ADR-059 — Prioritize booking, Diamond and Platinum in Ticket Management (2026-11-29 WIB)

- Owner requests that Diamond, Platinum and tickets with a booking appear on the first page. Interpret this as ordering in the DOMPIS Ticket Management list. Treat the three criteria as one priority group and preserve the existing report date and UUID order within it. If the group fills the page, continue it on the next page.
- Legacy daily lists used a different ordering with booking today, MANJA, then customer tier. Reuse the observed explicit Diamond and Platinum label variants for matching. Use a non-null typed booking date for prioritization.
- Cursor v2 signs the priority, report date and UUID along with the existing scope and filter binding. Refresh the list from its first page when existing cursors become invalid.
- Synthetic PostgreSQL integration verified cross-group pages, booking with no report timestamp, customer aliases and lack of access to out-of-scope Platinum. Measure the added sort on representative data before selecting indexes. This decision covers the local list. Upstream NOSSA scan completeness remains a separate contract gate.

## ADR-060 — Apply explicit scope down the organization hierarchy (2026-11-29 WIB)

- A Region grant includes the linked Branches, Service Areas and Workzones. A Branch grant includes its Service Areas and Workzones. A Service Area grant includes its Workzones. A Workzone grant covers that Workzone only. The owner confirmed the hierarchy behavior for Region, Branch and Workzone.
- The authorized Superadmin sets scope. User-facing filters narrow the assigned scope. Active path checks, role permissions, the structural Area exclusion and explicit global administration follow the existing rules.
- Workzone membership verification covers sibling Branch and sibling Service Area boundaries, exact leaf scope and a filter requesting an unavailable Workzone.
- The hierarchy decision determines how a grant expands. Selection of legacy records as new grants is tracked separately. Imported accounts remain inactive pending grant reconciliation and credential validation.

## ADR-061 — Assign v3 scopes explicitly; Workzone grants remain leaf-only (2026-11-29 WIB)

- Status: owner clarification accepted for v3 scope administration and legacy account migration.
- Context: the prior discovery recommendation suggested using v2 Scope Akses junctions as the v3 grant source. The owner clarified that v3 must not mechanically follow that legacy approach, and that a user granted one Workzone does not need Region or other ancestor grants.
- Decision: one explicit Workzone grant authorizes exactly that Workzone through the existing hierarchical predicate. Region, Branch and Service Area selections used to navigate the picker are navigation context, not grants. A parent grants its active descendants only when that parent is itself explicitly added. Do not automatically import v2 user profile location fields or v2 scope junction rows into v3 `user_scopes`; keep imported accounts inactive and without grants until a Superadmin assigns and reviews v3 scopes.
- Evidence: owner clarification in the conversation on 2026-11-29; current `ticketAccessPredicate` matches a Workzone grant against the exact Workzone ID, while separately expanding explicitly granted parents. Existing authorization integration tests cover exact Workzone and sibling boundaries.
- Consequences: no authorization code or database write is required for this clarification. User Management may show ancestor selections to locate a leaf, but the saved scope chips and API payload must contain only the chosen grant level. Legacy scope reconciliation artifacts remain restricted audit evidence, not an import instruction.
- Validation: inspect `packages/db/src/authorization.ts`, `apps/web/src/routes/admin/users/+page.svelte`, and `apps/api/src/users.ts`; the exact-level API grant representation and predicate already meet the rule. Documentation consistency search found no remaining v2 automatic-grant recommendation in the updated scope policy, and `git diff --check` passed. No test suite or database operation was run because no code or data changed.
- Rollback: revert this ADR and associated scope policy wording. No database or authorization rollback is required; do not restore automatic v2 grant import without a new explicit owner decision.

## ADR-062 — Search Workzones directly when assigning a leaf scope (2026-11-29 WIB)

- Status: implemented in the local application; no schema change.
- Context: the owner clarified that selecting a single Workzone must not require selecting its Region, Branch, or Service Area. The previous User Management picker required walking down the hierarchy even though only the leaf grant was persisted.
- Decision: when `level=workzone` and no parent is supplied, allow a case-insensitive direct prefix search across active Workzones and their active ancestor path. Require a non-empty search for the global Workzone query. Return stable keyset pages of at most 50, ordered by Workzone UUID, with a concise hierarchy code path for disambiguation. Fetch one lookahead row to determine whether another page exists. Keep parent-scoped child browsing available to the API where it is useful. The UI exposes direct Workzone search and sends only `{level: 'workzone', targetId}` when granting access. No new dependency, table, index, or database write.
- Evidence: owner instruction on 2026-11-29; organization master currently has hundreds, not millions, of Workzones. Prefix search plus bounded keyset pages avoids loading the whole master list, and the path label handles codes that are not globally unique.
- Consequences: API and UI option response includes an optional path label; malformed global Workzone queries without search return 400. Search remains an admin-only endpoint behind the existing organization-read permission and global-Superadmin check.
- Validation: `bun run typecheck` passed (`svelte-check`: zero errors/warnings; API and worker TypeScript checks passed). `git diff --check` passed. No integration/browser test or database query was run; no data was changed.
- Rollback: revert this route/UI change and ADR/documentation, restoring the prior parent-navigated picker. No database rollback is required.

## ADR-063 — Preserve v2 TSEL severity substring matching (2026-11-30 WIB)

- Status: owner approved; candidate classifier updated, verification remains pending.
- Context: full-snapshot parity found 27 TSEL SITE differences because v2's separator-insensitive matcher recognizes `LOW` as a substring, while the v3 candidate required a word boundary. For example, `SLOW` contains the `LOW` marker under v2 semantics.
- Decision: for ongoing ticket classification, match TSEL severity case-insensitively after removing separators and use substring search, preserving v2 marker priority: CRITICAL, LOW, MAJOR, MINOR, PREMIUM SITE. This decision is limited to TSEL severity and does not authorize the same matching policy for GAMAS.
- Evidence/impact: the registered snapshot had 18 candidate `TSEL` vs legacy `TSEL LOW`, 8 candidate `TSEL MINOR` vs legacy `TSEL LOW`, and 1 candidate `TSEL MAJOR` vs legacy `TSEL LOW`. Candidate logic now follows the observed v2 behavior; no historical ticket rows were reclassified. A changed-only sync may update a ticket's classification when its current source facts are processed under this rule.
- Validation: updated the existing synthetic expectation for `SLOW` to `TSEL LOW`. No automated test, typecheck, or sync integration was run in this action; verification is pending.
- Rollback: restore token-boundary matching in the candidate and the prior fixture expectation, then revert this ADR. No database rollback is required; do not bulk-reclassify historical rows as part of rollback.

## ADR-064 — Match verified v2 GAMAS marker behavior (2026-11-30 WIB)

- Status: implemented and verified in the latest isolated full-snapshot comparison.
- Context: the snapshot attribution found 1,150 GAMAS mismatches. Read-only inspection of `dompis_v2/lib/classify-jenis-vlookup.ts` confirms `checkGamasOverride` checks FEEDER, GPON, DISTRIBUSI, then ODP. Its `like()` helper uppercases and uses substring `includes`; it does not require word boundaries. This explains the observed 1,016 GPON substring cases and 134 overlaps where GPON must precede DISTRIBUSI/ODP.
- Decision: make the v3 candidate use the same case-normalized substring matching and precedence for the fixed GAMAS markers. This is limited to the existing GAMAS override. Do not alter stored ticket classification or add a bulk reclassification path.
- Evidence: legacy source function and helper; full-snapshot marker attribution in `Phase-0C-Legacy-Classification-TTR-Reference.md`.
- Consequences: ongoing candidate output should match the observed v2 GAMAS marker semantics. Existing full-snapshot figures predate this correction and are not acceptance results. Re-run classifier parity and bucket delta before release; preserve original values in the archive.
- Validation: covered by `bun --no-env-file test packages/contracts/src` (40 tests, 164 expectations), workspace typecheck, and the latest snapshot pass. No ticket data was written.
- Rollback: revert the GAMAS marker matching change and this ADR. No schema or data rollback.

## ADR-065 — Preserve v2 classification fallbacks and DATIN edge behavior (2026-11-30 WIB)

- Status: implemented in the pure candidate; contract tests, workspace typecheck, and isolated full-snapshot comparison passed.
- Context: the source classifier in `dompis_v2/lib/classify-jenis-vlookup.ts` defines concrete fallbacks and edge behavior: B2C catalog misses become `UNKNOWN`; Reguler with an unknown customer-type lookup becomes `REG`; non-B2C inputs, including a missing segment, follow the B2B route; B2B missing outputs become `UNKNOWN`; classification-path precedence is independent for each output; and the DATIN tier suffix is appended only when type 1 is `DATIN`. The v2 `VPN IP` route produces type 1/type 2 `VPN IP` without a DATIN suffix. Its PREMAN matcher also has no leading word boundary.
- Decision: make the v3 candidate follow those observed v2 classifier outputs while retaining the owner-approved `RESELLER`→`INDIBIZ` consolidation. Read `C_DESCRIPTION_SERVICEID` through the exact observed NOSSA alias; use K1/K2 only for those exact normalized values, otherwise use K3 only when the derived type 1 is DATIN. Keep raw field data out of application responses.
- Evidence: static v2 classifier/helper inspection; owner-supplied sanitized open/closed examples include `C_DESCRIPTION_SERVICEID`; full-snapshot comparison on the registered immutable snapshot.
- Consequences: v3 candidate agrees with the v2 reference on 1,097,734 of 1,108,814 rows. All 11,080 remaining pairs are the approved Reseller→Indibiz label change. No historical rows were rewritten. The bucket candidate differs from stored legacy labels on 325,328 rows under the approved shared classifier; this remains an aggregate reconciliation, not an instruction to update history.
- Validation: `bun --no-env-file test packages/contracts/src` passed (40 tests, 164 expectations); `bun run typecheck` passed for web/API/worker; the networkless SELECT-only snapshot pass accounted for all 1,108,814 tickets and 135 source lookup rows. `git diff --check` to be run after final documentation updates. No live source query or NOSSA request.
- Rollback: revert the candidate fallback/DATIN changes, alias extraction/test, and this ADR. No database or historical data rollback is needed.

## ADR-066 — Parse offsetless legacy/NOSSA booking timestamps as WIB (2026-11-30 WIB)

- Status: compatibility rule recorded; shared strict parser implemented and unit-tested. Booking/Max TTR path integration remains pending.
- Context: owner-provided open/closed payloads include offsetless `C_BOOKING_DATE`. Static v2 source `app/utils/datetime.ts` defines `WIB_TIMEZONE = 'Asia/Jakarta'`, parses explicit offsets as-is, and interprets strings without an offset as WIB. This is the parser used by legacy display paths.
- Decision: preserve v2 compatibility by interpreting offsetless `C_BOOKING_DATE` values as local WIB before storing/using them as instants. Honor explicit offsets. Reject malformed values without inventing an instant; preserve the original source value in the protected archive.
- Evidence: read-only legacy parser source and the owner-supplied endpoint samples. This establishes legacy application behavior, not a separate NOSSA timezone contract; v3 is adopting it as the selected compatibility rule.
- Consequences: no repeated owner question is needed about booking timezone. `parseSourceTimestamp` uses WIB for offsetless values, honors explicit offsets, preserves microseconds in its normalized string, and rejects malformed input. It is not yet wired into booking/Max TTR calculations.
- Validation: `bun --no-env-file test packages/contracts/src/source-timestamp.test.ts` covers offsetless WIB, `Z`, positive/negative offsets, date-boundary conversion, microseconds, invalid calendar values and malformed offsets. `bun run typecheck:api` passed. No database/API request.
- Rollback: revert this ADR and retain booking as raw-only until a different explicit source rule is approved. No database rollback.

## ADR-067 — Encrypt legacy ticket history before PostgreSQL storage (2026-11-30 WIB)

- Status: tested encryption primitive; key-provider, operator recovery flow and target verification remain open. No historical payload has been written.
- Context: owner requires all legacy ticket values to remain stored without automatic expiry, while sensitive values must not be exposed by application APIs or exports. The local PostgreSQL volume has FileVault disabled, `root` can read archive rows, and the archive table is empty. The existing archive column is JSONB, which can store a versioned ciphertext envelope without adding a table or changing the physical schema.
- Decision: serialize every legacy scalar using the existing 84-field manifest, then encrypt the complete serialized object with AES-256-GCM before persistence. Bind ciphertext authentication to the existing `run_id` and `legacy_ticket_id`. Derive separate encryption and row-replay HMAC keys from a 32-byte master key and key ID with HKDF-SHA-256. Store only a versioned envelope (`algorithm`, `keyId`, `nonce`, `ciphertext`, `authenticationTag`) in `legacy_payload`; store the keyed HMAC in `row_hash`. The migration/recovery caller supplies keys from an operator-controlled key store. Do not configure that key in the API or worker process, and do not expose decrypt through API/export.
- Evidence: new pure module and synthetic tests cover round-trip of all 84 values, random nonce, stable replay hash, tampering, wrong key/identity, malformed envelope and invalid key material. Drizzle now types the existing JSONB column to the envelope. No dependency, table, column, index or migration was added.
- Consequences: a database dump alone cannot reveal legacy values or validate candidate plaintext hashes. Key loss would make the retained archive unrecoverable, so key backup/restore and rotation are release gates. Database owner/superuser can still alter ciphertext or grants; GCM authentication detects payload modification but does not replace role separation, encrypted backups, audit, or host protection. The primitive is not an operational archive implementation until key retrieval and recovery are rehearsed on an isolated PostgreSQL restore.
- Validation: `bun --no-env-file test packages/db/src/legacy-ticket-archive.test.ts packages/db/src/legacy-ticket-archive-encryption.test.ts` passed (7 tests, 35 assertions); `bun run typecheck` passed (web 0 errors/0 warnings, API and worker TypeScript); `git diff --check` passed. No DB writes or keychain access.
- Rollback: do not persist plaintext payloads. If encryption validation fails, keep the archive table empty and retain only the original source snapshot; revert the code/schema TypeScript type and ADR together. No data rollback is required.

## ADR-068 — Refresh the complete canonical ticket row when an accepted incident changes (2026-11-30 WIB)

- Status: owner-confirmed business rule; sync-writer implementation and endpoint freshness/completeness evidence remain open.
- Context: ticket facts are polled continuously from `/nossa` and `/nossa-closed`. The owner clarified that `incident` identifies one ticket, and when a fetched observation for an existing incident contains changed ticket data, the ticket must be updated so its current data stays up to date.
- Decision: normalize each valid fetched observation and build the complete canonical ticket row: all mapped source fields, deterministic derived fields (including `source_vlookup` classification and approved bucket rules), and system metadata. For the same incident, if any canonical value differs, write the whole canonical row atomically, preserve the ticket UUIDv7 and `incident`, increment version/revision once, and record a lifecycle event only when status/lifecycle changes. If the complete row is identical, skip the ticket UPDATE. Apply validated responses in fetch-completion order under the single-writer lock; the most recently processed response becomes current. `Last_Update_Ticket` is stored but does not suppress a changed-row refresh when older, equal, missing, or invalid. This is a full current-row refresh, not a single-column patch.
- Field presence: explicit null follows the field's approved clear semantics; an omitted response key is not treated as empty without provider evidence. Do not overwrite created/audit metadata from endpoint data, rewrite the legacy archive, or infer closure/reopen from the incident's absence in a stream. Retain unknown/unmapped values per existing validation rules.
- Evidence/remaining boundary: owner clarification on 2026-11-30. The user now explicitly requires changed data to be updated without relying on source-clock ordering. Provider pagination/window completeness remains an external technical gate. No end-to-end sync writer currently exists; this ADR defines its acceptance contract and does not claim runtime implementation.
- Consequences: a changed source row cannot leave stale mapped or derived columns behind. The last validated response processed by the serialized writer wins, including a response with an older/equal/missing source clock; if the provider returns stale content, the canonical row may temporarily regress until a later poll refreshes it. Only fields represented by the normalized observation and approved derived/system rules belong in its canonical row; legacy-only history and local metadata remain separately protected. Add tests where one source change refreshes all mapped/derived fields, preserves UUID/archive/system metadata, applies explicit null correctly, and leaves omitted keys unchanged.
- Validation: `bun --no-env-file test packages/contracts/src/nossa-ticket-refresh.test.ts` verifies that changed rows refresh even with older, equal, missing, blank, and malformed source update clocks; an unchanged row is skipped and another incident is never merged into the existing ticket. No database operation or live endpoint request was run.
- Rollback: if the owner changes this rule, supersede this ADR and adjust the sync design before writer implementation; no database rollback is needed because the writer has not been implemented.

## ADR-069 — Keep report parity tests in report implementation, not contract discovery (2026-11-30 WIB)

- Status: discovery contract complete; implementation acceptance remains required before publishing report results.
- Context: owner-approved F01/F03 bucket logic and precedence are covered by synthetic fixtures. The catalog-backed full snapshot evaluated 1,108,814 rows; the v3 candidate matches the legacy evaluator for 1,097,734 rows, with the remaining 11,080 being the approved `RESELLER`→`INDIBIZ` rename. The newly approved bucket values differ from historical stored labels on 325,328 rows.
- Decision: treat the 325,328-row candidate-versus-history delta as a migration reconciliation baseline, not a pending owner decision or a request to change the approved rule. Historical import derives canonical bucket values using the approved v3 rules and preserves the exact legacy bucket in encrypted archive. Do not run a bulk update against the legacy MySQL database or publish report counts from this full-history aggregate. Validate shared scope, list/summary/drilldown/export parity, and current report denominators as Phase 4 acceptance against the exact menu population before publishing.
- Consequences: C0C-02 business contract discovery is complete. A later source/target ETL reconciliation still explains every imported row and its historical-vs-derived value; Phase 4 tests ensure the same scoped predicate feeds report surfaces. No runtime report or data is changed by this decision.
- Validation: current repository synthetic bucket tests and a read-only full-snapshot classification pass are recorded in `Phase-0C-Bucket-Golden-Fixture.md`; 39 contract tests passed after the latest sync-rule update. No database row or source snapshot was modified in this action.
- Rollback: supersede this ADR if the owner changes bucket rules or historical import behavior. No database rollback is needed because no bulk reclassification has been run.

## ADR-070 — Close Phase 0C discovery and carry execution gates into their implementation phases (2026-11-30 WIB)

- Status: Phase 0C discovery complete; Phase 0D is next. ETL, runtime sync, report implementation and cutover are not complete or approved.
- Context: Phase 0C had become blocked by tasks that are execution acceptance (operational key recovery, actual migration login/ETL reconciliation, and provider-backed complete scan) rather than missing owner decisions. The owner has supplied the lifecycle, update, TTR, classification, report, hierarchy, role and retention rules. Source scan limitations are documented and the inspector deliberately does not claim an observed short page is complete.
- Evidence: 84-field inventory and archive serializer match; isolated serialization sample has 1,087 rows; AES-256-GCM/HMAC envelope synthetic tests pass; MySQL snapshot restored to isolated MySQL with read-only-role denial check; PostgreSQL synthetic restore and restricted ETL grant probe passed; 12 authorized NOSSA GETs and sanitized open/closed pair are documented; 39 contract tests, typecheck, build and diff checks passed for the latest changes.
- Decision: close Phase 0C as discovery/contract validation. C0C-01 is complete as a documented bounded contract with fail-closed scan rules; provider-backed completeness is a Phase 3B release gate. C0C-05 is complete as a 84-field retention/archive contract; key provider/recovery, executable typed ETL transforms and row accounting are Phase 3A pre-write gates. C0C-06 is complete as source snapshot/restore readiness; provisioned target login, ETL reconciliation and rollback rehearsal are Phase 3A pre-write gates. C0C-02 is complete; report surface parity is Phase 4. Do not enable sync coverage, historical writes, or report publication until the relevant execution gates pass.
- Consequences: the project can proceed to Phase 0D without pretending external guarantees or operational controls exist. No data has been imported and no runtime sync writer exists. Full-row refresh remains implemented only as a tested domain decision helper; the worker is still not implemented.
- Validation: `bun --no-env-file test packages/contracts/src` passed (39 tests, 154 assertions); archive/core/crypto regression suite passed (52 tests, 227 assertions); `bun run typecheck` passed for web/API/worker; `bun run build` passed for web/API; `bun run db:generate` produced no schema migration; `git diff --check` passed. Historical aggregate outcomes and snapshot restores are referenced from their existing evidence; no database write or new live endpoint request was made in the exit review.
- Rollback: reopen Phase 0C and supersede this ADR if new evidence shows any owner decision, field disposition, source identity or restore evidence was wrong. No application/database rollback is needed because this is a phase-boundary decision.

## ADR-071 — Finalize the Phase 0D schema and migration baseline (2026-11-30 WIB)

- Status: Phase 0D design complete; schema migration 0006 generated and reviewed but not applied.
- Context: Phase 0C owner decisions are recorded, but the proposal SQL, current Drizzle schema, and product field scope had drifted. The owner asks for faster phase progress without reopening settled business decisions. A read-only review of local PostgreSQL `dompis_v3` found 20 public tables, 3 ticket rows, and no values in `gaul_count`, `reported_by`, or nonempty `detail`. The open-ticket date-list plan used `tickets_open_global_reported`; this tiny data set is not a performance benchmark.
- Decision: `packages/db/src/schema.ts` plus ordered Drizzle SQL migrations are authoritative; `docs/Database.md` and `docs/schema-proposed.sql` are conceptual reference only. Keep one canonical `tickets` row per incident with stable UUIDv7, source lookup values as snapshots, status history, explicit unknowns, direct Workzone matching, no alias/fuzzy table, and no constraints that erase/reject independent historical timestamps. Retire unused `gaul_count`, excluded `reported_by`, and untyped `detail` from the hot ticket schema. Preserve eligible legacy values through the encrypted archive contract; GAUL is archive-only, NOSSA `ReportedBy` is excluded, and no generic detail field may be written. Migration 0006 checks that all three columns are empty on its own target and raises a stable error before any drop if reconciliation is needed. Do not apply this migration as part of design finalization. Keep current indexes until Phase 6 query/load evidence justifies changes.
- Consequences: current 3-row local `dompis_v3` satisfies the retired-column guard, but other targets must pass the same check and have a verified backup before migration. A populated column blocks migration rather than silently losing data. No application read/write uses these columns. No new index, table, runtime process or dependency is introduced. Existing 84-field archive keeps exact legacy scalar values, subject to Phase 3A key-recovery/ETL acceptance.
- Validation: read-only PostgreSQL 18.7 metadata/data check and `EXPLAIN` on `dompis_v3`; code search found no app references; `bun run db:generate` created 0006 and then reported no schema changes; `bun run typecheck`, `bun run build`, the 51-test/216-assertion contract/archive suite, and `git diff --check` passed. Migration SQL was reviewed but not applied; no persistent database write.
- Rollback: before applying 0006, remove it and restore the schema fields/checks. After application, columns can only be restored from the verified encrypted archive/backup; do not recreate them as empty fields and claim history was restored. No rollback operation was run in this phase.

## ADR-072 — Project historical ticket types from the registered lookup snapshot (2026-12-01 WIB)

- Status: owner-authorized mapping source and v2-compatible candidate rule; pure projection helper implemented; complete ticket-row importer and persisted reconciliation remain pending.
- Context: the owner directed that `source_vlookup` determines `jenis_tiket_1/2`, as in dompis_v2. The snapshot contains 135 authoritative mapping rows. The current shared classifier matches the v2 evaluator on 1,097,734 of 1,108,814 snapshot tickets; all 11,080 residual pairs are the approved `RESELLER`→`INDIBIZ` normalization. A separate comparison with the already stored MySQL fields finds 965,364 pair matches and 143,450 differences, demonstrating that stored outputs are not an interchangeable classifier input.
- Decision: for a historical v3 canonical ticket projection, derive `jenis_tiket_1/2` from the snapshot-pinned `source_vlookup` resolver and the shared v2-compatible classifier (`projectLegacyTicketTypeCandidate`). Do not use the checked-in seed or the legacy stored type fields as classifier inputs. Preserve the complete exact legacy row, including its stored type outputs, in the encrypted archive. Do not update or repair the MySQL source. Classifier reason and rule version belong in migration evidence. `C_DESCRIPTION_SERVICEID` is absent from the registered ticket snapshot; pass explicit NULL and use only the already verified v2 fallback behavior. Reconcile resulting type/bucket/report counts before publishing menu metrics.
- Evidence: owner clarification recorded in ADR-050; v2 behavior and full-snapshot evaluator parity in `Phase-0C-Legacy-Classification-TTR-Reference.md`; same-snapshot mapping count in the registered MySQL manifest; candidate-to-stored aggregate in `Migration-Validation.md`.
- Consequences: source types in `tickets` represent the selected v3 rule output; retained archive remains the exact source-of-history. Candidate-to-stored differences are expected migration/reclassification evidence and do not justify bulk-correcting the source. Missing DATIN extension data remains an explicit limitation. `kpi_seg` is settled separately in ADR-073.
- Validation: new `legacy-ticket-type-projection.ts` strictly validates the needed source fields, uses the existing shared classifier/resolver, returns only typed candidate values/reason, and fails closed on unexpected input types. Tests cover B2C lookup, B2B realm/DATIN K3 fallback and sanitized invalid-input errors. The full snapshot classifier audit was run before extracting this pure helper; no database write or historical value change.
- Rollback: remove the projection helper and ADR; keep the source snapshot and encrypted archive contract unchanged. If the owner changes type semantics, version the shared classifier and run a new snapshot reconciliation before imports. No database rollback is required.

## ADR-073 — Derive KPI segment from canonical ticket type 2 (2026-12-01 WIB)

- Status: rule implemented in shared contracts and migration dry-run audit; persistent historical projection remains gated.
- Context: `tickets.kpi_seg` is required and constrained to `b2c`, `b2b`, `netral`, or `unknown`. The v2 generated column defaults unmatched labels to B2B, while the v2 report classifier uses the configured type catalogue and gives explicit neutral types and `PERMINTAAN` special handling. Phase 0D already records `unknown` as the v3 no-match state; PRD AC05 still had stale “if approved” wording.
- Decision: derive from the canonical v3 `jenis_tiket_2` candidate produced by the registered `source_vlookup` snapshot and shared ticket type classifier; do not use NOSSA numeric `Segment`, legacy stored `kpi_seg`, or a second independent source. Explicit v2 neutral families remain `netral` (including explicit type `UNKNOWN`, GAMAS family, PREMAN, and configured neutral labels). Configured B2C and B2B type families use their v2 report categories, with `RESELLER` already consolidated to `INDIBIZ`. `PERMINTAAN` is `b2c` only for `customer_segment` DCS or PL-TSEL and `b2b` for other or missing customer segments, matching observed v2 report behavior. Empty or unrecognized type 2 is `unknown`, intentionally correcting the legacy catch-all B2C/B2B fallback in accordance with the v3 explicit no-match policy. Preserve exact old `kpi_seg` in the encrypted archive.
- Evidence: read-only review of v2 `lib/dept.ts`, `app/config/jenis-tiket.ts`, and generated-column expression; v3 Phase-0D unknown-state policy and schema constraint; synthetic tests in `ticket-kpi-segment.test.ts`. The classifier receives type 2 only after the same source_vlookup projection used for canonical ticket types.
- Impact/acceptance: shared function `classifyTicketKpiSegment` emits only the schema vocabulary. Snapshot audit compares candidate and stored labels as aggregate counts and reports invalid/missing historical labels without emitting source values. Reconcile full snapshot totals before any migration write or report publication.
- Rollback: supersede this ADR if business segment membership changes. No database rollback until a separate historical writer is authorized; encrypted source history remains unchanged.

## ADR-074 — Interpret offsetless source timestamps as WIB and defer archive recovery for development (2026-12-01 WIB)

- Status: owner-approved timestamp interpretation; archive-key recovery is explicitly deferred while this machine is development-only.
- Context: the owner clarified that NOSSA and NOSSA-closed timestamps such as `status_date`, `reported_date`, and `resolve_date` should be retained using WIB when the source omits an offset. Exact source text remains in the protected archive for historical recovery. This Mac is not production, so operational archive recovery need not block current development work.
- Decision: offsetless source timestamps use `Asia/Jakarta`/WIB (+07:00) interpretation and are normalized as UTC instants for PostgreSQL `timestamptz`; timestamps carrying `Z` or a numeric offset retain the represented instant. Apply the same rule to legacy `status_date` and `booking_date`. Invalid inputs remain flagged and the source text is preserved in the encrypted archive. Defer operational key backup/recovery drills until production preparation, but do not import real historical archive ciphertext until an operator-controlled recoverable key and isolated restore test are ready. Synthetic development tests may use disposable keys.
- Evidence: `parseSourceTimestamp` returns `wib_default` for offsetless values, respects explicit offsets, and preserves six fractional digits; timestamp tests and batch transform tests cover the behavior. The owner explicitly stated that local Mac is development-only and archive restoration may wait.
- Consequences: timestamp interpretation is no longer an open business decision. A production release remains gated on archive-key recovery, while synthetic development and non-persistent validation can continue. No persistent ticket/archive rows or keys were written.
- Validation: `bun test packages/contracts/src/source-timestamp.test.ts packages/db/src/legacy-ticket-batch-transform.test.ts` passed (9 tests, 23 assertions). `bun run typecheck` and `git diff --check` were run after the docs/test change; the typecheck commands reported zero Svelte errors/warnings and completed API/worker typechecks. A separate attempted importer integration test correctly stopped at its target guard because no explicit disposable database was configured; no database was contacted by that test.
- Rollback: supersede this ADR only with an owner-approved timezone rule change. Revert the timestamp test expectation and mapping docs if changed; no database rollback is required. Do not roll back archive recovery controls by making real archive data unrecoverable.

## ADR-075 — Derive historical compliance fields from approved TTR rules (2026-12-01 WIB)

- Status: technical projection decision based on owner-confirmed compliance/countdown distinction and audited legacy rules; synthetic importer validation passed. Full historical reconciliation remains open.
- Context: the canonical ticket schema has `sla_seconds`, `ttr_deadline_at`, and `ttr_comply_status`. The legacy snapshot also has derived values with prior-rule provenance. The API calculates compliance and displayed Max TTR/countdown separately from shared domain rules; copying legacy derived values would mix rule versions and conflate different deadlines.
- Decision: derive `sla_seconds` from the approved compliance threshold when the type/customer rule is known. Derive `ttr_deadline_at` as `reported_at + threshold` only when the ticket is closed and the shared evaluator has all valid inputs. Set `ttr_comply_status` only for that evaluated closed ticket, using the shared evaluator's reported-versus-resolve comparison (equal to deadline is compliant). Leave compliance deadline/status NULL for open, neutral, unknown, invalid-date, and otherwise ineligible cases; an independently known threshold may still populate `sla_seconds`. Keep MANJA compliance independent. Displayed Max TTR and countdown retain their distinct fallback behavior and are not written to these compliance columns. Preserve legacy derived values exactly in the encrypted archive; never use old outputs as new-rule inputs.
- Evidence: shared B2B/B2C threshold resolvers and compliance evaluators, lifecycle mapping, WIB parser, and `ticket-ttr-view.ts`; synthetic tests cover B2C Diamond, TOP OLO with GAMAS, open Platinum, unknown B2C customer type, and SQM-CCAN outside WIB work hours. Importer integration fixture asserts 10,800 seconds, deadline `2026-11-29T06:00:00Z`, and `comply` for its closed Diamond ticket.
- Consequences: report-visible runtime calculations and historical imports use one shared domain contract. This intentionally does not reconstruct historical rule versions from legacy stored outputs; the archive is the audit source. Full-snapshot candidate distributions must be measured and reconciled before persisted historical import.
- Rollback: supersede this ADR and version the projection if the owner changes the compliance definition. Before persistent import, revert helper/mapping changes without data rollback. After import, reproject only through a separately approved, versioned migration with before/after aggregate evidence and a rollback plan.

## ADR-076 — Map legacy actual solution to the canonical ticket field (2026-12-01 WIB)

- Status: accepted by the application owner; projection change is covered by a focused importer-attribute test.
- Context: the v2 source field `description_actual_solution` and the NOSSA/NOSSA-closed field `Actual_Solution` describe the same actual solution, as confirmed by the owner. The v3 ticket schema already has the canonical nullable text field `tickets.actual_solution`.
- Decision: historical migration projects `description_actual_solution` into `tickets.actual_solution` without transforming its text. Keep the original source value in `ticket_legacy_archive`. Do not conflate it with the separate legacy `solution` field. This mapping decision alone does not add the field to any list/detail API or UI output; those remain governed by the existing output and sensitive-field policy.
- Evidence: owner confirmation in the project conversation; focused test verifies populated and NULL legacy values project to `actual_solution`. NOSSA fixture shape identifies `Actual_Solution` as the counterpart.
- Consequences: the historical importer writes this canonical value when present. Existing ticket rows require no immediate backfill; any already-imported history must be reprojected only through an approved, auditable migration.
- Rollback: before historical import, revert the projection, test, and this ADR with no database rollback. If imported rows already exist, restore/reproject only through a reviewed migration with backup and reconciliation.

## ADR-077 — Store the NOSSA DATIN service description input on tickets (2026-12-01 WIB)

- Status: owner-directed; endpoint alias/response tests pass and additive migration 0007 is applied to local development `dompis_v3`.
- Context: both owner-provided NOSSA and NOSSA-closed examples contain `C_DESCRIPTION_SERVICEID`. The v2 classifier uses this source value only when type 1 is `DATIN`: exact `K1` or `K2` select those tiers; every other value (including the literal string `null`, empty, or absent input) follows the verified `K3` fallback. The registered historical MySQL ticket snapshot does not contain the field.
- Decision: capture the validated nullable source value in `tickets.c_description_serviceid`, retain it in the internal validated response observation, and keep it out of user-facing DTOs. Historical imports leave the new column NULL because there is no legacy source value. This does not create a guessed backfill or alter classifier outputs for historical rows.
- Evidence: owner-provided open/closed fixtures; `nossa-row-aliases` and response validation tests; synthetic K1/K2/K3 classifier tests; full typecheck; migration 0007 adds one nullable text column.
- Consequences: schema and response contract can carry the rule input. The long-running endpoint-to-ticket upsert still must be implemented before the value will flow automatically from future polling into this column.
- Rollback: on local development only, after confirming no values are populated, revert code/docs and drop `c_description_serviceid`; restore the previous migration journal state only as part of a controlled local rollback. Do not drop the field after runtime sync begins writing values without first backing them up.

## ADR-078 — Defer persistent legacy ticket history to cutover (2026-12-01 WIB)

- Status: owner-approved scope change for local development; production history migration remains required before cutover.
- Context: the registered MySQL `dompis_db` snapshot is the owner's local development copy, not production. The owner wants to finish application development without spending time or local disk on importing its full ticket history. Phase 3A ETL tooling has already completed a full isolated PostgreSQL import, replay, checkpoint resume, and commit/ack crash-recovery rehearsal. `dompis_v3` currently has three demo tickets and no legacy archive rows.
- Decision: do not copy the full local legacy ticket snapshot into persistent development `dompis_v3`; continue application development and tests with demo tickets and sanitized fixtures. Mark Phase 3A complete for ETL engineering/rehearsal only. Move persistent historical migration to Phase 7 cutover, where an approved production snapshot, full source-to-target/reports reconciliation, adequate storage, and recoverable archive-key operation are required. A new full PostgreSQL backup is not required for this local-development scope by owner decision.
- Evidence: owner direction in the project conversation on 2026-12-01; isolated full-snapshot writer/replay and dry-run evidence in `Phase-3A-Migration-Readiness.md` and `Migration-Validation.md`; current local database inventory remains 3 demo tickets and zero archive rows.
- Consequences: Phase 3A exits without claiming that historical ticket data has been migrated. The next implementation phase can proceed using fixtures. The MySQL snapshot is not a runtime dependency and is not a production data-quality baseline. Production cutover remains blocked until the Phase 7 migration gates pass.
- Rollback: supersede this ADR if the owner wants local historical rows copied before cutover. No database rollback is needed because this decision makes no persistent data change.

## ADR-079 — Apply explicit JSON nulls from the full-row bridge response (2026-12-02 WIB)

- Status: implementation contract inferred from the owner-provided bridge query/response shape; synthetic projection and merge tests pass. Revisit only if the provider documents a different meaning for JSON null.
- Context: the bridge documents `SELECT *` for its ticket resources. The worker's typed projection distinguishes a missing property from a property whose JSON value is `null`, while the merge applies only fields present in the observation.
- Decision: for nullable canonical fields mapped from NOSSA/NOSSA-closed, a present JSON `null` clears that source field; an omitted key leaves the previous value unchanged. Required fields remain validated, derived fields are recalculated from the effective merged state, and literal strings such as `"null"` remain text for their field-specific normalizer rather than being treated as JSON null.
- Evidence: owner-provided API docs specify `SELECT *`; the supplied response contains explicit JSON nulls; `nossa-ticket-projection.test.ts` and `nossa-ticket-merge.test.ts` cover presence distinction and clearing.
- Consequences: a valid full-row source observation cannot retain a stale nullable source value when the source reports SQL NULL. This contract does not assign meaning to omitted keys, legacy-only values, placeholder strings, or source fields absent from the API.
- Rollback: supersede this ADR and adjust the generic merge only if the provider's response contract establishes that explicit JSON null is non-authoritative for mapped fields. No database rollback is needed.

## ADR-080 — Derive ticket technical category from the explicit NOSSA Symptom segment (2026-12-02 WIB)

- Status: owner-approved and implemented; focused synthetic regression tests pass.
- Context: the bridge response provides `Symptom` values shaped like `null | TECHNICAL | ...` and `null | NONTECHNICAL | ...`, while it does not provide `classification_flag`. Operational bucket derivation currently uses `classificationFlag`.
- Decision: when a non-empty `classificationFlag` is already present, keep it authoritative. Otherwise parse only the second pipe-delimited segment of `Symptom`, normalize case and whitespace, and map exact `TECHNICAL` to `TECHNICAL`, and exact `NONTECHNICAL` or `NON TECHNICAL` to `NONTECHNICAL`. Missing, malformed, or other labels do not produce a category; do not search description text or infer from other fields. Feed this fallback into the existing operational-bucket rules; do not persist an inferred `classification_flag` value.
- Version and reclassification: increment operational bucket and composed NOSSA derived rule versions. Existing tickets are re-derived when they next receive an accepted NOSSA observation. No bulk historical reclassification is authorized by this decision; any full reclassification must be a separately bounded, measured task.
- Evidence: owner approval in the 2026-12-02 project conversation. Synthetic tests cover label position, normalization, unknowns, source flag precedence, and resulting bucket/version.
- Rollback: supersede this ADR and bump rule versions if the source Symptom category layout or approved mapping changes. No database rollback is needed; ticket rows retain their version until the next accepted observation.

## ADR-081 — Derive lifecycle from the incident status on both NOSSA resources (2026-12-02 WIB)

- Decision: apply valid observations from either endpoint using the approved status groups. Record `CLOSED` from `/nossa` as closed and preserve `nossa` as source provenance. A valid unrecognized status maps to `unknown`. This rule also applies to future exact incident lookups. An empty lookup leaves the stored status as it was.
- Evidence: the supplied `/nossa` sample contains closed statuses, and the owner confirmed that incident status governs lifecycle.
- Rollout: apply the rule to subsequent observations. Existing quarantine records remain available for audit. Previously rejected tickets can update when observed again. Status groups and their version stay the same because the change is to observation acceptance.

## ADR-082 — Label NOSSA sync freshness after two missed polling cycles (2026-12-02 WIB)

- Status: implemented locally.
- Context: Phase 4 requires per-source stale/degraded visibility. Architecture requires alerting after two missed planned cycles; the worker polls `/nossa` every 2 minutes and `/nossa-closed` every 5 minutes.
- Decision: compute freshness separately per source from its last successful sync and the sync-health response `asOf`. Mark `stale` at or beyond two intervals (4 minutes for `nossa`, 10 minutes for `nossa_closed`); missing, invalid, or future success timestamps are `unknown`. Freshness does not overwrite the latest run status, and a successful sync does not imply source coverage completeness.
- Consequences: UI describes stale source data as “data tertunda”, independently of whether the latest run is running, partial, failed, or succeeded. Revisit thresholds if the scheduler cadence or Architecture alert policy changes.
- Validation: pure boundary tests cover both thresholds and unknown timestamps; full database-backed suite, typecheck, and build are required before completion.
- Rollback: remove the freshness field and label; sync status and last-success metadata remain available.

## ADR-083 — Preserve sync job origin and retry failed incident review (2026-12-06 WIB)

- Status: implemented on this worktree and validated against a disposable PostgreSQL database; runtime migration/restart not performed.
- Context: `sync_runs.stream` identifies only `open` or `closed`, while the scheduler writes those streams for live polls, weekly windows and exact-incident reviews. A read-only two-hour runtime snapshot showed 67 closed-stream `transport_exhausted` runs, but current schema could not attribute them to a job. Audit also found `reviewOldIncident` advanced its ordered cursor after a failed request, so that stale ticket could be skipped until another full cursor cycle.
- Decision: add nullable `sync_runs.origin`, constrained to `scheduled_poll`, `weekly_review`, or `incident_review`; write origin on newly created runs. Keep historical values NULL because past job origin cannot be inferred. Persist `window_from`/`window_to` only from the actual request bounds. Advance the incident-review cursor only after the lookup is complete without rejection, or an exact incident is observed; retain the cursor on failed/incomplete lookup.
- Evidence: integration test first failed with cursor `TEST-REVIEW` after an injected `transport_exhausted`, then passed after the fix by retrying and checking both endpoint paths. Disposable DB integration persisted `scheduled_poll` and exact UTC request bounds. Full worker integration suite 40/40 (129 expectations), DASE suite 72/72 (247 expectations), and root typecheck passed.
- Consequences: new run records can distinguish scheduler work once migration and worker code are both active. Migration metadata was applied additively to local development `dompis_v3` as migration row 12; the current worker remains old code, so new rows are still NULL for origin/window until restart. The database had 11 earlier migration rows from another worktree lineage with its own 0008–0010. Reconcile the repository's combined migration journal before merge/cutover while preserving the already-applied migration SQL/hash. The retry-policy addendum supersedes the original fixed 60-second review cooldown with persisted exponential backoff, ±20% jitter, and a 900-second cap. Provider Retry-After integration and prolonged-failure alerting remain open.
- Rollback: revert worker origin writes and cursor behavior, then remove the nullable origin column only through a reviewed migration if no deployed readers depend on it. Do not drop the column directly from a database with run history.

## ADR-084 — Preserve sanitized upstream response-validation reasons (2026-12-06 WIB)

- Status: implemented in the local API client and contract types; validated with synthetic responses.
- Context: runtime `sync_runs` showed 64 `nossa` runs with `invalid_response` in one hour, but the client collapsed malformed JSON and all response validator failures into one reason. The response body is intentionally not logged, so the existing event could not identify which contract check failed.
- Decision: return fixed reason codes from the list validator and prefixed exact-lookup validator, and distinguish malformed JSON as `invalid_json`. Do not include response values, property values, headers, or raw exception text. Preserve the existing HTTP transport/status failure classes.
- Evidence: tests assert `invalid_metadata`, `invalid_json`, and `exact_incident_row_mismatch` from synthetic responses. Full worker suite 42/42 and DASE suite 74/74 pass; strict root typecheck passes.
- Consequences: future run `error_code` and logs can attribute failures to a contract rule after the new worker code is active. The 64 historical generic failures cannot be classified retroactively. Current development worker remains on old code; no upstream GET or database write was made.
- Rollback: map detailed validator reasons back to a generic safe label if downstream consumers require the old vocabulary; no schema or stored payload rollback is needed.

### ADR-083 status addendum — local development migration applied (2026-12-06 WIB)

The additive migration was subsequently applied to local development database `dompis_v3` as migration row 12 using a 3-second lock timeout and 15-second statement timeout. Read-only verification found 3,250 existing sync runs with `origin IS NULL`; historical provenance was intentionally not inferred. The already-running worker was not restarted and remains on old code. This addendum supersedes the earlier statement that the application database had not yet received the DDL. The migration-number conflict with another worktree remains an integration task; preserve the applied SQL/hash when reconciling the combined journal. No ticket rows were changed.

### ADR-083 retry-policy addendum — persistent review backoff (2026-12-06 WIB)

Weekly and incident review retries now persist an attempt count and retry deadline in their existing checkpoint state. Delay starts at 60 seconds, doubles after each consecutive failure, applies ±20% jitter, and caps at 900 seconds. Success clears retry metadata. This deliberately retains the review cursor/window indefinitely so an unresolved upstream gap is not silently abandoned; alerting for prolonged retries remains open. Focused disposable-DB integration verifies the first two delay bounds, the cap, no calls before the deadline, and recovery after a successful retry. This policy does not yet consume provider `Retry-After` or prove fairness across worker instances.

### ADR-083 scheduler authentication-pause addendum (2026-12-07 WIB)

- Decision: after a single HTTP 401, pause all remaining NOSSA request lanes in the current worker process. Emit one sanitized `nossa_sync_paused` error event. Do not dynamically resume; operator credential repair followed by a coordinated worker restart is required.
- Reason: retrying the same invalid credential on later poll/review cycles wastes provider requests and obscures an authentication outage. A restart makes credential/configuration reload explicit.
- Evidence: scheduler limiter test confirms three subsequent calls (including both resource paths) return 401 without another transport call. Client tests cover bounded 401 handling and Retry-After behavior. No live upstream call was used.
- Limits: this is an in-process pause, not a durable distributed circuit. It does not fence a second worker instance, expose a health state, or integrate an operator alert. Those remain reliability/operational gates.
- Rollback: remove the 401 pause state and loop guard if provider contract establishes transient 401 responses; retain bounded client retries. No database change.

## ADR-085 — Use bounded full jitter for NOSSA HTTP retries (2026-12-07 WIB)

- Status: implemented in the HTTP client; synthetic unit tests pass. Not yet loaded by the running development worker.
- Context: NOSSA client retried network/5xx failures with deterministic exponential delays, so concurrent instances configured alike could retry together. DASE requires bounded retries with jitter while respecting provider `Retry-After`.
- Decision: for retryable transport, 5xx, and malformed/missing 429 `Retry-After`, use full jitter from zero up to `min(30 seconds, base × 2^(attempt-1))`. Default base is 500 ms; default attempt count is 3, with validation bounds 1–5. If a valid `Retry-After` is present, wait exactly as specified up to five minutes; longer delays are returned to the shared scheduler limiter. Do not add jitter that could retry earlier than provider guidance.
- Evidence: client tests with deterministic random source assert 50/100 ms for a 100 ms base, 5/10/15/15 seconds for a 10-second base under the 30-second ceiling, and exact 7-second `Retry-After`. The first two jitter tests failed against fixed backoff before implementation. No upstream calls were made.
- Consequences: retry waves are desynchronized within a bounded window. The delay strategy is not tunable through environment configuration yet; production runtime has not loaded this code, and no live provider retry behavior is claimed.
- Rollback: restore deterministic backoff only if an operational requirement needs fixed pacing; retain attempt limits, Retry-After handling and shared rate admission. No database rollback.

## ADR-086 — Open an in-process circuit after repeated upstream failures (2026-12-07 WIB)

- Status: implemented in the shared worker-process request limiter; synthetic unit tests and typecheck pass. The running development worker has not loaded this code.
- Context: bounded retry applies within an HTTP request, but repeated failures across poll/review jobs could still send requests every cycle and waste the shared provider budget.
- Decision: after three consecutive transport errors/timeouts or HTTP 5xx responses, open the process-local circuit for 30 seconds. Return synthetic 503 with a remaining `Retry-After` during cooldown without calling transport. After cooldown allow a single recovery probe. Any response below 500 closes a successful probe/reset consecutive server failure count; failed probes open a fresh 30-second cooldown. Keep 401 pause separate and do not treat 429 as a server failure.
- Evidence: test-first scheduler/client tests cover two 502 responses followed by timeout, suppressed transport during open state, successful recovery, failed recovery probe reopening the circuit, sanitized structured open/recovery events, and immediate terminal client handling of the local circuit marker. Focused tests pass 24/24 with 64 expectations; full offline DASE suite passes 90/90 with 326 expectations across 19 files; root `bun run typecheck` passes. No live upstream call was made. A read-only `dompis_v3` runtime snapshot recorded 23 runs in the prior 30 minutes, all partial, including timeouts, DNS failures and source-row quarantine; it is not evidence of GET count or provider completeness.
- Consequences and limits: reduces repeated in-process calls during upstream outage while preserving bounded recovery, emits static structured circuit state events, and ends the current run promptly instead of sleeping through cooldown for another probe. State is not durable/shared across worker processes; concurrent dispatcher fencing, circuit metric/alert integration, provider integration, and recovery outcomes in run telemetry remain open. Recovery thresholds are constants, not runtime configurable. Not yet loaded by running worker.
- Rollback: remove circuit state/response handling and its tests; preserve shared request spacing, 401 pause, Retry-After handling, and client retry bounds. No schema or database rollback.

## ADR-087 — Gate all NOSSA requests through durable PostgreSQL admission (2026-12-07 WIB)

- Status: migration `0012` and scheduler adapter implemented in the worktree; request-gate, scheduler, readiness, child crash/restart and recovery-probe tests pass on named disposable PostgreSQL. Not applied to persistent `dompis_v3`; active worker was not restarted. Reliability remains PARTIAL.
- Context: per-process spacing, 401 pause, and circuit state do not coordinate multiple worker processes. Restart or concurrent instances could exceed the shared API key's request budget.
- Decision: add a single seeded `sync_request_gate` row. Reserve a request in a short PostgreSQL transaction under `SELECT FOR UPDATE`, persist spacing and a 30-second UUID lease, commit before network I/O, then complete only if the same lease token remains current. Use PostgreSQL time for state transitions. Persist 401 pause, 429 `Retry-After`, and three-failure/30-second circuit state. Do not send a request if admission or completion state cannot be committed. Worker receives only SELECT and column-scoped UPDATE, with no INSERT/DELETE. Preserve process-local limiter as a second guard.
- Evidence: migration lineage `0000`–`0012` freshly applied and replayed on disposable `dompis_v3_test_migration_reconcile`; Drizzle journal hashes/timestamps matched SQL. Two-session tests measured maximum one in-flight transport and 3.15-second spacing at 20/min; tests validated expired-lease takeover/stale-token fencing, persistent 401/429, failed recovery probe exclusivity, abort-before-admission, and admission/completion DB failure behavior. A Bun child process was SIGKILLed after claim and a new process obtained admission at 30.08 seconds. Scheduler adapter routes scheduled open/closed, exact incident and weekly review through one gate. Readiness confirms worker grants. No upstream request and no persistent application database write occurred.
- Consequences/limits: serial synthetic admission p50/p95/p99 and singleton query plan are measured, but sustained multi-process pool contention at scale, PostgreSQL server outage/ambiguous commit, metrics/alerts and live runtime behavior remain unproven. If an HTTP response arrives before completion transaction outcome becomes uncertain, client terminally stops to prevent automatic physical retry; coverage is partial and lease may remain until timeout.
- Operator reset: after fixing credentials, authorized DB operator may clear `auth_paused`, `consecutive_failures`, `circuit_until`, and stale lease, and set `next_allowed_at=clock_timestamp()` in one transaction. SQL runbook is in `docs/synchronization/Sync-Failure-Recovery.md`; the application worker cannot perform this reset.
- Rollback: stop all workers using this adapter, roll back code, then remove worker grants and migration `0012` through an approved additive/rollback procedure. Do not remove migration journal history or alter persistent `dompis_v3` as part of this implementation turn.

## Experiment outcome — Priority top-N LATERAL not promoted (2026-12-07 WIB)

- Decision: retain the canonical global priority query; do not enable or merge the Workzone LATERAL prototype.
- Evidence: initial API candidate profile regressed priority-query mean from 110.62 ms to 946.62 ms and shared-buffer hits from 479,715/150 calls to 96,815,607/71 calls. Removing repeated hierarchy predicates for authorized global readers restored the candidate to 110.87 ms and 488,683 hits/150 calls, essentially baseline, while route p95 still exceeded the 350 ms target. Keyset cursor parity passed after restoring the cursor predicate.
- Limits: synthetic Area-only fixture, 100k tickets/393 Workzones, 20 VU, one host. Non-global scope fast path is deliberately disabled; CPU PostgreSQL/host, disk I/O and pool acquisition are unmeasured. This is not a production architecture change.
- Follow-up: inspect the baseline priority query plan and test an alternative only with semantic parity and matched API benchmark. Keep performance gate open until 80 VU meets agreed thresholds.
- Rollback: no main runtime change or migration was made; discard scratch worktree changes when the experiment is no longer needed.

## ADR-088 — Expose bounded API pool size; keep default unchanged (2026-12-08 WIB)

- Status: implemented on the active branch and measured in an isolated worktree; not a production capacity sign-off.
- Context: the API DB client hard-coded Bun SQL `max:4`, while the benchmark advertised a pool sweep by passing `DATABASE_POOL_MAX`; the value was ignored. Bun SQL documents `max` as the pool connection ceiling.
- Decision: the API client now accepts an optional bounded `DATABASE_POOL_MAX` from 1 through 64, defaults to 4, and rejects malformed values. Benchmark route subsets preflight only selected routes. Do not raise the runtime default from local screening alone.
- Evidence: actual 100k-ticket/393-Workzone Area fixture, 80 VU, List/Detail, writer 375 rows, fresh disposable DB per run. Pools 4/16/32/48 all failed 350 ms; pool16 n=3 had zero errors but p95 List 874/930/912 ms and Detail 838/835/846 ms. Pool32 and 48 showed no consistent gains; DB active/wait samples rose at 48. All requested pool values were reflected by observed PostgreSQL sessions.
- Limits: one host, 15-second characterization, no PostgreSQL/host CPU or disk-I/O measurement, and no production server sizing. This does not solve the read-query latency.
- Consequences: benchmark results using the previous pool knob must not rank pool sizes; prior backend-count values above the hard-coded source limit remain unexplained. Pool16 is a tuning candidate and still misses latency acceptance.
- Rollback: remove `DATABASE_POOL_MAX` helper/config and restore route preflight if compatibility issues appear; no schema changes. Keep default 4.

## ADR-089 — Accept best-effort NOSSA sync for Phase 3B (2026-12-08 WIB)

- Status: approved by the owner. Phase 3B is complete for its agreed scope.
- Decision: accept the existing pagination, overlapping polling, and reconciliation for `/nossa` and `/nossa-closed`. Provider-backed completeness is no longer a Phase 3B release prerequisite. Keep coverage partial and checkpoints ineligible. Investigate concrete gaps as follow-up issues.
- Evidence: owner confirmation after the Phase 3B review. The focused suite passed 71 offline tests and 3 disposable PostgreSQL integration tests.
- Scope: this supersedes the Phase 3B release-gate clause in ADR-070. Phase 6 acceptance, target readiness, and Phase 7 cutover requirements remain in force.

## ADR-090 — Accept measured rollout envelope for Phase 6 (2026-12-08 WIB)

- Status: approved by the owner. Phase 6 is complete for a limited initial rollout; production target verification remains a cutover prerequisite.
- Decision: accept the measured 3.5m-ticket mixed workload as the initial rollout envelope: 20 broad-scope users plus 180 users limited across three Workzones, staggered at roughly one request per virtual user per second for 60 seconds. During the run, all 11,996 requests succeeded, route p95 targets passed for each scope, and 1,495 concurrent ticket observations produced zero rollup discrepancies. Keep the existing query flags, API read grants, indexes and rollup readiness verified on the intended target before cutover. Monitor route and scope p95 and error rate during rollout; stop expansion if any route exceeds its target or errors reach 1%.
- Evidence and limits: `docs/Phase-6-Performance-Security.md` records the passing run and failed unrestricted global 80 VU screen. The app does not enforce this cohort or request rate. Cold host-cache behavior and unrestricted broad-scope capacity are not established. Reproduce the launch profile and verify configuration on the intended target before cutover; this approval does not authorize deployment or close Phase 7.
- Rollback: reopen Phase 6 acceptance if the agreed launch envelope or target verification cannot be maintained. No schema change is involved.
## ADR-091 — Retain full NOSSA ticket rows and classify the Validasi tab (2026-12-08 WIB)

- Status: owner-approved in this conversation; implementation and additive Drizzle migration are in the worktree. Migration is not applied to any database.
- Context: the canonical projection dropped upstream fields outside its typed allowlist, including `Last_Updated_Work_Log`. The owner confirmed that every field in each accepted `/nossa` and `/nossa-closed` `data[]` ticket object is important and must be retained.
- Decision: add nullable `tickets.source_payload` JSONB containing the complete latest parsed `data[]` object for each accepted incident, while retaining typed canonical columns for queries and rules. Replace the snapshot on each accepted observation; do not create a duplicate history table. Never include it in API/UI/report/export/SSE output or logs. Rejected rows remain redacted. Add rule `ticket-validation-v1`: case-insensitive substring `Tech Closed` in `Last_Updated_Work_Log` sets internal reason marker `last_updated_work_log_contains_tech_closed`; `needs_validation` is true unless trimmed, uppercased raw `Status` equals `CLOSED`, `RESOLVED`, `SALAMSIM`, `MEDIACARE`, or `FINALCHECK`. The Validasi view queries this flag across all lifecycle states.
- Reclassification: existing tickets are classified as each future accepted NOSSA observation includes `Last_Updated_Work_Log`; omission preserves the prior marker, explicit null or nonmatching text clears it. No historical raw work logs exist in current canonical rows, so no bulk backfill is inferred.
- Consequences: JSONB retains parsed keys/values but not the HTTP body's whitespace or key order. The latest source row contains sensitive free text and identifiers; database snapshots/backups must be treated as sensitive. No production payload was fetched or written.
- Rollback: revert runtime snapshot/validation writes and UI/API filters, then apply a reviewed migration to remove `source_payload` only if its contents are no longer needed. Keep the migration unapplied until a target-specific runbook authorizes it.

## ADR-092 — Add a typed ticket work-log column (2026-12-09 WIB)

- Status: owner-approved; implementation and additive migration `0014_clever_whiplash.sql` are applied to local `dompis_v3`.
- Decision: keep `Last_Work_Log_Date` in its existing nullable `tickets.last_work_log_at timestamptz` column, and add nullable `tickets.last_updated_work_log text` for the complete source work-log string. Continue retaining the entire latest `data[]` object in `source_payload`. A present JSON null clears the corresponding typed field; an omitted key preserves its prior value. The text column is sensitive and stays outside ticket list/report/export/SSE DTOs and logs.
- Reason: operators need direct SQL access to the work-log value without unpacking JSONB, while other untyped source fields remain preserved in the full snapshot.
- Backfill: none; historical work-log text is unavailable in current ticket rows. New values are populated on subsequent accepted NOSSA observations.

## ADR-093 — Show worklog only in scoped ticket detail (2026-12-09 WIB)

- Status: owner-approved in this conversation.
- Decision: expose `last_updated_work_log` only on the existing scope-checked `GET /tickets/:incident` response and render it in the ticket detail drawer. Keep it out of list, report, export, and SSE responses. Show an empty-state message when the source value is null.
- Access: grant the API role access to this individual column only; retain the existing `tickets.read` permission and row-level scope predicate. Do not grant access to `source_payload`.
- Rationale: the full text is useful when operators inspect a single ticket, while displaying it in every table row adds noisy free text and broadens exposure unnecessarily.
- Rollback: remove the detail DTO/UI field and revoke the API role's column-level SELECT grant.

## ADR-094 — Derive Validasi only from typed NOSSA worklog (2026-12-09 WIB)

- Status: owner-approved rule clarification.
- Decision: `needs_validation` is true exactly when `last_updated_work_log` contains “Tech Closed”, case-insensitively, and trimmed/uppercased status is not `FINALCHECK`, `RESOLVED`, `MEDIACARE`, `SALAMSIM`, or `CLOSED`. Every other case is false. The worklog text is the source of truth; legacy flags and stale validation markers do not qualify.
- Implementation: bump the rule to `ticket-validation-v2`; legacy ticket import sets the derived validation fields false/null; migration `0015_validation_requires_worklog.sql` recalculates existing rows from the typed worklog and status and updates existing v1 marker versions.
- Rollback: revert importer/derivation code and restore prior data only from a verified backup. Do not restore legacy `needs_validation` as those values do not represent the approved NOSSA rule.

## ADR-095 — Keep ticket tab summaries independent from the active tab (2026-12-09 WIB)

- Status: owner-approved behavior correction.
- Decision: B2C/B2B/All summaries use the selected base population and shared filters, regardless of the active tab. The Validasi list always queries all lifecycle states while preserving the base population in the URL for return to the segment tabs. The Validasi count is separately scoped and counts all matching validation tickets across lifecycle states.
- UI behavior: tab changes replace only the visible list; an older asynchronous list response cannot replace the latest selection. Hide base-population lifecycle breakdown while Validasi is active so it cannot be mistaken for validation-only counts.
- Validation: synthetic DB integration confirms current-population totals remain unchanged while the validation count includes qualifying historical tickets; API integration confirms the Validasi list includes lifecycle states outside the base population.

## ADR-096 — Separate open and closed Ticket Management tabs (2026-12-09 WIB)

- Status: owner-approved clarification in this conversation; supersedes ADR-095's Validasi all-lifecycle list behavior for the Ticket Management UI.
- Decision: `Semua (open)`, B2B, B2C, and Validasi use `population=open&lifecycle=open`. The Close tab uses `population=all&lifecycle=closed`, covering all historical tickets in the canonical closed lifecycle. No tab other than Close may widen its population to include closed tickets.
- UI behavior: keep the population control read-only to show `Open saja` on open tabs and `Semua riwayat (Close)` on Close. Preserve other filters and server-side scope. Unknown lifecycle tickets appear in neither open nor Close. Show Close's count from an independent all-history closed overview query; do not reuse the active open overview total.
- Consequences: closed tickets do not appear in B2C/B2B/Validasi; the special cross-lifecycle Validasi list behavior from ADR-095 no longer applies. No lifecycle status mappings or database rows change.
- Rollback: restore prior population selection behavior and ADR-095 Validasi query semantics; no schema or data rollback is needed.

## ADR-097 — Freeze closed ticket age at resolvedAt (2026-12-09 WIB)

- Status: owner-approved clarification in this conversation.
- Decision: calculate age from `reportedAt` through the current time while lifecycle is open. For lifecycle `closed`, stop at `resolvedAt` only. If `reportedAt` or `resolvedAt` is missing, show unavailable age; do not fall back to `closedAt` or keep the age running. Apply the rule to Ticket Management and Detail WO HI.
- Rationale: owner clarified that v2 `closedAt` represented technician closing through the DOMPIS application, a workflow not present in v3. The source resolution date is the selected stop time.
- Consequences: add nullable `resolvedAt` to the scoped ticket list DTO and reuse it in Detail WO HI. The PRD's generic closed age wording is narrowed to age displays; report date and hourly close predicates continue using their own documented fields. No stored ticket values, schema, or lifecycle mapping change.
- Rollback: restore current-time-only age calculation and remove `resolvedAt` from the list DTO; no database rollback.

## ADR-098 — Search and securely reset users (2026-12-09 WIB)

- Status: owner-approved in this conversation.
- Decision: User Management searches case-insensitive substrings in username and display name, with the existing bounded keyset pagination. New and reset passwords accept any composition from 8 through 1024 characters.
- Security: reset is available to an active global superadmin for another account only; require exact Origin, CSRF, current-password reauthentication, active-admin revalidation in a serialized transaction, Argon2id hashing, revocation of active target sessions, and an atomic allowlisted audit event. Do not log/store credentials in audit metadata. There is no self-service password change flow.
- Consequences: user-list search and reset are exposed in the existing User Management page; no database schema changes are needed.
- Rollback: remove the search parameter/UI and reset route/form, restore the 12-character minimum, and restore the previous Security guidance; no data rollback is required.

## ADR-099 — Superadmin user controls and forced password replacement (2026-12-10 WIB)

- Status: owner-approved in this conversation; implementation is in the isolated worktree and awaits review.
- Decision: an active global superadmin can activate/deactivate another account, change that account's scope, and reset its password without entering the administrator's current password. Reset uses the target username as a temporary password, revokes live sessions, and sets `must_change_password=true`; the user must choose a different password of at least 8 characters before any protected API access. Successful replacement clears the flag and revokes sessions. Activation does not recreate old sessions.
- Security: preserve Origin/CSRF checks, serialized transactions, actor revalidation, atomic audit writes, self-deactivation prevention, and last-active-global-superadmin protection. Scope changes retain their existing administrator reauthentication. Never include credentials in audit records or responses.
- Consequences: add an additive users column migration, an `/auth/change-password` flow, a `/password-change` page, and `PATCH /api/admin/users/:id/status`. Existing accounts default to no forced change; only password resets set the flag.
- Rollback: disable reset/status UI and API, route users away from the forced-change page, then remove the column only after no accounts have the flag set and a reviewed rollback migration is prepared.

## ADR-100 — Use resolve time for the daily Close tab (2026-12-10 WIB)

- Status: owner-approved in this conversation; supersedes ADR-096's all-history Close tab population.
- Decision: open tickets remain in their respective open tabs for as long as `lifecycle = open`, with no sync-date cutoff. The Close tab contains only `lifecycle = closed` tickets whose `resolved_at` falls within the current Jakarta day. Closed tickets resolved yesterday or earlier are excluded.
- Implementation: use `resolvedAt` for `closed_today` and `current` population boundaries, the Close tab list and count, and hourly closed summaries. Keep `closedAt` for its existing ticket detail/history display only.
- Consequences: no schema or data migration. Existing closed-age behavior remains based on `resolvedAt`.
- Rollback: restore all-history Close tab and `closedAt` population boundaries; no data rollback is needed.

## ADR-101 — Show service number in Ticket Management list (2026-12-10 WIB)

- Status: owner-approved by explicit request in this conversation.
- Decision: show the stored `service_no` value in the scope-filtered Ticket Management list, immediately after Incident. Return it as a nullable field in the list DTO and show `—` when absent.
- Security: do not add it to report/export DTOs or logs. Existing ticket read permission and server-side data scope continue to apply.
- Consequences: no schema or data change.
- Rollback: remove the list column and DTO field; no data rollback is needed.

## ADR-102 — Keep proactive and SQM Update actions connected (2026-12-12 WIB)

- Status: owner-approved by explicit implementation request.
- Decision: eligible open Proactive tickets can be marked SQM Update with a local reason; the action can be explicitly cancelled. A nonblank `sqmUpdateReason` is authoritative for the `sqm_update` bucket even when upstream facts change, and NOSSA observations cannot clear or replace an existing nonblank reason. Explicit cancellation clears the marker and recomputes the bucket from current ticket facts.
- Access: `tickets.sqm_update` is granted to active superadmin role only; endpoint also requires `tickets.read`, exact Origin/CSRF, and the active ticket workzone scope. Reason text is not included in normal DTOs or audit metadata. Mutation and ticket revision notification are atomic and serialized with the NOSSA writer.
- Consequences: operational-bucket rule version increments; additive migration 0019 adds the capability and least-privilege API column grants. Existing ticket reasons require no backfill.
- Rollback: remove mutation route/UI and permission grant; keep reason values and the rule behavior until a reviewed data restoration plan is approved. Do not clear reasons as part of rollback.

## ADR-103 — Match v2 SQM Update reason choices (2026-12-12 WIB)

- Status: owner-approved by follow-up request to preserve the v2 reason choices and free-text explanation.
- Decision: require one reason code (`CABUT`, `ISOLIR`, `ALAMAT_TIDAK_DITEMUKAN`, `PELANGGAN_TIDAK_MAU_DIKUNJUNGI`, `LOKASI_KOSONG`, or `ONT_DIMATIKAN`) and a trimmed explanation of 10–255 characters. Store the canonical annotation as `[CODE] explanation`, matching v2; keep the combined value within 300 characters.
- Validation: shared contract validates the code, explanation length and serialized length in the API; UI requires both inputs. Clear action sends null code and explanation.
- Consequences: no schema or backfill needed; existing nonblank annotations remain sticky through NOSSA. The SQL column is text in v3.

## ADR-104 — Superadmin export of complete retained NOSSA source items (2026-12-12 WIB)

- Status: owner-approved by explicit request to expand Semesta download to complete NOSSA data.
- Decision: retain normal scoped CSV ZIP/XLSX output as the report allowlist. Add a separate `source_zip` format containing JSONL envelopes with the complete latest accepted NOSSA `data[]` object and its source endpoint. JSONL is used because source fields are nested and may exceed spreadsheet cell limits.
- Access: require `tickets.read`, `sync.manage`, and explicit global scope at enqueue, worker processing, status visibility, and download; preserve all validated report filters and active hierarchy scope. Audit queue and successful download with no ticket values, filters, or payload in metadata. Keep files private and expire after 24 hours.
- Data limits: this exports only complete source objects already retained for accepted tickets. It does not recreate response-level `meta`, rejected/quarantined rows, original HTTP whitespace/property order, or source history not retained in `source_payload`.
- Consequences: additive migration extends the export format constraint and grants the worker source-payload read; the API role remains unable to read `source_payload`. Treat downloaded files as sensitive operational data and do not share outside authorized work.

## ADR-105 — Use the V2 column set for full Semesta spreadsheets (2026-12-12 WIB)

- Status: owner-approved by correction that the Semesta download must include the V2 ticket columns.
- Decision: CSV ZIP and XLSX use the 57 V2 headers and populate from canonical V3 values first, then the latest accepted NOSSA payload. Keep the raw `source_zip` JSONL option for nested/source-only fields. Values absent from both sources remain blank; technician and technician user ID remain blank because V3 has no technician assignment feature. Closed ticket age ends at `resolved_at`.
- Access: full spreadsheet and raw source exports require active `tickets.read`, `sync.manage`, and global scope at enqueue, processing, visibility, retry, and download. Preserve the normal report scope/filter predicates and audit successful downloads without ticket values.
- Consequences: all spreadsheet exports are sensitive and visible only to globally scoped sync managers. No schema migration is needed; API role still cannot read `source_payload`.

## ADR-106 — Separate Semesta summary period and ticket Reported Date range (2026-12-12 WIB)

- Status: owner-approved by request to rename Status Date and add a free Reported Date range with a month-to-date default for ticket rows.
- Decision: `Periode ringkasan` continues to filter Semesta totals/trends using `reported_at`. A separate `Reported Date` from/to range controls the ticket table, pagination, and queued exports; its default is the first day of the current Jakarta month through today and it can span any valid date range. `Status Date` from/to continues to filter on the latest stored NOSSA `Status_Date` (`status_at`). Other ticket filters and authorization/scope predicates remain in effect.
- Consequences: no database migration. URLs preserve both the summary period and the independent ticket range. Summary totals and ticket table row counts may differ when their date ranges differ; the UI labels that distinction.

## ADR-107 — Grant ticket and report read access to selected roles (2026-12-14 WIB)

- Status: owner-approved by explicit request to allow `team_leader`, `helpdesk`, and `officer` to access Ticket Management, Semesta, Rekap Workorder, and Detail WO HI.
- Decision: grant the existing `tickets.read` permission to those three roles; retain the existing `superadmin` grant. The operational navigation is displayed only for sessions with `tickets.read`.
- Security: all data and report endpoints continue to enforce `tickets.read` and the user's effective server-side scope. `teknisi` and `senior_leader` receive no grant from this decision.
- Consequences: additive data-only migration; no schema or ticket data changes. The migration must be applied through the reviewed deployment process before production role access changes.

## ADR-108 — Classify channel 28 Proactive SQM tickets (2026-12-17 WIB)

- Status: owner-approved by explicit request in this conversation.
- Decision: classify source `PROACTIVE`, category `TECHNICAL`, type 1 `SQM` or `SQM-CCAN` on channels 28, 50, or 83 as Proactive, subject to existing precedence. On channel 28, type 1 `UNSPEC` or `UNSPEC B2B` remains in Unspec. Channel 28 alone never determines the bucket; ticket type must match the corresponding rule.
- Versioning: operational bucket rule becomes `operational-bucket-v5`; ongoing NOSSA writes use the updated shared classifier.
- Backfill: provide an aggregate preview and interactive batched apply limited to channel 28 `PROACTIVE` technical rows with type 1 SQM/SQM-CCAN/UNSPEC/UNSPEC B2B. The script recalculates only `operational_bucket` for that cohort, marks the applicable rule version, increments ticket version/revision, maintains rollups through existing triggers, and writes private per-batch rollback journals. It does not reclassify the remaining historical population. No production data is changed by this decision or implementation task.
- Validation: synthetic fixtures cover channel 28 SQM, SQM-CCAN, UNSPEC and UNSPEC B2B, plus the nonmatching channel-50 UNSPEC B2B case. Before production apply, review the transition preview and run during a maintenance window with a verified database backup.

## ADR-109 — Allow guarded permanent deletion of unused organization units (2026-12-18 WIB)

- Status: owner-approved by explicit request in this conversation.
- Decision: add a permanent-delete action for an inactive Area, Region, Branch, Service Area, or Workzone and its full descendant subtree. Require a currently authorized global Superadmin, exact Origin/CSRF validation, and current-password reauthentication. Recheck actor/permission inside the serialized transaction and audit each deleted UUID plus safe unit metadata atomically.
- Guards: refuse the entire deletion if any node in the subtree is active, if any descendant has a user-scope grant, if any Workzone is referenced by a ticket, or if any other FK dependency remains. Delete organization nodes bottom-up in one transaction. Ticket/history/scope records are never cascaded or removed; database FK constraints remain the last guard. The structural Area may be deactivated and deleted under the same subtree rules, but remains non-grantable as a direct scope target.
- Deactivation: setting any Area, Region, Branch, Service Area, or Workzone inactive applies to that node and all descendants through Workzone. Tickets and grants remain stored, while active-path authorization excludes the deactivated subtree. Activating a parent changes only that node; descendants must be explicitly reactivated from the desired level down.
- Consequences: no table/column schema change; migration `0029_organization_admin_mutations.sql` adds only the runtime `dompis_api` column-level UPDATE grants and hierarchy-table DELETE grants needed by the guarded API routes. This does not authorize production deletion or any backfill.
## ADR-110 — Tampilkan ID ASSIGN_TO dan nama akun yang cocok (2026-12-22 WIB)

- Status: owner-approved; implementation and additive migration `0038_cloudy_silver_fox.sql` are in the worktree, not applied to any database.
- Decision: map upstream `ASSIGN_TO` to nullable typed `tickets.assign_to`. Preserve its source value for display. In the Ticket Management list, Semesta table, and (after ADR-111) exact-ticket detail, append `users.display_name` only when `lower(btrim(assign_to))` exactly matches the canonical `users.username`; otherwise show only the raw ID. A missing source value stays blank/`—`.
- Access and scope: keep existing `tickets.read` and server-side ticket scope predicates. The API receives column-level SELECT on `tickets.assign_to` and `users(username, display_name)` only. The lookup is a bounded scalar subquery in the existing paginated ticket query; do not expose raw `source_payload` or add N+1 requests.
- Scope boundary: display-only. No assignment, reassignment, pickup, routing, status mutation, attendance, or technician tracking is introduced. The field is excluded from other reports, exports, SSE, logs, and telemetry.
- Migration: add nullable `assign_to`; grant the API only the two required column sets and the worker only `assign_to` read/insert/update privileges. Legacy rows remain NULL until a later accepted NOSSA observation includes the field.
- Rollback: remove the display fields and `assign_to` projection/writer mapping, then use a separately reviewed migration to revoke grants and drop the additive column only after confirming its values are no longer needed.

## ADR-111 — Lengkapi drawer detail tiket dengan allowlist operasional (2026-12-22 WIB)

- Status: owner-requested implementation; migration `0039_abnormal_night_thrasher.sql` is additive and not applied to production.
- Decision: reorganize the existing scope-checked detail drawer into Umum, Customer, Teknis, SLA, and Tracking. Show selected ticket summary, source/classification/customer/workzone/status/TTR/worklog/technician data and a fixed set of operational NOSSA diagnostic fields.
- Storage: add typed `tickets.display_details` JSONB with a fixed TypeScript shape. The NOSSA projection accepts only the listed source keys; it does not copy unknown fields or expose `source_payload`. The worker updates this object on accepted observations, and the detail API selects it only after the existing incident and `tickets.read` scope predicate.
- Limits: GAUL is displayed as a raw detail value only and does not participate in any KPI or classification. SN ONT, ONT type, RX Power, and LAPUL are not present in the verified V3 source mapping, so the UI shows unavailable values. Older tickets remain NULL until a later accepted NOSSA observation; no mass backfill is part of this change.
- Privacy: summary, symptom, worklog, solution text, impacted site, and diagnostic fields may contain operational identifiers or incidental personal data. This exact-ticket detail exception is owner-requested; keep it out of ordinary lists, exports, reports, SSE, logs, and telemetry.
- Rollback: remove the detail API/UI and projection/writer mapping; revoke the narrow column grants and drop `display_details` only in a separately reviewed migration after confirming no retained consumers.

## ADR-112 — Unspec B2B teknis channel 50 dan SQM teknis channel 36 (2026-12-28 WIB)

- Persetujuan pemilik 2026-12-28 menambahkan dua kombinasi sumber PROACTIVE dan kategori TECHNICAL. Jenis utama UNSPEC B2B dengan channel 50 masuk Unspec. Jenis utama SQM atau SQM-CCAN dengan channel 36 masuk Proactive.
- Kombinasi baru menggunakan versi bucket `operational-bucket-v7`. Versi untuk tiket yang tidak terdampak tetap dipertahankan oleh derive NOSSA. Prioritas bucket lain tetap berlaku.
- Perubahan berlaku ketika worker mengklasifikasikan observasi NOSSA. Audit dan implementasi ini tidak menulis ulang histori, menghubungi NOSSA, atau menjalankan backfill. Simulasi lokal mencakup 4.924 dari 5.905 tiket Open yang tersisa setelah penerapan aturan sebelumnya.

## ADR-113 — Customer teknis TOP OLO (2026-12-28 WIB)

- Status: disetujui pemilik pada 2026-12-28 setelah audit kelompok tiket `unknown`.
- Keputusan: tiket masuk bucket `kpi_customer` apabila sumbernya `CUSTOMER`, kategorinya `TECHNICAL`, dan jenis utama yang telah ditentukan adalah `TOP OLO`. Aturan tidak bergantung pada channel. Syarat kategori dan sumber tetap wajib; jenis TOP OLO dari sumber atau kategori lain tidak otomatis menjadi Customer.
- Prioritas: precedence bucket existing tetap berlaku, termasuk GAMAS, obsolete, SQM Update, dan Non Technical.
- Versi: cohort TOP OLO baru memakai `operational-bucket-v8`. Versi v7 untuk cohort channel 50/36 dan v6 untuk GAMAS tetap dipertahankan.
- Dampak audit lokal: 22 tiket Open dan 1.482 tiket Closed bersumber CUSTOMER dengan kategori TECHNICAL sebelumnya terhitung unknown. Angka tersebut berasal dari snapshot lokal pada audit dan bukan estimasi produksi.
- Rollout data: perubahan classifier berlaku saat observasi masuk melalui jalur NOSSA. Tidak ada backfill atau perubahan database historis dalam implementasi ini. Rekonsiliasi/backfill tersendiri diperlukan untuk memperbarui tiket legacy yang sudah tersimpan.
- Validasi: fixture classifier dan derivasi NOSSA memastikan batas sumber/kategori, channel bebas, precedence, serta versi aturan. Tidak ada request ke upstream.

## ADR-114 — Lengkapi klasifikasi bucket tiket Open berdasarkan keluarga jenis (2026-12-28 WIB)

- Status: disetujui pemilik setelah rekap 459 tiket Open `unknown` dikelompokkan menurut source, jenis tiket, channel, kategori, dan owner group.
- Keputusan: keluarga Customer yang dikenali masuk `kpi_customer` ketika Source `CUSTOMER` atau kosong; kategori boleh kosong. Source `PROACTIVE` tetap menentukan keluarga Proactive untuk ticket TSEL dan TOP OLO teknis. Technical SQM/SQM-CCAN pada Source PROACTIVE masuk `kpi_proactive`; technical SQM tanpa Source dengan channel yang dikenali juga masuk `kpi_proactive`. SQM-CCAN PROACTIVE teknis tidak memerlukan channel. Pasangan UNSPEC/UNSPEC masuk `non_kpi_unspec` tanpa syarat Source/channel. PERMINTAAN dan INFRACARE dengan Source kosong masuk `non_technical`. Pasangan UNKNOWN/UNKNOWN masuk `non_technical` tanpa syarat Source/kategori, termasuk data Source kosong atau FALLOUT yang ditemukan pada audit.
- Batas: precedence GAMAS, obsolete, SQM Update, dan Non Technical tetap berlaku. Tipe lain atau konflik yang tidak tercantum tetap `unknown`; owner group tidak dipakai sebagai dasar bucket. Lifecycle tidak berubah.
- Versi: aturan baru menggunakan `operational-bucket-v9`.
- Backfill: sediakan preview dan apply interaktif yang hanya menyasar tiket Open yang saat ini `unknown`; tidak menjalankan backfill pada tiket Closed. Preview wajib dipastikan terhadap jumlah dan transisi production sebelum apply. Tidak ada data production yang diubah oleh keputusan/implementasi ini.
- Evidence dari rekap production pemilik: penjumlahan grup yang dibagikan memberi usulan 280 ke Customer, 50 ke Proactive, 67 ke Unspec, dan 63 ke Non Technical (total 460). Query lifecycle sebelumnya melaporkan 459 Open unknown; perbedaan satu tiket harus direkonsiliasi dengan preview production karena query dijalankan terpisah saat polling dapat mengubah data. Semua 11 tiket UNKNOWN/UNKNOWN dimasukkan ke Non Technical sesuai keputusan eksplisit pemilik.
- Validasi: synthetic fixtures mencakup missing category/source, source-aware Proactive TSEL/TOP OLO, UNSPEC family, PERMINTAAN/INFRACARE, UNKNOWN/UNKNOWN, dan precedence. Tidak ada request ke upstream.
