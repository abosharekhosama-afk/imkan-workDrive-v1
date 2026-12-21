/** Pure helpers for the platform admin UI (unit-tested, no React). */

export type PlatformRoleName =
  | "PLATFORM_OWNER"
  | "PLATFORM_ADMIN"
  | "BILLING"
  | "SUPPORT"
  | "READ_ONLY";

export const PLATFORM_ROLE_NAMES: PlatformRoleName[] = [
  "PLATFORM_OWNER",
  "PLATFORM_ADMIN",
  "BILLING",
  "SUPPORT",
  "READ_ONLY",
];

/** UI hints only — the backend guard is the real boundary. */
export function canWritePlatformNotes(role: string | undefined): boolean {
  return (
    role === "PLATFORM_OWNER" ||
    role === "PLATFORM_ADMIN" ||
    role === "BILLING" ||
    role === "SUPPORT"
  );
}

export function isPlatformOwner(role: string | undefined): boolean {
  return role === "PLATFORM_OWNER";
}

export function formatBytes(value: string | number | bigint | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const bytes = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB", "TB", "PB"];
  let size = bytes / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && size >= 1024; i += 1) {
    size /= 1024;
    unit = units[i];
  }
  return `${size >= 100 ? size.toFixed(0) : size.toFixed(1)} ${unit}`;
}

/** 0..100 storage usage percent, clamped; null when no limit is known. */
export function storagePercent(
  used: string | number | null | undefined,
  limit: string | number | null | undefined,
): number | null {
  if (used === null || used === undefined || limit === null || limit === undefined) {
    return null;
  }
  const usedNum = Number(used);
  const limitNum = Number(limit);
  if (!Number.isFinite(usedNum) || !Number.isFinite(limitNum) || limitNum <= 0) {
    return null;
  }
  return Math.max(0, Math.min(100, (usedNum / limitNum) * 100));
}
