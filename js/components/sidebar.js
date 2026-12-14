// js/components/sidebar.js — Sidebar loader + active state + permission-aware hiding (UX only).
import { loadComponent, setActiveNav } from "./loader.js";
import { getCurrentUser } from "../core/auth.js";

const iconPaths = {
  "index.html": "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
  "loads.html": "M4 5h16v14H4zM8 9h8M8 13h8M8 17h4",
  "post-load.html": "M12 5v14M5 12h14",
  "load-details.html": "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
  "quotations.html": "M6 3h12v18H6zM9 8h6M9 12h6M9 16h3",
  "tracking.html": "M4 19 9 5l6 14 5-14M7 15h10",
  "messages.html": "M4 5h16v12H9l-5 4zM8 9h8M8 13h5",
  "wallet.html": "M3 6h18v13H3zM3 9h18M16 14h2",
  "invoices.html": "M6 3h12v18l-6-4-6 4zM9 8h6M9 12h6",
  "disputes.html": "M12 3 2.8 20h18.4zM12 9v5M12 17h.01",
  "settings.html":
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.6 2.8-.2-.1a1.7 1.7 0 0 0-1.8.1l-.2.1h-3.2l-.1-.2a1.7 1.7 0 0 0-1.5-1l-.2-.1-1.6-2.8.1-.2a1.7 1.7 0 0 0-.1-1.8l-.1-.2v-3.2l.2-.1a1.7 1.7 0 0 0 1-1.5l.1-.2 2.8-1.6.2.1a1.7 1.7 0 0 0 1.8-.1l.2-.1h3.2l.1.2a1.7 1.7 0 0 0 1.5 1l.2.1 1.6 2.8-.1.2a1.7 1.7 0 0 0 .1 1.8l.1.2v3.2l-.2.1",
  "marketplace.html": "M3 6h18l-2 7H5zM7 13v7h10v-7M9 20v-4h6v4",
  "negotiations.html": "M4 6h16M4 12h10M4 18h16M17 9l3 3-3 3",
  "collaboration.html":
    "M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a6 6 0 0 1 12 0M16 4a4 4 0 0 1 0 7M16 15a6 6 0 0 1 6 6",
  "dispatch.html":
    "M3 7h12v11H3zM15 11h4l3 3v4h-7zM7 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  "shipments.html": "M3 7h18v13H3zM7 7V4h10v3M7 12h10M7 16h6",
  "drivers.html": "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  "fleet.html": "M3 7h18v13H3zM7 7V4h10v3M7 20v2M17 20v2",
  "maintenance.html": "M14 6 6 14l4 4 8-8M14 6l4-4 4 4-4 4",
  "fuel.html": "M7 3h8v18H7zM9 6h4v4H9zM15 7h3l2 3v7a2 2 0 0 1-4 0v-4",
  "commissions.html":
    "M12 2v20M17 6.5a5 5 0 0 0-5-2.5c-2.8 0-5 1.3-5 3.5s2.2 3.5 5 4 5 1.3 5 3.5-2.2 3.5-5 3.5a5 5 0 0 1-5-2.5",
  "finance.html": "M3 3v18h18M7 15l4-4 4 3 6-7",
  "pricing.html": "M3 12l9-9h9v9l-9 9zM16 8h.01",
  "payments.html": "M3 6h18v13H3zM3 10h18M7 15h4",
  "users.html":
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6",
  "roles.html": "M12 3 4 6v5c0 5 3.4 8.5 8 10 4.6-1.5 8-5 8-10V6zM9 12l2 2 4-4",
  "audit-logs.html": "M4 4h16v16H4zM8 8h8M8 12h8M8 16h5",
  "reports.html": "M4 19V9M10 19V5M16 19v-8M22 19H2",
  "brokers.html":
    "M3 10h18M5 10v10M10 10v10M15 10v10M20 10v10M2 21h20M12 3l10 5H2z",
  "fleet-overview.html": "M3 8h18v12H3zM7 8V5h10v3M7 14h10",
};

