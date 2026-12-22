import { apiRequest, getApiBaseUrl } from "./client";

export type PlanView = {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string | null;
  descriptionEn: string | null;
  status: string;
  visibility: string;
  sortOrder: number;
  trialDays: number;
  minSeats: number;
  isDefaultFree: boolean;
  price: { id: string; currency: string; interval: string; amountMinor: number } | null;
  priceHistory?: { id: string; amountMinor: number; effectiveFrom: string; effectiveTo: string | null }[];
  storageBytes: string | null;
  storageGb: number | null;
  seatsEntitlement: number | null;
  extraStorageGbPriceMinor: number | null;
  guestsSeatFree: boolean;
};

export type Pricing = {
  currency: string;
  trialDays: number;
  trialRequiresCard: boolean;
  graceDays: number;
  retentionDays: number;
  guestsSeatFree: boolean;
  extraStorageGbPriceMinor: number;
  annualDiscountConfigured: boolean;
  taxConfigured: boolean;
  plans: PlanView[];
};

export type ActivationRequest = {
  id: string;
  number: number;
  orgId: string;
  plan: { code: string | null; nameAr: string | null; nameEn: string | null };
  kind: string;
  seats: number;
  extraStorageGb: number;
  amountMinor: number;
  currency: string;
  transferReference: string | null;
  senderName: string | null;
  senderBank: string | null;
  transferDate: string | null;
  status: string;
  reviewNote: string | null;
  receipts: { id: string; fileName: string; mimeType: string; sizeBytes: number; sha256: string; signedPath?: string }[];
  messages: { id: string; authorType: string; body: string; internal?: boolean; createdAt: string }[];
  organization?: { id: string; name: string; owner?: { email: string; name: string | null } | null };
  fraud?: {
    duplicateReceiptCount: number;
    receiptAlreadyPaid: boolean;
    transferReferenceAlreadyPaid: boolean;
    blocked: boolean;
  };
  createdAt: string;
};

