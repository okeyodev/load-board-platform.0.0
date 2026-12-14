import { api } from "../core/api.js";
import {
  captureChatScrollPosition,
  chatUnreadBadge,
  orderChatMessages,
  restoreChatScrollPosition,
} from "../core/utils.js";
import { CONFIG } from "../core/config.js";
import { initAppPage } from "../components/loader-page.js";
import { updateUnreadMessageBadge } from "../components/sidebar.js";
import {
  PERMISSIONS,
  ROLES,
  permissionsForRoles,
} from "../core/permissions.js";
import { getCurrentUser } from "../core/auth.js";
import { subscribeToUpdates } from "../core/realtime.js";

const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const data = (response) => response?.data;
const items = (response) =>
  Array.isArray(data(response)?.items) ? data(response).items : [];
const currency = (value, code = "NGN") =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: code || "NGN",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
const route = location.pathname
  .split("/")
  .pop()
  .replace(/\.html$/, "");
let stopManagementRealtime = null;

const pages = {
  "fleet-overview": [
    "Fleet Overview",
    "Fleet readiness, availability and recent maintenance/fuel performance.",
  ],
  loads: [
    "Load Management",
    "Platform-wide search, workflow status and load records.",
  ],
  shipments: [
    "Shipment Monitoring",
    "Authorized shipment status, delivery milestones and exceptions.",
  ],
  finance: [
    "Financial Management",
    "Financial performance, costs, receivables and payables.",
  ],
  pricing: [
    "Pricing and Margins",
    "Pricing rules, margin thresholds, approvals and override history.",
  ],
  users: [
    "User Management",
    "Account administration, access status and role assignments.",
  ],
  "audit-logs": [
    "Audit Logs",
    "Searchable timeline of sensitive and administrative activity.",
  ],
  disputes: [
    "Dispute Centre",
    "Case queue, evidence, decisions and resolution history.",
  ],
  settings: [
    "System Settings",
    "Organization, branches, currencies, tax and notification configuration.",
  ],
  reports: [
    "Management Reports",
    "Fleet performance and authorized operational summaries.",
  ],
  brokers: [
    "Broker Management",
    "Broker accounts, performance, commissions and assignment history.",
  ],
  commissions: [
    "Commission Management",
    "Review, edit and approve commission records.",
  ],
  invoices: ["Invoices", "Invoice status, receivables and aging."],
  payments: [
    "Payments",
    "Provider-confirmed payment records and reconciliation status.",
  ],
  roles: [
    "Roles and Permissions",
    "Role definitions, permission assignment and access review.",
  ],
  messages: [
    "Customer Messages",
    "Shared conversations with Management reply, edit and moderation controls.",
  ],
  quotations: [
    "Quotation Management",
    "Review, edit, approve or remove platform quotations.",
  ],
};

function frame(title, description, content) {
  return `<div class="page-head"><div><nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a> / <a href="index.html">Management</a> / <span aria-current="page">${escape(title)}</span></nav><h1>${escape(title)}</h1><p>${escape(description)}</p></div></div><div class="management-feedback" data-management-feedback role="status" aria-live="polite" hidden></div>${CONFIG.useMock ? '<div class="notice" role="status"><strong>Development demo environment.</strong> Fleet and workflow records are simulated; no live financial, identity or GPS data is displayed.</div>' : ""}${content}`;
}

function unavailable(title, endpoint) {
  return `<section class="card management-capability"><span class="badge badge--neutral">Backend capability required</span><h2>${escape(title)}</h2><p>The current frontend API does not expose an authorized, auditable ${escape(title.toLowerCase())} service. This screen does not invent records or simulate sensitive changes.</p><p class="muted">Required service: <code>${escape(endpoint)}</code></p><p class="small muted">Connect a server-enforced endpoint with role checks, validation and immutable audit events before enabling this workflow.</p></section>`;
}

function roleTable() {
  const permissions = Object.entries(PERMISSIONS);
  const roles = [ROLES.MANAGEMENT, ROLES.FINANCE, ROLES.SUPER_ADMIN];
  return `<section class="card management-capability"><h2>Defined access capabilities</h2><p class="muted">Reference only: frontend permissions control visibility, never grant backend access.</p><div class="table-wrap"><table class="data"><thead><tr><th>Role</th><th>Frontend permission set</th></tr></thead><tbody>${roles
    .map(
      (role) =>
        `<tr><td>${escape(role.replaceAll("_", " "))}</td><td>${
          permissionsForRoles([role])
            .map(
              (value) =>
                `<span class="management-permission">${escape(value)}</span>`,
            )
            .join(" ") || "None defined"
        }</td></tr>`,
    )
    .join(
      "",
    )}</tbody></table></div><p class="small muted">Current session roles: ${escape((getCurrentUser()?.roles || []).join(", ") || "Not available")}.</p></section>`;
}

