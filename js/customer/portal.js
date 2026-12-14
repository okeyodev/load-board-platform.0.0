import { api } from "../core/api.js";
import {
  captureChatScrollPosition,
  chatUnreadBadge,
  escapeHtml,
  formatCurrency,
  formatDate,
  formatDateTime,
  getQueryParam,
  orderChatMessages,
  restoreChatScrollPosition,
} from "../core/utils.js";
import { initAppPage } from "../components/loader-page.js";
import { updateUnreadMessageBadge } from "../components/sidebar.js";
import { toastError } from "../core/notifications.js";
import { CONFIG } from "../core/config.js";
import { logError } from "../core/errors.js";
import { subscribeToUpdates } from "../core/realtime.js";

const pageInfo = {
  dashboard: [
    "Customer Overview",
    "Your loads, shipments, quotations and account activity.",
    "Post a Load",
    "post-load.html",
  ],
  loads: [
    "My Loads",
    "Search, review and manage your load requests.",
    "Create Load",
    "post-load.html",
  ],
  "post-load": [
    "Post a Load",
    "Create a draft or submit a shipment request for quotation.",
    "",
    "",
  ],
  "load-details": [
    "Load Details",
    "Review the route, cargo, offers, documents and activity for a load.",
    "",
    "",
  ],
  quotations: [
    "Quotations",
    "Compare formal offers and respond to Operations.",
    "",
    "",
  ],
  tracking: [
    "Shipment Tracking",
    "View confirmed shipment events and available delivery estimates.",
    "",
    "",
  ],
  messages: [
    "Messages",
    "Shipment-linked conversations with LoadBoard Operations.",
    "New Message",
    "messages.html?new=1",
  ],
  wallet: [
    "Wallet & Payments",
    "Review payment records and initiate payment requests for invoices.",
    "",
    "",
  ],
  invoices: [
    "Invoices",
    "Review invoice details and print or save a copy.",
    "",
    "",
  ],
  disputes: [
    "Support & Disputes",
    "Create a support case and follow its status.",
    "Create Support Case",
    "#support-form",
  ],
  settings: [
    "Profile & Settings",
    "Manage your contact details, organisation, notifications and saved addresses.",
    "",
    "",
  ],
};

const statusClass = {
  draft: "neutral",
  submitted: "info",
  under_review: "warning",
  negotiating: "warning",
  booked: "success",
  cancelled: "danger",
  completed: "success",
  pending: "warning",
  countered: "warning",
  accepted: "success",
  rejected: "danger",
  expired: "neutral",
  awaiting_dispatch: "info",
  assigned: "info",
  picked_up: "info",
  in_transit: "info",
  out_for_delivery: "warning",
  delivered: "success",
  delayed: "danger",
  unpaid: "warning",
  paid: "success",
  overdue: "danger",
  pending_confirmation: "warning",
  failed: "danger",
  open: "info",
  investigating: "warning",
  resolved: "success",
  closed: "neutral",
};

let pageKey = "";
let mainElement = null;
let viewElement = null;
let noticeElement = null;
let currentUser = null;
let wizardStep = 1;
let wizardPendingLoadId = null;
let wizardPendingFiles = [];
let wizardPendingPreviews = [];
let wizardSelectedFiles = [];
let wizardSelectedPreviews = [];
let wizardPreviewPromise = Promise.resolve();
let wizardValues = {};
let wizardEditId = null;
let wizardLoadedSource = null;
let loadListPage = 1;
let loadSort = { by: "createdAt", dir: "desc" };
let loadSearchTimer = null;
let loadSearchValue = "";
let loadStatusValue = "";
let activeLoadTab = "overview";
let stopRealtime = null;

const e = escapeHtml;
const statusBadge = (status) =>
  `<span class="badge badge--${statusClass[status] || "neutral"}">${e(String(status || "unknown").replaceAll("_", " "))}</span>`;
const panel = (title, body, extra = "") =>
  `<section class="card customer-card ${extra}"><div class="customer-card__head"><h2>${title}</h2></div>${body}</section>`;
const emptyState = (title, message, action = "") =>
  `<div class="empty-state"><h3>${title}</h3><p>${message}</p>${action}</div>`;
const errorState = (message) =>
  `<div class="alert alert--danger" role="alert">${e(message)} <button class="btn btn--sm btn--secondary" type="button" data-action="retry">Retry</button></div>`;
const dateLabel = (value) => (value ? formatDate(value) : "—");
const detailLink = (load) =>
  `<a class="link" href="load-details.html?id=${encodeURIComponent(load.id)}">${e(load.reference)}</a>`;
const tableState = (message) => `<tr><td colspan="7">${message}</td></tr>`;
const ownedId = (v) => encodeURIComponent(v || "");

