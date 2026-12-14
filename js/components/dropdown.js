// js/components/dropdown.js — ONE dropdown implementation for all menus (profile, notifications, actions).
// Keyboard: Enter/Space toggles, Esc closes, ArrowDown/Up moves, Tab closes. Click-outside closes.
export function initDropdowns(scope = document) {
  scope.querySelectorAll("[data-dropdown]").forEach((dd) => {
    if (dd.dataset.bound) return;
    dd.dataset.bound = "1";
    const btn = dd.querySelector("[data-dropdown-toggle]");
    const menu = dd.querySelector("[data-dropdown-menu]");
    if (!btn || !menu) return;
    const close = () => {
      dd.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
    };
    const open = () => {
      document.querySelectorAll("[data-dropdown].open").forEach((o) => {
        if (o !== dd) {
          o.classList.remove("open");
          o.querySelector("[data-dropdown-toggle]")?.setAttribute(
            "aria-expanded",
            "false",
          );
        }
      });
      dd.classList.add("open");
      btn.setAttribute("aria-expanded", "true");
      menu.querySelector("[data-dropdown-item]")?.focus?.();
    };
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      dd.classList.contains("open") ? close() : open();
    });
    btn.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        open();
      }
      if (e.key === "Escape") close();
    });
    menu.addEventListener("keydown", (e) => {
      const items = [...menu.querySelectorAll("[data-dropdown-item]")];
      const i = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        items[(i + 1) % items.length]?.focus();
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        items[(i - 1 + items.length) % items.length]?.focus();
      }
      if (e.key === "Escape") {
        close();
        btn.focus();
      }
    });
    menu.addEventListener("click", (e) => {
      if (e.target.closest("[data-dropdown-item]")) close();
    });
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("[data-dropdown]"))
      document.querySelectorAll("[data-dropdown].open").forEach((dd) => {
        dd.classList.remove("open");
        dd.querySelector("[data-dropdown-toggle]")?.setAttribute(
          "aria-expanded",
          "false",
        );
      });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape")
      document.querySelectorAll("[data-dropdown].open").forEach((dd) => {
        dd.classList.remove("open");
        dd.querySelector("[data-dropdown-toggle]")?.setAttribute(
          "aria-expanded",
          "false",
        );
      });
  });
}