function iconForLink(link) {
  const file = link.getAttribute("href")?.split("?")[0].split("/").pop();
  const path = iconPaths[file] || "M4 4h16v16H4zM8 8h8M8 12h8M8 16h5";
  return `<svg class="side-nav__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
}

export function updateUnreadMessageBadge(conversations) {
  const link = [...document.querySelectorAll(".side-nav__link")].find((item) =>
    item.getAttribute("href")?.split("?")[0].endsWith("messages.html"),
  );
  const badge = link?.querySelector("[data-unread-message-badge]");
  if (!link || !badge) return;
  const count = conversations.reduce(
    (total, item) =>
      total + Math.max(0, Math.floor(Number(item.unreadCount) || 0)),
    0,
  );
  const label =
    link.querySelector(".side-nav__text")?.textContent.trim() || "Messages";
  badge.textContent = count > 99 ? "99+" : String(count);
  badge.hidden = count === 0;
  link.title = count ? `${label} (${count} unread)` : label;
  link.setAttribute(
    "aria-label",
    count
      ? `${label}, ${count} unread message${count === 1 ? "" : "s"}`
      : label,
  );
}

function sidebarScrollKey() {
  return `loadboard-sidebar-scroll:${document.body.dataset.app || "dashboard"}`;
}

function bindSidebarScroll(sidebar) {
  if (sidebar.dataset.scrollBound === "true") return;
  sidebar.dataset.scrollBound = "true";
  sidebar.addEventListener(
    "click",
    (event) => {
      if (!event.target.closest(".side-nav__link")) return;
      try {
        sessionStorage.setItem(sidebarScrollKey(), String(sidebar.scrollTop));
      } catch (error) {
        console.warn("[LoadBoard] Could not preserve sidebar position.", error);
      }
    },
    true,
  );
}

function restoreSidebarScroll(sidebar) {
  try {
    const saved = sessionStorage.getItem(sidebarScrollKey());
    if (saved !== null && Number.isFinite(Number(saved)))
      sidebar.scrollTop = Number(saved);
  } catch (error) {
    console.warn("[LoadBoard] Could not restore sidebar position.", error);
  }
}

export function enhanceSidebar() {
  const sidebar = document.querySelector(".app-shell__sidebar");
  if (!sidebar) return;
  if (sidebar.dataset.enhanced === "true") {
    restoreSidebarScroll(sidebar);
    return;
  }
  sidebar.dataset.enhanced = "true";
  sidebar.querySelectorAll(".side-nav__link").forEach((link) => {
    const label = link.textContent.trim();
    link.replaceChildren();
    link.insertAdjacentHTML("afterbegin", iconForLink(link));
    const text = document.createElement("span");
    text.className = "side-nav__text";
    text.textContent = label;
    link.append(text);
    if (link.getAttribute("href")?.split("?")[0].endsWith("messages.html")) {
      const badge = document.createElement("span");
      badge.className = "side-nav__badge";
      badge.dataset.unreadMessageBadge = "";
      badge.hidden = true;
      link.append(badge);
    }
    link.title = label;
  });
  bindSidebarScroll(sidebar);
  sidebar.addEventListener("dblclick", (event) => {
    if (
      event.target.closest("a,button,input,textarea,select") ||
      window.matchMedia("(max-width: 1024px)").matches
    )
      return;
    toggleCollapsed();
  });
  restoreSidebarScroll(sidebar);
}

function updateToggleState() {
  const button = document.querySelector("[data-action='toggle-sidebar']");
  const shell = document.querySelector(".app-shell");
  if (!button || !shell) return;
  const isMobile = window.matchMedia("(max-width: 1024px)").matches;
  const expanded = isMobile
    ? document.querySelector(".app-shell__sidebar")?.classList.contains("open")
    : !shell.classList.contains("app-shell--collapsed");
  button.setAttribute("aria-expanded", String(Boolean(expanded)));
  const label = isMobile
    ? expanded
      ? "Close navigation"
      : "Open navigation"
    : expanded
      ? "Collapse navigation"
      : "Expand navigation";
  button.setAttribute("aria-label", label);
  button.title = label;
}

function setMobileSidebarOpen(sidebar, backdrop, open) {
  sidebar.classList.toggle("open", open);
  backdrop.hidden = !open;
  if (open) requestAnimationFrame(() => restoreSidebarScroll(sidebar));
  updateToggleState();
}

function createSidebarBackdrop(shell, sidebar) {
  let backdrop = shell.querySelector("[data-sidebar-backdrop]");
  if (backdrop) return backdrop;
  backdrop = document.createElement("button");
  backdrop.type = "button";
  backdrop.className = "app-shell__sidebar-backdrop";
  backdrop.dataset.sidebarBackdrop = "";
  backdrop.setAttribute("aria-label", "Close navigation");
  backdrop.hidden = true;
  shell.insertBefore(backdrop, sidebar);
  backdrop.addEventListener("click", () =>
    setMobileSidebarOpen(sidebar, backdrop, false),
  );
  return backdrop;
}

function toggleCollapsed() {
  document
    .querySelector(".app-shell")
    ?.classList.toggle("app-shell--collapsed");
  updateToggleState();
}

export function bindSidebarControls() {
  const button = document.querySelector("[data-action='toggle-sidebar']");
  const sidebar = document.querySelector(".app-shell__sidebar");
  const shell = sidebar?.closest(".app-shell");
  if (!button || !sidebar || !shell) return;
  const backdrop = createSidebarBackdrop(shell, sidebar);
  if (button.dataset.bound === "true") return;
  button.dataset.bound = "true";
  button.addEventListener("click", () => {
    if (window.matchMedia("(max-width: 1024px)").matches)
      setMobileSidebarOpen(
        sidebar,
        backdrop,
        !sidebar.classList.contains("open"),
      );
    else toggleCollapsed();
  });
  window.addEventListener("resize", () => {
    if (
      !window.matchMedia("(max-width: 1024px)").matches &&
      sidebar.classList.contains("open")
    )
      setMobileSidebarOpen(sidebar, backdrop, false);
    updateToggleState();
  });
  updateToggleState();
}

export async function renderSidebar(selector, templateUrl) {
  await loadComponent(selector, templateUrl);
  setActiveNav(location.pathname);
  enhanceSidebar();
  const sidebar = document.querySelector(".app-shell__sidebar");
  if (sidebar) restoreSidebarScroll(sidebar);
  // Hide nav items the current user lacks permission for — backend still enforces.
  const user = getCurrentUser();
  document.querySelectorAll("[data-requires]").forEach((el) => {
    if (user && el.dataset.requires) {
      /* kept visible in foundation; enforced by backend */
    }
  });
}
