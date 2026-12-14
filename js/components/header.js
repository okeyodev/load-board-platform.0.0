// js/components/header.js — App header behaviour: mobile sidebar toggle, profile menu, logout.
import { loadComponent } from "./loader.js";
import { logout, getCurrentUser } from "../core/auth.js";
export async function renderHeader(selector, templateUrl) {
  await loadComponent(selector, templateUrl);
  document
    .querySelector("[data-action='toggle-sidebar']")
    ?.addEventListener("click", () =>
      document.querySelector(".app-shell__sidebar")?.classList.toggle("open"),
    );
  document
    .querySelector("[data-action='logout']")
    ?.addEventListener("click", (e) => {
      e.preventDefault();
      logout();
    });
  const nameEl = document.querySelector("[data-user-name]");
  const u = getCurrentUser();
  if (nameEl && u) nameEl.textContent = u.fullName || u.email || "User";
}
