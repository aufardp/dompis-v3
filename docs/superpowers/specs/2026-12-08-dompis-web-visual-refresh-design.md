# DOMPIS Web Visual Refresh

## Intent

Make the existing DOMPIS operational app feel consistent and easier to scan while keeping its burgundy identity, Indonesian copy, routes, access rules, and data behavior. The app serves ticket operators and administrators who use dense tables and reports throughout the workday.

## Goals

- Use one light and dark palette across login, tickets, reports, and administration.
- Keep burgundy for primary actions, focus, and selected navigation; use quiet neutral surfaces for reading.
- Improve page hierarchy and spacing with Tailwind CSS utilities where they simplify layout.
- Keep specialized ticket tables, forms, and report visualizations in focused component CSS where that remains clearer.
- Preserve existing responsive behavior and keyboard access.

## Non-goals

- Rebrand DOMPIS, change product wording, add routes, change permissions, or change data/API behavior.
- Rewrite every existing CSS rule or introduce a component framework.
- Add animation, decorative gradients, or new dependencies beyond Tailwind CSS and its Vite plugin.

## Selected approach

Use Tailwind CSS v4 through its official Vite plugin, with shared semantic CSS variables for the two themes. Keep the current navigation and page structures, but align their colors, surface contrast, page widths, and spacing. Use utility classes for page-level layout and retain scoped CSS for dense, domain-specific widgets. This hybrid is smaller and safer than a full CSS rewrite while making Tailwind part of the actual Svelte UI.

## Visual direction

Operational, calm, and high-contrast. In light mode use a soft gray canvas, white working surfaces, dark slate text, and burgundy actions. In dark mode use a deep slate canvas with distinct raised surfaces and the same burgundy action role. Statuses retain their semantic colors and visible text labels. Use one spacing scale and compact, consistent panel/control shapes.

## Constraints

- SvelteKit and Bun remain the app stack; no runtime styling library or new service.
- Theme choice remains in `data-theme` and `localStorage`, honoring system preference before an explicit choice.
- API authorization remains authoritative; navigation visibility does not grant access.
- Keep CSS scoped to the web app and preserve the current product behavior.
