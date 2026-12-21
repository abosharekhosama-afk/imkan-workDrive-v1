import { createHmac } from 'node:crypto';
import {
  base32Decode,
  base32Encode,
  crossedThresholds,
  decryptMfaSecret,
  detectAbuseSignals,
  dunningSchedule,
  encryptMfaSecret,
  evaluateFlag,
  generateTotpSecret,
  hotpCode,
  impersonationAllows,
  invoiceTotals,
  ipAllowed,
  isValidCidr,
  maintenanceBlocks,
  normalizeMaintenance,
  normalizePaymentEvent,
  otpauthUri,
  refundableMinor,
  totpCode,
  verifyTotp,
  verifyWebhookHmac,
} from './platform-ops-logic';
import { canAccessPlatform } from './platform-roles';
import { resolvePaymentProvider } from './payment-provider';
import { PaymentsService } from './payments.service';
import { PlatformOpsService } from './platform-ops.service';
import { MalwareScanHook } from './platform-attachment.service';
import { buildPlatformPrivateObjectKey, parsePlatformPrivateObjectKey } from '../storage/object-key';

describe('usage thresholds + abuse', () => {
  it('crosses 70/90/100 exactly once per level', () => {
    expect(crossedThresholds(69n, 100n)).toEqual([]);
    expect(crossedThresholds(70n, 100n)).toEqual([70]);
    expect(crossedThresholds(95n, 100n)).toEqual([70, 90]);
    expect(crossedThresholds(150n, 100n)).toEqual([70, 90, 100]);
    expect(crossedThresholds(150n, null)).toEqual([]);
  });
  it('detects spikes and fraud signals, never auto-actions', () => {
    const signals = detectAbuseSignals({
      today: { upload_bytes: 500n * 1024n * 1024n, api_requests: 50n },
      trailingDailyAvg: { upload_bytes: 1024 * 1024, api_requests: 10 },
      duplicateReceiptOrgs: 2,
      rejectedActivations30d: 3,
    });
    expect(signals.map((s) => s.type)).toEqual(
      expect.arrayContaining(['UPLOAD_SPIKE', 'DUPLICATE_TRANSFER_RECEIPT', 'REPEATED_REJECTED_ACTIVATIONS']),
    );
    expect(signals.map((s) => s.type)).not.toContain('API_SPIKE');
  });
});

describe('TOTP MFA', () => {
  it('matches RFC 4226 test vectors', () => {
    // Secret "12345678901234567890" base32-encoded.
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    expect(base32Decode(secret).toString()).toBe('12345678901234567890');
    expect(hotpCode(secret, 0)).toBe('755224');
    expect(hotpCode(secret, 1)).toBe('287082');
    expect(hotpCode(secret, 2)).toBe('359152');
  });
  it('verifies with drift and rejects replay of the same step', () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000;
    const code = totpCode(secret, now);
    const step = verifyTotp(secret, code, now);
    expect(step).not.toBeNull();
    expect(verifyTotp(secret, code, now, BigInt(step!))).toBeNull();
    expect(verifyTotp(secret, '000000', now)).toBeNull();
    expect(otpauthUri(secret, 'a@b.c')).toContain('otpauth://totp/');
  });
  it('encrypts the secret at rest and decrypts only with the key', () => {
    const secret = generateTotpSecret();
    const env = { PLATFORM_MFA_ENCRYPTION_KEY: 'test-key' };
    const stored = encryptMfaSecret(secret, env)!;
    expect(stored).not.toContain(secret);
    expect(decryptMfaSecret(stored, env)).toBe(secret);
    expect(decryptMfaSecret(stored, { PLATFORM_MFA_ENCRYPTION_KEY: 'other' })).toBeNull();
    expect(encryptMfaSecret(secret, {})).toBeNull();
  });
});

