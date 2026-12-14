const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const isLocalDevelopment =
  typeof location !== "undefined" && localHosts.has(location.hostname);

export const RUNTIME_CONFIG = Object.freeze({
  apiBase: "/api/v1",
  useMock: isLocalDevelopment,
  mockLatencyMs: 350,
  realtime: Object.freeze({
    transport: "websocket",
    eventsUrl: "",
    fallbackPollingMs: 30000,
  }),
});
