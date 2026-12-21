import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { runWithoutTenant } from '../auth/tenant-context';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { MailService } from '../mail/mail.service';
import { PlatformAttachmentService } from './platform-attachment.service';
import { writePlatformAudit, type PlatformActor } from './platform-audit';
import { clampPagination } from './platform-roles';
import {
  ACTIVATION_REQUEST_TTL_DAYS,
  APPROVED_PLANS,
  APPROVED_PLANS_SEED_VERSION,
  EMPTY_BANK_SETTINGS,
  EMPTY_TAX_SETTINGS,
  EXTRA_STORAGE_GB_PRICE_MINOR,
  GIB,
  addDays,
  addMonths,
  canAddSeat,
  canTransitionSubscription,
  classifyPlanChange,
  computeEffectiveLimits,
  isLimitKey,
  lifecycleSteps,
  monthlyAmountMinor,
  normalizeBankSettings,
  normalizeTaxSettings,
  proratedUpgradeMinor,
  seatUsage,
  taxMinorFor,
  validateExtraStorageGb,
  validateReceipt,
  validateSeats,
  type BankTransferSettings,
  type EffectiveLimits,
  type TaxSettings,
} from './billing-logic';

/**
 * Billing core (Phase 2): plans/pricing, subscription lifecycle,
 * effective limits + enforcement, per-account overrides, limit-raise
 * requests, manual bank-transfer activation with private receipts and
 * anti-fraud checks, invoices/payment records, owner settings.
 *
 * Invariants:
 * - An org with no subscription keeps its existing StorageQuota
 *   (grandfathered) — never silently downgraded.
 * - Amounts are computed server-side in USD minor units and locked
 *   on the activation request.
 * - Bank/tax/annual-discount values come only from owner-configured
 *   PlatformSetting rows; empty means a clear pending state.
 * - Every platform write is audited in the same transaction.
 * Prisma delegates for Phase-2 models are accessed dynamically (same
 * pattern as support) until the client is regenerated with the
 * schema engine available.
 */
