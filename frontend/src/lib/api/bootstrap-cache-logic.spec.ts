import test from "node:test";
import assert from "node:assert/strict";
import { createTenantBootstrapCache } from "./bootstrap-cache-logic.ts";

// Tenant isolation for the workspace-bootstrap cache: a payload fetched for
// one access token (user/org) must never be served to another, concurrent
// callers share one request, and a request that started before an
// invalidation must not repopulate the cache.

test("bootstrap cache is isolated per tenant key", async () => {
  let key: string | null = "token-a";
  let loads = 0;
  const cache = createTenantBootstrapCache({
    ttlMs: 15_000,
    tenantKey: () => key,
    load: async () => {
      loads += 1;
      return { userId: key === "token-b" ? "user-b" : "user-a" };
    },
  });

  const first = await cache.get();
  assert.equal(first.userId, "user-a");
  assert.equal(loads, 1);

  // Same tenant within TTL: cached, no new load. Concurrent callers dedupe.
  const [cached, alsoCached] = await Promise.all([cache.get(), cache.get()]);
  assert.equal(cached.userId, "user-a");
  assert.equal(alsoCached.userId, "user-a");
  assert.equal(loads, 1);
  assert.equal(cache.peek()?.userId, "user-a");

  // Different tenant (login / org switch / token rotation): never served
  // the previous tenant's payload.
  key = "token-b";
  assert.equal(cache.peek(), null);
  const second = await cache.get();
  assert.equal(second.userId, "user-b");
  assert.equal(loads, 2);
});

test("invalidation during an in-flight load wins over the stale response", async () => {
  let loads = 0;
  let release: (() => void) | null = null;
  const cache = createTenantBootstrapCache({
    ttlMs: 15_000,
    tenantKey: () => "token-a",
    load: async () => {
      loads += 1;
      if (loads === 1) {
        await new Promise<void>((resolve) => { release = resolve; });
      }
      return { loads };
    },
  });

  const inflight = cache.get();
  cache.invalidate();
  release?.();
  const stale = await inflight;
  assert.equal(stale.loads, 1);
  // The pre-invalidation response must not have repopulated the cache.
  assert.equal(cache.peek(), null);

  const refetched = await cache.get();
  assert.equal(refetched.loads, 2);
  assert.equal(cache.peek()?.loads, 2);
});

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    map,
    get length() { return map.size; },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  };
}

test("persisted bootstrap: fresh entry survives reload without a load", async () => {
  const storage = fakeStorage();
  let now = 1_000_000;
  let loads = 0;
  const make = () => createTenantBootstrapCache({
    ttlMs: 60_000,
    tenantKey: () => "user-1:org-1",
    storage,
    now: () => now,
    load: async () => { loads += 1; return { loads }; },
  });

  assert.equal((await make().get()).loads, 1);
  assert.equal(storage.map.size, 1);

  // "Reload": a new cache instance over the same sessionStorage serves the
  // persisted payload within the 60s TTL — no network load.
  now += 30_000;
  const reloaded = make();
  assert.equal(reloaded.peek()?.loads, 1);
  assert.equal((await reloaded.get()).loads, 1);
  assert.equal(loads, 1);
});

test("persisted bootstrap: stale entry is served while revalidating (SWR)", async () => {
  const storage = fakeStorage();
  let now = 1_000_000;
  let loads = 0;
  const cache = createTenantBootstrapCache({
    ttlMs: 60_000,
    tenantKey: () => "user-1:org-1",
    storage,
    now: () => now,
    load: async () => { loads += 1; return { loads }; },
  });

  await cache.get();
  now += 61_000; // past TTL, inside the SWR window
  const stale = await cache.get();
  assert.equal(stale.loads, 1); // served immediately…
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(loads, 2); // …while the background revalidation ran
  assert.equal(cache.peek()?.loads, 2);
  assert.equal((await cache.get()).loads, 2);
});

test("persisted bootstrap: entry older than the SWR window is not served", async () => {
  const storage = fakeStorage();
  let now = 1_000_000;
  let loads = 0;
  const make = () => createTenantBootstrapCache({
    ttlMs: 60_000,
    maxStaleMs: 300_000,
    tenantKey: () => "user-1:org-1",
    storage,
    now: () => now,
    load: async () => { loads += 1; return { loads }; },
  });

  await make().get();
  now += 60_000 + 300_000 + 1;
  const reloaded = make();
  assert.equal(reloaded.peek(), null);
  assert.equal((await reloaded.get()).loads, 2);
});

test("invalidation clears the persisted bootstrap for every tenant", async () => {
  const storage = fakeStorage();
  let key: string | null = "user-1:org-1";
  const cache = createTenantBootstrapCache({
    ttlMs: 60_000,
    tenantKey: () => key,
    storage,
    load: async () => ({ user: key }),
  });

  await cache.get();
  assert.equal(storage.map.size, 1);

  // Another tenant never reads the first tenant's persisted payload, and
  // storing theirs prunes the previous tenant's entry.
  key = "user-2:org-1";
  assert.equal(cache.peek(), null);
  await cache.get();
  assert.equal(storage.map.size, 1);
  assert.match([...storage.map.keys()][0]!, /user-2/);

  cache.invalidate();
  assert.equal(storage.map.size, 0);
  assert.equal(cache.peek(), null);
});
