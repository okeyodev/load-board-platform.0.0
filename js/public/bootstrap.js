import { loadComponents } from "../components/loader.js";
import { initAllComponents } from "../components/index.js";

await loadComponents([
  { selector: "#public-header", url: "./components/public/header-root.html" },
  { selector: "#public-footer", url: "./components/public/footer-root.html" },
]);
await initAllComponents(document);

function closeMenu() {
  const menu = document.querySelector("[data-mobile-menu]");
  const button = document.querySelector("[data-menu-toggle]");
  if (menu) {
    menu.classList.remove("open");
    menu.hidden = true;
  }
  if (button) {
    button.setAttribute("aria-expanded", "false");
    button.textContent = "☰";
    button.setAttribute("aria-label", "Open menu");
  }
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-menu-toggle]");
  if (button) {
    const menu = document.querySelector("[data-mobile-menu]");
    if (!menu) return;
    if (menu.classList.contains("open")) closeMenu();
    else {
      menu.classList.add("open");
      menu.hidden = false;
      button.setAttribute("aria-expanded", "true");
      button.textContent = "✕";
      button.setAttribute("aria-label", "Close menu");
    }
    return;
  }
  if (event.target.closest("[data-mobile-menu] a")) closeMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMenu();
});
window.addEventListener("resize", () => {
  if (window.innerWidth >= 1024) closeMenu();
});
