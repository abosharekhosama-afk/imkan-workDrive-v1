import { createHash } from 'node:crypto';
import {
  APPROVED_PLANS,
  GIB,
  canAddSeat,
  classifyPlanChange,
  computeEffectiveLimits,
  lifecycleSteps,
  monthlyAmountMinor,
  normalizeBankSettings,
  normalizeTaxSettings,
  proratedUpgradeMinor,
  seatUsage,
  subscriptionAllowsWrite,
  taxMinorFor,
  validateReceipt,
  validateSeats,
} from './billing-logic';
import { canAccessPlatform } from './platform-roles';
import { BillingService } from './billing.service';

describe('approved pricing seed data', () => {
  it('matches owner-approved USD cost pricing', () => {
    const byCode = Object.fromEntries(APPROVED_PLANS.map((p) => [p.code, p]));
    expect(byCode.free.storageBytes).toBe(2n * GIB);
    expect(byCode.free.amountMinor).toBe(0);
    expect(byCode.starter.storageBytes).toBe(100n * GIB);
    expect(byCode.starter.amountMinor).toBe(300);
    expect(byCode.team.storageBytes).toBe(500n * GIB);
    expect(byCode.team.amountMinor).toBe(600);
    expect(byCode.business.storageBytes).toBe(2048n * GIB);
    expect(byCode.business.amountMinor).toBe(1200);
    for (const code of ['starter', 'team', 'business']) {
      expect(byCode[code].minSeats).toBe(3);
      expect(byCode[code].trialDays).toBe(14);
    }
  });

  it('enforces minimum seats and computes monthly totals with extra storage', () => {
    expect(() => validateSeats({ minSeats: 3 }, 2)).toThrow(/at least 3/);
    expect(validateSeats({ minSeats: 3 }, 3)).toBe(3);
    // 3 seats Starter $9 + 100GB extra at $0.06 = $15.00
    expect(monthlyAmountMinor({ pricePerUserMinor: 300, seats: 3, extraStorageGb: 100 })).toBe(1500);
  });
});

describe('proration and plan change classification', () => {
  const start = new Date('2026-12-01T00:00:00Z');
  const end = new Date('2026-12-31T00:00:00Z');
  it('charges only the remaining fraction of the upgrade difference', () => {
    // Half the period left: ($18-$9)/2 = $4.50
    expect(
      proratedUpgradeMinor({
        oldMonthlyMinor: 900,
        newMonthlyMinor: 1800,
        periodStart: start,
        periodEnd: end,
        now: new Date('2026-12-16T00:00:00Z'),
      }),
    ).toBe(450);
    expect(
      proratedUpgradeMinor({
        oldMonthlyMinor: 1800,
        newMonthlyMinor: 900,
        periodStart: start,
        periodEnd: end,
        now: start,
      }),
    ).toBe(0);
  });
  it('classifies upgrade/downgrade/same', () => {
    expect(classifyPlanChange(900, 1800)).toBe('upgrade');
    expect(classifyPlanChange(1800, 900)).toBe('downgrade');
    expect(classifyPlanChange(900, 900)).toBe('same');
  });
});

describe('subscription lifecycle', () => {
  it('trial expiry enters 7-day grace then read-only with 90-day retention', () => {
    const trialEndsAt = new Date('2026-12-15T00:00:00Z');
    const steps = lifecycleSteps({ status: 'TRIALING', trialEndsAt }, new Date('2026-12-16T00:00:00Z'));
    expect(steps.map((s) => s.to)).toEqual(['GRACE']);
    expect(steps[0].graceEndsAt?.toISOString()).toBe('2026-12-22T00:00:00.000Z');
    const later = lifecycleSteps(
      { status: 'GRACE', graceEndsAt: steps[0].graceEndsAt },
      new Date('2026-12-23T00:00:00Z'),
    );
    expect(later.map((s) => s.to)).toEqual(['READ_ONLY']);
    expect(later[0].retentionEndsAt?.toISOString()).toBe('2027-03-22T00:00:00.000Z');
  });

  it('paid period end records PAST_DUE then GRACE, then READ_ONLY', () => {
    const end = new Date('2026-12-31T00:00:00Z');
    const steps = lifecycleSteps({ status: 'ACTIVE', currentPeriodEnd: end }, new Date('2027-01-02T00:00:00Z'));
    expect(steps.map((s) => s.to)).toEqual(['PAST_DUE', 'GRACE']);
    const all = lifecycleSteps({ status: 'ACTIVE', currentPeriodEnd: end }, new Date('2027-01-20T00:00:00Z'));
    expect(all.map((s) => s.to)).toEqual(['PAST_DUE', 'GRACE', 'READ_ONLY']);
  });

  it('cancel-at-period-end goes read-only, and write access follows status', () => {
    const end = new Date('2026-12-31T00:00:00Z');
    const steps = lifecycleSteps(
      { status: 'ACTIVE', currentPeriodEnd: end, cancelAtPeriodEnd: true },
      new Date('2027-01-01T00:00:00Z'),
    );
    expect(steps.map((s) => s.to)).toEqual(['READ_ONLY']);
    expect(subscriptionAllowsWrite('GRACE')).toBe(true);
    expect(subscriptionAllowsWrite('READ_ONLY')).toBe(false);
    expect(subscriptionAllowsWrite('CANCELLED')).toBe(false);
    expect(subscriptionAllowsWrite(null)).toBe(true); // grandfathered
  });
});

