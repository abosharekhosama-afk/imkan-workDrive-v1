import { apiRequest, ApiError } from "./client";
import { createTenantBootstrapCache } from "./bootstrap-cache-logic.ts";
import { safeSessionStorage, tenantCacheKeyFromToken } from "../files-list-cache-logic.ts";
import type { FavoriteRecord } from "./favorites";
import type { FolderRecord, FileRecord } from "./types";
import type { QuotaOverview } from "./quota";
import { normalizeQuota } from "./quota";
import type { TeamFolderListItem } from "./team-folders";
import type { WorkspacePolicy } from "./organization";

/** User profile returned by /auth/me and /bootstrap. */
export type BootstrapUser = {
  id: string;
  name: string | null;
  email: string;
  status?: string;
  avatarUrl?: string | null;
  currentOrganizationId?: string | null;
  org_id: string;
  role: string;
  membershipId?: string;
  membershipStatus?: string;
};

export type BootstrapRootContents = {
  folders: FolderRecord[];
  files: FileRecord[];
  folderSizes?: Record<string, number> | null;
  folderUpdatedAt?: Record<string, string | null> | null;
  has_more?: boolean;
  next_cursor?: string | null;
};

export type WorkspaceBootstrap = {
  user: BootstrapUser;
  root: BootstrapRootContents;
  favorites: FavoriteRecord[];
  quota: QuotaOverview | null;
  teamFolders: TeamFolderListItem[];
  workspacePolicy: WorkspacePolicy | null;
  generatedAt: string;
};

type RawBootstrap = {
  user: BootstrapUser;
  root?: BootstrapRootContents;
  favorites?: FavoriteRecord[];
  quota?: unknown;
  teamFolders?: { teamFolders?: TeamFolderListItem[] } | TeamFolderListItem[];
  workspacePolicy?: WorkspacePolicy | null;
  generatedAt?: string;
};

const CACHE_TTL_MS = 60_000;

/**
 * Stable per-tenant cache key (JWT sub + org_id claims; see
 * files-list-cache-logic). Stable across access-token rotation, so a
 * refreshed session reuses the bootstrap/files caches instead of refetching
 * everything — the repeat-visit regression where every return to /files
 * paid the full bootstrap + listing waterfall again.
 */
export function currentTenantCacheKey(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const token = window.localStorage.getItem("workdrive_access_token");
    if (token) return tenantCacheKeyFromToken(token);
  } catch { /* private mode */ }
  try {
    const match = document.cookie.match(/(?:^| )workdrive_access_token=([^;]+)/);
    if (match?.[1]) return tenantCacheKeyFromToken(decodeURIComponent(match[1]));
  } catch { /* noop */ }
  return null;
}

function normalize(raw: RawBootstrap): WorkspaceBootstrap {
  const tf = raw.teamFolders;
  const teamFolders = Array.isArray(tf)
    ? tf
    : Array.isArray(tf?.teamFolders)
      ? tf.teamFolders
      : [];

  let quota: QuotaOverview | null = null;
  if (raw.quota && typeof raw.quota === "object") {
    try {
      quota = normalizeQuota(raw.quota as Parameters<typeof normalizeQuota>[0]);
    } catch {
      quota = null;
    }
  }

  return {
    user: raw.user,
    root: raw.root ?? { folders: [], files: [] },
    favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
    quota,
    teamFolders,
    workspacePolicy: raw.workspacePolicy ?? null,
    generatedAt: raw.generatedAt ?? new Date().toISOString(),
  };
}

const bootstrapCache = createTenantBootstrapCache<WorkspaceBootstrap>({
  ttlMs: CACHE_TTL_MS,
  tenantKey: currentTenantCacheKey,
  // Persisted (sessionStorage, tenant-keyed) SWR: repeat visits/reloads in
  // the tab session render from the last bootstrap and revalidate behind
  // the scenes instead of paying the full waterfall again.
  storage: safeSessionStorage(),
  load: async () => normalize(await apiRequest<RawBootstrap>("/bootstrap")),
  onRevalidateError: (error) => {
    // A dead session must not keep serving the stale payload: drop it so
    // the next get() fetches for real and the auth gate sees the 401.
    if (error instanceof ApiError && error.status === 401) {
      bootstrapCache.invalidate();
    }
  },
});

/** Fetch (or reuse in-flight) the workspace bootstrap payload. */
export function getWorkspaceBootstrap(options?: { force?: boolean }): Promise<WorkspaceBootstrap> {
  return bootstrapCache.get(options);
}

/** Invalidate cache after mutations that change root listing / favorites / etc. */
export function invalidateWorkspaceBootstrap(): void {
  bootstrapCache.invalidate();
}

/** Snapshot of the current cache without a network call (may be stale/null). */
export function peekWorkspaceBootstrap(): WorkspaceBootstrap | null {
  return bootstrapCache.peek();
}
