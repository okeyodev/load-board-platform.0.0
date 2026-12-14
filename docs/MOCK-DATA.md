# Mock-Data Adapter

- Enabled by `CONFIG.useMock` in `js/core/config.js`. Flip to `false` in one place when backend is ready.
- `js/core/mock-adapter.js` routes by method+path and returns `{success,message,data,meta}` with pagination meta. Shared business records use localStorage so customer, Operations, Driver and Management demo accounts in separate tabs use one dataset; authentication remains tab-scoped.
- Customer and Operations changes are visible through 10-second polling on the active dashboard/workspace pages. Management gets read-only oversight of loads, quotations, shipments, customer conversations and a simulated cross-dashboard activity log.
- Management does not edit or delete customer/Operations records. The activity feed is development-only and is not an immutable or authoritative production audit log.
- Dataset: `js/data/mock/index.js` — loads, shipments, quotations, vehicles, drivers, invoices, notifications. Amounts in NGN. Simulated only.
- Mock must never claim a payment, assignment or delivery is confirmed. Estimates are labelled indicative.
- When backend lands, page scripts keep calling `api.*` — no page changes needed.
