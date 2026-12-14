// js/components/breadcrumbs.js — Render breadcrumb from data (no duplicated markup per page).
import { escapeHtml } from "../core/utils.js";
export function renderBreadcrumbs(el, crumbs = []) {
  if (!el) return;
  el.className = "breadcrumb";
  el.setAttribute("aria-label", "Breadcrumb");
  el.innerHTML = crumbs
    .map((c, i) => {
      const last = i === crumbs.length - 1;
      return last
        ? `<span aria-current="page">${escapeHtml(c.label)}</span>`
        : `<a href="${escapeHtml(c.href)}">${escapeHtml(c.label)}</a><span class="breadcrumb__sep" aria-hidden="true">/</span>`;
    })
    .join("");
}
