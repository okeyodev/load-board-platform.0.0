# LoadBoard — Logistics & Freight Transportation Management Platform

## Frontend

**Stack:** HTML5, Advanced CSS3, Vanilla JavaScript ES6+ only. No frontend framework. No SPA router.
**Architecture:** Multi-page application (MPA). One frontend, one backend API, one shared database.
**Sources:** PRD-001, FRS-002, UX-003, ARCH-004, BRS-005, Five-Application Screen Inventory v1.0.

### Run locally (required)

```bash
cd load-board.0.6
python3 -m http.server 8000
# Open http://localhost:8000
```

On Windows, use `py -m http.server 8000` if `python3` is not available.
Do **not** open pages via `file://`. Component loading uses `fetch()` and requires HTTP.

### Prepare a production static build

```bash
node scripts/build-static.mjs
```

The script writes `dist/` and refuses to overwrite an existing output. It disables mock mode, excludes mock adapters/data, and accepts public build settings from environment variables. It does not bundle/minify the MPA and does not deploy or certify a backend. Review [Deployment](./docs/DEPLOYMENT.md), [Environment configuration](./docs/ENVIRONMENT.md), and [Production readiness](./docs/PRODUCTION-READINESS.md) before publishing.

The frontend is not production-approved until backend, payment, storage, hosting security, monitoring, recovery, accessibility, and end-to-end gates are completed.

### Structure

```
index.html                  Public homepage  (website)
public/                     PUB-01 to PUB-20 shells (services, quote, track, about, contact, how-it-works, faq, privacy, terms)
auth/                       Access-denied, login, register, reset-password, forgot-password, verify-account
customer/                   CUS (index, disputes, loads, post-load, quotations, tracking, wallet, invoices, load-details, messages, settings)
operations/                 OPS  (overview, marketplace, load details, quotations, negotiations, messages, collaboration, dispatch, shipments, drivers, fleet, vehicle/driver details, maintenance, fuel, commissions, reports)
management/                MGT (audit-logs, disputes, loads, quotations, messages, shipments, commissions, pricing, settings, fleet, drivers, maintenance, fuel, finance, users)
driver/                     DRV — mobile-first screens, manifest, scoped service worker and offline fallback
components/public/          footer-root, footer, header-root, header
components/customer/        header, sidebar
components/operations/      header, sidebar
components/management/      header, sidebar
components/driver/          header, bottom-nav
components/shared/          drawer, empty-state, modal, skeleton
css/                        auth, reset, variables, typography, global, components, public, customer, operations, management, fleet, driver
js/auth                     access-denied, forgot-password, login, register, reset-password, shared, verify-account
js/core/                    config, api, auth, permissions, validation, notifications, errors, utils, mock-adapter validation
js/components/              breadcrumbs, drawer, dropdown, file-upload, loader, header, index, sidebar, modal, toast, table, pagination, loader-page, search, tabs
js/data/mock/               Simulated dataset (customers, drivers, index, invoices, loads, notifications, shipments, vehicles)
js/{public,customer,operations,management,driver}/  Page scripts (thin; import core)
js/ public/                 contact, faq, home, quote, track
js/ customer/               portal controller
js/ operations/             operations portal controller
js/ fleet/                  shared fleet and driver portal controller
js/ management/             dashboard
js/ driver/                 shared driver portal and IndexedDB offline action queue
docs/                       Architecture, API contract, tokens, components, auth, mock-data, design-tokens, foundation-checklist, public-website
assets/images               fleet-bike, fleet-bikes, fleet-flatbed, fleet-trailer, fleet-truck, goods-building, goods-electronics, goods-fmcg, goods-machinery, goods-textiles, hero-bike, hero-truck, hero-warehouse, service-dedicated, service-express, service-full, service-partload
design-system.html
README.md
```

### Key rules (from the approved documents)

- Company-owned fleet and drivers. Not a third-party carrier marketplace.
- Nigeria first, NGN default, multi-currency ISO 4217. Preserve original currency + FX snapshot.
- Every button has a defined action. No fake-functional buttons.
- Loading / empty / error / permission-denied states on every data page.
- Server-confirmed states for payments, assignments and delivery completion.
- No secrets or provider keys in frontend code. No tokens in localStorage.
- Backend enforces permissions, pricing, dispatch, POD and financial rules. Frontend never replaces it.
- Mock data is simulated and must never be presented as production data.

### Customer portal (Prompt 05)

The 11 customer routes are backed by `js/customer/portal.js` and the shared API adapter. The mock backend scopes customer loads, shipments, quotations, invoices, payments, messages, disputes, profiles and saved addresses to the signed-in customer or organisation. Business records are shared in browser localStorage across dashboard tabs; demo authentication remains tab-scoped so separate demo roles can exercise the same workflow.

The load wizard supports route, cargo/vehicle, pricing preference and attachments; it preserves entered values between steps. Load lists support search, status filtering, sorting and pagination. Quote decisions, message submission, support cases and settings are simulated in development. File uploads accept JPG, PNG or PDF up to 10 MB per file; mock mode validates these limits and retains metadata plus a resized browser-storage-scoped image preview, but not original file bytes. Saved addresses support one default per customer. Payment requests remain pending confirmation; no live payment, dispatch, delivery or GPS state is created.

