import { CONFIG } from "./config.js";
import { logError } from "./errors.js";

export function subscribeToUpdates({
  poll,
  onUpdate,
  onError = (error) => logError(error, "realtime updates"),
  intervalMs = CONFIG.realtime.fallbackPollingMs,
}) {
  if (typeof poll !== "function" || typeof onUpdate !== "function")
    throw new TypeError(
      "Realtime updates require poll and onUpdate functions.",
    );

  let stopped = false,
    inFlight = false,
    connection = null,
    timer = null,
    lastSnapshot;
  let failureCount = 0;
  const reportError = (error) => onError(error);
  const emit = (value) => Promise.resolve(onUpdate(value)).catch(reportError);
  const schedulePoll = (delay) => {
    if (stopped || timer !== null) return;
    timer = window.setTimeout(() => {
      timer = null;
      pollOnce();
    }, delay);
  };
  const pollOnce = async () => {
    if (stopped || inFlight) return;
    if (document.visibilityState === "hidden") {
      schedulePoll(intervalMs);
      return;
    }
    inFlight = true;
    try {
      const value = await poll();
      const snapshot = JSON.stringify(value);
      if (snapshot !== lastSnapshot) {
        lastSnapshot = snapshot;
        emit(value);
      }
      failureCount = 0;
      schedulePoll(intervalMs);
    } catch (error) {
      failureCount = Math.min(failureCount + 1, 5);
      reportError(error);
      schedulePoll(Math.min(intervalMs * 2 ** failureCount, 300000));
    } finally {
      inFlight = false;
    }
  };

  const startPolling = () => {
    if (connection) {
      connection.close();
      connection = null;
    }
    pollOnce();
  };
  const eventsUrl = CONFIG.useMock ? "" : CONFIG.realtime.eventsUrl;
  if (eventsUrl) {
    try {
      const url = new URL(eventsUrl, location.origin);
      if (url.origin !== location.origin)
        throw new Error(
          "Realtime connections must use the same origin as the API.",
        );
      const receive = (raw) => {
        try {
          emit(JSON.parse(raw));
        } catch (error) {
          reportError(error);
        }
      };
      if (
        CONFIG.realtime.transport === "sse" &&
        typeof EventSource !== "undefined"
      ) {
        connection = new EventSource(url.toString(), { withCredentials: true });
        connection.onmessage = (event) => receive(event.data);
        connection.onerror = startPolling;
      } else if (
        CONFIG.realtime.transport === "websocket" &&
        typeof WebSocket !== "undefined"
      ) {
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        connection = new WebSocket(url.toString());
        connection.onmessage = (event) => receive(event.data);
        connection.onerror = startPolling;
        connection.onclose = () => {
          if (!stopped) startPolling();
        };
      } else {
        throw new Error(
          "The configured realtime transport is not supported by this browser.",
        );
      }
    } catch (error) {
      reportError(error);
      startPolling();
    }
  } else startPolling();

  const onVisibilityChange = () => {
    if (document.visibilityState !== "visible" || connection) return;
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    schedulePoll(0);
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer !== null) window.clearTimeout(timer);
    if (connection) connection.close();
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
  return stop;
}
