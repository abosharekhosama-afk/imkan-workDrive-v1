/**
 * Pure, tolerant normalizers for the platform operations console.
 *
 * The backend contract lives under /platform/operations/* (documented in
 * lib/api/platform.ts). These helpers accept the documented shape plus the
 * common variants a parallel backend may reasonably return (bare arrays vs
 * { items }, alternate field names, numbers as strings) and always produce
 * a complete typed value — never invented data: unknown fields become
 * null / empty so the UI can render an honest empty state.
 */

export type OpsUsageOrg = {
  id: string;
  name: string;
  users: number | null;
  files: number | null;
  storageUsedBytes: string | null;
  storageLimitBytes: string | null;
};
export type OpsUsagePoint = { label: string; value: number };
export type OpsAlert = {
  id: string;
  severity: string;
  kind: string;
  message: string;
  orgName: string | null;
  createdAt: string | null;
  acknowledged: boolean;
};
export type OpsUsage = {
  organizations: number | null;
  users: number | null;
  files: number | null;
  storageUsedBytes: string | null;
  storageLimitBytes: string | null;
  perOrganization: OpsUsageOrg[];
  series: OpsUsagePoint[];
  alerts: OpsAlert[];
};

export type OpsImpersonationRequest = {
  id: string;
  status: string;
  orgName: string | null;
  targetEmail: string | null;
  requestedByEmail: string | null;
  reason: string | null;
  createdAt: string | null;
  expiresAt: string | null;
};
export type OpsImpersonation = {
  active: OpsImpersonationRequest | null;
  requests: OpsImpersonationRequest[];
};

export type OpsIpRule = { id: string; cidr: string; label: string | null; createdAt: string | null };
export type OpsSecurity = {
  mfaEnrolled: boolean;
  mfaRequired: boolean;
  mfaEnrolledAt: string | null;
  currentIp: string | null;
  ipAllowlist: OpsIpRule[];
};

export type OpsFeatureFlag = {
  id: string;
  key: string;
  enabled: boolean;
  description: string | null;
  rolloutPercent: number | null;
};

export type OpsAnnouncement = {
  id: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  severity: string;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
};

export type OpsHealthCheck = { name: string; status: string; detail: string | null; latencyMs: number | null };
export type OpsHealth = {
  status: string;
  checks: OpsHealthCheck[];
  backup: { status: string | null; lastBackupAt: string | null; nextBackupAt: string | null; retentionDays: number | null };
  maintenance: { enabled: boolean; messageAr: string | null; messageEn: string | null; startsAt: string | null; endsAt: string | null };
};

export type OpsMoneyRow = {
  id: string;
  status: string;
  amountCents: number | null;
  currency: string;
  orgName: string | null;
  reference: string | null;
  reason: string | null;
  createdAt: string | null;
  dueAt: string | null;
  attempts: number | null;
};
export type OpsGateway = {
  configured: boolean;
  provider: string | null;
  mode: string | null;
  status: string | null;
  refunds: OpsMoneyRow[];
  disputes: OpsMoneyRow[];
};
export type OpsBillingSummary = {
  dunning: OpsMoneyRow[];
  invoices: OpsMoneyRow[];
  creditNotes: OpsMoneyRow[];
  outstandingCents: number | null;
  overdueCount: number | null;
  currency: string;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => {
  if (Array.isArray(v)) return v;
  const o = obj(v);
  for (const k of ["items", "data", "rows", "results"]) if (Array.isArray(o[k])) return o[k] as unknown[];
  return [];
};
const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : null;
const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
};
const bool = (v: unknown): boolean => v === true || v === "true" || v === 1;
const pick = (o: Obj, ...keys: string[]): unknown => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};
const idOf = (o: Obj, fallback: string): string => str(pick(o, "id", "uuid")) ?? fallback;

function moneyRow(raw: unknown, i: number): OpsMoneyRow {
  const o = obj(raw);
  const org = obj(o.organization ?? o.org);
  return {
    id: idOf(o, `row-${i}`),
    status: str(pick(o, "status", "state")) ?? "UNKNOWN",
    amountCents: num(pick(o, "amountCents", "amount_cents", "totalCents", "amount")),
    currency: str(o.currency) ?? "USD",
    orgName: str(pick(o, "orgName", "organizationName")) ?? str(org.name),
    reference: str(pick(o, "reference", "number", "invoiceNumber", "paymentId", "providerId")),
    reason: str(pick(o, "reason", "note", "description")),
    createdAt: str(pick(o, "createdAt", "created_at")),
    dueAt: str(pick(o, "dueAt", "nextAttemptAt", "dueDate")),
    attempts: num(pick(o, "attempts", "attemptCount", "retries")),
  };
}
const moneyRows = (v: unknown): OpsMoneyRow[] => arr(v).map(moneyRow);

