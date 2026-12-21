import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Lightweight in-memory sliding-window rate limiter (no external deps).
 * Suitable for single-instance deployments. For multi-instance use Redis.
 *
 * Keys are derived from client IP + optional path prefix.
 *
 * Identity-scoped rules (the global cap, upload, bulk download) key on
 * authenticated-user + IP so many users behind one shared/NAT IP (office,
 * school, carrier-grade NAT) do not share one bucket and normal presence
 * heartbeats from a whole office cannot 429 each other. The `sub` claim is
 * decoded WITHOUT verification and used ONLY as a bucket key — it grants
 * nothing; JwtAuthGuard still verifies signature, expiry, session and
 * membership on every request. Forging/rotating `sub` can therefore only
 * move the caller between soft global buckets, never past the strict
 * IP-keyed auth rules below (login/signup/OTP/refresh/public-share stay
 * IP-keyed precisely so forged claims cannot evade them).
 */
type Bucket = { timestamps: number[] };

export type RateLimitRule = {
  /** Unique name for metrics / headers */
  name: string;
  /** Max requests inside the window */
  limit: number;
  /** Window length in milliseconds */
  windowMs: number;
  /** Match request path (prefix or exact). If omitted, applies to all. */
  pathPrefix?: string;
  /** Match any of these path prefixes (alternative to pathPrefix). */
  pathPrefixes?: string[];
  /**
   * 'ip' (default): one bucket per client IP.
   * 'identity': one bucket per unverified-JWT-sub + IP when a plausible,
   * unexpired bearer token is present, otherwise per IP.
   */
  keyBy?: 'ip' | 'identity';
  /** Limit for identity buckets; `limit` then applies to unauthenticated IPs. */
  authenticatedLimit?: number;
  /** Only apply to these methods (uppercase). If omitted, all methods. */
  methods?: string[];
};

export const DEFAULT_RATE_LIMIT_RULES: RateLimitRule[] = [
  // Global soft cap: 1200/min per authenticated user+IP (presence
  // heartbeats, autosave, polling across tabs), 600/min per
  // unauthenticated IP. The old 300/min/IP punished every user sharing
  // one egress IP as if they were a single client.
  { name: 'global', limit: 600, authenticatedLimit: 1200, windowMs: 60_000, keyBy: 'identity' },
  // Unauthenticated credential endpoints — strict, IP-keyed. Deliberately
  // NOT the whole /auth/ tree: /auth/me, /auth/preferences, /auth/sessions
  // etc. are ordinary authenticated calls and were previously capped at
  // 20/min/IP for an entire office. Refresh has its own rule below.
  {
    name: 'auth',
    limit: 20,
    windowMs: 60_000,
    pathPrefixes: [
      '/auth/login',
      '/auth/signup',
      '/auth/otp',
      '/auth/forgot-password',
      '/auth/reset-password',
      '/auth/oauth-resume',
      '/auth/google',
    ],
  },
  { name: 'auth-login', limit: 10, windowMs: 60_000, pathPrefix: '/auth/login', methods: ['POST'] },
  { name: 'auth-signup', limit: 8, windowMs: 60_000, pathPrefix: '/auth/signup', methods: ['POST'] },
  { name: 'auth-otp', limit: 10, windowMs: 60_000, pathPrefix: '/auth/otp', methods: ['POST'] },
  // Refresh: 60/min/IP. Tabs/devices behind one IP refresh in bursts;
  // the refresh token itself is still verified server-side per call.
  { name: 'auth-refresh', limit: 60, windowMs: 60_000, pathPrefix: '/auth/refresh', methods: ['POST'] },
  // Bulk / expensive operations — per user+IP so one user cannot starve
  // colleagues behind the same IP (and vice versa).
  { name: 'bulk-download', limit: 10, windowMs: 60_000, pathPrefix: '/files/bulk/download', methods: ['POST'], keyBy: 'identity' },
  { name: 'upload', limit: 60, windowMs: 60_000, pathPrefix: '/files/upload', methods: ['POST'], keyBy: 'identity' },
  // Public share links: password guessing must not ride the global limit
  { name: 'public-share', limit: 30, windowMs: 60_000, pathPrefix: '/share/public', methods: ['POST'] },
  { name: 'public-share-get', limit: 60, windowMs: 60_000, pathPrefix: '/share/public', methods: ['GET'] },
  // Integration API keys (not JWTs, so identity decoding yields no sub
  // and this stays effectively IP-keyed)
  { name: 'integration', limit: 120, windowMs: 60_000, pathPrefix: '/integration', keyBy: 'identity' },
];


/**
 * Decode the `sub` claim of a bearer JWT WITHOUT verifying it.
 * Bucket-key use only — never an authentication decision. Returns null
 * for anything malformed, oversized, or already expired (an expired
 * token's calls will 401 in the guard; they belong in the IP bucket).
 */
