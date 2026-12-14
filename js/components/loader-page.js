// js/components/loader-page.js — Page bootstrap: guard, then load header/sidebar, bind logout.
// Every app page imports this instead of duplicating bootstrap code.
// Guard: requireAuth() re-validates via GET /auth/me (backend). No storage role is trusted.
import { loadComponents } from "./loader.js";
import { bindModalTriggers } from "./modal.js";
import {
  requireAuth,
  logout,
  getCurrentUser,
  startSessionWatch,
} from "../core/auth.js";
import { setActiveNav } from "./loader.js";
import {
  bindSidebarControls,
  enhanceSidebar,
  updateUnreadMessageBadge,
} from "./sidebar.js";
import { api } from "../core/api.js";
import { subscribeToUpdates } from "../core/realtime.js";
import { logError } from "../core/errors.js";

function bindAppChrome() {
  // Logout buttons may come from a loaded header fragment — bind after load.
  document.querySelectorAll("[data-action='logout']").forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = "1";
    b.addEventListener("click", (e) => {
      e.preventDefault();
      const orig = b.textContent;
      b.disabled = true;
      b.textContent = "Signing out…";
      logout("/auth/login.html?loggedout=1");
    });
  });
  enhanceSidebar();
  bindSidebarControls();
  const u = getCurrentUser();
  document.querySelectorAll("[data-user-name]").forEach((el) => {
    if (u) el.textContent = u.fullName || u.email || "User";
  });
  document.querySelectorAll("[data-user-role]").forEach((el) => {
    if (u) el.textContent = (u.roles || []).join(", ");
  });
  document.querySelectorAll("[data-user-avatar]").forEach((el) => {
    if (u)
      el.textContent = (u.fullName || u.email || "U")
        .trim()
        .charAt(0)
        .toUpperCase();
  });
  setActiveNav(location.pathname);
}
export async function initAppPage({ header, sidebar, app } = {}) {
  if (app) {
    const user = await requireAuth({ app });
    if (!user) return null;
  }
  const jobs = [];
  if (header) jobs.push({ selector: "#app-header", url: header });
  if (sidebar) jobs.push({ selector: "#app-sidebar", url: sidebar });
  await loadComponents(jobs);
  bindAppChrome();
  bindModalTriggers();
  startSessionWatch();
  const listConversations =
    app === "customer"
      ? api.listConversations
      : app === "operations"
        ? api.operations.listConversations
        : app === "management"
          ? api.management.listConversations
          : null;
  if (listConversations) {
    const params = {
      page: 1,
      pageSize: 100,
      sortBy: "updatedAt",
      sortDir: "desc",
    };
    const applyUnreadCounts = (response) => {
      const conversations = response?.data?.items;
      if (
        Array.isArray(conversations) &&
        conversations.every((item) => Number.isFinite(Number(item.unreadCount)))
      )
        updateUnreadMessageBadge(conversations);
    };
    listConversations(params)
      .then(applyUnreadCounts)
      .catch((error) => logError(error, "Unread message badge refresh"));
    const stopUnreadUpdates = subscribeToUpdates({
      poll: () => listConversations(params),
      onUpdate: applyUnreadCounts,
      onError: (error) => logError(error, "Unread message badge refresh"),
      intervalMs: 10000,
    });
    window.addEventListener("pagehide", stopUnreadUpdates, { once: true });
  }
  return getCurrentUser();
}
export async function initDriverPage({ header, nav } = {}) {
  const user = await requireAuth({ app: "driver" });
  if (!user) return null;
  const jobs = [];
  if (header) jobs.push({ selector: "#driver-header", url: header });
  if (nav) jobs.push({ selector: "#driver-nav", url: nav });
  await loadComponents(jobs);
  bindAppChrome();
  bindModalTriggers();
  startSessionWatch();
  return user;
}
export { bindAppChrome };
