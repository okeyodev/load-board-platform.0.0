// js/core/mock-adapter.js — Mock-data adapter architecture.
// PURPOSE: Let frontend be built/tested before backend exists. Every mock response uses the
// SAME shape as the real API: { success, message, data, meta }. Mock is SIMULATED — it must
// never be presented as production data, and must never claim a payment/assignment/delivery
// is confirmed. The backend remains the source of truth.
import { CONFIG } from "./config.js";
import { ApiError } from "./errors.js";
import { mockDB } from "../data/mock/index.js";
function latency() {
  return new Promise((r) => setTimeout(r, CONFIG.mockLatencyMs));
}
function ok(data, message = "OK", meta = {}) {
  return { success: true, message, data, meta };
}
function paginate(list, params) {
  const page = Number(params.page || 1),
    pageSize = Number(params.pageSize || CONFIG.pagination.defaultPageSize);
  const start = (page - 1) * pageSize;
  return {
    items: list.slice(start, start + pageSize),
    page,
    pageSize,
    total: list.length,
    totalPages: Math.ceil(list.length / pageSize),
  };
}
// ---- MOCK BACKEND (DEV ONLY) ----
// This block SIMULATES the real backend for frontend development. It is NOT production auth.
// Production uses HttpOnly cookies + server password hashing + email/SMS delivery.
// Authentication stays tab-scoped; shared business records use localStorage so demo
// accounts in separate tabs can exercise the same workflow.
// The FRONTEND never reads that key. It only calls api.me() / api.login() etc,
// and the mock backend decides. Frontend role values are never trusted.
const MOCK_STATE_KEY = "__lb_mock_backend_v1";
const CUSTOMER_DATA_KEY = "__lb_customer_portal_v1";
const DEMO_PASSWORD = "Demo1234!";
const DEMO_USERS = [
  {
    id: "u-demo-customer",
    fullName: "Adaeze Okafor",
    email: "adaeze@example.ng",
    phone: "+2348030000000",
    roles: ["customer"],
    organisation: "Demo Shipper Ltd",
    organizationId: "org-demo-shipper",
    password: DEMO_PASSWORD,
    verified: true,
  },
  {
    id: "u-demo-ops",
    fullName: "Chinedu Eze",
    email: "ops@loadboard.ng",
    phone: "+2348030000001",
    roles: ["operations"],
    organisation: "LoadBoard Operations",
    password: DEMO_PASSWORD,
    verified: true,
  },
  {
    id: "u-demo-mgmt",
    fullName: "Funke Adeyemi",
    email: "mgmt@loadboard.ng",
    phone: "+2348030000002",
    roles: ["management"],
    organisation: "LoadBoard Management",
    password: DEMO_PASSWORD,
    verified: true,
  },
  {
    id: "u-demo-driver",
    fullName: "Musa Ibrahim",
    email: "musa@loadboard.ng",
    phone: "+2348030000003",
    roles: ["driver"],
    organisation: "LoadBoard Fleet",
    password: DEMO_PASSWORD,
    verified: true,
  },
  {
    id: "u-demo-driver-available",
    fullName: "Amina Bello",
    email: "amina@loadboard.ng",
    phone: "+2348030000005",
    roles: ["driver"],
    organisation: "LoadBoard Fleet",
    password: DEMO_PASSWORD,
    verified: true,
  },
  {
    id: "u-demo-admin",
    fullName: "Super Admin",
    email: "admin@loadboard.ng",
    phone: "+2348030000004",
    roles: ["super_admin"],
    organisation: "LoadBoard",
    password: DEMO_PASSWORD,
    verified: true,
  },
];
const MOCK_INVITES = {
  "INV-OPS-1234": {
    token: "INV-OPS-1234",
    email: "new-ops@loadboard.ng",
    role: "operations",
    organisation: "LoadBoard Operations",
    invitedBy: "Funke Adeyemi",
  },
  "INV-DRV-1234": {
    token: "INV-DRV-1234",
    email: "new-driver@loadboard.ng",
    role: "driver",
    organisation: "LoadBoard Fleet",
    invitedBy: "Chinedu Eze",
  },
  "INV-MGMT-1234": {
    token: "INV-MGMT-1234",
    email: "new-mgmt@loadboard.ng",
    role: "management",
    organisation: "LoadBoard Management",
    invitedBy: "Super Admin",
  },
};
function normalizeMockState(state) {
  let changed = false;
  const users = state.users.filter(
    (user) =>
      user.id !== "u-demo-fleet" &&
      user.email.toLowerCase() !== "fleet@loadboard.ng",
  );
  if (users.length !== state.users.length) {
    state.users = users;
    changed = true;
  }
  for (const demo of DEMO_USERS) {
    if (!state.users.some((user) => user.id === demo.id)) {
      state.users.push({ ...demo });
      changed = true;
    }
  }
  if (state.session?.userId === "u-demo-fleet") {
    state.session = null;
    changed = true;
  }
  for (const user of state.users) {
    if ((user.roles || []).includes("fleet_manager")) {
      user.roles = [
        ...new Set(
          user.roles.map((role) =>
            role === "fleet_manager" ? "operations" : role,
          ),
        ),
      ];
      changed = true;
    }
  }
  if (changed) saveMockState(state);
  return state;
}
function mockState() {
  try {
    const raw = sessionStorage.getItem(MOCK_STATE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.users)) return normalizeMockState(s);
    }
  } catch {}
  const s = { users: [...DEMO_USERS], session: null, pending: {}, resets: {} };
  saveMockState(s);
  return s;
}
function saveMockState(s) {
  try {
    sessionStorage.setItem(MOCK_STATE_KEY, JSON.stringify(s));
  } catch {}
}
function publicUser(u) {
  if (!u) return null;
  const { password, ...rest } = u;
  return rest;
}
function findUserByIdentifier(s, ident) {
  const q = String(ident || "")
    .trim()
    .toLowerCase();
  const norm = q.replace(/[\s-]/g, "");
  const normPhone = norm.startsWith("0") ? "+234" + norm.slice(1) : norm;
  return s.users.find(
    (u) =>
      u.email.toLowerCase() === q ||
      u.phone.replace(/[\s-]/g, "") === norm ||
      u.phone.replace(/[\s-]/g, "") === normPhone,
  );
}
function mockSessionUser(s) {
  if (!s.session) return null;
  if (Date.now() > (s.session.expiresAt || 0)) {
    s.session = null;
    saveMockState(s);
    return null;
  }
  const u = s.users.find((x) => x.id === s.session.userId);
  return u || null;
}
function startMockSession(s, user) {
  s.session = {
    userId: user.id,
    expiresAt: Date.now() + 60 * 60 * 1000,
    startedAt: Date.now(),
  };
  saveMockState(s);
  return publicUser(user);
}

