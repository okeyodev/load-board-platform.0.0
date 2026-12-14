// js/auth/access-denied.js — Explain why, show the user's own dashboard, offer safe next steps.
// Role comes from GET /auth/me (backend), never from storage.
import { loadSession, logout, homeForUser } from "../core/auth.js";
import { qs } from "./shared.js";
document.addEventListener("DOMContentLoaded", async () => {
  const reason = qs("reason") || "forbidden";
  const app = qs("app") || "";
  const titleEl = document.querySelector("[data-denied-title]");
  const msgEl = document.querySelector("[data-denied-message]");
  const userEl = document.querySelector("[data-denied-user]");
  const dashBtn = document.querySelector("[data-my-dashboard]");
  const signOutBtn = document.querySelector("[data-sign-out]");
  const appNames = {
    customer: "Customer portal",
    operations: "Operations portal",
    management: "Management portal",
    driver: "Driver portal",
  };
  if (reason === "expired") {
    if (titleEl) titleEl.textContent = "Session expired";
    if (msgEl)
      msgEl.textContent = "Your session expired. Sign in again to continue.";
  } else if (reason === "unauthenticated") {
    if (titleEl) titleEl.textContent = "Sign in required";
    if (msgEl) msgEl.textContent = "You need to sign in to open that page.";
  } else {
    if (titleEl) titleEl.textContent = "Access denied";
    if (msgEl)
      msgEl.textContent = app
        ? `Your account does not have access to the ${appNames[app] || app}. Your dashboard is the right place to continue.`
        : "Your account does not have access to this area.";
  }
  try {
    const u = await loadSession();
    if (u) {
      if (userEl)
        userEl.textContent = `Signed in as ${u.fullName || u.email} — ${(u.roles || []).join(", ")}.`;
      if (dashBtn) {
        dashBtn.href = homeForUser(u);
        dashBtn.textContent = "Go to my dashboard";
      }
    } else {
      if (userEl) userEl.textContent = "You are not signed in.";
      if (dashBtn) dashBtn.href = "login.html";
      if (dashBtn) dashBtn.textContent = "Sign in";
    }
  } catch {
    if (userEl) userEl.textContent = "You are not signed in.";
  }
  signOutBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    logout("/auth/login.html");
  });
});
