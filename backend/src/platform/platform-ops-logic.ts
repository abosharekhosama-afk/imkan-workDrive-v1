import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/**
 * Pure logic for the remaining platform operations (plan §4.6-§4.8, §6.5,
 * §8, §11, §13.3, §14, §15): usage metrics/alerts/abuse, TOTP MFA,
 * IP allowlists, feature-flag evaluation, maintenance windows, webhook
 * HMAC verification, dunning schedule and impersonation rules.
 * Everything here is unit-testable without a DB.
 */

// ---------- usage metering (§11) ----------

export const USAGE_METRICS = [
  'storage_bytes',
  'files_count',
  'folders_count',
  'seats_active',
  'upload_bytes',
  'download_bytes',
  'api_requests',
  'api_errors',
  'ai_tokens_in',
  'ai_tokens_out',
  'ai_cost_minor',
  'office_exports',
  'office_sessions',
  'workflow_runs',
  'signature_requests',
  'external_shares_active',
  'share_views',
  'emails_sent',
  'backup_bytes',
  'backup_runs',
  'support_tickets',
  'active_users_daily',
] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

export function isUsageMetric(value: unknown): value is UsageMetric {
  return typeof value === 'string' && (USAGE_METRICS as readonly string[]).includes(value);
}

/** Snapshot metrics describe "how much right now" (peak), the rest sum. */
export const SNAPSHOT_METRICS: ReadonlySet<string> = new Set([
  'storage_bytes',
  'files_count',
  'folders_count',
  'seats_active',
  'external_shares_active',
]);

export const ALERT_THRESHOLDS = [70, 90, 100] as const;

/** Thresholds newly crossed by used/limit (empty when unlimited). */
export function crossedThresholds(
  used: bigint,
  limit: bigint | null,
): number[] {
  if (limit === null || limit <= 0n) return [];
  return ALERT_THRESHOLDS.filter(
    (t) => used * 100n >= limit * BigInt(t),
  ) as unknown as number[];
}

export function usagePercent(used: bigint, limit: bigint | null): number | null {
  if (limit === null || limit <= 0n) return null;
  return Math.round(Number((used * 10000n) / limit) / 100);
}

/** UTC day bucket start for aggregation. */
export function dayStart(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}
export function periodKeyFor(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export type AbuseCandidate = {
  type: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  details: Record<string, unknown>;
};

/**
 * Abuse signals from one day's aggregates vs the trailing average.
 * Human review only — nothing here suspends or deletes anything (§11.4).
 */
export function detectAbuseSignals(input: {
  today: Partial<Record<string, bigint>>;
  trailingDailyAvg: Partial<Record<string, number>>;
  duplicateReceiptOrgs?: number;
  rejectedActivations30d?: number;
  limitBreachesThisPeriod?: number;
}): AbuseCandidate[] {
  const out: AbuseCandidate[] = [];
  const spike = (metric: string, minAbs: bigint, type: string) => {
    const today = input.today[metric] ?? 0n;
    const avg = input.trailingDailyAvg[metric] ?? 0;
    if (today >= minAbs && avg > 0 && Number(today) >= avg * 10) {
      out.push({
        type,
        severity: 'HIGH',
        details: { metric, today: today.toString(), trailingDailyAvg: Math.round(avg) },
      });
    }
  };
  spike('upload_bytes', 100n * 1024n * 1024n, 'UPLOAD_SPIKE');
  spike('download_bytes', 100n * 1024n * 1024n, 'DOWNLOAD_SPIKE');
  spike('api_requests', 10_000n, 'API_SPIKE');
  spike('ai_tokens_in', 1_000_000n, 'AI_SPIKE');
  if ((input.duplicateReceiptOrgs ?? 0) > 1) {
    out.push({
      type: 'DUPLICATE_TRANSFER_RECEIPT',
      severity: 'HIGH',
      details: { organizationsSharingReceiptHash: input.duplicateReceiptOrgs },
    });
  }
  if ((input.rejectedActivations30d ?? 0) >= 3) {
    out.push({
      type: 'REPEATED_REJECTED_ACTIVATIONS',
      severity: 'MEDIUM',
      details: { rejected30d: input.rejectedActivations30d },
    });
  }
  if ((input.limitBreachesThisPeriod ?? 0) >= 2) {
    out.push({
      type: 'REPEATED_LIMIT_BREACH',
      severity: 'MEDIUM',
      details: { breaches: input.limitBreachesThisPeriod },
    });
  }
  return out;
}

// ---------- TOTP MFA (§15) ----------

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(secret: string): Buffer {
  const clean = secret.replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('Invalid base32 secret');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpCode(secretBase32: string, atMs = Date.now(), stepSec = 30): string {
  const counter = Math.floor(atMs / 1000 / stepSec);
  return hotpCode(secretBase32, counter);
}

export function hotpCode(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', key).update(msg).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

/**
 * Verify a TOTP code with ±1 step drift. Returns the matched step so the
 * caller can reject replay of the same step, or null when invalid.
 */
export function verifyTotp(
  secretBase32: string,
  code: unknown,
  atMs = Date.now(),
  lastUsedStep?: bigint | null,
): number | null {
  const clean = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const current = Math.floor(atMs / 1000 / 30);
  for (const step of [current - 1, current, current + 1]) {
    const expected = hotpCode(secretBase32, step);
    if (
      expected.length === clean.length &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(clean))
    ) {
      if (lastUsedStep != null && BigInt(step) <= lastUsedStep) return null;
      return step;
    }
  }
  return null;
}

export function otpauthUri(secretBase32: string, account: string, issuer = 'IMKAN WorkDrive'): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/**
 * Encrypt a TOTP secret at rest (AES-256-GCM). Key material comes from
 * PLATFORM_MFA_ENCRYPTION_KEY when set, else is derived from JWT_SECRET
 * with domain separation — rotating that secret invalidates enrolled MFA
 * (documented; staff re-enroll). Returns null when no key is available.
 */
function mfaKey(env: Record<string, string | undefined>): Buffer | null {
  const dedicated = env.PLATFORM_MFA_ENCRYPTION_KEY;
  if (dedicated) return createHash('sha256').update(`platform-mfa:${dedicated}`).digest();
  const jwt = env.JWT_SECRET;
  if (jwt) return createHash('sha256').update(`platform-mfa-derived:${jwt}`).digest();
  return null;
}

export function encryptMfaSecret(
  secretBase32: string,
  env: Record<string, string | undefined>,
): string | null {
  const key = mfaKey(env);
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), enc.toString('base64url')].join('.');
}

