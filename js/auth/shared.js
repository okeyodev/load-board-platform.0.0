// js/auth/shared.js — Shared auth-page helpers. No auth decisions here.
// Backend is the authority; these helpers only handle form UX.
import { passwordScore } from "../core/validation.js";
import { isMockEnabled } from "../core/config.js";

export function qs(name) {
  return new URLSearchParams(location.search).get(name);
}
export function showAlert(el, message, type = "error") {
  if (!el) return;
  el.textContent = message;
  el.className = `auth-alert show auth-alert--${type}`;
  el.setAttribute("role", type === "error" ? "alert" : "status");
}
export function hideAlert(el) {
  if (!el) return;
  el.textContent = "";
  el.className = "auth-alert";
  el.removeAttribute("role");
}
export function setLoading(btn, loading, loadingText = "Please wait…") {
  if (!btn) return;
  if (!btn.dataset.orig) btn.dataset.orig = btn.innerHTML;
  if (loading) {
    btn.classList.add("btn--loading");
    btn.disabled = true;
    btn.innerHTML = `<span class="btn__spinner" aria-hidden="true"></span>${loadingText}`;
  } else {
    btn.classList.remove("btn--loading");
    btn.disabled = false;
    btn.innerHTML = btn.dataset.orig;
  }
}
export function bindPasswordToggle(scope = document) {
  scope.querySelectorAll("[data-password-toggle]").forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = "1";
    btn.addEventListener("click", () => {
      const input =
        scope.querySelector(btn.dataset.passwordToggle) ||
        document.querySelector(btn.dataset.passwordToggle);
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      input.focus();
    });
  });
}
export function bindStrength(input, barEl, labelEl, checksEl) {
  if (!input) return;
  const render = () => {
    const { score, label, checks } = passwordScore(input.value);
    if (barEl) {
      barEl.style.width = input.value ? `${Math.min(100, score * 20)}%` : "0%";
      barEl.style.background =
        ["", "#DC2626", "#DC2626", "#F59E0B", "#059669", "#059669"][score] ||
        "#DC2626";
    }
    if (labelEl)
      labelEl.textContent = input.value
        ? label
        : "Use 8+ characters with a mix of letters, numbers and symbols.";
    if (checksEl)
      checksEl.innerHTML = checks
        .map((c) => `<li class="${c.ok ? "ok" : ""}">${c.label}</li>`)
        .join("");
  };
  input.addEventListener("input", render);
  render();
}
export function bindMockBanner() {
  // Only in mock mode: explain that this is development simulation, not production auth.
  const notes = document.querySelectorAll("[data-mock-note]");
  if (!isMockEnabled()) {
    notes.forEach((el) => el.remove());
    return;
  }
  notes.forEach((el) => {
    el.hidden = false;
  });
}
export function startCountdown(btn, seconds, label = "Resend code") {
  if (!btn) return;
  btn.disabled = true;
  let left = seconds;
  const tick = () => {
    if (left <= 0) {
      btn.disabled = false;
      btn.textContent = label;
      return;
    }
    btn.textContent = `${label} (${left}s)`;
    left--;
    setTimeout(tick, 1000);
  };
  tick();
}
export function demoFill(identifier, password) {
  const idEl =
    document.querySelector('[name="identifier"]') ||
    document.querySelector('[name="email"]');
  const pwEl = document.querySelector('[name="password"]');
  if (idEl) idEl.value = identifier;
  if (pwEl) {
    pwEl.value = password;
    pwEl.dispatchEvent(new Event("input", { bubbles: true }));
  }
}
