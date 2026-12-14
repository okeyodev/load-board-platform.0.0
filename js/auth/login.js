// js/auth/login.js — Login. Backend decides auth; frontend only navigates from backend's returned user.
import {
  RULES,
  validateForm,
  showFieldErrors,
  clearFieldErrors,
  isIdentifier,
} from "../core/validation.js";
import {
  login,
  loadSession,
  resolvePostLoginDestination,
  homeForUser,
} from "../core/auth.js";
import { CONFIG } from "../core/config.js";
import {
  showAlert,
  hideAlert,
  setLoading,
  bindPasswordToggle,
  qs,
} from "./shared.js";
import { toast } from "../core/notifications.js";
document.addEventListener("DOMContentLoaded", async () => {
  bindPasswordToggle();
  const form = document.querySelector("#login-form");
  if (!form) return;
  const alertEl = document.querySelector("[data-form-alert]");
  const submitBtn = form.querySelector('[type="submit"]');
  setLoading(submitBtn, true, "Checking session…");
  // Query banners
  if (qs("expired") === "1")
    showAlert(
      alertEl,
      "Your session expired. Please sign in again.",
      "warning",
    );
  else if (qs("error") === "forbidden")
    showAlert(
      alertEl,
      "You do not have access to that page. Sign in with an account that does.",
      "error",
    );
  else if (qs("registered") === "1")
    showAlert(
      alertEl,
      "Account created. Verify your account, then sign in.",
      "success",
    );
  else if (qs("reset") === "1")
    showAlert(
      alertEl,
      "Password reset. Sign in with your new password.",
      "success",
    );
  else if (qs("verified") === "1")
    showAlert(alertEl, "Account verified. Sign in to continue.", "success");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideAlert(alertEl);
    clearFieldErrors(form);
    const { valid, errors, data } = validateForm(form, {
      identifier: [(v) => isIdentifier(v)],
      password: [RULES.required, RULES.password],
    });
    if (!valid) {
      showFieldErrors(form, errors);
      return;
    }
    setLoading(submitBtn, true, "Signing in…");
    try {
      const user = await login({
        identifier: data.identifier,
        password: data.password,
        rememberMe: !!form.querySelector('[name="remember"]')?.checked,
      });
      toast("Signed in. Redirecting…");
      location.href = resolvePostLoginDestination(user, qs("next"));
    } catch (err) {
      // Do not reveal whether the identifier exists. Generic + helpful next step.
      showAlert(
        alertEl,
        err?.message ||
          "Email/phone or password is incorrect. Check both and try again, or reset your password.",
        "error",
      );
      const pw = form.querySelector('[name="password"]');
      if (pw) pw.value = "";
    } finally {
      setLoading(submitBtn, false);
    }
  });
  if (CONFIG.useMock) {
    const { initializeMockLogin } = await import("./login-mock.js");
    initializeMockLogin();
  }
  // Bind the form before waiting on session validation so early submit cannot fall through to native POST.
  try {
    const user = await loadSession();
    if (user) {
      location.href = resolvePostLoginDestination(user, qs("next"));
      return;
    }
  } catch {
  } finally {
    setLoading(submitBtn, false);
  }
  // Keep home link correct if user is somehow signed in
  const homeLink = document.querySelector("[data-home-link]");
  if (homeLink)
    homeLink.addEventListener("click", async (e) => {
      try {
        const u = await loadSession();
        if (u) {
          e.preventDefault();
          location.href = homeForUser(u);
        }
      } catch {}
    });
});
