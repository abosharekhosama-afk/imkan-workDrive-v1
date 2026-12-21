import {
  persistedKeysWithPrefix,
  type PersistedCacheStorage,
} from "../files-list-cache-logic.ts";

/**
 * Tenant-isolated single-flight cache for the workspace bootstrap payload.
 *
 * The cached value is keyed by the tenant key (JWT sub + org_id; see
 * files-list-cache-logic). A different user/org (login, logout, org switch)
 * can therefore never be served the previous tenant's root listing,
 * favorites, quota or policy. Invalidation bumps a generation counter so a
 * request that started before a mutation cannot repopulate the cache with
 * pre-mutation data, and clears the persisted copy too.
 *
 * Persistence: with `storage` (sessionStorage) the payload survives reloads
 * within the tab session. Fresh entries (within `ttlMs`) are served without
 * a network call; stale entries up to `maxStaleMs` are served immediately
 * while a background revalidation refreshes them (stale-while-revalidate).
 * Older entries are never served — `get()` awaits a fresh load instead.
 */
export type TenantBootstrapCache<T> = {
  get: (options?: { force?: boolean }) => Promise<T>;
  peek: () => T | null;
  invalidate: () => void;
};

type CacheEntry<T> = { key: string; payload: T; storedAt: number; expiresAt: number };

export function createTenantBootstrapCache<T>(options: {
  ttlMs: number;
  /** How long past the TTL a stale entry may still be served (SWR window). */
  maxStaleMs?: number;
  tenantKey: () => string | null;
  load: () => Promise<T>;
  now?: () => number;
  storage?: PersistedCacheStorage | null;
  storagePrefix?: string;
  /** Background (SWR) revalidation failed; the stale entry was kept. */
  onRevalidateError?: (error: unknown) => void;
}): TenantBootstrapCache<T> {
  const now = options.now ?? Date.now;
  const maxStaleMs = options.maxStaleMs ?? options.ttlMs * 5;
  const storage = options.storage ?? null;
  const prefix = options.storagePrefix ?? "wd:bootstrap:v1:";
  let cache: CacheEntry<T> | null = null;
  let lastSeenTenant: string | null = null;
  let inflight: { key: string; promise: Promise<T> } | null = null;
  let generation = 0;

  const storageKey = (tenantKey: string) => `${prefix}${encodeURIComponent(tenantKey)}`;

  function prunePersisted(keepTenantKey: string | null): void {
    if (!storage) return;
    for (const key of persistedKeysWithPrefix(storage, prefix)) {
      let tenant = "";
      try { tenant = decodeURIComponent(key.slice(prefix.length)); } catch { tenant = ""; }
      if (!keepTenantKey || tenant !== keepTenantKey) {
        try { storage.removeItem(key); } catch { /* noop */ }
      }
    }
  }

  function persist(entry: CacheEntry<T>): void {
    if (!storage) return;
    // Never leave another tenant's payload sitting in sessionStorage.
    prunePersisted(entry.key);
    try {
      storage.setItem(
        storageKey(entry.key),
        JSON.stringify({ payload: entry.payload, storedAt: entry.storedAt }),
      );
    } catch { /* quota/private mode: in-memory entry still applies */ }
  }

  function readPersisted(tenantKey: string): CacheEntry<T> | null {
    if (!storage) return null;
    try {
      const raw = storage.getItem(storageKey(tenantKey));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { payload?: T; storedAt?: unknown };
      if (typeof parsed.storedAt !== "number" || !("payload" in parsed)) {
        storage.removeItem(storageKey(tenantKey));
        return null;
      }
      return {
        key: tenantKey,
        payload: parsed.payload as T,
        storedAt: parsed.storedAt,
        expiresAt: parsed.storedAt + options.ttlMs,
      };
    } catch {
      return null;
    }
  }

  /** Current entry for this tenant, restoring the persisted copy if needed. */
  function currentEntry(tenantKey: string): CacheEntry<T> | null {
    if (lastSeenTenant !== tenantKey) {
      // First use / tenant switch (incl. reload as another user): another
      // tenant's persisted payload must not linger in sessionStorage.
      lastSeenTenant = tenantKey;
      prunePersisted(tenantKey);
    }
    if (cache && cache.key === tenantKey) return cache;
    const restored = readPersisted(tenantKey);
    if (restored) cache = restored;
    return restored;
  }

  function startLoad(key: string | null, background: boolean): Promise<T> {
    if (key && inflight && inflight.key === key) return inflight.promise;
    const startedGeneration = generation;
    const promise = options
      .load()
      .then((payload) => {
        if (key && generation === startedGeneration && options.tenantKey() === key) {
          const storedAt = now();
          cache = { key, payload, storedAt, expiresAt: storedAt + options.ttlMs };
          persist(cache);
        }
        return payload;
      })
      .catch((error: unknown) => {
        if (background) options.onRevalidateError?.(error);
        throw error;
      })
      .finally(() => {
        if (inflight?.promise === promise) inflight = null;
      });
    if (key) inflight = { key, promise };
    return promise;
  }

  function get(getOptions?: { force?: boolean }): Promise<T> {
    const force = getOptions?.force === true;
    const key = options.tenantKey();
    if (!force && key) {
      const entry = currentEntry(key);
      if (entry) {
        const age = now() - entry.storedAt;
        if (age < options.ttlMs) return Promise.resolve(entry.payload);
        if (age < options.ttlMs + maxStaleMs) {
          // SWR: serve stale now, revalidate in the background (deduped).
          // The background promise's rejection is reported via
          // onRevalidateError and must not become an unhandled rejection.
          void startLoad(key, true).catch(() => undefined);
          return Promise.resolve(entry.payload);
        }
      }
      if (inflight && inflight.key === key) return inflight.promise;
    }
    return startLoad(key, false);
  }

  function peek(): T | null {
    const key = options.tenantKey();
    if (!key) return null;
    const entry = currentEntry(key);
    if (!entry) return null;
    // Instant-render snapshot: stale within the SWR window is fine, older
    // data is not shown at all.
    if (now() - entry.storedAt >= options.ttlMs + maxStaleMs) return null;
    return entry.payload;
  }

  function invalidate(): void {
    cache = null;
    generation += 1;
    // Invalidation clears the persisted copy for every tenant, so a
    // pre-mutation payload cannot resurrect after reload or tenant switch.
    prunePersisted(null);
    const key = options.tenantKey();
    if (storage && key) {
      try { storage.removeItem(storageKey(key)); } catch { /* noop */ }
    }
  }

  return { get, peek, invalidate };
}
