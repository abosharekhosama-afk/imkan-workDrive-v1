import { emitGlobalToast } from "../global-toast";
import { getApiBaseUrl } from './client';
import { readCookieValue, shouldClearSessionAfterRefreshFailure } from "../session-refresh-logic.ts";

export type AuthUser = { id: string; name: string | null; email: string; avatarUrl?: string | null; org_id: string; role: string; membershipId?: string; membershipStatus?: string };
export type OrganizationMembershipSummary = { id: string; organizationId: string; role: string; status: string; isPrimary: boolean; organization: { id: string; name: string } };

export type AuthResult = { access_token: string; refresh_token?: string; expires_in?: number; token_type?: string; user: AuthUser };

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const raw = await response.text();
    let message = "";
    try {
      const parsed = JSON.parse(raw) as { message?: string | string[]; error?: string };
      message = Array.isArray(parsed.message) ? parsed.message.join(", ") : parsed.message || parsed.error || "";
    } catch {
      message = raw;
    }
    throw new Error(message || "Request failed");
  }
  return response.json() as Promise<T>;
}

export type OtpChallenge = {
  otp_required: true;
  challenge_id: string;
  masked_email: string;
  expires_in: number;
  purpose: "LOGIN" | "SIGNUP" | "PASSWORDLESS";
  dev_code?: string;
};

export type LoginResult = AuthResult | OtpChallenge;

export function isOtpChallenge(value: LoginResult): value is OtpChallenge {
  return "otp_required" in value && value.otp_required === true;
}

export function login(email: string, password: string) { return request<LoginResult>('/auth/login', { email, password }); }
export function verifyLoginOtp(challengeId: string, code: string) { return request<AuthResult>('/auth/login/verify', { challengeId, code }); }
export function requestLoginOtp(email: string) { return request<OtpChallenge>('/auth/login/otp', { email }); }
export function resendOtp(challengeId: string) { return request<OtpChallenge>('/auth/otp/resend', { challengeId }); }
export function redeemOAuthResume(code: string) { return request<AuthResult>('/auth/oauth-resume', { code }); }
export function signup(name: string, email: string, password: string, inviteToken?: string, planCode?: string) { return request<OtpChallenge>('/auth/signup', { name, email, password, ...(inviteToken ? { inviteToken } : {}), ...(planCode ? { planCode } : {}) }); }
export function verifySignupOtp(challengeId: string, code: string) { return request<AuthResult>('/auth/signup/verify', { challengeId, code }); }
export async function googleUrl() { return request<{ url: string }>('/auth/google'); }
export class SessionCheckError extends Error {
  status: number;
  constructor(status: number) {
    super(status === 401 ? "Session expired" : "Session check failed");
    this.name = "SessionCheckError";
    this.status = status;
  }
}

export async function me(token: string) {
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new SessionCheckError(0);
  }
  if (!response.ok) throw new SessionCheckError(response.status);
  return response.json() as Promise<AuthUser>;
}

const REFRESH_TOKEN_KEY = 'workdrive_refresh_token';
const ACCESS_MAX_AGE_SEC = 60 * 60; // matches backend access TTL
const REFRESH_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

export function saveSession(result: AuthResult) {
  if (typeof window === 'undefined') return;
  localStorage.setItem('workdrive_access_token', result.access_token);
  localStorage.setItem('workdrive_user', JSON.stringify(result.user));
  localStorage.removeItem('access_token');
  localStorage.removeItem('token');

  if (result.refresh_token) {
    localStorage.setItem(REFRESH_TOKEN_KEY, result.refresh_token);
  }

  const isSecure = window.location.protocol === 'https:' ? '; Secure' : '';
  const accessMax = result.expires_in && result.expires_in > 0 ? result.expires_in : ACCESS_MAX_AGE_SEC;
  document.cookie = `workdrive_access_token=${encodeURIComponent(result.access_token)}; path=/; max-age=${accessMax}; SameSite=Lax${isSecure}`;
  if (result.refresh_token) {
    document.cookie = `workdrive_refresh_token=${encodeURIComponent(result.refresh_token)}; path=/; max-age=${REFRESH_MAX_AGE_SEC}; SameSite=Lax${isSecure}`;
  }
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    // localStorage first; cookie mirror as fallback (new tab / cleared storage).
    return localStorage.getItem(REFRESH_TOKEN_KEY) || readCookieValue(document.cookie, REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

let refreshInFlight: Promise<AuthResult | null> | null = null;

async function doRefreshSession(): Promise<AuthResult | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  try {
    const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!response.ok) {
      if (response.status === 401) {
        // Another tab may have rotated the token while we were in flight.
        // Clearing then would end the (valid, newer) session everywhere.
        const current = getRefreshToken();
        if (shouldClearSessionAfterRefreshFailure(refreshToken, current)) {
          clearSession();
        } else if (current && current !== refreshToken) {
          // Retry once with the newer token instead of failing the user.
          return doRefreshSession();
        }
      }
      return null;
    }
    const result = (await response.json()) as AuthResult;
    if (!result?.access_token) return null;
    saveSession(result);
    return result;
  } catch {
    return null;
  }
}

