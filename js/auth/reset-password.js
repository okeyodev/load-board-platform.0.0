// js/auth/reset-password.js — Set a new password from a reset link token. Backend validates the token.
import { resetPassword } from "../core/auth.js";
import { passwordStrengthError } from "../core/validation.js";
import {
  showAlert,
  hideAlert,
  setLoading,
  bindPasswordToggle,
  bindStrength,
  qs,
} from "./shared.js";
document.addEventListener("DOMContentLoaded", () => {
  bindPasswordToggle();
  bindStrength(
    document.querySelector('[name="password"]'),
    document.querySelector("[data-strength-fill]"),
    document.querySelector("[data-strength-label]"),
    document.querySelector("[data-strength-checks]"),
  );
  const token = qs("token");
  const alertEl = document.querySelector("[data-form-alert]");
  const form = document.querySelector("#reset-form");
  const missingPanel = document.querySelector("[data-missing-panel]");
  if (!token) {
    if (form) form.hidden = true;
    if (missingPanel) missingPanel.hidden = false;
    showAlert(
      alertEl,
      "This reset link is missing or has expired. Request a new reset link.",
      "error",
    );
    return;
  }
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideAlert(alertEl);
    const pw = form.querySelector('[name="password"]').value;
    const cf = form.querySelector('[name="confirmPassword"]').value;
    const err = passwordStrengthError(pw);
    if (err !== true) {
      showAlert(alertEl, err, "error");
      return;
    }
    if (pw !== cf) {
      showAlert(alertEl, "Passwords do not match.", "error");
      return;
    }
    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true, "Resetting…");
    try {
      await resetPassword({ token, password: pw });
      location.href = "login.html?reset=1";
    } catch (err2) {
      showAlert(
        alertEl,
        err2?.message ||
          "This reset link is invalid or has expired. Request a new one.",
        "error",
      );
    } finally {
      setLoading(btn, false);
    }
  });
});