### Mock history examples (Prompts 05–08)

The mock dashboards include varied sample cases so history views are not empty: pending/accepted/rejected quotations, active/delivered/cancelled shipment records, investigating/resolved support cases, pending/failed payment requests, completed/cancelled/active dispatches, private notes and handoffs, and maintenance/fuel/shift history. The driver demos include an active in-transit job and a separate dispatch-eligible driver account, plus delivered and cancelled job-history examples. These rows are clearly development data; no successful customer payment is seeded or claimed. The mock adapter merges newly added baseline examples into the shared browser store by record ID and persists explicit deletions as tombstones; production API data is unaffected.

### Operations and broker portal (Prompt 06)

The 13 Operations routes share `js/operations/portal.js` and role-guarded `/operations/*` API resources. The portal includes marketplace table/Kanban views, load workspaces, quotations and negotiations, customer-visible messages, separate private notes/task handoffs, dispatch, active shipments, driver/fleet availability, commissions and operational reports. Mock customer, Operations, Driver and Management workflows use one browser-shared business-record store and refresh active views every 10 seconds. Assignment checks are API-side and require a booked load with an accepted locked quote, an available vehicle with matching type/capacity, and an available driver with a valid licence. Notifications are queued/simulated only; no live GPS, real dispatch notice, or delivered shipment is fabricated. Internal notes and handoffs are stored separately from customer messages. At widths up to 1024px the sidebar becomes a hamburger-controlled drawer; dense tables scroll within their own wrappers.

### Fleet and driver management (Prompt 07)

Operations fleet pages and Management read views share `js/fleet/portal.js` and role-guarded `/fleet/*` APIs. Operations users manage vehicle and driver registration, updates, availability, searchable/sortable/paginated lists, details, documents, shift history and assignment history. Maintenance schedules, repairs, expenses and downtime are persisted; starting work blocks a vehicle from dispatch until maintenance is completed. Fuel transactions retain vehicle allocation and odometer history; readings cannot regress, and fuel-consumption estimates use only consecutive full-tank records. Vehicle or driver records with assignment history cannot be deleted, and completed maintenance records remain in the audit history. There is no separate Fleet Manager dashboard or demo account.

Dispatch eligibility is enforced by the mock API: vehicles need current manually verified insurance and roadworthiness documents, compatible type/capacity, an available state and no due/active maintenance restriction. Drivers need availability, an active shift, a current manually verified licence and medical certificate. Document uploads retain validated metadata only in mock mode; manual verification is not an external authority check. New assignments are persisted in the existing dispatch/shipment store so the shared dispatch module and asset histories remain aligned. Management pages are read-only for fleet records; Operations manages them. The interfaces are responsive and keep wide tables inside their own scroll containers.

The Management overview reads fleet totals, vehicle/driver availability, maintenance records and fuel transactions from Management-authorized fleet APIs. Management has edit, delete, approval and conversation-reply controls for shared loads, quotations, shipments, messages, invoices, payment requests, disputes and commissions. Payment approval never marks a payment settled; quotation approval locks terms, dispute approval records resolution, and commission approval does not imply payout. These demo mutations are role-checked by the mock adapter and appear in its simulated activity feed. Production still requires server-enforced permissions, validated transitions, concurrency protection and immutable audit history. User/role mutations, pricing controls, broker administration, system settings and reconciled financial reporting remain backend-dependent.

Customer, Operations and Management use the same chat-style conversation layout and shared inbox data. Each dashboard shows received messages above its own sent messages, with sent bubbles aligned right and a blue-indigo palette; outgoing/incoming alignment follows the active dashboard role. Their desktop sidebar navigation is grouped, starts at the top of the viewport, preserves its scroll position across navigation, and can collapse using the header control or a double-click on the sidebar section headings; mobile/tablet navigation opens as a drawer. Driver uses its mobile bottom navigation rather than a sidebar.

### Driver mobile application (Prompt 08)

The Driver portal is a touch-first MPA with Home, My Jobs, Job Details, Pickup, Transit, Delivery, Job History and Profile screens. Role-guarded `/driver/*` APIs scope every job to the signed-in driver's assigned records. My Jobs and Home show recent completed/cancelled outcomes alongside current assignments; Job History provides the full records. Driver actions support assignment response, pickup arrival and loading evidence, transit status, explicit one-time location sharing, delay/incident/contact reports, delivery arrival, and multipart POD submission. The UI marks a shipment delivered only when the API confirms POD validation. Development history includes distinct simulated delivered and cancelled outcomes.

The Driver app includes a web manifest, scoped service worker, static-resource caching, offline navigation fallback, connection status and an IndexedDB retry queue for unsent actions and photos. The service worker never caches authenticated API data. Queued actions keep a stable idempotency ID and remain visible until confirmed or discarded. Background GPS tracking is not used.
