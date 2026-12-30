// The generated Prisma client may be unavailable in a fresh checkout
// (engine download); these tests mock Prisma entirely, so stub the module.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  OrgRole: { SUPER_ADMIN: 'SUPER_ADMIN', ADMIN: 'ADMIN', MEMBER: 'MEMBER' },
}));

import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlatformGuard } from './platform.guard';
import { PlatformService } from './platform.service';
import { PlatformBootstrapService } from './platform-bootstrap.service';
import {
  auditScopeFor,
  canAccessPlatform,
  clampPagination,
} from './platform-roles';

/**
 * Phase 1 acceptance (plan §21): only platform staff see all
 * organizations, everyone else is rejected by the backend, and every
 * write is audited. These tests prove the guard/matrix/isolation with
 * mocked Prisma, following existing spec patterns.
 */

type StaffRow = {
  id: string;
  userId: string;
  role: string;
  status: string;
  user: { email: string; name: string | null };
} | null;

function guardWith(staff: StaffRow, access = 'read') {
  const prisma = {
    platformStaff: {
      findUnique: jest.fn(async () => staff),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
  };
  const reflector = {
    getAllAndOverride: jest.fn(() => access),
  } as unknown as Reflector;
  return new PlatformGuard(prisma as never, reflector);
}

function contextWith(user: Record<string, unknown> | undefined): {
  ctx: ExecutionContext;
  request: Record<string, unknown>;
} {
  const request: Record<string, unknown> = { user, headers: {} };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
  return { ctx, request };
}

const staffRow = (role: string, status = 'ACTIVE'): StaffRow => ({
  id: 'staff-1',
  userId: 'user-1',
  role,
  status,
  user: { email: 'staff@example.com', name: 'Staff' },
});

describe('platform role matrix', () => {
  it('read is open to every staff role and closed to org roles', () => {
    for (const role of [
      'PLATFORM_OWNER',
      'PLATFORM_ADMIN',
      'BILLING',
      'SUPPORT',
      'READ_ONLY',
    ]) {
      expect(canAccessPlatform(role, 'read')).toBe(true);
    }
    expect(canAccessPlatform('SUPER_ADMIN', 'read')).toBe(false);
    expect(canAccessPlatform('ADMIN', 'read')).toBe(false);
    expect(canAccessPlatform(undefined, 'read')).toBe(false);
  });

  it('notes write excludes READ_ONLY', () => {
    expect(canAccessPlatform('SUPPORT', 'notes:write')).toBe(true);
    expect(canAccessPlatform('BILLING', 'notes:write')).toBe(true);
    expect(canAccessPlatform('READ_ONLY', 'notes:write')).toBe(false);
  });

  it('staff management is owner only', () => {
    expect(canAccessPlatform('PLATFORM_OWNER', 'staff:manage')).toBe(true);
    expect(canAccessPlatform('PLATFORM_ADMIN', 'staff:manage')).toBe(false);
    expect(canAccessPlatform('BILLING', 'staff:manage')).toBe(false);
  });

  it('audit: full for owner/admin/billing, own-only support, none read-only', () => {
    expect(auditScopeFor('PLATFORM_OWNER')).toBe('all');
    expect(auditScopeFor('PLATFORM_ADMIN')).toBe('all');
    expect(auditScopeFor('BILLING')).toBe('all');
    expect(auditScopeFor('SUPPORT')).toBe('own');
    expect(auditScopeFor('READ_ONLY')).toBe('none');
  });

  it('pagination is clamped', () => {
    expect(clampPagination('-5', '9999')).toEqual({
      page: 1,
      pageSize: 100,
      skip: 0,
      take: 100,
    });
    expect(clampPagination('3', '10').skip).toBe(20);
  });
});

describe('PlatformGuard isolation', () => {
  it('rejects a non-staff user with 403', async () => {
    const guard = guardWith(null);
    const { ctx } = contextWith({ sub: 'user-9', role: 'MEMBER' });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects an organization SUPER_ADMIN who is not platform staff', async () => {
    const guard = guardWith(null);
    const { ctx } = contextWith({ sub: 'user-9', role: 'SUPER_ADMIN' });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects disabled staff', async () => {
    const guard = guardWith(staffRow('PLATFORM_ADMIN', 'DISABLED'));
    const { ctx } = contextWith({ sub: 'user-1', role: 'SUPER_ADMIN' });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects integration keys even for a staff user id', async () => {
    const guard = guardWith(staffRow('PLATFORM_OWNER'));
    const { ctx } = contextWith({
      sub: 'user-1',
      integrationKey: { id: 'k1', scopes: [] },
    });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('allows active staff and attaches the staff context', async () => {
    const guard = guardWith(staffRow('SUPPORT'));
    const { ctx, request } = contextWith({ sub: 'user-1', role: 'MEMBER' });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.platformStaff).toMatchObject({ role: 'SUPPORT' });
  });

  it('denies READ_ONLY a notes write and SUPPORT staff management', async () => {
    const readOnly = guardWith(staffRow('READ_ONLY'), 'notes:write');
    await expect(
      readOnly.canActivate(contextWith({ sub: 'user-1' }).ctx),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const support = guardWith(staffRow('SUPPORT'), 'staff:manage');
    await expect(
      support.canActivate(contextWith({ sub: 'user-1' }).ctx),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const readOnlyAudit = guardWith(staffRow('READ_ONLY'), 'audit');
    await expect(
      readOnlyAudit.canActivate(contextWith({ sub: 'user-1' }).ctx),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

function serviceMock(overrides: Record<string, unknown> = {}) {
  const auditCreate = jest.fn(async () => ({}));
  const prisma: Record<string, unknown> = {
    platformAuditLog: {
      create: auditCreate,
      count: jest.fn(async () => 0),
      findMany: jest.fn(async () => []),
    },
    platformStaff: {
      count: jest.fn(async () => 1),
      findUnique: jest.fn(async () => null),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'staff-new',
        role: data.role,
        status: data.status,
        grantedAt: new Date(),
        user: { id: data.userId, email: 'x@example.com', name: null },
      })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'staff-1',
        role: data.role,
        status: data.status,
        grantedAt: new Date(),
        lastActiveAt: null,
        user: { id: 'user-2', email: 'y@example.com', name: null },
      })),
    },
    platformNote: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'note-1',
        body: data.body,
        pinned: data.pinned,
        createdAt: new Date(),
        author: { id: data.authorId, email: 's@example.com', name: null },
      })),
      findMany: jest.fn(async () => []),
    },
    organization: {
      findUnique: jest.fn(async () => ({ id: 'org-1' })),
    },
    user: {
      findUnique: jest.fn(async () => ({
        id: 'user-2',
        email: 'y@example.com',
        name: null,
      })),
    },
    ...overrides,
  };
  prisma.$transaction = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(prisma),
  );
  return { prisma, auditCreate };
}