export function decryptMfaSecret(
  stored: string | null | undefined,
  env: Record<string, string | undefined>,
): string | null {
  if (!stored) return null;
  const key = mfaKey(env);
  if (!key) return null;
  try {
    const [version, iv, tag, enc] = stored.split('.');
    if (version !== 'v1' || !iv || !tag || !enc) return null;
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(enc, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}

export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(`platform-mfa-recovery:${code.trim().toUpperCase()}`).digest('hex');
}
export function generateRecoveryCodes(count = 8): string[] {
  return Array.from({ length: count }, () =>
    randomBytes(5).toString('hex').toUpperCase().replace(/(.{5})/, '$1-'),
  );
}

// ---------- IP allowlist (§15) ----------

export type IpRule = { id: string; cidr: string; label?: string | null; createdAt?: string };

export function normalizeIpRules(raw: unknown): IpRule[] {
  if (!Array.isArray(raw)) return [];
  const out: IpRule[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string' && entry.trim()) {
      out.push({ id: entry.trim(), cidr: entry.trim() });
    } else if (entry && typeof entry === 'object') {
      const e = entry as Record<string, unknown>;
      const cidr = String(e.cidr ?? e.ip ?? '').trim();
      if (cidr) {
        out.push({
          id: String(e.id ?? cidr),
          cidr,
          label: typeof e.label === 'string' ? e.label : null,
          createdAt: typeof e.createdAt === 'string' ? e.createdAt : undefined,
        });
      }
    }
  }
  return out;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const v = Number(part);
    if (v > 255) return null;
    n = (n << 8) | v;
  }
  return n >>> 0;
}

function ipv6ToBigInt(ip: string): bigint | null {
  let addr = ip.toLowerCase();
  if (addr.startsWith('::ffff:') && addr.includes('.')) {
    const v4 = ipv4ToInt(addr.slice(7));
    return v4 === null ? null : BigInt(v4);
  }
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const parse = (s: string): number[] | null => {
    if (!s) return [];
    const groups: number[] = [];
    for (const g of s.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      groups.push(parseInt(g, 16));
    }
    return groups;
  };
  const left = parse(halves[0]);
  const right = halves.length === 2 ? parse(halves[1]) : [];
  if (left === null || right === null) return null;
  if (halves.length === 1 && left.length !== 8) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;
  const groups = [...left, ...Array(missing).fill(0), ...right];
  let n = 0n;
  for (const g of groups) n = (n << 16n) | BigInt(g);
  return n;
}

