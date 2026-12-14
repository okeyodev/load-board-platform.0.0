// js/operations/dashboard.js — Prompt 01 foundation stub. No dashboard logic yet.
// Page-specific logic for operations will be added in later prompts. This file only proves
// the module graph loads and the shared shell initialises.
import { initAppPage } from "../components/loader-page.js";
document.addEventListener("DOMContentLoaded", async () => {
  // Public pages use their own header/footer; app pages pass header/sidebar templates.
  if (
    document.querySelector("#app-header") ||
    document.querySelector("#app-sidebar")
  ) {
    await initAppPage({
      header: "../components/operations/header.txt",
      sidebar: "../components/operations/sidebar.html",
    });
  }
});
