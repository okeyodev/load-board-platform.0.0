// js/auth/forgot-password.js — Request a reset. Always generic success (do not reveal existence).
import { forgotPassword } from "../core/auth.js";
import { isIdentifier } from "../core/validation.js";
import {
  showAlert,
  hideAlert,
  setLoading,
  startCountdown,
  bindMockBanner,
} from "./shared.js";
document.addEventListener("DOMContentLoaded", () => {
  bindMockBanner();
  const form = document.querySelector("#forgot-form");
  if (!form) return;
  const alertEl = document.querySelector("[data-form-alert]");
  const submitBtn = form.querySelector('[type="submit"]');
  const successPanel = document.querySelector("[data-success-panel]");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideAlert(alertEl);
    const ident = form.querySelector('[name="identifier"]')?.value || "";
    const check = isIdentifier(ident);
    if (check !== true) {
      showAlert(alertEl, check, "error");
      return;
    }
    setLoading(submitBtn, true, "Sending…");
    try {
      await forgotPassword(ident.trim());
      form.hidden = true;
      if (successPanel) successPanel.hidden = false;
      showAlert(
        alertEl,
        "If an account exists for that email or phone, reset instructions were sent. Check your email and SMS.",
        "success",
      );
      startCountdown(submitBtn, 30, "Resend instructions");
    } catch (err) {
      showAlert(
        alertEl,
        err?.message || "Could not send reset instructions. Try again.",
        "error",
      );
    } finally {
      if (!successPanel || successPanel.hidden) setLoading(submitBtn, false);
    }
  });
});