describe('IP allowlist', () => {
  it('validates and matches IPv4/IPv6 CIDRs; empty list is unrestricted', () => {
    expect(isValidCidr('203.0.113.0/24')).toBe(true);
    expect(isValidCidr('203.0.113.7')).toBe(true);
    expect(isValidCidr('2001:db8::/32')).toBe(true);
    expect(isValidCidr('999.0.0.1')).toBe(false);
    expect(isValidCidr('10.0.0.0/33')).toBe(false);
    const rules = [{ id: '1', cidr: '203.0.113.0/24' }, { id: '2', cidr: '2001:db8::/32' }];
    expect(ipAllowed('203.0.113.55', rules)).toBe(true);
    expect(ipAllowed('198.51.100.1', rules)).toBe(false);
    expect(ipAllowed('2001:db8:1::1', rules)).toBe(true);
    expect(ipAllowed('198.51.100.1', [])).toBe(true);
    expect(ipAllowed(null, rules)).toBe(false);
  });
});

describe('feature flags + maintenance', () => {
  it('evaluates org/plan targeting and deterministic rollout', () => {
    const org = '00000000-0000-4000-8000-000000000001';
    expect(evaluateFlag({ key: 'x', enabled: false, rolloutPercent: 100 }, { orgId: org })).toBe(false);
    expect(evaluateFlag({ key: 'x', enabled: true, rolloutPercent: 100 }, { orgId: org })).toBe(true);
    expect(evaluateFlag({ key: 'x', enabled: true, rolloutPercent: 0, targetOrgIds: [org] }, { orgId: org })).toBe(true);
    expect(evaluateFlag({ key: 'x', enabled: true, rolloutPercent: 100, targetPlanCodes: ['team'] }, { orgId: org, planCode: 'free' })).toBe(false);
    const a = evaluateFlag({ key: 'beta', enabled: true, rolloutPercent: 50 }, { orgId: org });
    const b = evaluateFlag({ key: 'beta', enabled: true, rolloutPercent: 50 }, { orgId: org });
    expect(a).toBe(b);
  });
  it('maintenance blocks writes/logins but never platform or webhooks', () => {
    const readOnly = normalizeMaintenance({ enabled: true, mode: 'READ_ONLY' });
    expect(maintenanceBlocks(readOnly, 'POST', '/files')).toBe(true);
    expect(maintenanceBlocks(readOnly, 'GET', '/files')).toBe(false);
    expect(maintenanceBlocks(readOnly, 'POST', '/platform/operations/maintenance')).toBe(false);
    expect(maintenanceBlocks(readOnly, 'POST', '/billing/webhooks/x')).toBe(false);
    const blockLogin = normalizeMaintenance({ enabled: true, mode: 'BLOCK_LOGIN' });
    expect(maintenanceBlocks(blockLogin, 'POST', '/auth/login')).toBe(true);
    expect(maintenanceBlocks(blockLogin, 'POST', '/files')).toBe(false);
    expect(maintenanceBlocks(normalizeMaintenance(null), 'POST', '/files')).toBe(false);
  });
});

describe('impersonation rules', () => {
  it('read-only rejects writes; sensitive paths always forbidden', () => {
    expect(impersonationAllows('READ_ONLY', 'GET', '/files')).toBe(true);
    expect(impersonationAllows('READ_ONLY', 'POST', '/files')).toBe(false);
    expect(impersonationAllows('WRITE', 'POST', '/files')).toBe(true);
    expect(impersonationAllows('WRITE', 'DELETE', '/files/1')).toBe(false);
    expect(impersonationAllows('WRITE', 'POST', '/auth/change-password')).toBe(false);
    expect(impersonationAllows('WRITE', 'POST', '/billing/cancel')).toBe(false);
    expect(impersonationAllows('WRITE', 'GET', '/platform/operations/usage')).toBe(false);
  });
  it('role matrix: support requests, only owner/admin approve, read-only never writes', () => {
    expect(canAccessPlatform('SUPPORT', 'impersonation:request')).toBe(true);
    expect(canAccessPlatform('SUPPORT', 'impersonation:approve')).toBe(false);
    expect(canAccessPlatform('READ_ONLY', 'ops:write')).toBe(false);
    expect(canAccessPlatform('READ_ONLY', 'usage:read')).toBe(true);
    expect(canAccessPlatform('SUPPORT', 'usage:read')).toBe(false);
    expect(canAccessPlatform('BILLING', 'billing:write')).toBe(true);
  });
});

