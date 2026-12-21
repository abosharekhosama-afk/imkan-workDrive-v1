import { accessCookieMaxAgeSec, assertSecureApiUrl, isAccessTokenExpired } from "../session-refresh-logic.ts";

export class ApiError extends Error {
  status: number;
  code?: string;
  /** Seconds from the response `Retry-After` header, when the server sent one. */
  retryAfter?: number;

  constructor(status: number, message: string, code?: string, retryAfter?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    if (code) this.code = code;
    if (retryAfter !== undefined) this.retryAfter = retryAfter;
  }
}

/** Parse a `Retry-After` header (delta-seconds or HTTP-date) into seconds. */
export function parseRetryAfter(header: string | null | undefined, nowMs = Date.now()): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const when = Date.parse(trimmed);
  if (Number.isFinite(when)) return Math.max(0, Math.ceil((when - nowMs) / 1000));
  return undefined;
}

/** Transient statuses worth retrying for idempotent reads. */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503;
}

/** Only safe reads are auto-retried; mutations are never replayed. */
export function isIdempotentReadMethod(method: string | undefined): boolean {
  const normalized = (method ?? "GET").toUpperCase();
  return normalized === "GET" || normalized === "HEAD";
}

export const API_MAX_RETRIES = 2;
const RETRY_BASE_MS = 300;
const RETRY_MAX_MS = 10_000;

/**
 * Delay before retry `attempt` (0-based): the server's Retry-After wins
 * (capped so a page never hangs on an extreme value), otherwise exponential
 * backoff (300ms, 600ms) plus up to 250ms of jitter to de-synchronise tabs.
 */
export function retryDelayMs(
  attempt: number,
  retryAfterSec?: number,
  random: () => number = Math.random,
): number {
  if (retryAfterSec !== undefined && Number.isFinite(retryAfterSec)) {
    return Math.min(RETRY_MAX_MS, Math.max(0, retryAfterSec * 1000));
  }
  const backoff = RETRY_BASE_MS * 2 ** attempt;
  return Math.min(RETRY_MAX_MS, backoff + Math.floor(random() * 250));
}

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Resolve the public backend origin used by the browser.
 *
 * NEXT_PUBLIC_API_URL is the preferred production variable. The older
 * NEXT_PUBLIC_API_BASE_URL remains supported for compatibility.
 * A same-origin Vercel URL is never a valid backend URL for this app's
 * split frontend/backend deployment, so it is rejected instead of silently
 * sending API POSTs such as /auth/signup to the Next.js frontend.
 */
export function getApiBaseUrl(): string {
  const preferred = process.env.NEXT_PUBLIC_API_URL?.trim();
  const legacy = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const configured = preferred || legacy;

  if (!configured) {
    if (typeof window === "undefined") return "http://localhost:3001";
    throw new Error(
      "Backend API URL is not configured. Set NEXT_PUBLIC_API_URL in the Vercel project settings."
    );
  }

  const normalized = configured.replace(/\/+$/, "");
  // All API traffic must be encrypted: refuse http backends in production
  // (and on https pages, where they would be mixed content anyway).
  assertSecureApiUrl(normalized, {
    production: process.env.NODE_ENV === "production",
    pageProtocol: typeof window !== "undefined" ? window.location.protocol : undefined,
  });

  if (typeof window !== "undefined") {
    try {
      const configuredUrl = new URL(normalized, window.location.origin);
      const currentOrigin = window.location.origin.replace(/\/+$/, "");

      if (configuredUrl.origin === currentOrigin) {
        throw new Error(
          "Backend API URL points to the frontend origin. Set NEXT_PUBLIC_API_URL to the deployed NestJS/Render backend URL."
        );
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Backend API URL points")) {
        throw error;
      }
      // Preserve the configured value so fetch can report an actionable URL error.
    }
  }

  return normalized;
}

export async function getAccessToken(): Promise<string | null> {
  // 1. Browser: localStorage is the source of truth; cookie is a same-origin mirror for new tabs.
  if (typeof window !== "undefined") {
    const primary = window.localStorage.getItem("workdrive_access_token");
    if (primary) {
      // Mirror to cookie for new tabs, but never extend it past the JWT expiry.
      try {
        const isSecure = window.location.protocol === "https:" ? "; Secure" : "";
        document.cookie = `workdrive_access_token=${encodeURIComponent(primary)}; path=/; max-age=${accessCookieMaxAgeSec(primary)}; SameSite=Lax${isSecure}`;
      } catch { /* noop */ }
      return primary;
    }

    const match = document.cookie.match(new RegExp("(^| )workdrive_access_token=([^;]+)"));
    if (match) {
      const cookieToken = decodeURIComponent(match[2]);
      try { window.localStorage.setItem("workdrive_access_token", cookieToken); } catch { /* noop */ }
      return cookieToken;
    }

    return window.localStorage.getItem("access_token") || window.localStorage.getItem("token");
  }

  // 2. إذا كان الكود يعمل على السيرفر (Server-side / SSR)
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    const tokenCookie = cookieStore.get("workdrive_access_token")?.value;
    return tokenCookie ?? process.env.NEXT_PUBLIC_DEV_JWT ?? null;
  } catch {
    return process.env.NEXT_PUBLIC_DEV_JWT ?? null;
  }
}

let refreshInFlight: Promise<string | null> | null = null;