function statusBadge(status) {
  return `<span class="badge badge--neutral">${escape(String(status || "unknown").replaceAll("_", " "))}</span>`;
}
function when(value) {
  return value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString("en-NG")
    : "—";
}
function table(headers, body) {
  return `<div class="table-wrap"><table class="data"><thead><tr>${headers.map((item) => `<th>${escape(item)}</th>`).join("")}</tr></thead><tbody>${body || `<tr><td colspan="${headers.length}" class="muted">No records found.</td></tr>`}</tbody></table></div>`;
}
const managementFields = {
  loads: [
    [
      "status",
      "Status",
      [
        "draft",
        "submitted",
        "under_review",
        "negotiating",
        "booked",
        "in_transit",
        "completed",
        "cancelled",
      ],
    ],
    ["origin", "Origin"],
    ["destination", "Destination"],
    ["cargo", "Cargo"],
    ["weightKg", "Weight (kg)", "number"],
    ["pickupDate", "Pickup date", "date"],
  ],
  quotations: [
    [
      "status",
      "Status",
      ["draft", "pending", "countered", "accepted", "rejected", "expired"],
    ],
    ["amount", "Amount", "number"],
    ["vehicleType", "Vehicle type"],
    ["etaDays", "ETA (days)", "number"],
    ["expiry", "Expiry date", "date"],
  ],
  shipments: [
    [
      "status",
      "Status",
      [
        "assigned",
        "accepted",
        "picked_up",
        "in_transit",
        "out_for_delivery",
        "delivered",
        "cancelled",
      ],
    ],
    ["eta", "Estimated arrival"],
    ["driverId", "Driver ID"],
  ],
  invoices: [
    [
      "status",
      "Status",
      ["draft", "issued", "sent", "overdue", "void", "unpaid", "pending"],
    ],
    ["amount", "Amount", "number"],
    ["dueDate", "Due date", "date"],
  ],
  payments: [["status", "Status", ["pending_confirmation", "failed"]]],
  disputes: [
    ["status", "Status", ["open", "investigating", "resolved", "closed"]],
    ["subject", "Subject"],
    ["resolution", "Resolution"],
  ],
  commissions: [
    ["status", "Status", ["pending", "approved", "paid"]],
    ["rate", "Rate (%)", "number"],
    ["amount", "Amount", "number"],
  ],
};
function editForm(resource, record) {
  const definitions = (managementFields[resource] || []).filter(
    ([key]) =>
      !(
        key === "status" &&
        ["invoices", "payments"].includes(resource) &&
        ["paid", "settled", "succeeded"].includes(record.status)
      ),
  );
  const fields = definitions
    .map(([key, label, optionsOrType]) => {
      const options = Array.isArray(optionsOrType) ? optionsOrType : null,
        type = options ? "text" : optionsOrType || "text",
        value = record[key] ?? "";
      if (options) {
        const choices = options.includes(String(value))
          ? options
          : [String(value), ...options];
        return `<label class="field"><span>${escape(label)}</span><select name="${escape(key)}" required>${choices.map((item) => `<option value="${escape(item)}" ${item === String(value) ? "selected" : ""}>${escape(item.replaceAll("_", " "))}</option>`).join("")}</select></label>`;
      }
      const inputValue = type === "date" ? String(value).slice(0, 10) : value;
      return `<label class="field"><span>${escape(label)}</span><input name="${escape(key)}" type="${type}" value="${escape(inputValue)}" ${type === "number" ? 'min="0" step="any"' : ""} required></label>`;
    })
    .join("");
  return fields
    ? `<details class="management-row-edit"><summary>Edit</summary><form data-management-edit data-resource="${escape(resource)}" data-id="${escape(record.id)}">${fields}<button class="btn btn--primary btn--sm">Save changes</button></form></details>`
    : "";
}
function canApprove(resource, record) {
  if (record.approvalStatus === "approved") return false;
  if (resource === "quotations")
    return ["pending", "countered"].includes(record.status);
  if (resource === "commissions") return record.status === "pending";
  if (resource === "disputes")
    return ["open", "investigating"].includes(record.status);
  if (resource === "payments") return record.status === "pending_confirmation";
  if (resource === "loads")
    return ["submitted", "under_review", "negotiating"].includes(record.status);
  if (resource === "shipments")
    return !["delivered", "cancelled"].includes(record.status);
  if (resource === "invoices") return !["paid", "void"].includes(record.status);
  return false;
}
function recordActions(resource, record) {
  const approve = canApprove(resource, record)
    ? `<button class="btn btn--primary btn--sm" type="button" data-management-approve data-resource="${escape(resource)}" data-id="${escape(record.id)}">Approve</button>`
    : "";
  return `<div class="management-row-actions">${editForm(resource, record)}${approve}<button class="btn btn--danger btn--sm" type="button" data-management-delete data-resource="${escape(resource)}" data-id="${escape(record.id)}">Delete</button></div>`;
}
async function managementLoads() {
  const [loadResponse, quoteResponse, shipmentResponse, conversationResponse] =
    await Promise.all([
      api.management.listLoads({
        page: 1,
        pageSize: 100,
        sortBy: "createdAt",
        sortDir: "desc",
      }),
      api.management.listQuotations({
        page: 1,
        pageSize: 100,
        sortBy: "createdAt",
        sortDir: "desc",
      }),
      api.management.listShipments({
        page: 1,
        pageSize: 100,
        sortBy: "createdAt",
        sortDir: "desc",
      }),
      api.management.listConversations({
        page: 1,
        pageSize: 100,
        sortBy: "updatedAt",
        sortDir: "desc",
      }),
    ]);
  const loads = items(loadResponse),
    quotes = items(quoteResponse),
    shipments = items(shipmentResponse),
    conversations = items(conversationResponse);
  const selectedId = new URLSearchParams(location.search).get("id");
  const selected = loads.find((item) => item.id === selectedId);
  const rows = loads
    .map((load) => {
      const conversation = conversations.find(
        (item) => item.loadId === load.id,
      );
      const loadQuotes = quotes.filter((item) => item.loadId === load.id);
      const shipment = shipments.find((item) => item.loadId === load.id);
      return `<tr><td><a class="link" href="loads.html?id=${encodeURIComponent(load.id)}">${escape(load.reference || load.id)}</a></td><td>${escape(load.customerName || "—")}</td><td>${escape(`${load.origin || "—"} → ${load.destination || "—"}`)}</td><td>${statusBadge(load.status)}${load.approvalStatus === "approved" ? '<small class="management-approval-state">Management approved</small>' : ""}</td><td>${loadQuotes.length}</td><td>${shipment ? `<a href="shipments.html">${escape(shipment.reference || shipment.id)}</a>` : "—"}</td><td>${conversation ? `<a class="btn btn--secondary btn--sm" href="messages.html?conversation=${encodeURIComponent(conversation.id)}">Conversation</a>` : "—"}</td><td>${recordActions("loads", load)}</td></tr>`;
    })
    .join("");
  const selectedQuotes = selected
    ? quotes.filter((item) => item.loadId === selected.id)
    : [];
  const selectedShipment = selected
    ? shipments.find((item) => item.loadId === selected.id)
    : null;
  const selectedConversation = selected
    ? conversations.find((item) => item.loadId === selected.id)
    : null;
  const detail = selected
    ? `<section class="card management-capability"><span class="badge badge--info">Management controls enabled</span><h2>${escape(selected.reference || selected.id)} · ${statusBadge(selected.status)}</h2><p>${escape(selected.customerName || "Customer")} · ${escape(selected.origin || "—")} → ${escape(selected.destination || "—")}</p><p>Cargo: ${escape(selected.cargo || selected.cargoType || "—")} · ${Number(selected.weightKg || 0).toLocaleString()} kg · Pickup ${escape(selected.pickupDate || "—")}</p>${recordActions("loads", selected)}<h3>Quotation and shipment progress</h3>${table(["Quotation", "Amount", "Status", "Actions"], selectedQuotes.map((item) => `<tr><td><a href="quotations.html?id=${encodeURIComponent(item.id)}">${escape(item.id)}</a></td><td>${currency(item.amount, item.currency)}</td><td>${statusBadge(item.status)}</td><td>${recordActions("quotations", item)}</td></tr>`).join(""))}<p>${selectedShipment ? `Shipment: ${escape(selectedShipment.reference || selectedShipment.id)} · ${statusBadge(selectedShipment.status)}` : "No shipment assigned."}</p><p>${selectedConversation ? `<a class="btn btn--secondary btn--sm" href="messages.html?conversation=${encodeURIComponent(selectedConversation.id)}">Open customer conversation</a>` : "No conversation for this load."}</p></section>`
    : "";
  return `${detail}<section class="card management-capability"><span class="badge badge--info">Management controls enabled</span><h2>Platform loads</h2><p class="muted">Management can edit or remove workflow records and approve eligible items. Every change is recorded in the activity feed.</p>${table(["Load", "Customer", "Route", "Status", "Quotes", "Shipment", "Messages", "Actions"], rows)}</section>`;
}
async function managementQuotations() {
  const [quoteResponse, loadResponse] = await Promise.all([
    api.management.listQuotations({
      page: 1,
      pageSize: 100,
      sortBy: "createdAt",
      sortDir: "desc",
    }),
    api.management.listLoads({ page: 1, pageSize: 100 }),
  ]);
  const loads = items(loadResponse);
  const body = items(quoteResponse)
    .map((quote) => {
      const load = loads.find((item) => item.id === quote.loadId);
      return `<tr><td>${escape(quote.id)}</td><td>${load ? `<a href="loads.html?id=${encodeURIComponent(load.id)}">${escape(load.reference || load.id)}</a>` : escape(quote.loadReference || quote.loadId || "—")}</td><td>${currency(quote.amount, quote.currency)}</td><td>${escape(quote.vehicleType || "—")}</td><td>${escape(quote.etaDays || "—")} days</td><td>${statusBadge(quote.status)}${quote.approvalStatus === "approved" ? '<small class="management-approval-state">Management approved</small>' : ""}</td><td>${recordActions("quotations", quote)}</td></tr>`;
    })
    .join("");
  return `<section class="card management-capability"><span class="badge badge--info">Management controls enabled</span><h2>Platform quotations</h2><p class="muted">Approving a pending quotation locks accepted terms. It does not confirm payment or dispatch.</p>${table(["Quotation", "Load", "Offer", "Vehicle", "ETA", "Status", "Actions"], body)}</section>`;
}
async function managementShipments() {
  const [shipmentResponse, loadResponse] = await Promise.all([
    api.management.listShipments({
      page: 1,
      pageSize: 100,
      sortBy: "createdAt",
      sortDir: "desc",
    }),
    api.management.listLoads({ page: 1, pageSize: 100 }),
  ]);
  const loads = items(loadResponse);
  const body = items(shipmentResponse)
    .map((shipment) => {
      const load = loads.find((item) => item.id === shipment.loadId);
      return `<tr><td>${escape(shipment.reference || shipment.id)}</td><td>${load ? `<a href="loads.html?id=${encodeURIComponent(load.id)}">${escape(load.reference || load.id)}</a>` : escape(shipment.loadReference || shipment.loadId || "—")}</td><td>${escape(`${shipment.origin || "—"} → ${shipment.destination || "—"}`)}</td><td>${escape(shipment.driverName || shipment.driverId || "—")}</td><td>${statusBadge(shipment.status)}</td><td>${when(shipment.lastUpdate || shipment.createdAt)}</td><td>${recordActions("shipments", shipment)}</td></tr>`;
    })
    .join("");
  return `<section class="card management-capability"><span class="badge badge--info">Management controls enabled</span><h2>Shipment activity</h2>${table(["Shipment", "Load", "Route", "Driver", "Status", "Last update", "Actions"], body)}</section>`;
}
async function managementMessages() {
  const conversations = items(
    await api.management.listConversations({
      page: 1,
      pageSize: 100,
      sortBy: "updatedAt",
      sortDir: "desc",
    }),
  );
  updateUnreadMessageBadge(conversations);
  const params = new URLSearchParams(location.search);
  const selected =
    conversations.find((item) => item.id === params.get("conversation")) ||
    conversations.find((item) => item.loadId === params.get("load")) ||
    conversations[0];
  if (!selected)
    return `<section class="card management-capability"><h2>No conversations yet</h2><p>Customer conversations will appear here when created from a load.</p></section>`;
  const messages = items(
    await api.management.listMessages(selected.id, {
      page: 1,
      pageSize: 100,
      sortBy: "createdAt",
      sortDir: "asc",
    }),
  );
  if (Number(selected.unreadCount) > 0) {
    await api.management.markConversationRead(selected.id);
    selected.unreadCount = 0;
  }
  updateUnreadMessageBadge(conversations);
  const conversationList = conversations
    .map(
      (item) =>
        `<a class="management-conversation chat-list-item ${item.id === selected.id ? "is-active" : ""}" href="messages.html?conversation=${encodeURIComponent(item.id)}"><span class="chat-avatar">${escape((item.customerName || "C").trim().charAt(0).toUpperCase())}</span><span class="chat-list-item__copy"><strong>${escape(item.customerName || "Customer")}</strong><span>${escape(item.loadReference || item.subject || "Conversation")}</span><small>${when(item.updatedAt)}</small></span>${chatUnreadBadge(item.unreadCount)}</a>`,
    )
    .join("");
  const thread =
    orderChatMessages(messages)
      .map(
        (message) =>
          `<article class="management-message chat-bubble ${message.senderType === "customer" ? "" : "chat-bubble--outgoing"}"><div class="chat-bubble__meta"><strong>${escape(message.senderName || message.senderType || "Participant")}</strong><time>${when(message.createdAt)}</time></div><p>${escape(message.body || "")}</p>${message.offerId ? `<small>Quotation ${escape(message.offerId)}</small>` : ""}<details class="management-message-actions"><summary>Manage message</summary><form data-management-message-edit data-id="${escape(message.id)}"><label class="field"><span>Edit text</span><textarea name="body" rows="2" maxlength="2000" required>${escape(message.body || "")}</textarea></label><button class="btn btn--secondary btn--sm">Save message</button><button class="btn btn--danger btn--sm" type="button" data-management-delete data-resource="messages" data-id="${escape(message.id)}">Delete message</button></form></details></article>`,
      )
      .join("") || '<p class="muted">No messages in this conversation yet.</p>';
  return `<section class="notice"><strong>Management controls enabled.</strong> Replies, edits, approvals and deletion actions are audited. Payment settlement remains provider-confirmed.</section><div class="management-messages-layout chat-workspace"><nav class="card management-conversations chat-sidebar" aria-label="Customer conversations"><div class="chat-sidebar__head"><h2>Conversations</h2></div>${conversationList}</nav><section class="card management-thread chat-thread"><header class="management-thread__head chat-thread__head"><div class="chat-avatar">${escape((selected.customerName || "C").trim().charAt(0).toUpperCase())}</div><div><h2>${escape(selected.customerName || "Customer")}</h2><p>${escape(selected.loadReference || selected.subject || "Conversation")}</p></div><div class="management-thread__actions"><a class="btn btn--secondary btn--sm" href="loads.html?id=${encodeURIComponent(selected.loadId || "")}">Open load</a><button class="btn btn--danger btn--sm" type="button" data-management-delete data-resource="conversations" data-id="${escape(selected.id)}">Delete conversation</button><details class="management-row-edit"><summary>Edit subject</summary><form data-management-conversation-edit data-id="${escape(selected.id)}"><label class="field"><span>Subject</span><input name="subject" maxlength="120" value="${escape(selected.subject || "")}" required></label><button class="btn btn--secondary btn--sm">Save subject</button></form></details></div></header><div class="management-message-list chat-message-stream">${thread}</div><form class="management-message-compose chat-compose" data-management-send data-id="${escape(selected.id)}"><label class="sr-only" for="management-reply">Reply to conversation</label><textarea id="management-reply" name="body" rows="2" maxlength="2000" placeholder="Write a message..." required></textarea><button class="btn btn--primary" aria-label="Send message">Send</button></form></section></div>`;
}
async function managementActivity() {
  const response = await api.management.listActivity({
    page: 1,
    pageSize: 100,
    sortBy: "occurredAt",
    sortDir: "desc",
  });
  const body = items(response)
    .map(
      (item) =>
        `<tr><td>${when(item.occurredAt)}</td><td>${escape(item.actorName || "System")}</td><td>${escape(item.category || "")}</td><td>${escape(item.summary || "")}</td><td>${escape(item.action || "")}</td></tr>`,
    )
    .join("");
  return `<section class="card management-capability"><span class="badge badge--neutral">Simulated activity in development</span><h2>Cross-dashboard activity log</h2><p class="muted">Records are shared across demo tabs. Production activity must come from the backend's immutable audit service.</p>${table(["Time", "Actor", "Type", "Activity", "Action"], body)}</section>`;
}