function announce(message, type = "info") {
  if (!noticeElement) return;
  noticeElement.className = `alert alert--${type} customer-notice`;
  noticeElement.textContent = message;
  noticeElement.hidden = false;
  noticeElement.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function clearNotice() {
  if (noticeElement) {
    noticeElement.hidden = true;
    noticeElement.textContent = "";
  }
}
function formDataObject(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  for (const key of [
    "weightKg",
    "lengthCm",
    "widthCm",
    "heightCm",
    "budgetAmount",
  ])
    if (data[key] !== undefined && data[key] !== "")
      data[key] = Number(data[key]);
  return data;
}
function pageHeader() {
  const [title, description, label, action] = pageInfo[pageKey];
  const button = action
    ? `<a class="btn btn--primary" href="${action}">${label}</a>`
    : "";
  const mockBanner = CONFIG.useMock
    ? '<div class="alert alert--info customer-mock-banner">Development mode — records and actions are simulated. No payment, assignment or live GPS location is confirmed.</div>'
    : "";
  return `<div class="page-head"><div><nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a> / <a href="index.html">Customer</a> / <span aria-current="page">${title}</span></nav><h1>${title}</h1><p>${description}</p></div>${button}</div>${mockBanner}<div id="customer-notice" class="customer-notice" role="status" hidden></div><div id="customer-view" aria-live="polite"><div class="skeleton skeleton--card" aria-label="Loading customer data"></div></div>`;
}

export async function initCustomerPortal(key) {
  pageKey = key;
  const user = await initAppPage({
    app: "customer",
    header: "../components/customer/header.txt",
    sidebar: "../components/customer/sidebar.html",
  });
  if (!user) return;
  currentUser = user;
  mainElement = document.querySelector(".app-shell__main");
  if (!mainElement) return;
  mainElement.innerHTML = pageHeader();
  viewElement = mainElement.querySelector("#customer-view");
  noticeElement = mainElement.querySelector("#customer-notice");
  mainElement.addEventListener("click", handleClick);
  mainElement.addEventListener("input", handleInput);
  mainElement.addEventListener("change", handleChange);
  mainElement.addEventListener("submit", handleSubmit);
  await renderPage();
  stopRealtime = subscribeToUpdates({
    poll: () =>
      pageKey === "tracking"
        ? api.listShipments({ page: 1, pageSize: 100 })
        : Promise.all([
            api.listLoads({ page: 1, pageSize: 100 }),
            api.listQuotations({ page: 1, pageSize: 100 }),
            api.listShipments({ page: 1, pageSize: 100 }),
            api.listConversations({
              page: 1,
              pageSize: 100,
              sortBy: "updatedAt",
              sortDir: "desc",
            }),
          ]),
    onUpdate: async (response) => {
      if (pageKey === "post-load") return;
      if (pageKey === "tracking") {
        const result = response?.data;
        const shipments = Array.isArray(result) ? result : result?.items || [];
        if (viewElement)
          viewElement.innerHTML = await renderTracking(shipments);
      } else await renderPage(true);
    },
    onError: (error) => logError(error, "customer dashboard refresh"),
    intervalMs: 10000,
  });
  window.addEventListener("pagehide", stopRealtime, { once: true });
}

async function renderPage(preserveConversationForm = false) {
  if (!viewElement) return;
  const chatScrollPosition =
    pageKey === "messages" && preserveConversationForm
      ? captureChatScrollPosition(viewElement)
      : null;
  const conversationForm = preserveConversationForm
    ? viewElement.querySelector("#send-message-form")
    : null;
  const activeForm = preserveConversationForm
    ? document.activeElement?.closest("form")
    : null;
  viewElement.innerHTML =
    '<div class="skeleton skeleton--card" aria-label="Loading customer data"></div>';
  try {
    const renderers = {
      dashboard: renderDashboard,
      loads: renderLoads,
      "post-load": renderPostLoad,
      "load-details": renderLoadDetails,
      quotations: renderQuotations,
      tracking: renderTracking,
      messages: renderMessages,
      wallet: renderWallet,
      invoices: renderInvoices,
      disputes: renderDisputes,
      settings: renderSettings,
    };
    const render = renderers[pageKey];
    if (!render) throw new Error("This customer page is not available.");
    viewElement.innerHTML = await render();
    if (conversationForm) {
      const replacement = viewElement.querySelector("#send-message-form");
      if (replacement) replacement.replaceWith(conversationForm);
    }
    if (activeForm && activeForm !== conversationForm) {
      const replacement = [...viewElement.querySelectorAll("form")].find(
        (form) =>
          activeForm.id
            ? form.id === activeForm.id
            : form.dataset.form === activeForm.dataset.form &&
              form.dataset.id === activeForm.dataset.id,
      );
      if (replacement) replacement.replaceWith(activeForm);
    }
    if (pageKey === "messages")
      restoreChatScrollPosition(viewElement, chatScrollPosition);
  } catch (error) {
    viewElement.innerHTML = errorState(
      error?.message || "Could not load this page.",
    );
  }
}

async function getAll(apiMethod, params = {}) {
  const response = await apiMethod({ ...params, page: 1, pageSize: 100 });
  const data = response?.data;
  return Array.isArray(data) ? data : data?.items || [];
}

async function renderDashboard() {
  const [loads, shipments, quotes, invoices] = await Promise.all([
    getAll(api.listLoads),
    getAll(api.listShipments),
    getAll(api.listQuotations),
    getAll(api.listInvoices),
  ]);
  const active = shipments.filter(
    (item) => !["delivered", "cancelled", "closed"].includes(item.status),
  );
  const history = shipments
    .filter((item) => ["delivered", "cancelled"].includes(item.status))
    .sort(
      (a, b) =>
        new Date(b.lastUpdate || b.createdAt || 0) -
        new Date(a.lastUpdate || a.createdAt || 0),
    )
    .slice(0, 4);
  const outstanding = invoices.filter((item) => item.status !== "paid");
  const recent = [...loads]
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, 5);
  const quick = `<div class="customer-quick-actions"><a class="btn btn--primary" href="post-load.html">Post a Load</a><a class="btn btn--secondary" href="loads.html">View Loads</a><a class="btn btn--secondary" href="tracking.html">Track Shipment</a><a class="btn btn--secondary" href="invoices.html">View Invoices</a></div>`;
  const kpis = `<div class="customer-kpis"><article class="card"><span>Total Loads</span><strong>${loads.length}</strong><a href="loads.html">View loads</a></article><article class="card"><span>Active Shipments</span><strong>${active.length}</strong><a href="tracking.html">Track shipments</a></article><article class="card"><span>Pending Quotations</span><strong>${quotes.filter((q) => ["pending", "countered"].includes(q.status)).length}</strong><a href="quotations.html">Review offers</a></article><article class="card"><span>Outstanding Invoices</span><strong>${outstanding.length}</strong><a href="wallet.html">Review payments</a></article></div>`;
  const rows = recent.length
    ? recent
        .map(
          (load) =>
            `<tr><td>${detailLink(load)}</td><td>${e(load.origin)} → ${e(load.destination)}</td><td>${e(load.cargo || load.cargoType || "—")}</td><td>${dateLabel(load.pickupDate)}</td><td>${statusBadge(load.status)}</td><td><a class="btn btn--sm btn--secondary" href="load-details.html?id=${ownedId(load.id)}">Details</a></td></tr>`,
        )
        .join("")
    : tableState("No loads yet.");
  const historyRows = history.length
    ? history
        .map(
          (shipment) =>
            `<a class="customer-list-row" href="tracking.html?id=${ownedId(shipment.id)}"><span><strong>${e(shipment.reference)}</strong><small>${e(shipment.origin)} → ${e(shipment.destination)} · ${formatDateTime(shipment.lastUpdate || shipment.createdAt)}</small></span>${statusBadge(shipment.status)}</a>`,
        )
        .join("")
    : emptyState(
        "No shipment history",
        "Completed and cancelled shipments will appear here when the API records their outcome.",
      );
  return `${kpis}${quick}<div class="customer-grid-two">${panel("Recent loads", `<div class="table-wrap"><table class="data"><thead><tr><th>Reference</th><th>Route</th><th>Cargo</th><th>Pickup</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><p class="customer-card__foot"><a href="loads.html">View all loads →</a></p>`)}${panel(
    "Active shipments",
    active.length
      ? active
          .slice(0, 4)
          .map(
            (s) =>
              `<a class="customer-list-row" href="tracking.html?id=${ownedId(s.id)}"><span><strong>${e(s.reference)}</strong><small>${e(s.origin)} → ${e(s.destination)}</small></span>${statusBadge(s.status)}</a>`,
          )
          .join("")
      : emptyState(
          "No active shipments",
          "Once a load is booked and dispatched, its confirmed shipment status will appear here.",
        ),
  )}</div>${panel("Recent shipment history", historyRows)}`;
}

function loadTableRows(loads) {
  if (!loads.length)
    return tableState(
      "No matching loads. Try clearing filters or post a new load.",
    );
  return loads
    .map(
      (load) =>
        `<tr><td>${detailLink(load)}</td><td>${e(load.origin)}<span class="muted"> → </span>${e(load.destination)}</td><td>${e(load.cargo || load.cargoType || "—")}</td><td>${Number(load.weightKg || 0).toLocaleString()} kg</td><td>${dateLabel(load.pickupDate)}</td><td>${statusBadge(load.status)}</td><td><div class="customer-row-actions"><a class="btn btn--sm btn--secondary" href="load-details.html?id=${ownedId(load.id)}">Details</a>${load.status === "draft" ? `<a class="btn btn--sm btn--secondary" href="post-load.html?edit=${ownedId(load.id)}">Edit</a><button type="button" class="btn btn--sm btn--secondary" data-action="duplicate-load" data-id="${e(load.id)}">Duplicate</button><button type="button" class="btn btn--sm btn--danger" data-action="delete-draft" data-id="${e(load.id)}">Delete draft</button>` : ["submitted", "under_review", "negotiating"].includes(load.status) ? `<button type="button" class="btn btn--sm btn--danger" data-action="cancel-load" data-id="${e(load.id)}">Cancel</button>` : ""}</div></td></tr>`,
    )
    .join("");
}
async function renderLoads() {
  const search = loadSearchValue,
    status = loadStatusValue;
  const result = await api.listLoads({
    search,
    status,
    page: loadListPage,
    pageSize: 10,
    sortBy: loadSort.by,
    sortDir: loadSort.dir,
  });
  const data = result.data || {},
    items = data.items || [];
  const options = [
    "",
    "draft",
    "submitted",
    "under_review",
    "negotiating",
    "booked",
    "cancelled",
    "completed",
  ]
    .map(
      (value) =>
        `<option value="${value}" ${status === value ? "selected" : ""}>${value ? value.replaceAll("_", " ") : "All statuses"}</option>`,
    )
    .join("");
  return `<section class="card customer-card"><div class="customer-filters"><label class="field"><span>Search loads</span><input name="load-search" type="search" value="${e(search)}" placeholder="Reference, route or cargo"></label><label class="field"><span>Status</span><select name="load-status">${options}</select></label><button class="btn btn--secondary" type="button" data-action="clear-load-filters">Clear</button></div><div class="table-wrap"><table class="data"><thead><tr><th><button class="customer-sort" type="button" data-sort="reference">Reference</button></th><th>Route</th><th>Cargo</th><th>Weight</th><th><button class="customer-sort" type="button" data-sort="pickupDate">Pickup</button></th><th><button class="customer-sort" type="button" data-sort="status">Status</button></th><th>Actions</th></tr></thead><tbody>${loadTableRows(items)}</tbody></table></div><div class="pagination"><span>Page ${data.page || 1} of ${data.totalPages || 1} · ${data.total || items.length} loads</span><div><button class="btn btn--sm btn--secondary" type="button" data-action="load-page" data-page="${Math.max(1, (data.page || 1) - 1)}" ${Number(data.page || 1) <= 1 ? "disabled" : ""}>Previous</button><button class="btn btn--sm btn--secondary" type="button" data-action="load-page" data-page="${Math.min(data.totalPages || 1, (data.page || 1) + 1)}" ${Number(data.page || 1) >= (data.totalPages || 1) ? "disabled" : ""}>Next</button></div></div></section>`;
}

const wizardField = (label, name, value = "", type = "text", attrs = "") =>
  `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${e(value)}" ${attrs}></label>`;
