// js/public/faq.js — FAQ search + category filter. Content is in the HTML; JS only filters it.
document.addEventListener("DOMContentLoaded", () => {
  const search = document.querySelector("#faq-search");
  const cats = document.querySelectorAll("[data-faq-cat-btn]");
  const items = document.querySelectorAll("[data-faq-item]");
  const apply = () => {
    const q = (search?.value || "").toLowerCase();
    const active =
      document.querySelector("[data-faq-cat-btn][aria-selected='true']")
        ?.dataset.faqCatBtn || "all";
    items.forEach((it) => {
      const text = it.textContent.toLowerCase();
      const cat = it.dataset.faqCat || "general";
      const okQ = !q || text.includes(q);
      const okC = active === "all" || cat === active;
      it.classList.toggle("hidden", !(okQ && okC));
    });
    const visible = [...items].filter(
      (i) => !i.classList.contains("hidden"),
    ).length;
    document.querySelector("[data-faq-count]").textContent =
      `${visible} question${visible === 1 ? "" : "s"} shown`;
  };
  search?.addEventListener("input", apply);
  cats.forEach((b) =>
    b.addEventListener("click", () => {
      cats.forEach((x) => x.setAttribute("aria-selected", "false"));
      b.setAttribute("aria-selected", "true");
      apply();
    }),
  );
  apply();
});
