# Design System — Prompt 02

## Foundation

- Colour variables, typography, spacing, layout containers, radius, shadows, breakpoints, light theme — all in `css/variables.css`.
- Tokens are the only allowed source. No hard-coded values in page/app stylesheets.

## Layout

- Containers: `.container` (1280), `--wide` (1440), `--narrow` (880), `--form` (640).
- App shell: grid — sidebar 264 (collapsed 72) + header 64 (mobile 56) + main. Driver: max 480, bottom nav 68.
- Breakpoints: mobile ≤767, tablet 768–1023, desktop ≥1024, wide ≥1440.

## Responsive behaviour

- Sidebar collapses to 72px on desktop, becomes fixed drawer on mobile (≤767).
- Tables scroll horizontally; grids collapse 4→2→1; public nav hides on mobile (drawer replaces it); toasts go full-width on mobile.

## No duplicates

- `grep` for a component class should find it in `css/components.css` once. App CSS files contain only accent/spacing overrides.
- `js/components/index.js` is the single entry. Pages import `loader-page.js` which calls `initAllComponents()`.

## What is NOT built here

No business modules (loads, quotations, dispatch, finance, POD, etc.). Those arrive in later prompts and must reuse this system.
