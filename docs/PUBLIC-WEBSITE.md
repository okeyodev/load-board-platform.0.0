# Public Website — Prompt 03 + Header / Goods fixes (Round 2)

## What was wrong (user report)

1. Inside the header there was a second, unarranged header showing on large screen — that was the hamburger menu content (a <aside class="drawer"> + backdrop) sitting inside <header>.
   Root cause: css/components.css had NO .drawer styles at all, so the drawer rendered as a normal block inside the header instead of off-canvas hidden.
2. On tablet/mobile the hamburger showed only the ☰ icon, clicking did nothing, and the unarranged header still showed.
   Root cause: same — clicking added .open but there was no .drawer.open CSS, so nothing visibly opened.
3. Goods-sent cards were stacking, not grid.
   Root cause: index.html used class="grid-3" but .grid-3 was never defined in css/global.css (only .grid-2 and .grid-4 existed), so cards fell back to block stacking.

## Fix — header (no drawer inside header anymore)

- REMOVED all drawer / aside / backdrop markup from the public header — both fallback headers in index.html, design-system.html, public/\*.html AND fragments components/public/header.html + header-root.html.
- New header is ONLY:
  <header>
    <div class="public-header__inner"> ☰ button + logo + desktop nav + actions </div>
    <nav class="public-header__mobile-menu" hidden> mobile links </nav>
  </header>
- Mobile menu is hidden by `hidden` + CSS `.public-header__mobile-menu{display:none}`. It only shows when it has `.open` (JS removes `hidden` + adds `.open`).
- Desktop: `.public-header__menu-btn{display:none!important}` + `.public-header__mobile-menu{display:none!important}` at >=1024px, so neither hamburger nor mobile menu can ever show on large screen.
- Tablet/mobile (<=1023px): `.public-header__menu-btn{display:grid!important}`, `.public-nav{display:none}`, mobile menu opens below the header row.
- Toggle is a plain <script> (not a module) with one document-level delegated listener, so it works even if fetch/modules fail or the page is opened via file://, and still works after the loader replaces fallback with the fragment (delegation survives replacement).
  Click ☰ → opens, click ✕ / a link / Esc / resize to desktop → closes. Button text swaps ☰ ↔ ✕, aria-expanded updates.
- Safety net: real .drawer CSS added to css/components.css so any other drawer (design-system example) is off-canvas hidden until .open.

## Fix — goods grid

- Added `.grid-3` to css/global.css (3 cols desktop, 2 cols <=1023px, 1 col <=767px).
- Added explicit `.goods-grid` to css/public.css with the same breakpoints.
- Homepage goods container changed from `class="grid-3"` to `class="goods-grid"`, fleet container also changed to `goods-grid`.
- Result: Goods cards are in a grid on desktop + tablet, only stack 1-per-row on mobile (<=767px).

## How to verify

- Desktop (>1023px): one clean header row only, no second header, no hamburger, no mobile menu.
- Tablet (768-1023px) + Mobile (<=767px): hamburger ☰ shows, desktop nav hides. Click ☰ → full menu drops below header. Click a link / ✕ / Esc → closes.
- Goods: desktop 3 cards per row, tablet 2 per row, mobile 1 per row.
