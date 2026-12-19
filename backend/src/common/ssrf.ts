import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/** SSRF guard for outbound webhook / user-supplied URLs. */

export function isPrivateIp(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h.includes(':')) {
    if (h.startsWith('::ffff:')) return isPrivateIp(h.slice(7));
    return (
      h === '::1' || h === '::' ||
      h.startsWith('fc') || h.startsWith('fd') ||
      /^fe[89ab]/.test(h) || h.startsWith('2001:db8') || h.startsWith('ff')
    );
  }
  const p = h.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  return (
    p[0] === 0 || p[0] === 10 || p[0] === 127 ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
    (p[0] === 192 && p[1] === 0) ||
    (p[0] === 198 && p[1] >= 18 && p[1] <= 19) ||
    p[0] >= 224
  );
}

export function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal');
}

/**
 * Validate an outbound URL: https only (http only for localhost outside
 * production), no embedded credentials, no private/reserved targets —
 * including hostnames that RESOLVE to private addresses. Call at
 * registration AND at every delivery (DNS rebinding).
 */
export async function assertSafeOutboundUrl(
  raw: string,
  opts: { production?: boolean; resolve?: typeof lookup } = {},
): Promise<URL> {
  const production = opts.production ?? process.env.NODE_ENV === 'production';
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('A valid https URL is required'); }
  const local = isLocalHostname(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:' && !production)) {
    throw new Error('URL must use https');
  }
  if (url.username || url.password) throw new Error('URL must not contain credentials');
  if (local) {
    if (production) throw new Error('URL target is not allowed');
    return url;
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error('URL target is private');
    return url;
  }
  const resolve = opts.resolve ?? lookup;
  const addresses = await resolve(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) {
    throw new Error('URL hostname resolves to a private or local network target');
  }
  return url;
}
