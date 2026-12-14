// js/components/tabs.js — ONE tabs implementation. ArrowLeft/Right moves, Home/End jumps, aria-selected + hidden panels.
export function initTabs(scope = document) {
  scope.querySelectorAll("[data-tabs]").forEach((group) => {
    if (group.dataset.bound) return;
    group.dataset.bound = "1";
    const tabs = [...group.querySelectorAll('[role="tab"]')];
    const panels = [...group.querySelectorAll('[role="tabpanel"]')];
    const select = (tab) => {
      tabs.forEach((t) => {
        t.setAttribute("aria-selected", t === tab ? "true" : "false");
        t.tabIndex = t === tab ? 0 : -1;
      });
      panels.forEach((p) => {
        p.hidden = p.getAttribute("aria-labelledby") !== tab.id;
      });
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(tab));
      tab.addEventListener("keydown", (e) => {
        let n = null;
        if (e.key === "ArrowRight") n = tabs[(i + 1) % tabs.length];
        if (e.key === "ArrowLeft")
          n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === "Home") n = tabs[0];
        if (e.key === "End") n = tabs[tabs.length - 1];
        if (n) {
          e.preventDefault();
          n.focus();
          select(n);
        }
      });
    });
  });
}
