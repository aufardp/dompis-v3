# Closed Ticket Age Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Freeze displayed age for closed tickets at `resolvedAt` across Ticket Management and Detail WO HI.

**Architecture:** Add `resolvedAt` to the scoped ticket list DTO and share a small age calculation across Ticket Management and reporting. Unit tests cover open, closed, and missing required timestamps.

**Tech Stack:** Svelte 5, TypeScript, Bun tests, Elysia typed API responses.

**Spec:** `docs/superpowers/specs/2026-12-09-closed-ticket-age-design.md`

## Global Constraints

- Closed age uses `resolvedAt` only; never use `closedAt` as a fallback.
- Ticket data and lifecycle mappings remain unchanged.
- A closed ticket without `resolvedAt` displays `Usia belum tersedia`.

## Review Focus

- Closed ticket missing `resolvedAt`: show unavailable age; test this case.
- Open ticket with a non-null `resolvedAt`: age still runs through now; test this case.
- List DTO must include the nullable resolution time and retain scoped list behavior; API integration covers the response shape.

---

### Task 1: Freeze closed ticket age at resolution

**Files:**
- Create: `apps/web/src/lib/components/ticket-management/ticket-age.ts`
- Create: `apps/web/tests/ticket-age.test.ts`
- Modify: `apps/web/src/lib/components/ticket-management/TicketManagementPage.svelte`
- Create: `apps/web/src/lib/ticket-age.ts`
- Modify: `apps/web/src/routes/reports/+page.svelte`
- Modify: `docs/PRD.md`
- Modify: `apps/api/src/tickets.ts`
- Modify: `apps/api/src/auth.test.ts`
- Modify: `docs/Decision-Log.md`
- Modify: `docs/Handover.md`

**Interfaces:**
- `formatTicketAge(reportedAt: string | null, lifecycle: string, resolvedAt: string | null, nowMilliseconds?: number): string`
- List DTO adds `resolvedAt: Date | null`.

- [ ] Write tests for closed age ending at `resolvedAt`, missing either required date, and open age ending at supplied current time.
- [ ] Run `bun test apps/web/tests/ticket-age.test.ts`; expect missing-module failure.
- [ ] Add the shared age calculation, expose `resolvedAt` on the list response, apply it to Ticket Management table/detail and Detail WO HI, and preserve reactive current time for open tickets.
- [ ] Update PRD, exact list response key assertion, and owner decision in Decision Log and Handover.
- [ ] Run focused tests, typecheck, and build; expect all to pass.