function imagePreviewUrl(file) {
  const value =
    file?.previewUrl ||
    file?.thumbnailUrl ||
    file?.previewDataUrl ||
    file?.file?.previewDataUrl ||
    file?.url ||
    file?.fileUrl ||
    "";
  if (typeof value !== "string" || !value) return "";
  if (/^data:image\/(?:jpeg|png);base64,/i.test(value))
    return value.length <= 200000 ? value : "";
  try {
    const url = new URL(value, location.origin);
    return url.origin === location.origin || url.protocol === "https:"
      ? url.href
      : "";
  } catch {
    return "";
  }
}
function imagePreviewCard(name, src) {
  const safeUrl = imagePreviewUrl({ previewUrl: src });
  if (!safeUrl) return "";
  return `<figure><a href="${e(safeUrl)}" target="_blank" rel="noopener noreferrer"><img src="${e(safeUrl)}" alt="Preview of ${e(name)}" loading="lazy" decoding="async"></a><figcaption>${e(name)}</figcaption></figure>`;
}
function loadDocumentCard(doc) {
  const name = doc.name || doc.file?.name || "Attachment",
    type = doc.type || doc.file?.type || "File";
  const size = doc.size ?? doc.file?.size ?? 0,
    url = imagePreviewUrl(doc);
  const preview = url
    ? `<a href="${e(url)}" target="_blank" rel="noopener noreferrer"><img src="${e(url)}" alt="Preview of ${e(name)}" loading="lazy" decoding="async"></a>`
    : "";
  return `<article class="customer-document-card">${preview}<strong>${e(name)}</strong><small>${e(type)} · ${Math.ceil(Number(size || 0) / 1024)} KB</small>${doc.simulated ? "<small>Mock record</small>" : ""}</article>`;
}
async function createImagePreview(file) {
  if (!["image/jpeg", "image/png"].includes(file.type)) return "";
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context)
      throw new Error("Image preview is unavailable in this browser.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const preview = canvas.toDataURL("image/jpeg", 0.5);
    return preview.length <= 200000 ? preview : "";
  } finally {
    bitmap.close();
  }
}
function wizardMarkup(values = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const fileNames = [
    ...(values.documents || []).map(
      (doc) => doc.name || doc.file?.name || "Attached file",
    ),
    ...wizardSelectedFiles.map(
      (file) => `${file.name} (${Math.ceil(file.size / 1024)} KB)`,
    ),
  ];
  const previews = [
    ...(values.documents || []).map((doc) =>
      imagePreviewCard(
        doc.name || doc.file?.name || "Uploaded image",
        imagePreviewUrl(doc),
      ),
    ),
    ...wizardSelectedFiles.map((file, index) =>
      imagePreviewCard(file.name, wizardSelectedPreviews[index] || ""),
    ),
  ].join("");
  return `<div class="customer-stepper" aria-label="Load request steps"><button type="button" data-step-target="1" aria-current="${wizardStep === 1}">1. Route</button><button type="button" data-step-target="2" aria-current="${wizardStep === 2}">2. Cargo</button><button type="button" data-step-target="3" aria-current="${wizardStep === 3}">3. Pricing</button></div><form id="load-wizard" class="card customer-card" novalidate><section data-wizard-step="1" ${wizardStep === 1 ? "" : "hidden"}><h2>Route and schedule</h2><p class="muted">Tell us where and when the shipment should move.</p><div class="customer-form-grid">${wizardField("Pickup location *", "origin", values.origin || "", "text", 'required autocomplete="street-address" placeholder="City, state and address"')}${wizardField("Delivery location *", "destination", values.destination || "", "text", 'required placeholder="City, state and address"')}${wizardField("Pickup date *", "pickupDate", values.pickupDate || "", "date", `required min="${today}"`)}${wizardField("Pickup contact name", "pickupContactName", values.pickupContactName || "")}${wizardField("Pickup contact phone", "pickupContactPhone", values.pickupContactPhone || "", "tel", 'placeholder="+234…"')}${wizardField("Delivery contact name", "deliveryContactName", values.deliveryContactName || "")}${wizardField("Delivery contact phone", "deliveryContactPhone", values.deliveryContactPhone || "", "tel", 'placeholder="+234…"')}</div></section><section data-wizard-step="2" ${wizardStep === 2 ? "" : "hidden"}><h2>Cargo and vehicle</h2><p class="muted">Provide accurate cargo details so Operations can recommend a suitable vehicle.</p><div class="customer-form-grid"><label class="field"><span>Cargo category *</span><select name="cargoType" required><option value="">Select category</option>${["General cargo", "Electronics", "Building materials", "FMCG", "Textiles", "Machinery", "Furniture", "Other"].map((v) => `<option ${values.cargoType === v ? "selected" : ""}>${v}</option>`).join("")}</select></label>${wizardField("Cargo description *", "cargo", values.cargo || "", "text", 'required placeholder="Items, quantity, packaging"')}${wizardField("Weight (kg) *", "weightKg", values.weightKg || "", "number", 'required min="1" max="100000" step="1"')}${wizardField("Length (cm)", "lengthCm", values.lengthCm || "", "number", 'min="0" step="1"')}${wizardField("Width (cm)", "widthCm", values.widthCm || "", "number", 'min="0" step="1"')}${wizardField("Height (cm)", "heightCm", values.heightCm || "", "number", 'min="0" step="1"')}<label class="field"><span>Vehicle requirement *</span><select name="vehicleType" required><option value="">Select or request recommendation</option>${["Let Operations recommend", "5-ton van", "10-ton box truck", "20-ton flatbed", "40-ft trailer", "Delivery bike"].map((v) => `<option ${values.vehicleType === v ? "selected" : ""}>${v}</option>`).join("")}</select></label><label class="field field--wide"><span>Handling notes</span><textarea name="notes" rows="3" placeholder="Fragile, loading access, temperature requirements…">${e(values.notes || "")}</textarea></label><label class="field field--wide"><span>Photos or supporting documents</span><input type="file" name="attachments" accept="image/jpeg,image/png,application/pdf" multiple data-upload-files><small>JPG, PNG or PDF; up to 10 MB per file. Uploads are validated again by the server.</small><span class="small muted" data-file-list>${fileNames.map(e).join(", ")}</span><div class="customer-upload-previews" data-image-previews>${previews}</div></label></div></section><section data-wizard-step="3" ${wizardStep === 3 ? "" : "hidden"}><h2>Pricing preference</h2><p class="muted">This is a request, not a confirmed price or booking.</p><div class="customer-form-grid"><label class="field"><span>How would you like to proceed? *</span><select name="pricingPreference" required><option value="">Choose one</option><option value="request_quote" ${!values.pricingPreference || values.pricingPreference === "request_quote" ? "selected" : ""}>Request a formal quotation</option><option value="budget" ${values.pricingPreference === "budget" ? "selected" : ""}>Share my target budget</option></select></label>${wizardField("Target budget (NGN)", "budgetAmount", values.budgetAmount || "", "number", 'min="0" step="100"')}${wizardField("Currency", "currency", values.currency || "NGN", "text", 'readonly aria-readonly="true"')}</div><div class="alert alert--info" style="margin-top:16px">Operations will review the request and issue a formal quotation. No price, assignment or shipment is confirmed by submitting this form.</div></section><div class="customer-form-actions"><button type="button" class="btn btn--secondary" data-action="wizard-back" ${wizardStep === 1 ? "disabled" : ""}>Back</button><div class="customer-row-actions"><button type="button" class="btn btn--secondary" data-action="wizard-save-draft">Save draft</button>${wizardStep < 3 ? `<button type="button" class="btn btn--primary" data-action="wizard-next">Continue</button>` : `<button type="submit" class="btn btn--primary">Submit load request</button>`}</div></div></form>`;
}
async function renderPostLoad() {
  const editId = getQueryParam("edit"),
    duplicateId = getQueryParam("duplicate");
  if (editId || duplicateId) {
    const id = editId || duplicateId,
      source = `${editId ? "edit" : "duplicate"}:${id}`;
    if (wizardLoadedSource !== source) {
      const response = await api.getLoad(id),
        load = response.data;
      if (editId && load.status !== "draft")
        return `<div class="alert alert--warning">Only a draft load can be edited. <a class="link" href="load-details.html?id=${ownedId(load.id)}">View load details</a></div>`;
      wizardLoadedSource = source;
      wizardEditId = editId || null;
      wizardValues = duplicateId ? { ...load, documents: [] } : load;
      wizardSelectedFiles = [];
      wizardSelectedPreviews = [];
      wizardPreviewPromise = Promise.resolve();
    }
    const form = wizardMarkup(wizardValues);
    return `${duplicateId ? '<div class="alert alert--info">This is a copy of the selected load. Review the details before saving.</div>' : ""}${form}`;
  }
  if (wizardLoadedSource !== "new") {
    wizardStep = 1;
    wizardPendingLoadId = null;
    wizardPendingFiles = [];
    wizardPendingPreviews = [];
    wizardSelectedFiles = [];
    wizardSelectedPreviews = [];
    wizardPreviewPromise = Promise.resolve();
    wizardValues = {};
    wizardEditId = null;
    wizardLoadedSource = "new";
  }
  return wizardMarkup(wizardValues);
}

