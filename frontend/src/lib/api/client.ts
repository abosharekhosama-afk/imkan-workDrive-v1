import { accessCookieMaxAgeSec, assertSecureApiUrl, isAccessTokenExpired } from "../session-refresh-logic.ts";

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    if (code) this.code = code;
  }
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
  return new ApiError(response.status, message, code);
}

async function parseApiSuccess<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json") && !contentType.includes("application/problem+json")) {
    throw new ApiError(502, "WORKFLOW_API_INVALID_RESPONSE");
  }
  return (await response.json()) as T;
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

  let response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: buildHeaders(token),
  });

  // Expired access token: rotate via refresh token once, then retry the request.
  if (response.status === 401 && !path.startsWith("/auth/")) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      response = await fetch(`${getApiBaseUrl()}${path}`, {
        ...init,
        headers: buildHeaders(refreshed),
      });
    }
  }

  if (!response.ok) {
    throw parseApiError(response, await response.text());
  }

  return parseApiSuccess<T>(response);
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
