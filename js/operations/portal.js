import { api } from "../core/api.js";
import {
  captureChatScrollPosition,
  chatUnreadBadge,
  orderChatMessages,
  restoreChatScrollPosition,
} from "../core/utils.js";
import { initAppPage } from "../components/loader-page.js";
import { updateUnreadMessageBadge } from "../components/sidebar.js";
import { logError } from "../core/errors.js";
import { subscribeToUpdates } from "../core/realtime.js";

const pages = {
  index: [
    "Operations Overview",
    "Loads, quotations, dispatch queue and active shipments.",
  ],
  marketplace: [
    "Load Marketplace",
    "Review, prioritize and negotiate customer loads.",
  ],
  "load-details": [
    "Load Details",
    "Review route, cargo, customer, pricing and requirements.",
  ],
  quotations: [
    "Quotation Management",
    "Prepare, submit and manage customer offers.",
  ],
  negotiations: [
    "Negotiations",
    "Coordinate customer offers, messages and internal work.",
  ],
  messages: [
    "Customer Messages",
    "Respond to customers without exposing internal notes.",
  ],
  collaboration: [
    "Internal Collaboration",
    "Private notes and task handoffs for the operations team.",
  ],
  dispatch: [
    "Dispatch Management",
    "Assign eligible vehicles and drivers to booked loads.",
  ],
  shipments: [
    "Active Shipments",
    "Coordinate active assignments and review shipment events.",
  ],
  drivers: ["Driver Management", "Review driver eligibility and availability."],
  fleet: [
    "Fleet Availability",
    "Review vehicle capacity, status and assignments.",
  ],
  maintenance: [
    "Maintenance",
    "Manage service schedules, repairs and vehicle downtime.",
  ],
  fuel: [
    "Fuel Management",
    "Record fuel purchases, odometer readings and consumption.",
  ],
  commissions: [
    "Commission Management",
    "Review commission records returned by the operations API.",
  ],
  reports: [
    "Performance Reports",
    "Operational counts and commission performance.",
  ],
};
const state = {
  page:
    location.pathname
      .split("/")
      .pop()
      .replace(/\.html$/, "") || "index",
  mode: "table",
  search: "",
  status: "",
  sortBy: "createdAt",
  sortDir: "desc",
  pageNumber: 1,
  pageSize: 8,
  loadId: new URLSearchParams(location.search).get("id") || "",
  conversationId:
    new URLSearchParams(location.search).get("conversation") || "",
  roles: [],
};
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const data = (response) => response?.data;
const rows = (response) =>
  Array.isArray(data(response)?.items) ? data(response).items : [];
const amount = (value, currency = "NGN") =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
const when = (value) => (value ? new Date(value).toLocaleString() : "—");
const statusClass = (status) =>
  [
    "booked",
    "accepted",
    "delivered",
    "available",
    "completed",
    "valid",
  ].includes(String(status).toLowerCase())
    ? "success"
    : [
          "submitted",
          "pending",
          "under_review",
          "negotiating",
          "on_trip",
          "in_progress",
          "assigned",
          "queued",
        ].includes(String(status).toLowerCase())
      ? "warning"
      : [
            "rejected",
            "cancelled",
            "countered",
            "under_maintenance",
            "off_duty",
            "out_of_service",
          ].includes(String(status).toLowerCase())
        ? "danger"
        : "neutral";
const badge = (status) =>
  `<span class="badge badge--${statusClass(status)}">${esc(String(status || "unknown").replaceAll("_", " "))}</span>`;
const link = (href, label, klass = "btn btn--secondary btn--sm") =>
  `<a class="${klass}" href="${href}">${esc(label)}</a>`;
const selectOptions = (items, value, label) =>
  items
    .map(
      (item) =>
        `<option value="${esc(item[value])}">${esc(label(item))}</option>`,
    )
    .join("");
function vehicleTypeCompatible(category, requirement) {
  if (
    !requirement ||
    ["any", "no preference"].includes(String(requirement).trim().toLowerCase())
  )
    return true;
  if (!category) return false;
  const actual = String(category).trim().toLowerCase(),
    required = String(requirement).trim().toLowerCase();
  return actual.includes(required) || required.includes(actual);
}
function hasCurrentDocument(record, type) {
  return (record.documents || []).some(
    (item) =>
      item.type === type &&
      item.status === "verified" &&
      Date.parse(`${String(item.expiryDate || "").slice(0, 10)}T23:59:59Z`) >
        Date.now(),
  );
}
function maintenanceDue(record) {
  return (
    record.status === "in_progress" ||
    (record.status === "scheduled" &&
      Date.parse(`${String(record.dueDate || "").slice(0, 10)}T23:59:59Z`) <=
        Date.now())
  );
}
const hasRole = (...roles) => state.roles.some((role) => roles.includes(role));
const canPrice = () => hasRole("operations", "broker", "super_admin");
const canDispatch = () => hasRole("operations", "dispatcher", "super_admin");
const canManageFleet = () => hasRole("operations", "super_admin");
const canViewLoads = () =>
  hasRole(
    "operations",
    "broker",
    "dispatcher",
    "customer_support",
    "super_admin",
  );
const canUpdateHandoff = () =>
  hasRole("operations", "broker", "dispatcher", "super_admin");