export type OrgBilling = {
  organization: { id: string; name: string };
  canWrite: boolean;
  grandfathered: boolean;
  subscription: {
    id: string;
    status: string;
    plan: { code: string; nameAr: string; nameEn: string } | null;
    amountMinor: number;
    seats: number;
    extraStorageGb: number;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    graceEndsAt: string | null;
    cancelAtPeriodEnd: boolean;
    scheduledPlanId: string | null;
  } | null;
  limits: {
    storageBytes: string | null;
    seats: number | null;
    extraStorageGb: number;
    allowsWrite: boolean;
    source: string;
    status: string | null;
  };
  usage: {
    storageUsedBytes: string;
    seatsUsed: number;
    activeMembers: number;
    pendingInvitations: number;
    guestsSeatFree: boolean;
  };
  overrides: { id: string; key: string; value: string | null; reason: string; expiresAt: string | null }[];
  plans: PlanView[];
  manualActivation: {
    configured: boolean;
    bankTransfer: {
      bankName: string | null;
      accountName: string | null;
      accountNumber: string | null;
      iban: string | null;
      swift: string | null;
      instructionsAr: string | null;
      instructionsEn: string | null;
    } | null;
    pendingReason?: string;
  };
  activationRequests: ActivationRequest[];
  invoices: {
    id: string;
    displayNumber: string;
    status: string;
    totalMinor: number;
    taxMinor: number;
    descriptionAr: string | null;
    descriptionEn: string | null;
    paidAt: string | null;
  }[];
  limitRaiseRequests: {
    id: string;
    key: string;
    requestedValue: string;
    status: string;
    reason: string;
    reviewNote: string | null;
  }[];
};

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Public pricing: no auth, same plan data the platform admin edits. */
export async function getPublicPricing(): Promise<Pricing> {
  const response = await fetch(`${getApiBaseUrl()}/pricing`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Pricing request failed (${response.status})`);
  return (await response.json()) as Pricing;
}

export const getOrgBilling = () => apiRequest<OrgBilling>("/billing");
export const startTrial = (body: unknown) => apiRequest<OrgBilling>("/billing/trial", json(body));
export const changePlan = (body: unknown) =>
  apiRequest<{ action: string; amountMinor?: number; billing?: OrgBilling }>("/billing/change-plan", json(body));
export const cancelSubscription = (body: unknown) => apiRequest<OrgBilling>("/billing/cancel", json(body));
export const createActivation = (body: unknown) =>
  apiRequest<{ request: ActivationRequest; bankConfigured: boolean }>("/billing/activation-requests", json(body));
export const addActivationReceipt = (id: string, body: unknown) =>
  apiRequest<ActivationRequest>(`/billing/activation-requests/${id}/receipts`, json(body));
export const activationMessage = (id: string, body: unknown) =>
  apiRequest<ActivationRequest>(`/billing/activation-requests/${id}/messages`, json(body));
export const requestLimitRaise = (body: unknown) => apiRequest("/billing/limit-raise-requests", json(body));

// Platform billing
export const platformPlans = () => apiRequest<{ items: PlanView[] }>("/platform/billing/plans");
export const updatePlanPrice = (id: string, body: unknown) =>
  apiRequest(`/platform/billing/plans/${id}/price`, json(body));
export const platformSubscriptions = (status = "") =>
  apiRequest<{ items: any[]; total: number }>(
    `/platform/billing/subscriptions${status ? `?status=${encodeURIComponent(status)}` : ""}`,
  );
export const assignSubscription = (body: unknown) =>
  apiRequest("/platform/billing/subscriptions/assign", json(body));
export const transitionSubscription = (id: string, body: unknown) =>
  apiRequest(`/platform/billing/subscriptions/${id}/transition`, json(body));
export const platformOverrides = () => apiRequest<{ items: any[] }>("/platform/billing/overrides");
export type OrgStorageQuota = { orgId: string; planCode: string | null; planBytes: string | null; overrideBytes: string | null; overrideExpiresAt: string | null; overrideReason: string | null; effectiveBytes: string | null; usedBytes: string; source: string; loweringDeletesData: boolean };
export const platformOrgLimits = (orgId: string) => apiRequest<OrgStorageQuota>(`/platform/billing/org-limits/${orgId}`);
export const setOverride = (body: unknown) => apiRequest("/platform/billing/overrides", json(body));
export const revokeOverride = (id: string, body: unknown) =>
  apiRequest(`/platform/billing/overrides/${id}/revoke`, json(body));
export const platformLimitRaise = () =>
  apiRequest<{ items: any[]; total: number }>("/platform/billing/limit-raise-requests");
export const reviewLimitRaise = (id: string, body: unknown) =>
  apiRequest(`/platform/billing/limit-raise-requests/${id}/review`, json(body));
export const platformActivations = (status = "") =>
  apiRequest<{ items: ActivationRequest[]; total: number }>(
    `/platform/billing/activation-requests${status ? `?status=${encodeURIComponent(status)}` : ""}`,
  );
export const platformActivation = (id: string) =>
  apiRequest<ActivationRequest & { fraud: NonNullable<ActivationRequest["fraud"]> }>(
    `/platform/billing/activation-requests/${id}`,
  );
export const reviewActivation = (id: string, body: unknown) =>
  apiRequest(`/platform/billing/activation-requests/${id}/review`, json(body));
export const platformInvoices = () => apiRequest<{ items: any[]; total: number }>("/platform/billing/invoices");
export const billingSettings = () => apiRequest<any>("/platform/billing/settings");
export const updateBillingSettings = (body: unknown) =>
  apiRequest("/platform/billing/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const usd = (minor: number) => `$${(minor / 100).toFixed(2)}`;
export const storageGbLabel = (gbValue: number) =>
  gbValue >= 1024
    ? `${(gbValue / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} TB`
    : `${gbValue.toLocaleString(undefined, { maximumFractionDigits: 1 })} GB`;
export const gb = (bytes: string | null) =>
  bytes === null ? "∞" : storageGbLabel(Number(BigInt(bytes)) / 1024 ** 3);

export async function fileToReceipt(file: File) {
  const buffer = await file.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { fileName: file.name, mimeType: file.type, contentBase64: btoa(binary) };
}
