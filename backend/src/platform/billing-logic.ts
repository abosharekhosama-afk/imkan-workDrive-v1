/**
 * Pure billing logic (platform plan §5-§10, Phase 2).
 *
 * Approved owner decisions 2026-12-21 (USD, cost pricing):
 * Free 2GB; Starter 100GB $3/user/mo min 3; Team 500GB $6 min 3;
 * Business 2TB $12 min 3; extra storage $0.06/GB/mo; trial 14 days
 * no card; grace 7 days then read-only; retention 90 days; guests
 * are seat-free; upgrade prorated immediately, downgrade at renewal;
 * organizations and individuals. Bank details, tax and annual
 * discount were NOT sent: they stay configurable-and-empty and are
 * never invented here.
 *
 * Everything in this module is pure so lifecycle, proration, limits
 * and receipt validation are unit-testable without a database.
 */

export const GIB = 1024n * 1024n * 1024n;
export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 7;
export const RETENTION_DAYS = 90;
export const EXTRA_STORAGE_GB_PRICE_MINOR = 6; // $0.06 / GB / month
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
export const ACTIVATION_REQUEST_TTL_DAYS = 14;
/** Bump to re-reconcile live plan rows to APPROVED_PLANS once on boot. */
export const APPROVED_PLANS_SEED_VERSION = '2026-12-21-cost-v1';

export type ApprovedPlan = {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  sortOrder: number;
  trialDays: number;
  minSeats: number;
  isDefaultFree: boolean;
  priceId: string;
  amountMinor: number; // per user per month, USD cents
  storageBytes: bigint;
  seatsEntitlement: number | null; // null = purchased seat count
};

export const APPROVED_PLANS: ApprovedPlan[] = [
  {
    id: '00000000-0000-4000-8000-0000000000b1',
    code: 'free',
    nameAr: 'المجانية',
    nameEn: 'Free',
    descriptionAr: 'للبدء الفردي والفرق الصغيرة',
    descriptionEn: 'For individuals and small teams getting started',
    sortOrder: 1,
    trialDays: 0,
    minSeats: 1,
    isDefaultFree: true,
    priceId: '00000000-0000-4000-8000-0000000000c1',
    amountMinor: 0,
    storageBytes: 2n * GIB,
    seatsEntitlement: 3,
  },
  {
    id: '00000000-0000-4000-8000-0000000000b2',
    code: 'starter',
    nameAr: 'الأساسية',
    nameEn: 'Starter',
    descriptionAr: 'للفريق الذي ينمو',
    descriptionEn: 'For a growing team',
    sortOrder: 2,
    trialDays: TRIAL_DAYS,
    minSeats: 3,
    isDefaultFree: false,
    priceId: '00000000-0000-4000-8000-0000000000c2',
    amountMinor: 300,
    storageBytes: 100n * GIB,
    seatsEntitlement: null,
  },
  {
    id: '00000000-0000-4000-8000-0000000000b3',
    code: 'team',
    nameAr: 'الفريق',
    nameEn: 'Team',
    descriptionAr: 'مساحة أوسع لعمل الفريق اليومي',
    descriptionEn: 'More room for everyday team work',
    sortOrder: 3,
    trialDays: TRIAL_DAYS,
    minSeats: 3,
    isDefaultFree: false,
    priceId: '00000000-0000-4000-8000-0000000000c3',
    amountMinor: 600,
    storageBytes: 500n * GIB,
    seatsEntitlement: null,
  },
  {
    id: '00000000-0000-4000-8000-0000000000b4',
    code: 'business',
    nameAr: 'الأعمال',
    nameEn: 'Business',
    descriptionAr: 'للمؤسسات ذات الملفات الكبيرة',
    descriptionEn: 'For organizations with large file libraries',
    sortOrder: 4,
    trialDays: TRIAL_DAYS,
    minSeats: 3,
    isDefaultFree: false,
    priceId: '00000000-0000-4000-8000-0000000000c4',
    amountMinor: 1200,
    storageBytes: 2048n * GIB,
    seatsEntitlement: null,
  },
];

export const LIMIT_KEYS = [
  'storage_bytes',
  'seats',
  'extra_storage_gb',
] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

export function isLimitKey(value: unknown): value is LimitKey {
  return typeof value === 'string' && (LIMIT_KEYS as readonly string[]).includes(value);
}

/** Monthly total in minor units: seats × per-user price + extra GB. */
export function monthlyAmountMinor(input: {
  pricePerUserMinor: number;
  seats: number;
  extraStorageGb?: number;
  extraStorageGbPriceMinor?: number;
}): number {
  const seats = Math.max(0, Math.floor(input.seats));
  const extra = Math.max(0, Math.floor(input.extraStorageGb ?? 0));
  const extraPrice = input.extraStorageGbPriceMinor ?? EXTRA_STORAGE_GB_PRICE_MINOR;
  return seats * input.pricePerUserMinor + extra * extraPrice;
}

