import { createRateLimitMiddleware } from './rate-limit.middleware';
import { securityHeadersMiddleware } from './security-headers.middleware';

function mockRes() {
  const headers = new Map<string, string>();
  return {
    statusCode: 200,
    headers,
    body: '',
    setHeader(k: string, v: string) { headers.set(k.toLowerCase(), v); },
    getHeader(k: string) { return headers.get(k.toLowerCase()); },
    end(body?: string) { this.body = body ?? ''; },
  };
}
function mockReq(url: string, headers: Record<string, string> = {}, ip = '203.0.113.9') {
  return { url, method: 'POST', headers, socket: { remoteAddress: ip } } as never;
}

describe('rate limiter trust-proxy handling', () => {
  it('ignores spoofed X-Forwarded-For when proxy is not trusted', () => {
    const mw = createRateLimitMiddleware(
      [{ name: 'login', limit: 2, windowMs: 60_000, pathPrefix: '/auth/login', methods: ['POST'] }],
      { trustProxy: false },
    );
    const next = jest.fn();
    // Rotating spoofed IPs must NOT reset the bucket for the real client IP.
    for (const spoof of ['1.1.1.1', '2.2.2.2', '3.3.3.3']) {
      mw(mockReq('/auth/login', { 'x-forwarded-for': spoof }), mockRes() as never, next);
    }
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('uses X-Forwarded-For only when proxy is trusted', () => {
    const mw = createRateLimitMiddleware(
      [{ name: 'login', limit: 1, windowMs: 60_000, pathPrefix: '/auth/login', methods: ['POST'] }],
      { trustProxy: true },
    );
    const next = jest.fn();
    mw(mockReq('/auth/login', { 'x-forwarded-for': '198.51.100.1' }), mockRes() as never, next);
    mw(mockReq('/auth/login', { 'x-forwarded-for': '198.51.100.2' }), mockRes() as never, next);
    expect(next).toHaveBeenCalledTimes(2);
  });
});

describe('security headers / https', () => {
  const oldEnv = { ...process.env };
  afterEach(() => { process.env = { ...oldEnv }; });

  it('sets CSP, nosniff, no-store and HSTS in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.TRUST_PROXY;
    const res = mockRes();
    const next = jest.fn();
    securityHeadersMiddleware(mockReq('/files', {}, '203.0.113.9'), res as never, next);
    expect(next).toHaveBeenCalled();
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('redirects http to https behind a trusted proxy in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.TRUST_PROXY = '1';
    const res = mockRes();
    const next = jest.fn();
    securityHeadersMiddleware(
      mockReq('/files?x=1', { 'x-forwarded-proto': 'http', host: 'drive.example.com' }),
      res as never,
      next,
    );
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(308);
    expect(res.headers.get('location')).toBe('https://drive.example.com/files?x=1');
  });
});