describe('effective limits', () => {
  it('grandfathered orgs keep their existing quota, seats unlimited', () => {
    const limits = computeEffectiveLimits({
      subscription: null,
      overrides: {},
      grandfatheredQuotaBytes: 10n * GIB,
    });
    expect(limits.storageBytes).toBe(10n * GIB);
    expect(limits.seats).toBeNull();
    expect(limits.source).toBe('grandfathered');
    expect(limits.allowsWrite).toBe(true);
  });

  it('override beats plan; plan includes purchased extra storage and seats', () => {
    const sub = {
      status: 'ACTIVE',
      seats: 5,
      extraStorageGb: 50,
      planStorageBytes: 100n * GIB,
      planSeatsEntitlement: null,
    };
    const plan = computeEffectiveLimits({ subscription: sub, overrides: {}, grandfatheredQuotaBytes: 10n * GIB });
    expect(plan.storageBytes).toBe(150n * GIB);
    expect(plan.seats).toBe(5);
    const overridden = computeEffectiveLimits({
      subscription: sub,
      overrides: { storage_bytes: 500n * GIB, seats: 2n },
      grandfatheredQuotaBytes: 10n * GIB,
    });
    expect(overridden.storageBytes).toBe(500n * GIB);
    expect(overridden.seats).toBe(2); // lowering works too
    expect(overridden.source).toBe('override');
  });

  it('guests are seat-free: only members + pending invitations count', () => {
    expect(seatUsage({ activeMembers: 3, pendingInvitations: 1 })).toBe(4);
    expect(canAddSeat(4, 5)).toBe(true);
    expect(canAddSeat(5, 5)).toBe(false);
    expect(canAddSeat(100, null)).toBe(true);
  });
});

describe('receipt validation and settings honesty', () => {
  const pdf = Buffer.from('%PDF-1.4 fake receipt');
  it('accepts PDF/image by magic bytes, rejects disguised files', () => {
    const ok = validateReceipt({ fileName: 'r.pdf', contentBase64: pdf.toString('base64') });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.mimeType).toBe('application/pdf');
    const disguised = validateReceipt({
      fileName: 'r.pdf',
      mimeType: 'application/pdf',
      contentBase64: Buffer.from('MZ executable').toString('base64'),
    });
    expect(disguised.ok).toBe(false);
    expect(validateReceipt({ contentBase64: '' }).ok).toBe(false);
  });

  it('bank/tax start empty and tax is never invented', () => {
    expect(normalizeBankSettings(null).configured).toBe(false);
    expect(normalizeBankSettings({ bankName: 'X' }).configured).toBe(false);
    expect(
      normalizeBankSettings({ bankName: 'X', accountName: 'Y', iban: 'ZZ00' }).configured,
    ).toBe(true);
    const tax = normalizeTaxSettings(null);
    expect(tax.configured).toBe(false);
    expect(taxMinorFor(10000, tax)).toBe(0);
  });
});

describe('billing permissions matrix', () => {
  it('owner/admin/billing write; support and read-only restricted; settings owner-only', () => {
    for (const role of ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING']) {
      expect(canAccessPlatform(role, 'billing:write')).toBe(true);
      expect(canAccessPlatform(role, 'billing:read')).toBe(true);
    }
    for (const role of ['SUPPORT', 'READ_ONLY']) {
      expect(canAccessPlatform(role, 'billing:write')).toBe(false);
      expect(canAccessPlatform(role, 'billing:read')).toBe(false);
    }
    expect(canAccessPlatform('PLATFORM_OWNER', 'billing:settings')).toBe(true);
    expect(canAccessPlatform('PLATFORM_ADMIN', 'billing:settings')).toBe(false);
    expect(canAccessPlatform('BILLING', 'billing:settings')).toBe(false);
    expect(canAccessPlatform('SUPER_ADMIN', 'billing:read')).toBe(false);
  });
});

