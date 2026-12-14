import { api } from "../core/api.js";
import { CONFIG } from "../core/config.js";
import { initDriverPage } from "../components/loader-page.js";
import { escapeHtml, formatDate, formatDateTime } from "../core/utils.js";
import {
  flushDriverQueue,
  listQueuedActions,
  markQueuedActionBlocked,
  removeQueuedAction,
  retryQueuedAction,
  saveQueuedAction,
} from "./offline.js";

const page = document.body.dataset.driverPage || "home";
const root = document.querySelector("[data-driver-content]");
const feedback = document.querySelector("[data-driver-feedback]");
const jobId = new URLSearchParams(location.search).get("job");
let currentJob = null;

function dataOf(response) {
  return response?.data ?? null;
}
function recordsOf(response) {
  const data = dataOf(response);
  return Array.isArray(data?.items) ? data.items : [];
}
function id() {
  return (
    globalThis.crypto?.randomUUID?.() ||
    `drv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
}
function esc(value) {
  return escapeHtml(value ?? "");
}
function when(value) {
  return value ? formatDateTime(value) : "Not recorded";
}
function isSimulated(job) {
  return CONFIG.useMock || job?.pod?.simulated === true;
}
function statusText(status) {
  return String(status || "assigned").replace(/_/g, " ");
}
function feedbackMessage(message, type = "info") {
  if (!feedback) return;
  feedback.textContent = message;
  feedback.dataset.kind = type;
  feedback.hidden = false;
  feedback.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
function hideFeedback() {
  if (feedback) {
    feedback.hidden = true;
    feedback.textContent = "";
  }
}
function actionUrl(file, job = currentJob) {
  return job ? `${file}?job=${encodeURIComponent(job.id)}` : file;
}
function photoUploadHint() {
  return `<p class="driver-help">JPG or PNG, up to 5 MB each. Files are sent to the authorized shipment API.</p>`;
}
function photoInput(label = "Add photos", multiple = true) {
  return `<label class="driver-field">${label}<input type="file" name="photos" accept="image/jpeg,image/png" capture="environment" ${multiple ? "multiple" : ""} required></label><div class="driver-photo-preview" data-photo-preview aria-live="polite"></div>${photoUploadHint()}`;
}
function jobRoute(job) {
  return `<div class="driver-route"><div><span class="driver-eyebrow">PICKUP</span><strong>${esc(job.origin || job.load?.origin || "Pickup location not provided")}</strong></div><span class="driver-route-arrow" aria-hidden="true">↓</span><div><span class="driver-eyebrow">DELIVERY</span><strong>${esc(job.destination || job.load?.destination || "Destination not provided")}</strong></div></div>`;
}
function jobCard(job) {
  const date = job.load?.pickupDate
    ? formatDate(job.load.pickupDate)
    : "Schedule not provided";
  const needsResponse = job.dispatchStatus === "assigned";
  return `<article class="driver-job-card">
    <div class="driver-card-top"><strong>${esc(job.load?.reference || job.loadReference || job.reference || job.id)}</strong><span class="driver-status" data-status="${esc(job.status)}">${esc(statusText(job.status))}</span></div>
    ${jobRoute(job)}
    <div class="driver-job-meta"><span>${esc(job.load?.cargo || "Cargo details unavailable")}</span><span>${esc(date)}</span></div>
    <a class="btn btn--primary driver-full-button" href="${actionUrl("job-details.html", job)}">${needsResponse ? "Review assignment" : "Open job"}</a>
  </article>`;
}
function jobList(items, empty) {
  return items.length
    ? `<div class="driver-job-list">${items.map(jobCard).join("")}</div>`
    : `<section class="driver-empty"><div class="driver-empty-icon" aria-hidden="true">✓</div><h2>Nothing to show yet</h2><p>${esc(empty)}</p><a class="btn btn--secondary driver-full-button" href="jobs.html">Refresh my jobs</a></section>`;
}
function historyJobCard(job) {
  return `<article class="driver-job-card">
    <div class="driver-card-top"><strong>${esc(job.load?.reference || job.loadReference || job.reference || job.id)}</strong><span class="driver-status" data-status="${esc(job.status)}">${esc(statusText(job.status))}</span></div>
    ${jobRoute(job)}${job.status === "delivered" ? `<p class="driver-help">Delivered ${esc(when(job.deliveredAt))} · POD ${job.pod?.validationStatus === "validated" ? (isSimulated(job) ? "validated in simulation" : "validated by API") : "not available"}</p>` : `<p class="driver-help">Assignment closed ${esc(when(job.cancelledAt || job.lastUpdate))} · ${esc(job.cancellationReason || "No cancellation reason recorded.")}</p>`}
    <a class="btn btn--secondary driver-full-button" href="${actionUrl("job-details.html", job)}">View record</a>
  </article>`;
}
function historySection(jobs, title = "Recent job history", limit = 2) {
  return `<section class="driver-section"><div class="driver-section-heading"><div><p class="driver-eyebrow">PAST JOBS</p><h2>${title}</h2></div><a href="history.html">View all</a></div>${jobs.length ? `<div class="driver-job-list">${jobs.slice(0, limit).map(historyJobCard).join("")}</div>` : `<div class="driver-empty driver-empty--compact"><p>Completed and cancelled assignments will appear here when the API records their outcome.</p></div>`}</section>`;
}
function summaryRows(job) {
  const cargo = job.load?.cargo || "Cargo details are not available.";
  const vehicle = job.vehicle
    ? `${job.vehicle.name || job.vehicle.plate || "Assigned vehicle"} · ${job.vehicle.plate || ""}`
    : "Vehicle details unavailable";
  const pickupDate = job.load?.pickupDate
    ? formatDate(job.load.pickupDate)
    : "Not provided";
  return `<dl class="driver-facts">
    <div><dt>Job reference</dt><dd>${esc(job.load?.reference || job.loadReference || job.reference)}</dd></div>
    <div><dt>Cargo</dt><dd>${esc(cargo)}</dd></div>
    <div><dt>Weight</dt><dd>${job.load?.weightKg ? `${Number(job.load.weightKg).toLocaleString()} kg` : "Not provided"}</dd></div>
    <div><dt>Vehicle</dt><dd>${esc(vehicle)}</dd></div>
    <div><dt>Pickup date</dt><dd>${esc(pickupDate)}</dd></div>
    <div><dt>Delivery ETA</dt><dd>${job.eta ? esc(formatDateTime(job.eta)) : "Not provided"}</dd></div>
    <div><dt>Shipment status</dt><dd>${esc(statusText(job.status))}</dd></div>
  </dl>`;
}
function stepLink(label, file) {
  return `<a class="btn btn--primary driver-full-button" href="${actionUrl(file)}">${label}</a>`;
}
function actionForm(action, label, fields = "", buttonClass = "btn--primary") {
  return `<form class="driver-form" data-driver-action="${action}">
    <input type="hidden" name="action" value="${action}"><input type="hidden" name="actionId" value="">
    ${fields}<button class="btn ${buttonClass} driver-full-button" type="submit">${label}</button>
  </form>`;
}
function renderHome(profile, jobs, historyJobs = []) {
  const greeting = profile.fullName
    ? `Welcome back, ${esc(profile.fullName.split(/\s+/)[0])}`
    : "Welcome to your driver workspace";
  const active = jobs.find(
    (job) => !["delivered", "cancelled"].includes(job.status),
  );
  const count = jobs.filter((job) => job.dispatchStatus === "assigned").length;
  root.innerHTML = `<section class="driver-welcome"><p class="driver-eyebrow">DRIVER HOME</p><h1>${greeting}</h1><p>Keep your assignments, pickup checks and delivery proof in one place.</p></section>
    <section class="driver-metrics" aria-label="Job summary">
      <article><span>Active jobs</span><strong>${jobs.length}</strong></article>
      <article><span>Awaiting response</span><strong>${count}</strong></article>
    </section>
    <section class="driver-section"><div class="driver-section-heading"><div><p class="driver-eyebrow">NEXT UP</p><h2>${active ? "Your current assignment" : "No active job"}</h2></div><a href="jobs.html">All jobs</a></div>
      ${active ? jobCard(active) : `<div class="driver-empty driver-empty--compact"><p>New dispatch assignments will appear here when Operations assigns them to your driver account.</p><a class="btn btn--secondary driver-full-button" href="jobs.html">Check my jobs</a></div>`}
    </section>${historySection(historyJobs)}`;
}
function renderJobs(jobs, historyJobs = []) {
  root.innerHTML = `<section class="driver-welcome"><p class="driver-eyebrow">ASSIGNMENTS</p><h1>My Jobs</h1><p>Review each assignment before accepting it. Job details and actions are tied to your driver account.</p>${CONFIG.useMock ? '<p class="driver-help">Demo mode: the sample assignment and its milestones are simulated.</p>' : ""}</section>
    <section class="driver-section"><div class="driver-section-heading"><h2>Current assignments</h2></div>${jobs.length ? jobList(jobs, "No assigned jobs are available right now.") : `<div class="driver-empty"><h2>No assigned jobs</h2><p>When Operations assigns a shipment to you, it will appear here.</p><button class="btn btn--secondary driver-full-button" type="button" data-refresh>Refresh jobs</button></div>`}</section>${historySection(historyJobs, "Recent outcomes")}`;
}
function renderJobDetails(job) {
  let action = "";
  if (job.dispatchStatus === "assigned") {
    const rejectFields = `<label class="driver-field">Reason for rejecting<textarea name="reason" minlength="3" maxlength="500" required placeholder="Tell Operations why you cannot take this job"></textarea></label>`;
    action = `<section class="driver-section driver-decision"><h2>Respond to assignment</h2><p>Accept only if you can complete this delivery. If you reject it, Operations will be notified and the vehicle released.</p>
      ${actionForm("accept", "Accept assignment")}
      ${actionForm("reject", "Reject assignment", rejectFields, "btn--danger")}
    </section>`;
  } else if (job.status === "accepted") {
    action = `<section class="driver-section"><h2>Next step</h2><p>Confirm your arrival and inspect the cargo at pickup.</p>${stepLink("Go to pickup", "pickup.html")}</section>`;
  } else if (job.status === "picked_up") {
    action = `<section class="driver-section"><h2>Pickup recorded</h2><p>Continue to transit and share a one-time location update if needed.</p>${stepLink("Open transit", "transit.html")}</section>`;
  } else if (job.status === "in_transit" || job.status === "out_for_delivery") {
    action = `<section class="driver-section"><h2>Shipment in progress</h2>${stepLink(job.status === "out_for_delivery" ? "Complete delivery" : "Open transit", job.status === "out_for_delivery" ? "delivery.html" : "transit.html")}</section>`;
  } else if (job.status === "delivered") {
    action = `<section class="driver-section"><h2>${isSimulated(job) ? "Delivery complete (simulated)" : "Delivery confirmed by API"}</h2><p>${isSimulated(job) ? "Mock POD validation was recorded" : "The API confirmed proof of delivery"} at ${esc(when(job.deliveredAt))}.</p></section>`;
  }
  root.innerHTML = `<section class="driver-welcome"><p class="driver-eyebrow">JOB DETAILS</p><h1>${esc(job.load?.reference || job.loadReference || job.reference)}</h1><p>Assignment ${esc(statusText(job.dispatchStatus))} · Shipment ${esc(statusText(job.status))}</p></section>
    <section class="driver-section">${jobRoute(job)}${summaryRows(job)}</section>
    <section class="driver-section"><h2>Timeline</h2>${renderTimeline(job.timeline)}</section>${action}`;
}
function renderTimeline(timeline = []) {
  if (!timeline.length)
    return `<p class="driver-help">No shipment events have been recorded yet.</p>`;
  return `<ol class="driver-timeline">${timeline
    .map((event) => {
      const label = event.label || statusText(event.status);
      const displayLabel =
        (CONFIG.useMock || event.simulated) &&
        !String(label).toLowerCase().includes("simulat")
          ? `${label} (simulated)`
          : label;
      return `<li><span class="driver-timeline-dot" aria-hidden="true"></span><div><strong>${esc(displayLabel)}</strong><time>${esc(when(event.at))}</time></div></li>`;
    })
    .join("")}</ol>`;
}
function renderPickup(job) {
  const arrived = !!job.pickupArrivalAt;
  let content = "";
  if (job.status === "accepted" && !arrived) {
    const pickupMap = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(job.origin || "")}`;
    content = `<section class="driver-section"><h2>Pickup location</h2>${jobRoute(job)}<a class="btn btn--secondary driver-full-button" href="${pickupMap}" target="_blank" rel="noopener noreferrer">Navigate to pickup</a><p>Confirm arrival when you are at the pickup point. The time is recorded by the API.</p>${actionForm("pickup_arrival", "Confirm arrival")}</section>`;
  } else if (job.status === "accepted" && arrived) {
    content = `<section class="driver-section"><h2>Inspect and load cargo</h2><p class="driver-callout">Arrival recorded: <strong>${esc(when(job.pickupArrivalAt))}</strong></p>
      ${actionForm("pickup_complete", "Confirm loading", `<label class="driver-field">Cargo condition<select name="cargoCondition" required><option value="">Choose condition</option><option value="good">Good — no visible damage</option><option value="damaged">Damage observed</option><option value="partial">Partial cargo received</option></select></label>${photoInput("Pickup photographs")}<label class="driver-field">Pickup notes<textarea name="notes" maxlength="1000" placeholder="Describe cargo condition or exceptions"></textarea></label>`)}</section>`;
  } else if (job.status === "picked_up") {
    content = `<section class="driver-section"><h2>Pickup confirmed</h2><p>Recorded at ${esc(when(job.pickup?.confirmedAt))}. You can continue to transit.</p>${stepLink("Go to transit", "transit.html")}</section>`;
  } else {
    content = `<section class="driver-empty"><h2>Pickup is not available</h2><p>Current shipment status: ${esc(statusText(job.status))}.</p><a class="btn btn--secondary driver-full-button" href="${actionUrl("job-details.html", job)}">View job</a></section>`;
  }
  root.innerHTML = `<section class="driver-welcome"><p class="driver-eyebrow">PICKUP</p><h1>Confirm pickup</h1><p>Record arrival, inspect cargo and confirm loading.</p></section>${content}`;
}
function renderTransit(job) {
  const isTransit = job.status === "in_transit";
  const isAtDelivery = job.status === "out_for_delivery";
  const location = job.lastKnownLocation;
  const mapUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(job.destination || "")}`;
  let progression = "";
  if (job.status === "picked_up")
    progression = `<section class="driver-section"><h2>Start your trip</h2><p>Pickup is confirmed. Start transit when you leave the pickup location.</p>${actionForm("start_transit", "Start transit")}</section>`;
  if (isTransit)
    progression = `<section class="driver-section"><h2>At the destination?</h2><p>Confirm arrival when you reach the delivery location.</p>${stepLink("Continue to delivery", "delivery.html")}</section>`;
  if (isAtDelivery)
    progression = `<section class="driver-section"><h2>You have arrived</h2><p>Continue to delivery proof.</p>${stepLink("Open delivery", "delivery.html")}</section>`;
  root.innerHTML = `<section class="driver-welcome"><p class="driver-eyebrow">TRANSIT</p><h1>${isAtDelivery ? "At delivery" : isTransit ? "Shipment in transit" : "Trip status"}</h1><p>Location is shared only when you request a one-time update. Background GPS tracking is not used.</p></section>
    <section class="driver-section">${jobRoute(job)}<div class="driver-status-panel"><span class="driver-status" data-status="${esc(job.status)}">${esc(statusText(job.status))}</span><p>${location ? `Last shared location: ${Number(location.latitude).toFixed(5)}, ${Number(location.longitude).toFixed(5)} · ${esc(when(location.capturedAt))}` : "No location shared from this device."}</p></div>
      <a class="btn btn--secondary driver-full-button" href="${mapUrl}" target="_blank" rel="noopener noreferrer">Open navigation</a>
      ${isTransit ? `<button class="btn btn--secondary driver-full-button" type="button" data-location-update>Share current location once</button>` : ""}
    </section>${progression}
    ${
      isTransit
        ? `<section class="driver-section"><h2>Report a delay</h2>${actionForm("delay", "Send delay report", `<label class="driver-field">Details<textarea name="details" minlength="3" maxlength="1000" required placeholder="What changed and what is your revised ETA?"></textarea></label>`, "btn--secondary")}</section>
    <section class="driver-section"><h2>Report an incident</h2>${actionForm("incident", "Send incident report", `<label class="driver-field">Details<textarea name="details" minlength="3" maxlength="1000" required placeholder="Describe the incident and any immediate safety concerns"></textarea></label>`, "btn--danger")}</section>
    <section class="driver-section"><h2>Contact Operations</h2>${actionForm("contact_operations", "Request Operations contact", `<label class="driver-field">Message<textarea name="details" minlength="3" maxlength="1000" required placeholder="How can Operations help?"></textarea></label>`, "btn--secondary")}</section>`
        : ""
    }
    <section class="driver-section"><h2>Shipment timeline</h2>${renderTimeline(job.timeline)}</section>`;
}
function renderDelivery(job) {
  let content = "";
  if (job.status === "in_transit") {
    content = `<section class="driver-section"><h2>Delivery location</h2>${jobRoute(job)}<p>Confirm arrival at the destination before recording proof of delivery.</p>${actionForm("delivery_arrival", "Confirm delivery arrival")}</section>`;
  } else if (job.status === "out_for_delivery") {
    const expectedRecipient =
      job.load?.deliveryContact ||
      job.load?.receiverName ||
      "No delivery contact provided";
    const expectedPhone =
      job.load?.deliveryPhone || job.load?.receiverPhone || "";
    content = `<section class="driver-section"><h2>Recipient and proof</h2><p>On-file recipient: <strong>${esc(expectedRecipient)}</strong>${expectedPhone ? ` · ${esc(expectedPhone)}` : ""}</p><p>Shipment completion is recorded only after the API validates the recipient, photos and signature.</p>
      <form class="driver-form" data-driver-pod>
        <input type="hidden" name="actionId" value=""><input type="hidden" name="signature" value="">
        <label class="driver-field">Recipient full name<input name="recipientName" autocomplete="name" minlength="2" maxlength="120" required></label>
        <label class="driver-field">Recipient phone (optional)<input name="recipientPhone" type="tel" autocomplete="tel" maxlength="30"></label>
        ${photoInput("Delivery photographs")}
        <label class="driver-field">Delivery notes<textarea name="notes" maxlength="1000" placeholder="Condition, quantity delivered or exceptions"></textarea></label>
        <div class="driver-field"><span>Recipient signature</span><canvas class="driver-signature" data-signature role="img" aria-label="Signature capture area. Draw the recipient's signature here." tabindex="0"></canvas><p class="driver-help">Ask the recipient to sign using touch or mouse.</p><button class="btn btn--secondary" type="button" data-clear-signature>Clear signature</button></div>
        <button class="btn btn--primary driver-full-button" type="submit">Submit proof of delivery</button>
      </form></section>`;
  } else if (job.status === "delivered") {
    content = `<section class="driver-section driver-callout"><h2>${isSimulated(job) ? "Delivery complete (simulated)" : "Delivery confirmed by API"}</h2><p>${isSimulated(job) ? "Mock POD validation was recorded" : "POD validated"} at ${esc(when(job.pod?.submittedAt || job.deliveredAt))}.</p><p>Recipient: ${esc(job.pod?.recipientName || "Recorded")}</p></section>`;
  } else {
    content = `<section class="driver-empty"><h2>Delivery is not ready</h2><p>Current shipment status: ${esc(statusText(job.status))}.</p><a class="btn btn--secondary driver-full-button" href="${actionUrl("transit.html", job)}">Return to transit</a></section>`;
  }
  root.innerHTML = `<section class="driver-welcome"><p class="driver-eyebrow">DELIVERY</p><h1>Complete delivery</h1><p>Confirm arrival and capture complete proof for the shipment.</p></section>${content}`;
  if (job.status === "out_for_delivery") initSignature();
}
function renderHistory(jobs) {
  root.innerHTML = `<section class="driver-welcome"><p class="driver-eyebrow">PAST JOBS</p><h1>Job history</h1><p>Completed deliveries, cancelled assignments and their recorded outcomes.</p>${CONFIG.useMock ? '<p class="driver-help">Demo mode: these history records and POD outcomes are simulated.</p>' : ""}</section>
    <section class="driver-section">${jobs.length ? `<div class="driver-job-list">${jobs.map(historyJobCard).join("")}</div>` : `<div class="driver-empty"><h2>No job history yet</h2><p>Completed or cancelled assignments will appear here when the API records their outcome.</p></div>`}</section>`;
}
function renderProfile(profile) {
  root.innerHTML = `<section class="driver-welcome"><p class="driver-eyebrow">YOUR ACCOUNT</p><h1>Driver profile</h1><p>Keep your contact details current. Fleet compliance records are managed by Operations.</p></section>
    <section class="driver-section"><h2>Contact details</h2><form class="driver-form" data-driver-profile>
      <label class="driver-field">Full name<input name="fullName" autocomplete="name" required minlength="2" maxlength="120" value="${esc(profile.fullName)}"></label>
      <label class="driver-field">Phone<input name="phone" type="tel" autocomplete="tel" required maxlength="30" value="${esc(profile.phone)}"></label>
      <label class="driver-field">Email<input value="${esc(profile.email)}" readonly></label>
      <label class="driver-field">Employee ID<input value="${esc(profile.employeeRef || "Not linked")}" readonly></label>
      <button class="btn btn--primary driver-full-button" type="submit">Save contact details</button>
    </form></section>
    <section class="driver-section"><h2>Fleet compliance</h2><dl class="driver-facts">
      <div><dt>Licence</dt><dd>${esc(profile.licenceNumber || "Not on file")}</dd></div>
      <div><dt>Licence expiry</dt><dd>${profile.licenceExpiry ? esc(formatDate(profile.licenceExpiry)) : "Not on file"}</dd></div>
      <div><dt>Availability</dt><dd>${esc(statusText(profile.availability))}</dd></div>
      <div><dt>Shift</dt><dd>${esc(statusText(profile.shiftStatus))}</dd></div>
    </dl><p class="driver-help">Contact Operations to update or verify licence and medical documents.</p></section>`;
}
function initSignature() {
  const canvas = root.querySelector("[data-signature]");
  if (!canvas) return;
  const context = canvas.getContext("2d");
  let hasInk = false,
    drawing = false;
  const sizeCanvas = () => {
    const previous =
      hasInk && canvas.width ? canvas.toDataURL("image/png") : null;
    const rect = canvas.getBoundingClientRect(),
      ratio = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.lineWidth = 2.5;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#10243a";
    if (previous) {
      const image = new Image();
      image.onload = () =>
        context.drawImage(image, 0, 0, rect.width, rect.height);
      image.src = previous;
    }
  };
  sizeCanvas();
  const point = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  canvas.addEventListener("pointerdown", (event) => {
    drawing = true;
    canvas.setPointerCapture(event.pointerId);
    const p = point(event);
    context.beginPath();
    context.moveTo(p.x, p.y);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drawing) return;
    hasInk = true;
    const p = point(event);
    context.lineTo(p.x, p.y);
    context.stroke();
  });
  canvas.addEventListener("pointerup", () => {
    drawing = false;
  });
  canvas.addEventListener("pointercancel", () => {
    drawing = false;
  });
  root
    .querySelector("[data-clear-signature]")
    ?.addEventListener("click", () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      hasInk = false;
      canvas.dataset.hasInk = "false";
    });
  canvas.dataset.hasInk = "false";
  canvas.addEventListener("pointerup", () => {
    if (hasInk) canvas.dataset.hasInk = "true";
  });
  window.addEventListener("resize", sizeCanvas);
}
function previewFiles(input) {
  const target = input.form?.querySelector("[data-photo-preview]");
  if (!target) return;
  target.replaceChildren();
  for (const file of input.files || []) {
    const image = document.createElement("img");
    image.alt = `Selected photo: ${file.name}`;
    image.src = URL.createObjectURL(file);
    image.addEventListener("load", () => URL.revokeObjectURL(image.src), {
      once: true,
    });
    target.append(image);
  }
}
function parseErrorMessage(error) {
  return (
    error?.message ||
    "The request could not be completed. Your entered details remain on this page."
  );
}
function isRetryable(error) {
  return !navigator.onLine || error?.status === 0 || error?.status >= 500;
}
async function submitAction(form, action) {
  hideFeedback();
  const formData = new FormData(form);
  const idField = form.elements.actionId;
  if (!idField.value) idField.value = id();
  formData.set("actionId", idField.value);
  const button = form.querySelector('button[type="submit"]');
  if (button) {
    button.disabled = true;
    button.dataset.originalText = button.textContent;
    button.textContent = "Sending…";
  }
  try {
    if (!navigator.onLine)
      throw Object.assign(new Error("You are offline."), { status: 0 });
    const response = await api.driver.submitAction(currentJob.id, formData);
    if (action === "reject") {
      feedbackMessage(
        dataOf(response)?.simulated
          ? "Demo action only: the mock API recorded the rejection; no real dispatch was changed."
          : "Assignment rejection was recorded by the API; Operations has been notified and the vehicle released.",
        "success",
      );
      root.innerHTML = `<section class="driver-empty"><div class="driver-empty-icon" aria-hidden="true">✓</div><h1>Assignment declined</h1><p>Operations received your response. This job is no longer assigned to you.</p><a class="btn btn--primary driver-full-button" href="jobs.html">Return to My Jobs</a></section>`;
      return;
    }
    feedbackMessage("Update sent to the shipment API.", "success");
    await loadPage();
  } catch (error) {
    if (isRetryable(error)) {
      try {
        await saveQueuedAction({
          id: idField.value,
          type: action,
          jobId: currentJob.id,
          formData,
        });
        feedbackMessage(
          "Saved securely on this device. It will retry when your connection returns. The server has not confirmed this action yet.",
          "info",
        );
      } catch (storageError) {
        feedbackMessage(
          `${parseErrorMessage(error)} This browser could not store an offline retry: ${parseErrorMessage(storageError)}`,
          "error",
        );
      }
    } else feedbackMessage(parseErrorMessage(error), "error");
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = button.dataset.originalText || "Submit";
    }
  }
}
async function submitPod(form) {
  hideFeedback();
  const canvas = root.querySelector("[data-signature]");
  if (!canvas || canvas.dataset.hasInk !== "true") {
    feedbackMessage(
      "Capture the recipient's signature before submitting POD.",
      "error",
    );
    return;
  }
  const formData = new FormData(form);
  if (!form.elements.actionId.value) form.elements.actionId.value = id();
  formData.set("actionId", form.elements.actionId.value);
  formData.set("signature", canvas.toDataURL("image/png"));
  const button = form.querySelector('button[type="submit"]');
  if (button) {
    button.disabled = true;
    button.dataset.originalText = button.textContent;
    button.textContent = "Validating POD…";
  }
  const applyResponse = async (response) => {
    const result = dataOf(response);
    if (result?.podValidated !== true || result?.status !== "delivered") {
      await markQueuedActionBlocked(
        form.elements.actionId.value,
        "POD was not validated by the server; shipment completion is unchanged.",
      );
      feedbackMessage(
        "The server did not confirm POD validation. The shipment is not marked delivered.",
        "error",
      );
      return false;
    }
    feedbackMessage(
      result.simulated
        ? "Demo action only: mock POD validation completed. No real delivery was confirmed."
        : "POD validated by the server. Delivery is complete.",
      "success",
    );
    await loadPage();
    return true;
  };
  try {
    if (!navigator.onLine)
      throw Object.assign(new Error("You are offline."), { status: 0 });
    await applyResponse(await api.driver.submitPod(currentJob.id, formData));
  } catch (error) {
    if (isRetryable(error)) {
      try {
        await saveQueuedAction({
          id: form.elements.actionId.value,
          type: "pod",
          jobId: currentJob.id,
          formData,
        });
        feedbackMessage(
          "POD is saved on this device for retry. Delivery is not complete until the API confirms validation.",
          "info",
        );
      } catch (storageError) {
        feedbackMessage(
          `${parseErrorMessage(error)} Offline storage is unavailable: ${parseErrorMessage(storageError)}`,
          "error",
        );
      }
    } else feedbackMessage(parseErrorMessage(error), "error");
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent =
        button.dataset.originalText || "Submit proof of delivery";
    }
  }
}
async function submitProfile(form) {
  hideFeedback();
  const button = form.querySelector('button[type="submit"]');
  if (button) {
    button.disabled = true;
    button.textContent = "Saving…";
  }
  try {
    const response = await api.driver.updateProfile({
      fullName: form.elements.fullName.value.trim(),
      phone: form.elements.phone.value.trim(),
    });
    feedbackMessage(response.message || "Profile updated.", "success");
    await loadPage();
  } catch (error) {
    feedbackMessage(parseErrorMessage(error), "error");
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Save contact details";
    }
  }
}
async function sendLocation() {
  if (!navigator.geolocation) {
    feedbackMessage(
      "This browser does not support one-time location sharing.",
      "error",
    );
    return;
  }
  const button = root.querySelector("[data-location-update]");
  if (button) {
    button.disabled = true;
    button.textContent = "Getting current location…";
  }
  navigator.geolocation.getCurrentPosition(
    async (position) => {
      const formData = new FormData();
      formData.set("action", "location_update");
      formData.set("actionId", id());
      formData.set("latitude", String(position.coords.latitude));
      formData.set("longitude", String(position.coords.longitude));
      formData.set("capturedAt", new Date(position.timestamp).toISOString());
      try {
        if (!navigator.onLine)
          throw Object.assign(new Error("You are offline."), { status: 0 });
        await api.driver.submitAction(currentJob.id, formData);
        feedbackMessage(
          "One-time location update sent to the shipment API.",
          "success",
        );
        await loadPage();
      } catch (error) {
        if (isRetryable(error)) {
          try {
            await saveQueuedAction({
              id: formData.get("actionId"),
              type: "location_update",
              jobId: currentJob.id,
              formData,
            });
            feedbackMessage(
              "Location update queued for retry when you reconnect.",
              "info",
            );
          } catch (storageError) {
            feedbackMessage(
              `Location was not sent: ${parseErrorMessage(storageError)}`,
              "error",
            );
          }
        } else feedbackMessage(parseErrorMessage(error), "error");
      } finally {
        if (button) {
          button.disabled = false;
          button.textContent = "Share current location once";
        }
      }
    },
    (error) => {
      const reasons = {
        1: "Location permission was denied.",
        2: "Your current location is unavailable.",
        3: "Location lookup timed out.",
      };
      feedbackMessage(
        reasons[error.code] ||
          "Could not read the current location. No location was sent.",
        "error",
      );
      if (button) {
        button.disabled = false;
        button.textContent = "Share current location once";
      }
    },
    { enableHighAccuracy: false, maximumAge: 0, timeout: 12000 },
  );
}
async function listJobs(history = false) {
  const response = await api.driver.listJobs({
    status: history ? "history" : "current",
    page: 1,
    pageSize: 100,
  });
  return recordsOf(response);
}
async function loadPage() {
  hideFeedback();
  root.innerHTML = `<div class="driver-loading" role="status">Loading your driver workspace…</div>`;
  try {
    if (page === "profile") {
      renderProfile(dataOf(await api.driver.getProfile()) || {});
      return;
    }
    if (
      page === "job-details" ||
      page === "pickup" ||
      page === "transit" ||
      page === "delivery"
    ) {
      if (!jobId) {
        root.innerHTML = `<section class="driver-empty"><h2>Choose a job first</h2><p>Open a job from your assignment list to see its details.</p><a class="btn btn--primary driver-full-button" href="jobs.html">Go to My Jobs</a></section>`;
        return;
      }
      currentJob = dataOf(await api.driver.getJob(jobId));
      if (!currentJob)
        throw new Error("The driver API returned no job details.");
      if (page === "job-details") renderJobDetails(currentJob);
      if (page === "pickup") renderPickup(currentJob);
      if (page === "transit") renderTransit(currentJob);
      if (page === "delivery") renderDelivery(currentJob);
      return;
    }
    const history = page === "history";
    const jobs = await listJobs(history);
    if (history) renderHistory(jobs);
    else if (page === "jobs") renderJobs(jobs, await listJobs(true));
    else {
      const [profile, historyJobs] = await Promise.all([
        api.driver.getProfile(),
        listJobs(true),
      ]);
      renderHome(dataOf(profile) || {}, jobs, historyJobs);
    }
  } catch (error) {
    root.innerHTML = `<section class="driver-empty driver-empty--error"><h2>Could not load this page</h2><p>${esc(parseErrorMessage(error))}</p><button class="btn btn--primary driver-full-button" type="button" data-refresh>Try again</button></section>`;
  }
  await updateQueueStatus();
}
async function updateQueueStatus() {
  const badge = document.querySelector("[data-queue-count]");
  const list = document.querySelector("[data-queue-list]");
  const summary = document.querySelector("[data-queue-summary]");
  if (!badge) return;
  try {
    const items = await listQueuedActions();
    badge.textContent = `Queue ${items.length}`;
    badge.dataset.pending = items.some((item) => item.state === "pending")
      ? "true"
      : "false";
    if (summary)
      summary.textContent = items.length
        ? `${items.filter((item) => item.state === "pending").length} waiting · ${items.filter((item) => item.state === "blocked").length} need attention. Updates are not complete until the API confirms them.`
        : "No queued updates. New offline actions will be listed here.";
    if (list)
      list.innerHTML = items
        .map(
          (item) =>
            `<li><span><strong>${esc(item.type.replace(/_/g, " "))}</strong><small>${esc(item.jobId)} · ${item.state === "blocked" ? esc(item.error || "Needs attention") : "Waiting for connection"}</small></span><span class="driver-queue-actions">${item.state === "blocked" ? `<button type="button" data-retry-queued="${esc(item.id)}">Retry</button>` : ""}<button type="button" data-remove-queued="${esc(item.id)}">Discard</button></span></li>`,
        )
        .join("");
  } catch (error) {
    badge.textContent = "Offline storage unavailable";
    badge.dataset.pending = "error";
    feedbackMessage(
      `Offline action storage is unavailable: ${parseErrorMessage(error)}`,
      "error",
    );
  }
}
async function syncQueue() {
  await flushDriverQueue(async (action, formData) => {
    const response =
      action.type === "pod"
        ? await api.driver.submitPod(action.jobId, formData)
        : await api.driver.submitAction(action.jobId, formData);
    return dataOf(response);
  });
  await updateQueueStatus();
}
function connectionStatus() {
  const indicator = document.querySelector("[data-connection]");
  if (!indicator) return;
  indicator.textContent = navigator.onLine ? "Online" : "Offline";
  indicator.dataset.connection = navigator.onLine ? "online" : "offline";
}

document.addEventListener("submit", (event) => {
  const actionFormElement = event.target.closest("[data-driver-action]");
  if (actionFormElement) {
    event.preventDefault();
    submitAction(actionFormElement, actionFormElement.dataset.driverAction);
    return;
  }
  const podForm = event.target.closest("[data-driver-pod]");
  if (podForm) {
    event.preventDefault();
    submitPod(podForm);
    return;
  }
  const profileForm = event.target.closest("[data-driver-profile]");
  if (profileForm) {
    event.preventDefault();
    submitProfile(profileForm);
  }
});
document.addEventListener("change", (event) => {
  if (event.target.matches('input[type="file"][name="photos"]'))
    previewFiles(event.target);
});
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-refresh]")) loadPage();
  if (event.target.closest("[data-location-update]")) sendLocation();
  const retry = event.target.closest("[data-retry-queued]");
  if (retry) {
    retryQueuedAction(retry.dataset.retryQueued)
      .then(syncQueue)
      .catch((error) =>
        feedbackMessage(
          `Could not retry this update: ${parseErrorMessage(error)}`,
          "error",
        ),
      );
  }
  const remove = event.target.closest("[data-remove-queued]");
  if (
    remove &&
    window.confirm(
      "Discard this saved action? It has not been confirmed by the server.",
    )
  ) {
    removeQueuedAction(remove.dataset.removeQueued).catch((error) =>
      feedbackMessage(
        `Could not remove this queued action: ${parseErrorMessage(error)}`,
        "error",
      ),
    );
  }
});
window.addEventListener("online", () => {
  connectionStatus();
  syncQueue();
});
window.addEventListener("offline", connectionStatus);
window.addEventListener("driver:queue-changed", updateQueueStatus);
window.addEventListener("driver:queue-synced", (event) => {
  feedbackMessage(
    event.detail?.simulated
      ? "A queued update was processed by the mock API; this is demo data only."
      : "A queued update has been confirmed by the API.",
    "success",
  );
  if (event.detail?.jobId === jobId) loadPage();
  else if (page === "home" || page === "jobs" || page === "history") loadPage();
});
window.addEventListener("driver:queue-blocked", (event) => {
  feedbackMessage(
    event.detail?.message ||
      "A queued update needs attention and was not applied.",
    "error",
  );
  if (event.detail?.jobId === jobId) loadPage();
});

async function boot() {
  const user = await initDriverPage({
    header: "../components/driver/header.txt",
    nav: "../components/driver/bottom-nav.html",
  });
  if (!user) return;
  document
    .querySelectorAll("[data-user-name]")
    .forEach(
      (element) =>
        (element.textContent = user.fullName || user.email || "Driver"),
    );
  if (CONFIG.useMock) {
    const banner = document.createElement("p");
    banner.className = "driver-demo-banner";
    banner.textContent =
      "Demo mode — records and actions are simulated. No live dispatch, delivery or background GPS is confirmed.";
    root.before(banner);
  }
  const activeNavPage = [
    "job-details",
    "pickup",
    "transit",
    "delivery",
  ].includes(page)
    ? "jobs"
    : page;
  document.querySelectorAll("[data-current-page]").forEach((element) => {
    if (element.dataset.currentPage === activeNavPage)
      element.setAttribute("aria-current", "page");
    else element.removeAttribute("aria-current");
  });
  connectionStatus();
  if ("serviceWorker" in navigator) {
    try {
      await navigator.serviceWorker.register("./service-worker.js");
    } catch (error) {
      feedbackMessage(
        `Offline app setup could not complete: ${parseErrorMessage(error)}`,
        "error",
      );
    }
  }
  navigator.serviceWorker?.addEventListener("message", (event) => {
    if (event.data?.type === "DRIVER_SYNC_REQUEST") syncQueue();
  });
  await loadPage();
  await syncQueue();
}
boot();