export function normalizeUsage(raw: unknown): OpsUsage {
  const o = obj(raw);
  const totals = obj(pick(o, "totals", "total", "summary") ?? o);
  const perOrganization = arr(pick(o, "perOrganization", "organizations", "byOrganization")).map((r, i) => {
    const x = obj(r);
    const storage = obj(x.storage);
    return {
      id: idOf(x, `org-${i}`),
      name: str(pick(x, "name", "orgName", "organizationName")) ?? "—",
      users: num(pick(x, "users", "usersCount", "membersCount", "members")),
      files: num(pick(x, "files", "filesCount")),
      storageUsedBytes: str(pick(x, "storageUsedBytes", "usedBytes") ?? storage.usedBytes),
      storageLimitBytes: str(pick(x, "storageLimitBytes", "limitBytes") ?? storage.limitBytes),
    };
  });
  const series = arr(pick(o, "series", "history", "daily", "trend"))
    .map((r) => {
      const x = obj(r);
      const value = num(pick(x, "value", "storageUsedBytes", "usedBytes", "files", "users", "count"));
      const label = str(pick(x, "label", "date", "day", "at"));
      return value === null || !label ? null : { label, value };
    })
    .filter((p): p is OpsUsagePoint => p !== null);
  const alerts = arr(pick(o, "alerts", "abuseAlerts", "warnings")).map((r, i) => {
    const x = obj(r);
    const org = obj(x.organization ?? x.org);
    return {
      id: idOf(x, `alert-${i}`),
      severity: str(pick(x, "severity", "level")) ?? "INFO",
      kind: str(pick(x, "kind", "type", "code")) ?? "alert",
      message: str(pick(x, "message", "detail", "description", "title")) ?? "",
      orgName: str(pick(x, "orgName", "organizationName")) ?? str(org.name),
      createdAt: str(pick(x, "createdAt", "at")),
      acknowledged: bool(pick(x, "acknowledged", "acknowledgedAt", "resolvedAt")),
    };
  });
  return {
    organizations: num(pick(totals, "organizations", "organizationsTotal", "orgs")),
    users: num(pick(totals, "users", "usersTotal")),
    files: num(pick(totals, "files", "filesTotal")),
    storageUsedBytes: str(pick(totals, "storageUsedBytes", "usedBytes")),
    storageLimitBytes: str(pick(totals, "storageLimitBytes", "limitBytes")),
    perOrganization,
    series,
    alerts,
  };
}

function impersonationRow(raw: unknown, i: number): OpsImpersonationRequest {
  const o = obj(raw);
  const org = obj(o.organization ?? o.org);
  const target = obj(o.targetUser ?? o.target);
  const requester = obj(o.requestedBy ?? o.requester ?? o.actor);
  return {
    id: idOf(o, `imp-${i}`),
    status: str(pick(o, "status", "state")) ?? "PENDING",
    orgName: str(pick(o, "orgName", "organizationName", "orgId")) ?? str(org.name),
    targetEmail: str(pick(o, "targetEmail", "targetUserEmail")) ?? str(target.email),
    requestedByEmail: str(pick(o, "requestedByEmail")) ?? str(requester.email),
    reason: str(o.reason),
    createdAt: str(pick(o, "createdAt", "requestedAt")),
    expiresAt: str(pick(o, "expiresAt", "endsAt")),
  };
}

export function normalizeImpersonation(raw: unknown): OpsImpersonation {
  const o = obj(raw);
  const requests = arr(pick(o, "requests", "items") ?? (Array.isArray(raw) ? raw : [])).map(impersonationRow);
  const activeRaw = pick(o, "active", "activeSession", "current");
  const active =
    activeRaw && typeof activeRaw === "object"
      ? impersonationRow(activeRaw, 0)
      : (requests.find((r) => ["ACTIVE", "APPROVED"].includes(r.status.toUpperCase())) ?? null);
  return { active, requests };
}

export function normalizeSecurity(raw: unknown): OpsSecurity {
  const o = obj(raw);
  const mfa = obj(pick(o, "mfa", "totp") ?? o);
  return {
    mfaEnrolled: bool(pick(mfa, "enrolled", "mfaEnrolled", "totpEnrolled", "enabled")),
    mfaRequired: bool(pick(mfa, "required", "mfaRequired")),
    mfaEnrolledAt: str(pick(mfa, "enrolledAt", "mfaEnrolledAt")),
    currentIp: str(pick(o, "currentIp", "yourIp", "ip")),
    ipAllowlist: arr(pick(o, "ipAllowlist", "allowlist", "ipRules")).map((r, i) => {
      const x = obj(r);
      return {
        id: idOf(x, `ip-${i}`),
        cidr: str(pick(x, "cidr", "ip", "range", "address")) ?? "—",
        label: str(pick(x, "label", "name", "note")),
        createdAt: str(x.createdAt),
      };
    }),
  };
}

export function normalizeFeatureFlags(raw: unknown): OpsFeatureFlag[] {
  return arr(pick(obj(raw), "flags", "featureFlags") ?? raw).map((r, i) => {
    const o = obj(r);
    return {
      id: idOf(o, str(o.key) ?? `flag-${i}`),
      key: str(pick(o, "key", "name")) ?? `flag-${i}`,
      enabled: bool(pick(o, "enabled", "on", "active")),
      description: str(pick(o, "description", "label")),
      rolloutPercent: num(pick(o, "rolloutPercent", "rollout", "percentage")),
    };
  });
}