function customerStore() {
  try {
    const raw =
      localStorage.getItem(CUSTOMER_DATA_KEY) ||
      sessionStorage.getItem(CUSTOMER_DATA_KEY);
    if (raw) {
      const value = JSON.parse(raw);
      if (value && Array.isArray(value.loads)) {
        const seedCollections = {
          loads: mockDB.loads || [],
          shipments: mockDB.shipments || [],
          quotations: mockDB.quotations || [],
          invoices: mockDB.invoices || [],
          payments: mockDB.payments || [],
          conversations: mockDB.conversations || [],
          messages: mockDB.messages || [],
          disputes: mockDB.disputes || [],
          vehicles: mockDB.vehicles || [],
          drivers: mockDB.drivers || [],
          dispatches: mockDB.dispatches || [],
          maintenanceRecords: mockDB.maintenanceRecords || [],
          fuelTransactions: mockDB.fuelTransactions || [],
          internalNotes: mockDB.internalNotes || [],
          taskHandoffs: mockDB.taskHandoffs || [],
          commissionRecords: mockDB.commissions || [],
          notifications: mockDB.notifications || [],
          conversationReadReceipts: [],
        };
        const defaults = {
          ...seedCollections,
          dispatches: [],
          driverEvents: [],
          driverActions: [],
          activityEvents: [],
        };
        let changed = false;
        if (
          !value.deletedRecords ||
          typeof value.deletedRecords !== "object" ||
          Array.isArray(value.deletedRecords)
        ) {
          value.deletedRecords = {};
          changed = true;
        }
        for (const [key, fallback] of Object.entries(defaults))
          if (!Array.isArray(value[key])) {
            value[key] = JSON.parse(JSON.stringify(fallback));
            changed = true;
          }
        for (const [key, seeds] of Object.entries(seedCollections)) {
          for (const seed of seeds) {
            if ((value.deletedRecords[key] || []).includes(seed.id)) continue;
            const existing = value[key].find((item) => item.id === seed.id);
            if (existing) {
              for (const [field, fieldValue] of Object.entries(seed)) {
                if (existing[field] === undefined) {
                  existing[field] = JSON.parse(JSON.stringify(fieldValue));
                  changed = true;
                } else if (
                  field === "shifts" &&
                  Array.isArray(existing.shifts) &&
                  Array.isArray(fieldValue)
                ) {
                  for (const shift of fieldValue)
                    if (
                      shift.id &&
                      !existing.shifts.some((item) => item.id === shift.id)
                    ) {
                      existing.shifts.push(JSON.parse(JSON.stringify(shift)));
                      changed = true;
                    }
                }
              }
              continue;
            }
            if (
              key === "dispatches" &&
              ["assigned", "accepted"].includes(seed.status) &&
              value.dispatches.some(
                (item) =>
                  item.driverId === seed.driverId &&
                  ["assigned", "accepted"].includes(item.status),
              )
            )
              continue;
            value[key].push(JSON.parse(JSON.stringify(seed)));
            changed = true;
          }
        }
        for (const [records, seeds] of [
          [value.vehicles, mockDB.vehicles || []],
          [value.drivers, mockDB.drivers || []],
        ]) {
          for (const record of records) {
            const seed = seeds.find((item) => item.id === record.id);
            if (!seed) continue;
            for (const [key, fieldValue] of Object.entries(seed)) {
              if (record[key] === undefined) {
                record[key] = JSON.parse(JSON.stringify(fieldValue));
                changed = true;
              }
            }
          }
        }
        const demoDriver = value.drivers.find((item) => item.id === "D-00001");
        if (demoDriver && demoDriver.userId === undefined) {
          demoDriver.userId = "u-demo-driver";
          changed = true;
        }
        const availableDemoDriver = value.drivers.find(
          (item) => item.id === "D-00003",
        );
        if (availableDemoDriver && availableDemoDriver.userId === undefined) {
          availableDemoDriver.userId = "u-demo-driver-available";
          changed = true;
        }
        for (const vehicle of value.vehicles)
          if (vehicle.odometerBaselineKm === undefined) {
            vehicle.odometerBaselineKm = Number(vehicle.currentOdometerKm) || 0;
            changed = true;
          }
        for (const shipment of value.shipments.filter(
          (item) => item.status === "delivered",
        )) {
          const load = value.loads.find((item) => item.id === shipment.loadId);
          if (load && load.status === "booked") {
            load.status = "completed";
            changed = true;
          }
        }
        const demoAssignment = value.dispatches.find(
          (item) =>
            item.id === "DSP-00001" &&
            ["assigned", "accepted"].includes(item.status),
        );
        if (
          demoAssignment &&
          !value.dispatches.some(
            (item) =>
              item.driverId === demoAssignment.driverId &&
              item.id !== demoAssignment.id &&
              ["assigned", "accepted"].includes(item.status),
          )
        ) {
          const driver = value.drivers.find(
            (item) => item.id === demoAssignment.driverId,
          );
          const vehicle = value.vehicles.find(
            (item) => item.id === demoAssignment.vehicleId,
          );
          if (
            driver &&
            (!driver.currentAssignment || driver.currentAssignment === "—")
          ) {
            driver.availability = "on_trip";
            driver.currentAssignment = demoAssignment.shipmentReference;
            changed = true;
          }
          if (
            vehicle &&
            (!vehicle.currentAssignment || vehicle.currentAssignment === "—")
          ) {
            vehicle.status = "on_trip";
            vehicle.currentAssignment = demoAssignment.shipmentReference;
            changed = true;
          }
        }
        if (changed) saveCustomerStore(value);
        return value;
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
  }
  const value = JSON.parse(
    JSON.stringify({
      loads: mockDB.loads,
      shipments: mockDB.shipments,
      quotations: mockDB.quotations,
      invoices: mockDB.invoices,
      payments: mockDB.payments || [],
      conversations: mockDB.conversations || [],
      messages: mockDB.messages || [],
      disputes: mockDB.disputes || [],
      customerProfiles: mockDB.customerProfiles || {},
      customerAddresses: mockDB.customerAddresses || [],
      vehicles: (mockDB.vehicles || []).map((vehicle) => ({
        ...vehicle,
        odometerBaselineKm: Number(vehicle.currentOdometerKm) || 0,
      })),
      drivers: mockDB.drivers || [],
      dispatches: mockDB.dispatches || [],
      maintenanceRecords: mockDB.maintenanceRecords || [],
      fuelTransactions: mockDB.fuelTransactions || [],
      driverEvents: [],
      driverActions: [],
      internalNotes: mockDB.internalNotes || [],
      taskHandoffs: mockDB.taskHandoffs || [],
      commissionRecords: mockDB.commissions || [],
      notifications: mockDB.notifications || [],
      conversationReadReceipts: [],
      activityEvents: [],
      deletedRecords: {},
    }),
  );
  saveCustomerStore(value);
  return value;
}
const AUDITED_COLLECTIONS = {
  loads: "load",
  shipments: "shipment",
  quotations: "quotation",
  conversations: "conversation",
  messages: "message",
  dispatches: "assignment",
  driverEvents: "shipment event",
  internalNotes: "internal note",
  taskHandoffs: "handoff",
  maintenanceRecords: "maintenance record",
  fuelTransactions: "fuel transaction",
  vehicles: "vehicle",
  drivers: "driver",
  invoices: "invoice",
  payments: "payment",
  disputes: "dispute",
  customerAddresses: "saved address",
  notifications: "notification",
};
function auditSummary(type, action, previous, current) {
  if (type === "message")
    return action === "created"
      ? "Message sent or received"
      : "Message updated";
  const record = current || previous;
  const reference =
    record?.reference || record?.loadReference || record?.id || type;
  const from = previous?.status,
    to = current?.status;
  return from && to && from !== to
    ? `${type} ${reference}: ${from} → ${to}`
    : `${type} ${reference} ${action}`;
}
function saveCustomerStore(value) {
  let previous = null;
  try {
    const raw = localStorage.getItem(CUSTOMER_DATA_KEY);
    if (raw) previous = JSON.parse(raw);
  } catch (error) {
    throw new ApiError(
      "Shared demo data could not be read. Check browser storage and retry.",
      { status: 507, code: "MOCK_STORAGE_UNAVAILABLE", details: error },
    );
  }
  const canAudit = previous && Array.isArray(previous.activityEvents);
  const actor = canAudit ? mockSessionUser(mockState()) : null;
  const now = new Date().toISOString();
  const events = [];
  if (
    !value.deletedRecords ||
    typeof value.deletedRecords !== "object" ||
    Array.isArray(value.deletedRecords)
  )
    value.deletedRecords = {};
  if (previous) {
    for (const [collection, type] of Object.entries(AUDITED_COLLECTIONS)) {
      const oldRecords = Array.isArray(previous[collection])
        ? previous[collection]
        : [];
      const newRecords = Array.isArray(value[collection])
        ? value[collection]
        : [];
      const oldById = new Map(
        oldRecords.filter((item) => item?.id).map((item) => [item.id, item]),
      );
      const newById = new Map(
        newRecords.filter((item) => item?.id).map((item) => [item.id, item]),
      );
      let deletedIds = Array.isArray(value.deletedRecords[collection])
        ? value.deletedRecords[collection]
        : [];
      for (const record of newRecords)
        if (record?.id && deletedIds.includes(record.id)) {
          deletedIds = deletedIds.filter((id) => id !== record.id);
        }
      for (const record of newRecords) {
        if (!record?.id) continue;
        if (!canAudit) continue;
        const old = oldById.get(record.id);
        if (old && JSON.stringify(old) === JSON.stringify(record)) continue;
        const action = old ? "updated" : "created";
        events.push({
          id: `ACT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          category: type,
          action,
          recordId: record.id,
          loadId: record.loadId || record.id,
          loadReference: record.loadReference || record.reference || "",
          actorId: actor?.id || "system",
          actorName: actor?.fullName || "Demo system",
          summary: auditSummary(type, action, old, record),
          occurredAt: now,
          simulated: true,
        });
      }
      for (const record of oldRecords) {
        if (record?.id && !newById.has(record.id)) {
          if (!deletedIds.includes(record.id)) {
            deletedIds.push(record.id);
          }
          if (!canAudit) continue;
          events.push({
            id: `ACT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            category: type,
            action: "deleted",
            recordId: record.id,
            loadId: record.loadId || record.id,
            loadReference: record.loadReference || record.reference || "",
            actorId: actor?.id || "system",
            actorName: actor?.fullName || "Demo system",
            summary: auditSummary(type, "deleted", record, null),
            occurredAt: now,
            simulated: true,
          });
        }
      }
      if (deletedIds.length) value.deletedRecords[collection] = deletedIds;
      else delete value.deletedRecords[collection];
    }
  }
  if (canAudit)
    value.activityEvents = [
      ...events,
      ...(Array.isArray(value.activityEvents) ? value.activityEvents : []),
    ].slice(0, 500);
  try {
    localStorage.setItem(CUSTOMER_DATA_KEY, JSON.stringify(value));
  } catch (error) {
    throw new ApiError(
      "Shared demo data could not be saved. Check browser storage space and retry.",
      { status: 507, code: "MOCK_STORAGE_UNAVAILABLE", details: error },
    );
  }
}
function requireAuthenticated() {
  const user = mockSessionUser(mockState());
  if (!user)
    throw new ApiError("Session expired. Please sign in again.", {
      status: 401,
      code: "SESSION_EXPIRED",
    });
  return user;
}
function requireCustomer() {
  const user = requireAuthenticated();
  if (
    !(user.roles || []).some((role) =>
      [
        "customer",
        "customer_admin",
        "customer_employee",
        "customer_receiver",
      ].includes(role),
    )
  )
    throw new ApiError(
      "You do not have permission to access customer records.",
      { status: 403, code: "FORBIDDEN" },
    );
  return user;
}
function ownsRecord(record, user) {
  return (
    record.customerId === user.id ||
    (!!user.organizationId && record.organizationId === user.organizationId)
  );
}
function customerRecords(records, user) {
  return records.filter((record) => ownsRecord(record, user));
}
function isIncomingMessage(message, audience) {
  if (audience === "customer") return message.senderType !== "customer";
  if (audience === "operations") return message.senderType !== "operations";
  return audience === "management" && message.senderType === "customer";
}
function orderedConversationMessages(store, conversationId) {
  return store.messages
    .filter((item) => item.conversationId === conversationId)
    .sort((a, b) => {
      const aTime = Date.parse(a.createdAt || ""),
        bTime = Date.parse(b.createdAt || "");
      return (
        (Number.isFinite(aTime) ? aTime : 0) -
        (Number.isFinite(bTime) ? bTime : 0)
      );
    });
}
function unreadMessageCount(store, conversationId, user, audience) {
  const messages = orderedConversationMessages(store, conversationId);
  const receipt = (store.conversationReadReceipts || []).find(
    (item) =>
      item.conversationId === conversationId &&
      item.userId === user.id &&
      item.audience === audience,
  );
  let unreadMessages = messages;
  if (receipt?.lastReadMessageId) {
    const lastReadIndex = messages.findIndex(
      (item) => item.id === receipt.lastReadMessageId,
    );
    if (lastReadIndex >= 0) unreadMessages = messages.slice(lastReadIndex + 1);
    else if (receipt.lastReadAt) {
      const lastReadAt = Date.parse(receipt.lastReadAt);
      unreadMessages = messages.filter(
        (item) => Date.parse(item.createdAt || "") > lastReadAt,
      );
    }
  } else if (receipt?.lastReadAt) {
    const lastReadAt = Date.parse(receipt.lastReadAt);
    unreadMessages = messages.filter(
      (item) => Date.parse(item.createdAt || "") > lastReadAt,
    );
  }
  return unreadMessages.filter((item) => isIncomingMessage(item, audience))
    .length;
}
function markConversationRead(store, conversation, user, audience) {
  const messages = orderedConversationMessages(store, conversation.id);
  const latest = messages[messages.length - 1];
  const receipt = {
    conversationId: conversation.id,
    userId: user.id,
    audience,
    lastReadAt: latest?.createdAt || new Date().toISOString(),
    lastReadMessageId: latest?.id || null,
  };
  const existing = (store.conversationReadReceipts || []).find(
    (item) =>
      item.conversationId === conversation.id &&
      item.userId === user.id &&
      item.audience === audience,
  );
  if (existing) Object.assign(existing, receipt);
  else store.conversationReadReceipts.push(receipt);
  return receipt;
}
const OPERATIONS_ROLES = [
  "operations",
  "broker",
  "dispatcher",
  "customer_support",
];
function requireOperations(allowedRoles = OPERATIONS_ROLES) {
  const user = mockSessionUser(mockState());
  if (!user)
    throw new ApiError("Session expired. Please sign in again.", {
      status: 401,
      code: "SESSION_EXPIRED",
    });
  if (
    !(user.roles || []).some((role) => allowedRoles.includes(role)) &&
    !(user.roles || []).includes("super_admin")
  )
    throw new ApiError(
      "You do not have permission to access Operations records.",
      { status: 403, code: "FORBIDDEN" },
    );
  return user;
}
function operationLoad(store, id) {
  const key = decodeURIComponent(String(id || ""));
  return store.loads.find((item) => item.id === key || item.reference === key);
}
function activeAssignment(store, field, id) {
  return store.dispatches.some(
    (item) =>
      item[field] === id && ["assigned", "accepted"].includes(item.status),
  );
}
function vehicleTypeMatches(category, requirement) {
  if (
    !requirement ||
    ["any", "no preference"].includes(String(requirement).trim().toLowerCase())
  )
    return true;
  if (!category) return false;
  const actual = String(category).trim().toLowerCase(),
    required = String(requirement).trim().toLowerCase();
  return actual.includes(required) || required.includes(actual);
}
function customerPage(records, params) {
  let list = [...records];
  if (params.status)
    list = list.filter((item) => item.status === params.status);
  const term = String(params.search || "")
    .trim()
    .toLowerCase();
  if (term)
    list = list.filter((item) =>
      JSON.stringify(item).toLowerCase().includes(term),
    );
  const sortBy = String(params.sortBy || "createdAt");
  if (
    [
      "createdAt",
      "updatedAt",
      "pickupDate",
      "amount",
      "dueDate",
      "status",
      "reference",
      "plate",
      "name",
      "category",
      "capacityKg",
      "fullName",
      "employeeRef",
      "availability",
      "transactionDate",
      "cost",
      "type",
    ].includes(sortBy)
  ) {
    const direction = params.sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      const x = a[sortBy] ?? "",
        y = b[sortBy] ?? "";
      return (x < y ? -1 : x > y ? 1 : 0) * direction;
    });
  }
  return paginate(list, params);
}
function bodyObject(body) {
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    const value = {};
    for (const [key, item] of body.entries()) {
      if (typeof File !== "undefined" && item instanceof File)
        value[key] = { name: item.name, type: item.type, size: item.size };
      else value[key] = item;
    }
    return value;
  }
  return body || {};
}
function validateMockUpload(file) {
  if (!file) return;
  if (
    !file.name ||
    !["image/jpeg", "image/png", "application/pdf"].includes(file.type)
  )
    throw new ApiError("Only JPG, PNG or PDF files can be uploaded.", {
      status: 422,
      code: "INVALID_FILE_TYPE",
    });
  if (Number(file.size) > 10 * 1024 * 1024)
    throw new ApiError("Files must be 10 MB or smaller.", {
      status: 413,
      code: "FILE_TOO_LARGE",
    });
}
function mockImagePreview(value) {
  return typeof value === "string" &&
    value.length <= 200000 &&
    /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/i.test(value)
    ? value
    : "";
}
function nextReference(prefix, records) {
  const sequence = records.length + 1;
  return `${prefix}-2026-${String(sequence).padStart(5, "0")}`;
}
function operationConversation(store, load) {
  let conversation = store.conversations.find(
    (item) => item.loadId === load.id,
  );
  if (!conversation) {
    conversation = {
      id: `CONV-${Date.now()}`,
      loadId: load.id,
      loadReference: load.reference,
      customerId: load.customerId,
      organizationId: load.organizationId,
      customerName: load.customerName,
      subject: `${load.reference} shipment`,
      status: "open",
      updatedAt: new Date().toISOString(),
    };
    store.conversations.unshift(conversation);
  }
  return conversation;
}
function addOperationsMessage(store, load, user, text, offerId) {
  const conversation = operationConversation(store, load);
  const message = {
    id: `MSG-${Date.now()}`,
    conversationId: conversation.id,
    senderType: "operations",
    senderName: user.fullName || "Operations",
    body: text,
    createdAt: new Date().toISOString(),
    simulated: true,
  };
  if (offerId) message.offerId = offerId;
  store.messages.push(message);
  conversation.updatedAt = message.createdAt;
  return message;
}
function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}
function operationError(message, status = 422, code = "INVALID_INPUT") {
  throw new ApiError(message, { status, code });
}
function requireDriver(user = mockSessionUser(mockState())) {
  if (!user)
    throw new ApiError("Session expired. Please sign in again.", {
      status: 401,
      code: "SESSION_EXPIRED",
    });
  if (!(user.roles || []).includes("driver"))
    throw new ApiError("You do not have permission to access driver records.", {
      status: 403,
      code: "FORBIDDEN",
    });
  return user;
}
function driverRecord(store, user) {
  return store.drivers.find((item) => item.userId === user.id) || null;
}
function driverJobList(store, driver) {
  if (!driver) return [];
  return store.dispatches
    .filter(
      (dispatch) =>
        dispatch.driverId === driver.id && dispatch.status !== "rejected",
    )
    .map((dispatch) => ({
      dispatch,
      shipment: store.shipments.find((item) => item.id === dispatch.shipmentId),
    }))
    .filter((item) => item.shipment)
    .map(({ dispatch, shipment }) =>
      Object.assign(shipment, {
        dispatchId: dispatch.id,
        dispatchStatus: dispatch.status,
        cancellationReason:
          dispatch.cancellationReason || shipment.cancellationReason || "",
        load: store.loads.find((item) => item.id === shipment.loadId) || null,
        vehicle:
          store.vehicles.find((item) => item.id === shipment.vehicleId) || null,
      }),
    );
}
function requireDriverJob(store, driver, id) {
  const key = decodeURIComponent(String(id || ""));
  const job = driverJobList(store, driver).find(
    (item) =>
      item.id === key || item.reference === key || item.trackingId === key,
  );
  if (!job)
    throw new ApiError("Job not found or not assigned to this driver.", {
      status: 404,
      code: "NOT_FOUND",
    });
  return job;
}
function driverEvent(store, job, event, label, details = {}) {
  const at = new Date().toISOString();
  const entry = {
    id: `DEV-${Date.now()}-${store.driverEvents.length + 1}`,
    shipmentId: job.id,
    event,
    label,
    details,
    at,
    simulated: true,
  };
  store.driverEvents.unshift(entry);
  job.timeline = Array.isArray(job.timeline) ? job.timeline : [];
  job.timeline.push({
    status: job.status,
    label,
    at,
    event,
    ...details,
    simulated: true,
  });
  job.lastUpdate = at;
  return entry;
}
function driverPhotoList(body) {
  if (typeof FormData === "undefined" || !(body instanceof FormData)) return [];
  return body
    .getAll("photos")
    .filter((item) => typeof File !== "undefined" && item instanceof File)
    .map((file) => ({ name: file.name, type: file.type, size: file.size }));
}
function validateDriverPhotos(photos, { required = false } = {}) {
  if (required && !photos.length)
    operationError(
      "Add at least one pickup or delivery photo.",
      422,
      "PHOTO_REQUIRED",
    );
  if (photos.length > 5)
    operationError(
      "Upload no more than five photos per submission.",
      422,
      "TOO_MANY_PHOTOS",
    );
  for (const photo of photos) {
    if (!["image/jpeg", "image/png"].includes(photo.type))
      operationError(
        "Photos must be JPG or PNG images.",
        422,
        "INVALID_PHOTO_TYPE",
      );
    if (Number(photo.size) > 5 * 1024 * 1024)
      operationError(
        "Each photo must be 5 MB or smaller.",
        413,
        "PHOTO_TOO_LARGE",
      );
  }
}
function driverRequest(method, path, params, body) {
  const user = requireDriver(),
    store = customerStore(),
    input = bodyObject(body);
  const driver = driverRecord(store, user);
  if (path === "/driver/profile" && method === "GET") {
    return ok(
      {
        id: driver?.id || null,
        fullName: driver?.fullName || user.fullName,
        email: user.email,
        phone: driver?.phone || user.phone || "",
        employeeRef: driver?.employeeRef || "",
        licenceNumber: driver?.licenceNumber || "",
        licenceExpiry: driver?.licenceExpiry || "",
        availability: driver?.availability || "unassigned",
        shiftStatus: driver?.shiftStatus || "unknown",
      },
      "Driver profile (mock)",
    );
  }
  if (path === "/driver/profile" && method === "PATCH") {
    for (const key of ["fullName", "phone"])
      if (input[key] !== undefined) {
        const value = String(input[key]).trim();
        if (key === "fullName" && value.length < 2)
          operationError("Enter your full name.");
        if (key === "phone" && !/^\+?[0-9 ()-]{7,20}$/.test(value))
          operationError("Enter a valid phone number.");
        user[key] = value;
        if (driver) driver[key] = value;
      }
    saveMockState(mockState());
    saveCustomerStore(store);
    return ok(
      { fullName: user.fullName, phone: user.phone || "" },
      "Driver profile updated (mock)",
    );
  }
  if (path === "/driver/jobs" && method === "GET") {
    const jobs = driverJobList(store, driver);
    const list =
      params.status === "history"
        ? jobs.filter((job) => ["delivered", "cancelled"].includes(job.status))
        : jobs.filter(
            (job) => !["delivered", "cancelled"].includes(job.status),
          );
    return ok(
      customerPage(list, { ...params, status: "" }),
      "Driver jobs (mock)",
    );
  }
  let match = path.match(/^\/driver\/jobs\/([^/]+)$/);
  if (match && method === "GET")
    return ok(
      requireDriverJob(store, driver, match[1]),
      "Driver job details (mock)",
    );
  match = path.match(/^\/driver\/jobs\/([^/]+)\/actions$/);
  if (match && method === "POST") {
    const job = requireDriverJob(store, driver, match[1]);
    const duplicate = store.driverActions.find(
      (item) =>
        item.actionId === String(input.actionId || "") &&
        item.driverId === driver?.id,
    );
    if (duplicate)
      return ok(duplicate.result, "Previously accepted driver action (mock)");
    if (!driver)
      throw new ApiError("Driver profile is not linked to an assigned job.", {
        status: 404,
        code: "DRIVER_PROFILE_NOT_FOUND",
      });
    const dispatch = store.dispatches.find(
      (item) => item.id === job.dispatchId,
    );
    const action = String(input.action || "");
    const photos = driverPhotoList(body);
    const now = new Date().toISOString();
    if (!input.actionId || String(input.actionId).length > 100)
      operationError("A valid action ID is required for safe retries.");
    if (action === "accept" || action === "reject") {
      if (dispatch.status !== "assigned")
        operationError(
          "This assignment is no longer awaiting your response.",
          409,
          "ASSIGNMENT_NOT_PENDING",
        );
      if (action === "accept") {
        dispatch.status = "accepted";
        dispatch.driverAcceptedAt = now;
        job.status = "accepted";
        driver.availability = "on_trip";
        driver.currentAssignment = job.reference;
        driverEvent(store, job, "accepted", "Assignment accepted by driver.");
      } else {
        const reason = String(input.reason || "").trim();
        if (reason.length < 3)
          operationError("Add a short reason for rejecting this assignment.");
        dispatch.status = "rejected";
        dispatch.driverRejectedAt = now;
        dispatch.rejectionReason = reason;
        job.status = "cancelled";
        const vehicle = store.vehicles.find(
          (item) => item.id === job.vehicleId,
        );
        if (vehicle && vehicle.currentAssignment === job.reference) {
          vehicle.currentAssignment = "—";
          vehicle.status = maintenanceRestricted(store, vehicle.id)
            ? "under_maintenance"
            : validVehicleDocuments(vehicle)
              ? "available"
              : "out_of_service";
        }
        driver.availability =
          driver.shiftStatus === "on_shift" && validDriverLicence(driver)
            ? "available"
            : "off_duty";
        driver.currentAssignment = "—";
        driverEvent(store, job, "rejected", "Assignment rejected by driver.", {
          reason,
        });
      }
    } else if (action === "pickup_arrival") {
      if (dispatch.status !== "accepted" || job.status !== "accepted")
        operationError(
          "Accept this assignment before confirming pickup arrival.",
          409,
          "INVALID_JOB_STATE",
        );
      if (job.pickupArrivalAt)
        operationError(
          "Pickup arrival has already been recorded.",
          409,
          "DUPLICATE_PICKUP_ARRIVAL",
        );
      job.pickupArrivalAt = now;
      driverEvent(store, job, action, "Arrived at pickup.");
    } else if (action === "pickup_complete") {
      if (
        dispatch.status !== "accepted" ||
        job.status !== "accepted" ||
        !job.pickupArrivalAt
      )
        operationError(
          "Confirm pickup arrival before loading the cargo.",
          409,
          "PICKUP_ARRIVAL_REQUIRED",
        );
      if (
        !["good", "damaged", "partial"].includes(
          String(input.cargoCondition || ""),
        )
      )
        operationError("Select the cargo condition.");
      validateDriverPhotos(photos, { required: true });
      job.pickup = {
        cargoCondition: String(input.cargoCondition),
        notes: String(input.notes || "").trim(),
        photos,
        confirmedAt: now,
      };
      job.status = "picked_up";
      driverEvent(
        store,
        job,
        action,
        "Cargo loaded and pickup confirmed.",
        job.pickup,
      );
    } else if (action === "start_transit") {
      if (dispatch.status !== "accepted" || job.status !== "picked_up")
        operationError(
          "Confirm pickup before starting transit.",
          409,
          "INVALID_JOB_STATE",
        );
      job.status = "in_transit";
      driverEvent(store, job, action, "Shipment in transit.");
    } else if (action === "location_update") {
      if (!["picked_up", "in_transit", "out_for_delivery"].includes(job.status))
        operationError(
          "Location updates are only available during an active trip.",
          409,
          "INVALID_JOB_STATE",
        );
      const latitude = Number(input.latitude),
        longitude = Number(input.longitude);
      if (
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90 ||
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180
      )
        operationError("A valid one-time location reading is required.");
      const location = { latitude, longitude, capturedAt: now };
      job.lastKnownLocation = location;
      driverEvent(
        store,
        job,
        action,
        "Driver shared a one-time location (simulated).",
        location,
      );
    } else if (
      action === "delay" ||
      action === "incident" ||
      action === "contact_operations"
    ) {
      if (!["picked_up", "in_transit", "out_for_delivery"].includes(job.status))
        operationError(
          "This report is only available during an active trip.",
          409,
          "INVALID_JOB_STATE",
        );
      const details = String(input.details || "").trim();
      if (details.length < 3)
        operationError("Add details before sending this report.");
      const labels = {
        delay: "Delay reported to Operations.",
        incident: "Incident reported to Operations.",
        contact_operations: "Contact request sent to Operations.",
      };
      driverEvent(store, job, action, labels[action], { details });
    } else if (action === "delivery_arrival") {
      if (job.status !== "in_transit")
        operationError(
          "Start transit before confirming delivery arrival.",
          409,
          "INVALID_JOB_STATE",
        );
      job.status = "out_for_delivery";
      job.deliveryArrivalAt = now;
      driverEvent(store, job, action, "Arrived at delivery destination.");
    } else {
      operationError("Unsupported driver action.", 422, "UNSUPPORTED_ACTION");
    }
    const result = {
      job,
      dispatchStatus: dispatch.status,
      actionId: String(input.actionId),
      simulated: true,
    };
    store.driverActions.unshift({
      actionId: String(input.actionId),
      driverId: driver.id,
      shipmentId: job.id,
      result,
      createdAt: now,
    });
    saveCustomerStore(store);
    return ok(result, `Driver action ${action} recorded (mock).`);
  }
  match = path.match(/^\/driver\/jobs\/([^/]+)\/pod$/);
  if (match && method === "POST") {
    const job = requireDriverJob(store, driver, match[1]);
    const duplicate = store.driverActions.find(
      (item) =>
        item.actionId === String(input.actionId || "") &&
        item.driverId === driver?.id,
    );
    if (duplicate)
      return ok(duplicate.result, "Previously accepted POD submission (mock)");
    if (!driver)
      throw new ApiError("Driver profile is not linked to an assigned job.", {
        status: 404,
        code: "DRIVER_PROFILE_NOT_FOUND",
      });
    if (!input.actionId || String(input.actionId).length > 100)
      operationError("A valid submission ID is required for safe retries.");
    if (job.status !== "out_for_delivery")
      operationError(
        "Confirm delivery arrival before submitting proof of delivery.",
        409,
        "INVALID_JOB_STATE",
      );
    const recipientName = String(input.recipientName || "").trim();
    const recipientPhone = String(input.recipientPhone || "").trim();
    const signature = String(input.signature || "");
    if (recipientName.length < 2) operationError("Recipient name is required.");
    if (recipientPhone && !/^\+?[0-9 ()-]{7,20}$/.test(recipientPhone))
      operationError("Enter a valid recipient phone number.");
    if (
      !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/i.test(signature) ||
      signature.length > 400000
    )
      operationError(
        "Capture the recipient's signature before submitting POD.",
      );
    const photos = driverPhotoList(body);
    validateDriverPhotos(photos, { required: true });
    if (photos.length < 1)
      operationError(
        "At least one delivery photo is required.",
        422,
        "PHOTO_REQUIRED",
      );
    const now = new Date().toISOString();
    const pod = {
      recipientName,
      recipientPhone,
      notes: String(input.notes || "").trim(),
      photos,
      signatureCaptured: true,
      submittedAt: now,
      validationStatus: "validated",
      simulated: true,
    };
    job.pod = pod;
    job.status = "delivered";
    job.deliveredAt = now;
    driverEvent(
      store,
      job,
      "pod_validated",
      "Mock API simulated POD validation.",
      { recipientName, photoCount: photos.length },
    );
    const result = {
      job,
      podValidated: true,
      status: "delivered",
      validatedAt: now,
      simulated: true,
    };
    store.driverActions.unshift({
      actionId: String(input.actionId),
      driverId: driver.id,
      shipmentId: job.id,
      result,
      createdAt: now,
    });
    const dispatch = store.dispatches.find(
      (item) => item.id === job.dispatchId,
    );
    if (dispatch) {
      dispatch.status = "completed";
      dispatch.completedAt = now;
    }
    const vehicle = store.vehicles.find((item) => item.id === job.vehicleId);
    if (vehicle && vehicle.currentAssignment === job.reference) {
      vehicle.status = maintenanceRestricted(store, vehicle.id)
        ? "under_maintenance"
        : validVehicleDocuments(vehicle)
          ? "available"
          : "out_of_service";
      vehicle.currentAssignment = "—";
    }
    driver.availability =
      driver.shiftStatus === "on_shift" && validDriverLicence(driver)
        ? "available"
        : "off_duty";
    driver.currentAssignment = "—";
    saveCustomerStore(store);
    return ok(
      result,
      "Proof of delivery validated and shipment completed by the mock API.",
    );
  }
  throw new ApiError("Driver resource not found.", {
    status: 404,
    code: "NOT_FOUND",
  });
}
const FLEET_READ_ROLES = [
  "operations",
  "dispatcher",
  "management",
  "super_admin",
];
const FUEL_READ_ROLES = [...FLEET_READ_ROLES, "finance"];
function requireFleetAccess(roles = FLEET_READ_ROLES) {
  const user = mockSessionUser(mockState());
  if (!user)
    throw new ApiError("Session expired. Please sign in again.", {
      status: 401,
      code: "SESSION_EXPIRED",
    });
  if (
    !(user.roles || []).some((role) => roles.includes(role)) &&
    !(user.roles || []).includes("super_admin")
  )
    throw new ApiError("You do not have permission to access fleet records.", {
      status: 403,
      code: "FORBIDDEN",
    });
  return user;
}
function futureDate(value) {
  const parsed = Date.parse(`${String(value || "").slice(0, 10)}T23:59:59Z`);
  return Number.isFinite(parsed) && parsed > Date.now();
}
function verifiedDocument(record, type) {
  return (record.documents || []).some(
    (document) =>
      document.type === type &&
      document.status === "verified" &&
      futureDate(document.expiryDate),
  );
}
function validVehicleDocuments(vehicle) {
  return (
    verifiedDocument(vehicle, "insurance") &&
    verifiedDocument(vehicle, "roadworthiness")
  );
}
function validDriverLicence(driver) {
  return (
    driver.licenceStatus === "valid" &&
    futureDate(driver.licenceExpiry) &&
    verifiedDocument(driver, "drivers_licence") &&
    verifiedDocument(driver, "medical_certificate")
  );
}
function maintenanceRestricted(store, vehicleId) {
  return store.maintenanceRecords.some(
    (record) =>
      record.vehicleId === vehicleId &&
      (record.status === "in_progress" ||
        (record.status === "scheduled" && !futureDate(record.dueDate))),
  );
}
function fleetRecordId(prefix, records) {
  return `${prefix}-${Date.now()}-${records.length + 1}`;
}
function requireFleetRecord(records, id, label) {
  const key = decodeURIComponent(String(id || ""));
  const record = records.find((item) => item.id === key);
  if (!record)
    throw new ApiError(`${label} not found.`, {
      status: 404,
      code: "NOT_FOUND",
    });
  return record;
}
function uniqueFleetValue(records, key, value, exceptId) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  return (
    normalized &&
    records.some(
      (record) =>
        record.id !== exceptId &&
        String(record[key] || "")
          .trim()
          .toLowerCase() === normalized,
    )
  );
}
function documentPayload(record, input, user) {
  const type = String(input.type || "").trim();
  const number = String(input.number || "").trim();
  const expiryDate = String(input.expiryDate || "").slice(0, 10);
  if (
    !type ||
    !number ||
    !expiryDate ||
    !Number.isFinite(Date.parse(expiryDate))
  )
    operationError(
      "Document type, reference number and a valid expiry date are required.",
    );
  if (input.file) validateMockUpload(input.file);
  const document = {
    id: fleetRecordId("DOC", record.documents || []),
    type,
    number,
    expiryDate,
    status: "pending",
    uploadedAt: new Date().toISOString(),
    uploadedBy: user.fullName || user.id,
  };
  if (input.file?.name)
    document.fileName = String(input.file.name).slice(0, 180);
  return document;
}
function activeMaintenance(store, vehicleId, exceptId = "") {
  return store.maintenanceRecords.some(
    (record) =>
      record.id !== exceptId &&
      record.vehicleId === vehicleId &&
      record.status === "in_progress",
  );
}
function recomputeVehicleOdometer(store, vehicle) {
  const values = store.fuelTransactions
    .filter((item) => item.vehicleId === vehicle.id)
    .map((item) => Number(item.odometerKm) || 0);
  vehicle.currentOdometerKm = Math.max(
    Number(vehicle.odometerBaselineKm) || 0,
    ...values,
  );
}
function fleetRequest(method, path, params, body) {
  const route = path.replace(/^\/fleet/, "");
  const store = customerStore(),
    input = bodyObject(body);
  let match;
  if (route === "/vehicles" && method === "GET") {
    requireFleetAccess(FUEL_READ_ROLES);
    return ok(customerPage(store.vehicles, params), "Fleet vehicles (mock)");
  }
  if (route === "/vehicles" && method === "POST") {
    const user = requireFleetAccess(["operations", "super_admin"]);
    const plate = String(input.plate || "")
        .trim()
        .toUpperCase(),
      category = String(input.category || "").trim();
    const capacityKg = positiveNumber(input.capacityKg);
    if (!plate || !category || !capacityKg)
      operationError(
        "Plate, vehicle category and a positive capacity are required.",
      );
    if (uniqueFleetValue(store.vehicles, "plate", plate))
      operationError(
        "A vehicle with this plate already exists.",
        409,
        "PLATE_TAKEN",
      );
    const startingOdometer = Number(input.currentOdometerKm) || 0;
    const vehicle = {
      id: fleetRecordId("V", store.vehicles),
      plate,
      name: String(input.name || `${category} ${plate}`).trim(),
      make: String(input.make || "").trim(),
      model: String(input.model || "").trim(),
      year: Number(input.year) || null,
      category,
      capacityKg,
      status: "out_of_service",
      location: String(input.location || "").trim(),
      fuelType: String(input.fuelType || "").trim(),
      currentOdometerKm: startingOdometer,
      odometerBaselineKm: startingOdometer,
      documents: [],
      createdBy: user.id,
      createdAt: new Date().toISOString(),
    };
    store.vehicles.unshift(vehicle);
    saveCustomerStore(store);
    return ok(
      vehicle,
      "Vehicle registered. Upload and manually verify required documents before making it available.",
    );
  }
  match = route.match(/^\/vehicles\/([^/]+)$/);
  if (match) {
    const vehicle = requireFleetRecord(store.vehicles, match[1], "Vehicle");
    if (method === "GET") {
      requireFleetAccess();
      return ok(vehicle, "Vehicle details (mock)");
    }
    if (method === "PATCH") {
      requireFleetAccess(["operations", "super_admin"]);
      if (activeAssignment(store, "vehicleId", vehicle.id))
        operationError(
          "An assigned vehicle cannot be edited until its shipment is complete.",
          409,
          "VEHICLE_ASSIGNED",
        );
      if (input.plate !== undefined) {
        const plate = String(input.plate || "")
          .trim()
          .toUpperCase();
        if (!plate) operationError("Vehicle plate is required.");
        if (uniqueFleetValue(store.vehicles, "plate", plate, vehicle.id))
          operationError(
            "A vehicle with this plate already exists.",
            409,
            "PLATE_TAKEN",
          );
        vehicle.plate = plate;
      }
      for (const field of [
        "name",
        "make",
        "model",
        "category",
        "location",
        "fuelType",
      ])
        if (input[field] !== undefined)
          vehicle[field] = String(input[field] || "").trim();
      if (input.capacityKg !== undefined) {
        const capacity = positiveNumber(input.capacityKg);
        if (!capacity) operationError("Capacity must be greater than zero.");
        vehicle.capacityKg = capacity;
      }
      if (input.year !== undefined) {
        if (String(input.year).trim() === "") vehicle.year = null;
        else {
          const year = Number(input.year);
          if (
            !Number.isInteger(year) ||
            year < 1980 ||
            year > new Date().getFullYear() + 1
          )
            operationError("Enter a valid model year.");
          vehicle.year = year;
        }
      }
      if (input.currentOdometerKm !== undefined) {
        const odometer = Number(input.currentOdometerKm),
          latest = Math.max(
            0,
            ...store.fuelTransactions
              .filter((item) => item.vehicleId === vehicle.id)
              .map((item) => Number(item.odometerKm) || 0),
          );
        if (!Number.isFinite(odometer) || odometer < latest)
          operationError(
            "Odometer cannot be lower than an existing fuel record.",
            409,
            "ODOMETER_REGRESSION",
          );
        vehicle.currentOdometerKm = odometer;
        vehicle.odometerBaselineKm = Math.max(
          Number(vehicle.odometerBaselineKm) || 0,
          odometer,
        );
      }
      if (input.status !== undefined) {
        if (
          !["available", "under_maintenance", "out_of_service"].includes(
            input.status,
          )
        )
          operationError("Unsupported vehicle status.");
        if (
          input.status === "available" &&
          (!validVehicleDocuments(vehicle) ||
            maintenanceRestricted(store, vehicle.id))
        )
          operationError(
            "A vehicle requires current verified insurance and roadworthiness documents and no active maintenance before it can be available.",
            409,
            "VEHICLE_NOT_ELIGIBLE",
          );
        vehicle.status = input.status;
      }
      vehicle.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
      return ok(vehicle, "Vehicle updated (mock)");
    }
    if (method === "DELETE") {
      requireFleetAccess(["operations", "super_admin"]);
      if (
        store.dispatches.some((item) => item.vehicleId === vehicle.id) ||
        store.fuelTransactions.some((item) => item.vehicleId === vehicle.id) ||
        store.maintenanceRecords.some((item) => item.vehicleId === vehicle.id)
      )
        operationError(
          "Vehicles with assignment, maintenance or fuel history cannot be deleted.",
          409,
          "VEHICLE_HAS_HISTORY",
        );
      store.vehicles = store.vehicles.filter((item) => item.id !== vehicle.id);
      saveCustomerStore(store);
      return ok({ id: vehicle.id }, "Vehicle deleted (mock)");
    }
  }
  match = route.match(/^\/vehicles\/([^/]+)\/documents$/);
  if (match) {
    const vehicle = requireFleetRecord(store.vehicles, match[1], "Vehicle");
    if (method === "GET") {
      requireFleetAccess();
      return ok(vehicle.documents || [], "Vehicle documents (mock)");
    }
    if (method === "POST") {
      const user = requireFleetAccess(["operations", "super_admin"]);
      const doc = documentPayload(vehicle, input, user);
      if (
        ![
          "registration",
          "insurance",
          "roadworthiness",
          "operating_permit",
        ].includes(doc.type)
      )
        operationError("Choose a supported vehicle document type.");
      vehicle.documents = vehicle.documents || [];
      vehicle.documents.unshift(doc);
      saveCustomerStore(store);
      return ok(doc, "Document metadata saved for manual review (mock)");
    }
  }
  match = route.match(/^\/vehicles\/([^/]+)\/documents\/([^/]+)(?:\/verify)?$/);
  if (match) {
    const vehicle = requireFleetRecord(store.vehicles, match[1], "Vehicle");
    const doc = requireFleetRecord(
      vehicle.documents || [],
      match[2],
      "Document",
    );
    if (method === "POST" && route.endsWith("/verify")) {
      const user = requireFleetAccess(["operations", "super_admin"]);
      if (doc.status !== "pending")
        operationError(
          "Only pending documents can be reviewed.",
          409,
          "DOCUMENT_NOT_PENDING",
        );
      if (!["verified", "rejected"].includes(input.status))
        operationError("Choose verified or rejected.");
      if (input.status === "verified" && !futureDate(doc.expiryDate))
        operationError(
          "Expired documents cannot be verified.",
          409,
          "DOCUMENT_EXPIRED",
        );
      Object.assign(doc, {
        status: input.status,
        reviewedAt: new Date().toISOString(),
        reviewedBy: user.fullName || user.id,
      });
      saveCustomerStore(store);
      return ok(doc, "Document review saved manually (mock)");
    }
    if (method === "DELETE") {
      requireFleetAccess(["operations", "super_admin"]);
      if (doc.status === "verified")
        operationError(
          "Verified compliance records cannot be deleted; upload a replacement instead.",
          409,
          "DOCUMENT_AUDIT_PROTECTED",
        );
      vehicle.documents = vehicle.documents.filter(
        (item) => item.id !== doc.id,
      );
      saveCustomerStore(store);
      return ok({ id: doc.id }, "Pending document removed (mock)");
    }
  }
  if (route === "/drivers" && method === "GET") {
    requireFleetAccess();
    const drivers = params.status
      ? store.drivers.filter((item) => item.availability === params.status)
      : store.drivers;
    return ok(
      customerPage(drivers, { ...params, status: "" }),
      "Drivers (mock)",
    );
  }
  if (route === "/drivers" && method === "POST") {
    const user = requireFleetAccess(["operations", "super_admin"]);
    const fullName = String(input.fullName || "").trim(),
      employeeRef = String(input.employeeRef || "").trim(),
      licenceNumber = String(input.licenceNumber || "").trim();
    if (
      !fullName ||
      !employeeRef ||
      !licenceNumber ||
      !futureDate(input.licenceExpiry)
    )
      operationError(
        "Name, unique employee reference, licence number and a future licence expiry are required.",
      );
    if (uniqueFleetValue(store.drivers, "employeeRef", employeeRef))
      operationError(
        "A driver with this employee reference already exists.",
        409,
        "EMPLOYEE_REF_TAKEN",
      );
    const driver = {
      id: fleetRecordId("D", store.drivers),
      fullName,
      employeeRef,
      phone: String(input.phone || "").trim(),
      licenceNumber,
      licenceExpiry: String(input.licenceExpiry).slice(0, 10),
      licenceStatus: "pending",
      availability: "off_duty",
      shiftStatus: "off_shift",
      shifts: [],
      documents: [],
      currentAssignment: "—",
      createdBy: user.id,
      createdAt: new Date().toISOString(),
    };
    store.drivers.unshift(driver);
    saveCustomerStore(store);
    return ok(
      driver,
      "Driver registered. Add and manually verify the licence before assigning work.",
    );
  }
  match = route.match(/^\/drivers\/([^/]+)$/);
  if (match) {
    const driver = requireFleetRecord(store.drivers, match[1], "Driver");
    if (method === "GET") {
      requireFleetAccess();
      return ok(driver, "Driver details (mock)");
    }
    if (method === "PATCH") {
      const user = requireFleetAccess(["operations", "super_admin"]);
      if (activeAssignment(store, "driverId", driver.id))
        operationError(
          "An assigned driver cannot be edited until the shipment is complete.",
          409,
          "DRIVER_ASSIGNED",
        );
      if (input.employeeRef !== undefined) {
        const employeeRef = String(input.employeeRef || "").trim();
        if (!employeeRef) operationError("Employee reference is required.");
        if (
          uniqueFleetValue(store.drivers, "employeeRef", employeeRef, driver.id)
        )
          operationError(
            "A driver with this employee reference already exists.",
            409,
            "EMPLOYEE_REF_TAKEN",
          );
        driver.employeeRef = employeeRef;
      }
      for (const field of ["fullName", "phone", "licenceNumber"])
        if (input[field] !== undefined)
          driver[field] = String(input[field] || "").trim();
      if (input.licenceExpiry !== undefined) {
        const expiry = String(input.licenceExpiry).slice(0, 10);
        if (!futureDate(expiry))
          operationError("Licence expiry must be a future date.");
        if (expiry !== driver.licenceExpiry) {
          driver.licenceExpiry = expiry;
          driver.licenceStatus = "pending";
          for (const doc of driver.documents || [])
            if (doc.type === "drivers_licence") doc.status = "pending";
        }
      }
      if (input.shiftStatus !== undefined) {
        if (!["on_shift", "off_shift", "on_break"].includes(input.shiftStatus))
          operationError("Unsupported shift status.");
        if (driver.shiftStatus !== input.shiftStatus) {
          driver.shifts = driver.shifts || [];
          driver.shifts.unshift({
            id: fleetRecordId("SHIFT", driver.shifts),
            status: input.shiftStatus,
            at: new Date().toISOString(),
            updatedBy: user.fullName || user.id,
          });
        }
        driver.shiftStatus = input.shiftStatus;
        if (input.shiftStatus === "off_shift") driver.availability = "off_duty";
        else if (input.shiftStatus === "on_shift" && validDriverLicence(driver))
          driver.availability = "available";
      }
      if (input.availability !== undefined) {
        if (!["available", "off_duty"].includes(input.availability))
          operationError(
            "Availability can only be set to available or off duty.",
          );
        if (
          input.availability === "available" &&
          (!validDriverLicence(driver) || driver.shiftStatus !== "on_shift")
        )
          operationError(
            "A driver must have a current verified licence and be on shift before becoming available.",
            409,
            "DRIVER_NOT_ELIGIBLE",
          );
        driver.availability = input.availability;
      }
      driver.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
      return ok(driver, "Driver updated (mock)");
    }
    if (method === "DELETE") {
      requireFleetAccess(["operations", "super_admin"]);
      if (store.dispatches.some((item) => item.driverId === driver.id))
        operationError(
          "Drivers with assignment history cannot be deleted.",
          409,
          "DRIVER_HAS_HISTORY",
        );
      store.drivers = store.drivers.filter((item) => item.id !== driver.id);
      saveCustomerStore(store);
      return ok({ id: driver.id }, "Driver deleted (mock)");
    }
  }
  match = route.match(/^\/drivers\/([^/]+)\/documents$/);
  if (match) {
    const driver = requireFleetRecord(store.drivers, match[1], "Driver");
    if (method === "GET") {
      requireFleetAccess();
      return ok(driver.documents || [], "Driver documents (mock)");
    }
    if (method === "POST") {
      const user = requireFleetAccess(["operations", "super_admin"]);
      const doc = documentPayload(driver, input, user);
      if (
        ![
          "drivers_licence",
          "medical_certificate",
          "identity_document",
          "training_certificate",
        ].includes(doc.type)
      )
        operationError("Choose a supported driver document type.");
      if (doc.type === "drivers_licence" && doc.number !== driver.licenceNumber)
        operationError(
          "Licence document number must match the driver's registered licence.",
        );
      driver.documents = driver.documents || [];
      driver.documents.unshift(doc);
      saveCustomerStore(store);
      return ok(doc, "Document metadata saved for manual review (mock)");
    }
  }
  match = route.match(/^\/drivers\/([^/]+)\/documents\/([^/]+)(?:\/verify)?$/);
  if (match) {
    const driver = requireFleetRecord(store.drivers, match[1], "Driver");
    const doc = requireFleetRecord(
      driver.documents || [],
      match[2],
      "Document",
    );
    if (method === "POST" && route.endsWith("/verify")) {
      const user = requireFleetAccess(["operations", "super_admin"]);
      if (doc.status !== "pending")
        operationError(
          "Only pending documents can be reviewed.",
          409,
          "DOCUMENT_NOT_PENDING",
        );
      if (!["verified", "rejected"].includes(input.status))
        operationError("Choose verified or rejected.");
      if (input.status === "verified" && !futureDate(doc.expiryDate))
        operationError(
          "Expired documents cannot be verified.",
          409,
          "DOCUMENT_EXPIRED",
        );
      Object.assign(doc, {
        status: input.status,
        reviewedAt: new Date().toISOString(),
        reviewedBy: user.fullName || user.id,
      });
      if (doc.type === "drivers_licence")
        driver.licenceStatus =
          input.status === "verified" ? "valid" : "invalid";
      saveCustomerStore(store);
      return ok(doc, "Document review saved manually (mock)");
    }
    if (method === "DELETE") {
      requireFleetAccess(["operations", "super_admin"]);
      if (doc.status === "verified")
        operationError(
          "Verified compliance records cannot be deleted; upload a replacement instead.",
          409,
          "DOCUMENT_AUDIT_PROTECTED",
        );
      driver.documents = driver.documents.filter((item) => item.id !== doc.id);
      saveCustomerStore(store);
      return ok({ id: doc.id }, "Pending document removed (mock)");
    }
  }
  if (route === "/maintenance" && method === "GET") {
    requireFleetAccess();
    return ok(
      customerPage(store.maintenanceRecords, params),
      "Maintenance history (mock)",
    );
  }
  if (route === "/maintenance" && method === "POST") {
    const user = requireFleetAccess(["operations", "super_admin"]);
    const vehicle = requireFleetRecord(
      store.vehicles,
      input.vehicleId,
      "Vehicle",
    );
    const title = String(input.title || "").trim(),
      type = String(input.type || "").trim(),
      dueDate = String(input.dueDate || "").slice(0, 10);
    if (
      !title ||
      !["scheduled_service", "repair", "inspection"].includes(type) ||
      !Number.isFinite(Date.parse(dueDate))
    )
      operationError(
        "Vehicle, supported maintenance type, title and due date are required.",
      );
    const status = input.status || "scheduled";
    if (!["scheduled", "in_progress", "completed"].includes(status))
      operationError("Unsupported maintenance status.");
    if (
      status === "in_progress" &&
      activeAssignment(store, "vehicleId", vehicle.id)
    )
      operationError(
        "An assigned vehicle cannot enter maintenance until its shipment is complete.",
        409,
        "VEHICLE_ASSIGNED",
      );
    const record = {
      id: fleetRecordId("MNT", store.maintenanceRecords),
      vehicleId: vehicle.id,
      type,
      title,
      dueDate,
      status,
      vendor: String(input.vendor || "").trim(),
      notes: String(input.notes || "").trim(),
      cost: Number(input.cost) || 0,
      currency: String(input.currency || "NGN"),
      odometerKm: Number(input.odometerKm) || vehicle.currentOdometerKm || 0,
      createdBy: user.fullName || user.id,
      createdAt: new Date().toISOString(),
    };
    if (status === "in_progress") {
      record.startedAt = new Date().toISOString();
      record.previousVehicleStatus = vehicle.status;
      vehicle.status = "under_maintenance";
    }
    if (status === "completed") {
      record.completedAt = new Date().toISOString();
      record.downtimeStart = String(input.downtimeStart || "");
      record.downtimeEnd = String(input.downtimeEnd || record.completedAt);
    }
    store.maintenanceRecords.unshift(record);
    saveCustomerStore(store);
    return ok(record, "Maintenance record created (mock)");
  }
  match = route.match(/^\/maintenance\/([^/]+)$/);
  if (match) {
    const record = requireFleetRecord(
      store.maintenanceRecords,
      match[1],
      "Maintenance record",
    );
    if (method === "PATCH") {
      const user = requireFleetAccess(["operations", "super_admin"]);
      if (input.status !== undefined) {
        if (
          !["scheduled", "in_progress", "completed", "cancelled"].includes(
            input.status,
          )
        )
          operationError("Unsupported maintenance status.");
        if (
          ["completed", "cancelled"].includes(record.status) &&
          input.status !== record.status
        )
          operationError(
            "Completed or cancelled maintenance records cannot be reopened.",
            409,
            "MAINTENANCE_CLOSED",
          );
        const vehicle = requireFleetRecord(
          store.vehicles,
          record.vehicleId,
          "Vehicle",
        );
        if (input.status === "in_progress" && record.status === "scheduled") {
          if (activeAssignment(store, "vehicleId", vehicle.id))
            operationError(
              "An assigned vehicle cannot enter maintenance until its shipment is complete.",
              409,
              "VEHICLE_ASSIGNED",
            );
          record.previousVehicleStatus = vehicle.status;
          record.startedAt = new Date().toISOString();
          vehicle.status = "under_maintenance";
        }
        if (input.status === "completed" && record.status === "in_progress") {
          record.completedAt = new Date().toISOString();
          record.downtimeEnd = String(input.downtimeEnd || record.completedAt);
          if (
            vehicle.status === "under_maintenance" &&
            !activeMaintenance(store, vehicle.id, record.id)
          ) {
            vehicle.status =
              record.previousVehicleStatus === "available" &&
              validVehicleDocuments(vehicle)
                ? "available"
                : record.previousVehicleStatus === "out_of_service"
                  ? "out_of_service"
                  : "under_maintenance";
          }
        }
        if (input.status === "cancelled" && record.status === "scheduled")
          record.cancelledAt = new Date().toISOString();
        record.status = input.status;
      }
      for (const field of [
        "title",
        "vendor",
        "notes",
        "dueDate",
        "downtimeStart",
        "downtimeEnd",
      ])
        if (input[field] !== undefined)
          record[field] = String(input[field]).trim();
      if (input.cost !== undefined) {
        const cost = Number(input.cost);
        if (!Number.isFinite(cost) || cost < 0)
          operationError("Maintenance cost cannot be negative.");
        record.cost = cost;
      }
      if (input.odometerKm !== undefined) {
        const odometer = Number(input.odometerKm);
        if (!Number.isFinite(odometer) || odometer < 0)
          operationError("Enter a valid maintenance odometer.");
        record.odometerKm = odometer;
      }
      record.updatedBy = user.fullName || user.id;
      record.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
      return ok(record, "Maintenance record updated (mock)");
    }
    if (method === "DELETE") {
      requireFleetAccess(["operations", "super_admin"]);
      if (!["scheduled", "cancelled"].includes(record.status))
        operationError(
          "Started or completed maintenance history cannot be deleted.",
          409,
          "MAINTENANCE_HISTORY_PROTECTED",
        );
      store.maintenanceRecords = store.maintenanceRecords.filter(
        (item) => item.id !== record.id,
      );
      saveCustomerStore(store);
      return ok({ id: record.id }, "Maintenance record deleted (mock)");
    }
    if (method === "GET") {
      requireFleetAccess();
      return ok(record, "Maintenance record (mock)");
    }
  }
  if (route === "/fuel" && method === "GET") {
    requireFleetAccess(FUEL_READ_ROLES);
    return ok(
      customerPage(store.fuelTransactions, params),
      "Fuel transactions (mock)",
    );
  }
  if (route === "/fuel" && method === "POST") {
    requireFleetAccess(["operations", "finance", "super_admin"]);
    const vehicle = requireFleetRecord(
      store.vehicles,
      input.vehicleId,
      "Vehicle",
    );
    const volumeLitres = positiveNumber(input.volumeLitres),
      cost = positiveNumber(input.cost),
      odometerKm = Number(input.odometerKm);
    const transactionDate = String(input.transactionDate || "");
    if (
      !volumeLitres ||
      !cost ||
      !Number.isFinite(odometerKm) ||
      odometerKm <= 0 ||
      !Number.isFinite(Date.parse(transactionDate))
    )
      operationError(
        "Vehicle, purchase date, positive litres/cost and a valid odometer are required.",
      );
    const highest = Math.max(
      Number(vehicle.currentOdometerKm) || 0,
      ...store.fuelTransactions
        .filter((item) => item.vehicleId === vehicle.id)
        .map((item) => Number(item.odometerKm) || 0),
    );
    if (odometerKm < highest)
      operationError(
        "Odometer must not be lower than the vehicle's latest recorded odometer.",
        409,
        "ODOMETER_REGRESSION",
      );
    const record = {
      id: fleetRecordId("FUEL", store.fuelTransactions),
      vehicleId: vehicle.id,
      transactionDate: new Date(transactionDate).toISOString(),
      odometerKm,
      volumeLitres,
      cost,
      currency: String(input.currency || "NGN"),
      station: String(input.station || "").trim(),
      receiptReference: String(input.receiptReference || "").trim(),
      fullTank: input.fullTank === true || input.fullTank === "true",
      createdBy:
        requireFleetAccess(["operations", "finance", "super_admin"]).fullName ||
        "Finance",
      createdAt: new Date().toISOString(),
    };
    store.fuelTransactions.unshift(record);
    vehicle.currentOdometerKm = odometerKm;
    saveCustomerStore(store);
    return ok(record, "Fuel transaction recorded (mock)");
  }
  match = route.match(/^\/fuel\/([^/]+)$/);
  if (match) {
    const record = requireFleetRecord(
      store.fuelTransactions,
      match[1],
      "Fuel transaction",
    );
    if (method === "PATCH") {
      requireFleetAccess(["operations", "finance", "super_admin"]);
      const vehicle = requireFleetRecord(
        store.vehicles,
        record.vehicleId,
        "Vehicle",
      );
      const nextOdometer =
        input.odometerKm === undefined
          ? record.odometerKm
          : Number(input.odometerKm);
      const others = store.fuelTransactions.filter(
        (item) => item.vehicleId === record.vehicleId && item.id !== record.id,
      );
      const highestOther = Math.max(
        0,
        ...others.map((item) => Number(item.odometerKm) || 0),
      );
      if (!Number.isFinite(nextOdometer) || nextOdometer < 0)
        operationError("Enter a valid odometer.");
      if (
        nextOdometer <
        Math.max(
          0,
          ...others
            .map((item) => Number(item.odometerKm) || 0)
            .filter((value) => value <= record.odometerKm),
        )
      )
        operationError(
          "Odometer cannot be lower than the previous reading.",
          409,
          "ODOMETER_REGRESSION",
        );
      if (nextOdometer < highestOther && nextOdometer !== record.odometerKm)
        operationError(
          "Odometer cannot be moved behind a later recorded transaction.",
          409,
          "ODOMETER_REGRESSION",
        );
      if (input.volumeLitres !== undefined) {
        const litres = positiveNumber(input.volumeLitres);
        if (!litres) operationError("Fuel volume must be positive.");
        record.volumeLitres = litres;
      }
      if (input.cost !== undefined) {
        const amount = positiveNumber(input.cost);
        if (!amount) operationError("Fuel cost must be positive.");
        record.cost = amount;
      }
      if (input.odometerKm !== undefined) record.odometerKm = nextOdometer;
      for (const field of ["station", "receiptReference", "currency"])
        if (input[field] !== undefined)
          record[field] = String(input[field]).trim();
      if (input.transactionDate !== undefined) {
        if (!Number.isFinite(Date.parse(input.transactionDate)))
          operationError("Enter a valid transaction date.");
        record.transactionDate = new Date(input.transactionDate).toISOString();
      }
      if (input.fullTank !== undefined)
        record.fullTank = input.fullTank === true || input.fullTank === "true";
      record.updatedAt = new Date().toISOString();
      recomputeVehicleOdometer(store, vehicle);
      saveCustomerStore(store);
      return ok(record, "Fuel transaction updated (mock)");
    }
    if (method === "DELETE") {
      requireFleetAccess(["operations", "finance", "super_admin"]);
      const vehicle = requireFleetRecord(
        store.vehicles,
        record.vehicleId,
        "Vehicle",
      );
      store.fuelTransactions = store.fuelTransactions.filter(
        (item) => item.id !== record.id,
      );
      recomputeVehicleOdometer(store, vehicle);
      saveCustomerStore(store);
      return ok({ id: record.id }, "Fuel transaction deleted (mock)");
    }
  }
  if (route === "/reports" && method === "GET") {
    requireFleetAccess(FUEL_READ_ROLES);
    const fuel = store.fuelTransactions,
      maintenance = store.maintenanceRecords;
    return ok(
      {
        vehicles: {
          total: store.vehicles.length,
          available: store.vehicles.filter(
            (item) => item.status === "available",
          ).length,
          maintenance: store.vehicles.filter(
            (item) => item.status === "under_maintenance",
          ).length,
        },
        drivers: {
          total: store.drivers.length,
          available: store.drivers.filter(
            (item) => item.availability === "available",
          ).length,
        },
        fuel: {
          transactions: fuel.length,
          litres: fuel.reduce(
            (sum, item) => sum + (Number(item.volumeLitres) || 0),
            0,
          ),
          cost: fuel.reduce((sum, item) => sum + (Number(item.cost) || 0), 0),
        },
        maintenance: {
          records: maintenance.length,
          cost: maintenance.reduce(
            (sum, item) => sum + (Number(item.cost) || 0),
            0,
          ),
          active: maintenance.filter((item) => item.status === "in_progress")
            .length,
        },
      },
      "Fleet performance totals (mock)",
    );
  }
  throw new ApiError("Fleet endpoint not found.", {
    status: 404,
    code: "NOT_FOUND",
  });
}
function requireOperationLoad(store, id) {
  const load = operationLoad(store, id);
  if (!load)
    throw new ApiError("Load not found.", { status: 404, code: "NOT_FOUND" });
  return load;
}
function allowedDispatchLoads(store) {
  return store.loads.filter(
    (load) =>
      load.status === "booked" &&
      store.quotations.some(
        (quote) =>
          quote.loadId === load.id &&
          quote.status === "accepted" &&
          quote.termsLocked,
      ) &&
      !store.shipments.some(
        (shipment) =>
          shipment.loadId === load.id && shipment.status !== "cancelled",
      ) &&
      !activeAssignment(store, "loadId", load.id),
  );
}
async function operationsRequest(method, path, params, body) {
  const route = path.replace(/^\/operations/, "");
  const store = customerStore();
  const input = bodyObject(body);
  if (route === "/loads" && method === "GET") {
    requireOperations([
      "operations",
      "broker",
      "dispatcher",
      "customer_support",
      "super_admin",
    ]);
    return ok(customerPage(store.loads, params), "Operations loads (mock)");
  }
  let match = route.match(/^\/loads\/([^/]+)$/);
  if (match && method === "GET") {
    requireOperations([
      "operations",
      "broker",
      "dispatcher",
      "customer_support",
      "super_admin",
    ]);
    return ok(requireOperationLoad(store, match[1]), "Operations load (mock)");
  }
  match = route.match(/^\/loads\/([^/]+)\/review$/);
  if (match && method === "POST") {
    requireOperations(["operations", "broker", "super_admin"]);
    const load = requireOperationLoad(store, match[1]);
    if (load.status !== "submitted")
      operationError(
        "Only submitted loads can be moved into review.",
        409,
        "LOAD_NOT_REVIEWABLE",
      );
    load.status = "under_review";
    load.updatedAt = new Date().toISOString();
    saveCustomerStore(store);
    return ok(load, "Load moved to review (mock)");
  }
  match = route.match(/^\/loads\/([^/]+)\/confirm-booking$/);
  if (match && method === "POST") {
    requireOperations(["operations", "broker", "super_admin"]);
    const load = requireOperationLoad(store, match[1]);
    if (
      !store.quotations.some(
        (item) =>
          item.loadId === load.id &&
          item.status === "accepted" &&
          item.termsLocked,
      )
    )
      operationError(
        "Booking requires a customer-accepted quotation with locked terms.",
        409,
        "ACCEPTED_QUOTATION_REQUIRED",
      );
    if (load.status !== "booked") {
      load.status = "booked";
      load.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
    }
    return ok(load, "Booking confirmed (mock)");
  }
  match = route.match(/^\/loads\/([^/]+)\/(notes|handoffs|messages)$/);
  if (match) {
    const user = requireOperations([
      "operations",
      "broker",
      "dispatcher",
      "customer_support",
      "super_admin",
    ]);
    const load = requireOperationLoad(store, match[1]);
    const [, , section] = match;
    if (section === "notes") {
      if (method === "GET")
        return ok(
          customerPage(
            store.internalNotes.filter((item) => item.loadId === load.id),
            params,
          ),
          "Internal notes (mock)",
        );
      if (method === "POST") {
        const text = String(input.body || input.note || "").trim();
        if (!text) operationError("Enter an internal note.");
        const note = {
          id: `NOTE-${Date.now()}`,
          loadId: load.id,
          loadReference: load.reference,
          authorId: user.id,
          authorName: user.fullName || "Operations",
          body: text,
          createdAt: new Date().toISOString(),
        };
        store.internalNotes.push(note);
        saveCustomerStore(store);
        return ok(note, "Internal note saved (mock)");
      }
    }
    if (section === "handoffs") {
      if (method === "GET")
        return ok(
          customerPage(
            store.taskHandoffs.filter((item) => item.loadId === load.id),
            params,
          ),
          "Task handoffs (mock)",
        );
      if (method === "POST") {
        const title = String(input.title || "").trim(),
          description = String(input.description || "").trim();
        if (!title || !description)
          operationError("A task title and handoff details are required.");
        const task = {
          id: `TASK-${Date.now()}`,
          loadId: load.id,
          loadReference: load.reference,
          title,
          description,
          assignedTo: String(input.assignedTo || "").trim(),
          status: "open",
          createdBy: user.fullName || "Operations",
          createdAt: new Date().toISOString(),
        };
        store.taskHandoffs.push(task);
        saveCustomerStore(store);
        return ok(task, "Task handoff created (mock)");
      }
    }
    if (section === "messages") {
      const conversation = operationConversation(store, load);
      if (method === "GET")
        return ok(
          customerPage(
            store.messages.filter(
              (item) =>
                item.conversationId === conversation.id &&
                item.senderType !== "internal",
            ),
            params,
          ),
          "Customer-visible messages (mock)",
        );
      if (method === "POST") {
        const text = String(input.body || "").trim();
        if (!text) operationError("Enter a message.");
        const message = addOperationsMessage(store, load, user, text);
        saveCustomerStore(store);
        return ok(message, "Customer message saved (mock)");
      }
    }
  }
  if (route === "/quotations" && method === "GET") {
    requireOperations(["operations", "broker", "super_admin"]);
    return ok(
      customerPage(store.quotations, params),
      "Operations quotations (mock)",
    );
  }
  if (route === "/quotations" && method === "POST") {
    requireOperations(["operations", "broker", "super_admin"]);
    const load = requireOperationLoad(store, input.loadId);
    if (!["submitted", "under_review", "negotiating"].includes(load.status))
      operationError(
        "Quotations can only be prepared for an open load.",
        409,
        "LOAD_NOT_QUOTABLE",
      );
    const amount = positiveNumber(input.amount),
      etaDays = positiveNumber(input.etaDays);
    if (!amount || !etaDays || !Number.isInteger(etaDays))
      operationError("Enter a valid positive price and whole-number ETA.");
    if (String(input.currency || "") !== String(load.currency || "NGN"))
      operationError("Quotation currency must match the load currency.");
    const expiry = String(input.expiry || "");
    if (
      !expiry ||
      !Number.isFinite(Date.parse(expiry)) ||
      Date.parse(expiry) <= Date.now()
    )
      operationError("Choose a quotation expiry date in the future.");
    const vehicleType = String(
      input.vehicleType || load.vehicleType || "",
    ).trim();
    if (!vehicleType) operationError("A vehicle requirement is required.");
    const quote = {
      id: `Q-${Date.now()}`,
      loadId: load.id,
      customerId: load.customerId,
      organizationId: load.organizationId,
      loadReference: load.reference,
      amount,
      currency: load.currency || "NGN",
      vehicleType,
      etaDays,
      expiry,
      status: "draft",
      revisions: [],
      createdAt: new Date().toISOString(),
    };
    store.quotations.unshift(quote);
    saveCustomerStore(store);
    return ok(quote, "Quotation draft created (mock)");
  }
  match = route.match(/^\/quotations\/([^/]+)$/);
  if (match && method === "PATCH") {
    requireOperations(["operations", "broker", "super_admin"]);
    const quote = store.quotations.find(
      (item) => item.id === decodeURIComponent(match[1]),
    );
    if (!quote)
      throw new ApiError("Quotation not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (quote.status !== "draft")
      operationError(
        "Only draft quotations can be edited.",
        409,
        "QUOTE_NOT_EDITABLE",
      );
    const load = requireOperationLoad(store, quote.loadId);
    if (input.amount !== undefined) {
      const amount = positiveNumber(input.amount);
      if (!amount) operationError("Enter a valid positive price.");
      quote.amount = amount;
    }
    if (input.etaDays !== undefined) {
      const eta = positiveNumber(input.etaDays);
      if (!eta || !Number.isInteger(eta))
        operationError("Enter a valid whole-number ETA.");
      quote.etaDays = eta;
    }
    if (input.vehicleType !== undefined)
      quote.vehicleType = String(input.vehicleType).trim() || load.vehicleType;
    if (input.expiry !== undefined) {
      if (
        !Number.isFinite(Date.parse(input.expiry)) ||
        Date.parse(input.expiry) <= Date.now()
      )
        operationError("Choose a quotation expiry date in the future.");
      quote.expiry = String(input.expiry);
    }
    saveCustomerStore(store);
    return ok(quote, "Quotation draft updated (mock)");
  }
  match = route.match(/^\/quotations\/([^/]+)\/actions$/);
  if (match && method === "POST") {
    const user = requireOperations(["operations", "broker", "super_admin"]);
    const quote = store.quotations.find(
      (item) => item.id === decodeURIComponent(match[1]),
    );
    if (!quote)
      throw new ApiError("Quotation not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    const load = requireOperationLoad(store, quote.loadId);
    const action = String(input.action || "");
    if (action === "submit") {
      if (quote.status !== "draft")
        operationError(
          "Only a draft quotation can be submitted.",
          409,
          "QUOTE_NOT_SUBMITTABLE",
        );
      quote.status = "pending";
      quote.revisions = quote.revisions || [];
      quote.revisions.push({
        action: "submitted",
        amount: quote.amount,
        at: new Date().toISOString(),
      });
      if (load.status === "submitted" || load.status === "under_review")
        load.status = "negotiating";
      addOperationsMessage(
        store,
        load,
        user,
        `A quotation is ready for your review: ${quote.id}.`,
        quote.id,
      );
    } else if (action === "counter") {
      if (quote.status !== "countered")
        operationError(
          "A counter-offer can only be sent after a customer counter-offer.",
          409,
          "QUOTE_NOT_COUNTERED",
        );
      if (quote.expiry && Date.parse(quote.expiry) <= Date.now())
        operationError(
          "This quotation has expired and cannot be countered.",
          409,
          "QUOTE_EXPIRED",
        );
      const amount = positiveNumber(input.amount);
      if (!amount) operationError("Enter a valid positive counter-offer.");
      quote.amount = amount;
      quote.status = "pending";
      quote.revisions = quote.revisions || [];
      quote.revisions.push({
        action: "operations_counter",
        amount,
        at: new Date().toISOString(),
      });
      addOperationsMessage(
        store,
        load,
        user,
        `Operations sent a counter-offer for ${quote.id}.`,
        quote.id,
      );
    } else operationError("Unsupported quotation action.");
    saveCustomerStore(store);
    return ok(quote, "Quotation updated (mock)");
  }
  if (route === "/dispatch-queue" && method === "GET") {
    requireOperations(["operations", "dispatcher", "broker", "super_admin"]);
    const queue = allowedDispatchLoads(store).map((load) => {
      const quote = store.quotations.find(
        (item) =>
          item.loadId === load.id &&
          item.status === "accepted" &&
          item.termsLocked,
      );
      return {
        ...load,
        dispatchVehicleType: quote?.vehicleType || load.vehicleType,
      };
    });
    return ok(customerPage(queue, params), "Dispatch queue (mock)");
  }
  if (route === "/dispatches" && method === "GET") {
    requireOperations([
      "operations",
      "dispatcher",
      "broker",
      "management",
      "super_admin",
    ]);
    return ok(
      customerPage(store.dispatches, params),
      "Dispatch assignments (mock)",
    );
  }
  if (route === "/dispatches" && method === "POST") {
    const user = requireOperations(["operations", "dispatcher", "super_admin"]);
    const load = requireOperationLoad(store, input.loadId);
    const vehicle = store.vehicles.find((item) => item.id === input.vehicleId);
    const driver = store.drivers.find((item) => item.id === input.driverId);
    const acceptedQuote = store.quotations.find(
      (item) =>
        item.loadId === load.id &&
        item.status === "accepted" &&
        item.termsLocked,
    );
    if (load.status !== "booked" || !acceptedQuote)
      operationError(
        "Dispatch requires a booked load with an accepted, locked quotation.",
        409,
        "LOAD_NOT_DISPATCHABLE",
      );
    if (
      store.shipments.some((item) => item.loadId === load.id) ||
      activeAssignment(store, "loadId", load.id)
    )
      operationError(
        "This load already has an active shipment or dispatch.",
        409,
        "DUPLICATE_ASSIGNMENT",
      );
    if (!vehicle)
      throw new ApiError("Vehicle not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (!driver)
      throw new ApiError("Driver not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (
      vehicle.status !== "available" ||
      activeAssignment(store, "vehicleId", vehicle.id)
    )
      operationError(
        "The selected vehicle is not available.",
        409,
        "VEHICLE_UNAVAILABLE",
      );
    if (!validVehicleDocuments(vehicle))
      operationError(
        "The selected vehicle needs current, verified insurance and roadworthiness documents.",
        409,
        "VEHICLE_DOCUMENTS_REQUIRED",
      );
    if (maintenanceRestricted(store, vehicle.id))
      operationError(
        "The selected vehicle is restricted by a due or active maintenance record.",
        409,
        "VEHICLE_MAINTENANCE_RESTRICTED",
      );
    if (Number(vehicle.capacityKg) < Number(load.weightKg))
      operationError(
        "The selected vehicle does not have enough capacity.",
        409,
        "VEHICLE_CAPACITY_EXCEEDED",
      );
    const requiredVehicleType = acceptedQuote.vehicleType || load.vehicleType;
    if (!vehicleTypeMatches(vehicle.category, requiredVehicleType))
      operationError(
        "The selected vehicle does not meet the accepted quotation requirement.",
        409,
        "VEHICLE_TYPE_MISMATCH",
      );
    if (
      driver.availability !== "available" ||
      !validDriverLicence(driver) ||
      driver.shiftStatus === "off_shift" ||
      driver.shiftStatus === "on_break" ||
      activeAssignment(store, "driverId", driver.id)
    )
      operationError(
        "The selected driver is not operationally eligible; a current manually verified licence and active shift are required.",
        409,
        "DRIVER_UNAVAILABLE",
      );
    const now = new Date().toISOString();
    const shipment = {
      id: `SH-${Date.now()}`,
      reference: nextReference("SH", store.shipments),
      trackingId: nextReference("TRK", store.shipments),
      loadId: load.id,
      loadReference: load.reference,
      customerId: load.customerId,
      organizationId: load.organizationId,
      origin: load.origin,
      destination: load.destination,
      status: "assigned",
      vehicleId: vehicle.id,
      driverId: driver.id,
      assignedAt: now,
      timeline: [
        { status: "assigned", label: "Vehicle and driver assigned", at: now },
      ],
      createdAt: now,
    };
    const dispatch = {
      id: `DSP-${Date.now()}`,
      loadId: load.id,
      loadReference: load.reference,
      shipmentId: shipment.id,
      shipmentReference: shipment.reference,
      vehicleId: vehicle.id,
      vehicleName: vehicle.name || vehicle.plate || vehicle.category,
      driverId: driver.id,
      driverName: driver.name || driver.fullName,
      status: "assigned",
      createdBy: user.fullName || "Operations",
      createdAt: now,
      notificationStatus: "queued",
    };
    store.shipments.unshift(shipment);
    store.dispatches.unshift(dispatch);
    vehicle.status = "on_trip";
    vehicle.currentAssignment = shipment.reference;
    driver.availability = "on_trip";
    driver.currentAssignment = shipment.reference;
    store.notifications.push({
      id: `NTF-${Date.now()}`,
      customerId: load.customerId,
      organizationId: load.organizationId,
      type: "dispatch_assigned",
      reference: shipment.reference,
      status: "queued",
      createdAt: now,
      simulated: true,
    });
    saveCustomerStore(store);
    return ok(
      { dispatch, shipment, notificationStatus: "queued" },
      "Assignment confirmed; customer notification queued in mock mode.",
    );
  }
  if (route === "/shipments" && method === "GET") {
    requireOperations([
      "operations",
      "dispatcher",
      "broker",
      "customer_support",
      "super_admin",
    ]);
    return ok(
      customerPage(
        store.shipments.filter(
          (item) => !["delivered", "cancelled"].includes(item.status),
        ),
        params,
      ),
      "Active shipments (mock)",
    );
  }
  match = route.match(/^\/shipments\/([^/]+)$/);
  if (match && method === "GET") {
    requireOperations([
      "operations",
      "dispatcher",
      "broker",
      "customer_support",
      "super_admin",
    ]);
    const shipment = store.shipments.find(
      (item) =>
        item.id === decodeURIComponent(match[1]) ||
        item.reference === decodeURIComponent(match[1]),
    );
    if (!shipment)
      throw new ApiError("Shipment not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    return ok(shipment, "Operations shipment (mock)");
  }
  if (route === "/vehicles" && method === "GET") {
    requireOperations(["operations", "dispatcher", "super_admin"]);
    return ok(customerPage(store.vehicles, params), "Fleet vehicles (mock)");
  }
  match = route.match(/^\/vehicles\/([^/]+)$/);
  if (match && method === "PATCH") {
    requireOperations(["operations", "super_admin"]);
    const vehicle = store.vehicles.find(
      (item) => item.id === decodeURIComponent(match[1]),
    );
    if (!vehicle)
      throw new ApiError("Vehicle not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (
      !["available", "under_maintenance", "out_of_service"].includes(
        input.status,
      )
    )
      operationError("Unsupported vehicle status.");
    if (
      vehicle.status === "on_trip" ||
      activeAssignment(store, "vehicleId", vehicle.id)
    )
      operationError(
        "An assigned vehicle's status cannot be changed until the shipment is complete.",
        409,
        "VEHICLE_ASSIGNED",
      );
    if (
      input.status === "available" &&
      (!validVehicleDocuments(vehicle) ||
        maintenanceRestricted(store, vehicle.id))
    )
      operationError(
        "Current verified vehicle documents and no active maintenance are required before the vehicle can be available.",
        409,
        "VEHICLE_NOT_ELIGIBLE",
      );
    vehicle.status = input.status;
    saveCustomerStore(store);
    return ok(vehicle, "Vehicle status updated (mock)");
  }
  if (route === "/drivers" && method === "GET") {
    requireOperations(["operations", "dispatcher", "super_admin"]);
    return ok(customerPage(store.drivers, params), "Drivers (mock)");
  }
  match = route.match(/^\/drivers\/([^/]+)$/);
  if (match && method === "PATCH") {
    requireOperations(["operations", "super_admin"]);
    const driver = store.drivers.find(
      (item) => item.id === decodeURIComponent(match[1]),
    );
    if (!driver)
      throw new ApiError("Driver not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (!["available", "off_duty"].includes(input.availability))
      operationError("Unsupported driver availability.");
    if (
      driver.availability === "on_trip" ||
      activeAssignment(store, "driverId", driver.id)
    )
      operationError(
        "An assigned driver's availability cannot be changed until the shipment is complete.",
        409,
        "DRIVER_ASSIGNED",
      );
    if (
      input.availability === "available" &&
      (!validDriverLicence(driver) || driver.shiftStatus !== "on_shift")
    )
      operationError(
        "A current manually verified licence and active shift are required before a driver can be available.",
        409,
        "DRIVER_NOT_ELIGIBLE",
      );
    driver.availability = input.availability;
    saveCustomerStore(store);
    return ok(driver, "Driver availability updated (mock)");
  }
  if (route === "/conversations" && method === "GET") {
    const user = requireOperations([
      "operations",
      "broker",
      "dispatcher",
      "customer_support",
      "super_admin",
    ]);
    return ok(
      customerPage(
        conversationDisplayRecords(store, user, "operations"),
        params,
      ),
      "Operations conversations (mock)",
    );
  }
  const operationsReadMatch = route.match(/^\/conversations\/([^/]+)\/read$/);
  if (operationsReadMatch && method === "POST") {
    const user = requireOperations([
      "operations",
      "broker",
      "dispatcher",
      "customer_support",
      "super_admin",
    ]);
    const conversation = store.conversations.find(
      (item) => item.id === decodeURIComponent(operationsReadMatch[1]),
    );
    if (!conversation)
      throw new ApiError("Conversation not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    markConversationRead(store, conversation, user, "operations");
    saveCustomerStore(store);
    return ok(
      { conversationId: conversation.id, unreadCount: 0 },
      "Conversation marked as read (mock)",
    );
  }
  match = route.match(/^\/conversations\/([^/]+)\/messages$/);
  if (match) {
    const user = requireOperations([
      "operations",
      "broker",
      "dispatcher",
      "customer_support",
      "super_admin",
    ]);
    const conversation = store.conversations.find(
      (item) => item.id === decodeURIComponent(match[1]),
    );
    if (!conversation)
      throw new ApiError("Conversation not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (method === "GET")
      return ok(
        customerPage(
          store.messages.filter(
            (item) =>
              item.conversationId === conversation.id &&
              item.senderType !== "internal",
          ),
          params,
        ),
        "Customer-visible messages (mock)",
      );
    if (method === "POST") {
      const text = String(input.body || "").trim();
      if (!text) operationError("Enter a message.");
      const load = requireOperationLoad(store, conversation.loadId);
      const message = addOperationsMessage(store, load, user, text);
      saveCustomerStore(store);
      return ok(message, "Customer message saved (mock)");
    }
  }
  if (route === "/internal-notes" && method === "GET") {
    requireOperations([
      "operations",
      "broker",
      "dispatcher",
      "customer_support",
      "super_admin",
    ]);
    return ok(
      customerPage(store.internalNotes, params),
      "Internal notes (mock)",
    );
  }
  if (route === "/handoffs" && method === "GET") {
    requireOperations([
      "operations",
      "broker",
      "dispatcher",
      "customer_support",
      "super_admin",
    ]);
    return ok(customerPage(store.taskHandoffs, params), "Task handoffs (mock)");
  }
  match = route.match(/^\/handoffs\/([^/]+)$/);
  if (match && method === "PATCH") {
    requireOperations(["operations", "broker", "dispatcher", "super_admin"]);
    const task = store.taskHandoffs.find(
      (item) => item.id === decodeURIComponent(match[1]),
    );
    if (!task)
      throw new ApiError("Task handoff not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (!["open", "in_progress", "completed"].includes(input.status))
      operationError("Unsupported handoff status.");
    task.status = input.status;
    saveCustomerStore(store);
    return ok(task, "Task handoff updated (mock)");
  }
  if (route === "/commissions" && method === "GET") {
    requireOperations(["operations", "broker", "super_admin"]);
    return ok(
      customerPage(store.commissionRecords, params),
      "Commission records (mock)",
    );
  }
  if (route === "/reports" && method === "GET") {
    const user = requireOperations();
    const activeShipments = store.shipments.filter(
      (item) => !["delivered", "cancelled"].includes(item.status),
    ).length;
    const booked = store.loads.filter(
      (item) => item.status === "booked",
    ).length;
    const accepted = store.quotations.filter(
      (item) => item.status === "accepted",
    ).length;
    const report = {
      generatedAt: new Date().toISOString(),
      loads: store.loads.length,
      openLoads: store.loads.filter((item) =>
        ["submitted", "under_review", "negotiating"].includes(item.status),
      ).length,
      dispatchQueue: allowedDispatchLoads(store).length,
      activeShipments,
      bookedLoads: booked,
    };
    if (
      (user.roles || []).some((role) =>
        ["operations", "broker", "super_admin"].includes(role),
      )
    ) {
      report.quotationCount = store.quotations.length;
      report.acceptedQuotations = accepted;
      report.commissionPending = store.commissionRecords
        .filter((item) => item.status === "pending")
        .reduce((sum, item) => sum + Number(item.amount || 0), 0);
      report.commissionCurrency = store.commissionRecords[0]?.currency || "NGN";
    }
    return ok(report, "Operations report (mock)");
  }
  throw new ApiError("Operations resource not found.", {
    status: 404,
    code: "NOT_FOUND",
  });
}

function conversationDisplayRecords(store, user, audience) {
  const users = mockState().users || [];
  return store.conversations.map((conversation) => ({
    ...conversation,
    customerName:
      users.find((user) => user.id === conversation.customerId)?.fullName ||
      conversation.customerName ||
      "Customer",
    unreadCount: unreadMessageCount(store, conversation.id, user, audience),
  }));
}
function requireManagement() {
  const user = requireAuthenticated();
  if (
    !(user.roles || []).some((role) =>
      ["management", "super_admin"].includes(role),
    )
  )
    throw new ApiError(
      "You do not have permission to access Management oversight.",
      { status: 403, code: "FORBIDDEN" },
    );
  return user;
}
async function managementRequest(method, path, params, body) {
  const actor = requireManagement();
  const route = path.replace(/^\/management/, "");
  const store = customerStore();
  const recent = (records, key = "createdAt", limit = 8) =>
    [...records]
      .sort((a, b) => Date.parse(b[key] || 0) - Date.parse(a[key] || 0))
      .slice(0, limit);
  if (route === "/overview" && method === "GET") {
    const activeShipments = store.shipments.filter(
      (item) => !["delivered", "cancelled"].includes(item.status),
    );
    const pendingQuotes = store.quotations.filter((item) =>
      ["pending", "countered"].includes(item.status),
    );
    const openLoads = store.loads.filter((item) =>
      ["submitted", "under_review", "negotiating"].includes(item.status),
    );
    return ok(
      {
        counts: {
          loads: store.loads.length,
          openLoads: openLoads.length,
          pendingQuotations: pendingQuotes.length,
          conversations: store.conversations.length,
          messages: store.messages.length,
          activeShipments: activeShipments.length,
          assignments: store.dispatches.length,
          unpaidInvoices: store.invoices.filter(
            (item) => item.status !== "paid",
          ).length,
          pendingPayments: store.payments.filter(
            (item) => item.status === "pending_confirmation",
          ).length,
          openDisputes: store.disputes.filter(
            (item) => !["resolved", "closed"].includes(item.status),
          ).length,
          commissions: store.commissionRecords.length,
        },
        recentLoads: recent(store.loads),
        recentQuotations: recent(store.quotations),
        recentMessages: recent(store.messages, "createdAt").map((message) => ({
          ...message,
          conversation:
            store.conversations.find(
              (item) => item.id === message.conversationId,
            ) || null,
        })),
        conversations: recent(store.conversations, "updatedAt", 100),
        recentShipments: recent(
          store.shipments.map((item) => ({
            ...item,
            lastUpdate: item.lastUpdate || item.assignedAt || item.createdAt,
          })),
          "lastUpdate",
        ),
        recentNotes: recent(store.internalNotes, "createdAt", 5),
        recentHandoffs: recent(store.taskHandoffs, "createdAt", 5),
        recentActivity: recent(store.activityEvents, "occurredAt", 12),
      },
      "Management oversight (mock)",
    );
  }
  if (route === "/activity" && method === "GET")
    return ok(
      customerPage(store.activityEvents, params),
      "Management activity log (mock)",
    );
  if (route === "/loads" && method === "GET")
    return ok(customerPage(store.loads, params), "Management loads (mock)");
  if (route === "/quotations" && method === "GET")
    return ok(
      customerPage(store.quotations, params),
      "Management quotations (mock)",
    );
  if (route === "/shipments" && method === "GET")
    return ok(
      customerPage(store.shipments, params),
      "Management shipments (mock)",
    );
  if (route === "/invoices" && method === "GET")
    return ok(
      customerPage(store.invoices, params),
      "Management invoices (mock)",
    );
  if (route === "/payments" && method === "GET")
    return ok(
      customerPage(store.payments, params),
      "Management payments (mock)",
    );
  if (route === "/disputes" && method === "GET")
    return ok(
      customerPage(store.disputes, params),
      "Management disputes (mock)",
    );
  if (route === "/commissions" && method === "GET")
    return ok(
      customerPage(store.commissionRecords, params),
      "Management commissions (mock)",
    );
  if (route === "/brokers" && method === "GET") {
    const brokers = new Map();
    for (const commission of store.commissionRecords) {
      const id = commission.brokerId || commission.brokerName;
      if (!id) continue;
      const currency = commission.currency || "NGN",
        key = `${id}:${currency}`;
      const broker = brokers.get(key) || {
        id,
        name: commission.brokerName || id,
        commissionCount: 0,
        commissionTotal: 0,
        currency,
      };
      broker.commissionCount += 1;
      broker.commissionTotal += Number(commission.amount) || 0;
      brokers.set(key, broker);
    }
    return ok(
      customerPage([...brokers.values()], params),
      "Management brokers (mock — derived from commissions)",
    );
  }
  if (route === "/users" && method === "GET") {
    const users = mockState().users.map((user) => ({
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      roles: [...(user.roles || [])],
      organisation: user.organisation || "",
      verified: user.verified === true,
    }));
    return ok(
      customerPage(users, params),
      "Management users (mock demo accounts)",
    );
  }
  if (route === "/conversations" && method === "GET")
    return ok(
      customerPage(
        conversationDisplayRecords(store, actor, "management"),
        params,
      ),
      "Management conversations (mock)",
    );
  const managementReadMatch = route.match(/^\/conversations\/([^/]+)\/read$/);
  if (managementReadMatch && method === "POST") {
    const conversation = store.conversations.find(
      (item) => item.id === decodeURIComponent(managementReadMatch[1]),
    );
    if (!conversation)
      throw new ApiError("Conversation not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    markConversationRead(store, conversation, actor, "management");
    saveCustomerStore(store);
    return ok(
      { conversationId: conversation.id, unreadCount: 0 },
      "Conversation marked as read (mock)",
    );
  }
  const collections = {
    loads: store.loads,
    quotations: store.quotations,
    shipments: store.shipments,
    invoices: store.invoices,
    payments: store.payments,
    disputes: store.disputes,
    commissions: store.commissionRecords,
  };
  const editableFields = {
    loads: [
      "status",
      "origin",
      "destination",
      "cargo",
      "weightKg",
      "pickupDate",
    ],
    quotations: ["status", "amount", "vehicleType", "etaDays", "expiry"],
    shipments: ["status", "eta", "driverId"],
    invoices: ["status", "amount", "dueDate"],
    payments: [],
    disputes: ["status", "subject", "resolution"],
    commissions: ["status", "rate", "amount"],
  };
  const allowedStatuses = {
    loads: [
      "draft",
      "submitted",
      "under_review",
      "negotiating",
      "booked",
      "in_transit",
      "completed",
      "cancelled",
    ],
    quotations: [
      "draft",
      "pending",
      "countered",
      "accepted",
      "rejected",
      "expired",
    ],
    shipments: [
      "assigned",
      "accepted",
      "picked_up",
      "in_transit",
      "out_for_delivery",
      "delivered",
      "cancelled",
    ],
    invoices: [
      "draft",
      "issued",
      "sent",
      "overdue",
      "void",
      "pending",
      "unpaid",
      "paid",
    ],
    payments: ["pending_confirmation", "failed"],
    disputes: [
      "open",
      "investigating",
      "resolved",
      "closed",
      "approved",
      "rejected",
    ],
    commissions: ["pending", "approved", "paid"],
  };
  const recordMatch = route.match(
    /^\/(loads|quotations|shipments|invoices|payments|disputes|commissions)\/([^/]+)(?:\/(approve))?$/,
  );
  if (recordMatch) {
    const [, resource, encodedId, action] = recordMatch,
      id = decodeURIComponent(encodedId);
    const collection = collections[resource],
      record = collection.find((item) => item.id === id);
    if (!record)
      throw new ApiError(`${resource.slice(0, -1)} not found.`, {
        status: 404,
        code: "NOT_FOUND",
      });
    if (action && method === "POST") {
      if (
        record.approvalStatus === "approved" ||
        (resource === "commissions" && record.status === "approved") ||
        (resource === "quotations" && record.status === "accepted")
      )
        throw new ApiError("This record is already approved.", {
          status: 409,
          code: "ALREADY_APPROVED",
        });
      if (resource === "payments" && record.status !== "pending_confirmation")
        throw new ApiError("Only pending payment requests can be approved.", {
          status: 409,
          code: "INVALID_STATUS",
        });
      if (
        resource === "quotations" &&
        !["pending", "countered"].includes(record.status)
      )
        throw new ApiError(
          "Only pending or countered quotations can be approved.",
          { status: 409, code: "INVALID_STATUS" },
        );
      if (resource === "commissions" && record.status !== "pending")
        throw new ApiError("Only pending commissions can be approved.", {
          status: 409,
          code: "INVALID_STATUS",
        });
      if (
        resource === "disputes" &&
        !["open", "investigating"].includes(record.status)
      )
        throw new ApiError(
          "Only open or investigating disputes can be approved.",
          { status: 409, code: "INVALID_STATUS" },
        );
      const now = new Date().toISOString();
      if (resource === "quotations") {
        record.status = "accepted";
        record.termsLocked = true;
        record.acceptedAt = now;
        record.acceptedBy = actor.id;
      } else if (resource === "commissions") {
        record.status = "approved";
        record.approvedAt = now;
        record.approvedBy = actor.id;
      } else if (resource === "disputes") {
        record.status = "resolved";
        record.resolution = record.resolution || "Approved by Management";
        record.resolvedAt = now;
        record.resolvedBy = actor.id;
      } else {
        record.approvalStatus = "approved";
        record.approvedAt = now;
        record.approvedBy = actor.id;
      }
      record.updatedAt = now;
      saveCustomerStore(store);
      return ok(record, `${resource.slice(0, -1)} approved (mock)`);
    }
    if (method === "PATCH") {
      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        !Object.keys(body).length
      )
        throw new ApiError("Provide at least one field to update.", {
          status: 400,
          code: "INVALID_BODY",
        });
      const fields = editableFields[resource];
      for (const [key, value] of Object.entries(body)) {
        if (!fields.includes(key))
          throw new ApiError(`Management cannot edit ${key} on ${resource}.`, {
            status: 400,
            code: "INVALID_FIELD",
          });
        if (
          key === "status" &&
          (!allowedStatuses[resource].includes(String(value)) ||
            ((resource === "payments" || resource === "invoices") &&
              value === "paid"))
        )
          throw new ApiError("That status cannot be set by Management.", {
            status: 400,
            code: "INVALID_STATUS",
          });
        if (
          ["amount", "weightKg", "etaDays", "rate"].includes(key) &&
          (!Number.isFinite(Number(value)) || Number(value) < 0)
        )
          throw new ApiError(`${key} must be a non-negative number.`, {
            status: 400,
            code: "INVALID_FIELD",
          });
        if (
          [
            "origin",
            "destination",
            "cargo",
            "vehicleType",
            "subject",
            "resolution",
            "driverId",
            "dueDate",
            "eta",
            "pickupDate",
            "expiry",
          ].includes(key) &&
          (typeof value !== "string" || value.length > 2000)
        )
          throw new ApiError(
            `${key} must be text no longer than 2000 characters.`,
            { status: 400, code: "INVALID_FIELD" },
          );
        record[key] = ["amount", "weightKg", "etaDays", "rate"].includes(key)
          ? Number(value)
          : String(value).trim();
      }
      record.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
      return ok(record, `${resource.slice(0, -1)} updated (mock)`);
    }
    if (method === "DELETE") {
      const index = collection.indexOf(record);
      collection.splice(index, 1);
      saveCustomerStore(store);
      return ok({ id }, "Record deleted (mock)");
    }
  }
  const conversationMutation = route.match(/^\/conversations\/([^/]+)$/);
  if (conversationMutation) {
    const id = decodeURIComponent(conversationMutation[1]);
    const conversation = store.conversations.find((item) => item.id === id);
    if (!conversation)
      throw new ApiError("Conversation not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (method === "PATCH") {
      if (
        typeof body?.subject !== "string" ||
        !body.subject.trim() ||
        body.subject.length > 120
      )
        throw new ApiError(
          "Conversation subject must be between 1 and 120 characters.",
          { status: 400, code: "INVALID_FIELD" },
        );
      conversation.subject = body.subject.trim();
      conversation.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
      return ok(conversation, "Conversation updated (mock)");
    }
    if (method === "DELETE") {
      store.conversations = store.conversations.filter(
        (item) => item.id !== id,
      );
      store.messages = store.messages.filter(
        (item) => item.conversationId !== id,
      );
      saveCustomerStore(store);
      return ok({ id }, "Conversation and messages deleted (mock)");
    }
  }
  const messagesMatch = route.match(/^\/conversations\/([^/]+)\/messages$/);
  if (messagesMatch && ["GET", "POST"].includes(method)) {
    const conversation = store.conversations.find(
      (item) => item.id === decodeURIComponent(messagesMatch[1]),
    );
    if (!conversation)
      throw new ApiError("Conversation not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (method === "POST") {
      if (
        typeof body?.body !== "string" ||
        !body.body.trim() ||
        body.body.length > 2000
      )
        throw new ApiError("Message must be between 1 and 2000 characters.", {
          status: 400,
          code: "INVALID_BODY",
        });
      const message = {
        id: `MSG-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        conversationId: conversation.id,
        loadId: conversation.loadId,
        senderId: actor.id,
        senderName: actor.fullName || "Management",
        senderType: "management",
        body: body.body.trim(),
        createdAt: new Date().toISOString(),
      };
      store.messages.push(message);
      conversation.updatedAt = message.createdAt;
      saveCustomerStore(store);
      return ok(message, "Management message sent (mock)");
    }
    return ok(
      customerPage(
        store.messages.filter(
          (item) =>
            item.conversationId === conversation.id &&
            item.senderType !== "internal",
        ),
        params,
      ),
      "Management messages (mock)",
    );
  }
  const messageMutation = route.match(/^\/messages\/([^/]+)$/);
  if (messageMutation) {
    const id = decodeURIComponent(messageMutation[1]),
      message = store.messages.find(
        (item) => item.id === id && item.senderType !== "internal",
      );
    if (!message)
      throw new ApiError("Message not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (method === "PATCH") {
      if (
        typeof body?.body !== "string" ||
        !body.body.trim() ||
        body.body.length > 2000
      )
        throw new ApiError("Message must be between 1 and 2000 characters.", {
          status: 400,
          code: "INVALID_BODY",
        });
      message.body = body.body.trim();
      message.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
      return ok(message, "Message updated (mock)");
    }
    if (method === "DELETE") {
      store.messages = store.messages.filter((item) => item.id !== id);
      saveCustomerStore(store);
      return ok({ id }, "Message deleted (mock)");
    }
  }
  throw new ApiError("Management resource not found.", {
    status: 404,
    code: "NOT_FOUND",
  });
}

export async function mockRequest(
  method,
  path,
  { params = {}, body = null } = {},
) {
  await latency();
  const clean = path.replace(/^\/api\/v1/, "");
  // Auth — simulated backend (DEV ONLY, see header above)
  if (clean === "/auth/me") {
    const s = mockState();
    const u = mockSessionUser(s);
    if (!u)
      throw new ApiError("Session expired. Please sign in again.", {
        status: 401,
        code: "SESSION_EXPIRED",
      });
    return ok({ user: publicUser(u) }, "Session (mock)");
  }
  if (clean === "/auth/logout") {
    const s = mockState();
    s.session = null;
    saveMockState(s);
    return ok(null, "Signed out (mock)");
  }
  if (clean === "/auth/login" && method === "POST") {
    const s = mockState();
    const user = findUserByIdentifier(s, body?.identifier);
    if (!user || body?.password !== user.password)
      throw new ApiError("Email/phone or password is incorrect.", {
        status: 401,
        code: "INVALID_CREDENTIALS",
      });
    if (user.verified === false)
      throw new ApiError(
        "Your account is not verified yet. Enter the verification code sent to your email or phone.",
        { status: 403, code: "NOT_VERIFIED" },
      );
    return ok(
      { user: startMockSession(s, user) },
      "Signed in (mock — dev only)",
    );
  }
  if (clean === "/auth/register" && method === "POST") {
    const s = mockState();
    const email = String(body?.email || "")
      .trim()
      .toLowerCase();
    if (s.users.some((u) => u.email.toLowerCase() === email))
      throw new ApiError(
        "An account already exists for that email. Try signing in or resetting your password.",
        { status: 422, code: "EMAIL_TAKEN" },
      );
    const id = "u-" + Date.now();
    const nu = {
      id,
      fullName: body?.fullName || "",
      email,
      phone: body?.phone || "",
      roles: ["customer"],
      organisation: body?.companyName || "",
      organizationId: `org-${id}`,
      customerType: body?.customerType || "Individual",
      password: body?.password || "",
      verified: false,
    };
    s.users.push(nu);
    s.pending[email] = { code: "123456", at: Date.now() };
    saveMockState(s);
    return ok(
      { needsVerification: true, email },
      "Account created (mock). Verification code is 123456 in development only.",
    );
  }
  if (clean === "/auth/verify" && method === "POST") {
    const s = mockState();
    if (body?.token) {
      // Email-link verification (token mode) — mock accepts DEMO-VERIFY-1234
      if (body.token !== "DEMO-VERIFY-1234")
        throw new ApiError(
          "This verification link is invalid or has expired. Request a new code.",
          { status: 400, code: "INVALID_TOKEN" },
        );
      return ok({ verified: true }, "Account verified (mock).");
    }
    const email = String(body?.email || "")
      .trim()
      .toLowerCase();
    const p = s.pending[email];
    if (!p || String(body?.code || "").trim() !== "123456")
      throw new ApiError(
        "That code is incorrect or has expired. Check the code or request a new one.",
        { status: 400, code: "INVALID_CODE" },
      );
    const u = s.users.find((x) => x.email.toLowerCase() === email);
    if (u) u.verified = true;
    delete s.pending[email];
    saveMockState(s);
    return ok(
      { verified: true, email },
      "Account verified (mock). You can now sign in.",
    );
  }
  if (clean === "/auth/verify/resend" && method === "POST") {
    const s = mockState();
    const email = String(body?.email || "")
      .trim()
      .toLowerCase();
    s.pending[email] = { code: "123456", at: Date.now() };
    saveMockState(s);
    return ok(
      { email },
      "A new code was sent (mock). Development code is 123456.",
    );
  }
  if (clean === "/auth/forgot-password" && method === "POST") {
    const s = mockState();
    const ident = String(body?.identifier || "")
      .trim()
      .toLowerCase();
    const user = findUserByIdentifier(s, ident);
    // Generic response either way — do not reveal whether the account exists.
    if (user)
      s.resets[user.email] = { token: "DEMO-RESET-1234", at: Date.now() };
    saveMockState(s);
    return ok(
      null,
      "If an account exists for that email or phone, reset instructions were sent.",
    );
  }
  if (clean === "/auth/reset-password" && method === "POST") {
    const s = mockState();
    if (body?.token !== "DEMO-RESET-1234")
      throw new ApiError(
        "This reset link is invalid or has expired. Request a new reset link.",
        { status: 400, code: "INVALID_TOKEN" },
      );
    // In mock, update the first demo customer password so the flow is testable; real backend looks up the token owner.
    const u = s.users.find((x) => x.email === "adaeze@example.ng");
    if (u) u.password = body?.password || u.password;
    saveMockState(s);
    return ok(null, "Password reset (mock). Sign in with your new password.");
  }
  if (clean === "/auth/invite" && method === "GET") {
    const inv = MOCK_INVITES[String(params?.token || "")];
    if (!inv)
      throw new ApiError(
        "This invitation link is invalid or has expired. Ask your admin for a new invitation.",
        { status: 400, code: "INVALID_INVITE" },
      );
    return ok(inv, "Invitation (mock)");
  }
  if (clean === "/auth/accept-invite" && method === "POST") {
    const s = mockState();
    const inv = MOCK_INVITES[String(body?.inviteToken || "")];
    if (!inv)
      throw new ApiError("This invitation is invalid or has expired.", {
        status: 400,
        code: "INVALID_INVITE",
      });
    if (
      s.users.some(
        (u) =>
          u.email.toLowerCase() ===
          String(body?.email || inv.email).toLowerCase(),
      )
    )
      throw new ApiError(
        "An account already exists for that email. Sign in instead.",
        { status: 422, code: "EMAIL_TAKEN" },
      );
    const nu = {
      id: "u-" + Date.now(),
      fullName: body?.fullName || "",
      email: String(body?.email || inv.email).toLowerCase(),
      phone: body?.phone || "",
      roles: [inv.role],
      organisation: inv.organisation,
      password: body?.password || "",
      verified: true,
    };
    s.users.push(nu);
    saveMockState(s);
    return ok(
      { user: publicUser(nu) },
      "Invitation accepted (mock). You can now sign in.",
    );
  }
  if (clean.startsWith("/driver/"))
    return driverRequest(method, clean, params, body);
  if (clean.startsWith("/fleet/"))
    return fleetRequest(method, clean, params, body);
  if (clean.startsWith("/management/"))
    return managementRequest(method, clean, params, body);
  if (clean.startsWith("/operations/"))
    return operationsRequest(method, clean, params, body);
  // Customer resources are scoped to the signed-in customer or their organisation.
  if (clean.startsWith("/customer/")) {
    const user = requireCustomer(),
      store = customerStore(),
      own = (items) => customerRecords(items, user);
    if (clean === "/customer/profile" && method === "GET") {
      const profile = store.customerProfiles[user.id] || {
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        organization: user.organisation,
        organizationId: user.organizationId || "",
        notificationPreferences: {
          email: true,
          sms: false,
          shipmentUpdates: true,
          marketing: false,
        },
      };
      return ok(profile, "Customer profile (mock)");
    }
    if (clean === "/customer/profile" && method === "PATCH") {
      const profile = store.customerProfiles[user.id] || {
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        organization: user.organisation,
        organizationId: user.organizationId || "",
        notificationPreferences: {},
      };
      const changes = bodyObject(body);
      for (const key of ["fullName", "phone"])
        if (changes[key] !== undefined)
          profile[key] = String(changes[key]).trim();
      if (
        changes.organization !== undefined &&
        (user.roles || []).includes("customer_admin")
      )
        profile.organization = String(changes.organization).trim();
      store.customerProfiles[user.id] = profile;
      saveCustomerStore(store);
      return ok(profile, "Profile updated (mock)");
    }
    if (clean === "/customer/notification-preferences" && method === "PATCH") {
      const profile = store.customerProfiles[user.id] || {
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        organization: user.organisation,
        notificationPreferences: {},
      };
      profile.notificationPreferences = {
        ...profile.notificationPreferences,
        ...bodyObject(body),
      };
      store.customerProfiles[user.id] = profile;
      saveCustomerStore(store);
      return ok(
        profile.notificationPreferences,
        "Notification preferences updated (mock)",
      );
    }
    if (clean === "/customer/addresses" && method === "GET")
      return ok(own(store.customerAddresses), "Saved addresses (mock)");
    if (clean === "/customer/addresses" && method === "POST") {
      const input = bodyObject(body),
        address = {
          ...input,
          id: `ADDR-${Date.now()}`,
          customerId: user.id,
          organizationId: user.organizationId || null,
          createdAt: new Date().toISOString(),
        };
      if (address.isDefault)
        store.customerAddresses = store.customerAddresses.map((item) =>
          ownsRecord(item, user) ? { ...item, isDefault: false } : item,
        );
      store.customerAddresses.unshift(address);
      saveCustomerStore(store);
      return ok(address, "Address saved (mock)");
    }
    const addressMatch = clean.match(/^\/customer\/addresses\/([^/]+)$/);
    if (addressMatch) {
      const address = own(store.customerAddresses).find(
        (item) => item.id === decodeURIComponent(addressMatch[1]),
      );
      if (!address)
        throw new ApiError("Address not found", {
          status: 404,
          code: "NOT_FOUND",
        });
      if (method === "PATCH") {
        const changes = bodyObject(body);
        for (const key of [
          "label",
          "contactName",
          "phone",
          "address",
          "isDefault",
        ])
          if (changes[key] !== undefined) address[key] = changes[key];
        if (changes.isDefault)
          store.customerAddresses = store.customerAddresses.map((item) =>
            item.id === address.id
              ? address
              : ownsRecord(item, user)
                ? { ...item, isDefault: false }
                : item,
          );
        saveCustomerStore(store);
        return ok(address, "Address updated (mock)");
      }
      if (method === "DELETE") {
        store.customerAddresses = store.customerAddresses.filter(
          (item) => item.id !== address.id,
        );
        saveCustomerStore(store);
        return ok(null, "Address removed (mock)");
      }
    }
  }
  if (clean === "/loads" && ["GET", "POST"].includes(method)) {
    const user = requireCustomer(),
      store = customerStore();
    if (method === "GET")
      return ok(
        customerPage(customerRecords(store.loads, user), params),
        "Loads (mock)",
      );
    const input = bodyObject(body),
      profile = store.customerProfiles[user.id] || {};
    const created = {
      ...input,
      id: `LD-${Date.now()}`,
      reference: nextReference("LD", store.loads),
      customerId: user.id,
      organizationId: user.organizationId || null,
      customerName: profile.organization || user.organisation || user.fullName,
      status: input.status === "draft" ? "draft" : "submitted",
      currency: input.currency || "NGN",
      documents: Array.isArray(input.documents) ? input.documents : [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.loads.unshift(created);
    saveCustomerStore(store);
    return ok(
      created,
      "Load saved (mock — simulated, not a confirmed shipment)",
      { simulated: true },
    );
  }
  const loadMatch = clean.match(/^\/loads\/([^/]+)(?:\/(cancel|documents))?$/);
  if (loadMatch) {
    const user = requireCustomer(),
      store = customerStore(),
      load = customerRecords(store.loads, user).find(
        (item) => item.id === decodeURIComponent(loadMatch[1]),
      );
    if (!load)
      throw new ApiError("Load not found", { status: 404, code: "NOT_FOUND" });
    if (loadMatch[2] === "documents" && method === "POST") {
      const input = bodyObject(body);
      validateMockUpload(input.file);
      load.documents = load.documents || [];
      const file = input.file || {};
      load.documents.push({
        name: file.name || input.name || "Attachment",
        type: file.type || input.type || "File",
        size: file.size || input.size || 0,
        previewDataUrl: mockImagePreview(input.previewDataUrl),
        id: `DOC-${Date.now()}`,
        uploadedAt: new Date().toISOString(),
        simulated: true,
      });
      load.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
      return ok(
        load.documents[load.documents.length - 1],
        "Document added (mock — metadata only)",
        { simulated: true },
      );
    }
    if (loadMatch[2] === "cancel" && method === "POST") {
      if (
        !["draft", "submitted", "under_review", "negotiating"].includes(
          load.status,
        )
      )
        throw new ApiError(
          "This load can no longer be cancelled from the customer portal.",
          { status: 409, code: "INVALID_STATUS" },
        );
      load.status = "cancelled";
      load.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
      return ok(load, "Load cancelled (mock)", { simulated: true });
    }
    if (!loadMatch[2] && method === "GET") return ok(load, "Load (mock)");
    if (!loadMatch[2] && method === "PATCH") {
      if (load.status !== "draft")
        throw new ApiError("Only draft loads can be edited.", {
          status: 409,
          code: "INVALID_STATUS",
        });
      const changes = bodyObject(body);
      if (
        changes.status !== undefined &&
        !["draft", "submitted"].includes(changes.status)
      )
        throw new ApiError("Invalid load status transition.", {
          status: 422,
          code: "INVALID_STATUS",
        });
      for (const key of [
        "origin",
        "destination",
        "pickupDate",
        "pickupContactName",
        "pickupContactPhone",
        "deliveryContactName",
        "deliveryContactPhone",
        "cargo",
        "cargoType",
        "weightKg",
        "lengthCm",
        "widthCm",
        "heightCm",
        "vehicleType",
        "notes",
        "pricingPreference",
        "budgetAmount",
        "currency",
        "documents",
      ])
        if (changes[key] !== undefined) load[key] = changes[key];
      if (changes.status === "submitted") load.status = "submitted";
      load.updatedAt = new Date().toISOString();
      saveCustomerStore(store);
      return ok(load, "Draft updated (mock)", { simulated: true });
    }
    if (!loadMatch[2] && method === "DELETE") {
      if (load.status !== "draft")
        throw new ApiError("Only draft loads can be deleted.", {
          status: 409,
          code: "INVALID_STATUS",
        });
      store.loads = store.loads.filter((item) => item.id !== load.id);
      saveCustomerStore(store);
      return ok(null, "Draft deleted (mock)");
    }
  }
  if (clean === "/shipments" && method === "GET") {
    const user = requireCustomer(),
      store = customerStore();
    return ok(
      customerPage(customerRecords(store.shipments, user), params),
      "Shipments (mock)",
    );
  }
  const shipmentEvents = clean.match(/^\/shipments\/([^/]+)\/events$/);
  if (shipmentEvents && method === "GET") {
    const user = requireCustomer(),
      store = customerStore();
    const shipment = customerRecords(store.shipments, user).find(
      (item) => item.id === decodeURIComponent(shipmentEvents[1]),
    );
    if (!shipment)
      throw new ApiError("Shipment not found", {
        status: 404,
        code: "NOT_FOUND",
      });
    return ok(
      customerPage(shipment.timeline || [], params),
      "Shipment events (mock)",
    );
  }
  const shipmentMatch = clean.match(/^\/shipments\/([^/]+)$/);
  if (shipmentMatch && method === "GET") {
    const user = requireCustomer(),
      store = customerStore(),
      shipment = customerRecords(store.shipments, user).find(
        (item) =>
          item.id === decodeURIComponent(shipmentMatch[1]) ||
          item.trackingId === decodeURIComponent(shipmentMatch[1]),
      );
    if (!shipment)
      throw new ApiError("Shipment not found", {
        status: 404,
        code: "NOT_FOUND",
      });
    return ok(shipment, "Shipment (mock)");
  }
  if (clean === "/quotations" && method === "GET") {
    const user = requireCustomer(),
      store = customerStore();
    return ok(
      customerPage(customerRecords(store.quotations, user), params),
      "Quotations (mock)",
    );
  }
  const quotationAction = clean.match(/^\/quotations\/([^/]+)\/actions$/);
  if (quotationAction && method === "POST") {
    const user = requireCustomer(),
      store = customerStore(),
      quote = customerRecords(store.quotations, user).find(
        (item) => item.id === decodeURIComponent(quotationAction[1]),
      );
    if (!quote)
      throw new ApiError("Quotation not found", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (quote.status !== "pending" && quote.status !== "countered")
      throw new ApiError(
        "This quotation is no longer available for a response.",
        { status: 409, code: "INVALID_STATUS" },
      );
    const action = bodyObject(body),
      allowed = ["accept", "counter", "reject", "question"];
    if (!allowed.includes(action.action))
      throw new ApiError("Unsupported quotation action.", {
        status: 422,
        code: "VALIDATION_ERROR",
      });
    if (
      action.action === "counter" &&
      (!Number.isFinite(Number(action.amount)) || Number(action.amount) <= 0)
    )
      throw new ApiError("Enter a valid counter-offer amount.", {
        status: 422,
        code: "VALIDATION_ERROR",
      });
    if (action.action === "question" && !String(action.message || "").trim())
      throw new ApiError("Enter a message for Operations.", {
        status: 422,
        code: "VALIDATION_ERROR",
      });
    if (quote.expiry && new Date(quote.expiry) < new Date())
      throw new ApiError("This quotation has expired.", {
        status: 409,
        code: "EXPIRED",
      });
    quote.revisions = quote.revisions || [];
    quote.revisions.push({
      action: action.action,
      amount: action.amount ? Number(action.amount) : null,
      message: String(action.message || ""),
      at: new Date().toISOString(),
    });
    if (action.action === "accept") {
      quote.status = "accepted";
      quote.termsLocked = true;
      quote.acceptedAt = new Date().toISOString();
    }
    if (action.action === "counter") quote.status = "countered";
    if (action.action === "reject") quote.status = "rejected";
    if (action.action === "question") {
      let conversation = store.conversations.find(
        (item) => item.loadId === quote.loadId && ownsRecord(item, user),
      );
      if (!conversation) {
        conversation = {
          id: `CONV-${Date.now()}`,
          customerId: user.id,
          organizationId: user.organizationId || null,
          subject: `Quotation for ${quote.loadReference}`,
          loadId: quote.loadId,
          loadReference: quote.loadReference,
          updatedAt: new Date().toISOString(),
        };
        store.conversations.unshift(conversation);
      }
      store.messages.push({
        id: `MSG-${Date.now()}`,
        conversationId: conversation.id,
        senderType: "customer",
        senderName: user.fullName,
        body: String(action.message || ""),
        createdAt: new Date().toISOString(),
        simulated: true,
      });
    }
    saveCustomerStore(store);
    return ok(quote, `Quotation ${action.action} recorded (mock)`, {
      simulated: true,
    });
  }
  if (clean === "/invoices" && method === "GET") {
    const user = requireCustomer(),
      store = customerStore();
    return ok(
      customerPage(customerRecords(store.invoices, user), params),
      "Invoices (mock)",
    );
  }
  const invoiceMatch = clean.match(/^\/invoices\/([^/]+)$/);
  if (invoiceMatch && method === "GET") {
    const user = requireCustomer(),
      store = customerStore(),
      invoice = customerRecords(store.invoices, user).find(
        (item) =>
          item.id === decodeURIComponent(invoiceMatch[1]) ||
          item.number === decodeURIComponent(invoiceMatch[1]),
      );
    if (!invoice)
      throw new ApiError("Invoice not found", {
        status: 404,
        code: "NOT_FOUND",
      });
    return ok(invoice, "Invoice (mock)");
  }
  if (clean === "/payments" && ["GET", "POST"].includes(method)) {
    const user = requireCustomer(),
      store = customerStore(),
      payments = customerRecords(store.payments, user);
    if (method === "GET")
      return ok(customerPage(payments, params), "Payments (mock)");
    const input = bodyObject(body),
      invoice = customerRecords(store.invoices, user).find(
        (item) => item.id === input.invoiceId,
      );
    if (!invoice)
      throw new ApiError("Invoice not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (invoice.status === "paid")
      throw new ApiError("This invoice is already paid.", {
        status: 409,
        code: "ALREADY_PAID",
      });
    const payment = {
      id: `PAY-${Date.now()}`,
      reference: `PAY-2026-${Date.now()}`,
      customerId: user.id,
      organizationId: user.organizationId || null,
      invoiceId: invoice.id,
      amount: invoice.amount,
      currency: invoice.currency,
      status: "pending_confirmation",
      createdAt: new Date().toISOString(),
      simulated: true,
    };
    store.payments.unshift(payment);
    saveCustomerStore(store);
    return ok(
      payment,
      "Payment initiation recorded for provider confirmation (mock)",
      { simulated: true, confirmed: false },
    );
  }
  if (clean === "/conversations" && method === "GET") {
    const user = requireCustomer(),
      store = customerStore();
    const conversations = customerRecords(store.conversations, user).map(
      (conversation) => ({
        ...conversation,
        unreadCount: unreadMessageCount(
          store,
          conversation.id,
          user,
          "customer",
        ),
      }),
    );
    return ok(customerPage(conversations, params), "Conversations (mock)");
  }
  if (clean === "/conversations" && method === "POST") {
    const user = requireCustomer(),
      store = customerStore(),
      input = bodyObject(body);
    const load = customerRecords(store.loads, user).find(
      (item) => item.id === input.loadId,
    );
    if (!load)
      throw new ApiError(
        "Choose one of your loads before starting a conversation.",
        { status: 404, code: "NOT_FOUND" },
      );
    const conversation = customerRecords(store.conversations, user).find(
      (item) => item.loadId === load.id,
    ) || {
      id: `CONV-${Date.now()}`,
      customerId: user.id,
      organizationId: user.organizationId || null,
      subject: String(input.subject || `Message about ${load.reference}`),
      loadId: load.id,
      loadReference: load.reference,
      updatedAt: new Date().toISOString(),
    };
    if (!store.conversations.some((item) => item.id === conversation.id))
      store.conversations.unshift(conversation);
    const messageBody = String(input.message || "").trim();
    if (messageBody) {
      const message = {
        id: `MSG-${Date.now()}`,
        conversationId: conversation.id,
        senderType: "customer",
        senderName: user.fullName,
        body: messageBody,
        createdAt: new Date().toISOString(),
        simulated: true,
      };
      store.messages.push(message);
      conversation.updatedAt = message.createdAt;
    }
    saveCustomerStore(store);
    return ok(conversation, "Conversation opened for this load (mock)", {
      simulated: true,
    });
  }
  const customerReadMatch = clean.match(/^\/conversations\/([^/]+)\/read$/);
  if (customerReadMatch && method === "POST") {
    const user = requireCustomer(),
      store = customerStore();
    const conversation = customerRecords(store.conversations, user).find(
      (item) => item.id === decodeURIComponent(customerReadMatch[1]),
    );
    if (!conversation)
      throw new ApiError("Conversation not found.", {
        status: 404,
        code: "NOT_FOUND",
      });
    markConversationRead(store, conversation, user, "customer");
    saveCustomerStore(store);
    return ok(
      { conversationId: conversation.id, unreadCount: 0 },
      "Conversation marked as read (mock)",
    );
  }
  const conversationMessages = clean.match(
    /^\/conversations\/([^/]+)\/messages$/,
  );
  if (conversationMessages) {
    const user = requireCustomer(),
      store = customerStore(),
      conversation = customerRecords(store.conversations, user).find(
        (item) => item.id === decodeURIComponent(conversationMessages[1]),
      );
    if (!conversation)
      throw new ApiError("Conversation not found", {
        status: 404,
        code: "NOT_FOUND",
      });
    if (method === "GET")
      return ok(
        customerPage(
          store.messages.filter(
            (item) =>
              item.conversationId === conversation.id &&
              item.senderType !== "internal",
          ),
          params,
        ),
        "Messages (mock)",
      );
    if (method === "POST") {
      const input = bodyObject(body),
        message = {
          id: `MSG-${Date.now()}`,
          conversationId: conversation.id,
          senderType: "customer",
          senderName: user.fullName,
          body: String(input.body || "").trim(),
          attachment: input.attachment || null,
          createdAt: new Date().toISOString(),
          simulated: true,
        };
      if (!message.body)
        throw new ApiError("Message cannot be empty.", {
          status: 422,
          code: "VALIDATION_ERROR",
        });
      validateMockUpload(message.attachment);
      store.messages.push(message);
      conversation.updatedAt = message.createdAt;
      saveCustomerStore(store);
      return ok(
        message,
        "Message submitted (mock — no staff reply is simulated)",
        { simulated: true },
      );
    }
  }
  if (clean === "/disputes" && ["GET", "POST"].includes(method)) {
    const user = requireCustomer(),
      store = customerStore();
    if (method === "GET")
      return ok(
        customerPage(customerRecords(store.disputes, user), params),
        "Support cases (mock)",
      );
    const input = bodyObject(body);
    if (
      input.loadId &&
      !customerRecords(store.loads, user).some(
        (item) => item.id === input.loadId,
      )
    )
      throw new ApiError("Load not found.", { status: 404, code: "NOT_FOUND" });
    const dispute = {
      ...input,
      id: `CASE-${Date.now()}`,
      reference: `CASE-2026-${String(store.disputes.length + 1).padStart(5, "0")}`,
      customerId: user.id,
      organizationId: user.organizationId || null,
      status: "open",
      createdAt: new Date().toISOString(),
      documents: [],
    };
    store.disputes.unshift(dispute);
    saveCustomerStore(store);
    return ok(dispute, "Support case created (mock)", { simulated: true });
  }
  const disputeDocuments = clean.match(/^\/disputes\/([^/]+)\/documents$/);
  if (disputeDocuments && method === "POST") {
    const user = requireCustomer(),
      store = customerStore(),
      dispute = customerRecords(store.disputes, user).find(
        (item) => item.id === decodeURIComponent(disputeDocuments[1]),
      );
    if (!dispute)
      throw new ApiError("Support case not found", {
        status: 404,
        code: "NOT_FOUND",
      });
    const input = bodyObject(body);
    validateMockUpload(input.file);
    const file = input.file || {};
    const document = {
      name: file.name || input.name || "Attachment",
      type: file.type || input.type || "File",
      size: file.size || input.size || 0,
      id: `DOC-${Date.now()}`,
      uploadedAt: new Date().toISOString(),
      simulated: true,
    };
    dispute.documents.push(document);
    saveCustomerStore(store);
    return ok(document, "Attachment added (mock — metadata only)", {
      simulated: true,
    });
  }
  // Public tracking reads shared shipment state but returns only its authorised public subset.
  if (clean.startsWith("/tracking/") && method === "GET") {
    const reference = decodeURIComponent(clean.slice("/tracking/".length));
    const shipment = customerStore().shipments.find(
      (item) => item.trackingId === reference || item.reference === reference,
    );
    if (!shipment)
      throw new ApiError("Tracking reference not found", {
        status: 404,
        code: "NOT_FOUND",
      });
    return ok(
      {
        reference: shipment.trackingId || shipment.reference,
        status: shipment.status,
        origin: shipment.origin,
        destination: shipment.destination,
        lastUpdate: shipment.lastUpdate,
        eta: shipment.eta,
        timeline: (shipment.timeline || []).map((event) => ({
          label: event.label,
          at: event.at,
        })),
      },
      "Tracking (mock)",
    );
  }
  // Shared resources use the same session store as authorized portal workflows.
  if (clean === "/vehicles" && method === "GET") {
    requireFleetAccess();
    return ok(
      customerPage(customerStore().vehicles, params),
      "Vehicles (mock)",
    );
  }
  if (clean === "/drivers" && method === "GET") {
    requireFleetAccess();
    return ok(customerPage(customerStore().drivers, params), "Drivers (mock)");
  }
  if (clean === "/notifications" && method === "GET") {
    const user = requireAuthenticated();
    const notifications = customerStore().notifications.filter(
      (item) =>
        item.userId === user.id ||
        (item.organizationId && item.organizationId === user.organizationId),
    );
    return ok(customerPage(notifications, params), "Notifications (mock)");
  }
  // Quote estimate — indicative only, never a confirmed shipment.
  if (clean === "/quotes/estimate" && method === "POST") {
    if (body?.pricingServiceEnabled === false)
      throw new ApiError(
        "Indicative pricing is not available. Please request a full quotation.",
        { status: 503, code: "PRICING_UNAVAILABLE" },
      );
    const weight = Number(body?.weightKg || 1000);
    const L = Number(body?.lengthCm || 0),
      Wd = Number(body?.widthCm || 0),
      H = Number(body?.heightCm || 0);
    const volumetric =
      L > 0 && Wd > 0 && H > 0 ? Math.ceil((L * Wd * H) / 5000) : 0;
    const chargeable = Math.max(weight, volumetric);
    const city = (s) =>
      String(s || "")
        .split(",")[0]
        .trim()
        .toLowerCase();
    const key = `${city(body?.origin)}|${city(body?.destination)}`;
    const table = {
      "lagos|abuja": 760,
      "abuja|lagos": 760,
      "lagos|port harcourt": 610,
      "port harcourt|lagos": 610,
      "lagos|kano": 990,
      "kano|lagos": 990,
      "lagos|onitsha": 440,
      "ibadan|enugu": 520,
    };
    const distance = Number(body?.distanceKm || 0) || table[key] || 300;
    const direct = 45000 + distance * 450 + chargeable * 18;
    const margin = 0.25;
    const selling = Math.round(direct / (1 - margin) / 100) * 100;
    return ok(
      {
        indicative: true,
        currency: body?.currency || "NGN",
        directCost: direct,
        sellingPrice: selling,
        margin,
        distanceKm: distance,
        volumetricKg: volumetric,
        chargeableKg: chargeable,
        vehicleType: body?.vehicleType || "To be confirmed by Operations",
        pickupDate: body?.pickupDate || null,
        disclaimer:
          "Indicative estimate only, from the configured pricing service. A confirmed quotation is issued by Operations after review.",
      },
      "Estimate (mock — dev data)",
    );
  }
  throw new ApiError(`Mock route not implemented: ${method} ${clean}`, {
    status: 501,
    code: "MOCK_NOT_IMPLEMENTED",
  });
}
