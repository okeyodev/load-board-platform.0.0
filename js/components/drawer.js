// js/components/drawer.js — ONE drawer implementation (mobile nav, filters, details).
// Focus: moves into drawer on open, returns on close. Esc + backdrop close.
let lastFocus = null;
export function openDrawer(id) {
  const d = document.getElementById(id);
  if (!d) return;
  lastFocus = document.activeElement;
  d.classList.add("open");
  d.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  d.querySelector("[data-drawer-close],button,input")?.focus?.();
}
export function closeDrawer(id) {
  const d = document.getElementById(id);
  if (!d) return;
  d.classList.remove("open");
  d.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  lastFocus?.focus?.();
}
export function initDrawers(scope = document) {
  scope.querySelectorAll("[data-drawer-open]").forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = "1";
    b.addEventListener("click", () => openDrawer(b.dataset.drawerOpen));
  });
  scope.querySelectorAll("[data-drawer-close]").forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = "1";
    b.addEventListener("click", () => closeDrawer(b.closest(".drawer")?.id));
  });
  scope.querySelectorAll(".drawer-backdrop").forEach((bd) => {
    if (bd.dataset.bound) return;
    bd.dataset.bound = "1";
    bd.addEventListener("click", () =>
      closeDrawer(
        bd.dataset.drawerTarget || document.querySelector(".drawer.open")?.id,
      ),
    );
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape")
      document
        .querySelectorAll(".drawer.open")
        .forEach((d) => closeDrawer(d.id));
  });
}
