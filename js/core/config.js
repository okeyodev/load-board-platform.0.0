// js/core/config.js — Single config. No secrets here. Ever.
// The build supplies environment-specific values; provider keys never belong here.
import { RUNTIME_CONFIG } from "./runtime-config.js";

const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const isLocalDevelopment =
  typeof location !== "undefined" && localHosts.has(location.hostname);
if (RUNTIME_CONFIG.useMock && !isLocalDevelopment) {
  throw new Error("The mock adapter may only be enabled on localhost.");
}

export const CONFIG = Object.freeze({
  appName: "LoadBoard",
  apiBase: RUNTIME_CONFIG.apiBase,
  useMock: RUNTIME_CONFIG.useMock,
  mockLatencyMs: RUNTIME_CONFIG.mockLatencyMs,
  defaultCurrency: "NGN",
  reportingCurrency: "NGN",
  supportedCurrencies: ["NGN", "USD", "GBP", "EUR", "GHS", "ZAR"], // ISO 4217 — DOC 01 §1.6
  defaultLocale: "en-NG",
  sessionCheckIntervalMs: 5 * 60 * 1000,
  pagination: { defaultPageSize: 20, pageSizes: [10, 20, 50, 100] },
  realtime: RUNTIME_CONFIG.realtime,
  pricingService: {
    enabled: true,
    source: "configured-pricing-service",
    label: "Configured pricing service",
    currency: "NGN",
  },
  // When pricingService.enabled is false, the quote calculator must NOT show an indicative estimate.
  // It must route the visitor to registration / full quotation instead (FRS quote rules).
});
export function isMockEnabled() {
  return CONFIG.useMock === true;
}