/** Exchange refresh_token for a new access token. Returns null if refresh is impossible.
 * Single-flight within the tab and, where Web Locks exist, across tabs —
 * parallel refreshes with the same rotating token used to 401 and clear the
 * shared session. */
export function refreshSession(): Promise<AuthResult | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: { request: (name: string, cb: () => Promise<AuthResult | null>) => Promise<AuthResult | null> } }).locks : undefined;
      if (locks?.request) {
        return await locks.request('workdrive-session-refresh', () => doRefreshSession());
      }
      return await doRefreshSession();
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export function clearSession() {
  try {
    localStorage.removeItem('workdrive_access_token');
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem('workdrive_user');
    localStorage.removeItem('access_token');
    localStorage.removeItem('token');
  } catch { /* private mode */ }
  try {
    if (typeof document !== 'undefined') {
      document.cookie = 'workdrive_access_token=; path=/; max-age=0; SameSite=Lax';
      document.cookie = 'workdrive_refresh_token=; path=/; max-age=0; SameSite=Lax';
    }
  } catch { /* noop */ }
}

export type AppearancePreferences = {
  id: string; name: string | null; email: string; avatarUrl?: string | null; role: string; organizationId: string;
  organizationName?: string | null; joinedAt?: string | null; createdAt?: string | null; lastLoginAt?: string | null;
  themeMode: 'light' | 'dark' | 'system'; themeColor: 'blue' | 'green' | 'red' | 'yellow';
  fontFamily: 'Zoho Puvi' | 'Lato' | 'Roboto' | 'PT Sans' | 'Arial'; lighterSidebar: boolean;
};
export function getAppearancePreferences() {
  return fetch(`${getApiBaseUrl()}/auth/preferences`, { headers: { Authorization: `Bearer ${localStorage.getItem('workdrive_access_token') ?? ''}` } }).then(async r => { if (!r.ok) throw new Error('Unable to load preferences'); return r.json() as Promise<AppearancePreferences>; });
}
export async function updateAppearancePreferences(input: Partial<Pick<AppearancePreferences, 'themeMode' | 'themeColor' | 'fontFamily' | 'lighterSidebar'>>) {
  const result = await fetch(`${getApiBaseUrl()}/auth/preferences`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('workdrive_access_token') ?? ''}` }, body: JSON.stringify(input) }).then(async r => { if (!r.ok) throw new Error((await r.text()) || 'Unable to update preferences'); return r.json() as Promise<AppearancePreferences>; });
  emitGlobalToast({ message: 'Preferences updated', messageAr: 'تم تحديث التفضيلات' });
  return result;
}

export function forgotPassword(email: string) { return request<{ok:boolean;reset_token?:string}>('/auth/forgot-password',{email}); }
export function resetPassword(token:string,password:string) { return request<{ok:boolean}>('/auth/reset-password',{token,password}); }
export function logout(token:string) { return fetch(`${getApiBaseUrl()}/auth/logout`,{method:'POST',headers:{Authorization:`Bearer ${token}`}}); }
export function logoutAll(token:string) { return fetch(`${getApiBaseUrl()}/auth/logout-all`,{method:'POST',headers:{Authorization:`Bearer ${token}`}}); }
export function listMemberships(token?: string) { return token ? fetch(`${getApiBaseUrl()}/auth/memberships`, { headers: { Authorization: `Bearer ${token}` } }).then(async r => { if (!r.ok) throw new Error('Unable to load organizations'); return r.json() as Promise<OrganizationMembershipSummary[]>; }) : Promise.reject(new Error('Missing token')); }
export function switchOrganization(token: string, organizationId: string) { return fetch(`${getApiBaseUrl()}/auth/organizations/switch`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ organizationId }) }).then(async r => { if (!r.ok) throw new Error(await r.text()); return r.json() as Promise<AuthResult>; }); }