export function isValidCidr(cidr: string): boolean {
  const [addr, prefixRaw, ...rest] = cidr.trim().split('/');
  if (rest.length || !addr) return false;
  const isV6 = addr.includes(':');
  const parsed = isV6 ? ipv6ToBigInt(addr) : ipv4ToInt(addr);
  if (parsed === null) return false;
  if (prefixRaw === undefined) return true;
  if (!/^\d{1,3}$/.test(prefixRaw)) return false;
  const prefix = Number(prefixRaw);
  return prefix >= 0 && prefix <= (isV6 ? 128 : 32);
}

/** Empty allowlist = unrestricted (opt-in per staff member). */
export function ipAllowed(ip: string | null | undefined, rules: IpRule[]): boolean {
  if (!rules.length) return true;
  if (!ip) return false;
  const clean = ip.replace(/^::ffff:/, '');
  for (const rule of rules) {
    const [addr, prefixRaw] = rule.cidr.trim().split('/');
    const ruleV6 = addr.includes(':');
    const ipV6 = clean.includes(':');
    if (ruleV6 !== ipV6) continue;
    if (!ruleV6) {
      const ipInt = ipv4ToInt(clean);
      const netInt = ipv4ToInt(addr);
      if (ipInt === null || netInt === null) continue;
      const prefix = prefixRaw === undefined ? 32 : Number(prefixRaw);
      const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
      if ((ipInt & mask) === (netInt & mask)) return true;
    } else {
      const ipBig = ipv6ToBigInt(clean);
      const netBig = ipv6ToBigInt(addr);
      if (ipBig === null || netBig === null) continue;
      const prefix = prefixRaw === undefined ? 128 : Number(prefixRaw);
      const shift = BigInt(128 - prefix);
      if (prefix === 0 || ipBig >> shift === netBig >> shift) return true;
    }
  }
  return false;
}

// ---------- feature flags / announcements / maintenance (§14) ----------

export type FlagLike = {
  key: string;
  enabled: boolean;
  rolloutPercent: number;
  targetPlanCodes?: unknown;
  targetOrgIds?: unknown;
};

function stringList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
}

/** Deterministic per-org rollout bucket 0..99. */
export function rolloutBucket(flagKey: string, orgId: string): number {
  const h = createHash('sha256').update(`${flagKey}:${orgId}`).digest();
  return h.readUInt32BE(0) % 100;
}

export function evaluateFlag(
  flag: FlagLike,
  ctx: { orgId?: string | null; planCode?: string | null },
): boolean {
  if (!flag.enabled) return false;
  const orgs = stringList(flag.targetOrgIds);
  if (orgs.length) return Boolean(ctx.orgId && orgs.includes(ctx.orgId));
  const plans = stringList(flag.targetPlanCodes);
  if (plans.length && !(ctx.planCode && plans.includes(ctx.planCode))) return false;
  const rollout = Math.min(100, Math.max(0, Math.floor(flag.rolloutPercent || 0)));
  if (rollout >= 100) return true;
  if (rollout <= 0) return plans.length > 0;
  if (!ctx.orgId) return false;
  return rolloutBucket(flag.key, ctx.orgId) < rollout;
}

export type MaintenanceState = {
  enabled: boolean;
  mode: 'READ_ONLY' | 'BLOCK_LOGIN';
  messageAr: string | null;
  messageEn: string | null;
  startsAt: string | null;
  endsAt: string | null;
};

export const MAINTENANCE_OFF: MaintenanceState = {
  enabled: false,
  mode: 'READ_ONLY',
  messageAr: null,
  messageEn: null,
  startsAt: null,
  endsAt: null,
};

export function normalizeMaintenance(raw: unknown): MaintenanceState {
  if (!raw || typeof raw !== 'object') return { ...MAINTENANCE_OFF };
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    enabled: r.enabled === true,
    mode: r.mode === 'BLOCK_LOGIN' ? 'BLOCK_LOGIN' : 'READ_ONLY',
    messageAr: str(r.messageAr),
    messageEn: str(r.messageEn),
    startsAt: str(r.startsAt),
    endsAt: str(r.endsAt),
  };
}