async function managementInvoices() {
  const response = await api.management.listInvoices({
    page: 1,
    pageSize: 100,
    sortBy: "dueDate",
    sortDir: "asc",
  });
  const body = items(response)
    .map(
      (invoice) =>
        `<tr><td>${escape(invoice.number || invoice.id)}</td><td>${escape(invoice.loadReference || invoice.loadId || "—")}</td><td>${currency(invoice.amount, invoice.currency)}</td><td>${escape(invoice.dueDate || "—")}</td><td>${statusBadge(invoice.status)}${invoice.approvalStatus === "approved" ? '<small class="management-approval-state">Management approved</small>' : ""}</td><td>${recordActions("invoices", invoice)}</td></tr>`,
    )
    .join("");
  return `<section class="card management-capability"><span class="badge badge--info">Management controls enabled</span><h2>Customer invoices</h2><p class="muted">Management may edit, approve or remove invoice records. Approval never marks an invoice paid; provider confirmation remains separate.</p>${table(["Invoice", "Load", "Amount", "Due date", "Status", "Actions"], body)}</section>`;
}
async function managementPayments() {
  const response = await api.management.listPayments({
    page: 1,
    pageSize: 100,
    sortBy: "createdAt",
    sortDir: "desc",
  });
  const body = items(response)
    .map(
      (payment) =>
        `<tr><td>${escape(payment.reference || payment.id)}</td><td>${escape(payment.invoiceId || "—")}</td><td>${currency(payment.amount, payment.currency)}</td><td>${when(payment.createdAt)}</td><td>${statusBadge(payment.status)}${payment.approvalStatus === "approved" ? '<small class="management-approval-state">Management approved</small>' : ""}</td><td>${payment.status === "pending_confirmation" ? "Awaiting provider confirmation" : payment.status === "failed" ? "Failed" : "Provider status required"}</td><td>${recordActions("payments", payment)}</td></tr>`,
    )
    .join("");
  return `<section class="card management-capability"><span class="badge badge--info">Management controls enabled</span><h2>Payment requests</h2><p class="muted">Management approval does not mark a payment as paid. Only provider-confirmed settlement can change payment state to successful.</p>${table(["Reference", "Invoice", "Amount", "Requested", "Status", "Reconciliation", "Actions"], body)}</section>`;
}
async function managementDisputes() {
  const response = await api.management.listDisputes({
    page: 1,
    pageSize: 100,
    sortBy: "createdAt",
    sortDir: "desc",
  });
  const body = items(response)
    .map(
      (dispute) =>
        `<tr><td>${escape(dispute.reference || dispute.id)}</td><td>${escape(dispute.category || "Support")}</td><td>${escape(dispute.subject || "—")}</td><td>${dispute.loadId ? `<a href="loads.html?id=${encodeURIComponent(dispute.loadId)}">${escape(dispute.loadReference || dispute.loadId)}</a>` : "—"}</td><td>${statusBadge(dispute.status)}</td><td>${when(dispute.createdAt)}</td><td>${recordActions("disputes", dispute)}</td></tr>`,
    )
    .join("");
  return `<section class="card management-capability"><span class="badge badge--info">Management controls enabled</span><h2>Support and dispute queue</h2><p class="muted">Approving an open or investigating case resolves it with an approval decision recorded. Changes are audited.</p>${table(["Case", "Category", "Subject", "Related load", "Status", "Created", "Actions"], body)}</section>`;
}
async function managementCommissions() {
  const response = await api.management.listCommissions({
    page: 1,
    pageSize: 100,
    sortBy: "createdAt",
    sortDir: "desc",
  });
  const body = items(response)
    .map(
      (record) =>
        `<tr><td>${escape(record.reference || record.id)}</td><td>${escape(record.brokerName || record.brokerId || "—")}</td><td>${escape(record.loadId || "—")}</td><td>${currency(record.baseAmount, record.currency)}</td><td>${escape(record.rate || 0)}%</td><td>${currency(record.amount, record.currency)}</td><td>${statusBadge(record.status)}</td><td>${recordActions("commissions", record)}</td></tr>`,
    )
    .join("");
  return `<section class="card management-capability"><span class="badge badge--info">Management controls enabled</span><h2>Commission records</h2><p class="muted">Pending commissions can be edited and approved. Approval does not record a payout.</p>${table(["Reference", "Broker", "Load", "Base amount", "Rate", "Commission", "Status", "Actions"], body)}</section>`;
}
async function managementBrokers() {
  const response = await api.management.listCommissions({
    page: 1,
    pageSize: 100,
    sortBy: "createdAt",
    sortDir: "desc",
  });
  const commissions = items(response),
    brokerMap = new Map();
  for (const record of commissions) {
    const id = record.brokerId || record.brokerName;
    if (!id) continue;
    const currencyCode = record.currency || "NGN",
      key = `${id}:${currencyCode}`;
    const broker = brokerMap.get(key) || {
      id,
      name: record.brokerName || id,
      count: 0,
      total: 0,
      currency: currencyCode,
    };
    broker.count += 1;
    broker.total += Number(record.amount) || 0;
    brokerMap.set(key, broker);
  }
  const body = [...brokerMap.values()]
    .map(
      (broker) =>
        `<tr><td>${escape(broker.name)}</td><td>${broker.count}</td><td>${currency(broker.total, broker.currency)}</td><td>${escape(broker.currency)}</td></tr>`,
    )
    .join("");
  return `<section class="card management-capability"><span class="badge badge--neutral">Read-only oversight</span><h2>Brokers from commission records</h2><p class="muted">This directory is derived from returned commissions; broker identity, onboarding and account controls require a dedicated backend endpoint.</p>${table(["Broker", "Commission records", "Recorded total", "Currency"], body)}</section>`;
}
async function managementUsers() {
  const response = await api.management.listUsers({
    page: 1,
    pageSize: 100,
    sortBy: "fullName",
    sortDir: "asc",
  });
  const body = items(response)
    .map(
      (user) =>
        `<tr><td>${escape(user.fullName || "—")}</td><td>${escape(user.email || "—")}</td><td>${escape((user.roles || []).join(", "))}</td><td>${escape(user.organisation || "—")}</td><td>${user.verified ? "Verified" : "Unverified"}</td></tr>`,
    )
    .join("");
  return `<section class="card management-capability"><span class="badge badge--neutral">Read-only oversight</span><h2>User directory</h2><p class="muted">Demo account listing only. User suspension and role changes are unavailable until the backend enforces and audits them.</p>${table(["Name", "Email", "Roles", "Organization", "Account"], body)}</section>`;
}
async function managementFinance() {
  const [invoiceResponse, paymentResponse] = await Promise.all([
    api.management.listInvoices({ page: 1, pageSize: 100 }),
    api.management.listPayments({ page: 1, pageSize: 100 }),
  ]);
  const invoices = items(invoiceResponse),
    payments = items(paymentResponse);
  const outstanding = invoices.filter((item) => item.status !== "paid").length;
  const pending = payments.filter(
    (item) => item.status === "pending_confirmation",
  ).length;
  return `<section class="management-dashboard-stats"><article class="card"><span>Outstanding invoice records</span><strong>${outstanding}</strong><small>Amounts remain in their original currencies</small></article><article class="card"><span>Payment requests awaiting confirmation</span><strong>${pending}</strong><small>Provider confirmation required</small></article></section><div class="notice management-capability-note"><strong>Finance view is partial.</strong> These demo records are not a reconciled ledger; do not infer revenue, profit, receivables or successful settlement. Management approvals do not replace provider confirmation.</div>${await managementInvoices()}${await managementPayments()}${unavailable("Reconciled financial ledger, revenue and profit", "GET /management/financial-reports")}`;
}

