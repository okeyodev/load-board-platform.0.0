import { api } from "../core/api.js";
import { initAppPage } from "../components/loader-page.js";
import { subscribeToUpdates } from "../core/realtime.js";

const pageTitles = {
  vehicles: [
    "Vehicle Directory",
    "Owned fleet, capacity, documents and operational eligibility.",
  ],
  drivers: [
    "Driver Directory",
    "Registration, licence review, availability, shifts and assignment history.",
  ],
  maintenance: [
    "Maintenance",
    "Schedules, repairs, service history, expenses and downtime.",
  ],
  fuel: [
    "Fuel Management",
    "Vehicle fuel transactions, odometer records and measured consumption.",
  ],
  "vehicle-details": [
    "Vehicle Details",
    "Compliance documents, assignment history and performance.",
  ],
  "driver-details": [
    "Driver Details",
    "Licence documents, shift history, assignment history and performance.",
  ],
};
const state = {
  app: "",
  page: "",
  roles: [],
  recordId: "",
  search: "",
  status: "",
  sortBy: "createdAt",
  sortDir: "desc",
  pageNumber: 1,
  pageSize: 10,
  feedback: "",
  isError: false,
};
let stopRealtime = null;
const esc = (value) =>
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
const hasRole = (...roles) => state.roles.some((role) => roles.includes(role));
const canManage = () => hasRole("operations", "super_admin");
const canWriteFuel = () => hasRole("operations", "finance", "super_admin");
const folder = () =>
  state.app === "operations" ? "../operations/" : "../management/";
const href = (page, query = "") =>
  `${folder()}${page === "vehicles" ? "fleet" : page}.html${query}`;
const amount = (value, currency = "NGN") =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
const dateOnly = (value) => (value ? String(value).slice(0, 10) : "");
const when = (value) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString()
    : "—";
const statusClass = (value) => {
  const status = String(value || "").toLowerCase();
  if (
    ["available", "verified", "valid", "completed", "on_shift"].includes(status)
  )
    return "success";
  if (
    [
      "pending",
      "scheduled",
      "in_progress",
      "on_trip",
      "on_break",
      "out_for_delivery",
      "assigned",
    ].includes(status)
  )
    return "warning";
  if (
    [
      "rejected",
      "invalid",
      "under_maintenance",
      "out_of_service",
      "off_duty",
      "off_shift",
      "cancelled",
    ].includes(status)
  )
    return "danger";
  return "neutral";
};
const badge = (value) =>
  `<span class="badge badge--${statusClass(value)}">${esc(String(value || "unknown").replaceAll("_", " "))}</span>`;
const field = (label, name, value = "", type = "text", attributes = "") =>
  `<label>${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value)}" ${attributes}></label>`;
const table = (headers, body) =>
  `<div class="table-wrap fleet-table"><table class="data"><thead><tr>${headers.map((label) => `<th>${esc(label)}</th>`).join("")}</tr></thead><tbody>${body || `<tr><td colspan="${headers.length}" class="muted">No records found.</td></tr>`}</tbody></table></div>`;
const pageRows = async (method, params = {}) =>
  items(
    await api.fleet[method]({
      page: state.pageNumber,
      pageSize: state.pageSize,
      search: state.search,
      status: state.status,
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      ...params,
    }),
  );
