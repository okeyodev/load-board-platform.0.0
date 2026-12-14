# Authentication & Role-Based Access — Prompt 04

## Principle: backend is the authority

- Frontend stores **NO** tokens, passwords, or role values in `localStorage` / `sessionStorage`.
- Frontend keeps only an **in-memory** copy of what `GET /auth/me` returned, and uses it **only** for navigation labels / which dashboard link to show.
- Every protected page calls `requireAuth({ app })` which re-validates via `GET /auth/me`. A tampered browser value cannot grant access — the backend re-checks on every request.
- Production auth = HttpOnly session cookie (`credentials: "include"`), server password hashing, server permission checks, server-sent email/SMS.

## Pages

| Page                        | Purpose                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| `auth/login.html`           | Email-or-phone + password, Remember me, forgot link, invitation note, demo fill (mock only)   |
| `auth/register.html`        | **Customer only** — Individual / Business, full name, email, phone, password + confirm, terms |
| `auth/forgot-password.html` | Request reset — always generic success (does not reveal if account exists)                    |
| `auth/reset-password.html`  | Set new password from `?token=` — backend validates token                                     |
| `auth/verify-account.html`  | Two modes: 6-digit code **or** invitation acceptance (`?invite=`)                             |
| `auth/access-denied.html`   | Explains why, shows signed-in user + their dashboard, sign-out / sign-in-as-different         |

## Roles → dashboard (frontend navigation only)

| Role(s)                                                                | Dashboard               |
| ---------------------------------------------------------------------- | ----------------------- |
| `customer`, `customer_admin`, `customer_employee`, `customer_receiver` | `customer/index.html`   |
| `broker`, `operations`, `dispatcher`, `customer_support`               | `operations/index.html` |
| `management`, `finance`, `super_admin`                                 | `management/index.html` |
| `driver`                                                               | `driver/index.html`     |

`super_admin` may open all apps in the frontend gate; backend still enforces per-endpoint permissions. See `js/core/permissions.js` (`canAccessApp`, `hasPermission`).
Existing sessions that still return the retired `fleet_manager` role are normalized to `operations` by the frontend. Production backends must migrate stored role grants and authorize Operations for fleet endpoints before removing the legacy role.

## Guards

- `js/components/loader-page.js` — `initAppPage({ app })` and `initDriverPage()` call `requireAuth({ app })` before loading header/sidebar.
- All `customer/*` → `app:"customer"`, `operations/*` → `app:"operations"`, `management/*` → `app:"management"`, `driver/*` → `app:"driver"`.
- No session → `login.html?next=<encoded path>` (or `?expired=1&next=…` on 401).
- Wrong role → `access-denied.html?reason=forbidden&app=<app>&next=<path>`.
- Session watch: every 5 min re-validates via `GET /auth/me`; on 401 → `login.html?expired=1`.

## API contract (frontend → backend)

```
POST /auth/login           { identifier, password, rememberMe } -> { user }
POST /auth/register        { customerType, fullName, email, phone, password, companyName } -> { needsVerification, email }
POST /auth/forgot-password { identifier } -> generic success
POST /auth/reset-password  { token, password } -> success
POST /auth/verify          { email, code } | { token } -> { verified }
POST /auth/verify/resend   { email } -> success
GET  /auth/invite?token=   -> { email, role, organisation, invitedBy }
POST /auth/accept-invite   { inviteToken, fullName, email, phone, password } -> { user }
GET  /auth/me              -> { user } | 401 SESSION_EXPIRED
POST /auth/logout          -> success (clears HttpOnly cookie server-side)
```

All via `js/core/api.js` with `credentials:"include"`. No `Authorization` header from JS storage.

## Invitation / provisioning

- **No self-registration** for Staff / Operations / Management / Driver. Those accounts are created by admin invitation only.
- Invite flow: admin sends link → `verify-account.html?invite=<token>` → shows role + organisation → invited user sets name + password → `POST /auth/accept-invite` → redirect to `login.html?verified=1`.
- Registration page and login page both state this explicitly and link to invitation acceptance.