async function reportsContent() {
  try {
    const [reportResponse, maintenanceResponse, fuelResponse] =
      await Promise.all([
        api.fleet.getReport(),
        api.fleet.listMaintenance({
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "desc",
        }),
        api.fleet.listFuel({
          page: 1,
          pageSize: 100,
          sortBy: "transactionDate",
          sortDir: "desc",
        }),
      ]);
    const report = data(reportResponse) || {};
    const maintenance = items(maintenanceResponse),
      fuel = items(fuelResponse);
    const maintenanceCost =
      Number(report.maintenance?.cost) ||
      maintenance.reduce((sum, item) => sum + (Number(item.cost) || 0), 0);
    const fuelCost =
      Number(report.fuel?.cost) ||
      fuel.reduce((sum, item) => sum + (Number(item.cost) || 0), 0);
    return `<section class="management-dashboard-stats">
      <article class="card"><span>Vehicles</span><strong>${Number(report.vehicles?.total) || 0}</strong><small>${Number(report.vehicles?.available) || 0} available</small></article>
      <article class="card"><span>Drivers</span><strong>${Number(report.drivers?.total) || 0}</strong><small>${Number(report.drivers?.available) || 0} available</small></article>
      <article class="card"><span>Recorded fuel cost</span><strong>${currency(fuelCost)}</strong><small>${Number(report.fuel?.transactions) || fuel.length} transactions</small></article>
      <article class="card"><span>Recorded maintenance cost</span><strong>${currency(maintenanceCost)}</strong><small>${Number(report.maintenance?.active) || 0} active service records</small></article>
    </section><div class="notice management-capability-note"><strong>Financial reporting is partial.</strong> These authorized fleet costs are not revenue, gross profit, receivables or payables. Those require a finance reporting API.</div>${unavailable("Revenue, profit, receivables and payables", "GET /management/financial-reports")}`;
  } catch (error) {
    return `<div class="notice" role="alert"><strong>Could not load management reports.</strong><p>${escape(error?.message || "Request failed.")}</p><button class="btn btn--secondary" type="button" data-report-retry>Retry</button></div>`;
  }
}