export function validateSeats(plan: { minSeats: number; isDefaultFree?: boolean }, seats: unknown): number {
  const n = Number(seats);
  if (!Number.isFinite(n) || Math.floor(n) !== n || n < 1 || n > 100000) {
    throw new Error('seats must be a positive integer');
  }
  if (n < plan.minSeats) {
    throw new Error(`This plan requires at least ${plan.minSeats} seats`);
  }
  return n;
}

export function validateExtraStorageGb(value: unknown): number {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || Math.floor(n) !== n || n < 0 || n > 1000000) {
    throw new Error('extraStorageGb must be a non-negative integer');
  }
  return n;
}

/**
 * Prorated upgrade charge for the remainder of the current period.
 * Upgrade applies immediately; only the positive difference between
 * the new and old monthly totals is charged, scaled by the fraction
 * of the period remaining. Rounded up to the nearest cent so the
 * platform never undercharges a partial cent; never negative.
 */
export function proratedUpgradeMinor(input: {
  oldMonthlyMinor: number;
  newMonthlyMinor: number;
  periodStart: Date;
  periodEnd: Date;
  now: Date;
}): number {
  const diff = input.newMonthlyMinor - input.oldMonthlyMinor;
  if (diff <= 0) return 0;
  const total = input.periodEnd.getTime() - input.periodStart.getTime();
  if (total <= 0) return diff;
  const remaining = Math.min(
    total,
    Math.max(0, input.periodEnd.getTime() - input.now.getTime()),
  );
  return Math.ceil((diff * remaining) / total);
}

/** A change is an upgrade when the new monthly total is higher. */
export function classifyPlanChange(oldMonthlyMinor: number, newMonthlyMinor: number): 'upgrade' | 'downgrade' | 'same' {
  if (newMonthlyMinor > oldMonthlyMinor) return 'upgrade';
  if (newMonthlyMinor < oldMonthlyMinor) return 'downgrade';
  return 'same';
}

// ---------- subscription lifecycle ----------

export const SUBSCRIPTION_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'GRACE',
  'READ_ONLY',
  'CANCELLED',
] as const;
export type SubscriptionStatusName = (typeof SUBSCRIPTION_STATUSES)[number];

const TRANSITIONS: Record<SubscriptionStatusName, readonly SubscriptionStatusName[]> = {
  TRIALING: ['ACTIVE', 'GRACE', 'READ_ONLY', 'CANCELLED'],
  ACTIVE: ['PAST_DUE', 'GRACE', 'READ_ONLY', 'CANCELLED'],
  PAST_DUE: ['ACTIVE', 'GRACE', 'READ_ONLY', 'CANCELLED'],
  GRACE: ['ACTIVE', 'READ_ONLY', 'CANCELLED'],
  READ_ONLY: ['ACTIVE', 'CANCELLED'],
  CANCELLED: [],
};

export function canTransitionSubscription(
  from: string,
  to: string,
): boolean {
  if (from === to) return true;
  const allowed = TRANSITIONS[from as SubscriptionStatusName];
  return Boolean(allowed && allowed.includes(to as SubscriptionStatusName));
}

/** Write access (upload/invite) per status. Read-only never deletes. */
export function subscriptionAllowsWrite(status: string | null | undefined): boolean {
  // No subscription = grandfathered existing org: full write access
  // under its preserved quota until a subscription is assigned.
  if (!status) return true;
  return status === 'TRIALING' || status === 'ACTIVE' || status === 'PAST_DUE' || status === 'GRACE';
}

export type LifecycleSubscription = {
  status: string;
  trialEndsAt?: Date | null;
  currentPeriodEnd?: Date | null;
  graceEndsAt?: Date | null;
  cancelAtPeriodEnd?: boolean | null;
};

export type LifecycleStep = {
  to: SubscriptionStatusName;
  reason: string;
  graceEndsAt?: Date;
  readOnlyAt?: Date;
  retentionEndsAt?: Date;
};

const DAY_MS = 24 * 60 * 60 * 1000;
export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY_MS);
export const addMonths = (d: Date, months: number) => {
  const next = new Date(d);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
};

/**
 * Time-driven transitions, evaluated lazily on read/write (no cron
 * dependency for correctness; a scheduler may also call advance).
 * Trial expiry and paid period expiry both enter a 7-day grace
 * (PAST_DUE is recorded first for paid periods), then READ_ONLY with
 * a 90-day retention window. Data is never deleted by billing.
 */
