import { apiRequest } from "./client";
import type { PlatformRoleName } from "../platform-logic";

export type PlatformMe = {
  staffId: string;
  userId: string;
  role: PlatformRoleName;
  email: string;
  name: string | null;
};

export type PlatformOrgSummary = {
  id: string;
  name: string;
  createdAt: string;
  owner: { id: string; email: string; name: string | null } | null;
  membersCount: number;
  filesCount: number;
  storage: { usedBytes: string; limitBytes: string } | null;
};

export type PlatformNote = {
  id: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  author: { id: string; email: string; name: string | null };
};

export type PlatformDashboard = {
  organizationsTotal: number;
  usersTotal: number;
  filesTotal: number;
  storageUsedBytes: string;
  storageLimitBytes: string;
  recentOrganizations: PlatformOrgSummary[];
  largestStorageOrganizations: {
    id: string;
    name: string;
    usedBytes: string;
    limitBytes: string;
  }[];
  partial?: boolean;
  failedSections?: string[];
};

export type PlatformStaffRow = {
  id: string;
  role: PlatformRoleName;
  status: "ACTIVE" | "DISABLED";
  grantedAt: string;
  lastActiveAt: string | null;
  user: { id: string; email: string; name: string | null };
  grantedBy?: { id: string; email: string; name: string | null } | null;
};

export type PlatformAuditRow = {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  orgId: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  ipAddress: string | null;
  createdAt: string;
  actorRole: PlatformRoleName;
  actor: { id: string; email: string; name: string | null };
};

export function getPlatformMe() {
  return apiRequest<PlatformMe>("/platform/me");
}

export function getPlatformDashboard() {
  return apiRequest<PlatformDashboard>("/platform/dashboard");
}