describe('webhook HMAC + payment events', () => {
  const secret = 'whsec_test';
  const raw = Buffer.from(JSON.stringify({ id: 'evt_1', type: 'payment.succeeded' }));
  it('accepts sha256= and t=/v1= shapes, rejects bad signatures and no secret', () => {
    const hex = createHmac('sha256', secret).update(raw).digest('hex');
    expect(verifyWebhookHmac({ rawBody: raw, signatureHeader: `sha256=${hex}`, secret })).toBe(true);
    expect(verifyWebhookHmac({ rawBody: raw, signatureHeader: hex, secret })).toBe(true);
    expect(verifyWebhookHmac({ rawBody: raw, signatureHeader: 'sha256=deadbeef', secret })).toBe(false);
    expect(verifyWebhookHmac({ rawBody: raw, signatureHeader: `sha256=${hex}`, secret: null })).toBe(false);
    const t = Math.floor(Date.now() / 1000);
    const signed = createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex');
    expect(verifyWebhookHmac({ rawBody: raw, signatureHeader: `t=${t},v1=${signed}`, secret })).toBe(true);
    expect(verifyWebhookHmac({ rawBody: raw, signatureHeader: `t=${t - 3600},v1=${signed}`, secret })).toBe(false);
  });
  it('normalizes provider payloads onto internal events', () => {
    const event = normalizePaymentEvent({
      id: 'evt_9', type: 'charge.dispute.created',
      data: { object: { id: 'dp_1', charge: 'ch_1', amount: 1200, currency: 'usd', metadata: { orgId: 'org-1' } } },
    });
    expect(event.type).toBe('dispute.opened');
    expect(event.orgId).toBe('org-1');
    expect(event.amountMinor).toBe(1200);
  });
  it('gateway is disabled without owner configuration — nothing invented', () => {
    const { provider, status } = resolvePaymentProvider({});
    expect(status.configured).toBe(false);
    expect(status.provider).toBeNull();
    expect(provider.configured()).toBe(false);
    const webhookOnly = resolvePaymentProvider({ PAYMENT_PROVIDER: 'example', PAYMENT_WEBHOOK_SECRET: 's' });
    expect(webhookOnly.status.mode).toBe('webhook-only');
    expect(webhookOnly.status.configured).toBe(false);
  });
});

describe('dunning + invoice math', () => {
  it('schedules attempts at +1/+3/+5/+7 days', () => {
    const due = new Date('2026-12-21T00:00:00Z');
    const schedule = dunningSchedule(due);
    expect(schedule.map((s) => s.attemptNumber)).toEqual([1, 2, 3, 4]);
    expect(schedule[3].scheduledAt.toISOString()).toBe('2026-12-28T00:00:00.000Z');
  });
  it('computes totals/due and refundable caps', () => {
    expect(invoiceTotals({ subtotalMinor: 1000, discountMinor: 100, taxMinor: 50, amountPaidMinor: 200 }))
      .toEqual({ totalMinor: 950, amountDueMinor: 750 });
    expect(refundableMinor(1000, 400)).toBe(600);
    expect(refundableMinor(1000, 1200)).toBe(0);
  });
});

describe('private attachment keys + scan hook honesty', () => {
  it('builds/parses platform_private keys with org isolation segment', () => {
    const org = '00000000-0000-4000-8000-0000000000aa';
    const id = '00000000-0000-4000-8000-0000000000bb';
    const key = buildPlatformPrivateObjectKey(org, 'transfer', id);
    expect(key).toBe(`platform_private/${org}/transfer/${id}`);
    expect(parsePlatformPrivateObjectKey(key)).toEqual({ orgId: org, kind: 'transfer', attachmentId: id });
    expect(parsePlatformPrivateObjectKey('platform_private/../etc')).toBeNull();
  });
  it('reports NOT_SCANNED when no engine is configured', async () => {
    const hook = new MalwareScanHook({ get: () => undefined } as any);
    const result = await hook.scan(Buffer.from('x'), { fileName: 'a.pdf', mimeType: 'application/pdf', sha256: 'a'.repeat(64) });
    expect(result.status).toBe('NOT_SCANNED');
  });
});