export function maintenanceActive(state: MaintenanceState, now = new Date()): boolean {
  if (!state.enabled) return false;
  if (state.startsAt && now < new Date(state.startsAt)) return false;
  if (state.endsAt && now > new Date(state.endsAt)) return false;
  return true;
}

const LOGIN_PATHS = [
  '/auth/login',
  '/auth/login/verify',
  '/auth/login/otp',
  '/auth/signup',
  '/auth/signup/verify',
  '/auth/google',
  '/auth/oauth-resume',
];

/** Should this request be blocked by the maintenance window? */
export function maintenanceBlocks(
  state: MaintenanceState,
  method: string,
  path: string,
  now = new Date(),
): boolean {
  if (!maintenanceActive(state, now)) return false;
  const clean = path.split('?')[0];
  // Platform staff keep working; payment webhooks must never be dropped.
  if (clean.startsWith('/platform/') || clean.startsWith('/billing/webhooks/')) return false;
  if (state.mode === 'BLOCK_LOGIN') {
    return LOGIN_PATHS.some((p) => clean === p || clean.startsWith(`${p}/`));
  }
  return !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
}

// ---------- impersonation (§13.3) ----------

export const IMPERSONATION_MAX_MINUTES = 60;
export const IMPERSONATION_APPROVAL_TTL_MINUTES = 15;

export function clampImpersonationMinutes(raw: unknown): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 5) return 30;
  return Math.min(IMPERSONATION_MAX_MINUTES, n);
}

/** Paths that stay forbidden even in an approved WRITE impersonation. */
const IMPERSONATION_FORBIDDEN = [
  '/platform/',
  '/auth/change-password',
  '/auth/logout-all',
  '/billing/change-plan',
  '/billing/cancel',
  '/billing/activation-requests',
];

export function impersonationAllows(
  mode: string,
  method: string,
  path: string,
): boolean {
  const clean = path.split('?')[0];
  if (IMPERSONATION_FORBIDDEN.some((p) => clean.startsWith(p))) return false;
  if (mode !== 'WRITE') return ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
  // Even with write approval: no destructive bulk operations.
  if (method.toUpperCase() === 'DELETE') return false;
  return true;
}

// ---------- payment gateway / webhooks / dunning (§6.5, §8) ----------

/**
 * Generic HMAC webhook signature check. Accepts the common shapes:
 * `sha256=<hex>`, bare hex, and `t=<unix>,v1=<hex>` (signed payload
 * `<t>.<rawBody>`). The concrete provider, when chosen by the owner,
 * implements its own verifier behind the same interface; this default
 * never accepts anything when no secret is configured.
 */
export function verifyWebhookHmac(input: {
  rawBody: Buffer | string;
  signatureHeader: string | null | undefined;
  secret: string | null | undefined;
  toleranceSec?: number;
  nowMs?: number;
}): boolean {
  const { secret, signatureHeader } = input;
  if (!secret || !signatureHeader) return false;
  const raw = Buffer.isBuffer(input.rawBody) ? input.rawBody : Buffer.from(input.rawBody);
  const header = signatureHeader.trim();
  const eq = (a: string, b: string) =>
    a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

  const tMatch = /(?:^|,)t=(\d+)/.exec(header);
  const v1Match = /(?:^|,)v1=([0-9a-fA-F]+)/.exec(header);
  if (tMatch && v1Match) {
    const tolerance = input.toleranceSec ?? 300;
    const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
    if (Math.abs(nowSec - Number(tMatch[1])) > tolerance) return false;
    const expected = createHmac('sha256', secret)
      .update(`${tMatch[1]}.`)
      .update(raw)
      .digest('hex');
    return eq(expected, v1Match[1].toLowerCase());
  }
  const hex = header.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(hex)) return false;
  const expected = createHmac('sha256', secret).update(raw).digest('hex');
  return eq(expected, hex);
}

/** Normalized internal payment event (provider payloads map onto this). */
export type NormalizedPaymentEvent = {
  eventId: string;
  type:
    | 'payment.succeeded'
    | 'payment.failed'
    | 'refund.succeeded'
    | 'refund.failed'
    | 'dispute.opened'
    | 'dispute.closed'
    | 'subscription.cancelled'
    | 'unknown';
  providerRef?: string | null;
  paymentProviderRef?: string | null;
  orgId?: string | null;
  subscriptionId?: string | null;
  invoiceId?: string | null;
  amountMinor?: number | null;
  currency?: string | null;
  feeMinor?: number | null;
  failureCode?: string | null;
  failureMessage?: string | null;
  disputeStatus?: string | null;
  evidenceDueAt?: string | null;
};

