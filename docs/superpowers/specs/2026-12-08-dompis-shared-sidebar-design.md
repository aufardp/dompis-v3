# Shared DOMPIS Sidebar Design

## Intent
Make navigation persistent across Ticket Management, reports, and admin screens. Replace generic colored border accents with a quieter, consistent operations workspace and recognizable Iconify icons.

## Design
Use one authenticated app shell in the root SvelteKit layout. Its desktop sidebar remains visible across route changes; at narrow widths it becomes an off-canvas drawer opened by a labeled menu button. Use local Lucide icon data rendered by `@iconify/svelte`, with one icon per navigation item. Keep burgundy for the selected route and primary actions, without a left border stripe. Place theme selection and account/logout controls in the shared shell.

## Scope and constraints
Keep the login route outside the shell. Preserve page content, route behavior, server authorization and scope checks. Show admin links only when `/auth/me` reports their matching permissions; this is navigation clarity, not an access control boundary. Remove duplicated route-local navigation and use a compact, consistent page frame. Avoid a global dashboard redesign or new UI framework.

## Approaches
- Retain each page's own navigation and add a global sidebar: rejected because it duplicates menus and makes navigation inconsistent.
- Move all routes into a shared layout/sidebar and keep page-specific content styles: selected because the layout persists naturally across route changes and changes the fewest domain components.
- Build a collapsed icon-only desktop rail: deferred because a persistent text-labeled sidebar is clearer for these operational routes and can remain accessible on mobile via a drawer.

## Acceptance
Every operational route retains a visible or one-action-accessible sidebar; menu links use Iconify icons; active state has no colored left-border stripe; route content remains usable at desktop and mobile widths; protected admin links follow session permissions while API authorization remains authoritative.