// ---------- manual activation atomicity / anti-fraud / isolation ----------

function fakeBilling() {
  const state: any = {
    request: {
      id: 'req-1',
      number: 7,
      orgId: 'org-1',
      planId: 'plan-team',
      priceId: 'price-team',
      kind: 'NEW',
      seats: 3,
      extraStorageGb: 0,
      amountMinor: 1800,
      currency: 'USD',
      transferReference: 'REF-123',
      transferDate: new Date(),
      status: 'PENDING',
      plan: { code: 'team', nameAr: 'الفريق', nameEn: 'Team' },
      receipts: [{ id: 'rcpt-1', sha256: createHash('sha256').update('receipt').digest('hex') }],
      organization: { id: 'org-1', name: 'Org One' },
    },
    payments: [] as any[],
    invoices: [] as any[],
    subscriptions: [] as any[],
    audits: [] as any[],
    failPayment: false,
  };
  const tx: any = {
    manualActivationRequest: {
      findUnique: async () => state.request,
      update: async ({ data }: any) => Object.assign(state.request, data),
      findMany: async () => [],
    },
    storageQuota: { findUnique: async () => ({ quotaBytes: 10n * GIB }) },
    subscription: {
      findFirst: async () => state.subscriptions[0] ?? null,
      create: async ({ data }: any) => {
        const row = { id: 'sub-1', ...data };
        state.subscriptions.push(row);
        return row;
      },
      update: async ({ data }: any) => Object.assign(state.subscriptions[0], data),
    },
    subscriptionEvent: { create: async () => ({}) },
    planPrice: { findUnique: async () => ({ amountMinor: 600 }) },
    invoice: {
      create: async ({ data }: any) => {
        const row = { id: 'inv-1', number: 1, ...data };
        state.invoices.push(row);
        return row;
      },
    },
    paymentRecord: {
      create: async ({ data }: any) => {
        if (state.failPayment) throw new Error('unique constraint');
        if (
          state.payments.some(
            (p: any) =>
              (data.transferReference && p.transferReference === data.transferReference) ||
              (data.receiptSha256 && p.receiptSha256 === data.receiptSha256),
          )
        ) {
          throw new Error('unique constraint');
        }
        const row = { id: 'pay-1', ...data };
        state.payments.push(row);
        return row;
      },
      findMany: async ({ where }: any) =>
        state.payments.filter(
          (p: any) =>
            (where.transferReference && p.transferReference === where.transferReference) ||
            (where.receiptSha256?.in && where.receiptSha256.in.includes(p.receiptSha256)),
        ),
    },
    manualActivationMessage: { create: async () => ({}) },
    manualActivationReceipt: { findMany: async () => [] },
    platformAuditLog: {
      create: async ({ data }: any) => {
        state.audits.push(data);
        return data;
      },
    },
  };
  const prisma: any = {
    ...tx,
    $transaction: async (fn: any) => {
      // Snapshot/rollback to prove atomicity semantics of the caller.
      const snapshot = JSON.stringify({
        request: state.request,
        payments: state.payments,
        invoices: state.invoices,
        subscriptions: state.subscriptions,
      });
      try {
        return await fn(tx);
      } catch (error) {
        const restored = JSON.parse(snapshot);
        state.request = restored.request;
        state.payments = restored.payments;
        state.invoices = restored.invoices;
        state.subscriptions = restored.subscriptions;
        throw error;
      }
    },
  };
  const service = new BillingService(prisma, { get: () => 'test-secret' } as any, undefined);
  (service as any).seeded = true;
  (service as any).getSettings = async () => ({
    bankTransfer: normalizeBankSettings(null),
    tax: normalizeTaxSettings(null),
    annualDiscount: { configured: false, percentBp: null },
  });
  (service as any).syncQuota = async () => null;
  (service as any).notifyOrgOwner = async () => undefined;
  (service as any).platformActivation = async () => ({ id: state.request.id, status: state.request.status });
  (service as any).liveSubscription = async () => state.subscriptions[0] ?? null;
  return { service, state };
}

const actor = { userId: 'staff-1', role: 'BILLING' as const };

