// js/components/file-upload.js — ONE file-upload implementation. Click + drag-drop, type/size validation, list + remove.
// Validation rules are passed in; backend re-validates. Never claim upload succeeded until server confirms.
export function initFileUploads(scope = document) {
  scope.querySelectorAll("[data-upload]").forEach((zone) => {
    if (zone.dataset.bound) return;
    zone.dataset.bound = "1";
    const input = zone.querySelector('input[type="file"]');
    const list = zone.querySelector("[data-upload-list]");
    if (!input) return;
    const maxMb = Number(zone.dataset.maxMb || 10);
    const accept = (zone.dataset.accept || "").toLowerCase();
    const render = (files) => {
      if (!list) return;
      list.innerHTML = "";
      [...files].forEach((f, i) => {
        const item = document.createElement("div");
        item.className = "upload__item";
        item.innerHTML = `<span>${f.name} · ${(f.size / 1024).toFixed(0)} KB</span><button type="button" class="btn btn--ghost btn--sm" data-remove="${i}">Remove</button>`;
        item.querySelector("[data-remove]").addEventListener("click", () => {
          const dt = new DataTransfer();
          [...input.files].forEach((ff, j) => {
            if (j !== i) dt.items.add(ff);
          });
          input.files = dt.files;
          render(input.files);
        });
        list.appendChild(item);
      });
    };
    zone.addEventListener("click", () => input.click());
    zone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        input.click();
      }
    });
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("upload--dragover");
    });
    zone.addEventListener("dragleave", () =>
      zone.classList.remove("upload--dragover"),
    );
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("upload--dragover");
      const dt = new DataTransfer();
      [...input.files, ...e.dataTransfer.files].forEach((f) => dt.items.add(f));
      input.files = dt.files;
      input.dispatchEvent(new Event("change"));
    });
    input.addEventListener("change", () => {
      const bad = [...input.files].filter(
        (f) =>
          f.size > maxMb * 1024 * 1024 ||
          (accept &&
            !accept
              .split(",")
              .some((a) => f.name.toLowerCase().endsWith(a.trim()))),
      );
      if (bad.length) {
        alert(
          `One or more files are invalid. Max ${maxMb} MB. Accepted: ${accept || "any"}.`,
        );
      }
      render(input.files);
    });
  });
}
