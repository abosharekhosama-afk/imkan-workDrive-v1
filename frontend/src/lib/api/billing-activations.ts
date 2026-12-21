export * from "./billing";
import { getApiBaseUrl } from "./client";
export function getApiBaseUrlSafe(): string {
  try { return getApiBaseUrl(); } catch { return ""; }
}