describe('manual activation review', () => {
  it('approve activates atomically: subscription + paid invoice + payment + audit', async () => {
    const { service, state } = fakeBilling();
    const result: any = await service.reviewActivation(actor, 'req-1', { action: 'approve' });
    expect(state.request.status).toBe('APPROVED');
    expect(state.subscriptions).toHaveLength(1);
    expect(state.subscriptions[0].status).toBe('ACTIVE');
    expect(state.subscriptions[0].grandfatheredQuotaBytes).toBe(10n * GIB);
    expect(state.invoices[0].status).toBe('PAID');
    expect(state.invoices[0].totalMinor).toBe(1800);
    expect(state.payments).toHaveLength(1);
    expect(state.audits.some((a: any) => a.action === 'billing.activation.approve')).toBe(true);
    expect(result.invoice.displayNumber).toBe('INV-000001');
  });

  it('duplicate transfer reference / receipt hash is blocked (anti-fraud)', async () => {
    const { service, state } = fakeBilling();
    state.payments.push({
      id: 'pay-old',
      transferReference: 'REF-123',
      receiptSha256: state.request.receipts[0].sha256,
    });
    await expect(service.reviewActivation(actor, 'req-1', { action: 'approve' })).rejects.toThrow(
      /already used/,
    );
    expect(state.request.status).toBe('PENDING');
    expect(state.subscriptions).toHaveLength(0);
  });

  it('a failure mid-approval rolls everything back (no half activation)', async () => {
    const { service, state } = fakeBilling();
    state.failPayment = true;
    await expect(service.reviewActivation(actor, 'req-1', { action: 'approve' })).rejects.toThrow();
    expect(state.request.status).toBe('PENDING');
    expect(state.subscriptions).toHaveLength(0);
    expect(state.invoices).toHaveLength(0);
  });

  it('reject and needs_info require a reason and notify via message', async () => {
    const { service, state } = fakeBilling();
    await expect(service.reviewActivation(actor, 'req-1', { action: 'reject' })).rejects.toThrow(
      /reason/,
    );
    await service.reviewActivation(actor, 'req-1', { action: 'needs_info', note: 'Receipt is unreadable' });
    expect(state.request.status).toBe('NEEDS_INFO');
  });

  it('signed receipt links verify and expire; cross-org download is hidden', async () => {
    const { service } = fakeBilling();
    const path = service.signedReceiptPath('rcpt-1');
    const url = new URL(path, 'http://localhost');
    expect(
      service.verifySignedReceipt('rcpt-1', url.searchParams.get('exp'), url.searchParams.get('sig')),
    ).toBe(true);
    expect(service.verifySignedReceipt('rcpt-1', '1', url.searchParams.get('sig'))).toBe(false);
    expect(service.verifySignedReceipt('other', url.searchParams.get('exp'), url.searchParams.get('sig'))).toBe(false);

    const prisma: any = {
      manualActivationReceipt: {
        findUnique: async () => ({
          id: 'rcpt-1',
          fileName: 'r.pdf',
          mimeType: 'application/pdf',
          contentBase64: Buffer.from('%PDF-').toString('base64'),
          request: { orgId: 'org-1' },
        }),
      },
    };
    const svc = new BillingService(prisma, { get: () => 's' } as any, undefined);
    await expect(svc.downloadReceipt('rcpt-1', { orgId: 'org-2' })).rejects.toThrow(/not found/i);
    await expect(svc.downloadReceipt('rcpt-1', { orgId: 'org-1' })).resolves.toMatchObject({
      mimeType: 'application/pdf',
    });
    await expect(svc.downloadReceipt('rcpt-1', { staff: true })).resolves.toBeTruthy();
  });
});

