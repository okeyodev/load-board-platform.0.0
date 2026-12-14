// js/core/notifications.js — Toasts + notification centre (in-app only in Prompt 01).
// Real delivery (Email/SMS/WhatsApp/push) is backend-driven from business events — DOC 05 §5.12.
import { $ } from "./utils.js";
export function toast(message, type = "success") {
  let wrap = $(".toast-wrap");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = "toast-wrap";
    wrap.setAttribute("aria-live", "polite");
    document.body.appendChild(wrap);
  }
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 4200);
  return el;
}
export function toastError(message) {
  return toast(message, "error");
}
export const NotificationEvents = {
  LOAD_SUBMITTED: "load_submitted",
  QUOTATION_RECEIVED: "quotation_received",
  OFFER_ACCEPTED: "offer_accepted",
  DRIVER_ASSIGNED: "driver_assigned",
  PICKUP_COMPLETED: "pickup_completed",
  SHIPMENT_DELAYED: "shipment_delayed",
  DELIVERY_COMPLETED: "delivery_completed",
  INVOICE_GENERATED: "invoice_generated",
  PAYMENT_CONFIRMED: "payment_confirmed",
};
export function emitNotification(event, payload = {}) {
  document.dispatchEvent(
    new CustomEvent("lb:notification", {
      detail: { event, payload, at: new Date().toISOString() },
    }),
  );
}
