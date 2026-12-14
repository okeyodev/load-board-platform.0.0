import { api } from "../core/api.js";
import { CONFIG } from "../core/config.js";
import { initAppPage } from "../components/loader-page.js";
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
const currency = (value) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
const date = (value) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString("en-NG")
    : "—";
let stopDashboardRealtime = null;
const statusClass = (status) =>
  ["completed", "available", "approved", "valid"].includes(
    String(status).toLowerCase(),
  )
    ? "success"
    : [
          "accepted",
          "assigned",
          "pending",
          "queued",
          "in_progress",
          "scheduled",
        ].includes(String(status).toLowerCase())
      ? "warning"
      : ["cancelled", "failed", "rejected", "under_maintenance"].includes(
            String(status).toLowerCase(),
          )
        ? "danger"
        : "neutral";
const badge = (status) =>
  `<span class="badge badge--${statusClass(status)}">${escape(String(status || "unknown").replaceAll("_", " "))}</span>`;

function activityHistory(maintenance, fuel) {
  return [
    ...maintenance.map((item) => ({
      at: item.completedAt || item.startedAt || item.createdAt || item.dueDate,
      category: "Maintenance",
      reference: item.id,
      detail: item.title || item.type || "Vehicle service",
      status: item.status,
      cost: Number(item.cost) || 0,
    })),
    ...fuel.map((item) => ({
      at: item.transactionDate || item.createdAt,
      category: "Fuel",
      reference: item.receiptReference || item.id,
      detail: `${Number(item.volumeLitres || 0).toLocaleString()} L · ${item.station || "Station not listed"}`,
      status: "recorded",
      cost: Number(item.cost) || 0,
    })),
  ]
    .filter((item) => Number.isFinite(Date.parse(item.at || "")))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

function inRange(item, days) {
  if (days === "all") return true;
  const at = Date.parse(item.at || "");
  return Number.isFinite(at) && at >= Date.now() - Number(days) * 86400000;
}

function tableRows(events) {
  if (!events.length)
    return '<tr><td colspan="5" class="muted">No fleet activity is available for this period.</td></tr>';
  return events
    .map(
      (item) =>
        `<tr><td>${date(item.at)}</td><td>${escape(item.category)}</td><td>${escape(item.reference)}</td><td>${escape(item.detail)}</td><td>${badge(item.status)}</td></tr>`,
    )
    .join("");
}

function costBars(events) {
  const totals = events.reduce(
    (result, item) => {
      if (item.category === "Fuel") result.fuel += Number(item.cost) || 0;
      if (item.category === "Maintenance")
        result.maintenance += Number(item.cost) || 0;
      return result;
    },
    { fuel: 0, maintenance: 0 },
  );
  const max = Math.max(totals.fuel, totals.maintenance, 1);
  return `<div class="management-cost-chart" role="img" aria-label="Fleet costs in the selected date range: fuel ${currency(totals.fuel)}, maintenance ${currency(totals.maintenance)}">
    ${[
      ["Fuel", totals.fuel, "fuel"],
      ["Maintenance", totals.maintenance, "maintenance"],
    ]
      .map(
        ([label, value, kind]) =>
          `<div class="management-cost-chart__row"><span>${label}</span><div class="management-cost-chart__track"><span class="management-cost-chart__bar management-cost-chart__bar--${kind}" style="width:${Math.max(value ? 4 : 0, Math.round((value / max) * 100))}%"></span></div><strong>${currency(value)}</strong></div>`,
      )
      .join("")}
    </div>`;
}

function renderDashboard(main, report, vehicles, drivers, maintenance, fuel) {
  const range =
    main.querySelector("[data-management-range]")?.value ||
    main.dataset.selectedRange ||
    "30";
  const activity = activityHistory(maintenance, fuel);
  const filtered = activity.filter((item) => inRange(item, range));
  const filteredMaintenance = filtered.filter(
    (item) => item.category === "Maintenance",
  );
  const filteredFuel = filtered.filter((item) => item.category === "Fuel");
  const maintenanceSpend = filteredMaintenance.reduce(
    (sum, item) =>
      sum +
      (Number(
        maintenance.find((record) => record.id === item.reference)?.cost,
      ) || 0),
    0,
  );
  const fuelSpend = filteredFuel.reduce(
    (sum, item) =>
      sum +
      (Number(
        fuel.find(
          (record) => (record.receiptReference || record.id) === item.reference,
        )?.cost,
      ) || 0),
    0,
  );
  const activeMaintenance = maintenance.filter(
    (item) => item.status === "in_progress",
  ).length;
  const availableVehicles = Number(report.vehicles?.available) || 0;
  const totalVehicles = Number(report.vehicles?.total) || vehicles.length;
  const availableDrivers = Number(report.drivers?.available) || 0;
  const totalDrivers = Number(report.drivers?.total) || drivers.length;
  const overview = main.managementOverview || {};
  const counts = overview.counts || {};
  const recentLoads = overview.recentLoads || [];
  const recentMessages = overview.recentMessages || [];
  const recentActivity = overview.recentActivity || [];
  const recentNotes = overview.recentNotes || [];
  const recentHandoffs = overview.recentHandoffs || [];
  const conversations = overview.conversations || [];
  const loadRows = recentLoads.length
    ? recentLoads
        .map((load) => {
          const conversation = conversations.find(
            (item) => item.loadId === load.id,
          );
          return `<tr><td><a class="link" href="loads.html?id=${encodeURIComponent(load.id)}">${escape(load.reference || load.id)}</a></td><td>${escape(load.customerName || "—")}</td><td>${escape(load.origin || "—")} → ${escape(load.destination || "—")}</td><td>${badge(load.status)}</td><td>${conversation ? `<a class="btn btn--secondary btn--sm" href="messages.html?conversation=${encodeURIComponent(conversation.id)}">View conversation</a>` : "—"}</td></tr>`;
        })
        .join("")
    : '<tr><td colspan="5" class="muted">No load activity yet.</td></tr>';
  const messageCards = recentMessages.length
    ? recentMessages
        .slice(0, 5)
        .map(
          (message) =>
            `<a class="management-message-row" href="messages.html?conversation=${encodeURIComponent(message.conversationId)}"><strong>${escape(message.senderName || message.senderType || "Participant")}</strong><span>${escape(message.conversation?.loadReference || message.conversation?.subject || "Conversation")}</span><p>${escape(message.body || "")}</p><small>${date(message.createdAt)}</small></a>`,
        )
        .join("")
    : '<p class="muted">No customer messages yet.</p>';
  const workflowRows = recentActivity.length
    ? recentActivity
        .slice(0, 8)
        .map(
          (item) =>
            `<tr><td>${date(item.occurredAt)}</td><td>${escape(item.actorName || "System")}</td><td>${escape(item.summary || item.category || "Activity")}</td><td>${escape(String(item.action || "").replaceAll("_", " "))}</td></tr>`,
        )
        .join("")
    : '<tr><td colspan="4" class="muted">No activity recorded yet.</td></tr>';
  const collaborationCards =
    [
      ...recentNotes.map(
        (item) =>
          `<article class="management-message-row"><strong>Internal note · ${escape(item.loadReference || item.loadId || "Load")}</strong><p>${escape(item.body || "")}</p><small>${escape(item.authorName || "Operations")} · ${date(item.createdAt)}</small></article>`,
      ),
      ...recentHandoffs.map(
        (item) =>
          `<article class="management-message-row"><strong>Handoff · ${escape(item.title || "Task")} · ${badge(item.status)}</strong><p>${escape(item.description || "")}</p><small>${escape(item.loadReference || item.loadId || "Load")} · ${escape(item.assignedTo || "Unassigned")}</small></article>`,
      ),
    ]
      .slice(0, 6)
      .join("") ||
    '<p class="muted">No internal collaboration activity yet.</p>';
  main.innerHTML = `<div class="page-head"><div><nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a> / <span>Management</span></nav><h1>Executive Overview</h1><p>Fleet readiness, costs and authorized operational history.</p></div><label class="management-range">Date range<select data-management-range aria-label="Filter dashboard by date range"><option value="7" ${range === "7" ? "selected" : ""}>Last 7 days</option><option value="30" ${range === "30" ? "selected" : ""}>Last 30 days</option><option value="90" ${range === "90" ? "selected" : ""}>Last 90 days</option><option value="365" ${range === "365" ? "selected" : ""}>Last 12 months</option><option value="all" ${range === "all" ? "selected" : ""}>All available history</option></select></label></div>
    ${CONFIG.useMock ? '<div class="notice" role="status"><strong>Development demo data.</strong> Fleet records and activity are simulated; no payment, dispatch notification or live tracking is confirmed.</div>' : ""}
    <section class="management-dashboard-stats" aria-label="Fleet summary">
      <article class="card"><span>Total vehicles</span><strong>${totalVehicles}</strong><small>${availableVehicles} currently available</small></article>
      <article class="card"><span>Drivers</span><strong>${totalDrivers}</strong><small>${availableDrivers} currently available</small></article>
      <article class="card"><span>Active maintenance</span><strong>${activeMaintenance}</strong><small>Vehicles restricted until maintenance sign-off</small></article>
      <article class="card"><span>Activity records</span><strong>${filtered.length}</strong><small>Fuel and maintenance · selected period</small></article>
    </section>
    <section class="management-dashboard-stats management-workflow-stats" aria-label="Platform workflow summary">
      <article class="card"><span>Open loads</span><strong>${Number(counts.openLoads) || 0}</strong><a href="loads.html">Review load queue</a></article>
      <article class="card"><span>Pending quotations</span><strong>${Number(counts.pendingQuotations) || 0}</strong><a href="loads.html">View related loads</a></article>
      <article class="card"><span>Conversations</span><strong>${Number(counts.conversations) || 0}</strong><a href="messages.html">Monitor messages</a></article>
      <article class="card"><span>Active shipments</span><strong>${Number(counts.activeShipments) || 0}</strong><a href="shipments.html">Monitor shipments</a></article>
    </section>
    <section class="management-dashboard-stats" aria-label="Finance and support summary">
      <article class="card"><span>Unpaid invoices</span><strong>${Number(counts.unpaidInvoices) || 0}</strong><a href="invoices.html">Review invoices</a></article>
      <article class="card"><span>Pending payment requests</span><strong>${Number(counts.pendingPayments) || 0}</strong><a href="payments.html">Review payments</a></article>
      <article class="card"><span>Open disputes</span><strong>${Number(counts.openDisputes) || 0}</strong><a href="disputes.html">Review cases</a></article>
      <article class="card"><span>Commission records</span><strong>${Number(counts.commissions) || 0}</strong><a href="brokers.html">Review broker totals</a></article>
    </section>
    <section class="card management-dashboard-history"><div class="management-dashboard-history__head"><div><h2>Live load oversight</h2><p class="muted">Customer requests, quotation progress and related conversation links. Management view is read-only.</p></div><a class="btn btn--secondary btn--sm" href="loads.html">All loads</a></div><div class="table-wrap"><table class="data"><thead><tr><th>Load</th><th>Customer</th><th>Route</th><th>Status</th><th>Conversation</th></tr></thead><tbody>${loadRows}</tbody></table></div></section>
    <div class="management-dashboard-grid"><section class="card"><div class="management-section-heading"><div><h2>Customer messages</h2><p class="muted">Recent customer and Operations conversation activity.</p></div><a class="btn btn--secondary btn--sm" href="messages.html">Open messages</a></div><div class="management-message-list">${messageCards}</div></section><section class="card"><div class="management-section-heading"><div><h2>Internal collaboration</h2><p class="muted">Private Operations notes and task handoffs for management oversight.</p></div><a class="btn btn--secondary btn--sm" href="audit-logs.html">Activity log</a></div><div class="management-message-list">${collaborationCards}</div></section></div>
    <section class="card management-dashboard-history"><div class="management-dashboard-history__head"><div><h2>Workflow activity</h2><p class="muted">Recent changes across shared mock records.</p></div><a class="btn btn--secondary btn--sm" href="audit-logs.html">Full activity log</a></div><div class="table-wrap"><table class="data"><thead><tr><th>When</th><th>Actor</th><th>Activity</th><th>Action</th></tr></thead><tbody>${workflowRows}</tbody></table></div></section>
    <div class="management-dashboard-grid">
      <section class="card"><div class="management-section-heading"><div><h2>Fleet cost summary</h2><p class="muted">Recorded fuel and maintenance costs in the selected period.</p></div></div>${costBars(filtered)}<p class="management-total-cost">Total recorded fleet cost <strong>${currency(maintenanceSpend + fuelSpend)}</strong></p><p class="small muted">Revenue, gross profit, receivables and payables require the finance reporting API.</p></section>
      <section class="card"><div class="management-section-heading"><div><h2>Fleet oversight</h2><p class="muted">Current authorized vehicle and driver status.</p></div></div><div class="management-status-list"><a href="fleet.html"><span>Available vehicles</span>${badge(`${availableVehicles} of ${totalVehicles}`)}</a><a href="drivers.html"><span>Available drivers</span>${badge(`${availableDrivers} of ${totalDrivers}`)}</a><a href="maintenance.html"><span>Active maintenance</span>${badge(activeMaintenance)}</a></div></section>
    </div>
    <section class="card management-dashboard-history"><div class="management-dashboard-history__head"><div><h2>Recent fleet activity</h2><p class="muted">Maintenance and fuel records returned by Management-authorized APIs.</p></div></div><div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Activity</th><th>Reference</th><th>Details</th><th>Status</th></tr></thead><tbody>${tableRows(filtered.slice(0, 10))}</tbody></table></div></section>`;
  main
    .querySelector("[data-management-range]")
    ?.addEventListener("change", (event) => {
      main.dataset.selectedRange = event.target.value;
      renderDashboard(main, report, vehicles, drivers, maintenance, fuel);
    });
}

async function loadDashboard(main) {
  main.dataset.selectedRange =
    main.querySelector("[data-management-range]")?.value ||
    main.dataset.selectedRange ||
    "30";
  main.innerHTML =
    '<div class="card" role="status">Loading management summary…</div>';
  try {
    const [
      reportResponse,
      vehicleResponse,
      driverResponse,
      maintenanceResponse,
      fuelResponse,
      overviewResponse,
    ] = await Promise.all([
      api.fleet.getReport(),
      api.fleet.listVehicles({ page: 1, pageSize: 100 }),
      api.fleet.listDrivers({ page: 1, pageSize: 100 }),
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
      api.management.getOverview(),
    ]);
    main.managementOverview = data(overviewResponse) || {};
    renderDashboard(
      main,
      data(reportResponse) || {},
      items(vehicleResponse),
      items(driverResponse),
      items(maintenanceResponse),
      items(fuelResponse),
    );
  } catch (error) {
    main.innerHTML = `<div class="notice" role="alert"><strong>Could not load the authorized management summary.</strong><p>${escape(error?.message || "Request failed.")}</p><button class="btn btn--secondary" type="button" data-management-retry>Retry</button></div>`;
    main
      .querySelector("[data-management-retry]")
      ?.addEventListener("click", () => loadDashboard(main));
  }
}

export async function initManagementDashboard() {
  const user = await initAppPage({
    app: "management",
    header: "../components/management/header.txt",
    sidebar: "../components/management/sidebar.html",
  });
  if (!user) return;
  const main = document.querySelector("#main");
  if (main) {
    await loadDashboard(main);
    if (stopDashboardRealtime) stopDashboardRealtime();
    stopDashboardRealtime = subscribeToUpdates({
      poll: () => api.management.getOverview(),
      onUpdate: () => loadDashboard(main),
      onError: (error) =>
        console.error("Management overview refresh failed.", error),
      intervalMs: 10000,
    });
    window.addEventListener("pagehide", stopDashboardRealtime, { once: true });
  }
}