export function lifecycleSteps(sub: LifecycleSubscription, now: Date): LifecycleStep[] {
  const steps: LifecycleStep[] = [];
  let status = sub.status;
  let graceEndsAt = sub.graceEndsAt ?? null;

  const enterGrace = (from: Date, reason: string) => {
    graceEndsAt = addDays(from, GRACE_DAYS);
    steps.push({ to: 'GRACE', reason, graceEndsAt });
    status = 'GRACE';
  };
  const enterReadOnly = (from: Date, reason: string) => {
    steps.push({
      to: 'READ_ONLY',
      reason,
      readOnlyAt: from,
      retentionEndsAt: addDays(from, RETENTION_DAYS),
    });
    status = 'READ_ONLY';
  };

  if (status === 'TRIALING' && sub.trialEndsAt && now >= sub.trialEndsAt) {
    enterGrace(sub.trialEndsAt, 'Trial ended without payment; 7-day grace started');
  }
  if (status === 'ACTIVE' && sub.currentPeriodEnd && now >= sub.currentPeriodEnd) {
    if (sub.cancelAtPeriodEnd) {
      enterReadOnly(sub.currentPeriodEnd, 'Cancelled subscription reached period end; read-only retention started');
    } else {
      steps.push({ to: 'PAST_DUE', reason: 'Paid period ended without renewal payment' });
      status = 'PAST_DUE';
      enterGrace(sub.currentPeriodEnd, '7-day grace after period end');
    }
  }
  if ((status === 'GRACE' || status === 'PAST_DUE') && graceEndsAt && now >= graceEndsAt) {
    enterReadOnly(graceEndsAt, 'Grace period ended without payment; account is read-only');
  }
  return steps;
}

// ---------- effective limits ----------

export type EffectiveLimits = {
  storageBytes: bigint | null; // null = unlimited (grandfathered seats only)
  seats: number | null; // null = unlimited
  extraStorageGb: number;
  allowsWrite: boolean;
  source: 'override' | 'plan' | 'grandfathered';
  status: string | null;
};

/**
 * Effective limit = active per-account override, else subscription
 * plan (+ purchased extra storage / seats), else the grandfathered
 * existing quota. An org with no subscription is NEVER silently
 * downgraded: its current StorageQuota stays in force.
 */
export function computeEffectiveLimits(input: {
  subscription: {
    status: string;
    seats: number;
    extraStorageGb: number;
    planStorageBytes: bigint | null;
    planSeatsEntitlement: number | null;
  } | null;
  overrides: Partial<Record<LimitKey, bigint>>;
  grandfatheredQuotaBytes: bigint | null;
}): EffectiveLimits {
  const { subscription, overrides } = input;
  if (!subscription) {
    return {
      storageBytes: overrides.storage_bytes ?? input.grandfatheredQuotaBytes,
      seats: overrides.seats !== undefined ? Number(overrides.seats) : null,
      extraStorageGb: overrides.extra_storage_gb !== undefined ? Number(overrides.extra_storage_gb) : 0,
      allowsWrite: true,
      source: overrides.storage_bytes !== undefined || overrides.seats !== undefined ? 'override' : 'grandfathered',
      status: null,
    };
  }
  const extraGb =
    overrides.extra_storage_gb !== undefined
      ? Number(overrides.extra_storage_gb)
      : subscription.extraStorageGb;
  const planStorage =
    subscription.planStorageBytes === null
      ? null
      : subscription.planStorageBytes + BigInt(Math.max(0, extraGb)) * GIB;
  const planSeats = subscription.planSeatsEntitlement ?? subscription.seats;
  const hasOverride =
    overrides.storage_bytes !== undefined || overrides.seats !== undefined;
  return {
    storageBytes: overrides.storage_bytes ?? planStorage,
    seats: overrides.seats !== undefined ? Number(overrides.seats) : planSeats,
    extraStorageGb: extraGb,
    allowsWrite: subscriptionAllowsWrite(subscription.status),
    source: hasOverride ? 'override' : 'plan',
    status: subscription.status,
  };
}

/**
 * Seat usage: active members + pending invitations consume seats.
 * External guests (share recipients) never consume a seat.
 */
export function seatUsage(input: { activeMembers: number; pendingInvitations: number }): number {
  return Math.max(0, input.activeMembers) + Math.max(0, input.pendingInvitations);
}

export function canAddSeat(usage: number, seatLimit: number | null): boolean {
  return seatLimit === null || usage < seatLimit;
}

// ---------- receipt validation ----------

