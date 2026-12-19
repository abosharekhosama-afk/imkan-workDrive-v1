/** Pure session helpers (unit-tested, no DOM side effects). */

export function readCookieValue(cookie: string, name: string): string | null {
  const match = cookie.match(new RegExp(`(?:^| )${name}=([^;]+)`));
  if (!match?.[1]) return null;
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}

export function jwtExpiryMs(token: string | null | undefined): number | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = parts[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
    const json = typeof atob === "function"
      ? atob(padded)
      : Buffer.from(padded, "base64").toString("utf8");
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
  } catch { return null; }
}

/** True when the access token is expired or within `skewMs` of expiry. Unknown expiry = not expired (server decides). */
export function isAccessTokenExpired(token: string | null | undefined, nowMs = Date.now(), skewMs = 30_000): boolean {
  const exp = jwtExpiryMs(token);
  return exp !== null && exp - skewMs <= nowMs;
}

/** Cookie max-age that never outlives the JWT itself. */
export function accessCookieMaxAgeSec(token: string, fallbackSec = 3600, nowMs = Date.now()): number {
  const exp = jwtExpiryMs(token);
  if (exp === null) return fallbackSec;
  return Math.max(0, Math.min(fallbackSec, Math.floor((exp - nowMs) / 1000)));
}

/**
 * Only clear the shared session when the refresh token we attempted is still
 * the stored one. If another tab already rotated it, clearing would log the
 * user out everywhere — the exact session-ending race this guards against.
 */
export function shouldClearSessionAfterRefreshFailure(attempted: string | null, currentStored: string | null): boolean {
  return Boolean(attempted) && attempted === currentStored;
}

export type LandingSessionAction = "files" | "refresh" | "stay";

/**
 * What the public landing should do with a stored session. Only a token that
 * is provably still valid goes straight to /files. An expired/unknown token
 * must first prove itself through refresh — sending it to /files as-is made
 * the auth gate bounce visitors to /auth/login and the landing never showed.
 * No tokens at all: stay on the landing.
 */
export function landingSessionAction(
  accessToken: string | null | undefined,
  hasRefreshToken: boolean,
  nowMs = Date.now(),
): LandingSessionAction {
  if (!accessToken && !hasRefreshToken) return "stay";
  if (accessToken && jwtExpiryMs(accessToken) !== null && !isAccessTokenExpired(accessToken, nowMs)) {
    return "files";
  }
  return hasRefreshToken ? "refresh" : "stay";
}

export function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1" || hostname.endsWith(".local");
}

/** HTTPS enforcement for the API base URL. Localhost dev stays allowed. */
export function assertSecureApiUrl(configured: string, opts: { production: boolean; pageProtocol?: string }): void {
  let url: URL;
  try { url = new URL(configured); } catch { return; } // let fetch surface the URL error
  if (url.protocol === "https:" || isLocalHostname(url.hostname)) return;
  if (opts.production || opts.pageProtocol === "https:") {
    throw new Error("Backend API URL must use https in production. Set NEXT_PUBLIC_API_URL to an https backend URL.");
  }
}
