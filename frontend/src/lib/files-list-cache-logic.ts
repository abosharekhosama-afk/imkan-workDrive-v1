/**
 * Tenant-keyed stale-while-revalidate cache for file listings, plus the
 * stable tenant key derivation shared with the bootstrap cache.
 *
 * The tenant key is derived from the JWT's `sub` + `org_id` claims (decoded,
 * not verified — it only partitions this in-memory cache; the server still
 * authorizes every revalidation request). Unlike the raw access token, it is
 * stable across token rotation/refresh, so a refreshed session keeps its
 * cache instead of refetching the whole listing. A different user or org
 * produces a different key and can never read the previous tenant's entries;
 * switching tenant also drops all entries.
 */
export function tenantCacheKeyFromToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length === 3) {
    try {
      const payload = parts[1]!.replace(/-/g, "+").replace(/_/g, "/");
      const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
      const json = typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("utf8");
      const claims = JSON.parse(json) as Record<string, unknown>;
      const sub = claims.sub ?? claims.userId ?? claims.id;
      const org = claims.org_id ?? claims.orgId ?? claims.organizationId ?? claims.currentOrganizationId;
      if (typeof sub === "string" && sub) {
        return typeof org === "string" && org ? `${sub}:${org}` : sub;
      }
    } catch { /* fall through to the raw token as key */ }
  }
  return token;
}

export type FilesListCache<T> = {
  /** Stale entry for instant render, or null when absent/expired/other tenant. */
  get: (tenantKey: string | null, viewKey: string) => T | null;
  set: (tenantKey: string | null, viewKey: string, value: T) => void;
  invalidate: (tenantKey: string | null) => void;
};

export function createFilesListCache<T>(options: {
  maxAgeMs: number;
  maxEntries?: number;
  now?: () => number;
}): FilesListCache<T> {
  const now = options.now ?? Date.now;
  const maxEntries = options.maxEntries ?? 24;
  const entries = new Map<string, { value: T; storedAt: number }>();
  let lastTenantKey: string | null = null;

  function scopedKey(tenantKey: string | null, viewKey: string): string | null {
    if (!tenantKey) return null;
    if (lastTenantKey !== null && lastTenantKey !== tenantKey) {
      // Tenant switched in this tab: drop everything from the previous one.
      entries.clear();
    }
    lastTenantKey = tenantKey;
    return `${tenantKey}|${viewKey}`;
  }

  return {
    get(tenantKey, viewKey) {
      const key = scopedKey(tenantKey, viewKey);
      if (!key) return null;
      const entry = entries.get(key);
      if (!entry) return null;
      if (now() - entry.storedAt > options.maxAgeMs) {
        entries.delete(key);
        return null;
      }
      return entry.value;
    },
    set(tenantKey, viewKey, value) {
      const key = scopedKey(tenantKey, viewKey);
      if (!key) return;
      entries.delete(key);
      entries.set(key, { value, storedAt: now() });
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    },
    invalidate(tenantKey) {
      if (!tenantKey) {
        entries.clear();
        return;
      }
      for (const key of [...entries.keys()]) {
        if (key.startsWith(`${tenantKey}|`)) entries.delete(key);
      }
    },
  };
}
