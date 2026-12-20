/**
 * Tenant-isolated single-flight cache for the workspace bootstrap payload.
 *
 * The cached value is keyed by the exact access token that fetched it (the
 * key is held in memory only — never persisted or logged). A different
 * user/org (login, logout, org switch, token rotation) can therefore never
 * be served the previous tenant's root listing, favorites, quota or policy.
 * Invalidation bumps a generation counter so a request that started before a
 * mutation cannot repopulate the cache with pre-mutation data.
 */
export type TenantBootstrapCache<T> = {
  get: (options?: { force?: boolean }) => Promise<T>;
  peek: () => T | null;
  invalidate: () => void;
};

export function createTenantBootstrapCache<T>(options: {
  ttlMs: number;
  tenantKey: () => string | null;
  load: () => Promise<T>;
  now?: () => number;
}): TenantBootstrapCache<T> {
  const now = options.now ?? Date.now;
  let cache: { key: string; payload: T; expiresAt: number } | null = null;
  let inflight: { key: string; promise: Promise<T> } | null = null;
  let generation = 0;

  function get(getOptions?: { force?: boolean }): Promise<T> {
    const force = getOptions?.force === true;
    const key = options.tenantKey();
    if (!force && key && cache && cache.key === key && cache.expiresAt > now()) {
      return Promise.resolve(cache.payload);
    }
    if (!force && key && inflight && inflight.key === key) return inflight.promise;

    const startedGeneration = generation;
    const promise = options
      .load()
      .then((payload) => {
        if (key && generation === startedGeneration && options.tenantKey() === key) {
          cache = { key, payload, expiresAt: now() + options.ttlMs };
        }
        return payload;
      })
      .finally(() => {
        if (inflight?.promise === promise) inflight = null;
      });

    if (key) inflight = { key, promise };
    return promise;
  }

  function peek(): T | null {
    const key = options.tenantKey();
    if (!cache || !key || cache.key !== key) return null;
    if (cache.expiresAt <= now()) return null;
    return cache.payload;
  }

  function invalidate(): void {
    cache = null;
    generation += 1;
  }

  return { get, peek, invalidate };
}
