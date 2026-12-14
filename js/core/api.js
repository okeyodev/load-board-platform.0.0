// js/core/api.js — Shared API service. Versioned REST, Fetch API, HttpOnly-cookie sessions.
// No tokens in localStorage. No provider keys. Backend enforces auth + permissions.
import { CONFIG } from "./config.js";
import { ApiError, logError } from "./errors.js";
import { generateIdempotencyKey } from "./utils.js";
const withIdempotency = (options = {}) => ({ ...options, idempotent: true });
function buildUrl(path, params = {}) {
  const url = new URL(
    path.startsWith("http") ? path : CONFIG.apiBase + path,
    location.origin,
  );
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "")
      url.searchParams.set(k, String(v));
  });
  return url.toString();
}
function normalizeEnvelope(value, status, source = "server") {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    value.success !== true ||
    typeof value.message !== "string" ||
    !Object.prototype.hasOwnProperty.call(value, "data") ||
    !value.meta ||
    typeof value.meta !== "object" ||
    Array.isArray(value.meta)
  )
    throw new ApiError(`The ${source} returned an invalid response.`, {
      status,
      code: "INVALID_RESPONSE",
      details: value,
    });
  return {
    success: true,
    message: value.message,
    data: value.data,
    meta: value.meta,
  };
}
async function parse(res) {
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  if (!res.ok)
    throw new ApiError(json?.message || `Request failed (${res.status})`, {
      status: res.status,
      code: json?.code,
      details: json,
    });
  if (res.status === 204)
    return { success: true, message: "No content", data: null, meta: {} };
  return normalizeEnvelope(json, res.status);
}
export async function apiRequest(
  method,
  path,
  {
    params = {},
    body = null,
    idempotent = false,
    idempotencyKey,
    headers = {},
  } = {},
) {
  try {
    // Mock adapter: same response contract, clearly simulated.
    if (CONFIG.useMock && path.startsWith("/")) {
      const { mockRequest } = await import("./mock-adapter.js");
      const response = await mockRequest(method, path, { params, body });
      return normalizeEnvelope(response, 200, "mock service");
    }
    const isFormData =
      typeof FormData !== "undefined" && body instanceof FormData;
    const res = await fetch(buildUrl(path, params), {
      method,
      credentials: "include", // HttpOnly session cookie
      headers: {
        ...(!isFormData && body ? { "Content-Type": "application/json" } : {}),
        ...(idempotent
          ? { "Idempotency-Key": idempotencyKey || generateIdempotencyKey() }
          : {}),
        ...headers,
      },
      body: body ? (isFormData ? body : JSON.stringify(body)) : null,
    });
    return await parse(res);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    logError(err, `${method} ${path}`);
    throw new ApiError("Network error. Check your connection and try again.", {
      status: 0,
    });
  }
}
export const api = {
  get: (p, o) => apiRequest("GET", p, o),
  post: (p, body, o) => apiRequest("POST", p, { ...o, body }),
  put: (p, body, o) => apiRequest("PUT", p, { ...o, body }),
  patch: (p, body, o) => apiRequest("PATCH", p, { ...o, body }),
  del: (p, o) => apiRequest("DELETE", p, o),
  // Domain helpers — keep page scripts thin
  me: () => api.get("/auth/me"),
  logout: () => api.post("/auth/logout", {}),
  login: (body) => api.post("/auth/login", body),
  register: (body, options) =>
    api.post("/auth/register", body, withIdempotency(options)),
  forgotPassword: (body) => api.post("/auth/forgot-password", body),
  resetPassword: (body) => api.post("/auth/reset-password", body),
  verifyAccount: (body) => api.post("/auth/verify", body),
  resendVerification: (body) => api.post("/auth/verify/resend", body),
  getInvite: (token) => api.get("/auth/invite", { params: { token } }),
  acceptInvite: (body) => api.post("/auth/accept-invite", body),
  listLoads: (p) => api.get("/loads", { params: p }),
  getLoad: (id) => api.get(`/loads/${id}`),
  createLoad: (body, options) =>
    api.post("/loads", body, withIdempotency(options)),
  updateLoad: (id, body) => api.patch(`/loads/${encodeURIComponent(id)}`, body),
  deleteLoad: (id) => api.del(`/loads/${encodeURIComponent(id)}`),
  cancelLoad: (id, options) =>
    api.post(
      `/loads/${encodeURIComponent(id)}/cancel`,
      {},
      withIdempotency(options),
    ),
  listShipments: (p) => api.get("/shipments", { params: p }),
  listQuotations: (p) => api.get("/quotations", { params: p }),
  quotationAction: (id, body, options) =>
    api.post(
      `/quotations/${encodeURIComponent(id)}/actions`,
      body,
      withIdempotency(options),
    ),
  getShipment: (id) => api.get(`/shipments/${encodeURIComponent(id)}`),
  listShipmentEvents: (id, p) =>
    api.get(`/shipments/${encodeURIComponent(id)}/events`, { params: p }),
  listVehicles: (p) => api.get("/vehicles", { params: p }),
  listDrivers: (p) => api.get("/drivers", { params: p }),
  listInvoices: (p) => api.get("/invoices", { params: p }),
  listNotifications: (p) => api.get("/notifications", { params: p }),
  getInvoice: (id) => api.get(`/invoices/${encodeURIComponent(id)}`),
  listPayments: (p) => api.get("/payments", { params: p }),
  initiatePayment: (body, options) =>
    api.post("/payments", body, withIdempotency(options)),
  listConversations: (p) => api.get("/conversations", { params: p }),
  createConversation: (body, options) =>
    api.post("/conversations", body, withIdempotency(options)),
  listMessages: (id, p) =>
    api.get(`/conversations/${encodeURIComponent(id)}/messages`, { params: p }),
  sendMessage: (id, body, options) =>
    api.post(
      `/conversations/${encodeURIComponent(id)}/messages`,
      body,
      withIdempotency(options),
    ),
  markConversationRead: (id) =>
    api.post(`/conversations/${encodeURIComponent(id)}/read`, {}),
  listDisputes: (p) => api.get("/disputes", { params: p }),
  createDispute: (body, options) =>
    api.post("/disputes", body, withIdempotency(options)),
  upload: (path, formData, options = {}) =>
    apiRequest("POST", path, { ...options, body: formData, idempotent: true }),
  documents: {
    uploadLoad: (id, formData, options) =>
      api.upload(
        `/loads/${encodeURIComponent(id)}/documents`,
        formData,
        options,
      ),
    uploadDispute: (id, formData, options) =>
      api.upload(
        `/disputes/${encodeURIComponent(id)}/documents`,
        formData,
        options,
      ),
  },
  notifications: { list: (p) => api.get("/notifications", { params: p }) },
  reports: {
    fleet: () => api.get("/fleet/reports"),
    operations: () => api.get("/operations/reports"),
  },
  getCustomerProfile: () => api.get("/customer/profile"),
  updateCustomerProfile: (body) => api.patch("/customer/profile", body),
  listAddresses: () => api.get("/customer/addresses"),
  saveAddress: (body, options) =>
    api.post("/customer/addresses", body, withIdempotency(options)),
  updateAddress: (id, body) =>
    api.patch(`/customer/addresses/${encodeURIComponent(id)}`, body),
  deleteAddress: (id) =>
    api.del(`/customer/addresses/${encodeURIComponent(id)}`),
  updateNotificationPreferences: (body) =>
    api.patch("/customer/notification-preferences", body),
  track: (ref) => api.get(`/tracking/${encodeURIComponent(ref)}`),
  estimate: (body) => api.post("/quotes/estimate", body),
  fleet: {
    listVehicles: (p) => api.get("/fleet/vehicles", { params: p }),
    getVehicle: (id) => api.get(`/fleet/vehicles/${encodeURIComponent(id)}`),
    createVehicle: (body, options) =>
      api.post("/fleet/vehicles", body, withIdempotency(options)),
    updateVehicle: (id, body) =>
      api.patch(`/fleet/vehicles/${encodeURIComponent(id)}`, body),
    deleteVehicle: (id) => api.del(`/fleet/vehicles/${encodeURIComponent(id)}`),
    listVehicleDocuments: (id) =>
      api.get(`/fleet/vehicles/${encodeURIComponent(id)}/documents`),
    addVehicleDocument: (id, formData) =>
      api.upload(
        `/fleet/vehicles/${encodeURIComponent(id)}/documents`,
        formData,
      ),
    reviewVehicleDocument: (id, docId, body, options) =>
      api.post(
        `/fleet/vehicles/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}/verify`,
        body,
        withIdempotency(options),
      ),
    deleteVehicleDocument: (id, docId) =>
      api.del(
        `/fleet/vehicles/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`,
      ),
    listDrivers: (p) => api.get("/fleet/drivers", { params: p }),
    getDriver: (id) => api.get(`/fleet/drivers/${encodeURIComponent(id)}`),
    createDriver: (body, options) =>
      api.post("/fleet/drivers", body, withIdempotency(options)),
    updateDriver: (id, body) =>
      api.patch(`/fleet/drivers/${encodeURIComponent(id)}`, body),
    deleteDriver: (id) => api.del(`/fleet/drivers/${encodeURIComponent(id)}`),
    listDriverDocuments: (id) =>
      api.get(`/fleet/drivers/${encodeURIComponent(id)}/documents`),
    addDriverDocument: (id, formData) =>
      api.upload(
        `/fleet/drivers/${encodeURIComponent(id)}/documents`,
        formData,
      ),
    reviewDriverDocument: (id, docId, body, options) =>
      api.post(
        `/fleet/drivers/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}/verify`,
        body,
        withIdempotency(options),
      ),
    deleteDriverDocument: (id, docId) =>
      api.del(
        `/fleet/drivers/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`,
      ),
    listMaintenance: (p) => api.get("/fleet/maintenance", { params: p }),
    createMaintenance: (body, options) =>
      api.post("/fleet/maintenance", body, withIdempotency(options)),
    updateMaintenance: (id, body) =>
      api.patch(`/fleet/maintenance/${encodeURIComponent(id)}`, body),
    deleteMaintenance: (id) =>
      api.del(`/fleet/maintenance/${encodeURIComponent(id)}`),
    listFuel: (p) => api.get("/fleet/fuel", { params: p }),
    createFuel: (body, options) =>
      api.post("/fleet/fuel", body, withIdempotency(options)),
    updateFuel: (id, body) =>
      api.patch(`/fleet/fuel/${encodeURIComponent(id)}`, body),
    deleteFuel: (id) => api.del(`/fleet/fuel/${encodeURIComponent(id)}`),
    getReport: () => api.get("/fleet/reports"),
  },
  driver: {
    getProfile: () => api.get("/driver/profile"),
    updateProfile: (body) => api.patch("/driver/profile", body),
    listJobs: (params) => api.get("/driver/jobs", { params }),
    getJob: (id) => api.get(`/driver/jobs/${encodeURIComponent(id)}`),
    submitAction: (id, body) => {
      const actionId =
        body instanceof FormData ? body.get("actionId") : body?.actionId;
      return api.post(`/driver/jobs/${encodeURIComponent(id)}/actions`, body, {
        headers: actionId ? { "Idempotency-Key": String(actionId) } : {},
      });
    },
    submitPod: (id, body) => {
      const actionId =
        body instanceof FormData ? body.get("actionId") : body?.actionId;
      return api.post(`/driver/jobs/${encodeURIComponent(id)}/pod`, body, {
        headers: actionId ? { "Idempotency-Key": String(actionId) } : {},
      });
    },
  },
  operations: {
    listLoads: (p) => api.get("/operations/loads", { params: p }),
    getLoad: (id) => api.get(`/operations/loads/${encodeURIComponent(id)}`),
    reviewLoad: (id, options) =>
      api.post(
        `/operations/loads/${encodeURIComponent(id)}/review`,
        {},
        withIdempotency(options),
      ),
    confirmBooking: (id, options) =>
      api.post(
        `/operations/loads/${encodeURIComponent(id)}/confirm-booking`,
        {},
        withIdempotency(options),
      ),
    listQuotations: (p) => api.get("/operations/quotations", { params: p }),
    createQuotation: (body, options) =>
      api.post("/operations/quotations", body, withIdempotency(options)),
    updateQuotation: (id, body) =>
      api.patch(`/operations/quotations/${encodeURIComponent(id)}`, body),
    quotationAction: (id, body, options) =>
      api.post(
        `/operations/quotations/${encodeURIComponent(id)}/actions`,
        body,
        withIdempotency(options),
      ),
    listDispatchQueue: (p) =>
      api.get("/operations/dispatch-queue", { params: p }),
    listDispatches: (p) => api.get("/operations/dispatches", { params: p }),
    assignDispatch: (body, options) =>
      api.post("/operations/dispatches", body, withIdempotency(options)),
    listShipments: (p) => api.get("/operations/shipments", { params: p }),
    getShipment: (id) =>
      api.get(`/operations/shipments/${encodeURIComponent(id)}`),
    listVehicles: (p) => api.get("/operations/vehicles", { params: p }),
    updateVehicle: (id, body) =>
      api.patch(`/operations/vehicles/${encodeURIComponent(id)}`, body),
    listDrivers: (p) => api.get("/operations/drivers", { params: p }),
    updateDriver: (id, body) =>
      api.patch(`/operations/drivers/${encodeURIComponent(id)}`, body),
    listConversations: (p) =>
      api.get("/operations/conversations", { params: p }),
    listMessages: (id, p) =>
      api.get(`/operations/conversations/${encodeURIComponent(id)}/messages`, {
        params: p,
      }),
    sendMessage: (id, body, options) =>
      api.post(
        `/operations/conversations/${encodeURIComponent(id)}/messages`,
        body,
        withIdempotency(options),
      ),
    markConversationRead: (id) =>
      api.post(`/operations/conversations/${encodeURIComponent(id)}/read`, {}),
    listLoadMessages: (id, p) =>
      api.get(`/operations/loads/${encodeURIComponent(id)}/messages`, {
        params: p,
      }),
    sendLoadMessage: (id, body, options) =>
      api.post(
        `/operations/loads/${encodeURIComponent(id)}/messages`,
        body,
        withIdempotency(options),
      ),
    listInternalNotes: (p) =>
      api.get("/operations/internal-notes", { params: p }),
    listLoadNotes: (id, p) =>
      api.get(`/operations/loads/${encodeURIComponent(id)}/notes`, {
        params: p,
      }),
    addLoadNote: (id, body, options) =>
      api.post(
        `/operations/loads/${encodeURIComponent(id)}/notes`,
        body,
        withIdempotency(options),
      ),
    listHandoffs: (p) => api.get("/operations/handoffs", { params: p }),
    listLoadHandoffs: (id, p) =>
      api.get(`/operations/loads/${encodeURIComponent(id)}/handoffs`, {
        params: p,
      }),
    createHandoff: (id, body, options) =>
      api.post(
        `/operations/loads/${encodeURIComponent(id)}/handoffs`,
        body,
        withIdempotency(options),
      ),
    updateHandoff: (id, body) =>
      api.patch(`/operations/handoffs/${encodeURIComponent(id)}`, body),
    listCommissions: (p) => api.get("/operations/commissions", { params: p }),
    getReport: () => api.get("/operations/reports"),
  },
  management: {
    getOverview: () => api.get("/management/overview"),
    listActivity: (p) => api.get("/management/activity", { params: p }),
    listLoads: (p) => api.get("/management/loads", { params: p }),
    listQuotations: (p) => api.get("/management/quotations", { params: p }),
    listShipments: (p) => api.get("/management/shipments", { params: p }),
    listInvoices: (p) => api.get("/management/invoices", { params: p }),
    listPayments: (p) => api.get("/management/payments", { params: p }),
    listDisputes: (p) => api.get("/management/disputes", { params: p }),
    listCommissions: (p) => api.get("/management/commissions", { params: p }),
    listUsers: (p) => api.get("/management/users", { params: p }),
    listConversations: (p) =>
      api.get("/management/conversations", { params: p }),
    listMessages: (id, p) =>
      api.get(`/management/conversations/${encodeURIComponent(id)}/messages`, {
        params: p,
      }),
    sendMessage: (id, body, options) =>
      api.post(
        `/management/conversations/${encodeURIComponent(id)}/messages`,
        body,
        withIdempotency(options),
      ),
    markConversationRead: (id) =>
      api.post(`/management/conversations/${encodeURIComponent(id)}/read`, {}),
    updateMessage: (id, body) =>
      api.patch(`/management/messages/${encodeURIComponent(id)}`, body),
    deleteMessage: (id) =>
      api.del(`/management/messages/${encodeURIComponent(id)}`),
    updateConversation: (id, body) =>
      api.patch(`/management/conversations/${encodeURIComponent(id)}`, body),
    deleteConversation: (id) =>
      api.del(`/management/conversations/${encodeURIComponent(id)}`),
    updateRecord: (resource, id, body) =>
      api.patch(
        `/management/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`,
        body,
      ),
    deleteRecord: (resource, id) =>
      api.del(
        `/management/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`,
      ),
    approveRecord: (resource, id) =>
      api.post(
        `/management/${encodeURIComponent(resource)}/${encodeURIComponent(id)}/approve`,
        {},
        withIdempotency(),
      ),
  },
};
