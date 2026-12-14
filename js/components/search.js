// js/components/search.js — ONE search-field implementation. Debounce, clear button, Esc clears.
import { debounce } from "../core/utils.js";
export function initSearchFields(scope = document) {
  scope.querySelectorAll("[data-search]").forEach((wrap) => {
    if (wrap.dataset.bound) return;
    wrap.dataset.bound = "1";
    const input = wrap.querySelector("input");
    const clear = wrap.querySelector("[data-search-clear]");
    if (!input) return;
    const onInput = debounce(() => {
      wrap.dispatchEvent(
        new CustomEvent("lb:search", {
          detail: { query: input.value.trim() },
          bubbles: true,
        }),
      );
      if (clear) clear.classList.toggle("hidden", !input.value);
    }, 250);
    input.addEventListener("input", onInput);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        input.value = "";
        onInput();
        input.focus();
      }
    });
    clear?.addEventListener("click", () => {
      input.value = "";
      onInput();
      input.focus();
    });
  });
}
