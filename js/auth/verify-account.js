// js/auth/verify-account.js — Two modes: (1) verification code, (2) invitation acceptance.
// Invited staff / driver / management set their password here. No self-registration for those roles.
import {
  getInvite,
  acceptInvite,
  verifyAccount,
  resendVerification,
} from "../core/auth.js";
import { passwordStrengthError, isEmail } from "../core/validation.js";
import {
  showAlert,
  hideAlert,
  setLoading,
  bindPasswordToggle,
  bindStrength,
  qs,
  startCountdown,
} from "./shared.js";
document.addEventListener("DOMContentLoaded", async () => {
  bindPasswordToggle();
  const alertEl = document.querySelector("[data-form-alert]");
  const inviteToken = qs("invite");
  const emailParam = qs("email");
  const tokenParam = qs("token");
  const codeSection = document.querySelector("[data-code-section]");
  const inviteSection = document.querySelector("[data-invite-section]");
  const inviteInfo = document.querySelector("[data-invite-info]");
  if (qs("registered") === "1")
    showAlert(
      alertEl,
      "Account created. Enter the 6-digit code sent to your email or phone.",
      "success",
    );
  // Token-link mode (email verification link)
  if (tokenParam && !inviteToken) {
    try {
      await verifyAccount({ token: tokenParam });
      location.href = "login.html?verified=1";
      return;
    } catch (err) {
      showAlert(
        alertEl,
        err?.message || "This verification link is invalid or has expired.",
        "error",
      );
    }
  }
  if (inviteToken) {
    if (codeSection) codeSection.hidden = true;
    if (inviteSection) inviteSection.hidden = false;
    bindStrength(
      document.querySelector('[name="invitePassword"]'),
      document.querySelector("[data-invite-strength-fill]"),
      document.querySelector("[data-invite-strength-label]"),
      document.querySelector("[data-invite-strength-checks]"),
    );
    try {
      const inv = await getInvite(inviteToken);
      if (inviteInfo)
        inviteInfo.innerHTML = `You were invited as <strong>${inv.role}</strong> for <strong>${inv.organisation}</strong>. Invited by ${inv.invitedBy}.`;
      const emailEl = document.querySelector('[name="inviteEmail"]');
      if (emailEl) emailEl.value = inv.email || "";
    } catch (err) {
      showAlert(
        alertEl,
        err?.message || "This invitation is invalid or has expired.",
        "error",
      );
      if (inviteSection) inviteSection.hidden = true;
      return;
    }
    const inviteForm = document.querySelector("#invite-form");
    inviteForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      hideAlert(alertEl);
      const fd = Object.fromEntries(new FormData(inviteForm).entries());
      if (!String(fd.fullName || "").trim()) {
        showAlert(alertEl, "Enter your full name.", "error");
        return;
      }
      const pwErr = passwordStrengthError(fd.invitePassword);
      if (pwErr !== true) {
        showAlert(alertEl, pwErr, "error");
        return;
      }
      if (fd.invitePassword !== fd.inviteConfirm) {
        showAlert(alertEl, "Passwords do not match.", "error");
        return;
      }
      const btn = inviteForm.querySelector('[type="submit"]');
      setLoading(btn, true, "Accepting invitation…");
      try {
        await acceptInvite({
          inviteToken,
          fullName: String(fd.fullName).trim(),
          email: String(fd.inviteEmail || "").trim(),
          phone: String(fd.invitePhone || "").trim(),
          password: fd.invitePassword,
        });
        location.href = "login.html?verified=1&invited=1";
      } catch (err2) {
        showAlert(
          alertEl,
          err2?.message || "Could not accept this invitation.",
          "error",
        );
      } finally {
        setLoading(btn, false);
      }
    });
    return;
  }
  // Code mode (default)
  if (codeSection) codeSection.hidden = false;
  const emailEl = document.querySelector('[name="email"]');
  if (emailEl && emailParam) emailEl.value = emailParam;
  const codeForm = document.querySelector("#verify-form");
  codeForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideAlert(alertEl);
    const fd = Object.fromEntries(new FormData(codeForm).entries());
    if (!isEmail(fd.email)) {
      showAlert(alertEl, "Enter a valid email address.", "error");
      return;
    }
    if (!/^\d{6}$/.test(String(fd.code || "").trim())) {
      showAlert(alertEl, "Enter the 6-digit verification code.", "error");
      return;
    }
    const btn = codeForm.querySelector('[type="submit"]');
    setLoading(btn, true, "Verifying…");
    try {
      await verifyAccount({
        email: String(fd.email).trim(),
        code: String(fd.code).trim(),
      });
      location.href = "login.html?verified=1";
    } catch (err) {
      showAlert(
        alertEl,
        err?.message || "That code is incorrect or has expired.",
        "error",
      );
    } finally {
      setLoading(btn, false);
    }
  });
  const resendBtn = document.querySelector("[data-resend]");
  resendBtn?.addEventListener("click", async () => {
    const email = document.querySelector('[name="email"]')?.value || "";
    if (!isEmail(email)) {
      showAlert(alertEl, "Enter your email address first.", "error");
      return;
    }
    try {
      await resendVerification({ email });
      showAlert(
        alertEl,
        "A new code was sent. Check your email and SMS.",
        "success",
      );
      startCountdown(resendBtn, 60, "Resend code");
    } catch (err) {
      showAlert(alertEl, err?.message || "Could not resend the code.", "error");
    }
  });
});
