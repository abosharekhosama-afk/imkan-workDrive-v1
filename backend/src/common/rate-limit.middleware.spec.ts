import {
  createRateLimitMiddleware,
  DEFAULT_RATE_LIMIT_RULES,
  unverifiedTokenSubject,
} from './rate-limit.middleware';

function mockRes() {
  const headers = new Map<string, string>();
  return {
    statusCode: 200,
    headers,
    body: '',
    setHeader(k: string, v: string) {
      headers.set(k.toLowerCase(), v);
    },
    getHeader(k: string) {
      return headers.get(k.toLowerCase());
    },
    end(body?: string) {
      this.body = body ?? '';
    },
  };
}

function mockReq(
  url: string,
  opts: { method?: string; headers?: Record<string, string>; ip?: string } = {},
) {
  return {
    url,
    method: opts.method ?? 'GET',
    headers: opts.headers ?? {},
    socket: { remoteAddress: opts.ip ?? '203.0.113.9' },
  } as never;
}

/** Unsigned JWT: the limiter must only ever use `sub` as a bucket key. */
function bearer(sub: string, expOffsetSec = 3600): Record<string, string> {
  const enc = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  const token = `${enc({ alg: 'none' })}.${enc({
    sub,
    exp: Math.floor(Date.now() / 1000) + expOffsetSec,
  })}.signature`;
  return { authorization: `Bearer ${token}` };
}

function run(
  mw: ReturnType<typeof createRateLimitMiddleware>,
  req: never,
): { allowed: boolean; res: ReturnType<typeof mockRes> } {
  const res = mockRes();
  let allowed = false;
  mw(req, res as never, () => {
    allowed = true;
  });
  return { allowed, res };
}

describe('rate limiter identity buckets', () => {
  it('gives each authenticated user behind one shared IP their own global bucket', () => {
    const mw = createRateLimitMiddleware(
      [
        {
          name: 'global',
          limit: 2,
          authenticatedLimit: 3,
          windowMs: 60_000,
          keyBy: 'identity',
        },
      ],
      { trustProxy: false },
    );
    // User A exhausts their (higher) authenticated allowance...
    for (let i = 0; i < 3; i++) {
      expect(
        run(mw, mockReq('/files', { headers: bearer('user-a') })).allowed,
      ).toBe(true);
    }
    const blocked = run(mw, mockReq('/files', { headers: bearer('user-a') }));
    expect(blocked.allowed).toBe(false);
    expect(blocked.res.statusCode).toBe(429);
    expect(blocked.res.headers.get('retry-after')).toBeTruthy();
    expect(blocked.res.headers.get('x-ratelimit-limit')).toBe('3');
    // ...while colleague B on the same IP and unauthenticated traffic
    // still have their own untouched buckets.
    expect(
      run(mw, mockReq('/files', { headers: bearer('user-b') })).allowed,
    ).toBe(true);
    expect(run(mw, mockReq('/files')).allowed).toBe(true);
    expect(run(mw, mockReq('/files')).allowed).toBe(true);
    expect(run(mw, mockReq('/files')).allowed).toBe(false);
  });

  it('treats expired or malformed tokens as unauthenticated (IP bucket)', () => {
    const mw = createRateLimitMiddleware(
      [
        {
          name: 'global',
          limit: 1,
          authenticatedLimit: 100,
          windowMs: 60_000,
          keyBy: 'identity',
        },
      ],
      { trustProxy: false },
    );
    expect(
      run(mw, mockReq('/files', { headers: bearer('user-a', -60) })).allowed,
    ).toBe(true);
    // Second expired-token call hits the IP limit, not the user limit.
    expect(
      run(mw, mockReq('/files', { headers: bearer('user-a', -60) })).allowed,
    ).toBe(false);
    expect(
      unverifiedTokenSubject(
        mockReq('/x', { headers: { authorization: 'Bearer not-a-jwt' } }),
      ),
    ).toBeNull();
    expect(
      unverifiedTokenSubject(mockReq('/x', { headers: bearer('user-a') })),
    ).toBe('user-a');
  });

  it('keeps login strict per IP even when forged subs rotate', () => {
    const mw = createRateLimitMiddleware(DEFAULT_RATE_LIMIT_RULES, {
      trustProxy: false,
    });
    let allowed = 0;
    for (let i = 0; i < 15; i++) {
      const { allowed: ok } = run(
        mw,
        mockReq('/auth/login', {
          method: 'POST',
          headers: bearer(`forged-${i}`),
        }),
      );
      if (ok) allowed++;
    }
    expect(allowed).toBe(10); // auth-login rule, IP-keyed
  });

  it('allows 60 refreshes/min/IP and no longer caps authenticated /auth/me at 20', () => {
    const mw = createRateLimitMiddleware(DEFAULT_RATE_LIMIT_RULES, {
      trustProxy: false,
    });
    let refreshAllowed = 0;
    let lastRes: ReturnType<typeof mockRes> | undefined;
    for (let i = 0; i < 61; i++) {
      const r = run(mw, mockReq('/auth/refresh', { method: 'POST' }));
      if (r.allowed) refreshAllowed++;
      lastRes = r.res;
    }
    expect(refreshAllowed).toBe(60);
    expect(lastRes?.statusCode).toBe(429);
    expect(lastRes?.headers.get('x-ratelimit-policy')).toBe('auth-refresh');

    const mw2 = createRateLimitMiddleware(DEFAULT_RATE_LIMIT_RULES, {
      trustProxy: false,
    });
    for (let i = 0; i < 50; i++) {
      expect(
        run(mw2, mockReq('/auth/me', { headers: bearer('user-a') })).allowed,
      ).toBe(true);
    }
  });

  it('ships the intended default limits', () => {
    const byName = new Map(DEFAULT_RATE_LIMIT_RULES.map((r) => [r.name, r]));
    expect(byName.get('global')).toMatchObject({
      limit: 600,
      authenticatedLimit: 1200,
      keyBy: 'identity',
    });
    expect(byName.get('auth-refresh')?.limit).toBe(60);
    expect(byName.get('auth-login')?.limit).toBe(10);
    expect(byName.get('auth')?.pathPrefixes).not.toContain('/auth/');
  });
});
