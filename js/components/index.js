// js/components/index.js — Single entry for shared component behaviour. Pages import this OR loader-page.js.
export { loadComponent, loadComponents, setActiveNav } from "./loader.js";
export { renderHeader } from "./header.js";
export { renderSidebar } from "./sidebar.js";
export { openModal, closeModal, bindModalTriggers } from "./modal.js";
export { toast, toastError } from "./toast.js";
export { renderTableState, cell } from "./table.js";
export { renderPagination } from "./pagination.js";
export { initDropdowns } from "./dropdown.js";
export { openDrawer, closeDrawer, initDrawers } from "./drawer.js";
export { initTabs } from "./tabs.js";
export { initFileUploads } from "./file-upload.js";
export { initSearchFields } from "./search.js";
export { renderBreadcrumbs } from "./breadcrumbs.js";
export function initAllComponents(scope = document) {
  return import("./dropdown.js")
    .then((m) => m.initDropdowns(scope))
    .then(() => import("./drawer.js"))
    .then((m) => m.initDrawers(scope))
    .then(() => import("./tabs.js"))
    .then((m) => m.initTabs(scope))
    .then(() => import("./file-upload.js"))
    .then((m) => m.initFileUploads(scope))
    .then(() => import("./search.js"))
    .then((m) => m.initSearchFields(scope))
    .then(() => import("./modal.js"))
    .then((m) => m.bindModalTriggers());
}
