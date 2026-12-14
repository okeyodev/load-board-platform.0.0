# Architecture — Prompt 01 Foundation

MPA + ES modules + Fetch. Pages are real HTML files. Navigation is standard `<a href>`.

- `js/core/` = shared, importable, no DOM assumptions except notifications/toast.
- `js/components/` = reusable DOM behaviour (loader, header, sidebar, modal, table, pagination).
- `js/<app>/` = thin page scripts. They import core/components, never duplicate them.
- `components/` = HTML fragments loaded via `fetch` by `js/components/loader.js`.
- Relative paths: pages at depth 1 use `../css/`, `../js/`, `../components/`. Root uses `./`.
- Backend (separate): Node.js (recommended) + PostgreSQL + REST `/api/v1` + WebSockets/managed realtime + private object storage. Frontend must not call payment/SMS/WhatsApp providers directly.
- Real-time: WebSocket where available, graceful fallback to periodic API refresh.
