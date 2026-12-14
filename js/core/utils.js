// js/core/utils.js — Pure helpers only. No business-critical logic lives here alone;
// backend enforces rules. Frontend helpers are for display + UX.
import { CONFIG } from "./config.js";
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function escapeHtml(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
export function debounce(fn, ms = 300) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}
export function generateIdempotencyKey() {
  return `key_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
// Decimal-safe money: work in minor units (kobo/cents). Never use float maths for money.
export function toMinorUnits(amount, decimals = 2) {
  return Math.round(Number(amount) * Math.pow(10, decimals));
}
export function fromMinorUnits(minor, decimals = 2) {
  return Number(minor) / Math.pow(10, decimals);
}
export function formatCurrency(
  amount,
  currency = CONFIG.defaultCurrency,
  locale = CONFIG.defaultLocale,
) {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toFixed(2)}`;
  }
}
export function formatDate(value, opts = {}) {
  if (!value) return "—";
  const d = new Date(value);
  return new Intl.DateTimeFormat(CONFIG.defaultLocale, {
    dateStyle: "medium",
    ...opts,
  }).format(d);
}
export function formatDateTime(value) {
  return formatDate(value, { dateStyle: "medium", timeStyle: "short" });
}
export function formatWeight(kg) {
  return `${Number(kg).toLocaleString()} kg`;
}
export function formatDistance(km) {
  return `${Number(km).toLocaleString()} km`;
}
export function orderChatMessages(messages) {
  return [...messages].sort((a, b) => {
    const aTime = Date.parse(a.createdAt || "");
    const bTime = Date.parse(b.createdAt || "");
    return (
      (Number.isFinite(aTime) ? aTime : 0) -
      (Number.isFinite(bTime) ? bTime : 0)
    );
  });
}
export function captureChatScrollPosition(root) {
  const stream = root.querySelector(".chat-message-stream");
  if (!stream) return null;
  return {
    scrollTop: stream.scrollTop,
    atBottom:
      stream.scrollHeight - stream.clientHeight - stream.scrollTop <= 48,
  };
}
export function restoreChatScrollPosition(
  root,
  position = null,
  forceLatest = false,
) {
  const stream = root.querySelector(".chat-message-stream");
  if (!stream) return;
  if (forceLatest || !position || position.atBottom) {
    stream.scrollTop = stream.scrollHeight;
    return;
  }
  stream.scrollTop = Math.min(
    position.scrollTop,
    Math.max(0, stream.scrollHeight - stream.clientHeight),
  );
}
export function chatUnreadBadge(count) {
  const unreadCount = Math.max(0, Math.floor(Number(count) || 0));
  if (!unreadCount) return "";
  const label = `${unreadCount} unread message${unreadCount === 1 ? "" : "s"}`;
  return `<span class="chat-unread-badge" aria-label="${label}">${unreadCount > 99 ? "99+" : unreadCount}</span>`;
}
export function getQueryParam(name) {
  return new URLSearchParams(location.search).get(name);
}
export function setQueryParams(params) {
  const u = new URL(location.href);
  Object.entries(params).forEach(([k, v]) =>
    v == null ? u.searchParams.delete(k) : u.searchParams.set(k, v),
  );
  history.replaceState({}, "", u);
}
export function downloadBlob(filename, content, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