async function managementContent(page) {
  if (page === "reports" || page === "fleet-overview") return reportsContent();
  if (page === "finance") return managementFinance();
  if (page === "loads") return managementLoads();
  if (page === "quotations") return managementQuotations();
  if (page === "shipments") return managementShipments();
  if (page === "messages") return managementMessages();
  if (page === "audit-logs") return managementActivity();
  if (page === "roles")
    return (
      roleTable() +
      unavailable(
        "Role assignment and permission changes",
        "PATCH /management/users/{id}/roles",
      )
    );
  if (page === "users") return managementUsers();
  if (page === "pricing")
    return unavailable(
      "Pricing controls, margin approvals and override history",
      "GET/PATCH /management/pricing-rules",
    );
  if (page === "disputes") return managementDisputes();
  if (page === "commissions") return managementCommissions();
  if (page === "settings")
    return unavailable(
      "Company settings and configuration changes",
      "GET/PATCH /management/settings",
    );
  if (page === "brokers") return managementBrokers();
  if (page === "invoices") return managementInvoices();
  if (page === "payments") return managementPayments();
  return unavailable("Management reporting data", "GET /management/reports");
}

function bindManagementActions(main, rerender) {
  if (main.dataset.managementActionsBound === "true") return;
  main.dataset.managementActionsBound = "true";
  main.addEventListener("submit", async (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const body = Object.fromEntries(new FormData(form).entries());
    try {
      if (form.matches("[data-management-edit]")) {
        event.preventDefault();
        await api.management.updateRecord(
          form.dataset.resource,
          form.dataset.id,
          body,
        );
        await rerender("Record updated.");
      } else if (form.matches("[data-management-message-edit]")) {
        event.preventDefault();
        await api.management.updateMessage(form.dataset.id, body);
        await rerender("Message updated.");
      } else if (form.matches("[data-management-conversation-edit]")) {
        event.preventDefault();
        await api.management.updateConversation(form.dataset.id, body);
        await rerender("Conversation updated.");
      } else if (form.matches("[data-management-send]")) {
        event.preventDefault();
        await api.management.sendMessage(form.dataset.id, body);
        await rerender("Message sent.", true);
      }
    } catch (error) {
      const feedback = main.querySelector("[data-management-feedback]");
      if (feedback) {
        feedback.textContent = error?.message || "The request failed.";
        feedback.classList.add("management-feedback--error");
        feedback.hidden = false;
      }
    }
  });
  main.addEventListener("click", async (event) => {
    const button = event.target.closest(
      "[data-management-approve],[data-management-delete]",
    );
    if (!button) return;
    event.preventDefault();
    const resource = button.dataset.resource,
      id = button.dataset.id;
    const deleting = button.hasAttribute("data-management-delete");
    const label =
      resource === "conversations"
        ? "conversation and all its messages"
        : resource === "messages"
          ? "message"
          : `${resource.slice(0, -1)} record`;
    if (
      deleting &&
      !window.confirm(
        `Permanently delete this ${label}? This action is recorded and cannot be undone.`,
      )
    )
      return;
    if (!deleting && !window.confirm(`Approve this ${resource.slice(0, -1)}?`))
      return;
    button.disabled = true;
    try {
      if (deleting) {
        if (resource === "messages") await api.management.deleteMessage(id);
        else if (resource === "conversations")
          await api.management.deleteConversation(id);
        else await api.management.deleteRecord(resource, id);
      } else await api.management.approveRecord(resource, id);
      await rerender(deleting ? "Record deleted." : "Approval recorded.");
    } catch (error) {
      button.disabled = false;
      const feedback = main.querySelector("[data-management-feedback]");
      if (feedback) {
        feedback.textContent = error?.message || "The request failed.";
        feedback.classList.add("management-feedback--error");
        feedback.hidden = false;
      }
    }
  });
}