async function renderLoadDetails() {
  const id = getQueryParam("id");
  if (!id)
    return errorState(
      "No load was selected. Return to My Loads and open a load you own.",
    );
  const [response, shipments, quotes, conversations] = await Promise.all([
    api.getLoad(id),
    getAll(api.listShipments),
    getAll(api.listQuotations),
    getAll(api.listConversations),
  ]);
  const load = response.data,
    shipment = shipments.find((item) => item.loadId === load.id),
    offers = quotes.filter((item) => item.loadId === load.id);
  const conversation = conversations.find((item) => item.loadId === load.id);
  const documents = load.documents || [];
  const actions =
    load.status === "draft"
      ? `<a class="btn btn--secondary" href="post-load.html?edit=${ownedId(load.id)}">Edit draft</a><button class="btn btn--danger" type="button" data-action="delete-draft" data-id="${e(load.id)}">Delete draft</button>`
      : ["submitted", "under_review", "negotiating"].includes(load.status)
        ? `<button class="btn btn--danger" type="button" data-action="cancel-load" data-id="${e(load.id)}">Cancel load</button>`
        : "";
  const tabs = [
    ["overview", "Overview"],
    ["cargo", "Cargo"],
    ["route", "Route"],
    ["quotations", "Quotations"],
    ["messages", "Messages"],
    ["documents", "Documents"],
    ["activity", "Activity"],
  ];
  const panelContent = {
    overview: `<div class="customer-grid-two">${panel("Load summary", `<dl class="customer-definition-list"><dt>Reference</dt><dd>${e(load.reference)}</dd><dt>Load status</dt><dd>${statusBadge(load.status)}</dd><dt>Pickup date</dt><dd>${dateLabel(load.pickupDate)}</dd><dt>Created</dt><dd>${formatDateTime(load.createdAt)}</dd><dt>Currency</dt><dd>${e(load.currency || "NGN")}</dd></dl>`)}${panel("Shipment", shipment ? `<p>${e(shipment.reference)} · ${statusBadge(shipment.status)}</p><p class="muted">${e(shipment.origin)} → ${e(shipment.destination)}</p><a class="btn btn--secondary" href="tracking.html?id=${ownedId(shipment.id)}">Open tracking</a>` : emptyState("Not converted to shipment", "A submitted load request is not a shipment until Operations confirms the booking."))}</div>`,
    cargo: panel(
      "Cargo and vehicle",
      `<dl class="customer-definition-list"><dt>Description</dt><dd>${e(load.cargo || load.cargoType || "—")}</dd><dt>Category</dt><dd>${e(load.cargoType || "—")}</dd><dt>Weight</dt><dd>${Number(load.weightKg || 0).toLocaleString()} kg</dd><dt>Dimensions</dt><dd>${[load.lengthCm, load.widthCm, load.heightCm].some(Boolean) ? `${e(load.lengthCm || "—")} × ${e(load.widthCm || "—")} × ${e(load.heightCm || "—")} cm` : "Not provided"}</dd><dt>Requested vehicle</dt><dd>${e(load.vehicleType || "—")}</dd><dt>Handling notes</dt><dd>${e(load.notes || "—")}</dd></dl>`,
    ),
    route: panel(
      "Route and schedule",
      `<dl class="customer-definition-list"><dt>Pickup</dt><dd>${e(load.origin)}</dd><dt>Pickup contact</dt><dd>${e(load.pickupContactName || "Not provided")} · ${e(load.pickupContactPhone || "")}</dd><dt>Destination</dt><dd>${e(load.destination)}</dd><dt>Delivery contact</dt><dd>${e(load.deliveryContactName || "Not provided")} · ${e(load.deliveryContactPhone || "")}</dd><dt>Pickup date</dt><dd>${dateLabel(load.pickupDate)}</dd><dt>Pricing preference</dt><dd>${e((load.pricingPreference || "request_quote").replaceAll("_", " "))}</dd></dl>`,
    ),
    quotations: panel(
      "Quotations",
      offers.length
        ? offers
            .map(
              (q) =>
                `<a class="customer-list-row" href="quotations.html"><span><strong>${e(q.id)}</strong><small>${formatCurrency(q.amount, q.currency)} · ${e(q.vehicleType || "Vehicle TBC")}</small></span>${statusBadge(q.status)}</a>`,
            )
            .join("")
        : emptyState(
            "No offers yet",
            "Formal offers from Operations will appear here.",
          ),
    ),
    messages: panel(
      "Messages",
      conversation
        ? `<p>Conversation for ${e(load.reference)} is available.</p><a class="btn btn--secondary" href="messages.html?conversation=${ownedId(conversation.id)}">Open conversation</a>`
        : `<p>No conversation is linked to this load yet.</p><a class="btn btn--secondary" href="messages.html?new=1&amp;load=${ownedId(load.id)}">Start a conversation</a>`,
    ),
    documents: panel(
      "Documents",
      documents.length
        ? `<div class="customer-document-grid">${documents.map(loadDocumentCard).join("")}</div>`
        : emptyState(
            "No documents",
            "No files have been attached to this load.",
          ),
    ),
    activity: panel(
      "Load activity",
      `<ol class="customer-timeline"><li><span class="customer-timeline__dot"></span><div><strong>Load ${e(load.status)}</strong><time>${formatDateTime(load.updatedAt || load.createdAt)}</time></div></li><li><span class="customer-timeline__dot"></span><div><strong>Load request created</strong><time>${formatDateTime(load.createdAt)}</time></div></li></ol><p class="small muted">This activity timeline contains only events provided by the API.</p>`,
    ),
  };
  activeLoadTab = "overview";
  return `<div class="customer-detail-toolbar">${actions}<button type="button" class="btn btn--secondary" data-action="duplicate-load" data-id="${e(load.id)}">Duplicate</button>${shipment ? `<a class="btn btn--primary" href="tracking.html?id=${ownedId(shipment.id)}">Track shipment</a>` : ""}</div><div class="tabs customer-detail-tabs" role="tablist" aria-label="Load details">${tabs.map(([id, label]) => `<button type="button" role="tab" data-load-tab="${id}" aria-selected="${id === "overview"}" aria-controls="load-panel-${id}">${label}</button>`).join("")}</div>${tabs.map(([id]) => `<section id="load-panel-${id}" role="tabpanel" data-load-tab-panel="${id}" ${id === "overview" ? "" : "hidden"}>${panelContent[id]}</section>`).join("")}<p class="small muted customer-disclaimer">Demo records and actions are simulated. No live location is generated.</p>`;
}

async function renderQuotations() {
  const quotes = await getAll(api.listQuotations);
  if (!quotes.length)
    return emptyState(
      "No quotations yet",
      "Once Operations issues an offer for one of your loads, it will appear here.",
      "<a class='btn btn--primary' href='loads.html'>View loads</a>",
    );
  const cards = quotes
    .map(
      (q) =>
        `<article class="card customer-quote-card"><div class="customer-quote-card__head"><div><p class="eyebrow">${detailLink({ id: q.loadId, reference: q.loadReference || "Load" })}</p><h2>${formatCurrency(q.amount, q.currency)}</h2></div>${statusBadge(q.status)}</div><div class="customer-quote-facts"><span><small>Vehicle</small><strong>${e(q.vehicleType || "To be confirmed")}</strong></span><span><small>Estimated delivery</small><strong>${e(q.etaDays || "—")} days</strong></span><span><small>Offer expires</small><strong>${dateLabel(q.expiry)}</strong></span></div>${q.termsLocked ? '<div class="alert alert--success">Accepted terms are locked and preserved.</div>' : ["pending", "countered"].includes(q.status) ? `<div class="customer-quote-actions"><button class="btn btn--primary" type="button" data-action="accept-quote" data-id="${e(q.id)}">Accept offer</button><button class="btn btn--danger" type="button" data-action="reject-quote" data-id="${e(q.id)}">Reject</button></div><details class="customer-inline-action"><summary>Make a counter-offer</summary><form data-quote-form data-quote-id="${e(q.id)}" data-quote-action="counter"><label class="field"><span>Counter amount (${e(q.currency)})</span><input name="amount" type="number" min="1" step="1" required></label><label class="field"><span>Message</span><textarea name="message" rows="2"></textarea></label><button class="btn btn--secondary">Send counter-offer</button></form></details><details class="customer-inline-action"><summary>Ask a question</summary><form data-quote-form data-quote-id="${e(q.id)}" data-quote-action="question"><label class="field"><span>Message to Operations</span><textarea name="message" rows="2" required></textarea></label><button class="btn btn--secondary">Send question</button></form></details>` : `<p class="small muted">This offer can no longer be changed.</p>`}<p class="small muted">Offer ID ${e(q.id)} · Amount ${formatCurrency(q.amount, q.currency)} · simulated development record</p></article>`,
    )
    .join("");
  return `<div class="customer-quote-grid">${cards}</div><div class="alert alert--info">Accepting an offer records your decision; it does not confirm payment or dispatch. Final booking and shipment status depend on Operations and server confirmation.</div>`;
}

