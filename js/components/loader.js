// js/components/loader.js — Reusable component loader.
// FIX (header/footer not showing): pages now ship with inline fallback header/footer.
// This loader only replaces fallback when fetch SUCCEEDS. On failure (file://, offline,
// blocked fetch) it KEEPS the fallback so header/footer never disappear.
export async function loadComponent(selector, url) {
  const el = document.querySelector(selector);
  if (!el) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Component failed: ${url}`);
    el.innerHTML = await res.text();
    return el;
  } catch (err) {
    console.warn(
      `[LoadBoard] Keeping fallback for ${selector} — could not load ${url}. Open via HTTP server for the enhanced header/footer.`,
      err,
    );
    return el;
  }
}
export async function loadComponents(list) {
  for (const { selector, url } of list) await loadComponent(selector, url);
}
export function setActiveNav(currentPath) {
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const href = a.getAttribute("href");
    if (href && currentPath.endsWith(href))
      a.setAttribute("aria-current", "page");
  });
}
