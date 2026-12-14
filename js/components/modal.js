// js/components/modal.js — Accessible modal: focus, Esc, backdrop click, labelled.
let lastFocus = null;
export function openModal(id) {
  const m = document.getElementById(id);
  if (!m) return;
  lastFocus = document.activeElement;
  m.classList.add("open");
  m.setAttribute("aria-hidden", "false");
  m.querySelector("[data-modal-close]")?.focus();
  const close = () => closeModal(id);
  m.dataset.bound ??= "1";
  if (m.dataset.bound === "1") {
    m.addEventListener("click", (e) => {
      if (e.target === m) closeModal(id);
    });
    m.dataset.bound = "2";
  }
  document.addEventListener("keydown", function h(e) {
    if (e.key === "Escape") {
      closeModal(id);
      document.removeEventListener("keydown", h);
    }
  });
}
export function closeModal(id) {
  const m = document.getElementById(id);
  if (!m) return;
  m.classList.remove("open");
  m.setAttribute("aria-hidden", "true");
  lastFocus?.focus?.();
}
export function bindModalTriggers() {
  document
    .querySelectorAll("[data-modal-open]")
    .forEach((b) =>
      b.addEventListener("click", () => openModal(b.dataset.modalOpen)),
    );
  document
    .querySelectorAll("[data-modal-close]")
    .forEach((b) =>
      b.addEventListener("click", () =>
        closeModal(b.closest(".modal-backdrop")?.id),
      ),
    );
}