const rolePages = {
  operations: Object.keys(pages),
  broker: Object.keys(pages).filter(
    (page) => !["drivers", "fleet", "maintenance", "fuel"].includes(page),
  ),
  dispatcher: [
    "index",
    "marketplace",
    "load-details",
    "dispatch",
    "shipments",
    "drivers",
    "fleet",
    "messages",
    "collaboration",
  ],
  customer_support: [
    "index",
    "marketplace",
    "load-details",
    "shipments",
    "messages",
    "collaboration",
  ],
};
function canOpenPage(page) {
  return (
    hasRole("super_admin") ||
    state.roles.some((role) => (rolePages[role] || []).includes(page))
  );
}
function toast(message, error = false) {
  const element = document.querySelector("#op-feedback");
  if (!element) return;
  element.className = `op-feedback${error ? " op-feedback--error" : ""}`;
  element.textContent = message;
  element.hidden = false;
}
function pageData(response) {
  return data(response);
}
async function getLoads(params = {}) {
  return rows(
    await api.operations.listLoads({
      page: 1,
      pageSize: 100,
      sortBy: "createdAt",
      sortDir: "desc",
      ...params,
    }),
  );
}
function table(headers, body) {
  return `<div class="table-wrap op-table-wrap"><table class="data"><thead><tr>${headers.map((item) => `<th>${esc(item)}</th>`).join("")}</tr></thead><tbody>${body || `<tr><td colspan="${headers.length}" class="muted">No records found.</td></tr>`}</tbody></table></div>`;
}
function pagination(meta) {
  const page = Number(meta?.page || 1),
    total = Number(meta?.totalPages || 1),
    count = Number(meta?.total || 0);
  return `<div class="op-pagination"><span>${count} result${count === 1 ? "" : "s"} · page ${page} of ${Math.max(total, 1)}</span><div class="row"><button class="btn btn--secondary btn--sm" data-action="page-prev" ${page <= 1 ? "disabled" : ""}>Previous</button><button class="btn btn--secondary btn--sm" data-action="page-next" ${page >= total ? "disabled" : ""}>Next</button></div></div>`;
}
function loadLink(load, label = load.reference) {
  return link(`load-details.html?id=${encodeURIComponent(load.id)}`, label);
}
function loadRows(items) {
  return items
    .map(
      (load) =>
        `<tr><td>${loadLink(load)}</td><td>${esc(load.customerName || "—")}</td><td>${esc(load.origin)} → ${esc(load.destination)}</td><td>${esc(load.pickupDate || "—")}</td><td>${esc(load.cargo || "—")}</td><td>${badge(load.status)}</td><td>${canPrice() ? link(`negotiations.html?id=${encodeURIComponent(load.id)}`, "Open workspace") : loadLink(load, "Open load")}</td></tr>`,
    )
    .join("");
}
function quotationRows(items) {
  return items
    .map(
      (quote) =>
        `<tr><td>${esc(quote.id)}</td><td>${loadLink({ id: quote.loadId, reference: quote.loadReference })}</td><td>${amount(quote.amount, quote.currency)}</td><td>${esc(quote.vehicleType || "—")}</td><td>${esc(quote.etaDays || "—")} days</td><td>${badge(quote.status)}</td><td>${quote.status === "draft" ? `<button class="btn btn--primary btn--sm" data-action="submit-quote" data-id="${esc(quote.id)}">Submit</button>` : quote.status === "countered" ? `<form class="op-inline-form" data-form="quote-counter" data-id="${esc(quote.id)}"><input aria-label="Counter amount" name="amount" type="number" min="1" required placeholder="Counter amount"><button class="btn btn--primary btn--sm">Counter</button></form>` : quote.status === "accepted" ? link(`load-details.html?id=${encodeURIComponent(quote.loadId)}`, "Confirm booking") : "—"}</td></tr>`,
    )
    .join("");
}
function loadSelect(loads, selected = "") {
  return `<option value="">Choose load</option>${loads.map((item) => `<option value="${esc(item.id)}" ${item.id === selected ? "selected" : ""}>${esc(item.reference)} · ${esc(item.origin)} to ${esc(item.destination)}</option>`).join("")}`;
}
function statCard(label, value, note = "") {
  return `<article class="card op-stat"><span class="muted">${esc(label)}</span><strong>${esc(value)}</strong>${note ? `<small class="muted">${esc(note)}</small>` : ""}</article>`;
}
function detailGrid(load) {
  const details = [
    ["Customer", load.customerName],
    ["Route", `${load.origin} → ${load.destination}`],
    ["Pickup date", load.pickupDate],
    ["Cargo", load.cargo],
    ["Cargo type", load.cargoType],
    ["Weight", `${Number(load.weightKg || 0).toLocaleString()} kg`],
    ["Vehicle requirement", load.vehicleType],
    ["Pricing preference", load.pricingPreference],
    ["Currency", load.currency],
    ["Load status", load.status],
  ];
  return `<dl class="op-detail-grid">${details.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value || "—")}</dd></div>`).join("")}</dl>`;
}
function quoteForm(loads, selected) {
  const currency =
    loads.find((item) => item.id === selected)?.currency || "NGN";
  return `<form class="op-form-grid" data-form="create-quote"><label>Load<select name="loadId" required>${loadSelect(loads, selected)}</select></label><label>Amount<input name="amount" type="number" min="1" step="1" required></label><label>Currency<select name="currency"><option value="${esc(currency)}">${esc(currency)}</option>${currency !== "NGN" ? `<option value="NGN">NGN</option>` : ""}${currency !== "USD" ? `<option value="USD">USD</option>` : ""}</select></label><label>Vehicle type<input name="vehicleType" required placeholder="e.g. 10-ton box truck"></label><label>ETA (days)<input name="etaDays" type="number" min="1" step="1" required></label><label>Offer expiry<input name="expiry" type="date" min="${new Date().toISOString().slice(0, 10)}" value="${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}" required></label><div class="op-form-actions"><button class="btn btn--primary">Create draft</button></div></form>`;
}
function conversationMessages(items) {
  if (!items.length)
    return `<p class="muted">No customer-visible messages yet.</p>`;
  return orderChatMessages(items)
    .map(
      (item) =>
        `<article class="op-message chat-bubble ${item.senderType === "operations" ? "chat-bubble--outgoing" : ""}"><div class="chat-bubble__meta"><strong>${esc(item.senderName || item.senderType)}</strong><time>${when(item.createdAt)}</time></div><p>${esc(item.body || "")}</p>${item.offerId ? `<small>Quotation: ${esc(item.offerId)}</small>` : ""}</article>`,
    )
    .join("");
}
function messageForm(formName, id) {
  return `<form class="op-message-form chat-compose" data-form="${formName}" data-id="${esc(id)}"><label class="sr-only" for="message-body">Message customer</label><textarea id="message-body" name="body" rows="2" maxlength="2000" placeholder="Write a message..." required></textarea><button class="btn btn--primary">Send</button></form>`;
}
function internalForms(load) {
  return `<section class="op-private"><h3>Internal note</h3><form class="op-inline-form" data-form="internal-note" data-id="${esc(load.id)}"><label class="sr-only" for="note-${esc(load.id)}">Internal note</label><input id="note-${esc(load.id)}" name="body" maxlength="1500" required placeholder="Add a private note"><button class="btn btn--secondary btn--sm">Save note</button></form><h3>Task handoff</h3><form class="op-form-grid" data-form="handoff" data-id="${esc(load.id)}"><label>Task title<input name="title" maxlength="120" required></label><label>Assign to<input name="assignedTo" maxlength="120" placeholder="Team member or role"></label><label class="op-form-span">Details<textarea name="description" rows="2" maxlength="1000" required></textarea></label><div class="op-form-actions"><button class="btn btn--secondary">Create handoff</button></div></form></section>`;
}
async function renderOverview() {
  const canSeeDispatches = canPrice() || canDispatch() || canManageFleet();
  const [reportResponse, loadResponse, quoteResponse, dispatchResponse] =
    await Promise.all([
      api.operations.getReport(),
      canViewLoads()
        ? api.operations.listLoads({
            page: 1,
            pageSize: 6,
            sortBy: "createdAt",
            sortDir: "desc",
          })
        : Promise.resolve(null),
      canPrice()
        ? api.operations.listQuotations({
            page: 1,
            pageSize: 6,
            sortBy: "createdAt",
            sortDir: "desc",
          })
        : Promise.resolve(null),
      canSeeDispatches
        ? api.operations.listDispatches({
            page: 1,
            pageSize: 6,
            sortBy: "createdAt",
            sortDir: "desc",
          })
        : Promise.resolve(null),
    ]);
  const report = pageData(reportResponse) || {},
    loads = rows(loadResponse),
    quotes = rows(quoteResponse),
    dispatches = rows(dispatchResponse);
  const quoteStats = canPrice()
    ? statCard(
        "Accepted quotations",
        report.acceptedQuotations ?? 0,
        `${report.quotationCount ?? 0} quotations total`,
      )
    : "";
  const quoteSection = canPrice()
    ? `<section class="card op-section"><div class="op-section-head"><h2>Recent quotations</h2>${link("quotations.html", "Manage quotations")}</div>${table(["Quotation", "Load", "Offer", "Vehicle", "ETA", "Status", "Action"], quotationRows(quotes))}</section>`
    : "";
  const loadSection = canViewLoads()
    ? `<section class="card op-section"><div class="op-section-head"><div><h2>Recent loads</h2><p class="muted">Review open work and navigate directly to the load workspace.</p></div>${link("marketplace.html", "Open marketplace")}</div>${table(["Reference", "Customer", "Route", "Pickup", "Cargo", "Status", ""], loadRows(loads))}</section>`
    : "";
  const dispatchHistory = canSeeDispatches
    ? `<section class="card op-section"><div class="op-section-head"><div><h2>Recent assignment history</h2><p class="muted">Active, completed and cancelled assignments returned by the API.</p></div>${link("dispatch.html", "View dispatches")}</div>${table(["Shipment", "Load", "Driver", "Status", "Assigned"], dispatches.map((item) => `<tr><td>${esc(item.shipmentReference || item.id)}</td><td>${loadLink({ id: item.loadId, reference: item.loadReference })}</td><td>${esc(item.driverName || item.driverId || "—")}</td><td>${badge(item.status)}</td><td>${when(item.createdAt)}</td></tr>`).join(""))}</section>`
    : "";
  return `<section class="op-stats">${statCard("Open loads", report.openLoads ?? 0, "submitted, review or negotiation")}${statCard("Dispatch queue", report.dispatchQueue ?? 0, "booked loads awaiting assignment")}${statCard("Active shipments", report.activeShipments ?? 0, "excludes delivered and cancelled")}${quoteStats}</section>${loadSection}${quoteSection}${dispatchHistory}`;
}
async function renderMarketplace() {
  const response = await api.operations.listLoads({
    search: state.search,
    status: state.status,
    sortBy: state.sortBy,
    sortDir: state.sortDir,
    page: state.pageNumber,
    pageSize: state.pageSize,
  });
  const items = rows(response),
    meta = data(response) || {};
  const controls = `<form class="op-filter-bar" data-form="filter-loads"><label>Search loads<input name="search" value="${esc(state.search)}" placeholder="Reference, customer, route or cargo"></label><label>Status<select name="status"><option value="">All statuses</option>${["submitted", "under_review", "negotiating", "booked"].map((value) => `<option value="${value}" ${state.status === value ? "selected" : ""}>${value.replaceAll("_", " ")}</option>`).join("")}</select></label><label>Sort by<select name="sortBy">${["createdAt", "pickupDate", "status", "reference"].map((value) => `<option value="${value}" ${state.sortBy === value ? "selected" : ""}>${value}</option>`).join("")}</select></label><label>Direction<select name="sortDir"><option value="desc" ${state.sortDir === "desc" ? "selected" : ""}>Newest first</option><option value="asc" ${state.sortDir === "asc" ? "selected" : ""}>Oldest first</option></select></label><button class="btn btn--primary">Apply filters</button></form><div class="op-view-toggle"><button class="btn ${state.mode === "table" ? "btn--primary" : "btn--secondary"} btn--sm" data-action="view-table">Table view</button><button class="btn ${state.mode === "kanban" ? "btn--primary" : "btn--secondary"} btn--sm" data-action="view-kanban">Kanban view</button></div>`;
  const tableView = table(
    ["Reference", "Customer", "Route", "Pickup", "Cargo", "Status", "Actions"],
    loadRows(items),
  );
  const columns = ["submitted", "under_review", "negotiating", "booked"]
    .map(
      (status) =>
        `<section class="kanban__col"><h2>${esc(status.replaceAll("_", " "))}<span>${items.filter((item) => item.status === status).length}</span></h2>${
          items
            .filter((item) => item.status === status)
            .map(
              (item) =>
                `<article class="op-load-card"><strong>${loadLink(item)}</strong><p>${esc(item.customerName || "")}</p><p>${esc(item.origin)} → ${esc(item.destination)}</p><small>${esc(item.cargo || "")}</small>${canPrice() ? link(`negotiations.html?id=${encodeURIComponent(item.id)}`, "Open negotiation") : loadLink(item, "Open load")}</article>`,
            )
            .join("") || `<p class="muted">No loads</p>`
        }</section>`,
    )
    .join("");
  return `${controls}<section class="card op-section">${state.mode === "table" ? tableView : `<div class="kanban">${columns}</div>`}${pagination(meta)}</section>`;
}
async function renderLoadDetails() {
  const loads = await getLoads();
  const load =
    loads.find(
      (item) => item.id === state.loadId || item.reference === state.loadId,
    ) || loads[0];
  if (!load) return `<div class="notice">No loads are available.</div>`;
  state.loadId = load.id;
  const [quoteResponse, messageResponse, noteResponse, handoffResponse] =
    await Promise.all([
      canPrice()
        ? api.operations.listQuotations({ page: 1, pageSize: 100 })
        : Promise.resolve(null),
      api.operations.listLoadMessages(load.id, {
        page: 1,
        pageSize: 50,
        sortBy: "createdAt",
        sortDir: "asc",
      }),
      api.operations.listLoadNotes(load.id, { page: 1, pageSize: 50 }),
      api.operations.listLoadHandoffs(load.id, { page: 1, pageSize: 50 }),
    ]);
  const quotes = rows(quoteResponse).filter((item) => item.loadId === load.id),
    messages = rows(messageResponse),
    notes = rows(noteResponse),
    tasks = rows(handoffResponse);
  const canReview = canPrice() && load.status === "submitted";
  const canConfirm = quotes.some(
    (item) => item.status === "accepted" && item.termsLocked,
  );
  const quoteable = ["submitted", "under_review", "negotiating"].includes(
    load.status,
  );
  const quotationPanel = canPrice()
    ? `<article class="card"><h2>Quotations</h2>${quotes.length ? table(["ID", "Amount", "Vehicle", "ETA", "Status"], quotes.map((item) => `<tr><td>${esc(item.id)}</td><td>${amount(item.amount, item.currency)}</td><td>${esc(item.vehicleType)}</td><td>${esc(item.etaDays)} days</td><td>${badge(item.status)}</td></tr>`).join("")) : `<p class="muted">No quotations for this load.</p>`}${quoteable ? `<h3>Create quotation</h3>${quoteForm([load], load.id)}` : ""}</article>`
    : "";
  return `<div class="op-detail-actions">${canReview ? `<button class="btn btn--secondary" data-action="review-load" data-id="${esc(load.id)}">Start review</button>` : ""}${canConfirm && load.status !== "booked" ? `<button class="btn btn--primary" data-action="confirm-booking" data-id="${esc(load.id)}">Confirm booking</button>` : ""}${canPrice() ? link(`negotiations.html?id=${encodeURIComponent(load.id)}`, "Open negotiation") : ""}</div><section class="card op-section"><div class="op-section-head"><div><h2>${esc(load.reference)}</h2><p>${badge(load.status)} · ${esc(load.customerName || "")}</p></div></div>${detailGrid(load)}</section><section class="grid-2 op-detail-columns">${quotationPanel}<article class="card"><h2>Customer conversation</h2><div class="op-message-list">${conversationMessages(messages)}</div>${messageForm("send-load-message", load.id)}<h2 class="op-private-heading">Internal collaboration</h2>${internalForms(load)}<div class="op-private-list"><h3>Recent internal notes</h3>${
    notes
      .slice()
      .reverse()
      .map(
        (item) =>
          `<p><strong>${esc(item.authorName || "Operations")}</strong> · ${esc(item.body)} <small>${when(item.createdAt)}</small></p>`,
      )
      .join("") || `<p class="muted">No private notes.</p>`
  }<h3>Handoffs</h3>${tasks.map((item) => `<p>${esc(item.title)} ${badge(item.status)} <small>${esc(item.assignedTo || "Unassigned")}</small></p>`).join("") || `<p class="muted">No handoffs.</p>`}</div></article></section>`;
}
async function renderQuotations() {
  const [quoteResponse, loadList] = await Promise.all([
    api.operations.listQuotations({
      page: state.pageNumber,
      pageSize: state.pageSize,
      search: state.search,
      status: state.status,
      sortBy: "createdAt",
      sortDir: "desc",
    }),
    getLoads(),
  ]);
  const eligible = loadList.filter((item) =>
    ["submitted", "under_review", "negotiating"].includes(item.status),
  );
  return `<section class="card op-section"><h2>Prepare quotation</h2>${eligible.length ? quoteForm(eligible, state.loadId) : `<p class="muted">No open loads are eligible for a new quotation.</p>`}</section><section class="card op-section"><div class="op-section-head"><h2>Quotation queue</h2><form class="op-inline-form" data-form="quote-filter"><input name="search" value="${esc(state.search)}" placeholder="Search quotations"><select name="status"><option value="">All statuses</option>${["draft", "pending", "countered", "accepted", "rejected", "expired"].map((value) => `<option value="${value}" ${state.status === value ? "selected" : ""}>${value}</option>`).join("")}</select><button class="btn btn--secondary btn--sm">Filter</button></form></div>${table(["Quotation", "Load", "Offer", "Vehicle", "ETA", "Status", "Actions"], quotationRows(rows(quoteResponse)))}${pagination(data(quoteResponse))}</section>`;
}
async function renderNegotiations() {
  const loads = await getLoads();
  const load =
    loads.find(
      (item) => item.id === state.loadId || item.reference === state.loadId,
    ) || loads[0];
  if (!load)
    return `<div class="notice">No loads are available for negotiation.</div>`;
  state.loadId = load.id;
  const [messagesResponse, notesResponse, handoffResponse, quoteResponse] =
    await Promise.all([
      api.operations.listLoadMessages(load.id, {
        page: 1,
        pageSize: 50,
        sortBy: "createdAt",
        sortDir: "asc",
      }),
      api.operations.listLoadNotes(load.id, { page: 1, pageSize: 30 }),
      api.operations.listLoadHandoffs(load.id, { page: 1, pageSize: 30 }),
      api.operations.listQuotations({ page: 1, pageSize: 100 }),
    ]);
  const messages = rows(messagesResponse),
    notes = rows(notesResponse),
    tasks = rows(handoffResponse),
    quotes = rows(quoteResponse).filter((item) => item.loadId === load.id);
  const offerHistory = quotes.length
    ? quotes
        .map(
          (item) =>
            `<article class="op-offer"><div class="row"><strong>${esc(item.id)} · ${amount(item.amount, item.currency)}</strong>${badge(item.status)}</div><p>${esc(item.vehicleType)} · ${esc(item.etaDays)} days</p>${(item.revisions || []).map((revision) => `<small>${esc(revision.action)} · ${amount(revision.amount, item.currency)} · ${when(revision.at)}</small>`).join("<br>")}${item.status === "countered" ? `<form class="op-inline-form" data-form="quote-counter" data-id="${esc(item.id)}"><input aria-label="Counter amount" name="amount" type="number" min="1" required placeholder="Counter amount"><button class="btn btn--primary btn--sm">Send counter</button></form>` : item.status === "draft" ? `<button class="btn btn--primary btn--sm" data-action="submit-quote" data-id="${esc(item.id)}">Submit offer</button>` : ""}</article>`,
        )
        .join("")
    : `<p class="muted">No offers yet.</p>`;
  const quoteable = ["submitted", "under_review", "negotiating"].includes(
    load.status,
  );
  return `<div class="op-negotiation"><section class="card op-negotiation-left"><label class="op-load-picker">Load<select data-change="select-load">${loadSelect(loads, load.id)}</select></label><h2>${esc(load.reference)}</h2>${badge(load.status)}${detailGrid(load)}<h3>Pricing</h3><p>${esc(load.pricingPreference || "—")} · ${esc(load.currency || "NGN")}</p></section><section class="card op-negotiation-right"><h2>Customer conversation</h2><div class="op-message-list">${conversationMessages(messages)}</div>${messageForm("send-load-message", load.id)}<h2 class="op-private-heading">Offer history and counter-offers</h2>${offerHistory}${quoteable ? quoteForm([load], load.id) : ""}${internalForms(load)}<div class="op-private-list"><h3>Private activity</h3>${notes.map((item) => `<p><strong>${esc(item.authorName)}</strong>: ${esc(item.body)} <small>${when(item.createdAt)}</small></p>`).join("") || `<p class="muted">No private notes.</p>`}${tasks.map((item) => `<p><strong>${esc(item.title)}</strong> · ${esc(item.status)} · ${esc(item.assignedTo || "Unassigned")}</p>`).join("")}</div></section></div>`;
}
async function renderMessages() {
  const conversations = rows(
    await api.operations.listConversations({
      page: 1,
      pageSize: 100,
      sortBy: "updatedAt",
      sortDir: "desc",
    }),
  );
  updateUnreadMessageBadge(conversations);
  const selected =
    conversations.find((item) => item.id === state.conversationId) ||
    conversations[0];
  if (!selected)
    return `<section class="card"><h2>No customer conversations</h2><p class="muted">A conversation appears when a load message is sent or received.</p></section>`;
  state.conversationId = selected.id;
  const messages = rows(
    await api.operations.listMessages(selected.id, {
      page: 1,
      pageSize: 100,
      sortBy: "createdAt",
      sortDir: "asc",
    }),
  );
  if (Number(selected.unreadCount) > 0) {
    await api.operations.markConversationRead(selected.id);
    selected.unreadCount = 0;
  }
  updateUnreadMessageBadge(conversations);
  return `<div class="op-messages-layout chat-workspace"><nav class="card op-conversation-list chat-sidebar" aria-label="Customer conversations"><div class="chat-sidebar__head"><h2>Conversations</h2></div>${conversations.map((item) => `<a class="op-conversation-link chat-list-item ${item.id === selected.id ? "active is-active" : ""}" href="messages.html?conversation=${encodeURIComponent(item.id)}"><span class="chat-avatar">${esc((item.customerName || "C").trim().charAt(0).toUpperCase())}</span><span class="chat-list-item__copy"><strong>${esc(item.customerName || "Customer")}</strong><span>${esc(item.loadReference || item.subject || "Conversation")}</span><small>${when(item.updatedAt)}</small></span>${chatUnreadBadge(item.unreadCount)}</a>`).join("")}</nav><section class="card op-conversation chat-thread"><header class="chat-thread__head"><div class="chat-avatar">${esc((selected.customerName || "C").trim().charAt(0).toUpperCase())}</div><div><h2>${esc(selected.customerName || "Customer")}</h2><p>${esc(selected.loadReference || selected.subject || "Conversation")}</p></div><a class="btn btn--secondary btn--sm" href="load-details.html?id=${encodeURIComponent(selected.loadId || "")}">Open load</a></header><div class="op-message-list chat-message-stream">${conversationMessages(messages)}</div>${messageForm("send-conversation-message", selected.id)}</section></div>`;
}
async function renderCollaboration() {
  const [loads, notesResponse, handoffsResponse] = await Promise.all([
    getLoads(),
    api.operations.listInternalNotes({
      page: 1,
      pageSize: 100,
      sortBy: "createdAt",
      sortDir: "desc",
    }),
    api.operations.listHandoffs({
      page: 1,
      pageSize: 100,
      sortBy: "createdAt",
      sortDir: "desc",
    }),
  ]);
  const notes = rows(notesResponse),
    tasks = rows(handoffsResponse),
    current = loads.find((item) => item.id === state.loadId) || loads[0];
  return `<section class="card op-section"><h2>Add private note or handoff</h2>${current ? `<label class="op-load-picker">Related load<select data-change="select-load">${loadSelect(loads, current.id)}</select></label>${internalForms(current)}` : `<p class="muted">No loads available.</p>`}</section><section class="grid-2 op-section"><article class="card"><h2>Internal notes</h2>${notes.map((item) => `<article class="op-private-card"><strong>${esc(item.loadReference)}</strong><p>${esc(item.body)}</p><small>${esc(item.authorName)} · ${when(item.createdAt)}</small></article>`).join("") || `<p class="muted">No internal notes yet.</p>`}</article><article class="card"><h2>Task handoffs</h2>${tasks.map((item) => `<article class="op-private-card"><strong>${esc(item.title)}</strong> ${badge(item.status)}<p>${esc(item.description)}</p><small>${esc(item.loadReference)} · ${esc(item.assignedTo || "Unassigned")}</small>${canUpdateHandoff() ? `<form class="op-inline-form" data-form="handoff-status" data-id="${esc(item.id)}"><select name="status"><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select><button class="btn btn--secondary btn--sm">Update</button></form>` : ""}</article>`).join("") || `<p class="muted">No handoffs yet.</p>`}</article></section>`;
}
async function renderDispatch() {
  const [
    queueResponse,
    dispatchResponse,
    vehiclesResponse,
    driversResponse,
    maintenanceResponse,
  ] = await Promise.all([
    api.operations.listDispatchQueue({ page: 1, pageSize: 100 }),
    api.operations.listDispatches({ page: 1, pageSize: 100 }),
    canDispatch()
      ? api.operations.listVehicles({ page: 1, pageSize: 100 })
      : Promise.resolve(null),
    canDispatch()
      ? api.operations.listDrivers({ page: 1, pageSize: 100 })
      : Promise.resolve(null),
    canDispatch()
      ? api.fleet.listMaintenance({ page: 1, pageSize: 100 })
      : Promise.resolve(null),
  ]);
  const queue = rows(queueResponse),
    vehicles = rows(vehiclesResponse),
    drivers = rows(driversResponse),
    dispatches = rows(dispatchResponse),
    maintenance = rows(maintenanceResponse);
  const maintenanceVehicles = new Set(
    maintenance.filter(maintenanceDue).map((item) => item.vehicleId),
  );
  const dispatchCards = queue
    .map((load) => {
      const requiredType = load.dispatchVehicleType || load.vehicleType;
      const viableVehicles = vehicles.filter(
        (item) =>
          item.status === "available" &&
          !maintenanceVehicles.has(item.id) &&
          hasCurrentDocument(item, "insurance") &&
          hasCurrentDocument(item, "roadworthiness") &&
          Number(item.capacityKg) >= Number(load.weightKg || 0) &&
          vehicleTypeCompatible(item.category, requiredType),
      );
      const viableDrivers = drivers.filter(
        (item) =>
          item.availability === "available" &&
          item.shiftStatus === "on_shift" &&
          item.licenceStatus === "valid" &&
          Date.parse(
            `${String(item.licenceExpiry || "").slice(0, 10)}T23:59:59Z`,
          ) > Date.now() &&
          hasCurrentDocument(item, "drivers_licence") &&
          hasCurrentDocument(item, "medical_certificate"),
      );
      return `<article class="op-dispatch-card"><div><strong>${loadLink(load)}</strong><p>${esc(load.origin)} → ${esc(load.destination)} · ${Number(load.weightKg || 0).toLocaleString()} kg</p><p>${esc(load.customerName || "")} · ${esc(requiredType || "Any eligible vehicle")}</p></div><form class="op-dispatch-form" data-form="dispatch-assignment" data-id="${esc(load.id)}"><label>Vehicle<select name="vehicleId" required><option value="">Select eligible vehicle</option>${selectOptions(viableVehicles, "id", (item) => `${item.plate} · ${item.category} · ${Number(item.capacityKg).toLocaleString()} kg`)}</select></label><label>Driver<select name="driverId" required><option value="">Select eligible driver</option>${selectOptions(viableDrivers, "id", (item) => `${item.fullName} · ${item.employeeRef}`)}</select></label>${!viableVehicles.length ? `<p class="muted">No vehicle meets the required compliance, maintenance, type and capacity checks.</p>` : ""}${!viableDrivers.length ? `<p class="muted">No driver meets the licence, medical, shift and availability checks.</p>` : ""}<button class="btn btn--primary" ${!viableVehicles.length || !viableDrivers.length ? "disabled" : ""}>Confirm assignment</button></form></article>`;
    })
    .join("");
  const queueContent = canDispatch()
    ? dispatchCards ||
      `<p class="muted">No booked loads are awaiting dispatch.</p>`
    : queue
        .map(
          (load) =>
            `<article class="op-dispatch-card"><div><strong>${loadLink(load)}</strong><p>${esc(load.origin)} → ${esc(load.destination)} · ${Number(load.weightKg || 0).toLocaleString()} kg</p><p>${esc(load.customerName || "")} · ${esc(load.vehicleType || "")}</p></div></article>`,
        )
        .join("") ||
      `<p class="muted">No booked loads are awaiting dispatch.</p>`;
  return `<section class="notice"><strong>Dispatch rules are validated by the API.</strong> Loads require accepted locked terms; vehicles need current verified insurance and roadworthiness, compatible type/capacity and no due or active maintenance; drivers need availability, an active shift, a current verified licence and medical certificate. Customer notifications are queued in mock mode, not sent.</section><section class="card op-section"><h2>Ready to dispatch (${queue.length})</h2>${queueContent}</section><section class="card op-section"><h2>Recent assignments</h2>${table(["Assignment", "Load", "Vehicle", "Driver", "Status", "Notification"], dispatches.map((item) => `<tr><td>${esc(item.shipmentReference || item.id)}</td><td>${loadLink({ id: item.loadId, reference: item.loadReference })}</td><td>${esc(item.vehicleName || item.vehicleId)}</td><td>${esc(item.driverName || item.driverId)}</td><td>${badge(item.status)}</td><td>${badge(item.notificationStatus)}</td></tr>`).join(""))}</section>`;
}
async function renderShipments(response = null) {
  response =
    response ||
    (await api.operations.listShipments({
      page: state.pageNumber,
      pageSize: state.pageSize,
      sortBy: "createdAt",
      sortDir: "desc",
    }));
  const shipments = rows(response);
  const body = shipments
    .map(
      (item) =>
        `<tr><td>${esc(item.reference || item.id)}</td><td>${loadLink({ id: item.loadId, reference: item.loadReference })}</td><td>${esc(item.origin)} → ${esc(item.destination)}</td><td>${esc(item.driverName || item.driverId || "—")}</td><td>${esc(item.vehicleName || item.vehicleId || "—")}</td><td>${badge(item.status)}</td><td>${when(item.assignedAt || item.createdAt)}</td></tr>`,
    )
    .join("");
  return `<section class="notice"><strong>Map integration placeholder.</strong> No live location or tracking event is fabricated. Events below are only those returned by the API.</section><section class="card op-section"><h2>Active shipment map</h2><div class="op-map-placeholder" aria-label="Map integration placeholder">Map integration will display authorized shipment coordinates when available.</div></section><section class="card op-section"><h2>Active shipments</h2>${table(["Shipment", "Load", "Route", "Driver", "Vehicle", "Status", "Assigned"], body)}${pagination(data(response))}</section><section class="grid-3 op-section">${shipments.map((item) => `<article class="card"><h3>${esc(item.reference || item.id)}</h3>${badge(item.status)}<p>${esc(item.origin)} → ${esc(item.destination)}</p>${(item.timeline || []).map((event) => `<p class="op-timeline-event"><strong>${esc(event.label || event.status)}</strong><small>${when(event.at)}</small></p>`).join("") || `<p class="muted">No shipment events returned.</p>`}</article>`).join("")}</section>`;
}
async function renderDrivers() {
  const items = rows(
    await api.operations.listDrivers({
      page: 1,
      pageSize: 100,
      search: state.search,
    }),
  );
  const body = items
    .map(
      (item) =>
        `<tr><td>${esc(item.employeeRef || item.id)}</td><td>${esc(item.fullName || item.name || "—")}</td><td>${badge(item.licenceStatus)}</td><td>${badge(item.availability)}</td><td>${esc(item.currentAssignment || "—")}</td><td>${canManageFleet() && item.availability !== "on_trip" && (!item.currentAssignment || item.currentAssignment === "—") ? `<form class="op-inline-form" data-form="driver-status" data-id="${esc(item.id)}"><select name="availability"><option value="available" ${item.availability === "available" ? "selected" : ""}>Available</option><option value="off_duty" ${item.availability === "off_duty" ? "selected" : ""}>Off duty</option></select><button class="btn btn--secondary btn--sm">Update</button></form>` : item.availability === "on_trip" ? "Assigned — status locked" : "View only"}</td></tr>`,
    )
    .join("");
  return `<form class="op-filter-bar op-filter-bar--compact" data-form="driver-filter"><label>Search drivers<input name="search" value="${esc(state.search)}" placeholder="Name or employee ID"></label><button class="btn btn--secondary">Search</button></form><section class="card op-section">${table(["Employee ID", "Driver", "Licence", "Availability", "Current assignment", "Actions"], body)}</section>`;
}
async function renderFleet() {
  const items = rows(
    await api.operations.listVehicles({
      page: 1,
      pageSize: 100,
      search: state.search,
    }),
  );
  const body = items
    .map(
      (item) =>
        `<tr><td>${esc(item.plate || item.id)}</td><td>${esc(item.category || "—")}</td><td>${Number(item.capacityKg || 0).toLocaleString()} kg</td><td>${esc(item.location || "—")}</td><td>${badge(item.status)}</td><td>${esc(item.currentAssignment || "—")}</td><td>${canManageFleet() && item.status !== "on_trip" && (!item.currentAssignment || item.currentAssignment === "—") ? `<form class="op-inline-form" data-form="vehicle-status" data-id="${esc(item.id)}"><select name="status"><option value="available" ${item.status === "available" ? "selected" : ""}>Available</option><option value="under_maintenance" ${item.status === "under_maintenance" ? "selected" : ""}>Maintenance</option><option value="out_of_service" ${item.status === "out_of_service" ? "selected" : ""}>Out of service</option></select><button class="btn btn--secondary btn--sm">Update</button></form>` : item.status === "on_trip" ? "Assigned — status locked" : "View only"}</td></tr>`,
    )
    .join("");
  return `<form class="op-filter-bar op-filter-bar--compact" data-form="fleet-filter"><label>Search fleet<input name="search" value="${esc(state.search)}" placeholder="Plate or vehicle type"></label><button class="btn btn--secondary">Search</button></form><section class="card op-section">${table(["Vehicle", "Type", "Capacity", "Location", "Status", "Current assignment", "Actions"], body)}</section>`;
}
async function renderCommissions() {
  const response = await api.operations.listCommissions({
    page: state.pageNumber,
    pageSize: state.pageSize,
    search: state.search,
    status: state.status,
    sortBy: "createdAt",
    sortDir: "desc",
  });
  const items = rows(response);
  const total = items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const body = items
    .map(
      (item) =>
        `<tr><td>${esc(item.reference || item.id)}</td><td>${esc(item.brokerName || item.brokerId || "—")}</td><td>${esc(item.loadId || "—")}</td><td>${esc(item.shipmentId || "—")}</td><td>${amount(item.baseAmount, item.currency)}</td><td>${esc(item.rate || 0)}%</td><td>${amount(item.amount, item.currency)}</td><td>${badge(item.status)}</td><td>${when(item.createdAt)}</td></tr>`,
    )
    .join("");
  return `<section class="op-stats">${statCard("Commission records", data(response)?.total ?? items.length, "Current filtered page")}${statCard("Page total", amount(total, items[0]?.currency || "NGN"), "Based on returned records")}</section><section class="card op-section"><form class="op-filter-bar op-filter-bar--compact" data-form="commission-filter"><label>Search<input name="search" value="${esc(state.search)}" placeholder="Broker, load or commission"></label><label>Status<select name="status"><option value="">All statuses</option>${["pending", "approved", "paid"].map((value) => `<option value="${value}" ${state.status === value ? "selected" : ""}>${value}</option>`).join("")}</select></label><button class="btn btn--secondary">Filter</button></form>${table(["Reference", "Broker", "Load", "Shipment", "Base amount", "Rate", "Commission", "Status", "Created"], body)}${pagination(data(response))}</section>`;
}
async function renderReports() {
  const report = pageData(await api.operations.getReport()) || {};
  const commission = rows(
    await api.operations.listCommissions({
      page: 1,
      pageSize: 8,
      sortBy: "createdAt",
      sortDir: "desc",
    }),
  );
  return `<section class="op-stats">${statCard("Loads", report.loads ?? 0, "Total loads")}${statCard("Open loads", report.openLoads ?? 0, "Submitted, review and negotiation")}${statCard("Awaiting dispatch", report.dispatchQueue ?? 0, "Booked, not yet assigned")}${statCard("Active shipments", report.activeShipments ?? 0, "No live location is inferred")}${statCard("Quotation conversion", `${report.quotationCount ? Math.round((report.acceptedQuotations / report.quotationCount) * 100) : 0}%`, `${report.acceptedQuotations ?? 0} accepted of ${report.quotationCount ?? 0}`)}${statCard("Pending commission", amount(report.commissionPending, report.commissionCurrency || "NGN"), "Returned from commission records")}</section><section class="card op-section"><div class="op-section-head"><div><h2>Commission activity</h2><p class="muted">Snapshot generated ${when(report.generatedAt)}.</p></div>${link("commissions.html", "View commissions")}</div>${table(["Reference", "Broker", "Load", "Shipment", "Commission", "Status"], commission.map((item) => `<tr><td>${esc(item.reference || item.id)}</td><td>${esc(item.brokerName || item.brokerId)}</td><td>${esc(item.loadId || "—")}</td><td>${esc(item.shipmentId || "—")}</td><td>${amount(item.amount, item.currency)}</td><td>${badge(item.status)}</td></tr>`).join(""))}</section>`;
}
function snapshotFormValues(container) {
  const controls = [...container.querySelectorAll("input,textarea,select")];
  const values = controls.map((element, index) => ({
    name: element.name,
    index,
    value: element.value,
    checked: element.checked,
    type: element.type,
  }));
  values.activeIndex = controls.indexOf(document.activeElement);
  if (values.activeIndex >= 0) {
    const active = controls[values.activeIndex];
    if (typeof active.selectionStart === "number")
      values.selection = [active.selectionStart, active.selectionEnd];
  }
  return values;
}
function restoreFormValues(container, values) {
  const controls = [...container.querySelectorAll("input,textarea,select")];
  for (const saved of values) {
    const element = controls[saved.index];
    if (!element || element.name !== saved.name || element.type === "file")
      continue;
    if (element.type === "checkbox" || element.type === "radio")
      element.checked = saved.checked;
    else if (
      element.tagName !== "SELECT" ||
      Array.from(element.options).some((option) => option.value === saved.value)
    )
      element.value = saved.value;
  }
  const active = controls[values.activeIndex];
  if (active) {
    active.focus({ preventScroll: true });
    if (values.selection && typeof active.setSelectionRange === "function")
      active.setSelectionRange(values.selection[0], values.selection[1]);
  }
}
async function render(preserveForm = false) {
  const content = document.querySelector("#op-content");
  const savedValues = preserveForm ? snapshotFormValues(content) : [];
  const chatScrollPosition =
    preserveForm && state.page === "messages"
      ? captureChatScrollPosition(content)
      : null;
  try {
    const renderers = {
      index: renderOverview,
      marketplace: renderMarketplace,
      "load-details": renderLoadDetails,
      quotations: renderQuotations,
      negotiations: renderNegotiations,
      messages: renderMessages,
      collaboration: renderCollaboration,
      dispatch: renderDispatch,
      shipments: renderShipments,
      drivers: renderDrivers,
      fleet: renderFleet,
      commissions: renderCommissions,
      reports: renderReports,
    };
    const renderer = renderers[state.page] || renderOverview;
    content.innerHTML = await renderer();
    if (preserveForm) restoreFormValues(content, savedValues);
    if (state.page === "messages")
      restoreChatScrollPosition(content, chatScrollPosition);
  } catch (error) {
    content.innerHTML = `<div class="notice op-error"><strong>Could not load this Operations view.</strong><p>${esc(error?.message || "Request failed.")}</p><button class="btn btn--secondary" data-action="refresh">Try again</button></div>`;
  }
}
function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}
async function handleSubmit(form) {
  const name = form.dataset.form,
    values = formValues(form),
    id = form.dataset.id;
  try {
    if (
      name === "filter-loads" ||
      name === "quote-filter" ||
      name === "commission-filter" ||
      name === "driver-filter" ||
      name === "fleet-filter"
    ) {
      state.search = String(values.search || "").trim();
      state.status = String(values.status || "");
      state.pageNumber = 1;
      if (values.sortBy) state.sortBy = String(values.sortBy);
      if (values.sortDir) state.sortDir = String(values.sortDir);
      await render();
      return;
    }
    if (name === "create-quote") {
      const created = data(await api.operations.createQuotation(values));
      toast(
        `Draft ${created.id} created. Submit it from the quotation queue when ready.`,
      );
    } else if (name === "quote-counter") {
      await api.operations.quotationAction(id, {
        action: "counter",
        amount: values.amount,
      });
      toast("Counter-offer sent to the customer.");
    } else if (name === "send-load-message") {
      await api.operations.sendLoadMessage(id, { body: values.body });
      toast("Customer message sent.");
    } else if (name === "send-conversation-message") {
      await api.operations.sendMessage(id, { body: values.body });
      toast("Customer message sent.");
    } else if (name === "internal-note") {
      await api.operations.addLoadNote(id, { body: values.body });
      toast("Private internal note saved.");
    } else if (name === "handoff") {
      await api.operations.createHandoff(id, values);
      toast("Internal task handoff created.");
    } else if (name === "handoff-status") {
      await api.operations.updateHandoff(id, { status: values.status });
      toast("Handoff status updated.");
    } else if (name === "dispatch-assignment") {
      const result = data(
        await api.operations.assignDispatch({
          loadId: id,
          vehicleId: values.vehicleId,
          driverId: values.driverId,
        }),
      );
      toast(
        `Shipment ${result.shipment.reference} assigned. Customer notification status: ${result.notificationStatus}.`,
      );
    } else if (name === "driver-status") {
      await api.operations.updateDriver(id, {
        availability: values.availability,
      });
      toast("Driver availability updated.");
    } else if (name === "vehicle-status") {
      await api.operations.updateVehicle(id, { status: values.status });
      toast("Vehicle status updated.");
    } else return;
    await render();
  } catch (error) {
    toast(error?.message || "The request failed.", true);
  }
}
function operationsLivePoll() {
  const requests = [];
  const add = (promise) => requests.push(promise);
  const loads = () =>
    api.operations.listLoads({
      page: 1,
      pageSize: 100,
      sortBy: "createdAt",
      sortDir: "desc",
    });
  const quotations = () =>
    canPrice()
      ? api.operations.listQuotations({
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "desc",
        })
      : Promise.resolve(null);
  const conversations = () =>
    api.operations.listConversations({
      page: 1,
      pageSize: 100,
      sortBy: "updatedAt",
      sortDir: "desc",
    });
  if (state.page === "index") {
    add(loads());
    add(conversations());
    add(quotations());
    if (canDispatch())
      add(
        api.operations.listDispatches({
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "desc",
        }),
      );
    if (canPrice())
      add(
        api.operations.listCommissions({
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "desc",
        }),
      );
  } else if (state.page === "marketplace") add(loads());
  else if (state.page === "load-details" || state.page === "negotiations") {
    add(loads());
    add(
      api.operations.listLoadMessages(state.loadId, { page: 1, pageSize: 100 }),
    );
    add(api.operations.listLoadNotes(state.loadId, { page: 1, pageSize: 100 }));
    add(
      api.operations.listLoadHandoffs(state.loadId, { page: 1, pageSize: 100 }),
    );
    add(quotations());
  } else if (state.page === "quotations") {
    add(loads());
    add(quotations());
  } else if (state.page === "messages") {
    add(conversations());
    if (state.conversationId)
      add(
        api.operations.listMessages(state.conversationId, {
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "asc",
        }),
      );
  } else if (state.page === "collaboration") {
    add(loads());
    add(
      api.operations.listInternalNotes({
        page: 1,
        pageSize: 100,
        sortBy: "createdAt",
        sortDir: "desc",
      }),
    );
    add(
      api.operations.listHandoffs({
        page: 1,
        pageSize: 100,
        sortBy: "createdAt",
        sortDir: "desc",
      }),
    );
  } else if (state.page === "dispatch") {
    add(api.operations.listDispatchQueue({ page: 1, pageSize: 100 }));
    add(api.operations.listDispatches({ page: 1, pageSize: 100 }));
    if (canDispatch()) {
      add(api.operations.listVehicles({ page: 1, pageSize: 100 }));
      add(api.operations.listDrivers({ page: 1, pageSize: 100 }));
      add(api.fleet.listMaintenance({ page: 1, pageSize: 100 }));
    }
  } else if (state.page === "shipments")
    add(
      api.operations.listShipments({
        page: 1,
        pageSize: 100,
        sortBy: "createdAt",
        sortDir: "desc",
      }),
    );
  else if (state.page === "drivers")
    add(
      api.operations.listDrivers({
        page: 1,
        pageSize: 100,
        search: state.search,
      }),
    );
  else if (state.page === "fleet")
    add(
      api.operations.listVehicles({
        page: 1,
        pageSize: 100,
        search: state.search,
      }),
    );
  else if (state.page === "maintenance")
    add(
      api.fleet.listMaintenance({
        page: 1,
        pageSize: 100,
        search: state.search,
        status: state.status,
      }),
    );
  else if (state.page === "fuel")
    add(api.fleet.listFuel({ page: 1, pageSize: 100, search: state.search }));
  else if (state.page === "commissions")
    add(
      api.operations.listCommissions({
        page: 1,
        pageSize: 100,
        sortBy: "createdAt",
        sortDir: "desc",
      }),
    );
  else if (state.page === "reports") {
    add(loads());
    add(quotations());
    if (canDispatch())
      add(api.operations.listDispatches({ page: 1, pageSize: 100 }));
    if (canPrice())
      add(api.operations.listCommissions({ page: 1, pageSize: 100 }));
  }
  return Promise.all(requests);
}
export async function initOperationsPortal() {
  const user = await initAppPage({
    app: "operations",
    header: "../components/operations/header.txt",
    sidebar: "../components/operations/sidebar.html",
  });
  if (!user) return;
  state.roles = user.roles || [];
  if (!pages[state.page]) state.page = "index";
  document.querySelectorAll("#app-sidebar [data-nav]").forEach((anchor) => {
    const target = new URL(anchor.href, location.href).pathname
      .split("/")
      .pop()
      .replace(/\.html$/, "");
    anchor.hidden = !canOpenPage(target);
  });
  const main = document.querySelector("#main");
  if (!canOpenPage(state.page)) {
    main.innerHTML = `<div class="notice op-error"><strong>Access denied.</strong><p>Your role cannot open this Operations page.</p>${link("index.html", "Return to Operations overview")}</div>`;
    return;
  }
  main.innerHTML = `<div class="page-head"><div><nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a> / <span>Operations</span></nav><h1>${esc(pages[state.page][0])}</h1><p>${esc(pages[state.page][1])}</p></div><div class="op-page-actions">${state.page === "marketplace" ? link("load-details.html", "Open load details") : state.page === "quotations" ? link("marketplace.html", "Select a load") : state.page === "dispatch" && canDispatch() ? link("fleet.html", "Review fleet") : state.page === "index" && canViewLoads() ? link("marketplace.html", "Open marketplace") : ""}</div></div><div id="op-feedback" class="op-feedback" role="status" hidden></div><div id="op-content" aria-live="polite"></div>`;
  main.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action,
      id = button.dataset.id;
    try {
      if (action === "view-table" || action === "view-kanban") {
        state.mode = action === "view-kanban" ? "kanban" : "table";
        await render();
      } else if (action === "page-prev" || action === "page-next") {
        state.pageNumber = Math.max(
          1,
          state.pageNumber + (action === "page-next" ? 1 : -1),
        );
        await render();
      } else if (action === "refresh") await render();
      else if (action === "review-load") {
        await api.operations.reviewLoad(id);
        toast("Load moved to review.");
        await render();
      } else if (action === "confirm-booking") {
        await api.operations.confirmBooking(id);
        toast("Booking confirmed against the accepted quotation.");
        await render();
      } else if (action === "submit-quote") {
        await api.operations.quotationAction(id, { action: "submit" });
        toast("Quotation submitted to the customer.");
        await render();
      }
    } catch (error) {
      toast(error?.message || "The request failed.", true);
    }
  });
  main.addEventListener("submit", (event) => {
    const form = event.target.closest("form[data-form]");
    if (!form) return;
    event.preventDefault();
    handleSubmit(form);
  });
  main.addEventListener("change", (event) => {
    if (event.target.matches('[data-change="select-load"]')) {
      state.loadId = event.target.value;
      if (state.page === "collaboration") render();
      else
        location.href = `${state.page === "load-details" ? "load-details" : "negotiations"}.html?id=${encodeURIComponent(state.loadId)}`;
    }
  });
  await render();
  const stopRealtime = subscribeToUpdates({
    poll: operationsLivePoll,
    onUpdate: () => render(true),
    onError: (error) => logError(error, "Operations dashboard refresh"),
    intervalMs: 10000,
  });
  window.addEventListener("pagehide", stopRealtime, { once: true });
}
