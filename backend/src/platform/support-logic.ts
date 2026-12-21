/** Pure support rules (plan §13) — unit-testable without a DB. */
export const SUPPORT_CATEGORIES = ['TECHNICAL','ACCOUNT','BILLING','LIMITS','OFFICE','SECURITY','OTHER'] as const;
export const SUPPORT_PRIORITIES = ['LOW','NORMAL','HIGH','URGENT'] as const;
export const SUPPORT_STATUSES = ['NEW','IN_PROGRESS','WAITING_CUSTOMER','RESOLVED','CLOSED'] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

/** SLA hours: first response / resolution, by priority. */
export const SLA_HOURS: Record<SupportPriority, { first: number; resolution: number }> = {
  URGENT: { first: 1, resolution: 8 },
  HIGH: { first: 4, resolution: 24 },
  NORMAL: { first: 8, resolution: 72 },
  LOW: { first: 24, resolution: 168 },
};
export function slaDue(priority: SupportPriority, from = new Date()) {
  const h = SLA_HOURS[priority];
  return {
    firstResponseDueAt: new Date(from.getTime() + h.first * 3600_000),
    resolutionDueAt: new Date(from.getTime() + h.resolution * 3600_000),
  };
}
export function slaState(t: { status: string; firstRespondedAt: Date | null; firstResponseDueAt: Date; resolutionDueAt: Date; resolvedAt: Date | null }, now = new Date()) {
  const open = t.status !== 'RESOLVED' && t.status !== 'CLOSED';
  return {
    firstResponseBreached: !t.firstRespondedAt && now > t.firstResponseDueAt,
    resolutionBreached: open && now > t.resolutionDueAt,
    firstResponseDueSoon: !t.firstRespondedAt && !(!t.firstRespondedAt && now > t.firstResponseDueAt) && t.firstResponseDueAt.getTime() - now.getTime() < 3600_000,
  };
}
const TRANSITIONS: Record<SupportStatus, SupportStatus[]> = {
  NEW: ['IN_PROGRESS','WAITING_CUSTOMER','RESOLVED','CLOSED'],
  IN_PROGRESS: ['WAITING_CUSTOMER','RESOLVED','CLOSED'],
  WAITING_CUSTOMER: ['IN_PROGRESS','RESOLVED','CLOSED'],
  RESOLVED: ['IN_PROGRESS','CLOSED'],
  CLOSED: ['IN_PROGRESS'],
};
export function canTransition(from: string, to: string): boolean {
  return (TRANSITIONS[from as SupportStatus] ?? []).includes(to as SupportStatus);
}
export const ATTACHMENT_MAX_BYTES = 2 * 1024 * 1024;
export const ATTACHMENT_MAX_COUNT = 3;
export const ATTACHMENT_MIMES = ['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain','text/csv','application/zip'];
export function validateAttachment(input: { fileName?: unknown; mimeType?: unknown; contentBase64?: unknown }) {
  const fileName = typeof input.fileName === 'string' ? input.fileName.trim().slice(0, 255) : '';
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType.trim().toLowerCase() : '';
  const contentBase64 = typeof input.contentBase64 === 'string' ? input.contentBase64.replace(/^data:[^;]+;base64,/, '') : '';
  if (!fileName || !contentBase64) return { ok: false as const, error: 'Attachment file name and content are required' };
  if (!ATTACHMENT_MIMES.includes(mimeType)) return { ok: false as const, error: 'Attachment type is not allowed' };
  let bytes: Buffer;
  try { bytes = Buffer.from(contentBase64, 'base64'); } catch { return { ok: false as const, error: 'Attachment content is invalid' }; }
  if (!bytes.length || bytes.length > ATTACHMENT_MAX_BYTES) return { ok: false as const, error: 'Attachment exceeds 2MB limit' };
  return { ok: true as const, fileName, mimeType, contentBase64, bytes };
}
export function isValidRating(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;
}