export function listPlatformOrganizations(params: {
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  const q = new URLSearchParams();
  if (params.search) q.set("search", params.search);
  if (params.page) q.set("page", String(params.page));
  if (params.pageSize) q.set("pageSize", String(params.pageSize));
  const suffix = q.toString() ? `?${q.toString()}` : "";
  return apiRequest<{
    items: PlatformOrgSummary[];
    total: number;
    page: number;
    pageSize: number;
  }>(`/platform/organizations${suffix}`);
}

export function getPlatformOrganization(id: string) {
  return apiRequest<PlatformOrgSummary & { notes: PlatformNote[] }>(
    `/platform/organizations/${encodeURIComponent(id)}`,
  );
}

export function createPlatformNote(
  orgId: string,
  input: { body: string; pinned?: boolean },
) {
  return apiRequest<PlatformNote>(
    `/platform/organizations/${encodeURIComponent(orgId)}/notes`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function listPlatformStaff() {
  return apiRequest<{ items: PlatformStaffRow[] }>("/platform/staff");
}

export function grantPlatformStaff(input: {
  email: string;
  role: PlatformRoleName;
  reason: string;
}) {
  return apiRequest<PlatformStaffRow>("/platform/staff", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updatePlatformStaff(
  id: string,
  input: { role?: PlatformRoleName; status?: string; reason: string },
) {
  return apiRequest<PlatformStaffRow>(
    `/platform/staff/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export function listPlatformAudit(params: { page?: number; pageSize?: number }) {
  const q = new URLSearchParams();
  if (params.page) q.set("page", String(params.page));
  if (params.pageSize) q.set("pageSize", String(params.pageSize));
  const suffix = q.toString() ? `?${q.toString()}` : "";
  return apiRequest<{
    items: PlatformAuditRow[];
    total: number;
    page: number;
    pageSize: number;
    scope: "all" | "own";
  }>(`/platform/audit${suffix}`);
}

export type SupportTicket = {
  id: string; number: number; orgId: string; subject: string;
  category: string; priority: string; status: string; escalation: string;
  firstResponseDueAt: string; resolutionDueAt: string; firstRespondedAt: string | null;
  satisfactionRating: number | null; createdAt: string; updatedAt: string;
  sla: { firstResponseBreached: boolean; resolutionBreached: boolean };
  organization?: { id: string; name: string };
  requester?: { id: string; email: string; name: string | null };
  assignee?: { id: string; user: { id: string; email: string; name: string | null } } | null;
  messages?: { id: string; authorType: string; internal: boolean; body: string; createdAt: string }[];
  attachments?: { id: string; fileName: string; mimeType: string; sizeBytes: number }[];
};
export type SupportAttachmentInput = { fileName: string; mimeType: string; contentBase64: string };
const qs = (p: Record<string, string | number | undefined>) => { const q = new URLSearchParams(); for (const [k,v] of Object.entries(p)) if (v !== undefined && v !== "") q.set(k,String(v)); const s=q.toString(); return s?`?${s}`:""; };
export const listCustomerTickets = (p:any={}) => apiRequest<{items:SupportTicket[];total:number}>(`/support/tickets${qs(p)}`);
export const createCustomerTicket = (input:any) => apiRequest<SupportTicket>("/support/tickets",{method:"POST",body:JSON.stringify(input)});
export const getCustomerTicket = (id:string) => apiRequest<SupportTicket>(`/support/tickets/${encodeURIComponent(id)}`);
export const replyCustomerTicket = (id:string,input:any) => apiRequest<SupportTicket>(`/support/tickets/${encodeURIComponent(id)}/replies`,{method:"POST",body:JSON.stringify(input)});
export const closeCustomerTicket = (id:string) => apiRequest<SupportTicket>(`/support/tickets/${encodeURIComponent(id)}/close`,{method:"POST",body:"{}"});
export const reopenCustomerTicket = (id:string) => apiRequest<SupportTicket>(`/support/tickets/${encodeURIComponent(id)}/reopen`,{method:"POST",body:"{}"});
export const rateCustomerTicket = (id:string,rating:number,comment?:string) => apiRequest<SupportTicket>(`/support/tickets/${encodeURIComponent(id)}/rating`,{method:"POST",body:JSON.stringify({rating,comment})});
export const listPlatformTickets = (p:any={}) => apiRequest<{items:SupportTicket[];total:number;stats:{open:number;unassigned:number;resolutionBreached:number}}>(`/platform/support/tickets${qs(p)}`);
export const getPlatformTicket = (id:string) => apiRequest<SupportTicket>(`/platform/support/tickets/${encodeURIComponent(id)}`);
export const updatePlatformTicket = (id:string,input:any) => apiRequest<SupportTicket>(`/platform/support/tickets/${encodeURIComponent(id)}`,{method:"PATCH",body:JSON.stringify(input)});
export const replyPlatformTicket = (id:string,input:any) => apiRequest<SupportTicket>(`/platform/support/tickets/${encodeURIComponent(id)}/replies`,{method:"POST",body:JSON.stringify(input)});
export const notePlatformTicket = (id:string,body:string) => apiRequest<SupportTicket>(`/platform/support/tickets/${encodeURIComponent(id)}/notes`,{method:"POST",body:JSON.stringify({body})});
export type CannedResponse = { id:string; titleAr:string; titleEn:string; bodyAr:string; bodyEn:string; active:boolean };
export const listCanned = () => apiRequest<{items:CannedResponse[]}>("/platform/support/canned");
export const createCanned = (input:any) => apiRequest<CannedResponse>("/platform/support/canned",{method:"POST",body:JSON.stringify(input)});
export type SupportAccount = PlatformStaffRow & { invited?: boolean; inviteDelivered?: boolean; _count?: { assignedSupportTickets: number } };
export const listSupportAccounts = () => apiRequest<{items:SupportAccount[]}>("/platform/support/accounts");
export const createSupportAccount = (input:any) => apiRequest<SupportAccount>("/platform/support/accounts",{method:"POST",body:JSON.stringify(input)});
export const updateSupportAccount = (id:string,input:any) => apiRequest<SupportAccount>(`/platform/support/accounts/${encodeURIComponent(id)}`,{method:"PATCH",body:JSON.stringify(input)});

/* ------------------------------------------------------------------ *
 * Platform operations console — REST contract (backend: /platform/operations/*)
 *
 * All endpoints require an active platform-staff session; the backend
 * guard enforces role scope (owner/admin operate, billing for money,
 * support may request impersonation, read-only never writes) and audits
 * every write. Responses are normalized tolerantly (see
 * lib/platform-operations-logic.ts): { items } or bare arrays, alternate
 * field names and string numbers are accepted; missing data renders as
 * an honest empty state, never invented values.
 *
 *  GET    /platform/operations/usage
 *         -> { totals:{organizations,users,files,storageUsedBytes,storageLimitBytes},
 *              perOrganization:[{id,name,users,files,storageUsedBytes,storageLimitBytes}],
 *              series:[{label|date,value|storageUsedBytes}],
 *              alerts:[{id,severity,kind,message,orgName,createdAt,acknowledged}] }
 *  POST   /platform/operations/alerts/:id/acknowledge        { reason? }
 *  GET    /platform/operations/impersonation
 *         -> { active: Request|null, requests:[Request] }
 *            Request={id,status:PENDING|APPROVED|ACTIVE|REJECTED|REVOKED|EXPIRED,
 *                     orgName,targetEmail,requestedByEmail,reason,createdAt,expiresAt}
 *  POST   /platform/operations/impersonation/requests        { orgId, targetUserId?, reason, durationMinutes }
 *  POST   /platform/operations/impersonation/requests/:id/approve|reject|revoke { reason? }
 *  POST   /platform/operations/impersonation/active/end      { reason? }
 *  GET    /platform/operations/security
 *         -> { mfa:{enrolled,required,enrolledAt}, currentIp,
 *              ipAllowlist:[{id,cidr,label,createdAt}] }
 *  POST   /platform/operations/security/mfa/enroll  -> { secret, otpauthUrl }
 *  POST   /platform/operations/security/mfa/verify           { code }
 *  POST   /platform/operations/security/mfa/disable          { code }
 *  POST   /platform/operations/security/ip-allowlist         { cidr, label? }
 *  DELETE /platform/operations/security/ip-allowlist/:id
 *  GET    /platform/operations/feature-flags -> { items:[{id,key,enabled,description,rolloutPercent}] }
 *  POST   /platform/operations/feature-flags                 { key, description?, enabled?, rolloutPercent? }
 *  PATCH  /platform/operations/feature-flags/:id             { enabled?, rolloutPercent?, description? }
 *  GET    /platform/operations/announcements -> { items:[{id,titleAr,titleEn,bodyAr,bodyEn,severity,active,startsAt,endsAt}] }
 *  POST   /platform/operations/announcements                 { titleAr,titleEn,bodyAr,bodyEn,severity?,startsAt?,endsAt? }
 *  PATCH  /platform/operations/announcements/:id             { active?, ...fields }
 *  DELETE /platform/operations/announcements/:id
 *  GET    /platform/operations/health
 *         -> { status, checks:[{name,status,detail,latencyMs}],
 *              backup:{status,lastBackupAt,nextBackupAt,retentionDays},
 *              maintenance:{enabled,messageAr,messageEn,startsAt,endsAt} }
 *  PATCH  /platform/operations/maintenance                   { enabled, messageAr?, messageEn?, startsAt?, endsAt? }
 *  GET    /platform/operations/gateway
 *         -> { configured:boolean, provider, mode, status,
 *              refunds:[MoneyRow], disputes:[MoneyRow] }
 *            configured=false (or absent) means disabled-until-configured:
 *            the UI disables every gateway write.
 *  POST   /platform/operations/gateway/refunds               { paymentId, amountCents, reason }
 *  POST   /platform/operations/gateway/disputes/:id/respond  { note }
 *  GET    /platform/operations/billing-summary
 *         -> { totals:{outstandingCents,overdueCount,currency},
 *              dunning:[MoneyRow], invoices:[MoneyRow], creditNotes:[MoneyRow] }
 *            MoneyRow={id,status,amountCents,currency,orgName,reference,reason,createdAt,dueAt,attempts}
 *  POST   /platform/operations/billing-summary/dunning/:id/retry
 *  POST   /platform/operations/billing-summary/credit-notes  { orgId, amountCents, reason }
 * ------------------------------------------------------------------ */
import {
  normalizeAnnouncements,
  normalizeBillingSummary,
  normalizeFeatureFlags,
  normalizeGateway,
  normalizeHealth,
  normalizeImpersonation,
  normalizeSecurity,
  normalizeUsage,
  type OpsAnnouncement,
  type OpsBillingSummary,
  type OpsFeatureFlag,
  type OpsGateway,
  type OpsHealth,
  type OpsImpersonation,
  type OpsSecurity,
  type OpsUsage,
} from "../platform-operations-logic";

export type {
  OpsAnnouncement,
  OpsBillingSummary,
  OpsFeatureFlag,
  OpsGateway,
  OpsHealth,
  OpsImpersonation,
  OpsSecurity,
  OpsUsage,
};

const opsPost = (path: string, input: unknown = {}) =>
  apiRequest<unknown>(path, { method: "POST", body: JSON.stringify(input) });
const opsPatch = (path: string, input: unknown) =>
  apiRequest<unknown>(path, { method: "PATCH", body: JSON.stringify(input) });

export const getOpsUsage = (): Promise<OpsUsage> =>
  apiRequest<unknown>("/platform/operations/usage").then(normalizeUsage);
export const acknowledgeOpsAlert = (id: string, reason?: string) =>
  opsPost(`/platform/operations/alerts/${encodeURIComponent(id)}/acknowledge`, { reason });

export const getOpsImpersonation = (): Promise<OpsImpersonation> =>
  apiRequest<unknown>("/platform/operations/impersonation").then(normalizeImpersonation);
export const requestOpsImpersonation = (input: {
  orgId: string;
  targetUserId?: string;
  reason: string;
  durationMinutes: number;
}) => opsPost("/platform/operations/impersonation/requests", input);
export const decideOpsImpersonation = (
  id: string,
  decision: "approve" | "reject" | "revoke",
  reason?: string,
) =>
  opsPost(
    `/platform/operations/impersonation/requests/${encodeURIComponent(id)}/${decision}`,
    { reason },
  );
export const endOpsImpersonation = (reason?: string) =>
  opsPost("/platform/operations/impersonation/active/end", { reason });

export const getOpsSecurity = (): Promise<OpsSecurity> =>
  apiRequest<unknown>("/platform/operations/security").then(normalizeSecurity);
export const enrollOpsMfa = () =>
  opsPost("/platform/operations/security/mfa/enroll") as Promise<{
    secret?: string;
    otpauthUrl?: string;
  }>;
export const verifyOpsMfa = (code: string) =>
  opsPost("/platform/operations/security/mfa/verify", { code });
export const disableOpsMfa = (code: string) =>
  opsPost("/platform/operations/security/mfa/disable", { code });
export const addOpsIpRule = (input: { cidr: string; label?: string }) =>
  opsPost("/platform/operations/security/ip-allowlist", input);
export const removeOpsIpRule = (id: string) =>
  apiRequest<unknown>(`/platform/operations/security/ip-allowlist/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });

export const listOpsFeatureFlags = (): Promise<OpsFeatureFlag[]> =>
  apiRequest<unknown>("/platform/operations/feature-flags").then(normalizeFeatureFlags);
export const createOpsFeatureFlag = (input: {
  key: string;
  description?: string;
  enabled?: boolean;
  rolloutPercent?: number;
}) => opsPost("/platform/operations/feature-flags", input);
export const updateOpsFeatureFlag = (
  id: string,
  input: { enabled?: boolean; rolloutPercent?: number; description?: string },
) => opsPatch(`/platform/operations/feature-flags/${encodeURIComponent(id)}`, input);

export const listOpsAnnouncements = (): Promise<OpsAnnouncement[]> =>
  apiRequest<unknown>("/platform/operations/announcements").then(normalizeAnnouncements);
export const createOpsAnnouncement = (input: {
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  severity?: string;
  startsAt?: string;
  endsAt?: string;
}) => opsPost("/platform/operations/announcements", input);
export const updateOpsAnnouncement = (id: string, input: { active?: boolean }) =>
  opsPatch(`/platform/operations/announcements/${encodeURIComponent(id)}`, input);
export const deleteOpsAnnouncement = (id: string) =>
  apiRequest<unknown>(`/platform/operations/announcements/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });

export const getOpsHealth = (): Promise<OpsHealth> =>
  apiRequest<unknown>("/platform/operations/health").then(normalizeHealth);
export const setOpsMaintenance = (input: {
  enabled: boolean;
  messageAr?: string;
  messageEn?: string;
  startsAt?: string;
  endsAt?: string;
}) => opsPatch("/platform/operations/maintenance", input);

export const getOpsGateway = (): Promise<OpsGateway> =>
  apiRequest<unknown>("/platform/operations/gateway").then(normalizeGateway);
export const createOpsRefund = (input: {
  paymentId: string;
  amountCents: number;
  reason: string;
}) => opsPost("/platform/operations/gateway/refunds", input);
export const respondOpsDispute = (id: string, note: string) =>
  opsPost(`/platform/operations/gateway/disputes/${encodeURIComponent(id)}/respond`, { note });

export const getOpsBillingSummary = (): Promise<OpsBillingSummary> =>
  apiRequest<unknown>("/platform/operations/billing-summary").then(normalizeBillingSummary);
export const retryOpsDunning = (id: string) =>
  opsPost(`/platform/operations/billing-summary/dunning/${encodeURIComponent(id)}/retry`);
export const createOpsCreditNote = (input: {
  orgId: string;
  amountCents: number;
  reason: string;
}) => opsPost("/platform/operations/billing-summary/credit-notes", input);