async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const { refreshSession } = await import("./auth");
      const result = await refreshSession();
      return result?.access_token ?? null;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

function parseApiError(response: Response, rawBody: string): ApiError {
  let message = rawBody;
  let code: string | undefined;
  try {
    const parsed = JSON.parse(rawBody) as { message?: unknown; code?: unknown; error?: unknown };
    if (parsed && typeof parsed.message === "object" && parsed.message && !Array.isArray(parsed.message)) {
      const nested = parsed.message as { message?: unknown; code?: unknown };
      if (typeof nested.message === "string" && nested.message.length > 0) message = nested.message;
      if (typeof nested.code === "string" && nested.code.length > 0) code = nested.code;
    } else if (typeof parsed.message === "string" && parsed.message.length > 0) {
      message = parsed.message;
    }
    if (typeof parsed.code === "string" && parsed.code.length > 0) code = parsed.code;
  } catch {
    // Preserve the original plain-text response body.
  }
  return new ApiError(
    response.status,
    message,
    code,
    parseRetryAfter(response.headers.get("retry-after")),
  );
}

async function parseApiSuccess<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json") && !contentType.includes("application/problem+json")) {
    throw new ApiError(502, "WORKFLOW_API_INVALID_RESPONSE");
  }
  return (await response.json()) as T;
}

/**
 * In-flight GET dedupe: identical concurrent reads (same path, headers and
 * tenant token) share one network request instead of stampeding the API on
 * page open, where sidebar/auth-gate/file-browser all ask for the same data.
 * Entries live only while the request is in flight — this is not a cache.
 */
const inFlightGets = new Map<string, Promise<unknown>>();

function dedupeKey(path: string, init: RequestInit, token: string): string {
  const headers = new Headers(init.headers);
  headers.delete("Authorization");
  const headerPart = [...headers.entries()].sort(([a], [b]) => a.localeCompare(b)).join("\n");
  return `${(init.method ?? "GET").toUpperCase()} ${path}\n${token}\n${headerPart}`;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let token = await getAccessToken();

  // Expired/near-expiry access token — refresh BEFORE firing the request so
  // page-open data calls don't error first and retry second.
  if (token && isAccessTokenExpired(token) && !path.startsWith("/auth/")) {
    token = (await tryRefreshAccessToken()) ?? token;
  }

  // No access token — try silent refresh before failing hard.
  if (!token) {
    token = await tryRefreshAccessToken();
  }
  if (!token) {
    throw new ApiError(401, "UNAUTHENTICATED");
  }

  const execute = () => executeApiRequest<T>(path, init, token);

  // Dedupe only plain reads: a caller-supplied AbortSignal or body means the
  // request is not safely shareable with other callers.
  const dedupable = isIdempotentReadMethod(init.method) && !init.signal && !init.body;
  if (!dedupable) return execute();

  const key = dedupeKey(path, init, token);
  const existing = inFlightGets.get(key);
  if (existing) return existing as Promise<T>;
  const promise = execute().finally(() => {
    if (inFlightGets.get(key) === promise) inFlightGets.delete(key);
  });
  inFlightGets.set(key, promise);
  return promise;
}

async function executeApiRequest<T>(path: string, init: RequestInit, initialToken: string): Promise<T> {
  let token = initialToken;
  const buildHeaders = (accessToken: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    // FormData must keep the browser-generated multipart boundary.
    // Setting application/json here breaks version uploads and any multipart POST.
    const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (init.body && !isFormData && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (isFormData && headers.has("Content-Type")) {
      headers.delete("Content-Type");
    }
    return headers;
  };

  const fetchOnce = async (): Promise<Response> => {
    let response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers: buildHeaders(token),
    });

    // Expired access token: rotate via refresh token once, then retry the
    // request. This is the only automatic replay a mutation ever gets.
    if (response.status === 401 && !path.startsWith("/auth/")) {
      const refreshed = await tryRefreshAccessToken();
      if (refreshed) {
        token = refreshed;
        response = await fetch(`${getApiBaseUrl()}${path}`, {
          ...init,
          headers: buildHeaders(refreshed),
        });
      }
    }
    return response;
  };

  // Idempotent reads retry transient failures (429/502/503, network) at most
  // twice, honouring Retry-After; mutations surface the first failure.
  const maxRetries = isIdempotentReadMethod(init.method) ? API_MAX_RETRIES : 0;
  for (let attempt = 0; ; attempt += 1) {
    let response: Response;
    try {
      response = await fetchOnce();
    } catch (error) {
      if (attempt >= maxRetries || isAbortError(error) || init.signal?.aborted) throw error;
      await sleep(retryDelayMs(attempt));
      continue;
    }

    if (response.ok) return parseApiSuccess<T>(response);

    const apiError = parseApiError(response, await response.text());
    if (attempt >= maxRetries || !isRetryableStatus(response.status)) throw apiError;
    await sleep(retryDelayMs(attempt, apiError.retryAfter));
  }
}

export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function redirectToLoginOnExpiredSession(error: unknown): boolean {
  if (!isUnauthorizedError(error)) return false;
  if (typeof window !== "undefined" && !window.location.pathname.startsWith("/auth")) {
    const next = `${window.location.pathname}${window.location.search}`;
    window.location.href = `/auth/login?next=${encodeURIComponent(next)}`;
  }
  return true;
}
