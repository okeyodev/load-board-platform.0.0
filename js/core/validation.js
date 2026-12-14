// js/core/validation.js — Centralised frontend validation (DOC 05 / FRS).
// Backend re-validates everything. Preserve user input on failure; show inline errors.
export const RULES = {
  required: (v) =>
    (v !== undefined && v !== null && String(v).trim() !== "") ||
    "This field is required.",
  email: (v) =>
    !v ||
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim()) ||
    "Enter a valid email address.",
  nigerianPhone: (v) =>
    !v ||
    /^(\+234|0)[789][01]\d{8}$/.test(String(v).replace(/[\s-]/g, "")) ||
    "Enter a valid Nigerian phone number, e.g. 0803 000 0000 or +234 803 000 0000.",
  phone: (v) =>
    !v ||
    /^\+?[0-9\s\-()]{7,17}$/.test(String(v).trim()) ||
    "Enter a valid phone number.",
  password: (v) =>
    !v || String(v).length >= 8 || "Password must be at least 8 characters.",
  positiveNumber: (v) =>
    !v || Number(v) > 0 || "Enter a number greater than zero.",
  weightKg: (v) =>
    !v ||
    (Number(v) > 0 && Number(v) <= 100000) ||
    "Enter a weight between 1 and 100,000 kg.",
  futureDate: (v) =>
    !v ||
    new Date(v) >= new Date(new Date().toDateString()) ||
    "Date must be today or later.",
};
export function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim());
}
export function isPhone(v) {
  const c = String(v || "").replace(/[\s-]/g, "");
  return (
    /^(\+234|0)[789][01]\d{8}$/.test(c) ||
    /^\+?[0-9()]{7,17}$/.test(String(v || "").trim())
  );
}
export function isIdentifier(v) {
  if (!v || !String(v).trim()) return "Enter your email or phone number.";
  if (isEmail(v) || isPhone(v)) return true;
  return "Enter a valid email address or phone number, e.g. adaeze@example.ng or 0803 000 0000.";
}
export function normalizePhone(v) {
  let c = String(v || "").replace(/[\s-]/g, "");
  if (/^0[789][01]\d{8}$/.test(c)) return "+234" + c.slice(1);
  return c;
}
export function passwordChecks(pw) {
  const s = String(pw || "");
  return [
    { id: "length", label: "At least 8 characters", ok: s.length >= 8 },
    { id: "upper", label: "An uppercase letter (A–Z)", ok: /[A-Z]/.test(s) },
    { id: "lower", label: "A lowercase letter (a–z)", ok: /[a-z]/.test(s) },
    { id: "number", label: "A number (0–9)", ok: /[0-9]/.test(s) },
    { id: "symbol", label: "A symbol (! @ # $ …)", ok: /[^A-Za-z0-9]/.test(s) },
  ];
}
export function passwordScore(pw) {
  const checks = passwordChecks(pw);
  const passed = checks.filter((c) => c.ok).length;
  // Score 0–4: length is required, plus variety. Weak if <8 chars.
  if (!pw) return { score: 0, label: "", checks, passed };
  if (String(pw).length < 8)
    return { score: 1, label: "Too short", checks, passed };
  if (passed <= 2) return { score: 2, label: "Weak", checks, passed };
  if (passed === 3) return { score: 3, label: "Fair", checks, passed };
  if (passed === 4) return { score: 4, label: "Strong", checks, passed };
  return { score: 5, label: "Very strong", checks, passed };
}
export function passwordStrengthError(pw) {
  if (!pw) return "Enter a password.";
  if (String(pw).length < 8) return "Password must be at least 8 characters.";
  const { passed } = passwordScore(pw);
  if (passed < 3)
    return "Use a stronger password — mix uppercase, lowercase, numbers and symbols.";
  return true;
}
export function validateField(value, validators = []) {
  for (const fn of validators) {
    const r = fn(value);
    if (r !== true) return r;
  }
  return true;
}
export function validateForm(formEl, schema) {
  const data = Object.fromEntries(new FormData(formEl).entries());
  const errors = {};
  for (const [field, validators] of Object.entries(schema)) {
    const msg = validateField(data[field], validators);
    if (msg !== true) errors[field] = msg;
  }
  return { valid: Object.keys(errors).length === 0, errors, data };
}
export function showFieldErrors(formEl, errors) {
  formEl
    .querySelectorAll(".field")
    .forEach((f) => f.classList.remove("field--invalid"));
  formEl.querySelectorAll(".field__error").forEach((e) => e.remove());
  for (const [field, msg] of Object.entries(errors)) {
    const input = formEl.querySelector(`[name="${field}"]`);
    if (!input) continue;
    const wrap = input.closest(".field");
    if (!wrap) continue;
    wrap.classList.add("field--invalid");
    const el = document.createElement("p");
    el.className = "field__error";
    el.setAttribute("role", "alert");
    el.textContent = msg;
    wrap.appendChild(el);
  }
}
export function clearFieldErrors(formEl) {
  formEl
    .querySelectorAll(".field")
    .forEach((f) => f.classList.remove("field--invalid"));
  formEl.querySelectorAll(".field__error").forEach((e) => e.remove());
}