const owner = { userId: 'user-1', role: 'PLATFORM_OWNER' as const };

describe('PlatformService writes are audited', () => {
  it('creating a note writes an audit row in the same transaction', async () => {
    const { prisma, auditCreate } = serviceMock();
    const service = new PlatformService(prisma as never);
    await service.createNote({ userId: 'user-1', role: 'SUPPORT' }, 'org-1', {
      body: 'Internal note',
    });
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'platform_note.create',
          orgId: 'org-1',
          actorUserId: 'user-1',
          actorRole: 'SUPPORT',
        }),
      }),
    );
  });

  it('granting staff requires a reason and audits the grant', async () => {
    const { prisma, auditCreate } = serviceMock();
    const service = new PlatformService(prisma as never);
    await expect(
      service.grantStaff(owner, { email: 'y@example.com', role: 'SUPPORT' }),
    ).rejects.toThrow(/reason/i);
    await service.grantStaff(owner, {
      email: 'y@example.com',
      role: 'SUPPORT',
      reason: 'Support hire',
    });
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'platform_staff.grant',
          reason: 'Support hire',
        }),
      }),
    );
  });

  it('support audit list is forced to own actions only', async () => {
    const { prisma } = serviceMock();
    const findMany = (prisma.platformAuditLog as { findMany: jest.Mock })
      .findMany;
    const service = new PlatformService(prisma as never);
    const result = await service.listAudit(
      { userId: 'user-7', role: 'SUPPORT' },
      { actorUserId: 'someone-else' },
    );
    expect(result.scope).toBe('own');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ actorUserId: 'user-7' }),
      }),
    );
  });
});

