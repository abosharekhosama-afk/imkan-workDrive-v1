import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Baseline HTTP security headers (helmet-like, zero dependency).
 * Applied to every response. In production: HSTS always, CSP locked down
 * for an API (no document rendering), and http requests arriving via a
 * trusted proxy are redirected to https.
 */
export function securityHeadersMiddleware(
  req: IncomingMessage & { url?: string; method?: string },
  res: ServerResponse,
  next: (err?: unknown) => void,
) {
  const isProd = (process.env.NODE_ENV || '').toLowerCase() === 'production';
  const trustProxy = process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true';

  // Force HTTPS: only meaningful behind a TLS-terminating proxy that sets
  // X-Forwarded-Proto, and only when that proxy is explicitly trusted.
  if (isProd && trustProxy) {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0]?.trim();
    if (proto === 'http') {
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0]?.trim();
      if (host) {
        res.statusCode = 308;
        res.setHeader('Location', `https://${host}${req.url || '/'}`);
        res.end();
        return;
      }
    }
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  );
  // API responses are JSON/downloads, never documents: lock CSP right down.
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox",
  );
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  // HSTS: mandatory in production (TLS terminator in front), opt-in elsewhere.
  if (isProd || process.env.ENABLE_HSTS === '1' || process.env.ENABLE_HSTS === 'true') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (!res.getHeader('Cache-Control')) {
    res.setHeader('Cache-Control', 'no-store');
  }

  next();
}