async function renderTracking(shipmentsSnapshot = null) {
  const shipments = shipmentsSnapshot || (await getAll(api.listShipments));
  if (!shipments.length)
    return emptyState(
      "No shipments to track",
      "Booked loads appear here when they have a confirmed shipment record.",
      "<a class='btn btn--secondary' href='loads.html'>View loads</a>",
    );
  const selectedId = getQueryParam("id") || shipments[0].id;
  const selected =
    shipments.find((item) => item.id === selectedId) || shipments[0];
  const select = shipments
    .map(
      (item) =>
        `<option value="${e(item.id)}" ${item.id === selected.id ? "selected" : ""}>${e(item.reference)} · ${e(item.origin)} → ${e(item.destination)}</option>`,
    )
    .join("");
  const events = [...(selected.timeline || [])].sort(
    (a, b) => new Date(b.at) - new Date(a.at),
  );
  return `<div class="customer-tracking-select"><label class="field"><span>Shipment</span><select name="tracking-shipment">${select}</select></label>${statusBadge(selected.status)}</div><div class="customer-grid-two"><section class="card customer-map-placeholder"><p class="eyebrow">Map integration placeholder</p><div class="customer-route-line"><span>${e(selected.origin)}</span><i aria-hidden="true"></i><span>${e(selected.destination)}</span></div><p class="muted">No live map or GPS position is connected in this build. The route and event history below come from labelled mock data.</p><p class="small">Last recorded event: ${formatDateTime(selected.lastUpdate)}</p></section>${panel("Shipment details", `<dl class="customer-definition-list"><dt>Shipment reference</dt><dd>${e(selected.reference)}</dd><dt>Tracking reference</dt><dd>${e(selected.trackingId || "—")}</dd><dt>Shipment status</dt><dd>${statusBadge(selected.status)}</dd><dt>Origin</dt><dd>${e(selected.origin)}</dd><dt>Destination</dt><dd>${e(selected.destination)}</dd><dt>Estimated delivery</dt><dd>${selected.eta ? formatDateTime(selected.eta) : "Not available"}</dd></dl>`)}</div>${panel("Shipment timeline", events.length ? `<ol class="customer-timeline">${events.map((ev) => `<li><span class="customer-timeline__dot"></span><div><strong>${e(ev.label)}</strong><time>${formatDateTime(ev.at)}</time></div></li>`).join("")}</ol>` : emptyState("No timeline events", "Events will appear after the backend records shipment milestones."))}<p class="small muted customer-disclaimer">Tracking data shown here is simulated. This page does not create, estimate or fabricate a current location.</p>`;
}

async function renderMessages() {
  const conversations = await getAll(api.listConversations);
  updateUnreadMessageBadge(conversations);
  const quotations = await getAll(api.listQuotations);
  const selectedId = getQueryParam("conversation") || conversations[0]?.id;
  const selected = conversations.find((item) => item.id === selectedId);
  const requestedLoad = getQueryParam("load") || "";
  const newForm = `<form id="new-conversation-form" class="card customer-card"><h2>Start a conversation</h2><div class="customer-form-grid"><label class="field"><span>Related load *</span><select name="loadId" required><option value="">Choose a load</option>${(await getAll(api.listLoads)).map((load) => `<option value="${e(load.id)}" ${load.id === requestedLoad ? "selected" : ""}>${e(load.reference)} · ${e(load.origin)} → ${e(load.destination)}</option>`).join("")}</select></label><label class="field"><span>Subject</span><input name="subject" maxlength="120" placeholder="What can Operations help with?"></label><label class="field field--wide"><span>Message *</span><textarea name="message" rows="3" required></textarea></label></div><button class="btn btn--primary">Create conversation</button></form>`;
  if (!selected)
    return `${newForm}${emptyState("No conversations yet", "Start a conversation linked to one of your loads.")}`;
  const response = await api.listMessages(selected.id, {
    page: 1,
    pageSize: 100,
  });
  const messages = response.data?.items || [];
  if (Number(selected.unreadCount) > 0) {
    await api.markConversationRead(selected.id);
    selected.unreadCount = 0;
  }
  updateUnreadMessageBadge(conversations);
  const thread = messages.length
    ? orderChatMessages(messages)
        .map((msg) => {
          const offer = quotations.find((item) => item.id === msg.offerId);
          const offerCard = offer
            ? `<div class="customer-message-offer"><strong>Quotation ${e(offer.id)}</strong><span>${formatCurrency(offer.amount, offer.currency)} · ${e(offer.vehicleType || "Vehicle to be confirmed")}</span><span>${e(offer.etaDays || "—")} day(s) estimated · Expires ${dateLabel(offer.expiry)}</span><a class="btn btn--sm btn--secondary" href="quotations.html">Review offer</a></div>`
            : "";
          const attachment = msg.attachment
            ? `<div class="customer-message-attachment">Attachment: ${e(msg.attachment.name || "File")} · ${Math.ceil(Number(msg.attachment.size || 0) / 1024)} KB</div>`
            : "";
          return `<article class="customer-message chat-bubble ${msg.senderType === "customer" ? "customer-message--mine chat-bubble--outgoing" : ""}"><div class="customer-message__meta chat-bubble__meta"><strong>${e(msg.senderName || msg.senderType)}</strong><time>${formatDateTime(msg.createdAt)}</time></div><p>${e(msg.body)}</p>${offerCard}${attachment}${msg.simulated ? '<small class="muted">Demo message</small>' : ""}</article>`;
        })
        .join("")
    : emptyState("No messages", "Send a message to this conversation.");
  const list = conversations
    .map(
      (c) =>
        `<a class="customer-conversation chat-list-item ${c.id === selected.id ? "is-active" : ""}" data-conversation-search="${e(`${c.subject} ${c.loadReference || ""}`.toLowerCase())}" href="messages.html?conversation=${ownedId(c.id)}"><span class="chat-avatar">${e((c.subject || "C").trim().charAt(0).toUpperCase())}</span><span class="chat-list-item__copy"><strong>${e(c.subject)}</strong><span>${e(c.loadReference || "Load")}</span><small>${formatDateTime(c.updatedAt)}</small></span>${chatUnreadBadge(c.unreadCount)}</a>`,
    )
    .join("");
  return `<div class="customer-messages-layout chat-workspace"><aside class="card customer-conversations chat-sidebar" aria-label="Conversations"><div class="chat-sidebar__head customer-card__head"><h2>Conversations</h2><a class="btn btn--sm btn--secondary" href="messages.html?new=1">New</a></div><label class="field customer-conversation-search chat-inbox-search"><span>Search conversations</span><input type="search" data-message-search placeholder="Subject or load reference"></label>${list}</aside><section class="card customer-thread chat-thread"><header class="customer-card__head chat-thread__head"><div class="chat-avatar">${e((selected.subject || "C").trim().charAt(0).toUpperCase())}</div><div><h2>${e(selected.subject)}</h2><p>${e(selected.loadReference || "")}</p></div></header><div class="customer-message-list chat-message-stream">${thread}</div><form id="send-message-form" data-conversation-id="${e(selected.id)}" class="customer-message-compose chat-compose"><label class="sr-only" for="customer-message-body">Message</label><textarea id="customer-message-body" name="body" rows="2" placeholder="Write a message..." required></textarea><label class="sr-only" for="customer-message-attachment">Attachment (optional)</label><input id="customer-message-attachment" type="file" name="attachment" accept="image/jpeg,image/png,application/pdf"><button class="btn btn--primary">Send</button></form></section></div>${getQueryParam("new") === "1" ? newForm : ""}`;
}

