// js/core/auth.js — Frontend authentication INTERFACE (not the authority).
// Authority is the backend: HttpOnly session cookie, server permission checks.
// Frontend stores NO tokens, NO passwords, NO role values in localStorage/sessionStorage.
// It keeps only an in-memory copy of what the backend returned from GET /auth/me,
// and uses that copy ONLY to choose navigation / UI labels. Every protected page
// re-validates via GET /auth/me. A tampered local value cannot grant access,
// because the backend re-checks on every request.
import { api } from "./api.js";
import { canAccessApp } from "./permissions.js";
import { ApiError } from "./errors.js";

let currentUser = null;
let listeners = new Set();
let sessionWatchTimer = null;

export function getCurrentUser() {
  return currentUser;
}
export function onAuthChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify() {
  listeners.forEach((fn) => {
    try {
      fn(currentUser);
    } catch {}
  });
}
function setUser(u) {
  if (!u) currentUser = null;
  else {
    const roles = Array.isArray(u.roles)
      ? u.roles.map((role) => (role === "fleet_manager" ? "operations" : role))
      : [];
    currentUser = { ...u, roles: [...new Set(roles)] };
  }
  notify();
  return currentUser;
}

// Role -> dashboard. Single source of truth for frontend navigation ONLY.
// Backend still decides whether the user may actually open that dashboard.
export const HOME_BY_ROLE = Object.freeze({
  customer: "../customer/index.html",
  customer_admin: "../customer/index.html",
  customer_employee: "../customer/index.html",
  customer_receiver: "../customer/index.html",
  broker: "../operations/index.html",
  operations: "../operations/index.html",
  dispatcher: "../operations/index.html",
  customer_support: "../operations/index.html",
  finance: "../management/index.html",
  management: "../management/index.html",
  super_admin: "../management/index.html",
  driver: "../driver/index.html",
});
export function homeForUser(user) {
  if (!user) return "../auth/login.html";
  for (const r of user.roles || []) {
    if (HOME_BY_ROLE[r]) return HOME_BY_ROLE[r];
  }
  return "../customer/index.html";
}
export function homeForCurrentUser() {
  return homeForUser(currentUser);
}

export function safeNextUrl(next) {
  if (!next) return null;
  try {
    const decoded = decodeURIComponent(next);
    // Only same-origin relative paths. Reject absolute URLs, //evil.com, javascript:, data:, and auth loops.
    if (/^\s*(https?:|javascript:|data:|\/\/|\\)/i.test(decoded)) return null;
    if (!decoded.startsWith("/")) return null;
    if (decoded.startsWith("/auth/")) return null;
    if (decoded.includes("..")) return null;
    return decoded;
  } catch {
    return null;
  }
}
function nextAppFromPath(path) {
  if (!path) return null;
  if (path.startsWith("/customer/")) return "customer";
  if (path.startsWith("/operations/")) return "operations";
  if (path.startsWith("/management/")) return "management";
  if (path.startsWith("/driver/")) return "driver";
  return null;
}
export function canOpenNext(user, next) {
  const app = nextAppFromPath(next);
  if (!app) return false;
  return canAccessApp(user, app);
}
export function resolvePostLoginDestination(user, rawNext) {
  const next = safeNextUrl(rawNext);
  if (next && canOpenNext(user, next)) return next;
  return homeForUser(user);
}

export async function loadSession() {
  try {
    const res = await api.me();
    return setUser(res.data?.user ?? null);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      setUser(null);
      throw err;
    }
    setUser(null);
    return null;
  }
}

export async function login({ identifier, password, rememberMe = false }) {
  const res = await api.login({
    identifier: String(identifier || "").trim(),
    password,
    rememberMe: !!rememberMe,
  });
  return setUser(res.data?.user ?? null);
}
export async function register(payload) {
  return api.register(payload);
}
export async function forgotPassword(identifier) {
  return api.forgotPassword({ identifier });
}
export async function resetPassword({ token, password }) {
  return api.resetPassword({ token, password });
}
export async function verifyAccount(payload) {
  return api.verifyAccount(payload);
}
export async function resendVerification(payload) {
  return api.resendVerification(payload);
}
export async function getInvite(token) {
  const res = await api.getInvite(token);
  return res.data;
}
export async function acceptInvite(payload) {
  return api.acceptInvite(payload);
}

export function handleSessionExpired() {
  setUser(null);
  const next = encodeURIComponent(location.pathname + location.search);
  if (!location.pathname.includes("/auth/"))
    location.href = `/auth/login.html?expired=1&next=${next}`;
  else if (!location.search.includes("expired=1"))
    location.href = `/auth/login.html?expired=1`;
}
export function startSessionWatch() {
  if (sessionWatchTimer) return;
  // Re-validate with the backend every 5 minutes. Never trust a cached copy.
  sessionWatchTimer = setInterval(
    async () => {
      if (
        location.pathname.includes("/auth/") ||
        (location.pathname.endsWith("/index.html") &&
          location.pathname === "/index.html")
      )
        return;
      try {
        await loadSession();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401)
          handleSessionExpired();
      }
    },
    5 * 60 * 1000,
  );
}

export async function requireAuth({
  app = null,
  redirectTo = "/auth/login.html",
} = {}) {
  // Always re-validate with backend. Do NOT read a role from storage.
  let user = currentUser;
  try {
    user = await loadSession();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      const next = encodeURIComponent(location.pathname + location.search);
      location.href = `${redirectTo}?expired=1&next=${next}`;
      return null;
    }
    user = null;
  }
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    location.href = `${redirectTo}?next=${next}`;
    return null;
  }
  if (app && !canAccessApp(user, app)) {
    const dest = `/auth/access-denied.html?reason=forbidden&app=${encodeURIComponent(app)}&next=${encodeURIComponent(location.pathname)}`;
    location.href = dest;
    return null;
  }
  return user;
}

export async function logout(redirectTo = "/auth/login.html") {
  try {
    await api.logout();
  } catch {
  } finally {
    setUser(null);
    location.href = redirectTo;
  }
}
export function authHeaders() {
  return {};
} // Cookies carry auth; never attach a token from JS storage.
export function isAuthenticated() {
  return !!currentUser;
}
