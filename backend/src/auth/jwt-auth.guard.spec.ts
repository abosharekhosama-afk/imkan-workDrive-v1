import { createHash } from 'node:crypto';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { JwtAuthGuard } from './jwt-auth.guard';
import { AccessTokenPayload } from './jwt.types';

const SECRET = 'unit-test-jwt-secret';

function mockContext(authorization?: string): ExecutionContext {
  const request = {
    headers: authorization ? { authorization } : {},
    user: undefined as AccessTokenPayload | undefined,
  };
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  const config = {
    get: (key: string) => (key === 'JWT_SECRET' ? SECRET : undefined),
  } as ConfigService;
  const reflector = {
    getAllAndOverride: () => false,
  } as unknown as Reflector;
  const prisma = {
    session: { findFirst: jest.fn(), update: jest.fn() },
    organizationMembership: { findFirst: jest.fn() },
  };
  const guard = new JwtAuthGuard(config, reflector, prisma as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.session.findFirst.mockResolvedValue(null);
    prisma.organizationMembership.findFirst.mockResolvedValue(null);
  });

  it('rejects missing Authorization header', async () => {
    await expect(guard.canActivate(mockContext())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a token signed with a different secret (forged JWT)', async () => {
    const forged = jwt.sign(
      { sub: 'user-1', org_id: 'org-a', email: 'a@example.com', role: 'ADMIN' },
      'wrong-secret',
    );
    await expect(
      guard.canActivate(mockContext(`Bearer ${forged}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts a valid session-backed token and exposes org_id', async () => {
    const token = jwt.sign(
      {
        sub: 'user-1',
        org_id: 'org-a',
        email: 'a@example.com',
        role: 'ADMIN',
        jti: '00000000-0000-4000-8000-0000000000a1',
      },
      SECRET,
    );
    prisma.session.findFirst.mockResolvedValue({
      id: '00000000-0000-4000-8000-0000000000a1',
      lastSeenAt: new Date(),
    });
    prisma.organizationMembership.findFirst.mockResolvedValue({
      id: 'membership-a',
      userId: 'user-1',
      organizationId: 'org-a',
      status: 'ACTIVE',
      role: 'ADMIN',
    });
    const ctx = mockContext(`Bearer ${token}`);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    const hash = createHash('sha256').update(token).digest('hex');
    expect(prisma.session.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: '00000000-0000-4000-8000-0000000000a1',
          userId: 'user-1',
          orgId: 'org-a',
          revokedAt: null,
          // current token OR previous token inside rotation grace
          OR: [
            expect.objectContaining({ tokenHash: hash }),
            expect.objectContaining({ prevTokenHash: hash }),
          ],
        }),
      }),
    );
    // lastSeenAt write is throttled: fresh session => no write per request
    expect(prisma.session.update).not.toHaveBeenCalled();
    const req = ctx.switchToHttp().getRequest<{ user?: AccessTokenPayload }>();
    expect(req.user?.org_id).toBe('org-a');
    expect(req.user?.sub).toBe('user-1');
  });

  it('rejects a valid token whose session is no longer active', async () => {
    const token = jwt.sign(
      {
        sub: 'user-1',
        org_id: 'org-a',
        email: 'a@example.com',
        role: 'ADMIN',
        jti: '00000000-0000-4000-8000-0000000000a2',
      },
      SECRET,
    );
    prisma.session.findFirst.mockResolvedValue(null);
    await expect(
      guard.canActivate(mockContext(`Bearer ${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a token without org_id', async () => {
    const token = jwt.sign({ sub: 'user-1', email: 'a@example.com' }, SECRET);
    await expect(
      guard.canActivate(mockContext(`Bearer ${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('JwtAuthGuard session/membership cache', () => {
  function makeGuard() {
    const prisma = {
      session: { findFirst: jest.fn(), update: jest.fn() },
      organizationMembership: { findFirst: jest.fn() },
    };
    const config = {
      get: (key: string) => (key === 'JWT_SECRET' ? SECRET : undefined),
    } as ConfigService;
    const reflector = {
      getAllAndOverride: () => false,
    } as unknown as Reflector;
    return { guard: new JwtAuthGuard(config, reflector, prisma as never), prisma };
  }

  function tokenFor(sub: string, org: string, jti: string, expiresIn?: string) {
    return jwt.sign(
      { sub, org_id: org, email: 'a@example.com', role: 'MEMBER', jti },
      SECRET,
      expiresIn ? { expiresIn: expiresIn as never } : undefined,
    );
  }

  function prime(prisma: ReturnType<typeof makeGuard>['prisma'], role = 'ADMIN') {
    prisma.session.findFirst.mockResolvedValue({
      id: 'session-1',
      lastSeenAt: new Date(),
    });
    prisma.organizationMembership.findFirst.mockResolvedValue({
      id: 'membership-1',
      status: 'ACTIVE',
      role,
      isTemplateAdmin: false,
    });
  }

  afterEach(() => jest.restoreAllMocks());

  it('serves repeat requests from cache within the TTL (one DB lookup)', async () => {
    const { guard, prisma } = makeGuard();
    prime(prisma);
    const token = tokenFor('user-1', 'org-a', 'session-1');
    await expect(guard.canActivate(mockContext(`Bearer ${token}`))).resolves.toBe(true);
    const ctx = mockContext(`Bearer ${token}`);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(prisma.session.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.organizationMembership.findFirst).toHaveBeenCalledTimes(1);
    // Role still comes from the membership, not the JWT claim.
    const req = ctx.switchToHttp().getRequest<{ user?: AccessTokenPayload }>();
    expect(req.user?.role).toBe('ADMIN');
  });

  it('re-reads the DB after the TTL so revocation/role change bites', async () => {
    const { guard, prisma } = makeGuard();
    prime(prisma);
    const token = tokenFor('user-1', 'org-a', 'session-1');
    await guard.canActivate(mockContext(`Bearer ${token}`));

    const realNow = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(realNow + 6_000); // past 5s TTL
    prisma.session.findFirst.mockResolvedValue(null); // revoked meanwhile
    await expect(
      guard.canActivate(mockContext(`Bearer ${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.session.findFirst).toHaveBeenCalledTimes(2);
  });

  it('invalidateSessionCache forces an immediate re-read', async () => {
    const { guard, prisma } = makeGuard();
    prime(prisma);
    const token = tokenFor('user-1', 'org-a', 'session-1');
    await guard.canActivate(mockContext(`Bearer ${token}`));
    guard.invalidateSessionCache({ sub: 'user-1', orgId: 'org-a' });
    prisma.session.findFirst.mockResolvedValue(null);
    await expect(
      guard.canActivate(mockContext(`Bearer ${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('never answers for another tenant: different org_id re-queries', async () => {
    const { guard, prisma } = makeGuard();
    prime(prisma);
    await guard.canActivate(
      mockContext(`Bearer ${tokenFor('user-1', 'org-a', 'session-1')}`),
    );
    prisma.organizationMembership.findFirst.mockResolvedValue(null);
    await expect(
      guard.canActivate(
        mockContext(`Bearer ${tokenFor('user-1', 'org-b', 'session-1')}`),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.organizationMembership.findFirst).toHaveBeenCalledTimes(2);
    expect(prisma.organizationMembership.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: 'org-b' }),
      }),
    );
  });

  it('still verifies JWT expiry on every request, cache or not', async () => {
    const { guard, prisma } = makeGuard();
    prime(prisma);
    const token = tokenFor('user-1', 'org-a', 'session-1', '1s');
    await guard.canActivate(mockContext(`Bearer ${token}`));
    const realNow = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(realNow + 2_000);
    // jsonwebtoken reads Date.now too, so the token is now expired even
    // though its cache entry (5s TTL) is still fresh.
    await expect(
      guard.canActivate(mockContext(`Bearer ${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.session.findFirst).toHaveBeenCalledTimes(1);
  });

  it('does not cache failures', async () => {
    const { guard, prisma } = makeGuard();
    prisma.session.findFirst.mockResolvedValue(null);
    prisma.organizationMembership.findFirst.mockResolvedValue(null);
    const token = tokenFor('user-1', 'org-a', 'session-1');
    await expect(
      guard.canActivate(mockContext(`Bearer ${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    prime(prisma);
    await expect(guard.canActivate(mockContext(`Bearer ${token}`))).resolves.toBe(true);
    expect(prisma.session.findFirst).toHaveBeenCalledTimes(2);
  });
});