export function unverifiedTokenSubject(req: IncomingMessage, now: number = Date.now()): string | null {
  const header = req.headers?.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ') || header.length > 8192) {
    return null;
  }
  const parts = header.slice('Bearer '.length).trim().split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      sub?: unknown;
      exp?: unknown;
    };
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= now) return null;
    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    if (!sub || sub.length > 128 || /[^A-Za-z0-9._-]/.test(sub)) return null;
    return sub;
  } catch {
    return null;
  }
}

export function createRateLimitMiddleware(rules: RateLimitRule[] = DEFAULT_RATE_LIMIT_RULES, opts: { trustProxy?: boolean } = {}) {
  // Only trust X-Forwarded-For when a known proxy terminates traffic
  // (TRUST_PROXY=1). Trusting it unconditionally lets direct clients spoof
  // IPs and bypass every limit below.
  const trustProxy = opts.trustProxy ?? (process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true');
  const store = new Map<string, Bucket>();
  const MAX_KEYS = 50_000;

  function clientIp(req: IncomingMessage): string {
    const xf = trustProxy ? req.headers['x-forwarded-for'] : undefined;
    if (typeof xf === 'string' && xf.length > 0) {
      return xf.split(',')[0]!.trim().slice(0, 64);
    }
    if (Array.isArray(xf) && xf[0]) return String(xf[0]).slice(0, 64);
    return (req.socket?.remoteAddress || 'unknown').slice(0, 64);
  }

  function prune(bucket: Bucket, windowMs: number, now: number) {
    const cutoff = now - windowMs;
    let expired = 0;
    while (expired < bucket.timestamps.length && bucket.timestamps[expired]! < cutoff) {
      expired++;
    }
    if (expired > 0) bucket.timestamps.splice(0, expired);
  }

  // Periodic cleanup to avoid unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of store) {
      prune(bucket, 120_000, now);
      if (bucket.timestamps.length === 0) store.delete(key);
    }
    if (store.size > MAX_KEYS) {
      // Drop oldest half of keys (Map iteration order is insertion order)
      let drop = store.size - Math.floor(MAX_KEYS / 2);
      for (const key of store.keys()) {
        if (drop-- <= 0) break;
        store.delete(key);
      }
    }
  }, 60_000);
  // Don't keep the process alive solely for this timer (Node workers / tests)
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  return function rateLimitMiddleware(
    req: IncomingMessage & { url?: string; method?: string },
    res: ServerResponse,
    next: (err?: unknown) => void,
  ) {
    const now = Date.now();
    const ip = clientIp(req);
    const path = (req.url || '/').split('?')[0] || '/';
    const method = (req.method || 'GET').toUpperCase();

    // Decoded lazily, at most once per request, only if a rule needs it.
    let subject: string | null | undefined;
    const identitySubject = () => {
      if (subject === undefined) subject = unverifiedTokenSubject(req, now);
      return subject;
    };

    for (const rule of rules) {
      const prefixes = rule.pathPrefixes ?? (rule.pathPrefix ? [rule.pathPrefix] : null);
      if (
        prefixes &&
        !prefixes.some((prefix) => path.startsWith(prefix) || path === prefix.replace(/\/$/, ''))
      ) {
        continue;
      }
      if (rule.methods && !rule.methods.includes(method)) continue;

      const sub = rule.keyBy === 'identity' ? identitySubject() : null;
      const limit = sub && rule.authenticatedLimit ? rule.authenticatedLimit : rule.limit;
      const key = sub ? `${rule.name}:u:${sub}:${ip}` : `${rule.name}:ip:${ip}`;
      let bucket = store.get(key);
      if (!bucket) {
        bucket = { timestamps: [] };
        store.set(key, bucket);
      }
      prune(bucket, rule.windowMs, now);

      if (bucket.timestamps.length >= limit) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((bucket.timestamps[0]! + rule.windowMs - now) / 1000),
        );
        res.statusCode = 429;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Retry-After', String(retryAfterSec));
        res.setHeader('X-RateLimit-Limit', String(limit));
        res.setHeader('X-RateLimit-Remaining', '0');
        res.setHeader('X-RateLimit-Policy', rule.name);
        res.end(
          JSON.stringify({
            statusCode: 429,
            message: 'Too many requests. Please try again later.',
            error: 'Too Many Requests',
            retryAfterSeconds: retryAfterSec,
          }),
        );
        return;
      }

      bucket.timestamps.push(now);
      const remaining = Math.max(0, limit - bucket.timestamps.length);
      res.setHeader('X-RateLimit-Limit', String(limit));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
    }

    next();
  };
}