async function renderWallet() {
  const [invoices, payments] = await Promise.all([
    getAll(api.listInvoices),
    getAll(api.listPayments),
  ]);
  const outstanding = invoices
    .filter((item) => item.status !== "paid")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const invoiceRows = invoices.length
    ? invoices
        .map(
          (i) =>
            `<tr><td><a class="link" href="invoices.html?id=${ownedId(i.id)}">${e(i.number)}</a></td><td>${e(i.loadId || "—")}</td><td>${formatCurrency(i.amount, i.currency)}</td><td>${dateLabel(i.dueDate)}</td><td>${statusBadge(i.status)}</td><td>${i.status !== "paid" ? `<button class="btn btn--sm btn--primary" type="button" data-action="initiate-payment" data-id="${e(i.id)}">Request payment</button>` : "—"}</td></tr>`,
        )
        .join("")
    : tableState("No invoices found.");
  const paymentRows = payments.length
    ? payments
        .map(
          (p) =>
            `<tr><td>${e(p.reference || p.id)}</td><td>${e(p.invoiceId)}</td><td>${formatCurrency(p.amount, p.currency)}</td><td>${formatDateTime(p.createdAt)}</td><td>${statusBadge(p.status)}</td></tr>`,
        )
        .join("")
    : tableState("No payment requests have been initiated.");
  return `<div class="customer-kpis customer-kpis--three"><article class="card"><span>Outstanding invoices</span><strong>${formatCurrency(outstanding, "NGN")}</strong><small>Calculated from unpaid mock invoices; not a wallet balance.</small></article><article class="card"><span>Payment requests</span><strong>${payments.length}</strong><small>Status is server/provider-confirmed in production.</small></article><article class="card"><span>Wallet balance</span><strong>Not available</strong><small>No reconciled wallet ledger is connected.</small></article></div>${panel("Invoices due", `<div class="table-wrap"><table class="data"><thead><tr><th>Invoice</th><th>Load</th><th>Amount</th><th>Due</th><th>Payment status</th><th>Action</th></tr></thead><tbody>${invoiceRows}</tbody></table></div>`)}${panel("Payment history", `<div class="table-wrap"><table class="data"><thead><tr><th>Reference</th><th>Invoice</th><th>Amount</th><th>Initiated</th><th>Payment status</th></tr></thead><tbody>${paymentRows}</tbody></table></div>`)}<div class="alert alert--warning">Payment requests remain pending until confirmed by the payment provider and backend. This mock portal cannot take payment or mark an invoice paid.</div>`;
}

function printInvoice(invoice) {
  const rows = (invoice.items || [])
    .map(
      (item) =>
        `<tr><td>${e(item.description)}</td><td>${e(item.quantity || 1)}</td><td>${formatCurrency(item.unitAmount || 0, invoice.currency)}</td></tr>`,
    )
    .join("");
  const popup = window.open("about:blank", "_blank", "width=800,height=700");
  if (!popup) {
    announce("Allow pop-ups to print this invoice.", "warning");
    return;
  }
  popup.opener = null;
  popup.document.write(
    `<!doctype html><html><head><title>${e(invoice.number)}</title><style>body{font:16px Arial,sans-serif;max-width:760px;margin:40px auto;color:#10243a}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{text-align:left;padding:12px;border-bottom:1px solid #ddd}.total{font-size:22px;font-weight:bold}.muted{color:#607080}</style></head><body><h1>LoadBoard Invoice</h1><p>Invoice ${e(invoice.number)}</p><p>${e(invoice.customerName || currentUser.organisation || currentUser.fullName)}</p><p class="muted">Issued ${dateLabel(invoice.issuedAt)} · Due ${dateLabel(invoice.dueDate)} · ${e(invoice.status)}</p><table><thead><tr><th>Description</th><th>Qty</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><p class="total">Total: ${formatCurrency(invoice.amount, invoice.currency)}</p><p class="muted">Mock invoice details for development. This is not a tax invoice or payment receipt.</p><script>window.onload=function(){window.print()}</script></body></html>`,
  );
  popup.document.close();
}
async function renderInvoices() {
  const invoices = await getAll(api.listInvoices);
  const selectedId = getQueryParam("id");
  if (selectedId) {
    const response = await api.getInvoice(selectedId),
      invoice = response.data;
    return `<div class="customer-detail-toolbar"><button class="btn btn--primary" type="button" data-action="print-invoice" data-id="${e(invoice.id)}">Print / Save PDF</button><a class="btn btn--secondary" href="wallet.html">Wallet & Payments</a></div><div class="customer-grid-two">${panel("Invoice details", `<dl class="customer-definition-list"><dt>Invoice number</dt><dd>${e(invoice.number)}</dd><dt>Status</dt><dd>${statusBadge(invoice.status)}</dd><dt>Issued</dt><dd>${dateLabel(invoice.issuedAt)}</dd><dt>Due date</dt><dd>${dateLabel(invoice.dueDate)}</dd><dt>Currency</dt><dd>${e(invoice.currency)}</dd><dt>Total</dt><dd>${formatCurrency(invoice.amount, invoice.currency)}</dd></dl>`)}${panel("Line items", `<div class="table-wrap"><table class="data"><thead><tr><th>Description</th><th>Quantity</th><th>Unit amount</th></tr></thead><tbody>${(invoice.items || []).map((item) => `<tr><td>${e(item.description)}</td><td>${e(item.quantity || 1)}</td><td>${formatCurrency(item.unitAmount || 0, invoice.currency)}</td></tr>`).join("")}</tbody></table></div>`)}</div><p class="small muted">The print view is generated from authorized invoice details. It is not a provider-issued receipt.</p>`;
  }
  if (!invoices.length)
    return emptyState(
      "No invoices yet",
      "Invoices will appear here after the company issues one for your shipment.",
    );
  return `<section class="card customer-card"><div class="table-wrap"><table class="data"><thead><tr><th>Invoice</th><th>Load / Shipment</th><th>Amount</th><th>Issued</th><th>Due</th><th>Status</th><th></th></tr></thead><tbody>${invoices.map((i) => `<tr><td><a class="link" href="invoices.html?id=${ownedId(i.id)}">${e(i.number)}</a></td><td>${e(i.loadId || i.shipmentId || "—")}</td><td>${formatCurrency(i.amount, i.currency)}</td><td>${dateLabel(i.issuedAt)}</td><td>${dateLabel(i.dueDate)}</td><td>${statusBadge(i.status)}</td><td><button class="btn btn--sm btn--secondary" type="button" data-action="print-invoice" data-id="${e(i.id)}">Print / Save PDF</button></td></tr>`).join("")}</tbody></table></div></section>`;
}

async function renderDisputes() {
  const [cases, loads] = await Promise.all([
    getAll(api.listDisputes),
    getAll(api.listLoads),
  ]);
  const rows = cases.length
    ? cases
        .map(
          (item) =>
            `<tr><td>${e(item.reference)}</td><td>${e(item.subject || item.category || "Support request")}</td><td>${e(item.loadReference || "—")}</td><td>${statusBadge(item.status)}</td><td>${formatDateTime(item.createdAt)}</td><td>${(item.documents || []).length} file(s)</td></tr>`,
        )
        .join("")
    : tableState("No support cases yet.");
  return `<form id="support-form" class="card customer-card"><h2>Create a support case</h2><p class="muted">Report a shipment issue, request help or submit a damage claim. Case creation is simulated in this build.</p><div class="customer-form-grid"><label class="field"><span>Related load (optional)</span><select name="loadId"><option value="">Not linked to a load</option>${loads.map((item) => `<option value="${e(item.id)}">${e(item.reference)} · ${e(item.origin)} → ${e(item.destination)}</option>`).join("")}</select></label><label class="field"><span>Issue type *</span><select name="category" required><option value="">Select type</option><option value="support">General support</option><option value="shipment_issue">Shipment issue</option><option value="damage_claim">Damage claim</option><option value="billing">Billing question</option></select></label><label class="field field--wide"><span>Subject *</span><input name="subject" maxlength="120" required></label><label class="field field--wide"><span>Details *</span><textarea name="description" rows="4" required minlength="10"></textarea></label><label class="field field--wide"><span>Evidence (optional)</span><input type="file" name="attachments" accept="image/jpeg,image/png,application/pdf" multiple data-upload-files><small>JPG, PNG or PDF; up to 10 MB each.</small></label></div><button class="btn btn--primary">Submit case</button></form>${panel("Your support cases", `<div class="table-wrap"><table class="data"><thead><tr><th>Case</th><th>Subject</th><th>Related load</th><th>Status</th><th>Created</th><th>Attachments</th></tr></thead><tbody>${rows}</tbody></table></div>`)}`;
}

