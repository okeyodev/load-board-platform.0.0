# Frontend environment configuration

The browser configuration is public application metadata, not a secret store. Never put payment keys, signing keys, credentials, or private API tokens in frontend variables or generated JavaScript.

## Development

The source `js/core/runtime-config.js` enables the mock adapter only on `localhost`, `127.0.0.1`, and `::1`. Serve the project over HTTP; opening files with `file://` is unsupported. The runtime config throws if mock mode is enabled on a non-local host.

## Production build variables

Set these variables in the CI/build environment before running `node scripts/build-static.mjs`. The script writes the selected values into the generated `dist/js/core/runtime-config.js`. It does not read `.env` files.

| Variable                        | Default     | Requirements                                                                                                            |
| ------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| `LOADBOARD_API_BASE`            | `/api/v1`   | Prefer a same-origin path. Absolute URLs must use HTTPS and contain no credentials.                                     |
| `LOADBOARD_REALTIME_EVENTS_URL` | empty       | Leave empty until the backend approves an event endpoint. If set, it must be a same-origin path beginning with one `/`. |
| `LOADBOARD_REALTIME_TRANSPORT`  | `websocket` | `websocket` or `sse`.                                                                                                   |
| `LOADBOARD_REALTIME_POLLING_MS` | `30000`     | Integer from 5000 to 300000 milliseconds.                                                                               |
| `LOADBOARD_USE_MOCK`            | unset       | A value of `true` makes the production build fail. Mock mode is never included in the production build.                 |

Example in PowerShell:

```powershell
$env:LOADBOARD_API_BASE = "/api/v1"
$env:LOADBOARD_REALTIME_EVENTS_URL = ""
$env:LOADBOARD_REALTIME_TRANSPORT = "websocket"
$env:LOADBOARD_REALTIME_POLLING_MS = "30000"
node scripts/build-static.mjs
```

The variables above are public configuration and must not contain credentials. Configure backend/payment secrets only in the backend's secret manager. Cross-origin API hosting requires a reviewed CORS and cookie design; an HTTPS API URL alone does not configure either.

## Build verification

Inspect `dist/js/core/runtime-config.js` and confirm `useMock` is `false`. The production build excludes `js/core/mock-adapter.js`, `js/auth/login-mock.js`, and `js/data/mock/`. Do not deploy the source tree as a substitute for the production build.
