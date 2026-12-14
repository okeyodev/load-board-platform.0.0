// js/components/pagination.js — Pagination controls driven by API meta {page,pageSize,total,totalPages}.
export function renderPagination(container, meta, onPage) {
  if (!container) return;
  const { page = 1, totalPages = 1, total = 0 } = meta || {};
  container.innerHTML = `<div class="row" style="justify-content:space-between"><span class="small muted">Page ${page} of ${totalPages} · ${total} records</span><div class="row"><button class="btn btn--secondary btn--sm" data-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>Previous</button><button class="btn btn--secondary btn--sm" data-page="${page + 1}" ${page >= totalPages ? "disabled" : ""}>Next</button></div></div>`;
  container
    .querySelectorAll("[data-page]")
    .forEach((b) =>
      b.addEventListener("click", () => onPage(Number(b.dataset.page))),
    );
}
