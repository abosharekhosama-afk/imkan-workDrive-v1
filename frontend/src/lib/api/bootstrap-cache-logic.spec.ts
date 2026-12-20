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