const EVENT_TYPE_MAP: Record<string, NormalizedPaymentEvent['type']> = {
  'payment.succeeded': 'payment.succeeded',
  'payment_intent.succeeded': 'payment.succeeded',
  'charge.succeeded': 'payment.succeeded',
  'invoice.paid': 'payment.succeeded',
  'payment.failed': 'payment.failed',
  'payment_intent.payment_failed': 'payment.failed',
  'charge.failed': 'payment.failed',
  'invoice.payment_failed': 'payment.failed',
  'refund.succeeded': 'refund.succeeded',
  'charge.refunded': 'refund.succeeded',
  'refund.failed': 'refund.failed',
  'dispute.opened': 'dispute.opened',
  'charge.dispute.created': 'dispute.opened',
  'dispute.closed': 'dispute.closed',
  'charge.dispute.closed': 'dispute.closed',
  'subscription.cancelled': 'subscription.cancelled',
  'customer.subscription.deleted': 'subscription.cancelled',
};

/** Best-effort normalization of a provider webhook payload. */
export function normalizePaymentEvent(payload: any): NormalizedPaymentEvent {
  const obj = payload?.data?.object ?? payload?.data ?? payload ?? {};
  const rawType = String(payload?.type ?? payload?.event ?? 'unknown');
  const meta = obj?.metadata ?? payload?.metadata ?? {};
  const intOrNull = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n) : null;
  };
  return {
    eventId: String(payload?.id ?? payload?.eventId ?? ''),
    type: EVENT_TYPE_MAP[rawType] ?? 'unknown',
    providerRef: obj?.id ? String(obj.id) : null,
    paymentProviderRef: obj?.payment_intent
      ? String(obj.payment_intent)
      : obj?.charge
        ? String(obj.charge)
        : obj?.paymentId
          ? String(obj.paymentId)
          : null,
    orgId: meta?.orgId ? String(meta.orgId) : null,
    subscriptionId: meta?.subscriptionId ? String(meta.subscriptionId) : null,
    invoiceId: meta?.invoiceId ? String(meta.invoiceId) : null,
    amountMinor: intOrNull(obj?.amount_received ?? obj?.amount ?? obj?.amountMinor),
    currency: obj?.currency ? String(obj.currency).toUpperCase() : null,
    feeMinor: intOrNull(obj?.fee ?? obj?.feeMinor),
    failureCode: obj?.failure_code ? String(obj.failure_code) : obj?.last_payment_error?.code ?? null,
    failureMessage:
      obj?.failure_message ? String(obj.failure_message) : obj?.last_payment_error?.message ?? null,
    disputeStatus: obj?.status ? String(obj.status) : null,
    evidenceDueAt: obj?.evidence_details?.due_by
      ? new Date(Number(obj.evidence_details.due_by) * 1000).toISOString()
      : null,
  };
}

/** Dunning retry offsets in days after the invoice due date (§6.5). */
export const DUNNING_OFFSET_DAYS = [1, 3, 5, 7] as const;

export function dunningSchedule(dueAt: Date): { attemptNumber: number; scheduledAt: Date }[] {
  return DUNNING_OFFSET_DAYS.map((days, i) => ({
    attemptNumber: i + 1,
    scheduledAt: new Date(dueAt.getTime() + days * 24 * 3600_000),
  }));
}

/** Renewal invoice is due when the current period ends (manual transfer
 * reminders go out before that; see renewalReminderDays). */
export const RENEWAL_REMINDER_DAYS = [7, 3, 1] as const;

export function invoiceTotals(input: {
  subtotalMinor: number;
  discountMinor?: number;
  taxMinor?: number;
  amountPaidMinor?: number;
}): { totalMinor: number; amountDueMinor: number } {
  const totalMinor = Math.max(
    0,
    Math.round(input.subtotalMinor) -
      Math.round(input.discountMinor ?? 0) +
      Math.round(input.taxMinor ?? 0),
  );
  return {
    totalMinor,
    amountDueMinor: Math.max(0, totalMinor - Math.round(input.amountPaidMinor ?? 0)),
  };
}

/** How much of a payment can still be refunded. */
export function refundableMinor(
  paymentAmountMinor: number,
  alreadyRefundedMinor: number,
): number {
  return Math.max(0, paymentAmountMinor - alreadyRefundedMinor);
}