export type ReceiptValidation =
  | { ok: true; bytes: Buffer; mimeType: string; fileName: string; contentBase64: string }
  | { ok: false; error: string };

const RECEIPT_TYPES: { mime: string; magic: (b: Buffer) => boolean }[] = [
  { mime: 'application/pdf', magic: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { mime: 'image/png', magic: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: 'image/jpeg', magic: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mime: 'image/webp',
    magic: (b) =>
      b.length > 12 &&
      b.subarray(0, 4).toString('latin1') === 'RIFF' &&
      b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
];

/**
 * Validate a transfer receipt by content (magic bytes), not by the
 * claimed name/type: PDF or image only, size-capped.
 */
export function validateReceipt(input: {
  fileName?: unknown;
  mimeType?: unknown;
  contentBase64?: unknown;
}): ReceiptValidation {
  const fileName = String(input.fileName ?? 'receipt').trim().slice(0, 255) || 'receipt';
  const raw = String(input.contentBase64 ?? '');
  const base64 = raw.includes(',') && raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
  if (!base64) return { ok: false, error: 'Receipt file is required' };
  let bytes: Buffer;
  try {
    bytes = Buffer.from(base64, 'base64');
  } catch {
    return { ok: false, error: 'Receipt file is not valid base64' };
  }
  if (bytes.length === 0) return { ok: false, error: 'Receipt file is empty' };
  if (bytes.length > RECEIPT_MAX_BYTES) {
    return { ok: false, error: `Receipt exceeds ${RECEIPT_MAX_BYTES / (1024 * 1024)}MB limit` };
  }
  const detected = RECEIPT_TYPES.find((t) => t.magic(bytes));
  if (!detected) {
    return { ok: false, error: 'Receipt must be a PDF, PNG, JPEG or WebP file' };
  }
  return { ok: true, bytes, mimeType: detected.mime, fileName, contentBase64: bytes.toString('base64') };
}

// ---------- platform settings (bank / tax / annual discount) ----------

export type BankTransferSettings = {
  configured: boolean;
  bankName: string | null;
  accountName: string | null;
  accountNumber: string | null;
  iban: string | null;
  swift: string | null;
  instructionsAr: string | null;
  instructionsEn: string | null;
};

export const EMPTY_BANK_SETTINGS: BankTransferSettings = {
  configured: false,
  bankName: null,
  accountName: null,
  accountNumber: null,
  iban: null,
  swift: null,
  instructionsAr: null,
  instructionsEn: null,
};

const clean = (v: unknown, max = 300): string | null => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : '';
  return s ? s : null;
};

/** Normalize owner-entered bank settings; configured only with a destination. */
export function normalizeBankSettings(value: unknown): BankTransferSettings {
  const v = (value ?? {}) as Record<string, unknown>;
  const bank: BankTransferSettings = {
    configured: false,
    bankName: clean(v.bankName, 160),
    accountName: clean(v.accountName, 160),
    accountNumber: clean(v.accountNumber, 80),
    iban: clean(v.iban, 80),
    swift: clean(v.swift, 40),
    instructionsAr: clean(v.instructionsAr, 2000),
    instructionsEn: clean(v.instructionsEn, 2000),
  };
  bank.configured = Boolean(bank.bankName && bank.accountName && (bank.accountNumber || bank.iban));
  return bank;
}

export type TaxSettings = {
  configured: boolean;
  rateBp: number | null;
  inclusive: boolean | null;
  labelAr: string | null;
  labelEn: string | null;
};

export const EMPTY_TAX_SETTINGS: TaxSettings = {
  configured: false,
  rateBp: null,
  inclusive: null,
  labelAr: null,
  labelEn: null,
};

export function normalizeTaxSettings(value: unknown): TaxSettings {
  const v = (value ?? {}) as Record<string, unknown>;
  const rate = Number(v.rateBp);
  const tax: TaxSettings = {
    configured: false,
    rateBp: Number.isFinite(rate) && rate >= 0 && rate <= 10000 ? Math.floor(rate) : null,
    inclusive: typeof v.inclusive === 'boolean' ? v.inclusive : null,
    labelAr: clean(v.labelAr, 120),
    labelEn: clean(v.labelEn, 120),
  };
  tax.configured = tax.rateBp !== null && tax.inclusive !== null;
  return tax;
}

/** Tax on an amount; zero while tax is unconfigured (never invented). */
export function taxMinorFor(amountMinor: number, tax: TaxSettings): number {
  if (!tax.configured || tax.rateBp === null) return 0;
  if (tax.inclusive) return Math.round((amountMinor * tax.rateBp) / (10000 + tax.rateBp));
  return Math.round((amountMinor * tax.rateBp) / 10000);
}
