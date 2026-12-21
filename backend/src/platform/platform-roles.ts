/**
 * Platform staff role matrix (platform admin plan §3).
 *
 * Platform roles are completely separate from organization membership
 * roles: an organization SUPER_ADMIN has no platform access at all.
 * This module is pure logic so the matrix is unit-testable without a DB.
 */

export const PLATFORM_ROLES = [
  'PLATFORM_OWNER',
  'PLATFORM_ADMIN',
  'BILLING',
  'SUPPORT',
  'READ_ONLY',
] as const;

export type PlatformRoleName = (typeof PLATFORM_ROLES)[number];

export type PlatformAccess =
  | 'read'
  | 'notes:write'
  | 'staff:manage'
  | 'audit'
  | 'support:read'
  | 'support:write'
  | 'support:accounts'
  | 'billing:read'
  | 'billing:write'
  | 'billing:settings'
  | 'usage:read'
  | 'usage:write'
  | 'ops:read'
  | 'ops:write'
  | 'impersonation:request'
  | 'impersonation:approve'
  | 'security:self'
  | 'security:manage';

const MATRIX: Record<PlatformAccess, readonly PlatformRoleName[]> = {
  // Dashboard, organizations, staff list: every active staff role.
  read: ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING', 'SUPPORT', 'READ_ONLY'],
  // Internal notes: everyone except READ_ONLY.
  'notes:write': ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING', 'SUPPORT'],
  // Granting/revoking platform roles: owner only.
  'staff:manage': ['PLATFORM_OWNER'],
  // Audit log: owner/admin/billing in full, support sees only own
  // actions (enforced in the service), READ_ONLY is denied outright.
  audit: ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING', 'SUPPORT'],
  // Support queue: support/admin/owner work it; billing sees escalations
  // (service narrows billing to BILLING-escalated tickets); read-only views.
  'support:read': ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING', 'SUPPORT', 'READ_ONLY'],
  'support:write': ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING', 'SUPPORT'],
  // Creating/inviting/disabling SUPPORT accounts: owner or platform admin.
  'support:accounts': ['PLATFORM_OWNER', 'PLATFORM_ADMIN'],
  // Billing (Phase 2): plans/subscriptions/activations/limits are
  // owner/admin/billing only. SUPPORT and READ_ONLY are restricted:
  // support never sees billing, read-only sees dashboards only.
  'billing:read': ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING'],
  'billing:write': ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING'],
  // Bank/tax collection settings: owner only (plan §3.2).
  'billing:settings': ['PLATFORM_OWNER'],
  // Usage metering/alerts/abuse (§11): owner/admin/billing operate,
  // read-only views; support never sees commercial usage.
  'usage:read': ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING', 'READ_ONLY'],
  'usage:write': ['PLATFORM_OWNER', 'PLATFORM_ADMIN'],
  // Platform operations (§14): flags/announcements/health/maintenance.
  // Everyone reads health; only owner/admin change operations state.
  'ops:read': ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING', 'SUPPORT', 'READ_ONLY'],
  'ops:write': ['PLATFORM_OWNER', 'PLATFORM_ADMIN'],
  // Safe impersonation (§13.3): support/admin/owner may request; only
  // owner/admin approve, and never their own request (service-enforced).
  'impersonation:request': ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'SUPPORT'],
  'impersonation:approve': ['PLATFORM_OWNER', 'PLATFORM_ADMIN'],
  // Own MFA/IP allowlist: every staff member manages their own.
  'security:self': ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING', 'SUPPORT', 'READ_ONLY'],
  // Resetting another staff member's MFA / allowlist: owner/admin.
  'security:manage': ['PLATFORM_OWNER', 'PLATFORM_ADMIN'],
};

export function isPlatformRole(value: unknown): value is PlatformRoleName {
  return (
    typeof value === 'string' &&
    (PLATFORM_ROLES as readonly string[]).includes(value)
  );
}

export function canAccessPlatform(
  role: string | null | undefined,
  access: PlatformAccess,
): boolean {
  if (!isPlatformRole(role)) return false;
  return MATRIX[access].includes(role);
}

/** SUPPORT reads only its own audit rows; other audit readers read all. */
export function auditScopeFor(role: string): 'all' | 'own' | 'none' {
  if (role === 'SUPPORT') return 'own';
  if (canAccessPlatform(role, 'audit')) return 'all';
  return 'none';
}

/** Clamp user-supplied pagination to safe bounds. */
export function clampPagination(
  pageRaw: unknown,
  pageSizeRaw: unknown,
): { page: number; pageSize: number; skip: number; take: number } {
  const pageNum = Number(pageRaw);
  const sizeNum = Number(pageSizeRaw);
  const page =
    Number.isFinite(pageNum) && pageNum >= 1 ? Math.floor(pageNum) : 1;
  const pageSize =
    Number.isFinite(sizeNum) && sizeNum >= 1
      ? Math.min(100, Math.floor(sizeNum))
      : 25;
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}
