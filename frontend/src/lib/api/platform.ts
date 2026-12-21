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