async function renderSettings() {
  const [profileResponse, addressResponse] = await Promise.all([
    api.getCustomerProfile(),
    api.listAddresses(),
  ]);
  const addresses = addressResponse.data || [];
  const profile = profileResponse.data || {},
    prefs = profile.notificationPreferences || {};
  const addressRows = addresses.length
    ? addresses
        .map(
          (a) =>
            `<div class="customer-address-item"><div class="customer-list-row"><span><strong>${e(a.label)}</strong><small>${e(a.address)} · ${e(a.contactName || "")} · ${e(a.phone || "")}</small></span><span class="customer-row-actions">${a.isDefault ? '<span class="badge badge--success">Default</span>' : ""}<button type="button" class="btn btn--sm btn--danger" data-action="delete-address" data-id="${e(a.id)}">Remove</button></span></div><details class="customer-inline-action"><summary>Edit address</summary><form data-address-edit data-id="${e(a.id)}" class="customer-address-form"><div class="customer-form-grid">${wizardField("Label *", "label", a.label || "", "text", "required")}${wizardField("Contact name", "contactName", a.contactName || "")}${wizardField("Phone", "phone", a.phone || "", "tel")}<label class="field field--wide"><span>Address *</span><textarea name="address" rows="2" required>${e(a.address || "")}</textarea></label><label class="customer-checkbox"><input type="checkbox" name="isDefault" ${a.isDefault ? "checked" : ""}><span>Set as default</span></label></div><button class="btn btn--secondary">Save address</button></form></details></div>`,
        )
        .join("")
    : emptyState(
        "No saved addresses",
        "Save pickup and delivery addresses for quicker load requests.",
      );
  return `<form id="profile-form" class="card customer-card"><h2>Personal and organisation details</h2><div class="customer-form-grid">${wizardField("Full name *", "fullName", profile.fullName || currentUser.fullName || "", "text", "required")}${wizardField("Email", "email", profile.email || currentUser.email || "", "email", "readonly aria-readonly=true")}${wizardField("Phone", "phone", profile.phone || currentUser.phone || "", "tel")}${wizardField("Organisation", "organization", profile.organization || currentUser.organisation || "", "text", "readonly aria-readonly=true")}</div><p class="small muted">Email and organisation membership are managed by the account administrator.</p><button class="btn btn--primary">Save profile</button></form><form id="preferences-form" class="card customer-card"><h2>Notification preferences</h2><div class="customer-preferences">${[
    ["email", "Email notifications"],
    ["sms", "SMS notifications"],
    ["shipmentUpdates", "Shipment updates"],
    ["marketing", "Product announcements"],
  ]
    .map(
      ([key, label]) =>
        `<label><input type="checkbox" name="${key}" ${prefs[key] ? "checked" : ""}><span>${label}</span></label>`,
    )
    .join(
      "",
    )}</div><button class="btn btn--secondary">Save preferences</button></form>${panel("Saved addresses", `${addressRows}<form id="address-form" class="customer-address-form"><h3>Add address</h3><div class="customer-form-grid">${wizardField("Label *", "label", "", "text", "required")}${wizardField("Contact name", "contactName", profile.fullName || "")}${wizardField("Phone", "phone", profile.phone || "", "tel")}<label class="field field--wide"><span>Address *</span><textarea name="address" rows="2" required></textarea></label><label class="customer-checkbox"><input type="checkbox" name="isDefault"><span>Set as default</span></label></div><button class="btn btn--secondary">Save address</button></form>`)}`;
}

async function uploadSelectedFiles(
  upload,
  files,
  previews = [],
  includePreview = false,
) {
  const validationError = validateSelectedFiles(files);
  if (validationError) throw new Error(validationError);
  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    const form = new FormData();
    form.append("file", file, file.name);
    if (CONFIG.useMock && includePreview && previews[index])
      form.append("previewDataUrl", previews[index]);
    await upload(form);
  }
}

function validateSelectedFiles(files) {
  for (const file of files) {
    if (file.size > 10 * 1024 * 1024)
      return `${file.name} is larger than 10 MB.`;
    if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type))
      return `${file.name} must be a JPG, PNG or PDF file.`;
  }
  return "";
}

async function handleSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.id === "load-wizard") {
    event.preventDefault();
    await submitWizard(form);
    return;
  }
  if (form.matches("[data-quote-form]")) {
    event.preventDefault();
    const data = formDataObject(form);
    await runAction(async () => {
      const result = await api.quotationAction(form.dataset.quoteId, {
        action: form.dataset.quoteAction,
        amount: data.amount,
        message: data.message,
      });
      announce(result.message || "Your response was recorded.", "success");
      await renderPage();
    });
    return;
  }
  if (form.id === "new-conversation-form") {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = formDataObject(form);
    await runAction(async () => {
      const result = await api.createConversation(data);
      location.href = `messages.html?conversation=${ownedId(result.data.id)}`;
    });
    return;
  }
  if (form.id === "send-message-form") {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const input = new FormData(form);
    const attachment = form.elements.attachment.files[0];
    if (attachment) {
      const validationError = validateSelectedFiles([attachment]);
      if (validationError) {
        announce(validationError, "danger");
        return;
      }
    } else input.delete("attachment");
    await runAction(async () => {
      await api.sendMessage(form.dataset.conversationId, input);
      announce("Message submitted. No staff response is simulated.", "success");
      await renderPage();
    });
    return;
  }
  if (form.id === "support-form") {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = formDataObject(form),
      files = [...(form.querySelector('[name="attachments"]')?.files || [])];
    const validationError = validateSelectedFiles(files);
    if (validationError) {
      announce(validationError, "danger");
      return;
    }
    delete data.attachments;
    await runAction(async () => {
      const response = await api.createDispute(data);
      if (files.length) {
        try {
          await uploadSelectedFiles(
            (form) => api.documents.uploadDispute(response.data.id, form),
            files,
          );
        } catch (error) {
          announce(
            `Case ${response.data.reference} was created, but an attachment could not be uploaded: ${error.message}`,
            "warning",
          );
          await renderPage();
          return;
        }
      }
      announce(
        `Support case ${response.data.reference} created (mock).`,
        "success",
      );
      await renderPage();
    });
    return;
  }
  if (form.id === "profile-form") {
    event.preventDefault();
    const data = formDataObject(form);
    await runAction(async () => {
      await api.updateCustomerProfile(data);
      announce("Profile updated (mock).", "success");
      await renderPage();
    });
    return;
  }
  if (form.id === "preferences-form") {
    event.preventDefault();
    const data = Object.fromEntries(
      [...new FormData(form).keys()].map((key) => [key, true]),
    );
    for (const input of form.querySelectorAll('input[type="checkbox"]'))
      data[input.name] = input.checked;
    await runAction(async () => {
      await api.updateNotificationPreferences(data);
      announce("Notification preferences updated (mock).", "success");
      await renderPage();
    });
    return;
  }
  if (form.id === "address-form") {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = formDataObject(form);
    data.isDefault = form.elements.isDefault.checked;
    await runAction(async () => {
      await api.saveAddress(data);
      announce("Address saved (mock).", "success");
      await renderPage();
    });
    return;
  }
  if (form.matches("[data-address-edit]")) {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = formDataObject(form);
    data.isDefault = form.elements.isDefault.checked;
    await runAction(async () => {
      await api.updateAddress(form.dataset.id, data);
      announce("Address updated (mock).", "success");
      await renderPage();
    });
  }
}

async function submitWizard(form) {
  clearNotice();
  const files = wizardSelectedFiles;
  if (!wizardPendingLoadId) {
    await wizardPreviewPromise;
    const validationError = validateSelectedFiles(files);
    if (validationError) {
      announce(validationError, "danger");
      return;
    }
    const required = [...form.querySelectorAll("[required]")];
    const invalid = required.find((input) => !input.checkValidity());
    if (invalid) {
      const step = invalid.closest("[data-wizard-step]");
      if (step) {
        wizardStep = Number(step.dataset.wizardStep);
        await renderPage();
        const field = viewElement.querySelector(`[name="${invalid.name}"]`);
        field?.focus();
        field?.reportValidity();
      } else invalid.reportValidity();
      return;
    }
    const data = formDataObject(form);
    delete data.attachments;
    data.status = "submitted";
    data.documents = wizardValues.documents || [];
    wizardPendingFiles = files;
    wizardPendingPreviews = wizardSelectedPreviews;
    const response = await runAction(() =>
      wizardEditId ? api.updateLoad(wizardEditId, data) : api.createLoad(data),
    );
    if (!response) return;
    wizardPendingLoadId = response.data.id;
    wizardEditId = null;
    announce(
      `Load request ${response.data.reference} saved. Uploading attachments…`,
      "info",
    );
  }
  try {
    if (wizardPendingFiles.length) {
      await uploadSelectedFiles(
        (form) => api.documents.uploadLoad(wizardPendingLoadId, form),
        wizardPendingFiles,
        wizardPendingPreviews,
        true,
      );
      wizardPendingFiles = [];
      wizardPendingPreviews = [];
    }
    const response = await api.getLoad(wizardPendingLoadId);
    announce(
      `Load ${response.data.reference} saved as a request. Operations must review and confirm any quotation or booking.`,
      "success",
    );
    setTimeout(() => {
      location.href = `load-details.html?id=${ownedId(wizardPendingLoadId)}`;
    }, 700);
  } catch (error) {
    announce(
      `The load was saved, but an attachment upload failed: ${error.message}. Your submitted load will not be duplicated if you retry.`,
      "warning",
    );
  }
}

