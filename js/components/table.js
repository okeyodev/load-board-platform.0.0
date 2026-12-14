// js/components/table.js — Table helpers: empty/loading states, sort indicators (foundation).
import { escapeHtml } from "../core/utils.js";
export function renderTableState(tbody, state, colSpan = 5) {
  if (state === "loading")
    tbody.innerHTML = `<tr><td colspan="${colSpan}"><div class="skeleton" style="height:44px"></div></td></tr>`;
  if (state === "empty")
    tbody.innerHTML = `<tr><td colspan="${colSpan}"><div class="empty"><h3>No records yet</h3><p>Try adjusting filters, or create a new record.</p></div></td></tr>`;
  if (state === "error")
    tbody.innerHTML = `<tr><td colspan="${colSpan}"><div class="alert alert--danger" role="alert">Could not load records. Please try again.</div></td></tr>`;
}
export function cell(v) {
  return `<td>${escapeHtml(v ?? "—")}</td>`;
}
