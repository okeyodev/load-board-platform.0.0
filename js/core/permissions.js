// js/core/permissions.js — Frontend UX gating ONLY. Backend must enforce every permission.
// Roles from DOC 01 §1.3. A user may hold multiple roles.
export const ROLES = Object.freeze({
  PUBLIC: "public",
  CUSTOMER: "customer",
  CUSTOMER_ADMIN: "customer_admin",
  CUSTOMER_EMPLOYEE: "customer_employee",
  CUSTOMER_RECEIVER: "customer_receiver",
  CUSTOMER_SUPPORT: "customer_support",
  BROKER: "broker",
  OPERATIONS: "operations",
  DISPATCHER: "dispatcher",
  DRIVER: "driver",
  FINANCE: "finance",
  MANAGEMENT: "management",
  SUPER_ADMIN: "super_admin",
});
export const PERMISSIONS = Object.freeze({
  LOADS_VIEW: "loads:view",
  LOADS_CREATE: "loads:create",
  LOADS_EDIT: "loads:edit",
  LOADS_CANCEL: "loads:cancel",
  QUOTATIONS_VIEW: "quotations:view",
  QUOTATIONS_CREATE: "quotations:create",
  QUOTATIONS_APPROVE: "quotations:approve",
  DISPATCH_ASSIGN: "dispatch:assign",
  DISPATCH_VIEW: "dispatch:view",
  FLEET_VIEW: "fleet:view",
  FLEET_EDIT: "fleet:edit",
  DRIVERS_VIEW: "drivers:view",
  DRIVERS_EDIT: "drivers:edit",
  FINANCE_VIEW: "finance:view",
  FINANCE_EDIT: "finance:edit",
  REFUNDS_APPROVE: "refunds:approve",
  USERS_MANAGE: "users:manage",
  SETTINGS_MANAGE: "settings:manage",
  AUDIT_VIEW: "audit:view",
  POD_SUBMIT: "pod:submit",
  POD_REVIEW: "pod:review",
});
const ROLE_PERMISSIONS = {
  [ROLES.CUSTOMER]: [
    PERMISSIONS.LOADS_VIEW,
    PERMISSIONS.LOADS_CREATE,
    PERMISSIONS.LOADS_EDIT,
    PERMISSIONS.QUOTATIONS_VIEW,
  ],
  [ROLES.CUSTOMER_ADMIN]: [
    PERMISSIONS.LOADS_VIEW,
    PERMISSIONS.LOADS_CREATE,
    PERMISSIONS.LOADS_EDIT,
    PERMISSIONS.LOADS_CANCEL,
    PERMISSIONS.QUOTATIONS_VIEW,
    PERMISSIONS.USERS_MANAGE,
  ],
  [ROLES.BROKER]: [
    PERMISSIONS.LOADS_VIEW,
    PERMISSIONS.QUOTATIONS_VIEW,
    PERMISSIONS.QUOTATIONS_CREATE,
    PERMISSIONS.DISPATCH_VIEW,
  ],
  [ROLES.OPERATIONS]: [
    PERMISSIONS.LOADS_VIEW,
    PERMISSIONS.QUOTATIONS_VIEW,
    PERMISSIONS.QUOTATIONS_CREATE,
    PERMISSIONS.DISPATCH_VIEW,
    PERMISSIONS.DISPATCH_ASSIGN,
    PERMISSIONS.POD_REVIEW,
    PERMISSIONS.FLEET_VIEW,
    PERMISSIONS.FLEET_EDIT,
    PERMISSIONS.DRIVERS_VIEW,
    PERMISSIONS.DRIVERS_EDIT,
  ],
  [ROLES.DISPATCHER]: [
    PERMISSIONS.LOADS_VIEW,
    PERMISSIONS.DISPATCH_VIEW,
    PERMISSIONS.DISPATCH_ASSIGN,
    PERMISSIONS.FLEET_VIEW,
    PERMISSIONS.DRIVERS_VIEW,
  ],
  [ROLES.DRIVER]: [PERMISSIONS.POD_SUBMIT, PERMISSIONS.LOADS_VIEW],
  [ROLES.FINANCE]: [
    PERMISSIONS.FINANCE_VIEW,
    PERMISSIONS.FINANCE_EDIT,
    PERMISSIONS.REFUNDS_APPROVE,
    PERMISSIONS.QUOTATIONS_VIEW,
  ],
  [ROLES.MANAGEMENT]: [
    PERMISSIONS.LOADS_VIEW,
    PERMISSIONS.QUOTATIONS_VIEW,
    PERMISSIONS.QUOTATIONS_APPROVE,
    PERMISSIONS.FINANCE_VIEW,
    PERMISSIONS.FLEET_VIEW,
    PERMISSIONS.DRIVERS_VIEW,
    PERMISSIONS.AUDIT_VIEW,
  ],
  [ROLES.SUPER_ADMIN]: Object.values(PERMISSIONS),
};
export function permissionsForRoles(roles = []) {
  const set = new Set();
  roles.forEach((r) => (ROLE_PERMISSIONS[r] || []).forEach((p) => set.add(p)));
  return [...set];
}
export function hasPermission(user, permission) {
  if (!user) return false;
  return permissionsForRoles(user.roles || []).includes(permission);
}
export function hasAnyPermission(user, permissions = []) {
  return permissions.some((p) => hasPermission(user, p));
}
export function canAccessApp(user, app) {
  if (!user) return app === "public";
  const map = {
    customer: [
      "customer",
      "customer_admin",
      "customer_employee",
      "customer_receiver",
    ],
    operations: ["broker", "operations", "dispatcher", "customer_support"],
    management: ["management", "finance", "super_admin"],
    driver: ["driver"],
  };
  return (
    (map[app] || []).some((r) => (user.roles || []).includes(r)) ||
    (user.roles || []).includes(ROLES.SUPER_ADMIN)
  );
}