async function runAction(action, showError = true) {
  try {
    return await action();
  } catch (error) {
    if (showError) {
      announce(
        error?.message || "The action could not be completed.",
        "danger",
      );
      toastError(error?.message || "The action could not be completed.");
    }
    return null;
  }
}

async function handleClick(event) {
  const button = event.target.closest("[data-action]");
  if (button) {
    const action = button.dataset.action,
      id = button.dataset.id;
    if (action === "retry") {
      await renderPage();
      return;
    }
    if (action === "load-page") {
      loadListPage = Number(button.dataset.page) || 1;
      await renderPage();
      return;
    }
    if (action === "clear-load-filters") {
      loadListPage = 1;
      loadSearchValue = "";
      loadStatusValue = "";
      await renderPage();
      return;
    }
    if (action === "duplicate-load") {
      location.href = `post-load.html?duplicate=${ownedId(id)}`;
      return;
    }
    if (action === "delete-draft") {
      if (!window.confirm("Delete this draft? This cannot be undone.")) return;
      await runAction(async () => {
        await api.deleteLoad(id);
        announce("Draft deleted.", "success");
        await renderPage();
      });
      return;
    }
    if (action === "cancel-load") {
      if (
        !window.confirm(
          "Cancel this load request? The request history will be retained.",
        )
      )
        return;
      await runAction(async () => {
        await api.cancelLoad(id);
        announce("Load cancellation request recorded.", "success");
        await renderPage();
      });
      return;
    }
    if (action === "wizard-back") {
      wizardStep = Math.max(1, wizardStep - 1);
      await renderPage();
      return;
    }
    if (action === "wizard-next") {
      const step = viewElement.querySelector(
        `[data-wizard-step="${wizardStep}"]`,
      );
      const invalid = [...step.querySelectorAll("[required]")].find(
        (input) => !input.checkValidity(),
      );
      if (invalid) {
        invalid.reportValidity();
        return;
      }
      if (wizardStep === 1) {
        const form = viewElement.querySelector("#load-wizard");
        if (
          form.elements.origin.value.trim().toLowerCase() ===
          form.elements.destination.value.trim().toLowerCase()
        ) {
          form.elements.destination.setCustomValidity(
            "Destination must differ from pickup location.",
          );
          form.elements.destination.reportValidity();
          form.elements.destination.setCustomValidity("");
          return;
        }
      }
      wizardStep = Math.min(3, wizardStep + 1);
      await renderPage();
      return;
    }
    if (action === "wizard-save-draft") {
      const form = viewElement.querySelector("#load-wizard");
      const files = wizardSelectedFiles;
      const validationError = validateSelectedFiles(files);
      if (validationError) {
        announce(validationError, "danger");
        return;
      }
      const data = formDataObject(form);
      delete data.attachments;
      data.status = "draft";
      data.documents = wizardValues.documents || [];
      const response = await runAction(() =>
        wizardEditId
          ? api.updateLoad(wizardEditId, data)
          : wizardPendingLoadId
            ? api.updateLoad(wizardPendingLoadId, data)
            : api.createLoad(data),
      );
      if (!response) return;
      wizardPendingLoadId = null;
      wizardEditId = response.data.id;
      wizardLoadedSource = "new";
      wizardValues = { ...data };
      await wizardPreviewPromise;
      try {
        await uploadSelectedFiles(
          (form) => api.documents.uploadLoad(response.data.id, form),
          files,
          wizardSelectedPreviews,
          true,
        );
        wizardSelectedFiles = [];
        wizardSelectedPreviews = [];
        announce(`Draft ${response.data.reference} saved.`, "success");
      } catch (error) {
        announce(
          `Draft ${response.data.reference} was saved, but a file upload failed: ${error.message}`,
          "warning",
        );
      }
      return;
    }
    if (action === "accept-quote" || action === "reject-quote") {
      const verb = action === "accept-quote" ? "accept" : "reject";
      if (!window.confirm(`Are you sure you want to ${verb} this quotation?`))
        return;
      await runAction(async () => {
        await api.quotationAction(id, { action: verb });
        announce(
          `Offer ${verb}ed. The commercial record remains in quotation history.`,
          "success",
        );
        await renderPage();
      });
      return;
    }
    if (action === "initiate-payment") {
      if (
        !window.confirm(
          "Create a payment request for this invoice? The request will remain pending until provider confirmation.",
        )
      )
        return;
      await runAction(async () => {
        const result = await api.initiatePayment({ invoiceId: id });
        announce(
          `Payment request ${result.data.reference} created as pending confirmation. No payment has been confirmed.`,
          "warning",
        );
        await renderPage();
      });
      return;
    }
    if (action === "print-invoice") {
      await runAction(async () => {
        const result = await api.getInvoice(id);
        printInvoice(result.data);
      });
      return;
    }
    if (action === "delete-address") {
      if (!window.confirm("Remove this saved address?")) return;
      await runAction(async () => {
        await api.deleteAddress(id);
        announce("Address removed.", "success");
        await renderPage();
      });
      return;
    }
  }
  const stepButton = event.target.closest("[data-step-target]");
  if (stepButton) {
    const target = Number(stepButton.dataset.stepTarget);
    if (target <= wizardStep) {
      wizardStep = target;
      await renderPage();
    }
  }
  const loadTab = event.target.closest("[data-load-tab]");
  if (loadTab) {
    activeLoadTab = loadTab.dataset.loadTab;
    for (const tab of mainElement.querySelectorAll("[data-load-tab]"))
      tab.setAttribute("aria-selected", String(tab === loadTab));
    for (const section of mainElement.querySelectorAll("[data-load-tab-panel]"))
      section.hidden = section.dataset.loadTabPanel !== activeLoadTab;
  }
  const sortButton = event.target.closest("[data-sort]");
  if (sortButton) {
    const by = sortButton.dataset.sort;
    loadSort = {
      by,
      dir: loadSort.by === by && loadSort.dir === "asc" ? "desc" : "asc",
    };
    loadListPage = 1;
    await renderPage();
  }
}

async function handleInput(event) {
  if (event.target.matches("[data-message-search]")) {
    const term = event.target.value.trim().toLowerCase();
    for (const item of mainElement.querySelectorAll(
      "[data-conversation-search]",
    ))
      item.hidden = !item.dataset.conversationSearch.includes(term);
  }
  if (event.target.name === "load-search") {
    loadSearchValue = event.target.value;
    loadListPage = 1;
    clearTimeout(loadSearchTimer);
    loadSearchTimer = setTimeout(async () => {
      const field = mainElement.querySelector('[name="load-search"]'),
        selection = field?.selectionStart;
      await renderPage();
      const next = mainElement.querySelector('[name="load-search"]');
      if (next) {
        next.focus();
        if (selection !== null) next.setSelectionRange(selection, selection);
      }
    }, 250);
  }
  if (event.target.matches("[data-upload-files]")) {
    const files = [...event.target.files];
    wizardSelectedFiles = files;
    wizardSelectedPreviews = [];
    wizardPreviewPromise = Promise.all(
      files.map(async (file) => {
        try {
          return await createImagePreview(file);
        } catch (error) {
          announce(
            `Preview for ${file.name} is unavailable: ${error.message}`,
            "warning",
          );
          return "";
        }
      }),
    ).then((previews) => {
      if (wizardSelectedFiles !== files) return;
      wizardSelectedPreviews = previews;
      const container = viewElement.querySelector("[data-image-previews]");
      if (container)
        container.innerHTML = files
          .map((file, index) =>
            imagePreviewCard(file.name, previews[index] || ""),
          )
          .join("");
    });
    const label = viewElement.querySelector("[data-file-list]");
    if (label)
      label.textContent = files
        .map((file) => `${file.name} (${Math.ceil(file.size / 1024)} KB)`)
        .join(", ");
    const container = viewElement.querySelector("[data-image-previews]");
    if (container) container.innerHTML = "";
  }
  if (
    event.target.closest("#load-wizard") &&
    event.target.name &&
    event.target.type !== "file"
  )
    wizardValues = { ...wizardValues, [event.target.name]: event.target.value };
}
async function handleChange(event) {
  if (event.target.name === "load-status") {
    loadStatusValue = event.target.value;
    loadListPage = 1;
    await renderPage();
    return;
  }
  if (event.target.name === "tracking-shipment") {
    const url = new URL(location.href);
    url.searchParams.set("id", event.target.value);
    history.replaceState(null, "", url);
    await renderPage();
  }
  if (
    event.target.closest("#load-wizard") &&
    event.target.name &&
    event.target.type !== "file"
  )
    wizardValues = { ...wizardValues, [event.target.name]: event.target.value };
}