describe('approved plans seed reconciliation (live pricing defect)', () => {
  function fakeSeedDb() {
    const plans: any[] = [
      { id: 'old-starter', code: 'starter', nameEn: 'Starter', status: 'ACTIVE', visibility: 'PUBLIC', sortOrder: 1 },
      { id: 'old-pro', code: 'pro', nameEn: 'Pro', status: 'ACTIVE', visibility: 'PUBLIC', sortOrder: 2 },
      { id: 'old-ent', code: 'enterprise', nameEn: 'Enterprise', status: 'ACTIVE', visibility: 'PUBLIC', sortOrder: 3 },
    ];
    const prices: any[] = [
      { id: 'price-old-starter', planId: 'old-starter', interval: 'MONTH', currency: 'USD', amountMinor: 0, effectiveTo: null, effectiveFrom: new Date(0) },
      { id: 'price-old-pro', planId: 'old-pro', interval: 'MONTH', currency: 'USD', amountMinor: 1200, effectiveTo: null, effectiveFrom: new Date(0) },
    ];
    const entitlements: any[] = [
      { planId: 'old-starter', key: 'storage_bytes', valueNumeric: 10n * GIB, valueBool: null },
    ];
    const settings = new Map<string, any>();
    const subscriptions = [{ id: 'sub-1', planId: 'old-pro', priceId: 'price-old-pro' }];
    const db: any = {
      plan: {
        updateMany: async ({ where, data }: any) => {
          for (const p of plans) {
            if (!where.code.notIn.includes(p.code) && p.status === where.status && p.visibility === where.visibility) Object.assign(p, data);
          }
        },
        upsert: async ({ where, create, update }: any) => {
          const found = plans.find((p) => p.code === where.code);
          if (found) { Object.assign(found, update); return found; }
          plans.push({ ...create }); return plans[plans.length - 1];
        },
      },
      planPrice: {
        findFirst: async ({ where }: any) =>
          prices.filter((p) => p.planId === where.planId && !p.effectiveTo).at(-1) ?? null,
        update: async ({ where, data }: any) => Object.assign(prices.find((p) => p.id === where.id), data),
        create: async ({ data }: any) => {
          if (data.id && prices.some((p) => p.id === data.id)) throw new Error('duplicate id');
          const row = { id: data.id ?? `price-${prices.length + 1}`, effectiveTo: null, ...data };
          prices.push(row); return row;
        },
      },
      planEntitlement: {
        upsert: async ({ where, create, update }: any) => {
          const found = entitlements.find((e) => e.planId === where.planId_key.planId && e.key === where.planId_key.key);
          if (found) { Object.assign(found, update); return found; }
          entitlements.push({ ...create }); return entitlements[entitlements.length - 1];
        },
      },
      platformSetting: {
        findUnique: async ({ where }: any) => settings.get(where.key) ?? null,
        upsert: async ({ where, create, update }: any) => {
          const found = settings.get(where.key);
          if (found) { Object.assign(found, update); return found; }
          settings.set(where.key, { ...create }); return settings.get(where.key);
        },
      },
    };
    db.$transaction = async (fn: any) => fn(db);
    return { db, plans, prices, entitlements, settings, subscriptions };
  }

  it('retires old public plans, corrects approved price/storage, preserves subscriptions', async () => {
    const { db, plans, prices, entitlements, subscriptions } = fakeSeedDb();
    const svc = new BillingService(db, { get: () => 's' } as any, undefined);
    await svc.ensureSeeded();
    const pub = plans.filter((p) => p.status === 'ACTIVE' && p.visibility === 'PUBLIC').map((p) => p.code).sort();
    expect(pub).toEqual(['business', 'free', 'starter', 'team']);
    expect(plans.find((p) => p.code === 'pro')).toMatchObject({ status: 'ARCHIVED', visibility: 'PRIVATE' });
    expect(plans.find((p) => p.code === 'enterprise')).toMatchObject({ status: 'ARCHIVED', visibility: 'PRIVATE' });
    const starter = plans.find((p) => p.code === 'starter');
    expect(starter.minSeats).toBe(3);
    const current = prices.filter((p) => p.planId === starter.id && !p.effectiveTo);
    expect(current).toHaveLength(1);
    expect(current[0].amountMinor).toBe(300);
    expect(prices.find((p) => p.id === 'price-old-starter').effectiveTo).not.toBeNull();
    expect(entitlements.find((e) => e.planId === starter.id && e.key === 'storage_bytes').valueNumeric).toBe(100n * GIB);
    // Existing subscription on the retired plan is untouched.
    expect(subscriptions[0]).toEqual({ id: 'sub-1', planId: 'old-pro', priceId: 'price-old-pro' });
    expect(prices.find((p) => p.id === 'price-old-pro').effectiveTo).toBeNull();
  });

  it('is a no-op after the seed marker, preserving later owner price edits', async () => {
    const { db, prices } = fakeSeedDb();
    const svc = new BillingService(db, { get: () => 's' } as any, undefined);
    await svc.ensureSeeded();
    const starterPrice = prices.filter((p) => !p.effectiveTo && p.amountMinor === 300)[0];
    starterPrice.amountMinor = 350; // owner edit after seed
    const count = prices.length;
    const svc2 = new BillingService(db, { get: () => 's' } as any, undefined);
    await svc2.ensureSeeded();
    expect(prices).toHaveLength(count);
    expect(starterPrice.amountMinor).toBe(350);
  });
});
