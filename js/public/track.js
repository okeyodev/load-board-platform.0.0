// Public tracking exposes only the authorised shipment status subset.
import { api } from "../core/api.js";
import { formatDateTime, escapeHtml } from "../core/utils.js";
import { logError } from "../core/errors.js";
import { subscribeToUpdates } from "../core/realtime.js";

const STATUS_BADGE = {
  in_transit: "badge--info",
  out_for_delivery: "badge--warning",
  delivered: "badge--success",
  picked_up: "badge--info",
  submitted: "badge--neutral",
  booked: "badge--info",
};
function label(status) {
  return String(status || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("#track-form");
  if (!form) return;
  const out = document.querySelector("#track-result");
  const query = new URLSearchParams(location.search);
  let stopUpdates = null;

  const showState = (state, html = "") => {
    out.classList.remove("hidden");
    if (state === "loading")
      out.innerHTML =
        '<div class="stack" aria-busy="true"><div class="skeleton skeleton--title"></div><div class="skeleton"></div><div class="skeleton" style="width:70%"></div><p class="small muted">Looking up your shipment…</p></div>';
    if (state === "empty")
      out.innerHTML =
        '<div class="empty"><div class="empty__icon">🔍</div><h3>No shipment found</h3><p>We could not find a shipment with that reference. Check the reference and try again. Example: <button type="button" class="link" data-example-ref>TRK-2026-00001</button></p><p class="small muted">References look like TRK-2026-00001 and are sent after booking confirmation.</p></div>';
    if (state === "error")
      out.innerHTML =
        '<div class="alert alert--danger" role="alert">Could not look up that shipment. Please check your connection and try again, or contact support.</div>';
    if (state === "success") out.innerHTML = html;
    out.querySelector("[data-example-ref]")?.addEventListener("click", () => {
      form.querySelector("[name='reference']").value = "TRK-2026-00001";
      form.requestSubmit();
    });
  };
  const trackingMarkup = (data) => {
    const timeline =
      (data.timeline || [])
        .map(
          (event) =>
            `<div class="timeline__item"><p><strong>${escapeHtml(event.label)}</strong></p><p class="timeline__time">${formatDateTime(event.at)}</p></div>`,
        )
        .join("") || "<p class='muted'>No timeline updates yet.</p>";
    return `<div class="row row--between"><div><p class="eyebrow">Tracking</p><h3>${escapeHtml(data.reference)}</h3></div><span class="badge ${STATUS_BADGE[data.status] || "badge--info"}">${escapeHtml(label(data.status))}</span></div><p style="margin-top:12px"><strong>${escapeHtml(data.origin)}</strong> → <strong>${escapeHtml(data.destination)}</strong></p><p class="small muted">Last update: ${formatDateTime(data.lastUpdate)} · Estimated delivery: ${formatDateTime(data.eta)}</p><div class="progress" style="margin-top:16px"><div class="progress__bar" style="width:${data.status === "delivered" ? 100 : data.status === "out_for_delivery" ? 80 : data.status === "in_transit" ? 60 : 30}%"></div></div><h4 style="margin-top:20px">Journey</h4><div class="timeline" style="margin-top:12px">${timeline}</div><p class="small muted" data-refresh-status role="status">Shipment updates refresh automatically when available.</p><div class="alert alert--info" style="margin-top:20px">This page shows authorised public status only. For full details, sign in with the account used for the booking.</div><div class="row" style="margin-top:12px"><a class="btn btn--secondary" href="quote.html">Get a new quote</a><a class="btn btn--ghost" href="contact.html">Need help?</a></div>`;
  };
  const refresh = (data) => {
    showState("success", trackingMarkup(data));
  };

  if (query.get("ref"))
    form.querySelector("[name='reference']").value = query.get("ref");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const reference = form
      .querySelector("[name='reference']")
      .value.trim()
      .toUpperCase();
    if (!reference) {
      form.querySelector("[name='reference']").focus();
      return;
    }
    form.querySelector("[name='reference']").value = reference;
    if (stopUpdates) {
      stopUpdates();
      stopUpdates = null;
    }
    showState("loading");
    try {
      const response = await api.track(reference);
      refresh(response.data);
      stopUpdates = subscribeToUpdates({
        poll: async () => (await api.track(reference)).data,
        onUpdate: refresh,
        onError: (error) => {
          logError(error, "public shipment tracking refresh");
          const status = out.querySelector("[data-refresh-status]");
          if (status)
            status.textContent =
              "Could not refresh right now; the last confirmed update remains visible.";
        },
      });
    } catch (error) {
      if (error.status === 404) showState("empty");
      else showState("error");
    }
  });
  if (query.get("ref")) form.requestSubmit();
  document.querySelectorAll("[data-fill-ref]").forEach((button) =>
    button.addEventListener("click", () => {
      form.querySelector("[name='reference']").value = button.dataset.fillRef;
      form.requestSubmit();
    }),
  );
  window.addEventListener("pagehide", () => stopUpdates?.(), { once: true });
});