describe('last-owner and self-lockout protection', () => {
  const targetOwner = {
    platformStaff: {
      count: jest.fn(async () => 1),
      findUnique: jest.fn(async () => ({
        id: 'staff-1',
        userId: 'user-2',
        role: 'PLATFORM_OWNER',
        status: 'ACTIVE',
      })),
      update: jest.fn(),
    },
  };

  it('cannot demote the last active owner', async () => {
    const { prisma } = serviceMock(targetOwner);
    const service = new PlatformService(prisma as never);
    await expect(
      service.updateStaff(owner, 'staff-1', {
        role: 'PLATFORM_ADMIN',
        reason: 'rotation',
      }),
    ).rejects.toThrow(/last active platform owner/i);
  });

  it('cannot disable the last active owner', async () => {
    const { prisma } = serviceMock(targetOwner);
    const service = new PlatformService(prisma as never);
    await expect(
      service.updateStaff(owner, 'staff-1', {
        status: 'DISABLED',
        reason: 'rotation',
      }),
    ).rejects.toThrow(/last active platform owner/i);
  });

  it('owner cannot demote themselves even if another owner exists', async () => {
    const { prisma } = serviceMock({
      platformStaff: {
        count: jest.fn(async () => 2),
        findUnique: jest.fn(async () => ({
          id: 'staff-1',
          userId: 'user-1',
          role: 'PLATFORM_OWNER',
          status: 'ACTIVE',
        })),
        update: jest.fn(),
      },
    });
    const service = new PlatformService(prisma as never);
    await expect(
      service.updateStaff(owner, 'staff-1', {
        role: 'READ_ONLY',
        reason: 'stepping down',
      }),
    ).rejects.toThrow(/your own platform owner/i);
  });
});

describe('first-owner bootstrap', () => {
  it('is a no-op without the env email', async () => {
    const { prisma } = serviceMock();
    const bootstrap = new PlatformBootstrapService(prisma as never);
    await expect(bootstrap.bootstrapFirstOwner(undefined)).resolves.toBe(
      'not-configured',
    );
  });

  it('grants once, audits, and is idempotent afterwards', async () => {
    const { prisma, auditCreate } = serviceMock();
    const staff = prisma.platformStaff as {
      count: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
    };
    staff.count = jest.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    const bootstrap = new PlatformBootstrapService(prisma as never);

    await expect(bootstrap.bootstrapFirstOwner('Y@Example.com')).resolves.toBe(
      'granted',
    );
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'platform_staff.bootstrap_grant',
        }),
      }),
    );

    // Second run: an active owner exists, nothing is granted again.
    await expect(bootstrap.bootstrapFirstOwner('y@example.com')).resolves.toBe(
      'already-owner',
    );
    expect(staff.create).toHaveBeenCalledTimes(1);
  });

  it('does not grant when the email has no account', async () => {
    const { prisma } = serviceMock({
      user: { findUnique: jest.fn(async () => null) },
    });
    (prisma.platformStaff as { count: jest.Mock }).count = jest.fn(
      async () => 0,
    );
    const bootstrap = new PlatformBootstrapService(prisma as never);
    await expect(
      bootstrap.bootstrapFirstOwner('nobody@example.com'),
    ).resolves.toBe('user-not-found');
  });
});

