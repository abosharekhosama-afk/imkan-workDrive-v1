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
  | 'support:accounts';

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
