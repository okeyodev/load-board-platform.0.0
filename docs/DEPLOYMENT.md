# Static frontend deployment

## Status

The frontend is a static multi-page application; it has no bundler or package-manager build. `node scripts/build-static.mjs` produces the deployable static asset tree in `dist/`, disables mock mode, and omits mock adapters and data. This prepares the frontend assets only. It does not provide or certify a backend, payment integration, hosting security, monitoring, or production business workflows.

## Build and publish

1. Use a supported current Node.js LTS release.
2. Set reviewed public environment values as described in [Environment configuration](./ENVIRONMENT.md). Do not set `LOADBOARD_USE_MOCK=true`.
3. Ensure `dist/` does not already exist. The build intentionally refuses to overwrite an existing output.
4. Run `node scripts/build-static.mjs`.
5. Verify the generated runtime config has `useMock: false`; confirm no mock adapter/data files are present.
6. Publish the contents of `dist/` to the static host at the site root over HTTPS. This is a real multi-page application: configure the host to serve the requested `.html` file and do not rewrite every missing path to the homepage.
7. Route `/api/v1/*` to the approved API service on the same origin. Configure websocket upgrade routing only if a backend-approved realtime endpoint is enabled.
8. Complete the release smoke checks below and obtain backend, security, and operations approval before accepting production traffic.

The build creates `dist/` only when that directory is absent; move or remove only that specific old build directory before rebuilding. The output is not minified or bundled.

## Hosting and HTTP requirements

- Enforce HTTPS and redirect HTTP to HTTPS. Enable HSTS only after all covered hosts are HTTPS-ready.
- Serve JavaScript as a JavaScript MIME type, SVG as `image/svg+xml`, and the driver manifest as `application/manifest+json` or `application/manifest+json; charset=utf-8`.
- Use `Cache-Control: no-cache` or short revalidation for HTML and `runtime-config.js`. Static assets are not content-hashed, so do not give them a long immutable cache lifetime until a versioned asset strategy is introduced.
- Do not cache `/api/` responses in a CDN or service worker. The Driver service worker is designed to cache static resources only.
- Add `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and an appropriate `Permissions-Policy`. Allow location only where the driver explicitly invokes one-time location sharing.
- Set a restrictive Content Security Policy. Current HTML still contains inline scripts and event handlers in some pages, so begin with a reviewed `Content-Security-Policy-Report-Only` policy, remove the remaining inline code, then enforce a nonce/hash-based policy. Do not copy a policy containing broad `unsafe-inline` into production enforcement.
- Configure session cookies server-side with `Secure`, `HttpOnly`, and an approved `SameSite` policy. Do not use wildcard credentialed CORS.
- Restrict upload size/type and store documents in private object storage. The frontend is not an upload security boundary.

Security headers, TLS certificates, API routing, cookie policy, CSP reporting, rate limits, CDN behavior, and server logs must be configured and tested in the hosting/backend layers. This repository does not include a production web-server configuration.

## Release smoke checks

- Verify HTTPS, certificate chain, redirects, security headers, cache headers, MIME types, and root-relative navigation.
- Open the public homepage, all auth pages, and one representative route in Customer, Operations, Management, and Driver portals. Confirm the browser fetches production config, mock assets are not requested, and no demo account UI is shown.
- Verify API requests use the production base URL, credentials are sent only to the approved origin, login/logout/session expiry work, and denied roles remain denied by the backend.
- Test file upload validation, payment provider redirects/webhooks, real dispatch and POD state transitions, and failed/network retry paths with production-like backend services.
- Verify Driver install/offline behavior, that authenticated API data is never cached, and that queued work is only removed after backend confirmation.
- Check monitoring receives sanitized errors without passwords, session identifiers, personal data, shipment documents, or payment data.

## Operations and rollback

The frontend deployment must be coordinated with backend availability. Before release, the backend/infrastructure owners must confirm monitored API health, database backup schedule and recovery point/time objectives, disaster recovery exercises, storage retention/access policies, payment production credentials, webhook signature verification, audit retention, alert routing, and rollback ownership.

Retain the previous static asset release and its matching configuration for rollback. Roll back by restoring that exact prior release; do not combine a previous frontend with an incompatible API contract. Invalidate the Driver service-worker cache by releasing a new cache version when its static shell changes.
