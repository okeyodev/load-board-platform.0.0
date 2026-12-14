// js/public/quote.js — Full quote calculator (PROMPT 03).
// Fields: origin, destination, cargo type, weight, dimensions, vehicle type, pickup date (+ contact).
// Validates all required fields, preserves input on failure. Shows indicative estimate ONLY when
// the configured pricing service supports it (CONFIG.pricingService.enabled). Otherwise routes to full quotation.
import { api } from "../core/api.js";
import { CONFIG } from "../core/config.js";
import {
  validateForm,
  showFieldErrors,
  clearFieldErrors,
  RULES,
} from "../core/validation.js";
import { toast, toastError } from "../core/notifications.js";
import { formatCurrency } from "../core/utils.js";
document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("#quote-form");
  if (!form) return;
  // Prefill from homepage mini-quote / vehicle links
  const qs = new URLSearchParams(location.search);
  for (const k of [
    "origin",
    "destination",
    "weightKg",
    "cargoType",
    "vehicleType",
  ]) {
    if (qs.get(k)) {
      const el = form.querySelector(`[name="${k}"]`);
      if (el) el.value = qs.get(k);
    }
  }
  // Volumetric preview
  const volEl = document.querySelector("[data-volumetric]");
  const updateVol = () => {
    const L = Number(form.querySelector('[name="lengthCm"]')?.value || 0),
      W = Number(form.querySelector('[name="widthCm"]')?.value || 0),
      H = Number(form.querySelector('[name="heightCm"]')?.value || 0);
    if (L && W && H && volEl) {
      volEl.textContent = `Volumetric weight: ${Math.ceil((L * W * H) / 5000).toLocaleString()} kg (L×W×H ÷ 5000). Chargeable weight is the higher of actual and volumetric.`;
    } else if (volEl) {
      volEl.textContent = "";
    }
  };
  form.addEventListener("input", updateVol);
  updateVol();
  // Pricing-service notice
  const pricingNote = document.querySelector("[data-pricing-note]");
  if (pricingNote) {
    pricingNote.textContent = CONFIG.pricingService.enabled
      ? `Indicative estimates are provided by the configured pricing service (${CONFIG.pricingService.source}). Not a confirmed booking.`
      : "Indicative pricing is not currently available. Submit the form to request a full quotation from Operations.";
  }
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFieldErrors(form);
    const schema = {
      origin: [RULES.required],
      destination: [RULES.required],
      cargoType: [RULES.required],
      weightKg: [RULES.required, RULES.weightKg],
      vehicleType: [RULES.required],
      pickupDate: [RULES.required, RULES.futureDate],
      fullName: [RULES.required],
      email: [RULES.required, RULES.email],
      phone: [RULES.required, RULES.phone],
    };
    const { valid, errors, data } = validateForm(form, schema);
    if (!valid) {
      showFieldErrors(form, errors);
      toastError("Please fix the highlighted fields.");
      return;
    }
    if (
      data.origin.trim().toLowerCase() === data.destination.trim().toLowerCase()
    ) {
      showFieldErrors(form, {
        destination: "Destination must differ from origin.",
      });
      return;
    }
    const out = document.querySelector("#quote-result");
    const btn = form.querySelector('button[type="submit"]');
    const origBtn = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="btn__spinner"></span> Calculating…';
    try {
      if (!CONFIG.pricingService.enabled) {
        if (out) {
          out.classList.remove("hidden");
          out.innerHTML = `<h3>Full quotation requested</h3><p class="muted">Indicative pricing is not available right now. Operations will issue a formal quotation. We have kept your details on this page.</p><div class="row" style="margin-top:12px"><a class="btn btn--primary" href="../auth/register.html">Create account to track your quotation</a><a class="btn btn--secondary" href="contact.html">Talk to Operations</a></div>`;
        }
        toast("Request saved for Operations review (demo).");
        return;
      }
      const res = await api.estimate({
        ...data,
        weightKg: Number(data.weightKg),
        lengthCm: Number(data.lengthCm || 0),
        widthCm: Number(data.widthCm || 0),
        heightCm: Number(data.heightCm || 0),
        currency: "NGN",
        pricingServiceEnabled: true,
      });
      const d = res.data;
      if (out) {
        out.classList.remove("hidden");
        out.innerHTML = `<div class="row row--between"><div><p class="eyebrow">Indicative estimate</p><h3 class="amount" style="font-size:2rem">${formatCurrency(d.sellingPrice, d.currency)}</h3><p class="small muted">${d.disclaimer}</p></div><span class="badge badge--info">Indicative only</span></div><div class="grid-3" style="margin-top:16px"><div><p class="small muted">Distance (indicative)</p><p class="strong">${d.distanceKm} km</p></div><div><p class="small muted">Chargeable weight</p><p class="strong">${d.chargeableKg.toLocaleString()} kg</p></div><div><p class="small muted">Vehicle</p><p class="strong">${d.vehicleType}</p></div></div><p class="small muted" style="margin-top:12px">Route: ${data.origin} → ${data.destination} · Pickup: ${data.pickupDate} · Cargo: ${data.cargoType}</p><div class="row" style="margin-top:16px"><a class="btn btn--primary" href="../auth/register.html">Create account for full quotation</a><a class="btn btn--secondary" href="contact.html">Talk to Operations</a><button class="btn btn--ghost" type="button" data-copy-quote>Copy estimate</button></div><p class="small muted" style="margin-top:8px">A full quotation confirms price, vehicle, ETA, terms and payment conditions. It is issued by Operations after review.</p>`;
        out.scrollIntoView({ behavior: "smooth", block: "nearest" });
        out
          .querySelector("[data-copy-quote]")
          ?.addEventListener("click", async () => {
            try {
              await navigator.clipboard.writeText(
                `Indicative estimate: ${formatCurrency(d.sellingPrice, d.currency)} — ${data.origin} → ${data.destination}, ${data.cargoType}, ${d.chargeableKg} kg`,
              );
              toast("Estimate copied.");
            } catch {
              toast("Could not copy estimate.");
            }
          });
      }
      toast("Indicative estimate ready. This is not a confirmed booking.");
    } catch (err) {
      toastError(
        err.message ||
          "Could not calculate an estimate. Please request a full quotation.",
      );
      if (out) {
        out.classList.remove("hidden");
        out.innerHTML = `<div class="alert alert--warning">Could not show an indicative estimate. Please request a full quotation from Operations.</div><div class="row" style="margin-top:12px"><a class="btn btn--primary" href="../auth/register.html">Create account for full quotation</a><a class="btn btn--secondary" href="contact.html">Contact Operations</a></div>`;
      }
    } finally {
      btn.disabled = false;
      btn.innerHTML = origBtn;
    }
  });
});