export async function initManagementPortal() {
  const user = await initAppPage({
    app: "management",
    header: "../components/management/header.txt",
    sidebar: "../components/management/sidebar.html",
  });
  if (!user) return;
  const main = document.querySelector("#main");
  if (!main) return;
  const [title, description] = pages[route] || [
    "Management",
    "Management and administration",
  ];
  main.innerHTML = frame(
    title,
    description,
    '<div class="card" role="status">Loading authorized management data…</div>',
  );
  const content = await managementContent(route);
  main.innerHTML = frame(title, description, content);
  if (route === "messages") restoreChatScrollPosition(main);
  const rerender = async (message = "", forceLatest = false) => {
    const chatScrollPosition =
      route === "messages" ? captureChatScrollPosition(main) : null;
    main.innerHTML = frame(title, description, await managementContent(route));
    if (message) {
      const feedback = main.querySelector("[data-management-feedback]");
      if (feedback) feedback.textContent = message;
    }
    if (route === "messages")
      restoreChatScrollPosition(main, chatScrollPosition, forceLatest);
  };
  bindManagementActions(main, rerender);
  main
    .querySelector("[data-report-retry]")
    ?.addEventListener("click", () => initManagementPortal());
  if (stopManagementRealtime) stopManagementRealtime();
  if (
    [
      "loads",
      "quotations",
      "shipments",
      "messages",
      "audit-logs",
      "invoices",
      "payments",
      "disputes",
      "brokers",
      "commissions",
      "users",
      "finance",
    ].includes(route)
  ) {
    const poll = () => {
      if (route === "quotations")
        return api.management.listQuotations({
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "desc",
        });
      if (route === "messages")
        return api.management.listConversations({
          page: 1,
          pageSize: 100,
          sortBy: "updatedAt",
          sortDir: "desc",
        });
      if (route === "commissions")
        return api.management.listCommissions({
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "desc",
        });
      if (route === "audit-logs")
        return api.management.listActivity({
          page: 1,
          pageSize: 100,
          sortBy: "occurredAt",
          sortDir: "desc",
        });
      if (route === "invoices")
        return api.management.listInvoices({
          page: 1,
          pageSize: 100,
          sortBy: "dueDate",
          sortDir: "asc",
        });
      if (route === "payments")
        return api.management.listPayments({
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "desc",
        });
      if (route === "disputes")
        return api.management.listDisputes({
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "desc",
        });
      if (route === "brokers")
        return api.management.listCommissions({
          page: 1,
          pageSize: 100,
          sortBy: "createdAt",
          sortDir: "desc",
        });
      if (route === "users")
        return api.management.listUsers({
          page: 1,
          pageSize: 100,
          sortBy: "fullName",
          sortDir: "asc",
        });
      if (route === "finance")
        return Promise.all([
          api.management.listInvoices({ page: 1, pageSize: 100 }),
          api.management.listPayments({ page: 1, pageSize: 100 }),
        ]);
      return Promise.all([
        route === "shipments"
          ? api.management.listShipments({
              page: 1,
              pageSize: 100,
              sortBy: "createdAt",
              sortDir: "desc",
            })
          : api.management.listLoads({
              page: 1,
              pageSize: 100,
              sortBy: "createdAt",
              sortDir: "desc",
            }),
        api.management.listQuotations({ page: 1, pageSize: 100 }),
        api.management.listConversations({ page: 1, pageSize: 100 }),
        api.management.listShipments({ page: 1, pageSize: 100 }),
      ]);
    };
    stopManagementRealtime = subscribeToUpdates({
      poll,
      onUpdate: async () => {
        if (main.querySelector("form:focus-within")) return;
        await rerender();
      },
      onError: (error) =>
        console.error("Management live refresh failed.", error),
      intervalMs: 10000,
    });
    window.addEventListener("pagehide", stopManagementRealtime, { once: true });
  }
}
