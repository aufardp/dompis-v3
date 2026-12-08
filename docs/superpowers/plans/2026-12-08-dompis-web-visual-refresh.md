# DOMPIS Web Visual Refresh Implementation Plan

> **For agentic workers:** implement inline task by task. Preserve all existing uncommitted changes outside this plan's files.

**Goal:** Add Tailwind CSS to the SvelteKit app and make its existing pages share a clearer light/dark visual system without changing behavior.

**Architecture:** Install Tailwind CSS v4 with its official Vite plugin. Import Tailwind from one app stylesheet, define semantic theme tokens there, and use those tokens plus Tailwind utilities for page-level layout. Keep component CSS for dense tables and domain-specific forms.

**Tech Stack:** Svelte 5, SvelteKit, Vite, Bun workspaces, Tailwind CSS v4.

**Spec:** `docs/superpowers/specs/2026-12-08-dompis-web-visual-refresh-design.md`

## Global Constraints

- Preserve DOMPIS burgundy as the action/focus/selection accent.
- Preserve all routes, page content, permission checks, API calls, and ticket/report behavior.
- Keep both light and dark themes and the existing `data-theme` preference behavior.
- Do not add another UI framework or runtime service.
- Do not add or run tests unless explicitly requested; run applicable typecheck/build and visual review only.

## Review Focus

- Theme switching across route changes must use the same palette without a flash of mismatched colors.
- Dense tables and controls must remain legible in both themes and on narrow screens.
- Existing status labels and errors must retain non-color meaning and sufficient contrast.
- Admin navigation must remain permission-gated and server authorization unchanged.
- Tailwind's generated utilities must not silently lose to unlayered component CSS; remove incumbent rules when replacing a rule with utilities.

### Task 1: Install and connect Tailwind

**Files:**
- Modify `apps/web/package.json`, `bun.lock`, `apps/web/vite.config.ts`, `apps/web/src/routes/+layout.svelte`.
- Create `apps/web/src/app.css`.

- [x] Add exact-pinned `tailwindcss` and `@tailwindcss/vite` dev dependencies to the web workspace and update the Bun lockfile.
- [x] Register `tailwindcss()` in the Vite plugins alongside SvelteKit.
- [x] Import the shared stylesheet from the root Svelte layout.
- [x] Define semantic CSS variables for light/dark colors and expose them as Tailwind theme tokens.
- [x] Add a small page-level use of semantic Tailwind utilities so Tailwind is used by rendered Svelte markup, not only installed.

### Task 2: Apply the shared visual system

**Files:**
- Modify `apps/web/src/routes/+page.svelte`, `apps/web/src/routes/ticket-management/+page.svelte`, `apps/web/src/routes/reports/+page.svelte`, `apps/web/src/routes/admin/users/+page.svelte`, `apps/web/src/routes/admin/organization/+page.svelte`, `apps/web/src/routes/admin/organization/move/+page.svelte`, and `apps/web/src/routes/admin/audit/+page.svelte`.
- Modify `docs/Design-System.md` and `docs/Architecture.md`.

- [x] Remove route-local duplicate theme palettes and map each page to shared semantic tokens.
- [x] Replace report hard-coded light-only surface colors with shared theme tokens and provide its existing theme preference control.
- [x] Use Tailwind utilities for the page frame, headings, navigation/layout spacing, and responsive grouping where they replace existing rules cleanly.
- [x] Keep dense table, drawer, form, and visualization rules scoped to their pages.
- [x] Record Tailwind's versioned role, Vite integration, stylesheet/token ownership, and hybrid utility/component-CSS policy in architecture/design-system docs.

### Task 3: Verify and hand off

**Files:** all changed web and documentation files.

- [x] Run web typecheck and production build.
- [x] Review desktop/mobile rendering in both themes if browser tooling is available; record any unavailable screenshot check.
- [x] Run `git diff --check`, inspect the diff, and provide a commit message without creating a commit.
