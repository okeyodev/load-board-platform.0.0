// js/public/contact.js — Contact form: validation, preserved input, success state (demo — no backend send in foundation).
import {
  validateForm,
  showFieldErrors,
  clearFieldErrors,
  RULES,
} from "../core/validation.js";
import { toast } from "../core/notifications.js";
document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("#contact-form");
  if (!form) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearFieldErrors(form);
    const { valid, errors } = validateForm(form, {
      name: [RULES.required],
      email: [RULES.required, RULES.email],
      phone: [RULES.phone],
      message: [RULES.required],
    });
    if (!valid) {
      showFieldErrors(form, errors);
      return;
    }
    const out = document.querySelector("#contact-success");
    if (out) {
      out.classList.remove("hidden");
      out.scrollIntoView({ behavior: "smooth" });
    }
    toast("Message received. We will reply within one business day (demo).");
  });
});