function pagination(total, totalPages) {
  return `<div class="fleet-pagination"><span>${Number(total) || 0} record${Number(total) === 1 ? "" : "s"} · page ${state.pageNumber} of ${Math.max(Number(totalPages) || 1, 1)}</span><div><button class="btn btn--secondary btn--sm" data-action="previous-page" ${state.pageNumber <= 1 ? "disabled" : ""}>Previous</button><button class="btn btn--secondary btn--sm" data-action="next-page" ${state.pageNumber >= Number(totalPages || 1) ? "disabled" : ""}>Next</button></div></div>`;
}
function showFeedback(message, error = false) {
  state.feedback = message;
  state.isError = error;
  const box = document.querySelector("#fleet-feedback");
  if (box) {
    box.textContent = message;
    box.hidden = !message;
    box.classList.toggle("fleet-feedback--error", error);
  }
}
function responseMeta(response) {
  return data(response) || {};
}
function pageHeader() {
  const [title, description] = pageTitles[state.page] || pageTitles.vehicles;
  return `<div class="page-head"><div><nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a> / <span>${state.app === "operations" ? "Operations" : "Management"}</span> / <span aria-current="page">${esc(title)}</span></nav><h1>${esc(title)}</h1><p>${esc(description)}</p></div><div class="fleet-head-actions">${state.page === "vehicles" && canManage() ? `<a class="btn btn--primary" href="#vehicle-registration">Register vehicle</a>` : ""}${state.page === "drivers" && canManage() ? `<a class="btn btn--primary" href="#driver-registration">Register driver</a>` : ""}${state.page === "maintenance" && canManage() ? `<a class="btn btn--primary" href="#maintenance-form">Schedule maintenance</a>` : ""}${state.page === "fuel" && canWriteFuel() ? `<a class="btn btn--primary" href="#fuel-form">Record fuel</a>` : ""}</div></div>`;
}
function filterForm(statuses, sortFields) {
  return `<form class="fleet-filter" data-form="filter"><label>Search<input name="search" type="search" value="${esc(state.search)}" placeholder="Search records"></label><label>Status<select name="status"><option value="">All statuses</option>${statuses.map((value) => `<option value="${esc(value)}" ${value === state.status ? "selected" : ""}>${esc(value.replaceAll("_", " "))}</option>`).join("")}</select></label><label>Sort by<select name="sortBy">${sortFields.map((value) => `<option value="${esc(value)}" ${value === state.sortBy ? "selected" : ""}>${esc(value.replaceAll(/([A-Z])/g, " $1"))}</option>`).join("")}</select></label><label>Direction<select name="sortDir"><option value="desc" ${state.sortDir === "desc" ? "selected" : ""}>Newest / descending</option><option value="asc" ${state.sortDir === "asc" ? "selected" : ""}>Oldest / ascending</option></select></label><button class="btn btn--secondary">Apply</button></form>`;
}
function mockNotice() {
  return `<p class="fleet-notice">Development data is simulated. Document reviews are recorded manually; no external licence or vehicle authority is contacted.</p>`;
}
function vehicleRegistrationForm() {
  return `<section class="card fleet-section" id="vehicle-registration"><h2>Register vehicle</h2><p class="muted">New vehicles remain out of service until required compliance records are uploaded and manually verified.</p><form class="fleet-form" data-form="vehicle-create">
    ${field("Vehicle name", "name", "", "text", "required maxlength='100'")}${field("Plate / registration", "plate", "", "text", "required maxlength='24'")}
    ${field("Make", "make", "", "text", "maxlength='60'")}${field("Model", "model", "", "text", "maxlength='60'")}
    ${field("Year", "year", "", "number", "min='1980' max='2027'")}${field("Vehicle category", "category", "", "text", "required maxlength='80' placeholder='e.g. 10-ton box truck'")}
    ${field("Capacity (kg)", "capacityKg", "", "number", "min='1' step='1' required")}${field("Location", "location", "", "text", "maxlength='120'")}
    ${field("Fuel type", "fuelType", "", "text", "maxlength='40'")}${field("Current odometer (km)", "currentOdometerKm", "0", "number", "min='0' step='1'")}
    <div class="fleet-form-actions"><button class="btn btn--primary">Register vehicle</button></div></form></section>`;
}
async function renderVehicles() {
  const response = await api.fleet.listVehicles({
    page: state.pageNumber,
    pageSize: state.pageSize,
    search: state.search,
    status: state.status,
    sortBy: state.sortBy,
    sortDir: state.sortDir,
  });
  const report = responseMeta(await api.fleet.getReport()),
    vehicles = items(response),
    meta = data(response) || {};
  const rows = vehicles
    .map((vehicle) => {
      const docsOk =
        (vehicle.documents || []).some(
          (item) =>
            item.type === "insurance" &&
            item.status === "verified" &&
            Date.parse(`${item.expiryDate}T23:59:59Z`) > Date.now(),
        ) &&
        (vehicle.documents || []).some(
          (item) =>
            item.type === "roadworthiness" &&
            item.status === "verified" &&
            Date.parse(`${item.expiryDate}T23:59:59Z`) > Date.now(),
        );
      const statusForm =
        canManage() && vehicle.status !== "on_trip"
          ? `<form class="fleet-inline" data-form="vehicle-status" data-id="${esc(vehicle.id)}"><label class="sr-only" for="v-status-${esc(vehicle.id)}">Vehicle status</label><select id="v-status-${esc(vehicle.id)}" name="status"><option value="available" ${vehicle.status === "available" ? "selected" : ""}>Available</option><option value="under_maintenance" ${vehicle.status === "under_maintenance" ? "selected" : ""}>Maintenance</option><option value="out_of_service" ${vehicle.status === "out_of_service" ? "selected" : ""}>Out of service</option></select><button class="btn btn--secondary btn--sm">Save</button></form>`
          : badge(vehicle.status);
      return `<tr><td><a href="${href("vehicle-details", `?id=${encodeURIComponent(vehicle.id)}`)}"><strong>${esc(vehicle.name || vehicle.plate)}</strong></a><small>${esc(vehicle.make || "")} ${esc(vehicle.model || "")}</small></td><td>${esc(vehicle.plate)}</td><td>${esc(vehicle.category)}<small>${Number(vehicle.capacityKg || 0).toLocaleString()} kg</small></td><td>${esc(vehicle.location || "—")}</td><td>${statusForm}</td><td>${docsOk ? badge("verified") : badge("documents required")}</td><td>${esc(vehicle.currentAssignment || "—")}</td><td><a class="btn btn--secondary btn--sm" href="${href("vehicle-details", `?id=${encodeURIComponent(vehicle.id)}`)}">Details</a></td></tr>`;
    })
    .join("");
  return `${mockNotice()}<section class="fleet-stats"><article class="card"><span>Total vehicles</span><strong>${report.vehicles?.total ?? vehicles.length}</strong></article><article class="card"><span>Available</span><strong>${report.vehicles?.available ?? 0}</strong></article><article class="card"><span>In maintenance</span><strong>${report.vehicles?.maintenance ?? 0}</strong></article></section>${canManage() ? vehicleRegistrationForm() : ""}<section class="card fleet-section"><div class="fleet-section-head"><div><h2>Vehicle directory</h2><p class="muted">Availability is guarded by the API, not the table controls.</p></div></div>${filterForm(["available", "on_trip", "under_maintenance", "out_of_service"], ["createdAt", "plate", "name", "category", "capacityKg", "status"])}${table(["Vehicle", "Registration", "Type / capacity", "Location", "Status", "Compliance", "Assignment", ""], rows)}${pagination(meta.total, meta.totalPages)}</section>`;
}
function driverRegistrationForm() {
  return `<section class="card fleet-section" id="driver-registration"><h2>Register driver</h2><p class="muted">Drivers remain off duty and cannot receive assignments until their licence is manually verified and a shift is started.</p><form class="fleet-form" data-form="driver-create">
    ${field("Full name", "fullName", "", "text", "required maxlength='100'")}${field("Employee reference", "employeeRef", "", "text", "required maxlength='40'")}
    ${field("Phone", "phone", "", "tel", "maxlength='30'")}${field("Licence number", "licenceNumber", "", "text", "required maxlength='60'")}
    ${field("Licence expiry", "licenceExpiry", "", "date", "required")}
    <div class="fleet-form-actions"><button class="btn btn--primary">Register driver</button></div></form></section>`;
}
async function renderDrivers() {
  const response = await api.fleet.listDrivers({
    page: state.pageNumber,
    pageSize: state.pageSize,
    search: state.search,
    status: state.status,
    sortBy: state.sortBy,
    sortDir: state.sortDir,
  });
  const report = responseMeta(await api.fleet.getReport()),
    drivers = items(response),
    meta = data(response) || {};
  const rows = drivers
    .map((driver) => {
      const controls =
        canManage() && driver.availability !== "on_trip"
          ? `<form class="fleet-inline fleet-driver-controls" data-form="driver-status" data-id="${esc(driver.id)}"><label class="sr-only" for="d-avail-${esc(driver.id)}">Availability</label><select id="d-avail-${esc(driver.id)}" name="availability"><option value="available" ${driver.availability === "available" ? "selected" : ""}>Available</option><option value="off_duty" ${driver.availability === "off_duty" ? "selected" : ""}>Off duty</option></select><label class="sr-only" for="d-shift-${esc(driver.id)}">Shift status</label><select id="d-shift-${esc(driver.id)}" name="shiftStatus"><option value="on_shift" ${driver.shiftStatus === "on_shift" ? "selected" : ""}>On shift</option><option value="on_break" ${driver.shiftStatus === "on_break" ? "selected" : ""}>On break</option><option value="off_shift" ${driver.shiftStatus === "off_shift" ? "selected" : ""}>Off shift</option></select><button class="btn btn--secondary btn--sm">Save</button></form>`
          : `${badge(driver.availability)} <small>Shift: ${esc(String(driver.shiftStatus || "unknown").replaceAll("_", " "))}</small>`;
      return `<tr><td><a href="${href("driver-details", `?id=${encodeURIComponent(driver.id)}`)}"><strong>${esc(driver.fullName)}</strong></a><small>${esc(driver.employeeRef)}</small></td><td>${esc(driver.phone || "—")}</td><td>${badge(driver.licenceStatus)}<small>Expires ${esc(dateOnly(driver.licenceExpiry) || "—")}</small></td><td>${controls}</td><td>${esc(driver.currentAssignment || "—")}</td><td><a class="btn btn--secondary btn--sm" href="${href("driver-details", `?id=${encodeURIComponent(driver.id)}`)}">Details</a></td></tr>`;
    })
    .join("");
  return `${mockNotice()}<section class="fleet-stats"><article class="card"><span>Total drivers</span><strong>${report.drivers?.total ?? drivers.length}</strong></article><article class="card"><span>Available</span><strong>${report.drivers?.available ?? 0}</strong></article><article class="card"><span>Require licence review</span><strong>${drivers.filter((item) => item.licenceStatus !== "valid").length}</strong></article></section>${canManage() ? driverRegistrationForm() : ""}<section class="card fleet-section"><div class="fleet-section-head"><div><h2>Driver directory</h2><p class="muted">Availability and shift updates are validated by the API.</p></div></div>${filterForm(["available", "on_trip", "off_duty"], ["createdAt", "fullName", "employeeRef", "availability"])}${table(["Driver", "Contact", "Licence", "Availability / shift", "Current assignment", ""], rows)}${pagination(meta.total, meta.totalPages)}</section>`;
}
async function renderVehicleDetails() {
  const [
    vehicleResponse,
    docResponse,
    fuelResponse,
    maintenanceResponse,
    dispatchResponse,
  ] = await Promise.all([
    api.fleet.getVehicle(state.recordId),
    api.fleet.listVehicleDocuments(state.recordId),
    api.fleet.listFuel({ page: 1, pageSize: 100 }),
    api.fleet.listMaintenance({ page: 1, pageSize: 100 }),
    api.operations.listDispatches({ page: 1, pageSize: 100 }),
  ]);
  const vehicle = data(vehicleResponse),
    documents = data(docResponse) || [],
    fuel = items(fuelResponse).filter((item) => item.vehicleId === vehicle.id),
    maintenance = items(maintenanceResponse).filter(
      (item) => item.vehicleId === vehicle.id,
    ),
    assignments = items(dispatchResponse).filter(
      (item) => item.vehicleId === vehicle.id,
    );
  const docs = documents
    .map(
      (doc) =>
        `<tr><td>${esc(String(doc.type).replaceAll("_", " "))}</td><td>${esc(doc.number)}</td><td>${esc(doc.expiryDate)}</td><td>${badge(doc.status)}</td><td>${doc.fileName ? esc(doc.fileName) : "Metadata only"}</td><td>${doc.status === "pending" && canManage() ? `<button class="btn btn--secondary btn--sm" data-action="review-vehicle-document" data-id="${esc(doc.id)}" data-status="verified">Verify manually</button> <button class="btn btn--danger btn--sm" data-action="review-vehicle-document" data-id="${esc(doc.id)}" data-status="rejected">Reject</button>` : doc.status !== "verified" && canManage() ? `<button class="btn btn--danger btn--sm" data-action="delete-vehicle-document" data-id="${esc(doc.id)}">Remove</button>` : "—"}</td></tr>`,
    )
    .join("");
  const history = assignments
    .map(
      (item) =>
        `<tr><td>${esc(item.shipmentReference || item.shipmentId || "—")}</td><td>${esc(item.loadReference || item.loadId || "—")}</td><td>${esc(item.driverName || item.driverId || "—")}</td><td>${badge(item.status)}</td><td>${when(item.createdAt)}</td></tr>`,
    )
    .join("");
  const maintenanceRows = maintenance
    .map(
      (item) =>
        `<tr><td>${esc(item.title)}</td><td>${esc(item.type.replaceAll("_", " "))}</td><td>${badge(item.status)}</td><td>${amount(item.cost, item.currency)}</td><td>${esc(item.downtimeStart ? `${dateOnly(item.downtimeStart)} – ${dateOnly(item.downtimeEnd) || "ongoing"}` : "—")}</td></tr>`,
    )
    .join("");
  const fuelRows = fuel
    .map(
      (item) =>
        `<tr><td>${dateOnly(item.transactionDate)}</td><td>${Number(item.odometerKm).toLocaleString()} km</td><td>${Number(item.volumeLitres).toLocaleString()} L</td><td>${amount(item.cost, item.currency)}</td></tr>`,
    )
    .join("");
  const editable = canManage() && vehicle.status !== "on_trip";
  return `${mockNotice()}<div class="fleet-detail-top"><a class="btn btn--secondary btn--sm" href="${href("vehicles")}">Back to vehicle directory</a>${editable ? `<button class="btn btn--danger btn--sm" data-action="delete-vehicle" data-id="${esc(vehicle.id)}">Delete vehicle</button>` : ""}</div><section class="card fleet-section"><div class="fleet-section-head"><div><h2>${esc(vehicle.name || vehicle.plate)}</h2><p>${badge(vehicle.status)} · ${esc(vehicle.plate)} · ${esc(vehicle.category)}</p></div></div><dl class="fleet-detail-grid"><div><dt>Capacity</dt><dd>${Number(vehicle.capacityKg).toLocaleString()} kg</dd></div><div><dt>Location</dt><dd>${esc(vehicle.location || "—")}</dd></div><div><dt>Fuel type</dt><dd>${esc(vehicle.fuelType || "—")}</dd></div><div><dt>Current odometer</dt><dd>${Number(vehicle.currentOdometerKm || 0).toLocaleString()} km</dd></div><div><dt>Current assignment</dt><dd>${esc(vehicle.currentAssignment || "—")}</dd></div><div><dt>Documents</dt><dd>${documents.filter((item) => item.status === "verified").length} verified / ${documents.length} recorded</dd></div></dl>${editable ? `<h3>Edit vehicle</h3><form class="fleet-form" data-form="vehicle-update" data-id="${esc(vehicle.id)}">${field("Vehicle name", "name", vehicle.name)}${field("Plate / registration", "plate", vehicle.plate)}${field("Make", "make", vehicle.make)}${field("Model", "model", vehicle.model)}${field("Year", "year", vehicle.year || "", "number", "min='1980' max='2027'")}${field("Category", "category", vehicle.category)}${field("Capacity (kg)", "capacityKg", vehicle.capacityKg, "number", "min='1' required")}${field("Location", "location", vehicle.location)}${field("Fuel type", "fuelType", vehicle.fuelType)}${field("Odometer (km)", "currentOdometerKm", vehicle.currentOdometerKm, "number", "min='0'")}<label>Status<select name="status"><option value="available" ${vehicle.status === "available" ? "selected" : ""}>Available</option><option value="under_maintenance" ${vehicle.status === "under_maintenance" ? "selected" : ""}>Under maintenance</option><option value="out_of_service" ${vehicle.status === "out_of_service" ? "selected" : ""}>Out of service</option></select></label><div class="fleet-form-actions"><button class="btn btn--primary">Save vehicle</button></div></form>` : ""}</section><section class="card fleet-section"><h2>Vehicle documents</h2>${table(["Type", "Reference", "Expiry", "Review status", "File metadata", "Actions"], docs)}${canManage() ? `<form class="fleet-form" data-form="vehicle-document" data-id="${esc(vehicle.id)}" enctype="multipart/form-data"><label>Document type<select name="type" required><option value="insurance">Insurance</option><option value="roadworthiness">Roadworthiness</option><option value="registration">Registration</option><option value="operating_permit">Operating permit</option></select></label>${field("Reference / policy number", "number", "", "text", "required maxlength='80'")}${field("Expiry date", "expiryDate", "", "date", "required")}<label class="fleet-form-span">File (JPG, PNG or PDF up to 10 MB)<input name="file" type="file" accept=".jpg,.jpeg,.png,.pdf"></label><div class="fleet-form-actions"><button class="btn btn--secondary">Add for manual review</button></div></form>` : ""}</section><section class="card fleet-section"><h2>Assignment history</h2>${table(["Shipment", "Load", "Driver", "Status", "Assigned"], history)}</section><section class="card fleet-section"><h2>Maintenance & service history</h2>${table(["Record", "Type", "Status", "Cost", "Downtime"], maintenanceRows)}</section><section class="card fleet-section"><h2>Fuel / odometer history</h2>${table(["Date", "Odometer", "Fuel", "Cost"], fuelRows)}</section><section class="fleet-stats"><article class="card"><span>Total assignments</span><strong>${assignments.length}</strong></article><article class="card"><span>Recorded fuel spend</span><strong>${amount(fuel.reduce((sum, item) => sum + Number(item.cost || 0), 0))}</strong></article><article class="card"><span>Maintenance spend</span><strong>${amount(maintenance.reduce((sum, item) => sum + Number(item.cost || 0), 0))}</strong></article></section>`;
}
async function renderDriverDetails() {
  const [driverResponse, docResponse, dispatchResponse] = await Promise.all([
    api.fleet.getDriver(state.recordId),
    api.fleet.listDriverDocuments(state.recordId),
    api.operations.listDispatches({ page: 1, pageSize: 100 }),
  ]);
  const driver = data(driverResponse),
    documents = data(docResponse) || [],
    assignments = items(dispatchResponse).filter(
      (item) => item.driverId === driver.id,
    );
  const docs = documents
    .map(
      (doc) =>
        `<tr><td>${esc(String(doc.type).replaceAll("_", " "))}</td><td>${esc(doc.number)}</td><td>${esc(doc.expiryDate)}</td><td>${badge(doc.status)}</td><td>${doc.fileName ? esc(doc.fileName) : "Metadata only"}</td><td>${doc.status === "pending" && canManage() ? `<button class="btn btn--secondary btn--sm" data-action="review-driver-document" data-id="${esc(doc.id)}" data-status="verified">Verify manually</button> <button class="btn btn--danger btn--sm" data-action="review-driver-document" data-id="${esc(doc.id)}" data-status="rejected">Reject</button>` : doc.status !== "verified" && canManage() ? `<button class="btn btn--danger btn--sm" data-action="delete-driver-document" data-id="${esc(doc.id)}">Remove</button>` : "—"}</td></tr>`,
    )
    .join("");
  const history = assignments
    .map(
      (item) =>
        `<tr><td>${esc(item.shipmentReference || item.shipmentId || "—")}</td><td>${esc(item.loadReference || item.loadId || "—")}</td><td>${esc(item.vehicleName || item.vehicleId || "—")}</td><td>${badge(item.status)}</td><td>${when(item.createdAt)}</td></tr>`,
    )
    .join("");
  const shiftRows = (driver.shifts || [])
    .map(
      (item) =>
        `<tr><td>${badge(item.status)}</td><td>${when(item.at)}</td><td>${esc(item.updatedBy || "—")}</td></tr>`,
    )
    .join("");
  const editable = canManage() && driver.availability !== "on_trip";
  const activeAssignments = assignments.filter((item) =>
    ["assigned", "accepted"].includes(item.status),
  ).length;
  return `${mockNotice()}<div class="fleet-detail-top"><a class="btn btn--secondary btn--sm" href="${href("drivers")}">Back to driver directory</a>${editable ? `<button class="btn btn--danger btn--sm" data-action="delete-driver" data-id="${esc(driver.id)}">Delete driver</button>` : ""}</div><section class="card fleet-section"><div class="fleet-section-head"><div><h2>${esc(driver.fullName)}</h2><p>${badge(driver.availability)} · ${badge(driver.licenceStatus)} · ${esc(driver.employeeRef)}</p></div></div><dl class="fleet-detail-grid"><div><dt>Phone</dt><dd>${esc(driver.phone || "—")}</dd></div><div><dt>Licence number</dt><dd>${esc(driver.licenceNumber || "—")}</dd></div><div><dt>Licence expiry</dt><dd>${esc(driver.licenceExpiry || "—")}</dd></div><div><dt>Shift status</dt><dd>${badge(driver.shiftStatus)}</dd></div><div><dt>Current assignment</dt><dd>${esc(driver.currentAssignment || "—")}</dd></div><div><dt>Licence documents</dt><dd>${documents.filter((item) => item.type === "drivers_licence" && item.status === "verified").length} manually verified</dd></div></dl>${editable ? `<h3>Edit driver & shift</h3><form class="fleet-form" data-form="driver-update" data-id="${esc(driver.id)}">${field("Full name", "fullName", driver.fullName)}${field("Employee reference", "employeeRef", driver.employeeRef)}${field("Phone", "phone", driver.phone)}${field("Licence number", "licenceNumber", driver.licenceNumber)}${field("Licence expiry", "licenceExpiry", driver.licenceExpiry, "date", "required")}<label>Availability<select name="availability"><option value="available" ${driver.availability === "available" ? "selected" : ""}>Available</option><option value="off_duty" ${driver.availability === "off_duty" ? "selected" : ""}>Off duty</option></select></label><label>Shift status<select name="shiftStatus"><option value="on_shift" ${driver.shiftStatus === "on_shift" ? "selected" : ""}>On shift</option><option value="on_break" ${driver.shiftStatus === "on_break" ? "selected" : ""}>On break</option><option value="off_shift" ${driver.shiftStatus === "off_shift" ? "selected" : ""}>Off shift</option></select></label><div class="fleet-form-actions"><button class="btn btn--primary">Save driver</button></div></form>` : ""}</section><section class="card fleet-section"><h2>Driver documents & licence review</h2>${table(["Type", "Reference", "Expiry", "Review status", "File metadata", "Actions"], docs)}${canManage() ? `<form class="fleet-form" data-form="driver-document" data-id="${esc(driver.id)}"><label>Document type<select name="type" required><option value="drivers_licence">Driver licence</option><option value="medical_certificate">Medical certificate</option><option value="identity_document">Identity document</option><option value="training_certificate">Training certificate</option></select></label>${field("Reference number", "number", "", "text", "required maxlength='80'")}${field("Expiry date", "expiryDate", "", "date", "required")}<label class="fleet-form-span">File (JPG, PNG or PDF up to 10 MB)<input name="file" type="file" accept=".jpg,.jpeg,.png,.pdf"></label><div class="fleet-form-actions"><button class="btn btn--secondary">Add for manual review</button></div></form>` : ""}</section><section class="card fleet-section"><h2>Shift history</h2>${table(["Shift status", "Recorded at", "Updated by"], shiftRows)}</section><section class="card fleet-section"><h2>Assignment history</h2>${table(["Shipment", "Load", "Vehicle", "Status", "Assigned"], history)}</section><section class="fleet-stats"><article class="card"><span>Total assignments</span><strong>${assignments.length}</strong></article><article class="card"><span>Active assignments</span><strong>${activeAssignments}</strong></article><article class="card"><span>Document records</span><strong>${documents.length}</strong></article></section>`;
}
async function renderMaintenance() {
  const [response, vehicleResponse, reportResponse] = await Promise.all([
    api.fleet.listMaintenance({
      page: state.pageNumber,
      pageSize: state.pageSize,
      search: state.search,
      status: state.status,
      sortBy: state.sortBy,
      sortDir: state.sortDir,
    }),
    api.fleet.listVehicles({ page: 1, pageSize: 100 }),
    api.fleet.getReport(),
  ]);
  const records = items(response),
    vehicles = items(vehicleResponse),
    report = data(reportResponse) || {},
    meta = data(response) || {};
  const vehicleOptions = vehicles
    .map(
      (vehicle) =>
        `<option value="${esc(vehicle.id)}">${esc(vehicle.plate)} · ${esc(vehicle.name || vehicle.category)}</option>`,
    )
    .join("");
  const addForm = canManage()
    ? `<section class="card fleet-section" id="maintenance-form"><h2>Schedule service or repair</h2><form class="fleet-form" data-form="maintenance-create"><label>Vehicle<select name="vehicleId" required><option value="">Select vehicle</option>${vehicleOptions}</select></label><label>Record type<select name="type"><option value="scheduled_service">Scheduled service</option><option value="repair">Repair</option><option value="inspection">Inspection</option></select></label>${field("Title / work required", "title", "", "text", "required maxlength='120'")}${field("Due / service date", "dueDate", new Date().toISOString().slice(0, 10), "date", "required")}${field("Vendor / workshop", "vendor", "", "text", "maxlength='120'")}${field("Estimated or actual cost (NGN)", "cost", "0", "number", "min='0' step='0.01'")}${field("Odometer (km)", "odometerKm", "", "number", "min='0' step='1'")}<label>Initial status<select name="status"><option value="scheduled">Scheduled</option><option value="in_progress">Start now (vehicle unavailable)</option></select></label><label class="fleet-form-span">Notes<textarea name="notes" rows="2" maxlength="1000"></textarea></label><div class="fleet-form-actions"><button class="btn btn--primary">Save maintenance record</button></div></form></section>`
    : "";
  const rows = records
    .map((record) => {
      const vehicle = vehicles.find((item) => item.id === record.vehicleId);
      const actions = canManage()
        ? `<div class="fleet-row-actions"><form class="fleet-inline" data-form="maintenance-update" data-id="${esc(record.id)}">${field("", "title", record.title, "text", "aria-label='Maintenance title' required")}${field("", "cost", record.cost, "number", "aria-label='Maintenance cost' min='0' step='0.01'")}${field("", "dueDate", record.dueDate, "date", "aria-label='Maintenance date'")}<button class="btn btn--secondary btn--sm">Update</button></form>${record.status === "scheduled" ? `<button class="btn btn--secondary btn--sm" data-action="maintenance-status" data-id="${esc(record.id)}" data-status="in_progress">Start</button><button class="btn btn--secondary btn--sm" data-action="maintenance-status" data-id="${esc(record.id)}" data-status="cancelled">Cancel</button><button class="btn btn--danger btn--sm" data-action="delete-maintenance" data-id="${esc(record.id)}">Delete</button>` : record.status === "in_progress" ? `<button class="btn btn--primary btn--sm" data-action="maintenance-status" data-id="${esc(record.id)}" data-status="completed">Complete</button>` : ""}</div>`
        : "—";
      return `<tr><td>${esc(vehicle?.plate || record.vehicleId)}<small>${esc(vehicle?.name || "")}</small></td><td>${esc(record.title)}</td><td>${esc(record.type.replaceAll("_", " "))}</td><td>${esc(record.dueDate || "—")}</td><td>${badge(record.status)}</td><td>${esc(record.vendor || "—")}</td><td>${amount(record.cost, record.currency)}</td><td>${actions}</td></tr>`;
    })
    .join("");
  return `${mockNotice()}<section class="fleet-stats"><article class="card"><span>Total records</span><strong>${report.maintenance?.records ?? records.length}</strong></article><article class="card"><span>In progress</span><strong>${report.maintenance?.active ?? 0}</strong></article><article class="card"><span>Recorded maintenance cost</span><strong>${amount(report.maintenance?.cost ?? 0)}</strong></article></section>${addForm}<section class="card fleet-section"><h2>Schedule & service history</h2>${filterForm(["scheduled", "in_progress", "completed", "cancelled"], ["createdAt", "dueDate", "type", "status", "cost"])}${table(["Vehicle", "Work", "Type", "Due date", "Status", "Vendor", "Cost", "Actions"], rows)}${pagination(meta.total, meta.totalPages)}</section>`;
}
function fullTankStats(transactions, vehicles) {
  return vehicles
    .map((vehicle) => {
      const records = transactions
        .filter((item) => item.vehicleId === vehicle.id && item.fullTank)
        .slice()
        .sort(
          (a, b) => (Number(a.odometerKm) || 0) - (Number(b.odometerKm) || 0),
        );
      let distance = 0,
        litres = 0,
        cost = 0;
      for (let index = 1; index < records.length; index++) {
        const km =
          Number(records[index].odometerKm) -
          Number(records[index - 1].odometerKm);
        if (km > 0) {
          distance += km;
          litres += Number(records[index].volumeLitres) || 0;
          cost += Number(records[index].cost) || 0;
        }
      }
      return {
        vehicle,
        distance,
        litres,
        cost,
        rate: distance ? (litres / distance) * 100 : null,
        costPerKm: distance ? cost / distance : null,
      };
    })
    .filter((item) => item.distance > 0);
}
async function renderFuel() {
  const [response, vehicleResponse, reportResponse] = await Promise.all([
    api.fleet.listFuel({
      page: state.pageNumber,
      pageSize: state.pageSize,
      search: state.search,
      status: state.status,
      sortBy: state.sortBy,
      sortDir: state.sortDir,
    }),
    api.fleet.listVehicles({ page: 1, pageSize: 100 }),
    api.fleet.getReport(),
  ]);
  const transactions = items(response),
    vehicles = items(vehicleResponse),
    report = data(reportResponse) || {},
    meta = data(response) || {};
  const vehicleOptions = vehicles
    .map(
      (vehicle) =>
        `<option value="${esc(vehicle.id)}">${esc(vehicle.plate)} · ${esc(vehicle.name || vehicle.category)}</option>`,
    )
    .join("");
  const addForm = canWriteFuel()
    ? `<section class="card fleet-section" id="fuel-form"><h2>Record fuel transaction</h2><form class="fleet-form" data-form="fuel-create"><label>Vehicle<select name="vehicleId" required><option value="">Select vehicle</option>${vehicleOptions}</select></label>${field("Transaction date", "transactionDate", new Date().toISOString().slice(0, 10), "date", "required")}${field("Odometer (km)", "odometerKm", "", "number", "required min='1' step='1'")}${field("Fuel volume (litres)", "volumeLitres", "", "number", "required min='0.01' step='0.01'")}${field("Total cost (NGN)", "cost", "", "number", "required min='0.01' step='0.01'")}${field("Station / vendor", "station", "", "text", "maxlength='120'")}${field("Receipt reference", "receiptReference", "", "text", "maxlength='80'")}<label class="fleet-check"><input name="fullTank" type="checkbox" checked> Full tank (include in full-to-full consumption estimate)</label><div class="fleet-form-actions"><button class="btn btn--primary">Record fuel purchase</button></div></form></section>`
    : "";
  const rows = transactions
    .map((record) => {
      const vehicle = vehicles.find((item) => item.id === record.vehicleId);
      const edit = canWriteFuel()
        ? `<details class="fleet-edit-details"><summary>Edit</summary><form class="fleet-edit-form" data-form="fuel-update" data-id="${esc(record.id)}">${field("Date", "transactionDate", dateOnly(record.transactionDate), "date")}${field("Odometer (km)", "odometerKm", record.odometerKm, "number", "min='1' step='1'")}${field("Litres", "volumeLitres", record.volumeLitres, "number", "min='0.01' step='0.01'")}${field("Cost", "cost", record.cost, "number", "min='0.01' step='0.01'")}${field("Station", "station", record.station)}${field("Receipt ref.", "receiptReference", record.receiptReference)}<label class="fleet-check"><input name="fullTank" type="checkbox" ${record.fullTank ? "checked" : ""}> Full tank</label><button class="btn btn--secondary btn--sm">Save</button><button type="button" class="btn btn--danger btn--sm" data-action="delete-fuel" data-id="${esc(record.id)}">Delete</button></form></details>`
        : "—";
      return `<tr><td>${dateOnly(record.transactionDate)}</td><td>${esc(vehicle?.plate || record.vehicleId)}<small>${esc(vehicle?.name || "")}</small></td><td>${Number(record.odometerKm).toLocaleString()} km</td><td>${Number(record.volumeLitres).toLocaleString()} L ${record.fullTank ? badge("full tank") : ""}</td><td>${amount(record.cost, record.currency)}</td><td>${esc(record.station || "—")}<small>${esc(record.receiptReference || "")}</small></td><td>${edit}</td></tr>`;
    })
    .join("");
  const estimates = fullTankStats(transactions, vehicles)
    .map(
      (item) =>
        `<tr><td>${esc(item.vehicle.plate)}</td><td>${item.distance.toLocaleString()} km</td><td>${item.litres.toFixed(1)} L</td><td>${item.rate.toFixed(2)} L/100 km</td><td>${amount(item.costPerKm)} / km</td></tr>`,
    )
    .join("");
  return `${mockNotice()}<section class="fleet-stats"><article class="card"><span>Recorded transactions</span><strong>${report.fuel?.transactions ?? transactions.length}</strong></article><article class="card"><span>Recorded fuel</span><strong>${Number(report.fuel?.litres || 0).toLocaleString()} L</strong></article><article class="card"><span>Recorded fuel spend</span><strong>${amount(report.fuel?.cost || 0)}</strong></article></section>${addForm}<section class="card fleet-section"><h2>Fuel transaction history</h2>${filterForm([], ["transactionDate", "cost", "odometerKm", "volumeLitres"])}${table(["Date", "Vehicle", "Odometer", "Volume", "Cost", "Station / receipt", "Actions"], rows)}${pagination(meta.total, meta.totalPages)}</section><section class="card fleet-section"><h2>Consumption estimates</h2><p class="muted">Full-to-full estimates use only consecutive transactions marked as full-tank. They are indicative and depend on accurate odometer and fill records.</p>${table(["Vehicle", "Measured distance", "Fuel added", "Estimated consumption", "Estimated fuel cost"], estimates)}</section>`;
}
async function renderContent() {
  switch (state.page) {
    case "vehicles":
      return renderVehicles();
    case "drivers":
      return renderDrivers();
    case "maintenance":
      return renderMaintenance();
    case "fuel":
      return renderFuel();
    case "vehicle-details":
      return renderVehicleDetails();
    case "driver-details":
      return renderDriverDetails();
    default:
      return `<div class="notice">This fleet page is not available.</div>`;
  }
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
  if (controls[values.activeIndex]) controls[values.activeIndex].focus();
}
async function render(preserveForm = false) {
  const content = document.querySelector("#fleet-content");
  const savedValues = preserveForm ? snapshotFormValues(content) : [];
  const savedFiles = preserveForm
    ? [...content.querySelectorAll('input[type="file"]')]
    : [];
  content.innerHTML = `<p class="muted" role="status">Loading fleet records…</p>`;
  try {
    content.innerHTML = await renderContent();
    if (preserveForm) {
      const fileInputs = [...content.querySelectorAll('input[type="file"]')];
      savedFiles.forEach((element, index) =>
        fileInputs[index]?.replaceWith(element),
      );
      restoreFormValues(content, savedValues);
    }
  } catch (error) {
    content.innerHTML = `<div class="notice fleet-feedback--error"><strong>Could not load fleet records.</strong><p>${esc(error?.message || "The request failed.")}</p><button class="btn btn--secondary btn--sm" data-action="refresh">Try again</button></div>`;
  }
  showFeedback(state.feedback, state.isError);
}
function formValues(form) {
  const values = Object.fromEntries(new FormData(form).entries());
  if (form.elements.fullTank) values.fullTank = form.elements.fullTank.checked;
  return values;
}
async function handleSubmit(form) {
  const type = form.dataset.form,
    id = form.dataset.id,
    values = formValues(form);
  try {
    if (type === "filter") {
      state.search = values.search || "";
      state.status = values.status || "";
      state.sortBy = values.sortBy || "createdAt";
      state.sortDir = values.sortDir || "desc";
      state.pageNumber = 1;
      state.feedback = "";
      await render();
      return;
    }
    if (type === "vehicle-create") {
      await api.fleet.createVehicle(values);
      state.feedback =
        "Vehicle registered. Upload and manually verify required documents before marking it available.";
      state.pageNumber = 1;
    } else if (type === "vehicle-update") {
      await api.fleet.updateVehicle(id, values);
      state.feedback = "Vehicle details saved.";
    } else if (type === "vehicle-status") {
      await api.fleet.updateVehicle(id, { status: values.status });
      state.feedback = "Vehicle status updated.";
    } else if (type === "driver-create") {
      await api.fleet.createDriver(values);
      state.feedback =
        "Driver registered off duty. Add and manually verify the licence before assigning work.";
      state.pageNumber = 1;
    } else if (type === "driver-update") {
      await api.fleet.updateDriver(id, values);
      state.feedback = "Driver and shift details saved.";
    } else if (type === "driver-status") {
      await api.fleet.updateDriver(id, values);
      state.feedback = "Driver availability and shift updated.";
    } else if (type === "vehicle-document" || type === "driver-document") {
      const payload = new FormData(form);
      const file = payload.get("file");
      if (!file?.name) payload.delete("file");
      if (type === "vehicle-document")
        await api.fleet.addVehicleDocument(id, payload);
      else await api.fleet.addDriverDocument(id, payload);
      state.feedback =
        "Document metadata submitted for manual review. No external verification was performed.";
    } else if (type === "maintenance-create") {
      await api.fleet.createMaintenance(values);
      state.feedback =
        "Maintenance record saved. Vehicles in active maintenance are blocked from dispatch.";
    } else if (type === "maintenance-update") {
      await api.fleet.updateMaintenance(id, values);
      state.feedback = "Maintenance record updated.";
    } else if (type === "fuel-create") {
      await api.fleet.createFuel(values);
      state.feedback = "Fuel transaction and odometer reading recorded.";
    } else if (type === "fuel-update") {
      await api.fleet.updateFuel(id, values);
      state.feedback = "Fuel transaction updated.";
    } else return;
    state.isError = false;
    await render();
  } catch (error) {
    showFeedback(error?.message || "The request failed.", true);
  }
}
async function handleAction(button) {
  const action = button.dataset.action,
    id = button.dataset.id;
  try {
    if (action === "refresh") {
      await render();
      return;
    }
    if (action === "previous-page" || action === "next-page") {
      state.pageNumber = Math.max(
        1,
        state.pageNumber + (action === "next-page" ? 1 : -1),
      );
      await render();
      return;
    }
    if (action === "review-vehicle-document")
      await api.fleet.reviewVehicleDocument(state.recordId, id, {
        status: button.dataset.status,
      });
    else if (action === "review-driver-document")
      await api.fleet.reviewDriverDocument(state.recordId, id, {
        status: button.dataset.status,
      });
    else if (action === "delete-vehicle-document")
      await api.fleet.deleteVehicleDocument(state.recordId, id);
    else if (action === "delete-driver-document")
      await api.fleet.deleteDriverDocument(state.recordId, id);
    else if (action === "delete-vehicle") {
      if (
        !window.confirm(
          "Delete this vehicle? Vehicles with assignment, maintenance or fuel history cannot be deleted.",
        )
      )
        return;
      await api.fleet.deleteVehicle(id);
      location.href = href("vehicles");
      return;
    } else if (action === "delete-driver") {
      if (
        !window.confirm(
          "Delete this driver? Drivers with assignment history cannot be deleted.",
        )
      )
        return;
      await api.fleet.deleteDriver(id);
      location.href = href("drivers");
      return;
    } else if (action === "maintenance-status")
      await api.fleet.updateMaintenance(id, { status: button.dataset.status });
    else if (action === "delete-maintenance") {
      if (
        !window.confirm("Delete this scheduled/cancelled maintenance record?")
      )
        return;
      await api.fleet.deleteMaintenance(id);
    } else if (action === "delete-fuel") {
      if (
        !window.confirm(
          "Delete this fuel transaction and recompute the recorded odometer?",
        )
      )
        return;
      await api.fleet.deleteFuel(id);
    } else return;
    state.feedback = "Fleet record updated.";
    state.isError = false;
    await render();
  } catch (error) {
    showFeedback(error?.message || "The request failed.", true);
  }
}
function pageAllowed(page) {
  if (hasRole("super_admin")) return true;
  if (state.app === "operations") {
    if (hasRole("operations"))
      return [
        "vehicles",
        "drivers",
        "maintenance",
        "fuel",
        "vehicle-details",
        "driver-details",
      ].includes(page);
    if (hasRole("dispatcher"))
      return [
        "vehicles",
        "drivers",
        "vehicle-details",
        "driver-details",
      ].includes(page);
    return false;
  }
  if (hasRole("management"))
    return [
      "vehicles",
      "drivers",
      "maintenance",
      "fuel",
      "vehicle-details",
      "driver-details",
    ].includes(page);
  if (hasRole("finance")) return page === "fuel";
  return false;
}
export async function initFleetPortal() {
  state.app = document.body.dataset.app || "operations";
  state.page =
    document.body.dataset.fleetPage ||
    location.pathname
      .split("/")
      .pop()
      .replace(/\.html$/, "");
  state.recordId = new URLSearchParams(location.search).get("id") || "";
  const prefix =
    state.app === "operations"
      ? "../components/operations/"
      : "../components/management/";
  const user = await initAppPage({
    app: state.app,
    header: `${prefix}header.txt`,
    sidebar: `${prefix}sidebar.html`,
  });
  if (!user) return;
  state.roles = user.roles || [];
  const main = document.querySelector("#main");
  document.querySelectorAll("#app-sidebar [data-nav]").forEach((anchor) => {
    const target = new URL(anchor.href, location.href).pathname
      .split("/")
      .pop()
      .replace(/\.html$/, "");
    const fleetPages = [
      "fleet",
      "drivers",
      "maintenance",
      "fuel",
      "vehicle-details",
      "driver-details",
    ];
    if (fleetPages.includes(target)) {
      const page =
        target === "fleet"
          ? "vehicles"
          : target === "vehicle-details"
            ? "vehicles"
            : target === "driver-details"
              ? "drivers"
              : target;
      anchor.hidden = !pageAllowed(page);
    }
  });
  if (!pageTitles[state.page] || !pageAllowed(state.page)) {
    main.innerHTML = `<div class="notice fleet-feedback--error"><strong>Access denied.</strong><p>Your role cannot open this fleet page.</p></div>`;
    return;
  }
  if (
    ["vehicle-details", "driver-details"].includes(state.page) &&
    !state.recordId
  ) {
    main.innerHTML = `<div class="notice fleet-feedback--error"><strong>Record not found.</strong><p>Select a vehicle or driver from its directory.</p><a class="btn btn--secondary" href="${href(state.page === "vehicle-details" ? "vehicles" : "drivers")}">Return to directory</a></div>`;
    return;
  }
  main.innerHTML = `${pageHeader()}<div id="fleet-feedback" class="fleet-feedback" role="status" hidden></div><div id="fleet-content" aria-live="polite"></div>`;
  main.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (button) handleAction(button);
  });
  main.addEventListener("submit", (event) => {
    const form = event.target.closest("form[data-form]");
    if (!form) return;
    event.preventDefault();
    handleSubmit(form);
  });
  await render();
  const poll = () => {
    if (state.page === "vehicles")
      return api.fleet.listVehicles({
        page: 1,
        pageSize: 100,
        search: state.search,
      });
    if (state.page === "drivers")
      return api.fleet.listDrivers({
        page: 1,
        pageSize: 100,
        search: state.search,
      });
    if (state.page === "maintenance")
      return api.fleet.listMaintenance({
        page: 1,
        pageSize: 100,
        search: state.search,
        status: state.status,
      });
    if (state.page === "fuel")
      return api.fleet.listFuel({
        page: 1,
        pageSize: 100,
        search: state.search,
      });
    if (state.page === "vehicle-details")
      return Promise.all([
        api.fleet.getVehicle(state.recordId),
        api.fleet.listVehicleDocuments(state.recordId),
      ]);
    return Promise.all([
      api.fleet.getDriver(state.recordId),
      api.fleet.listDriverDocuments(state.recordId),
    ]);
  };
  stopRealtime = subscribeToUpdates({
    poll,
    onUpdate: () => render(true),
    onError: (error) => console.error("Fleet live refresh failed.", error),
    intervalMs: 10000,
  });
  window.addEventListener("pagehide", stopRealtime, { once: true });
}