@Injectable()
export class BillingService implements OnModuleInit {
  private readonly logger = new Logger(BillingService.name);
  private seeded = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly mail?: MailService,
    @Optional() private readonly attachments?: PlatformAttachmentService,
  ) {}

  /** Seed/reconcile approved plans on boot; never block startup. */
  async onModuleInit(): Promise<void> {
    try {
      await this.ensureSeeded();
    } catch (error) {
      this.logger.warn(
        `Approved plans seed skipped at boot (will retry lazily): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Store a transfer receipt in private object storage (R2/local). */
  private async storeReceipt(orgId: string, uploaderId: string, check: any, sha256: string) {
    if (this.attachments) {
      const result = await this.attachments.store({
        orgId, kind: 'transfer', uploaderId,
        fileName: check.fileName, mimeType: check.mimeType,
        bytes: check.bytes, sha256,
      });
      return {
        id: result.id, fileName: check.fileName, mimeType: check.mimeType,
        sizeBytes: check.bytes.length, sha256,
        contentBase64: result.contentBase64, storageKey: result.storageKey,
        scanStatus: result.scanStatus, scanDetail: result.scanDetail,
      };
    }
    return {
      fileName: check.fileName, mimeType: check.mimeType,
      sizeBytes: check.bytes.length, sha256,
      contentBase64: check.contentBase64, storageKey: null,
      scanStatus: 'NOT_SCANNED', scanDetail: 'No malware scan engine configured',
    };
  }

  private db(): any {
    return this.prisma as any;
  }
  private crossOrg<T>(fn: () => Promise<T>): Promise<T> {
    return runWithoutTenant(fn);
  }

  // ---------- seed (idempotent) ----------

  /**
   * Idempotent approved-plans seed, reconciled once per seed version.
   *
   * Live defect 2026-12-21: /pricing showed pre-approval plans
   * (Starter $0/10GB, Pro $12/1TB, Enterprise $49/unlimited) because
   * the old seed early-returned whenever >=4 plan rows existed and
   * never retired or corrected existing rows. Now, until the seed
   * version marker is recorded, boot (or first pricing read):
   * - archives + privatises every non-approved PUBLIC/ACTIVE plan
   *   (rows and their subscriptions/prices are preserved, only
   *   public sale stops; org quotas are untouched);
   * - upserts the approved plans with correct names/limits;
   * - closes a wrong current price and opens the approved one
   *   (historical price rows and live subscriptions keep theirs);
   * - corrects storage/seat/extra-storage entitlements.
   * Once the marker exists this is a no-op, so later owner edits to
   * prices/plans from the platform console are never reverted.
   */
  async ensureSeeded(): Promise<void> {
    if (this.seeded) return;
    const db = this.db();
    const marker = await db.platformSetting
      .findUnique({ where: { key: 'approved_plans_seed_version' } })
      .catch(() => null);
    if ((marker?.value as any)?.version === APPROVED_PLANS_SEED_VERSION) {
      this.seeded = true;
      return;
    }
    await this.crossOrg(() =>
      db.$transaction(async (tx: any) => {
        const inside = await tx.platformSetting.findUnique({
          where: { key: 'approved_plans_seed_version' },
        });
        if ((inside?.value as any)?.version === APPROVED_PLANS_SEED_VERSION) return;
        await tx.plan.updateMany({
          where: {
            code: { notIn: APPROVED_PLANS.map((p) => p.code) },
            status: 'ACTIVE',
            visibility: 'PUBLIC',
          },
          data: { status: 'ARCHIVED', visibility: 'PRIVATE' },
        });
        for (const plan of APPROVED_PLANS) {
          const fields = {
            nameAr: plan.nameAr,
            nameEn: plan.nameEn,
            descriptionAr: plan.descriptionAr,
            descriptionEn: plan.descriptionEn,
            status: 'ACTIVE',
            visibility: 'PUBLIC',
            sortOrder: plan.sortOrder,
            trialDays: plan.trialDays,
            minSeats: plan.minSeats,
            isDefaultFree: plan.isDefaultFree,
          };
          const row = await tx.plan.upsert({
            where: { code: plan.code },
            create: { id: plan.id, code: plan.code, ...fields },
            update: fields,
          });
          const current = await tx.planPrice.findFirst({
            where: { planId: row.id, interval: 'MONTH', effectiveTo: null },
            orderBy: { effectiveFrom: 'desc' },
          });
          if (!current || current.amountMinor !== plan.amountMinor || current.currency !== 'USD') {
            const now = new Date();
            if (current) {
              await tx.planPrice.update({
                where: { id: current.id },
                data: { effectiveTo: now },
              });
            }
            await tx.planPrice
              .create({
                data: {
                  id: plan.priceId,
                  planId: row.id,
                  currency: 'USD',
                  interval: 'MONTH',
                  amountMinor: plan.amountMinor,
                  taxBehavior: 'UNCONFIGURED',
                  effectiveFrom: now,
                },
              })
              .catch(() =>
                tx.planPrice.create({
                  data: {
                    planId: row.id,
                    currency: 'USD',
                    interval: 'MONTH',
                    amountMinor: plan.amountMinor,
                    taxBehavior: 'UNCONFIGURED',
                    effectiveFrom: now,
                  },
                }),
              );
          }
          const entitlements: [string, bigint | null, boolean | null][] = [
            ['storage_bytes', plan.storageBytes, null],
            ['guests_seat_free', null, true],
          ];
          if (plan.seatsEntitlement !== null) {
            entitlements.push(['seats', BigInt(plan.seatsEntitlement), null]);
          }
          if (!plan.isDefaultFree) {
            entitlements.push(['extra_storage_gb_price_minor', BigInt(EXTRA_STORAGE_GB_PRICE_MINOR), null]);
            entitlements.push(['grace_days', 7n, null]);
            entitlements.push(['retention_days', 90n, null]);
          }
          for (const [key, valueNumeric, valueBool] of entitlements) {
            await tx.planEntitlement.upsert({
              where: { planId_key: { planId: row.id, key } },
              create: { planId: row.id, key, valueNumeric, valueBool },
              update: { valueNumeric, valueBool },
            });
          }
        }
        for (const key of ['bank_transfer', 'tax', 'annual_discount']) {
          await tx.platformSetting.upsert({
            where: { key },
            create: { key, value: null },
            update: {},
          });
        }
        await tx.platformSetting.upsert({
          where: { key: 'approved_plans_seed_version' },
          create: {
            key: 'approved_plans_seed_version',
            value: { version: APPROVED_PLANS_SEED_VERSION },
          },
          update: { value: { version: APPROVED_PLANS_SEED_VERSION } },
        });
      }),
    );
    this.seeded = true;
  }

  // ---------- settings ----------

  async getSettings(): Promise<{
    bankTransfer: BankTransferSettings;
    tax: TaxSettings;
    annualDiscount: { configured: boolean; percentBp: number | null };
  }> {
    await this.ensureSeeded();
    const rows = await this.db().platformSetting.findMany();
    const byKey = new Map(rows.map((r: any) => [r.key, r.value]));
    const annualRaw = (byKey.get('annual_discount') ?? {}) as any;
    const percentBp =
      Number.isFinite(Number(annualRaw?.percentBp)) && annualRaw?.percentBp != null
        ? Math.floor(Number(annualRaw.percentBp))
        : null;
    return {
      bankTransfer: byKey.has('bank_transfer')
        ? normalizeBankSettings(byKey.get('bank_transfer'))
        : EMPTY_BANK_SETTINGS,
      tax: byKey.has('tax') ? normalizeTaxSettings(byKey.get('tax')) : EMPTY_TAX_SETTINGS,
      annualDiscount: { configured: percentBp !== null, percentBp },
    };
  }

  async updateSettings(actor: PlatformActor, input: any) {
    const reason = String(input?.reason ?? '').trim();
    if (!reason) throw new BadRequestException('A reason is required to change collection settings');
    const updates: { key: string; value: unknown }[] = [];
    if (input?.bankTransfer !== undefined) {
      updates.push({ key: 'bank_transfer', value: normalizeBankSettings(input.bankTransfer) });
    }
    if (input?.tax !== undefined) {
      updates.push({ key: 'tax', value: normalizeTaxSettings(input.tax) });
    }
    if (input?.annualDiscount !== undefined) {
      const raw = input.annualDiscount?.percentBp;
      const percentBp = raw === null || raw === undefined || raw === '' ? null : Math.floor(Number(raw));
      if (percentBp !== null && (!Number.isFinite(percentBp) || percentBp < 0 || percentBp > 10000)) {
        throw new BadRequestException('annualDiscount.percentBp must be between 0 and 10000');
      }
      updates.push({ key: 'annual_discount', value: { percentBp } });
    }
    if (!updates.length) throw new BadRequestException('Nothing to update');
    const before = await this.getSettings();
    await this.crossOrg(() =>
      this.db().$transaction(async (tx: any) => {
        for (const u of updates) {
          await tx.platformSetting.upsert({
            where: { key: u.key },
            create: { key: u.key, value: u.value as any, updatedById: actor.userId },
            update: { value: u.value as any, updatedById: actor.userId },
          });
        }
        await writePlatformAudit(tx, actor, {
          action: 'billing.settings.update',
          targetType: 'platform_settings',
          targetId: actor.userId,
          before: redactSettings(before),
          after: redactSettings(await this.getSettingsFrom(tx)),
          reason,
        });
      }),
    );
    return this.getSettings();
  }

  private async getSettingsFrom(tx: any) {
    const rows = await tx.platformSetting.findMany();
    const byKey = new Map(rows.map((r: any) => [r.key, r.value]));
    return {
      bankTransfer: normalizeBankSettings(byKey.get('bank_transfer')),
      tax: normalizeTaxSettings(byKey.get('tax')),
      annualDiscount: byKey.get('annual_discount') ?? null,
    };
  }

  // ---------- plans / pricing ----------

  private planView(plan: any) {
    const price = (plan.prices ?? []).find((p: any) => p.interval === 'MONTH' && !p.effectiveTo) ?? null;
    const ent = new Map<string, any>((plan.entitlements ?? []).map((e: any) => [e.key, e]));
    const storage = ent.get('storage_bytes')?.valueNumeric;
    return {
      id: plan.id,
      code: plan.code,
      nameAr: plan.nameAr,
      nameEn: plan.nameEn,
      descriptionAr: plan.descriptionAr,
      descriptionEn: plan.descriptionEn,
      status: plan.status,
      visibility: plan.visibility,
      sortOrder: plan.sortOrder,
      trialDays: plan.trialDays,
      minSeats: plan.minSeats,
      isDefaultFree: plan.isDefaultFree,
      price: price
        ? {
            id: price.id,
            currency: price.currency,
            interval: price.interval,
            amountMinor: price.amountMinor,
            taxBehavior: price.taxBehavior,
            effectiveFrom: price.effectiveFrom,
          }
        : null,
      priceHistory: (plan.prices ?? []).map((p: any) => ({
        id: p.id,
        currency: p.currency,
        interval: p.interval,
        amountMinor: p.amountMinor,
        effectiveFrom: p.effectiveFrom,
        effectiveTo: p.effectiveTo,
      })),
      storageBytes: storage != null ? String(storage) : null,
      storageGb: storage != null ? Number(BigInt(storage) / GIB) : null,
      seatsEntitlement:
        ent.get('seats')?.valueNumeric != null ? Number(ent.get('seats').valueNumeric) : null,
      extraStorageGbPriceMinor:
        ent.get('extra_storage_gb_price_minor')?.valueNumeric != null
          ? Number(ent.get('extra_storage_gb_price_minor').valueNumeric)
          : null,
      guestsSeatFree: ent.get('guests_seat_free')?.valueBool ?? true,
    };
  }

  private async loadPlans(where: any = {}) {
    await this.ensureSeeded();
    const plans = await this.db().plan.findMany({
      where,
      orderBy: { sortOrder: 'asc' },
      include: {
        prices: { orderBy: { effectiveFrom: 'desc' } },
        entitlements: true,
      },
    });
    return plans;
  }

  async publicPricing() {
    const [plans, settings] = await Promise.all([
      this.loadPlans({ status: 'ACTIVE', visibility: 'PUBLIC' }),
      this.getSettings(),
    ]);
    return {
      currency: 'USD',
      trialDays: 14,
      trialRequiresCard: false,
      graceDays: 7,
      retentionDays: 90,
      guestsSeatFree: true,
      extraStorageGbPriceMinor: EXTRA_STORAGE_GB_PRICE_MINOR,
      annualDiscountConfigured: settings.annualDiscount.configured,
      taxConfigured: settings.tax.configured,
      plans: plans.map((p: any) => this.planView(p)),
    };
  }

  async platformPlans() {
    const plans = await this.loadPlans();
    return { items: plans.map((p: any) => this.planView(p)) };
  }

  /** Price change = new historical PlanPrice row; live subs keep theirs. */
  async updatePlanPrice(actor: PlatformActor, planId: string, input: any) {
    const amountMinor = Math.floor(Number(input?.amountMinor));
    const reason = String(input?.reason ?? '').trim();
    if (!Number.isFinite(amountMinor) || amountMinor < 0) {
      throw new BadRequestException('amountMinor must be a non-negative integer (USD cents)');
    }
    if (!reason) throw new BadRequestException('A reason is required to change a price');
    return this.crossOrg(async () => {
      const plan = await this.db().plan.findUnique({ where: { id: planId } });
      if (!plan) throw new NotFoundException('Plan not found');
      const now = new Date();
      const created = await this.db().$transaction(async (tx: any) => {
        const current = await tx.planPrice.findFirst({
          where: { planId, interval: 'MONTH', effectiveTo: null },
          orderBy: { effectiveFrom: 'desc' },
        });
        if (current) {
          await tx.planPrice.update({ where: { id: current.id }, data: { effectiveTo: now } });
        }
        const price = await tx.planPrice.create({
          data: { planId, currency: 'USD', interval: 'MONTH', amountMinor, effectiveFrom: now },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.plan.price_update',
          targetType: 'plan',
          targetId: planId,
          before: current ? { amountMinor: current.amountMinor } : null,
          after: { amountMinor },
          reason,
        });
        return price;
      });
      return { id: created.id, planId, amountMinor, currency: 'USD', interval: 'MONTH' };
    });
  }

  async updatePlan(actor: PlatformActor, planId: string, input: any) {
    const reason = String(input?.reason ?? '').trim();
    if (!reason) throw new BadRequestException('A reason is required');
    const data: any = {};
    if (['DRAFT', 'ACTIVE', 'ARCHIVED'].includes(input?.status)) data.status = input.status;
    if (['PUBLIC', 'PRIVATE'].includes(input?.visibility)) data.visibility = input.visibility;
    if (typeof input?.nameAr === 'string' && input.nameAr.trim()) data.nameAr = input.nameAr.trim().slice(0, 120);
    if (typeof input?.nameEn === 'string' && input.nameEn.trim()) data.nameEn = input.nameEn.trim().slice(0, 120);
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to update');
    return this.crossOrg(async () => {
      const before = await this.db().plan.findUnique({ where: { id: planId } });
      if (!before) throw new NotFoundException('Plan not found');
      await this.db().$transaction(async (tx: any) => {
        await tx.plan.update({ where: { id: planId }, data });
        await writePlatformAudit(tx, actor, {
          action: 'billing.plan.update',
          targetType: 'plan',
          targetId: planId,
          before: { status: before.status, visibility: before.visibility },
          after: data,
          reason,
        });
      });
      const plans = await this.loadPlans({ id: planId });
      return this.planView(plans[0]);
    });
  }

  // ---------- subscription + limits core ----------

  private subscriptionInclude = {
    plan: { include: { entitlements: true, prices: { where: { effectiveTo: null } } } },
    price: true,
    events: { orderBy: { createdAt: 'desc' as const }, take: 20 },
  };

  async liveSubscription(orgId: string) {
    return this.db().subscription.findFirst({
      where: { orgId, liveOrgKey: orgId },
      include: this.subscriptionInclude,
    });
  }

  /** Apply time-driven lifecycle steps (trial/grace/read-only). */
  async advanceSubscription(sub: any, now = new Date()): Promise<any> {
    if (!sub) return sub;
    const steps = lifecycleSteps(sub, now);
    // Scheduled downgrade applies at renewal boundary.
    const renewalDue =
      sub.scheduledPlanId && sub.currentPeriodEnd && now >= sub.currentPeriodEnd && sub.status === 'ACTIVE';
    if (!steps.length && !renewalDue) return sub;
    await this.crossOrg(() =>
      this.db().$transaction(async (tx: any) => {
        let current = sub;
        if (renewalDue && !sub.cancelAtPeriodEnd) {
          const plan = await tx.plan.findUnique({
            where: { id: sub.scheduledPlanId },
            include: { prices: { where: { effectiveTo: null } } },
          });
          const price = plan?.prices?.find((p: any) => p.interval === 'MONTH');
          const seats = sub.scheduledSeats ?? sub.seats;
          const extra = sub.scheduledExtraStorageGb ?? sub.extraStorageGb;
          current = await tx.subscription.update({
            where: { id: sub.id },
            data: {
              planId: sub.scheduledPlanId,
              priceId: sub.scheduledPriceId ?? price?.id ?? null,
              seats,
              extraStorageGb: extra,
              amountMinor: monthlyAmountMinor({
                pricePerUserMinor: price?.amountMinor ?? 0,
                seats,
                extraStorageGb: extra,
              }),
              scheduledPlanId: null,
              scheduledPriceId: null,
              scheduledSeats: null,
              scheduledExtraStorageGb: null,
              // Downgrade takes effect at renewal; the new period is
              // unpaid until renewal activation, so lifecycle below
              // moves it to PAST_DUE/GRACE like any period end.
            },
          });
          await tx.subscriptionEvent.create({
            data: {
              subscriptionId: sub.id,
              fromStatus: current.status,
              toStatus: current.status,
              reason: 'Scheduled downgrade applied at renewal',
              actorType: 'SYSTEM',
            },
          });
        }
        for (const step of lifecycleSteps(current, now)) {
          const data: any = { status: step.to };
          if (step.graceEndsAt) data.graceEndsAt = step.graceEndsAt;
          if (step.readOnlyAt) data.readOnlyAt = step.readOnlyAt;
          if (step.retentionEndsAt) data.retentionEndsAt = step.retentionEndsAt;
          const from = current.status;
          current = await tx.subscription.update({ where: { id: sub.id }, data });
          await tx.subscriptionEvent.create({
            data: {
              subscriptionId: sub.id,
              fromStatus: from,
              toStatus: step.to,
              reason: step.reason,
              actorType: 'SYSTEM',
            },
          });
        }
      }),
    );
    const fresh = await this.liveSubscription(sub.orgId);
    if (fresh) await this.syncQuota(fresh.orgId).catch(() => undefined);
    await this.notifyOrgOwner(
      sub.orgId,
      'Subscription status changed',
      `Your subscription is now ${fresh?.status ?? sub.status}.`,
    ).catch(() => undefined);
    return fresh ?? sub;
  }

  async advanceAll(actor?: PlatformActor) {
    const subs = await this.db().subscription.findMany({
      where: { status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE', 'GRACE'] } },
      include: this.subscriptionInclude,
      take: 500,
    });
    let changed = 0;
    for (const sub of subs) {
      const before = sub.status;
      const after = await this.advanceSubscription(sub);
      if (after && after.status !== before) changed += 1;
    }
    if (actor) {
      await this.crossOrg(() =>
        this.db().$transaction(async (tx: any) => {
          await writePlatformAudit(tx, actor, {
            action: 'billing.lifecycle.advance_all',
            targetType: 'subscription',
            targetId: actor.userId,
            after: { scanned: subs.length, changed },
            reason: 'Manual lifecycle sweep',
          });
        }),
      );
    }
    return { scanned: subs.length, changed };
  }

  private async activeOverrides(orgId: string, now = new Date()) {
    const rows = await this.db().limitOverride.findMany({
      where: {
        orgId,
        revokedAt: null,
        startsAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: 'desc' },
    });
    const map: Record<string, bigint> = {};
    for (const row of rows) {
      if (!(row.key in map) && row.valueNumeric != null) map[row.key] = BigInt(row.valueNumeric);
    }
    return { rows, map };
  }

  async effectiveLimits(orgId: string): Promise<{
    limits: EffectiveLimits;
    subscription: any | null;
    overrides: any[];
    quota: any | null;
  }> {
    await this.ensureSeeded().catch(() => undefined);
    let sub = await this.liveSubscription(orgId).catch(() => null);
    if (sub) sub = await this.advanceSubscription(sub).catch(() => sub);
    const [{ rows, map }, quota] = await Promise.all([
      this.activeOverrides(orgId).catch(() => ({ rows: [], map: {} as Record<string, bigint> })),
      this.db().storageQuota.findUnique({ where: { orgId } }).catch(() => null),
    ]);
    const ent = new Map<string, any>((sub?.plan?.entitlements ?? []).map((e: any) => [e.key, e]));
    const limits = computeEffectiveLimits({
      subscription: sub
        ? {
            status: sub.status,
            seats: sub.seats,
            extraStorageGb: sub.extraStorageGb,
            planStorageBytes:
              ent.get('storage_bytes')?.valueNumeric != null
                ? BigInt(ent.get('storage_bytes').valueNumeric)
                : null,
            planSeatsEntitlement:
              ent.get('seats')?.valueNumeric != null ? Number(ent.get('seats').valueNumeric) : null,
          }
        : null,
      overrides: map,
      grandfatheredQuotaBytes: quota ? BigInt(quota.quotaBytes) : null,
    });
    return { limits, subscription: sub, overrides: rows, quota };
  }

  /** Keep the operational StorageQuota row in step with plan limits. */
  async syncQuota(orgId: string) {
    const { limits, subscription } = await this.effectiveLimits(orgId);
    if (limits.storageBytes === null) return null;
    return this.db().storageQuota.upsert({
      where: { orgId },
      create: { orgId, quotaBytes: limits.storageBytes, usedBytes: 0n },
      update: { quotaBytes: limits.storageBytes },
    });
  }

  /** Plan vs override vs effective vs used, for the org detail quota editor. */
  async orgStorageQuota(orgId: string) {
    const { limits, subscription, overrides, quota } = await this.effectiveLimits(orgId);
    const ent = new Map<string, any>((subscription?.plan?.entitlements ?? []).map((e: any) => [e.key, e]));
    const planBytes = ent.get('storage_bytes')?.valueNumeric != null
      ? BigInt(ent.get('storage_bytes').valueNumeric) + BigInt(Math.max(0, limits.extraStorageGb)) * 1073741824n
      : null;
    const override = overrides.find((o: any) => o.key === 'storage_bytes') ?? null;
    return {
      orgId,
      planCode: subscription?.plan?.code ?? null,
      planBytes: planBytes?.toString() ?? null,
      overrideBytes: override ? String(override.valueNumeric) : null,
      overrideExpiresAt: override?.expiresAt ?? null,
      overrideReason: override?.reason ?? null,
      effectiveBytes: limits.storageBytes?.toString() ?? null,
      usedBytes: quota ? String(quota.usedBytes) : '0',
      source: limits.source,
      // Lowering a quota never deletes data: uploads pause over the
      // limit (assertCanUpload), existing files stay readable.
      loweringDeletesData: false,
    };
  }

  async seatUsageFor(orgId: string) {
    const [activeMembers, pendingInvitations] = await Promise.all([
      this.db().organizationMembership.count({ where: { organizationId: orgId, status: 'ACTIVE' } }),
      this.db().organizationInvitation.count({
        where: { orgId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      }),
    ]);
    return { activeMembers, pendingInvitations, used: seatUsage({ activeMembers, pendingInvitations }) };
  }

  /** Server enforcement: storage upload. Guests never reach here. */
  async assertCanUpload(orgId: string, size: bigint, usedBytes: bigint) {
    const { limits } = await this.effectiveLimits(orgId);
    if (!limits.allowsWrite) {
      throw new ForbiddenException({
        code: 'SUBSCRIPTION_READ_ONLY',
        message: 'Your subscription is read-only. Renew to upload again; your files are kept.',
      });
    }
    if (limits.storageBytes !== null && usedBytes + size > limits.storageBytes) {
      throw new ForbiddenException({
        code: 'STORAGE_LIMIT_EXCEEDED',
        message: 'Storage limit exceeded. Upgrade your plan or request a limit raise.',
        usedBytes: usedBytes.toString(),
        limitBytes: limits.storageBytes.toString(),
      });
    }
    return limits;
  }

  /** Server enforcement: seat invite / member add. Guests are free. */
  async assertCanAddSeat(orgId: string) {
    const [{ limits }, usage] = await Promise.all([
      this.effectiveLimits(orgId),
      this.seatUsageFor(orgId),
    ]);
    if (!limits.allowsWrite) {
      throw new ForbiddenException({
        code: 'SUBSCRIPTION_READ_ONLY',
        message: 'Your subscription is read-only. Renew to invite members again.',
      });
    }
    if (!canAddSeat(usage.used, limits.seats)) {
      throw new ForbiddenException({
        code: 'SEAT_LIMIT_EXCEEDED',
        message: 'Seat limit reached. Upgrade your plan or request a limit raise. Guests do not use seats.',
        seatsUsed: usage.used,
        seatLimit: limits.seats,
      });
    }
    return { limits, usage };
  }

  // ---------- notifications ----------

  private async notifyOrgOwner(orgId: string, title: string, body: string) {
    const org = await this.db().organization.findUnique({
      where: { id: orgId },
      select: { ownerId: true, owner: { select: { email: true } } },
    });
    if (!org?.ownerId) return;
    await this.db().notification.create({
      data: { orgId, userId: org.ownerId, type: 'BILLING', title, body, priority: 'NORMAL' },
    }).catch(() => undefined);
    if (this.mail?.isConfigured() && org.owner?.email) {
      const html = `<p>${body.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`;
      await this.mail.send({ to: org.owner.email, subject: title, text: body, html }).catch(() => undefined);
    }
  }

  private async notifyStaff(title: string, body: string, orgId: string) {
    const staff = await this.db().platformStaff.findMany({
      where: { status: 'ACTIVE', role: { in: ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING'] } },
      select: { userId: true },
    });
    await Promise.all(
      staff.map((s: any) =>
        this.db().notification.create({
          data: { orgId, userId: s.userId, type: 'BILLING', title, body, priority: 'NORMAL' },
        }).catch(() => undefined),
      ),
    );
  }

  // ---------- org billing ----------

  private async assertOrgBilling(user: AccessTokenPayload, write: boolean) {
    if (!user?.sub || !user.org_id || user.integrationKey) {
      throw new ForbiddenException('Customer account required');
    }
    return this.crossOrg(async () => {
      const [org, membership] = await Promise.all([
        this.db().organization.findUnique({
          where: { id: user.org_id },
          select: { id: true, name: true, ownerId: true, createdAt: true },
        }),
        this.db().organizationMembership.findFirst({
          where: { userId: user.sub, organizationId: user.org_id, status: 'ACTIVE' },
          select: { role: true },
        }),
      ]);
      if (!org || !membership) throw new ForbiddenException('Active organization membership required');
      const isOwner = org.ownerId === user.sub;
      const canWrite = isOwner || membership.role === 'SUPER_ADMIN';
      const canRead = canWrite || membership.role === 'ADMIN';
      if (write && !canWrite) throw new ForbiddenException('Organization owner access required for billing');
      if (!write && !canRead) throw new ForbiddenException('Organization admin access required for billing');
      return { org, membership, isOwner, canWrite };
    });
  }

  private subscriptionView(sub: any) {
    if (!sub) return null;
    return {
      id: sub.id,
      orgId: sub.orgId,
      status: sub.status,
      plan: sub.plan
        ? { id: sub.plan.id, code: sub.plan.code, nameAr: sub.plan.nameAr, nameEn: sub.plan.nameEn }
        : null,
      priceId: sub.priceId,
      interval: sub.interval,
      currency: sub.currency,
      amountMinor: sub.amountMinor,
      seats: sub.seats,
      extraStorageGb: sub.extraStorageGb,
      source: sub.source,
      trialStartsAt: sub.trialStartsAt,
      trialEndsAt: sub.trialEndsAt,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      graceEndsAt: sub.graceEndsAt,
      readOnlyAt: sub.readOnlyAt,
      retentionEndsAt: sub.retentionEndsAt,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      scheduledPlanId: sub.scheduledPlanId,
      scheduledSeats: sub.scheduledSeats,
      scheduledExtraStorageGb: sub.scheduledExtraStorageGb,
      grandfatheredQuotaBytes: sub.grandfatheredQuotaBytes != null ? String(sub.grandfatheredQuotaBytes) : null,
      events: (sub.events ?? []).map((e: any) => ({
        id: e.id,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        reason: e.reason,
        actorType: e.actorType,
        createdAt: e.createdAt,
      })),
      createdAt: sub.createdAt,
      updatedAt: sub.updatedAt,
    };
  }

  async orgBilling(user: AccessTokenPayload) {
    const { org, canWrite } = await this.assertOrgBilling(user, false);
    return this.crossOrg(async () => {
      const [{ limits, subscription, overrides, quota }, usage, plans, settings, requests, invoices, raiseRequests] =
        await Promise.all([
          this.effectiveLimits(org.id),
          this.seatUsageFor(org.id),
          this.loadPlans({ status: 'ACTIVE', visibility: 'PUBLIC' }),
          this.getSettings(),
          this.db().manualActivationRequest.findMany({
            where: { orgId: org.id },
            orderBy: { createdAt: 'desc' },
            take: 20,
            include: { plan: { select: { code: true, nameAr: true, nameEn: true } }, receipts: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, sha256: true, scanStatus: true, createdAt: true } }, messages: { where: { internal: false }, orderBy: { createdAt: 'asc' } } },
          }),
          this.db().invoice.findMany({ where: { orgId: org.id }, orderBy: { createdAt: 'desc' }, take: 20 }),
          this.db().limitRaiseRequest.findMany({ where: { orgId: org.id }, orderBy: { createdAt: 'desc' }, take: 20 }),
        ]);
      return {
        organization: org,
        canWrite,
        subscription: this.subscriptionView(subscription),
        grandfathered: !subscription,
        limits: {
          storageBytes: limits.storageBytes?.toString() ?? null,
          seats: limits.seats,
          extraStorageGb: limits.extraStorageGb,
          allowsWrite: limits.allowsWrite,
          source: limits.source,
          status: limits.status,
        },
        usage: {
          storageUsedBytes: quota ? String(quota.usedBytes) : '0',
          seatsUsed: usage.used,
          activeMembers: usage.activeMembers,
          pendingInvitations: usage.pendingInvitations,
          guestsSeatFree: true,
        },
        overrides: overrides.map(overrideView),
        plans: plans.map((p: any) => this.planView(p)),
        // Transfer details are shown ONLY when the owner configured
        // them; otherwise a clear pending state, never invented data.
        manualActivation: settings.bankTransfer.configured
          ? { configured: true, bankTransfer: settings.bankTransfer }
          : { configured: false, bankTransfer: null, pendingReason: 'BANK_DETAILS_NOT_CONFIGURED' },
        taxConfigured: settings.tax.configured,
        activationRequests: requests.map(activationView),
        invoices: invoices.map(invoiceView),
        limitRaiseRequests: raiseRequests.map(raiseView),
      };
    });
  }

  private async planByCode(code: string) {
    await this.ensureSeeded();
    const plan = await this.db().plan.findUnique({
      where: { code },
      include: { prices: { where: { effectiveTo: null } }, entitlements: true },
    });
    if (!plan || plan.status !== 'ACTIVE') throw new NotFoundException('Plan not found');
    const price = plan.prices.find((p: any) => p.interval === 'MONTH');
    if (!price) throw new ConflictException('Plan has no current monthly price');
    return { plan, price };
  }

  private parsePlanSelection(input: any, plan: any) {
    let seats: number;
    let extraStorageGb: number;
    try {
      seats = validateSeats(plan, input?.seats ?? plan.minSeats);
      extraStorageGb = validateExtraStorageGb(input?.extraStorageGb);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    if (plan.isDefaultFree) extraStorageGb = 0;
    return { seats, extraStorageGb };
  }

  async startTrial(user: AccessTokenPayload, input: any) {
    const { org } = await this.assertOrgBilling(user, true);
    const { plan, price } = await this.planByCode(String(input?.planCode ?? ''));
    if (plan.isDefaultFree) throw new BadRequestException('The free plan needs no trial');
    const { seats, extraStorageGb } = this.parsePlanSelection(input, plan);
    return this.crossOrg(async () => {
      const existing = await this.liveSubscription(org.id);
      if (existing && existing.status !== 'CANCELLED') {
        throw new ConflictException('This organization already has a live subscription');
      }
      const priorTrial = await this.db().subscription.findFirst({
        where: { orgId: org.id, source: 'TRIAL' },
        select: { id: true },
      });
      if (priorTrial) throw new ConflictException('A trial was already used for this organization');
      const quota = await this.db().storageQuota.findUnique({ where: { orgId: org.id } });
      const now = new Date();
      const sub = await this.db().$transaction(async (tx: any) => {
        const created = await tx.subscription.create({
          data: {
            orgId: org.id,
            liveOrgKey: org.id,
            planId: plan.id,
            priceId: price.id,
            status: 'TRIALING',
            currency: 'USD',
            amountMinor: monthlyAmountMinor({ pricePerUserMinor: price.amountMinor, seats, extraStorageGb }),
            seats,
            extraStorageGb,
            source: 'TRIAL',
            trialStartsAt: now,
            trialEndsAt: addDays(now, plan.trialDays || 14),
            currentPeriodStart: now,
            currentPeriodEnd: addDays(now, plan.trialDays || 14),
            grandfatheredQuotaBytes: quota ? BigInt(quota.quotaBytes) : null,
          },
        });
        await tx.subscriptionEvent.create({
          data: {
            subscriptionId: created.id,
            fromStatus: null,
            toStatus: 'TRIALING',
            reason: '14-day trial started, no card required',
            actorType: 'OWNER',
            actorId: user.sub,
          },
        });
        return created;
      });
      await this.syncQuota(org.id).catch(() => undefined);
      await this.notifyOrgOwner(org.id, 'Trial started', `Your ${plan.nameEn} trial runs until ${sub.trialEndsAt?.toISOString()}.`);
      return this.orgBilling(user);
    });
  }

  /**
   * Plan change: upgrade is prorated and paid via manual activation;
   * downgrade is scheduled for renewal and needs no payment.
   */
  async changePlan(user: AccessTokenPayload, input: any) {
    const { org } = await this.assertOrgBilling(user, true);
    const { plan, price } = await this.planByCode(String(input?.planCode ?? ''));
    const { seats, extraStorageGb } = this.parsePlanSelection(input, plan);
    const newMonthly = monthlyAmountMinor({ pricePerUserMinor: price.amountMinor, seats, extraStorageGb });
    return this.crossOrg(async () => {
      const sub = await this.liveSubscription(org.id);
      if (!sub) {
        if (plan.isDefaultFree) return { action: 'none', message: 'Already on grandfathered limits; choose a paid plan or trial.' };
        return { action: 'activation_required', amountMinor: newMonthly, planCode: plan.code, seats, extraStorageGb };
      }
      const kind = classifyPlanChange(sub.amountMinor, newMonthly);
      if (sub.status === 'TRIALING' || sub.plan?.isDefaultFree) {
        // No paid period yet: switching the trial/free plan is free.
        await this.db().$transaction(async (tx: any) => {
          await tx.subscription.update({
            where: { id: sub.id },
            data: { planId: plan.id, priceId: price.id, seats, extraStorageGb, amountMinor: newMonthly },
          });
          await tx.subscriptionEvent.create({
            data: {
              subscriptionId: sub.id,
              fromStatus: sub.status,
              toStatus: sub.status,
              reason: `Plan changed to ${plan.code} during trial/free`,
              actorType: 'OWNER',
              actorId: user.sub,
            },
          });
        });
        await this.syncQuota(org.id).catch(() => undefined);
        return { action: 'applied', billing: await this.orgBilling(user) };
      }
      if (kind === 'upgrade') {
        const prorated = proratedUpgradeMinor({
          oldMonthlyMinor: sub.amountMinor,
          newMonthlyMinor: newMonthly,
          periodStart: sub.currentPeriodStart ?? new Date(),
          periodEnd: sub.currentPeriodEnd ?? addMonths(new Date(), 1),
          now: new Date(),
        });
        return {
          action: 'activation_required',
          kind: 'UPGRADE',
          amountMinor: prorated,
          monthlyMinor: newMonthly,
          planCode: plan.code,
          seats,
          extraStorageGb,
        };
      }
      if (kind === 'downgrade') {
        await this.db().$transaction(async (tx: any) => {
          await tx.subscription.update({
            where: { id: sub.id },
            data: {
              scheduledPlanId: plan.id,
              scheduledPriceId: price.id,
              scheduledSeats: seats,
              scheduledExtraStorageGb: extraStorageGb,
            },
          });
          await tx.subscriptionEvent.create({
            data: {
              subscriptionId: sub.id,
              fromStatus: sub.status,
              toStatus: sub.status,
              reason: `Downgrade to ${plan.code} scheduled at renewal`,
              actorType: 'OWNER',
              actorId: user.sub,
            },
          });
        });
        return { action: 'scheduled_at_renewal', effectiveAt: sub.currentPeriodEnd, billing: await this.orgBilling(user) };
      }
      return { action: 'none', message: 'Already on this plan and seat count.' };
    });
  }

  async cancelSubscription(user: AccessTokenPayload, input: any) {
    const { org } = await this.assertOrgBilling(user, true);
    return this.crossOrg(async () => {
      const sub = await this.liveSubscription(org.id);
      if (!sub) throw new NotFoundException('No live subscription');
      const immediate = input?.immediate === true;
      const now = new Date();
      await this.db().$transaction(async (tx: any) => {
        if (immediate || sub.status === 'TRIALING') {
          await tx.subscription.update({
            where: { id: sub.id },
            data: {
              status: 'CANCELLED',
              liveOrgKey: null,
              cancelledAt: now,
              cancelAtPeriodEnd: false,
              readOnlyAt: now,
              retentionEndsAt: addDays(now, 90),
            },
          });
          await tx.subscriptionEvent.create({
            data: {
              subscriptionId: sub.id,
              fromStatus: sub.status,
              toStatus: 'CANCELLED',
              reason: String(input?.reason ?? 'Cancelled by organization owner').slice(0, 500),
              actorType: 'OWNER',
              actorId: user.sub,
            },
          });
        } else {
          await tx.subscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: true } });
          await tx.subscriptionEvent.create({
            data: {
              subscriptionId: sub.id,
              fromStatus: sub.status,
              toStatus: sub.status,
              reason: 'Cancellation scheduled at period end',
              actorType: 'OWNER',
              actorId: user.sub,
            },
          });
        }
      });
      return this.orgBilling(user);
    });
  }

  // ---------- manual activation (customer) ----------

  async createActivation(user: AccessTokenPayload, input: any) {
    const { org } = await this.assertOrgBilling(user, true);
    const { plan, price } = await this.planByCode(String(input?.planCode ?? ''));
    if (plan.isDefaultFree) throw new BadRequestException('The free plan needs no activation');
    const { seats, extraStorageGb } = this.parsePlanSelection(input, plan);
    const receiptCheck = validateReceipt(input?.receipt ?? {});
    if (!receiptCheck.ok) throw new BadRequestException(receiptCheck.error);
    const settings = await this.getSettings();
    const sha256 = createHash('sha256').update(receiptCheck.bytes).digest('hex');
    return this.crossOrg(async () => {
      const sub = await this.liveSubscription(org.id);
      const monthly = monthlyAmountMinor({ pricePerUserMinor: price.amountMinor, seats, extraStorageGb });
      let kind: 'NEW' | 'RENEWAL' | 'UPGRADE' = 'NEW';
      let amountMinor = monthly;
      if (sub && sub.status === 'ACTIVE') {
        const change = classifyPlanChange(sub.amountMinor, monthly);
        if (change === 'upgrade') {
          kind = 'UPGRADE';
          amountMinor = proratedUpgradeMinor({
            oldMonthlyMinor: sub.amountMinor,
            newMonthlyMinor: monthly,
            periodStart: sub.currentPeriodStart ?? new Date(),
            periodEnd: sub.currentPeriodEnd ?? addMonths(new Date(), 1),
            now: new Date(),
          });
        } else if (change === 'downgrade') {
          throw new BadRequestException('Downgrades are scheduled at renewal and need no payment');
        } else {
          kind = 'RENEWAL';
        }
      } else if (sub) {
        kind = sub.status === 'TRIALING' ? 'NEW' : 'RENEWAL';
      }
      const taxMinor = taxMinorFor(amountMinor, settings.tax);
      const totalMinor = settings.tax.configured && !settings.tax.inclusive ? amountMinor + taxMinor : amountMinor;
      const pending = await this.db().manualActivationRequest.count({
        where: { orgId: org.id, status: { in: ['PENDING', 'NEEDS_INFO'] } },
      });
      if (pending >= 3) throw new ConflictException('Too many pending activation requests for this organization');
      const storedReceipt = await this.storeReceipt(org.id, user.sub, receiptCheck, sha256);
      const request = await this.db().$transaction(async (tx: any) => {
        const created = await tx.manualActivationRequest.create({
          data: {
            orgId: org.id,
            requestedById: user.sub,
            planId: plan.id,
            priceId: price.id,
            kind,
            seats,
            extraStorageGb,
            amountMinor: totalMinor,
            currency: 'USD',
            transferDate: input?.transferDate ? new Date(input.transferDate) : null,
            senderName: cleanStr(input?.senderName, 160),
            senderBank: cleanStr(input?.senderBank, 160),
            transferReference: cleanStr(input?.transferReference, 120),
            status: 'PENDING',
            expiresAt: addDays(new Date(), ACTIVATION_REQUEST_TTL_DAYS),
          },
        });
        await tx.manualActivationReceipt.create({
          data: { requestId: created.id, uploaderId: user.sub, ...storedReceipt },
        });
        await tx.manualActivationMessage.create({
          data: {
            requestId: created.id,
            authorType: 'CUSTOMER',
            authorId: user.sub,
            body: cleanStr(input?.message, 2000) ?? 'Manual activation requested with transfer receipt.',
          },
        });
        return created;
      });
      await this.notifyStaff(
        `Activation request #${request.number}`,
        `${org.name} requested ${plan.nameEn} (${seats} seats). Amount locked: $${(totalMinor / 100).toFixed(2)}.`,
        org.id,
      );
      await this.notifyOrgOwner(
        org.id,
        `Activation request #${request.number} received`,
        settings.bankTransfer.configured
          ? 'Your transfer receipt is under review.'
          : 'Your request was recorded. Bank transfer details are not configured yet by the platform owner; support will confirm the destination before you transfer.',
      );
      return {
        request: activationView({ ...request, plan, receipts: [{ sha256 }], messages: [] }),
        bankConfigured: settings.bankTransfer.configured,
      };
    });
  }

  private async customerActivation(user: AccessTokenPayload, id: string) {
    const { org } = await this.assertOrgBilling(user, false);
    const request = await this.db().manualActivationRequest.findFirst({
      where: { id, orgId: org.id },
      include: {
        plan: { select: { code: true, nameAr: true, nameEn: true } },
        receipts: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, sha256: true, scanStatus: true, createdAt: true } },
        messages: { where: { internal: false }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!request) throw new NotFoundException('Activation request not found');
    return request;
  }

  async addActivationReceipt(user: AccessTokenPayload, id: string, input: any) {
    const request = await this.customerActivation(user, id);
    if (!['PENDING', 'NEEDS_INFO'].includes(request.status)) {
      throw new ConflictException('This request no longer accepts receipts');
    }
    const check = validateReceipt(input?.receipt ?? input ?? {});
    if (!check.ok) throw new BadRequestException(check.error);
    const sha256 = createHash('sha256').update(check.bytes).digest('hex');
    const storedReceipt = await this.storeReceipt(request.orgId, user.sub, check, sha256);
    await this.crossOrg(() =>
      this.db().$transaction(async (tx: any) => {
        await tx.manualActivationReceipt.create({
          data: { requestId: id, uploaderId: user.sub, ...storedReceipt },
        });
        if (request.status === 'NEEDS_INFO') {
          await tx.manualActivationRequest.update({ where: { id }, data: { status: 'PENDING' } });
        }
      }),
    );
    return activationView(await this.customerActivation(user, id));
  }

  async activationMessage(user: AccessTokenPayload, id: string, input: any) {
    const request = await this.customerActivation(user, id);
    const body = cleanStr(input?.body, 4000);
    if (!body) throw new BadRequestException('Message body is required');
    await this.crossOrg(() =>
      this.db().manualActivationMessage.create({
        data: { requestId: id, authorType: 'CUSTOMER', authorId: user.sub, body },
      }),
    );
    await this.notifyStaff(`Activation #${request.number} reply`, body.slice(0, 300), request.orgId);
    return activationView(await this.customerActivation(user, id));
  }

  // ---------- limit raise (customer) ----------

  async requestLimitRaise(user: AccessTokenPayload, input: any) {
    const { org } = await this.assertOrgBilling(user, true);
    if (!isLimitKey(input?.key)) throw new BadRequestException('key must be storage_bytes, seats or extra_storage_gb');
    const requestedValue = BigInt(Math.floor(Number(input?.requestedValue)));
    if (requestedValue <= 0n) throw new BadRequestException('requestedValue must be positive');
    const reason = cleanStr(input?.reason, 2000);
    if (!reason) throw new BadRequestException('A reason is required');
    return this.crossOrg(async () => {
      const { limits } = await this.effectiveLimits(org.id);
      const current =
        input.key === 'storage_bytes'
          ? limits.storageBytes
          : input.key === 'seats'
            ? limits.seats !== null
              ? BigInt(limits.seats)
              : null
            : BigInt(limits.extraStorageGb);
      const created = await this.db().limitRaiseRequest.create({
        data: {
          orgId: org.id,
          requestedById: user.sub,
          key: input.key,
          currentValue: current,
          requestedValue,
          reason,
          durationDays:
            input?.durationDays != null ? Math.min(3650, Math.max(1, Math.floor(Number(input.durationDays)))) : null,
          status: 'PENDING',
        },
      });
      await this.notifyStaff('Limit raise request', `${org.name} requested ${input.key} = ${requestedValue}.`, org.id);
      return raiseView(created);
    });
  }

  // ---------- platform: subscriptions / overrides ----------

  async platformSubscriptions(query: any) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    const where: any = {};
    if (query.status) where.status = query.status;
    if (query.orgId) where.orgId = query.orgId;
    return this.crossOrg(async () => {
      const [total, rows] = await Promise.all([
        this.db().subscription.count({ where }),
        this.db().subscription.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          skip,
          take,
          include: {
            ...this.subscriptionInclude,
            organization: { select: { id: true, name: true, owner: { select: { email: true, name: true } } } },
          },
        }),
      ]);
      const items = [];
      for (const row of rows) {
        const advanced = await this.advanceSubscription(row).catch(() => row);
        items.push({ ...this.subscriptionView(advanced), organization: row.organization });
      }
      return { items, total, page, pageSize };
    });
  }

  async assignSubscription(actor: PlatformActor, input: any) {
    const reason = cleanStr(input?.reason, 1000);
    if (!reason) throw new BadRequestException('A reason is required to assign a subscription');
    const orgId = String(input?.orgId ?? '');
    const { plan, price } = await this.planByCode(String(input?.planCode ?? ''));
    const { seats, extraStorageGb } = this.parsePlanSelection(input, plan);
    const months = Math.min(36, Math.max(1, Math.floor(Number(input?.months ?? 1)) || 1));
    return this.crossOrg(async () => {
      const org = await this.db().organization.findUnique({ where: { id: orgId }, select: { id: true, name: true } });
      if (!org) throw new NotFoundException('Organization not found');
      const quota = await this.db().storageQuota.findUnique({ where: { orgId } });
      const now = new Date();
      const isFree = plan.isDefaultFree;
      const data = {
        planId: plan.id,
        priceId: price.id,
        status: 'ACTIVE',
        currency: 'USD',
        amountMinor: monthlyAmountMinor({ pricePerUserMinor: price.amountMinor, seats, extraStorageGb }),
        seats,
        extraStorageGb,
        source: isFree ? 'FREE' : 'ADMIN_GRANT',
        currentPeriodStart: now,
        currentPeriodEnd: isFree ? null : addMonths(now, months),
        graceEndsAt: null,
        readOnlyAt: null,
        retentionEndsAt: null,
        cancelAtPeriodEnd: false,
        scheduledPlanId: null,
        scheduledPriceId: null,
        scheduledSeats: null,
        scheduledExtraStorageGb: null,
      };
      const sub = await this.db().$transaction(async (tx: any) => {
        const existing = await tx.subscription.findFirst({ where: { orgId, liveOrgKey: orgId } });
        const saved = existing
          ? await tx.subscription.update({ where: { id: existing.id }, data })
          : await tx.subscription.create({
              data: {
                ...data,
                orgId,
                liveOrgKey: orgId,
                grandfatheredQuotaBytes: quota ? BigInt(quota.quotaBytes) : null,
              },
            });
        await tx.subscriptionEvent.create({
          data: {
            subscriptionId: saved.id,
            fromStatus: existing?.status ?? null,
            toStatus: 'ACTIVE',
            reason,
            actorType: 'STAFF',
            actorId: actor.userId,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.subscription.assign',
          targetType: 'subscription',
          targetId: saved.id,
          orgId,
          before: existing ? { planId: existing.planId, status: existing.status, seats: existing.seats } : null,
          after: { planCode: plan.code, seats, extraStorageGb, months },
          reason,
        });
        return saved;
      });
      await this.syncQuota(orgId).catch(() => undefined);
      await this.notifyOrgOwner(orgId, 'Subscription updated', `Your plan is now ${plan.nameEn}.`);
      return this.subscriptionView(await this.liveSubscription(orgId)) ?? { id: sub.id };
    });
  }

  async transitionSubscription(actor: PlatformActor, id: string, input: any) {
    const to = String(input?.to ?? '');
    const reason = cleanStr(input?.reason, 1000);
    if (!reason) throw new BadRequestException('A reason is required');
    return this.crossOrg(async () => {
      const sub = await this.db().subscription.findUnique({ where: { id }, include: this.subscriptionInclude });
      if (!sub) throw new NotFoundException('Subscription not found');
      const extendDays = Math.floor(Number(input?.extendDays ?? 0));
      if (extendDays > 0) {
        const base = sub.currentPeriodEnd && sub.currentPeriodEnd > new Date() ? sub.currentPeriodEnd : new Date();
        await this.db().$transaction(async (tx: any) => {
          await tx.subscription.update({
            where: { id },
            data: { currentPeriodEnd: addDays(base, extendDays), status: 'ACTIVE', graceEndsAt: null, readOnlyAt: null },
          });
          await tx.subscriptionEvent.create({
            data: { subscriptionId: id, fromStatus: sub.status, toStatus: 'ACTIVE', reason, actorType: 'STAFF', actorId: actor.userId },
          });
          await writePlatformAudit(tx, actor, {
            action: 'billing.subscription.extend',
            targetType: 'subscription',
            targetId: id,
            orgId: sub.orgId,
            after: { extendDays },
            reason,
          });
        });
        await this.syncQuota(sub.orgId).catch(() => undefined);
        return this.subscriptionView(await this.liveSubscription(sub.orgId));
      }
      if (!canTransitionSubscription(sub.status, to)) {
        throw new ConflictException(`Cannot move a ${sub.status} subscription to ${to}`);
      }
      const now = new Date();
      const data: any = { status: to };
      if (to === 'GRACE') data.graceEndsAt = addDays(now, 7);
      if (to === 'READ_ONLY') {
        data.readOnlyAt = now;
        data.retentionEndsAt = addDays(now, 90);
      }
      if (to === 'ACTIVE') {
        data.graceEndsAt = null;
        data.readOnlyAt = null;
        if (!sub.currentPeriodEnd || sub.currentPeriodEnd <= now) {
          data.currentPeriodStart = now;
          data.currentPeriodEnd = addMonths(now, 1);
        }
      }
      if (to === 'CANCELLED') {
        data.liveOrgKey = null;
        data.cancelledAt = now;
      }
      await this.db().$transaction(async (tx: any) => {
        await tx.subscription.update({ where: { id }, data });
        await tx.subscriptionEvent.create({
          data: { subscriptionId: id, fromStatus: sub.status, toStatus: to, reason, actorType: 'STAFF', actorId: actor.userId },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.subscription.transition',
          targetType: 'subscription',
          targetId: id,
          orgId: sub.orgId,
          before: { status: sub.status },
          after: { status: to },
          reason,
        });
      });
      await this.notifyOrgOwner(sub.orgId, 'Subscription status changed', `Your subscription is now ${to}.`);
      return this.subscriptionView(await this.db().subscription.findUnique({ where: { id }, include: this.subscriptionInclude }));
    });
  }

  async setOverride(actor: PlatformActor, input: any) {
    const orgId = String(input?.orgId ?? '');
    if (!isLimitKey(input?.key)) throw new BadRequestException('key must be storage_bytes, seats or extra_storage_gb');
    const value = BigInt(Math.floor(Number(input?.value)));
    if (value < 0n) throw new BadRequestException('value must be non-negative');
    const reason = cleanStr(input?.reason, 1000);
    if (!reason) throw new BadRequestException('A reason is required to override a limit');
    const expiresAt = input?.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) throw new BadRequestException('expiresAt is invalid');
    return this.crossOrg(async () => {
      const org = await this.db().organization.findUnique({ where: { id: orgId }, select: { id: true } });
      if (!org) throw new NotFoundException('Organization not found');
      const created = await this.db().$transaction(async (tx: any) => {
        const previous = await tx.limitOverride.findFirst({
          where: { orgId, key: input.key, activeKey: `${orgId}:${input.key}` },
        });
        if (previous) {
          await tx.limitOverride.update({
            where: { id: previous.id },
            data: { activeKey: null, revokedAt: new Date(), revokedById: actor.userId },
          });
        }
        const row = await tx.limitOverride.create({
          data: {
            orgId,
            key: input.key,
            activeKey: `${orgId}:${input.key}`,
            valueNumeric: value,
            reason,
            grantedById: actor.userId,
            expiresAt,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.limit_override.set',
          targetType: 'limit_override',
          targetId: row.id,
          orgId,
          before: previous ? { value: String(previous.valueNumeric) } : null,
          after: { key: input.key, value: String(value), expiresAt },
          reason,
        });
        return row;
      });
      await this.syncQuota(orgId).catch(() => undefined);
      await this.notifyOrgOwner(orgId, 'Account limit updated', `Your ${input.key} limit is now ${value}.`);
      return overrideView(created);
    });
  }

  async revokeOverride(actor: PlatformActor, id: string, input: any) {
    const reason = cleanStr(input?.reason, 1000) ?? 'Override revoked';
    return this.crossOrg(async () => {
      const row = await this.db().limitOverride.findUnique({ where: { id } });
      if (!row) throw new NotFoundException('Override not found');
      await this.db().$transaction(async (tx: any) => {
        await tx.limitOverride.update({
          where: { id },
          data: { activeKey: null, revokedAt: new Date(), revokedById: actor.userId },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.limit_override.revoke',
          targetType: 'limit_override',
          targetId: id,
          orgId: row.orgId,
          before: { key: row.key, value: String(row.valueNumeric) },
          reason,
        });
      });
      await this.syncQuota(row.orgId).catch(() => undefined);
      return { id, revoked: true };
    });
  }

  async platformOverrides(orgId?: string) {
    const rows = await this.db().limitOverride.findMany({
      where: orgId ? { orgId } : {},
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { organization: { select: { id: true, name: true } } },
    });
    return { items: rows.map((r: any) => ({ ...overrideView(r), organization: r.organization })) };
  }

  async platformLimitRaise(query: any) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    const where: any = {};
    if (query.status) where.status = query.status;
    const [total, rows] = await Promise.all([
      this.db().limitRaiseRequest.count({ where }),
      this.db().limitRaiseRequest.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip,
        take,
        include: { organization: { select: { id: true, name: true } } },
      }),
    ]);
    return { items: rows.map((r: any) => ({ ...raiseView(r), organization: r.organization })), total, page, pageSize };
  }

  async reviewLimitRaise(actor: PlatformActor, id: string, input: any) {
    const action = String(input?.action ?? '');
    const note = cleanStr(input?.note, 1000);
    if (!['approve', 'reject'].includes(action)) throw new BadRequestException('action must be approve or reject');
    if (action === 'reject' && !note) throw new BadRequestException('A reason is required to reject');
    return this.crossOrg(async () => {
      const request = await this.db().limitRaiseRequest.findUnique({ where: { id } });
      if (!request) throw new NotFoundException('Limit raise request not found');
      if (request.status !== 'PENDING') throw new ConflictException('Request already reviewed');
      let override: any = null;
      await this.db().$transaction(async (tx: any) => {
        if (action === 'approve') {
          const previous = await tx.limitOverride.findFirst({
            where: { orgId: request.orgId, key: request.key, activeKey: `${request.orgId}:${request.key}` },
          });
          if (previous) {
            await tx.limitOverride.update({
              where: { id: previous.id },
              data: { activeKey: null, revokedAt: new Date(), revokedById: actor.userId },
            });
          }
          override = await tx.limitOverride.create({
            data: {
              orgId: request.orgId,
              key: request.key,
              activeKey: `${request.orgId}:${request.key}`,
              valueNumeric: BigInt(request.requestedValue),
              reason: note ?? `Approved limit raise request: ${request.reason}`,
              grantedById: actor.userId,
              expiresAt: request.durationDays ? addDays(new Date(), request.durationDays) : null,
            },
          });
        }
        await tx.limitRaiseRequest.update({
          where: { id },
          data: {
            status: action === 'approve' ? 'APPROVED' : 'REJECTED',
            reviewerId: actor.userId,
            reviewedAt: new Date(),
            reviewNote: note,
            overrideId: override?.id ?? null,
          },
        });
        await writePlatformAudit(tx, actor, {
          action: `billing.limit_raise.${action}`,
          targetType: 'limit_raise_request',
          targetId: id,
          orgId: request.orgId,
          after: { key: request.key, requestedValue: String(request.requestedValue) },
          reason: note ?? request.reason,
        });
      });
      await this.syncQuota(request.orgId).catch(() => undefined);
      await this.notifyOrgOwner(
        request.orgId,
        action === 'approve' ? 'Limit raise approved' : 'Limit raise declined',
        note ?? (action === 'approve' ? 'Your new limit is active.' : 'Your limit raise request was declined.'),
      );
      return raiseView(await this.db().limitRaiseRequest.findUnique({ where: { id } }));
    });
  }

  // ---------- platform: manual activation review ----------

  async platformActivations(query: any) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    const where: any = {};
    if (query.status) where.status = query.status;
    if (query.orgId) where.orgId = query.orgId;
    return this.crossOrg(async () => {
      const [total, rows] = await Promise.all([
        this.db().manualActivationRequest.count({ where }),
        this.db().manualActivationRequest.findMany({
          where,
          orderBy: { createdAt: 'asc' },
          skip,
          take,
          include: {
            plan: { select: { code: true, nameAr: true, nameEn: true } },
            organization: { select: { id: true, name: true, owner: { select: { email: true, name: true } } } },
            receipts: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, sha256: true, scanStatus: true, createdAt: true } },
            messages: { orderBy: { createdAt: 'asc' } },
          },
        }),
      ]);
      return {
        items: rows.map((r: any) => ({ ...activationView(r), organization: r.organization })),
        total,
        page,
        pageSize,
      };
    });
  }

  /** Anti-fraud signals shown to the reviewer before any decision. */
  async activationFraudFlags(request: any) {
    const hashes = (request.receipts ?? []).map((r: any) => r.sha256);
    const [duplicateReceipts, paidByHash, paidByReference, otherApproved] = await Promise.all([
      hashes.length
        ? this.db().manualActivationReceipt.findMany({
            where: { sha256: { in: hashes }, requestId: { not: request.id } },
            select: { id: true, requestId: true, sha256: true },
          })
        : [],
      hashes.length
        ? this.db().paymentRecord.findMany({ where: { receiptSha256: { in: hashes } }, select: { id: true } })
        : [],
      request.transferReference
        ? this.db().paymentRecord.findMany({
            where: { transferReference: request.transferReference },
            select: { id: true },
          })
        : [],
      request.transferReference
        ? this.db().manualActivationRequest.findMany({
            where: { transferReference: request.transferReference, status: 'APPROVED', id: { not: request.id } },
            select: { id: true, number: true },
          })
        : [],
    ]);
    return {
      duplicateReceiptCount: duplicateReceipts.length,
      receiptAlreadyPaid: paidByHash.length > 0,
      transferReferenceAlreadyPaid: paidByReference.length > 0,
      transferReferenceApprovedElsewhere: otherApproved.length > 0,
      blocked: paidByHash.length > 0 || paidByReference.length > 0,
    };
  }

  async platformActivation(id: string) {
    return this.crossOrg(async () => {
      const request = await this.db().manualActivationRequest.findUnique({
        where: { id },
        include: {
          plan: { select: { code: true, nameAr: true, nameEn: true } },
          organization: { select: { id: true, name: true, owner: { select: { email: true, name: true } } } },
          receipts: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, sha256: true, scanStatus: true, createdAt: true } },
          messages: { orderBy: { createdAt: 'asc' } },
        },
      });
      if (!request) throw new NotFoundException('Activation request not found');
      const [{ limits, subscription }, usage, fraud] = await Promise.all([
        this.effectiveLimits(request.orgId),
        this.seatUsageFor(request.orgId),
        this.activationFraudFlags(request),
      ]);
      return {
        ...activationView(request),
        organization: request.organization,
        fraud,
        currentSubscription: this.subscriptionView(subscription),
        limits: {
          storageBytes: limits.storageBytes?.toString() ?? null,
          seats: limits.seats,
          allowsWrite: limits.allowsWrite,
          source: limits.source,
        },
        usage,
        receipts: (request.receipts ?? []).map((r: any) => ({
          ...r,
          signedPath: this.signedReceiptPath(r.id),
        })),
      };
    });
  }

  async reviewActivation(actor: PlatformActor, id: string, input: any) {
    const action = String(input?.action ?? '');
    const note = cleanStr(input?.note, 2000);
    if (!['approve', 'reject', 'needs_info'].includes(action)) {
      throw new BadRequestException('action must be approve, reject or needs_info');
    }
    if (action !== 'approve' && !note) {
      throw new BadRequestException('A reason/message is required');
    }
    return this.crossOrg(async () => {
      const request = await this.db().manualActivationRequest.findUnique({
        where: { id },
        include: {
          plan: true,
          receipts: { orderBy: { createdAt: 'asc' } },
          organization: { select: { id: true, name: true } },
        },
      });
      if (!request) throw new NotFoundException('Activation request not found');
      if (!['PENDING', 'NEEDS_INFO'].includes(request.status)) {
        throw new ConflictException(`Request is already ${request.status}`);
      }
      if (action !== 'approve') {
        await this.db().$transaction(async (tx: any) => {
          await tx.manualActivationRequest.update({
            where: { id },
            data: {
              status: action === 'reject' ? 'REJECTED' : 'NEEDS_INFO',
              reviewerId: actor.userId,
              reviewedAt: new Date(),
              reviewNote: note,
            },
          });
          await tx.manualActivationMessage.create({
            data: { requestId: id, authorType: 'STAFF', authorId: actor.userId, body: note! },
          });
          await writePlatformAudit(tx, actor, {
            action: `billing.activation.${action}`,
            targetType: 'manual_activation_request',
            targetId: id,
            orgId: request.orgId,
            before: { status: request.status },
            after: { status: action === 'reject' ? 'REJECTED' : 'NEEDS_INFO' },
            reason: note,
          });
        });
        await this.notifyOrgOwner(
          request.orgId,
          action === 'reject' ? 'Activation request declined' : 'More proof needed for activation',
          note!,
        );
        return this.platformActivation(id);
      }

      // Approve: one atomic transaction — subscription, invoice,
      // payment record, request state, quota and audit all commit
      // together or not at all. Unique transferReference/receiptSha256
      // on payment_records makes double-activation impossible.
      const fraud = await this.activationFraudFlags(request);
      if (fraud.blocked) {
        throw new ConflictException(
          'This transfer reference or receipt was already used for a payment (anti-fraud block)',
        );
      }
      const settings = await this.getSettings();
      const taxMinor = taxMinorFor(request.amountMinor, settings.tax);
      const now = new Date();
      const result = await this.db().$transaction(async (tx: any) => {
        const fresh = await tx.manualActivationRequest.findUnique({ where: { id } });
        if (!['PENDING', 'NEEDS_INFO'].includes(fresh.status)) {
          throw new ConflictException('Request was already reviewed');
        }
        const quota = await tx.storageQuota.findUnique({ where: { orgId: request.orgId } });
        const existing = await tx.subscription.findFirst({
          where: { orgId: request.orgId, liveOrgKey: request.orgId },
        });
        const monthly = monthlyAmountMinor({
          pricePerUserMinor: (await tx.planPrice.findUnique({ where: { id: request.priceId } }))?.amountMinor ?? 0,
          seats: request.seats,
          extraStorageGb: request.extraStorageGb,
        });
        let periodStart = now;
        let periodEnd = addMonths(now, 1);
        if (existing && request.kind === 'UPGRADE' && existing.currentPeriodEnd) {
          periodStart = existing.currentPeriodStart ?? now;
          periodEnd = existing.currentPeriodEnd;
        } else if (
          existing &&
          request.kind === 'RENEWAL' &&
          existing.currentPeriodEnd &&
          existing.currentPeriodEnd > now &&
          existing.status === 'ACTIVE'
        ) {
          periodStart = existing.currentPeriodEnd;
          periodEnd = addMonths(existing.currentPeriodEnd, 1);
        }
        const data = {
          planId: request.planId,
          priceId: request.priceId,
          status: 'ACTIVE',
          currency: 'USD',
          amountMinor: monthly,
          seats: request.seats,
          extraStorageGb: request.extraStorageGb,
          source: 'MANUAL_TRANSFER',
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          graceEndsAt: null,
          readOnlyAt: null,
          retentionEndsAt: null,
          cancelAtPeriodEnd: false,
          scheduledPlanId: null,
          scheduledPriceId: null,
          scheduledSeats: null,
          scheduledExtraStorageGb: null,
        };
        const sub = existing
          ? await tx.subscription.update({ where: { id: existing.id }, data })
          : await tx.subscription.create({
              data: {
                ...data,
                orgId: request.orgId,
                liveOrgKey: request.orgId,
                grandfatheredQuotaBytes: quota ? BigInt(quota.quotaBytes) : null,
              },
            });
        await tx.subscriptionEvent.create({
          data: {
            subscriptionId: sub.id,
            fromStatus: existing?.status ?? null,
            toStatus: 'ACTIVE',
            reason: `Manual transfer activation #${request.number} approved`,
            actorType: 'STAFF',
            actorId: actor.userId,
            metadata: { activationRequestId: id, kind: request.kind },
          },
        });
        const invoice = await tx.invoice.create({
          data: {
            orgId: request.orgId,
            subscriptionId: sub.id,
            activationRequestId: id,
            status: 'PAID',
            currency: 'USD',
            subtotalMinor: settings.tax.configured && !settings.tax.inclusive
              ? request.amountMinor - taxMinor
              : request.amountMinor,
            taxMinor: settings.tax.configured ? taxMinor : 0,
            totalMinor: request.amountMinor,
            amountPaidMinor: request.amountMinor,
            amountDueMinor: 0,
            paidAt: now,
            descriptionAr: `تفعيل خطة ${request.plan.nameAr} — ${request.seats} مقعد`,
            descriptionEn: `${request.plan.nameEn} plan activation — ${request.seats} seats`,
            periodStart,
            periodEnd,
          },
        });
        await tx.invoiceLine?.create({
          data: {
            invoiceId: invoice.id,
            descriptionAr: `تفعيل خطة ${request.plan.nameAr} — ${request.seats} مقعد`,
            descriptionEn: `${request.plan.nameEn} plan activation — ${request.seats} seats`,
            quantity: 1,
            unitAmountMinor: request.amountMinor,
            amountMinor: request.amountMinor,
            periodStart,
            periodEnd,
          },
        })?.catch(() => undefined);
        const payment = await tx.paymentRecord.create({
          data: {
            orgId: request.orgId,
            invoiceId: invoice.id,
            subscriptionId: sub.id,
            activationRequestId: id,
            method: 'BANK_TRANSFER',
            amountMinor: request.amountMinor,
            currency: 'USD',
            status: 'SUCCEEDED',
            transferReference: request.transferReference || null,
            receiptSha256: request.receipts[0]?.sha256 ?? null,
            recordedById: actor.userId,
            receivedAt: request.transferDate ?? now,
          },
        });
        await tx.paymentReceipt?.create({
          data: {
            orgId: request.orgId, paymentId: payment.id, invoiceId: invoice.id,
            amountMinor: request.amountMinor, currency: 'USD',
          },
        })?.catch(() => undefined);
        await tx.manualActivationRequest.update({
          where: { id },
          data: {
            status: 'APPROVED',
            reviewerId: actor.userId,
            reviewedAt: now,
            reviewNote: note,
            approvedSubscriptionId: sub.id,
            approvedInvoiceId: invoice.id,
          },
        });
        await tx.manualActivationMessage.create({
          data: {
            requestId: id,
            authorType: 'STAFF',
            authorId: actor.userId,
            body: note ?? 'Transfer verified. Your subscription is active.',
          },
        });
        await writePlatformAudit(tx, actor, {
          action: 'billing.activation.approve',
          targetType: 'manual_activation_request',
          targetId: id,
          orgId: request.orgId,
          before: { status: request.status },
          after: {
            status: 'APPROVED',
            subscriptionId: sub.id,
            invoiceId: invoice.id,
            paymentId: payment.id,
            amountMinor: request.amountMinor,
            periodEnd,
          },
          reason: note ?? 'Manual transfer verified by reviewer',
        });
        return { sub, invoice, payment, periodEnd };
      });
      await this.syncQuota(request.orgId).catch(() => undefined);
      await this.notifyOrgOwner(
        request.orgId,
        'Subscription activated',
        `Your ${request.plan.nameEn} plan is active until ${result.periodEnd.toISOString()}. Invoice #${result.invoice.number} is paid.`,
      );
      return {
        ...(await this.platformActivation(id)),
        invoice: invoiceView(result.invoice),
        subscription: this.subscriptionView(await this.liveSubscription(request.orgId)),
      };
    });
  }

  // ---------- receipts (private, authorized or signed) ----------

  private receiptSecret(): string {
    return this.config.get<string>('JWT_SECRET') ?? 'workdrive-receipt-signing';
  }

  signedReceiptPath(receiptId: string): string {
    const exp = Math.floor(Date.now() / 1000) + 10 * 60;
    const payload = `${receiptId}.${exp}`;
    const sig = createHmac('sha256', this.receiptSecret()).update(payload).digest('hex');
    return `/billing/receipts/${receiptId}/signed?exp=${exp}&sig=${sig}`;
  }

  verifySignedReceipt(receiptId: string, expRaw: unknown, sigRaw: unknown): boolean {
    const exp = Number(expRaw);
    const sig = String(sigRaw ?? '');
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
    const expected = createHmac('sha256', this.receiptSecret())
      .update(`${receiptId}.${exp}`)
      .digest('hex');
    if (sig.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  }

  async downloadReceipt(receiptId: string, access: { orgId?: string; staff?: boolean; signed?: boolean }) {
    return this.crossOrg(async () => {
      const receipt = await this.db().manualActivationReceipt.findUnique({
        where: { id: receiptId },
        include: { request: { select: { orgId: true } } },
      });
      if (!receipt) throw new NotFoundException('Receipt not found');
      if (!access.staff && !access.signed && receipt.request.orgId !== access.orgId) {
        // Cross-organization receipt access is indistinguishable from missing.
        throw new NotFoundException('Receipt not found');
      }
      const bytes = this.attachments
        ? await this.attachments.read({ orgId: receipt.request.orgId, storageKey: receipt.storageKey, contentBase64: receipt.contentBase64 })
        : Buffer.from(receipt.contentBase64 ?? '', 'base64');
      return {
        fileName: receipt.fileName,
        mimeType: receipt.mimeType,
        bytes,
        scanStatus: receipt.scanStatus ?? 'NOT_SCANNED',
      };
    });
  }

  /** Short-lived signed URL after the same ownership check as download. */
  async signedReceiptUrl(receiptId: string, access: { orgId?: string; staff?: boolean }) {
    return this.crossOrg(async () => {
      const receipt = await this.db().manualActivationReceipt.findUnique({
        where: { id: receiptId },
        include: { request: { select: { orgId: true } } },
      });
      if (!receipt) throw new NotFoundException('Receipt not found');
      if (!access.staff && receipt.request.orgId !== access.orgId) {
        throw new NotFoundException('Receipt not found');
      }
      if (!this.attachments || !receipt.storageKey) {
        return { url: null, expiresInSeconds: null, scanStatus: receipt.scanStatus ?? 'NOT_SCANNED' };
      }
      const signed = await this.attachments.signedDownloadUrl({
        orgId: receipt.request.orgId, attachmentId: receipt.id,
        storageKey: receipt.storageKey, fileName: receipt.fileName, mimeType: receipt.mimeType,
      });
      return { url: signed?.url ?? null, expiresInSeconds: signed?.expiresInSeconds ?? null, scanStatus: receipt.scanStatus ?? 'NOT_SCANNED' };
    });
  }

  async platformInvoices(query: any) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    const where: any = {};
    if (query.orgId) where.orgId = query.orgId;
    if (query.status) where.status = query.status;
    const [total, rows] = await Promise.all([
      this.db().invoice.count({ where }),
      this.db().invoice.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: { organization: { select: { id: true, name: true } } },
      }),
    ]);
    return { items: rows.map((r: any) => ({ ...invoiceView(r), organization: r.organization })), total, page, pageSize };
  }
}