describe('owner bootstrap on authenticated platform access', () => {
  it('grants the signed-in configured email case/whitespace-insensitively and audits', async () => {
    const { prisma, auditCreate } = serviceMock({
      user: { findUnique: jest.fn(async () => ({ id: 'user-2', email: '  Y@Example.COM ' })) },
    });
    const bootstrap = new PlatformBootstrapService(prisma as never);
    await expect(bootstrap.evaluateForAuthenticatedUser('user-2', ' y@example.com ')).resolves.toBe('granted');
    expect(auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'platform_staff.bootstrap_grant' }),
    }));
  });

  it('never grants a different signed-in account', async () => {
    const { prisma } = serviceMock();
    const bootstrap = new PlatformBootstrapService(prisma as never);
    await expect(bootstrap.evaluateForAuthenticatedUser('user-2', 'owner@example.com')).resolves.toBe('email-mismatch');
    expect((prisma.platformStaff as { create: jest.Mock }).create).not.toHaveBeenCalled();
  });

  it('is idempotent for an already-active matching owner', async () => {
    const { prisma } = serviceMock({
      platformStaff: {
        count: jest.fn(async () => 1),
        findUnique: jest.fn(async () => ({ id: 'staff-1', role: 'PLATFORM_OWNER', status: 'ACTIVE' })),
        create: jest.fn(), update: jest.fn(),
      },
    });
    const bootstrap = new PlatformBootstrapService(prisma as never);
    await expect(bootstrap.evaluateForAuthenticatedUser('user-2', 'y@example.com')).resolves.toBe('already-owner');
    expect((prisma.platformStaff as { create: jest.Mock }).create).not.toHaveBeenCalled();
  });

  it('guard re-evaluates bootstrap then allows the newly granted owner', async () => {
    let staff: StaffRow = null;
    const prisma = {
      platformStaff: {
        findUnique: jest.fn(async () => staff),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };
    const reflector = { getAllAndOverride: jest.fn(() => 'read') } as unknown as Reflector;
    const bootstrap = {
      evaluateForAuthenticatedUser: jest.fn(async () => { staff = staffRow('PLATFORM_OWNER'); return 'granted'; }),
    };
    const guard = new PlatformGuard(prisma as never, reflector, undefined, bootstrap as never);
    const { ctx, request } = contextWith({ sub: 'user-1' });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(bootstrap.evaluateForAuthenticatedUser).toHaveBeenCalledWith('user-1');
    expect((request.platformStaff as { role: string }).role).toBe('PLATFORM_OWNER');
  });
});

describe('platform dashboard partial data', () => {
  it('one failing section does not blank the dashboard', async () => {
    const prisma = {
      organization: {
        count: jest.fn(async () => 3),
        findMany: jest.fn(async () => []),
      },
      user: { count: jest.fn(async () => 5) },
      file: { count: jest.fn(async () => { throw new Error('TiDB dialect boom'); }) },
      storageQuota: {
        aggregate: jest.fn(async () => ({ _sum: { usedBytes: 10n, quotaBytes: 100n } })),
        findMany: jest.fn(async () => []),
      },
    };
    const service = new PlatformService(prisma as never);
    const result = await service.dashboard();
    expect(result.organizationsTotal).toBe(3);
    expect(result.usersTotal).toBe(5);
    expect(result.filesTotal).toBe(0);
    expect(result.storageUsedBytes).toBe('10');
    expect(result.partial).toBe(true);
    expect(result.failedSections).toEqual(['filesTotal']);
  });

  it('guard returns 503 PLATFORM_NOT_READY when platform tables are missing', async () => {
    const prisma = {
      platformStaff: {
        findUnique: jest.fn(async () => { throw new Error('Table platform_staff does not exist'); }),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };
    const reflector = { getAllAndOverride: jest.fn(() => 'read') } as unknown as Reflector;
    const guard = new PlatformGuard(prisma as never, reflector);
    const { ctx } = contextWith({ sub: 'user-1' });
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      response: { code: 'PLATFORM_NOT_READY' },
    });
  });
});