## Validation (frontend mirrors backend; backend re-validates)

- Identifier: valid email **or** phone (`0803 000 0000`, `+234 803 000 0000`, or international `+…`).
- Phone: Nigerian pattern `^(\+234|0)[789][01]\d{8}$` + international fallback.
- Password: ≥8 chars, strength meter (length + upper + lower + number + symbol), must pass ≥3 of 5 checks. Confirm must match.
- All forms: inline field errors, form-level alert (`role="alert"`), preserve identifier on error, clear password on error, button loading spinner + disabled while awaiting backend, success panel / redirect on success.
- Password visibility: Show/Hide toggle on every password field, focus returned to input.

## Session expiration

- `GET /auth/me` 401 → `handleSessionExpired()` → `login.html?expired=1&next=…` with “Your session expired. Please sign in again.”
- `ApiError` 401 anywhere → same message via `js/core/errors.js` (`toUserMessage`).
- Mock session expires after 60 minutes (simulated backend).

## Mock vs production — DO NOT SHIP MOCK AS AUTH

- `CONFIG.useMock=true` (Prompt 01 foundation) → `js/core/mock-adapter.js` **simulates** the backend so the frontend can be tested without a backend.
- Mock accepts only demo accounts (`Demo1234!`), verification code `123456`, reset token `DEMO-RESET-1234`, invite tokens `INV-OPS-1234` / `INV-DRV-1234` / `INV-MGMT-1234`. All labelled “Development mode — mock only” in the UI.
- Mock session persistence uses a single opaque session key in `sessionStorage` **inside the mock backend only**, to simulate an HttpOnly cookie across MPA page loads. The frontend never reads it and never trusts it for authorization — it always calls `GET /auth/me`.
- **Production:** set `CONFIG.useMock=false`, point `CONFIG.apiBase` at the real backend, implement the endpoints above with HttpOnly cookies, bcrypt/argon2, rate-limiting, email/SMS delivery, and server-side permission checks. Remove / ignore demo credentials — they do nothing when `useMock=false`.

## How to test (development, `python3 -m http.server`)

1. `auth/register.html` → create customer → `verify-account.html?email=…` → code `123456` → `login.html?verified=1`.
2. `auth/login.html` → Customer demo `adaeze@example.ng` / `Demo1234!` → lands on `customer/index.html`. Try pasting `operations/index.html` in the address bar → `access-denied.html` (customer cannot open operations).
3. Operations demo `ops@loadboard.ng` → `operations/index.html`, including fleet, driver, maintenance and fuel management. Management `mgmt@loadboard.ng` → `management/index.html`. Driver `musa@loadboard.ng` → `driver/index.html`.
4. Unauthenticated: open `customer/index.html` directly → `login.html?next=…` → after login → back to requested page (if role allows) else own dashboard.
5. `auth/forgot-password.html` → any identifier → generic success → `auth/reset-password.html?token=DEMO-RESET-1234` → new password → `login.html?reset=1`.
6. `auth/verify-account.html?invite=INV-DRV-1234` → set password → `login.html?verified=1` → sign in with invited email.
7. Logout from any app header → `login.html?loggedout=1`, session cleared, `GET /auth/me` → 401.
8. Session expiry: in mock, wait 60 min or clear the mock session via logout; next protected page → `login.html?expired=1`.

## Files changed in Prompt 04

- `css/auth.css` (new), `auth/*.html` (6 pages), `js/auth/*.js` (7 modules incl. `shared.js`)
- `js/core/auth.js`, `js/core/api.js`, `js/core/validation.js`, `js/core/mock-adapter.js`
- `js/components/loader-page.js`, `components/driver/header.html`, all `customer|operations|management|driver/*.html` guards
- Previous Prompt 03 header + goods-grid fixes preserved.
