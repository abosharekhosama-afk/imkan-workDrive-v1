/**
 * Tenant-keyed stale-while-revalidate cache for file listings, plus the
 * stable tenant key derivation shared with the bootstrap cache.
 *
 * The tenant key is derived from the JWT's `sub` + `org_id` claims (decoded,
 * not verified — it only partitions this cache; the server still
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

/**
 * Minimal storage surface for persisted caches (sessionStorage in the
 * browser; a fake in tests). Enumeration is optional but lets invalidation
 * and tenant switches prune every persisted entry, not just the current one.
 */
export type PersistedCacheStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  length?: number;
  key?: (index: number) => string | null;
};

/** sessionStorage when available and writable, else null (SSR/private mode). */
export function safeSessionStorage(): PersistedCacheStorage | null {
  if (typeof window === "undefined") return null;
  try {
    const storage = window.sessionStorage;
    const probe = "__wd_cache_probe__";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

/** All storage keys under `prefix` (empty when storage is not enumerable). */
export function persistedKeysWithPrefix(
  storage: PersistedCacheStorage | null | undefined,
  prefix: string,
): string[] {
  if (!storage || typeof storage.key !== "function" || typeof storage.length !== "number") return [];
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith(prefix)) keys.push(key);
    }
  } catch { /* storage vanished mid-scan */ }
  return keys;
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
  /**
   * Persist entries in sessionStorage so a reload/repeat visit in the same
   * tab session renders instantly (SWR) instead of paying the listing
   * waterfall again. Keys embed the tenant key; another tenant's entries
   * are never read and are pruned on tenant switch/invalidation.
   */
  storage?: PersistedCacheStorage | null;
  storagePrefix?: string;
}): FilesListCache<T> {
  const now = options.now ?? Date.now;
  const maxEntries = options.maxEntries ?? 24;
  const storage = options.storage ?? null;
  const prefix = options.storagePrefix ?? "wd:files-list:v1:";
  const entries = new Map<string, { value: T; storedAt: number }>();
  let lastTenantKey: string | null = null;

  const storageKey = (scoped: string) => `${prefix}${encodeURIComponent(scoped)}`;

  function prunePersisted(keepTenantKey: string | null): void {
    if (!storage) return;
    for (const key of persistedKeysWithPrefix(storage, prefix)) {
      let scoped = "";
      try { scoped = decodeURIComponent(key.slice(prefix.length)); } catch { scoped = ""; }
      if (!keepTenantKey || !scoped.startsWith(`${keepTenantKey}|`)) {
        try { storage.removeItem(key); } catch { /* noop */ }
      }
    }
  }

  function scopedKey(tenantKey: string | null, viewKey: string): string | null {
    if (!tenantKey) return null;
    if (lastTenantKey !== tenantKey) {
      // Tenant switched in this tab (or first use after reload as another
      // tenant): drop everything from the previous one, memory + persisted.
      entries.clear();
      prunePersisted(tenantKey);
    }
    lastTenantKey = tenantKey;
    return `${tenantKey}|${viewKey}`;
  }

  function readPersisted(key: string): { value: T; storedAt: number } | null {
    if (!storage) return null;
    try {
      const raw = storage.getItem(storageKey(key));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { value?: T; storedAt?: unknown };
      if (typeof parsed.storedAt !== "number" || !("value" in parsed)) {
        storage.removeItem(storageKey(key));
        return null;
      }
      return { value: parsed.value as T, storedAt: parsed.storedAt };
    } catch {
      return null;
    }
  }

  return {
    get(tenantKey, viewKey) {
      const key = scopedKey(tenantKey, viewKey);
      if (!key) return null;
      let entry = entries.get(key);
      if (!entry) {
        // Reload within the tab session: restore the persisted first page.
        entry = readPersisted(key) ?? undefined;
        if (entry) entries.set(key, entry);
      }
      if (!entry) return null;
      if (now() - entry.storedAt > options.maxAgeMs) {
        entries.delete(key);
        try { storage?.removeItem(storageKey(key)); } catch { /* noop */ }
        return null;
      }
      return entry.value;
    },
    set(tenantKey, viewKey, value) {
      const key = scopedKey(tenantKey, viewKey);
      if (!key) return;
      const storedAt = now();
      entries.delete(key);
      entries.set(key, { value, storedAt });
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
        try { storage?.removeItem(storageKey(oldest)); } catch { /* noop */ }
      }
      try {
        storage?.setItem(storageKey(key), JSON.stringify({ value, storedAt }));
      } catch { /* quota/private mode: in-memory entry still applies */ }
    },
    invalidate(tenantKey) {
      if (!tenantKey) {
        entries.clear();
        prunePersisted(null);
        return;
      }
      for (const key of [...entries.keys()]) {
        if (key.startsWith(`${tenantKey}|`)) entries.delete(key);
      }
      if (storage) {
        // Clear this tenant's persisted entries (enumerable storage), so a
        // mutation cannot resurrect a pre-mutation listing after reload.
        for (const key of persistedKeysWithPrefix(storage, prefix)) {
          let scoped = "";
          try { scoped = decodeURIComponent(key.slice(prefix.length)); } catch { scoped = ""; }
          if (scoped.startsWith(`${tenantKey}|`)) {
            try { storage.removeItem(key); } catch { /* noop */ }
          }
        }
      }
    },
  };
}