describe('payments service guards (mocked DB)', () => {
  const actor = { userId: 'staff-1', role: 'BILLING' as const };
  function paymentsWith(db: any, env: Record<string, string> = {}) {
    const config = { get: (k: string) => env[k] } as any;
    return new PaymentsService(db, config);
  }
  it('checkout fails honestly while the gateway is disabled', async () => {
    const service = paymentsWith({});
    await expect(
      service.createCheckout({ sub: 'u1', org_id: 'o1', email: 'a@b.c', role: 'SUPER_ADMIN' }, {}),
    ).rejects.toMatchObject({ response: { code: 'PAYMENT_PROVIDER_NOT_CONFIGURED' } });
  });
  it('webhook rejects unknown provider and bad signature, dedupes by event id', async () => {
    const stored: any[] = [];
    const db: any = {
      billingWebhookEvent: {
        findUnique: async ({ where }: any) =>
          stored.find((r) => r.provider === where.provider_eventId.provider && r.eventId === where.provider_eventId.eventId) ?? null,
        create: async ({ data }: any) => { const row = { id: `w${stored.length}`, ...data }; stored.push(row); return row; },
        update: async ({ where, data }: any) => {
          const row = stored.find((r) => r.id === where.id);
          if (row) Object.assign(row, data);
          return row ?? {};
        },
      },
      paymentRecord: { upsert: async () => ({ id: 'p1', amountMinor: 500 }) },
      paymentReceipt: { findUnique: async () => null, create: async () => ({}) },
    };
    const service = paymentsWith(db, { PAYMENT_PROVIDER: 'example', PAYMENT_WEBHOOK_SECRET: 'whsec' });
    const payload = { id: 'evt_1', type: 'payment.succeeded', data: { object: { id: 'ch_1', amount: 500, currency: 'usd', metadata: { orgId: 'org-1' } } } };
    const raw = Buffer.from(JSON.stringify(payload));
    await expect(service.handleWebhook('other', raw, {}, payload)).rejects.toThrow('Unknown payment provider');
    await expect(service.handleWebhook('example', raw, { 'x-signature': 'sha256=bad' }, payload))
      .rejects.toThrow('Invalid webhook signature');
    const sig = createHmac('sha256', 'whsec').update(raw).digest('hex');
    const first = await service.handleWebhook('example', raw, { 'x-signature': `sha256=${sig}` }, payload);
    expect(first).toMatchObject({ received: true, duplicate: false, processed: true });
    const second = await service.handleWebhook('example', raw, { 'x-signature': `sha256=${sig}` }, payload);
    expect(second).toMatchObject({ received: true, duplicate: true });
  });
  it('refund cannot exceed the refundable amount', async () => {
    const db: any = {
      paymentRecord: { findUnique: async () => ({ id: 'p1', orgId: 'o1', amountMinor: 1000, currency: 'USD', status: 'SUCCEEDED', method: 'BANK_TRANSFER', invoiceId: null }) },
      paymentRefund: { aggregate: async () => ({ _sum: { amountMinor: 800 } }) },
    };
    const service = paymentsWith(db);
    await expect(service.createRefund(actor, { paymentId: 'p1', amountMinor: 300, reason: 'x' }))
      .rejects.toThrow(/refundable/);
  });
});

describe('impersonation approval guards (mocked DB)', () => {
  it('requester cannot approve their own request; write needs owner', async () => {
    const row = {
      id: 'imp-1', orgId: 'org-1', staffUserId: 'staff-1', status: 'PENDING_APPROVAL',
      mode: 'READ_ONLY', organization: { id: 'org-1', name: 'Org', ownerId: 'owner-1' },
    };
    const db: any = {
      impersonationSession: { findUnique: async () => row },
    };
    const service = new PlatformOpsService(db, { get: () => undefined } as any);
    await expect(
      service.decideImpersonation({ userId: 'staff-1', role: 'PLATFORM_ADMIN' }, 'imp-1', 'approve', {}),
    ).rejects.toThrow(/own impersonation/);
    row.mode = 'WRITE';
    await expect(
      service.decideImpersonation({ userId: 'staff-2', role: 'PLATFORM_ADMIN' }, 'imp-1', 'approve', {}),
    ).rejects.toThrow(/platform-owner/);
  });
});
