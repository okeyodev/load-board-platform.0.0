// js/auth/register.js — Customer registration ONLY. Staff / Driver / Management use invitations.
import {
  RULES,
  validateForm,
  showFieldErrors,
  clearFieldErrors,
  isEmail,
  isPhone,
  passwordStrengthError,
  passwordScore,
} from "../core/validation.js";
import { register } from "../core/auth.js";
import {
  showAlert,
  hideAlert,
  setLoading,
  bindPasswordToggle,
  bindStrength,
  bindMockBanner,
} from "./shared.js";
document.addEventListener("DOMContentLoaded", () => {
  bindPasswordToggle();
  bindMockBanner();
  const form = document.querySelector("#register-form");
  if (!form) return;
  const alertEl = document.querySelector("[data-form-alert]");
  const submitBtn = form.querySelector('[type="submit"]');
  const typeSel = form.querySelector('[name="customerType"]');
  const companyWrap = document.querySelector("[data-company-fields]");
  const toggleCompany = () => {
    if (companyWrap) companyWrap.hidden = typeSel?.value !== "Business";
  };
  typeSel?.addEventListener("change", toggleCompany);
  toggleCompany();
  bindStrength(
    form.querySelector('[name="password"]'),
    document.querySelector("[data-strength-fill]"),
    document.querySelector("[data-strength-label]"),
    document.querySelector("[data-strength-checks]"),
  );
  // Live confirm check
  const confirmEl = form.querySelector('[name="confirmPassword"]');
  confirmEl?.addEventListener("input", () => {
    const pw = form.querySelector('[name="password"]').value;
    confirmEl.setCustomValidity(
      confirmEl.value && confirmEl.value !== pw
        ? "Passwords do not match."
        : "",
    );
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideAlert(alertEl);
    clearFieldErrors(form);
    const errors = {};
    const data = Object.fromEntries(new FormData(form).entries());
    if (!data.fullName?.trim()) errors.fullName = "Enter your full name.";
    if (!isEmail(data.email)) errors.email = "Enter a valid email address.";
    if (!isPhone(data.phone))
      errors.phone =
        "Enter a valid phone number, e.g. 0803 000 0000 or +234 803 000 0000.";
    const pwErr = passwordStrengthError(data.password);
    if (pwErr !== true) errors.password = pwErr;
    if (!data.confirmPassword)
      errors.confirmPassword = "Confirm your password.";
    else if (data.confirmPassword !== data.password)
      errors.confirmPassword = "Passwords do not match.";
    if (data.customerType === "Business" && !data.companyName?.trim())
      errors.companyName = "Enter your company name.";
    if (!form.querySelector('[name="terms"]')?.checked)
      errors.terms =
        "You must accept the Terms and Privacy Policy to continue.";
    if (Object.keys(errors).length) {
      showFieldErrors(form, errors);
      showAlert(alertEl, "Please fix the highlighted fields.", "error");
      return;
    }
    setLoading(submitBtn, true, "Creating account…");
    try {
      await register({
        customerType: data.customerType,
        fullName: String(data.fullName).trim(),
        email: String(data.email).trim(),
        phone: String(data.phone).trim(),
        password: data.password,
        companyName: String(data.companyName || "").trim(),
      });
      location.href = `verify-account.html?email=${encodeURIComponent(String(data.email).trim())}&registered=1`;
    } catch (err) {
      showAlert(
        alertEl,
        err?.message || "Could not create your account. Try again.",
        "error",
      );
    } finally {
      setLoading(submitBtn, false);
    }
  });
});
