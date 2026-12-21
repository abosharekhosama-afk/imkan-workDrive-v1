import { canAccessPlatform } from './platform-roles';
import { canTransition, isValidRating, slaDue, slaState, validateAttachment } from './support-logic';
import { SupportService } from './support.service';

describe('support logic', () => {
  it('SLA by priority and breach state', () => {
    const from = new Date('2026-12-21T00:00:00Z');
    expect(slaDue('URGENT', from).firstResponseDueAt.toISOString()).toBe('2026-12-21T01:00:00.000Z');
    expect(slaDue('NORMAL', from).resolutionDueAt.toISOString()).toBe('2026-12-24T00:00:00.000Z');
    const s = slaState({ status: 'NEW', firstRespondedAt: null, firstResponseDueAt: from, resolutionDueAt: from, resolvedAt: null }, new Date(from.getTime() + 1000));
    expect(s.firstResponseBreached).toBe(true); expect(s.resolutionBreached).toBe(true);
  });
  it('status transitions and rating', () => {
    expect(canTransition('NEW', 'IN_PROGRESS')).toBe(true);
    expect(canTransition('CLOSED', 'RESOLVED')).toBe(false);
    expect(canTransition('CLOSED', 'IN_PROGRESS')).toBe(true);
    expect(isValidRating(5)).toBe(true); expect(isValidRating(6)).toBe(false);
  });
  it('attachment validation', () => {
    const ok = validateAttachment({ fileName: 'a.png', mimeType: 'image/png', contentBase64: Buffer.from('x').toString('base64') });
    expect(ok.ok).toBe(true);
    expect(validateAttachment({ fileName: 'a.exe', mimeType: 'application/x-msdownload', contentBase64: 'eA==' }).ok).toBe(false);
  });
  it('role matrix: support accounts owner/admin only, read-only cannot write', () => {
    expect(canAccessPlatform('PLATFORM_ADMIN', 'support:accounts')).toBe(true);
    expect(canAccessPlatform('SUPPORT', 'support:accounts')).toBe(false);
    expect(canAccessPlatform('READ_ONLY', 'support:write')).toBe(false);
    expect(canAccessPlatform('SUPPORT', 'support:write')).toBe(true);
  });
});

function mockPrisma() {
  const ticket: any = { id: 't1', number: 1, orgId: 'org1', requesterId: 'u1', subject: 'Help', category: 'TECHNICAL', priority: 'NORMAL', status: 'NEW', escalation: 'NONE', firstResponseDueAt: new Date(Date.now() + 3600e3), resolutionDueAt: new Date(Date.now() + 86400e3), firstRespondedAt: null, resolvedAt: null, closedAt: null, createdAt: new Date(), updatedAt: new Date(), messages: [{ id: 'm1', authorType: 'CUSTOMER', internal: false, body: 'hi' }, { id: 'm2', authorType: 'STAFF', internal: true, body: 'secret note' }], attachments: [], organization: { id: 'org1', name: 'Org' }, requester: { id: 'u1', email: 'u@x.io', name: 'U' }, assignee: null };
  const prisma: any = {
    supportTicket: {
      findFirst: jest.fn(async ({ where }: any) => (where.orgId === 'org1' && where.requesterId === 'u1' ? ticket : null)),
      findUnique: jest.fn(async () => ticket),
      update: jest.fn(async () => ticket),
      count: jest.fn(async () => 0),
      findMany: jest.fn(async () => []),
    },
    supportTicketMessage: { create: jest.fn(async () => ({ id: 'm3' })) },
    supportTicketAttachment: { create: jest.fn(async () => ({})) },
    platformAuditLog: { create: jest.fn(async () => ({})) },
    notification: { create: jest.fn(async () => ({})) },
    user: { findUnique: jest.fn(async () => null), create: jest.fn(async () => ({ id: 'su1', email: 's@x.io', name: 'S', status: 'INVITED' })), update: jest.fn(async () => ({})) },
    organization: { create: jest.fn(async () => ({ id: 'sorg' })) },
    organizationMembership: { create: jest.fn(async () => ({})), findFirst: jest.fn(async () => ({ id: 'mem' })) },
    platformStaff: {
      findUnique: jest.fn(async () => null),
      create: jest.fn(async () => ({ id: 'st1', role: 'SUPPORT', status: 'ACTIVE', grantedAt: new Date(), user: { id: 'su1', email: 's@x.io', name: 'S', status: 'INVITED' } })),
      findMany: jest.fn(async () => []),
    },
    passwordResetToken: { create: jest.fn(async () => ({})) },
  };
  prisma.$transaction = jest.fn(async (fn: any) => fn(prisma));
  return { prisma, ticket };
}
const config: any = { get: (k: string) => (k === 'FRONTEND_URL' ? 'https://app.example' : undefined) };

describe('support service isolation', () => {
  it('customer never sees internal notes; other org/user gets 404', async () => {
    const { prisma } = mockPrisma();
    const svc = new SupportService(prisma, config, undefined);
    const mine: any = await svc.getCustomerTicket({ sub: 'u1', org_id: 'org1', email: 'u@x.io', role: 'MEMBER' } as any, 't1');
    expect(mine.messages).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toContain('secret note');
    await expect(svc.getCustomerTicket({ sub: 'u2', org_id: 'org2', email: 'x@x.io', role: 'MEMBER' } as any, 't1')).rejects.toThrow('Ticket not found');
  });
  it('billing only sees billing-escalated tickets', async () => {
    const { prisma } = mockPrisma();
    const svc = new SupportService(prisma, config, undefined);
    await expect(svc.getPlatformTicket({ userId: 'b1', role: 'BILLING' }, 't1')).rejects.toThrow('Ticket not found');
    const ok: any = await svc.getPlatformTicket({ userId: 's1', role: 'SUPPORT' }, 't1');
    expect(ok.messages).toHaveLength(2);
  });
  it('creates invited support account with own workspace + hashed invite token + audit, no token returned', async () => {
    const { prisma } = mockPrisma();
    const mail: any = { send: jest.fn(async () => ({ delivered: true })) };
    const svc = new SupportService(prisma, config, mail);
    const out: any = await svc.createSupportAccount({ userId: 'admin1', role: 'PLATFORM_ADMIN' }, { email: 's@x.io', name: 'S', reason: 'new support hire' });
    expect(out.invited).toBe(true); expect(out.inviteDelivered).toBe(true);
    expect(JSON.stringify(out)).not.toContain('token=');
    expect(prisma.organization.create).toHaveBeenCalled();
    expect(prisma.passwordResetToken.create.mock.calls[0][0].data.tokenHash).toHaveLength(64);
    expect(prisma.platformAuditLog.create).toHaveBeenCalled();
    expect(mail.send.mock.calls[0][0].text).toContain('/auth/reset-password?token=');
  });
});