export function normalizeAnnouncements(raw: unknown): OpsAnnouncement[] {
  return arr(pick(obj(raw), "announcements") ?? raw).map((r, i) => {
    const o = obj(r);
    return {
      id: idOf(o, `ann-${i}`),
      titleAr: str(pick(o, "titleAr", "title_ar")) ?? str(o.title) ?? "",
      titleEn: str(pick(o, "titleEn", "title_en")) ?? str(o.title) ?? "",
      bodyAr: str(pick(o, "bodyAr", "body_ar")) ?? str(o.body) ?? "",
      bodyEn: str(pick(o, "bodyEn", "body_en")) ?? str(o.body) ?? "",
      severity: str(pick(o, "severity", "level", "kind")) ?? "INFO",
      active: o.active === undefined ? true : bool(o.active),
      startsAt: str(pick(o, "startsAt", "startAt")),
      endsAt: str(pick(o, "endsAt", "endAt")),
    };
  });
}

export function normalizeHealth(raw: unknown): OpsHealth {
  const o = obj(raw);
  const backup = obj(o.backup);
  const maintenance = obj(o.maintenance);
  const checksRaw = pick(o, "checks", "services", "components");
  const checks: OpsHealthCheck[] = Array.isArray(checksRaw)
    ? checksRaw.map((r) => {
        const x = obj(r);
        return {
          name: str(pick(x, "name", "service", "component")) ?? "—",
          status: str(pick(x, "status", "state")) ?? "UNKNOWN",
          detail: str(pick(x, "detail", "message")),
          latencyMs: num(pick(x, "latencyMs", "latency")),
        };
      })
    : Object.entries(obj(checksRaw)).map(([name, v]) => ({
        name,
        status: typeof v === "string" ? v : (str(obj(v).status) ?? "UNKNOWN"),
        detail: str(obj(v).detail),
        latencyMs: num(obj(v).latencyMs),
      }));
  return {
    status: str(pick(o, "status", "overall")) ?? "UNKNOWN",
    checks,
    backup: {
      status: str(pick(backup, "status", "state")),
      lastBackupAt: str(pick(backup, "lastBackupAt", "lastAt", "completedAt")),
      nextBackupAt: str(pick(backup, "nextBackupAt", "nextAt")),
      retentionDays: num(pick(backup, "retentionDays", "retention")),
    },
    maintenance: {
      enabled: bool(pick(maintenance, "enabled", "active", "on")),
      messageAr: str(pick(maintenance, "messageAr", "message_ar")),
      messageEn: str(pick(maintenance, "messageEn", "message_en")) ?? str(maintenance.message),
      startsAt: str(maintenance.startsAt),
      endsAt: str(maintenance.endsAt),
    },
  };
}

export function normalizeGateway(raw: unknown): OpsGateway {
  const o = obj(raw);
  const provider = str(pick(o, "provider", "gateway", "name"));
  return {
    // Honest default: no explicit configured=true (or named provider) means
    // the gateway is treated as disabled until configured.
    configured: o.configured === undefined ? Boolean(provider) : bool(o.configured),
    provider,
    mode: str(pick(o, "mode", "environment")),
    status: str(pick(o, "status", "state")),
    refunds: moneyRows(o.refunds),
    disputes: moneyRows(o.disputes),
  };
}

export function normalizeBillingSummary(raw: unknown): OpsBillingSummary {
  const o = obj(raw);
  const totals = obj(pick(o, "totals", "summary") ?? o);
  const dunningRaw = pick(o, "dunning", "dunningItems", "failedPayments");
  return {
    dunning: moneyRows(Array.isArray(dunningRaw) || obj(dunningRaw).items ? dunningRaw : pick(obj(dunningRaw), "items")),
    invoices: moneyRows(pick(o, "invoices", "recentInvoices")),
    creditNotes: moneyRows(pick(o, "creditNotes", "credits")),
    outstandingCents: num(pick(totals, "outstandingCents", "outstanding", "amountDueCents")),
    overdueCount: num(pick(totals, "overdueCount", "overdue", "pastDueCount")),
    currency: str(pick(totals, "currency") ?? o.currency) ?? "USD",
  };
}

/** Bar heights (0..100) for a CSS chart; all-zero input yields flat 2% bars. */
export function chartPercents(points: OpsUsagePoint[]): number[] {
  const max = Math.max(0, ...points.map((p) => p.value));
  if (max <= 0) return points.map(() => 2);
  return points.map((p) => Math.max(2, Math.round((p.value / max) * 100)));
}

/** UI write hints only — the backend guard is the real boundary. */
export function canOperatePlatform(role: string | undefined): boolean {
  return role === "PLATFORM_OWNER" || role === "PLATFORM_ADMIN";
}
export function canOperateBilling(role: string | undefined): boolean {
  return canOperatePlatform(role) || role === "BILLING";
}
export function canRequestImpersonation(role: string | undefined): boolean {
  return canOperatePlatform(role) || role === "SUPPORT";
}
