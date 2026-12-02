# Symptom Classification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Derive Technical/Non Technical operational bucket input from the explicit category segment in NOSSA `Symptom` when no source classification flag is present.

**Architecture:** Add a pure parser for the second pipe-delimited segment, then use its result as a fallback input to the current bucket classifier. Explicit source classification flags retain precedence. Bump rule versions so subsequent ticket observations record the new derivation.

**Tech Stack:** TypeScript, Bun test.

**Spec:** [Symptom Classification Design](../specs/2026-12-02-symptom-classification-design.md)

## Global Constraints

- Do not infer category from free-text descriptions or summary.
- Unknown/missing category remains unclassified.
- No schema change, DB mutation, live request, or bulk reclassification.

## Review Focus

- Category words in description segments must not classify a ticket — parser tests exact segment position.
- Source classification flag must override Symptom — precedence test.
- Unknown Symptom category must preserve current unknown behavior — fallback test.
- `NONTECHNICAL` and `NON TECHNICAL` both classify as non-technical — normalization test.
- Rule version must change when the derivation changes — version assertion.

### Task 1: Parse NOSSA Symptom category for operational buckets

**Files:**
- Create: `packages/contracts/src/nossa-symptom-classification.ts`
- Create: `packages/contracts/src/nossa-symptom-classification.test.ts`
- Modify: `packages/contracts/src/nossa-ticket-derived.ts`
- Modify: `packages/contracts/src/nossa-ticket-derived.test.ts`
- Modify: `packages/contracts/src/operational-bucket.ts`
- Modify: `docs/Decision-Log.md`, `docs/Sync-Engine.md`, `docs/Execution-Readiness.md`, `docs/Implementation-Plan.md`, `docs/Handover.md`

**Interfaces:**
- Produces `classifyNossaSymptomCategory(symptom: string | null | undefined): 'TECHNICAL' | 'NONTECHNICAL' | null`.
- The derived resolver uses a present `classificationFlag`; otherwise it passes the parsed category to `classifyOperationalBucket`.

- [x] Write failing tests for category parsing, unknown category, and explicit source flag precedence; run focused tests and confirm failure.
- [x] Implement the parser and fallback with minimal code; bump operational bucket and composed NOSSA derived rule versions.
- [x] Run focused contract tests, typecheck, and `git diff --check`.
- [x] Update decision/readiness docs and append a handover entry including deferred reclassification scope.

**Commit message:** `feat(sync): derive ticket category from NOSSA symptom`