function cleanStr(value: unknown, max: number): string | null {
  const s = typeof value === 'string' ? value.trim().slice(0, max) : '';
  return s ? s : null;
}

function redactSettings(settings: any) {
  const bank = settings?.bankTransfer ?? {};
  return {
    bankConfigured: Boolean(bank.configured),
    bankName: bank.bankName ?? null,
    // Account numbers/IBAN are never written to the audit log.
    hasAccountDestination: Boolean(bank.accountNumber || bank.iban),
    taxConfigured: Boolean(settings?.tax?.configured),
    annualDiscount: settings?.annualDiscount ?? null,
  };
}

export function overrideView(row: any) {
  return {
    id: row.id,
    orgId: row.orgId,
    key: row.key,
    value: row.valueNumeric != null ? String(row.valueNumeric) : null,
    reason: row.reason,
    grantedById: row.grantedById,
    startsAt: row.startsAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

export function raiseView(row: any) {
  return {
    id: row.id,
    orgId: row.orgId,
    key: row.key,
    currentValue: row.currentValue != null ? String(row.currentValue) : null,
    requestedValue: String(row.requestedValue),
    reason: row.reason,
    durationDays: row.durationDays,
    status: row.status,
    reviewerId: row.reviewerId,
    reviewedAt: row.reviewedAt,
    reviewNote: row.reviewNote,
    overrideId: row.overrideId,
    createdAt: row.createdAt,
  };
}

export function activationView(row: any) {
  return {
    id: row.id,
    number: row.number,
    orgId: row.orgId,
    plan: row.plan
      ? { code: row.plan.code, nameAr: row.plan.nameAr, nameEn: row.plan.nameEn }
      : { code: null, nameAr: null, nameEn: null },
    kind: row.kind,
    interval: row.interval,
    seats: row.seats,
    extraStorageGb: row.extraStorageGb,
    amountMinor: row.amountMinor,
    currency: row.currency,
    transferDate: row.transferDate,
    senderName: row.senderName,
    senderBank: row.senderBank,
    transferReference: row.transferReference,
    status: row.status,
    reviewerId: row.reviewerId,
    reviewedAt: row.reviewedAt,
    reviewNote: row.reviewNote,
    approvedSubscriptionId: row.approvedSubscriptionId,
    approvedInvoiceId: row.approvedInvoiceId,
    expiresAt: row.expiresAt,
    receipts: (row.receipts ?? []).map((r: any) => ({
      id: r.id,
      fileName: r.fileName,
      mimeType: r.mimeType,
      sizeBytes: r.sizeBytes,
      sha256: r.sha256,
      scanStatus: r.scanStatus ?? 'NOT_SCANNED',
      createdAt: r.createdAt,
    })),
    messages: (row.messages ?? []).map((m: any) => ({
      id: m.id,
      authorType: m.authorType,
      body: m.body,
      internal: m.internal,
      createdAt: m.createdAt,
    })),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function invoiceView(row: any) {
  return {
    id: row.id,
    number: row.number,
    displayNumber: `INV-${String(row.number).padStart(6, '0')}`,
    orgId: row.orgId,
    subscriptionId: row.subscriptionId,
    activationRequestId: row.activationRequestId,
    status: row.status,
    currency: row.currency,
    subtotalMinor: row.subtotalMinor,
    taxMinor: row.taxMinor,
    totalMinor: row.totalMinor,
    amountPaidMinor: row.amountPaidMinor,
    descriptionAr: row.descriptionAr,
    descriptionEn: row.descriptionEn,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    issuedAt: row.issuedAt,
    paidAt: row.paidAt,
    createdAt: row.createdAt,
  };
}
