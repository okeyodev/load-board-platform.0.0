// js/core/errors.js — Consistent error shape matching API contract.
export class ApiError extends Error {
  constructor(message, { status = 0, code = "UNKNOWN", details = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export function toUserMessage(err) {
  if (err instanceof ApiError) {
    if (err.status === 401)
      return "Your session has expired. Please sign in again.";
    if (err.status === 403) return "You do not have permission to do that.";
    if (err.status === 404) return "That record could not be found.";
    if (err.status === 422)
      return (
        err.message || "Please check the highlighted fields and try again."
      );
    if (err.status >= 500)
      return "Something went wrong on our side. Please try again.";
    return err.message || "Something went wrong. Please try again.";
  }
  return "Network error. Check your connection and try again.";
}
export function logError(err, context = "") {
  console.error(`[LoadBoard] ${context}`, err);
}
