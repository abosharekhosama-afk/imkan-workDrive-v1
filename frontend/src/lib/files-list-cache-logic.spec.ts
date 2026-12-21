import test from "node:test";
import assert from "node:assert/strict";
import { createFilesListCache, tenantCacheKeyFromToken } from "./files-list-cache-logic.ts";

function fakeJwt(claims: Record<string, unknown>): string {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none" })}.${encode(claims)}.signature`;
}

test("tenant key is stable across token rotation but differs per user/org", () => {
  const before = tenantCacheKeyFromToken(fakeJwt({ sub: "user-1", org_id: "org-1", exp: 100 }));
  const afterRefresh = tenantCacheKeyFromToken(fakeJwt({ sub: "user-1", org_id: "org-1", exp: 9999 }));
  const otherOrg = tenantCacheKeyFromToken(fakeJwt({ sub: "user-1", org_id: "org-2", exp: 9999 }));
  const otherUser = tenantCacheKeyFromToken(fakeJwt({ sub: "user-2", org_id: "org-1", exp: 9999 }));
  assert.equal(before, "user-1:org-1");
  assert.equal(afterRefresh, before);
  assert.notEqual(otherOrg, before);
  assert.notEqual(otherUser, before);
  assert.equal(tenantCacheKeyFromToken(null), null);
  assert.equal(tenantCacheKeyFromToken("opaque-token"), "opaque-token");
});

test("files list cache serves stale within max age and isolates tenants", () => {
  let now = 1_000;
  const cache = createFilesListCache<string>({ maxAgeMs: 5_000, now: () => now });
  cache.set("user-1:org-1", "root|{}", "listing-a");
  assert.equal(cache.get("user-1:org-1", "root|{}"), "listing-a");

  // Another tenant can never read it, and the switch drops prior entries.
  assert.equal(cache.get("user-2:org-1", "root|{}"), null);
  assert.equal(cache.get("user-1:org-1", "root|{}"), null);

  cache.set("user-1:org-1", "root|{}", "listing-a2");
  now += 5_001;
  assert.equal(cache.get("user-1:org-1", "root|{}"), null);

  cache.set("user-1:org-1", "root|{}", "listing-a3");
  cache.invalidate("user-1:org-1");
  assert.equal(cache.get("user-1:org-1", "root|{}"), null);
  assert.equal(cache.get(null, "root|{}"), null);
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

test("files list cache persists tenant-keyed and restores after reload", () => {
  const storage = fakeStorage();
  let now = 5_000;
  const make = () => createFilesListCache<string>({
    maxAgeMs: 300_000, storage, now: () => now,
  });

  make().set("user-1:org-1", "root|{}", "listing-a");
  assert.equal(storage.map.size, 1);

  // Reload: new instance, same sessionStorage → instant stale render.
  now += 60_000;
  assert.equal(make().get("user-1:org-1", "root|{}"), "listing-a");
  // Another tenant cannot read it, and the switch prunes it.
  assert.equal(make().get("user-2:org-1", "root|{}"), null);
});

test("files list cache invalidation clears persisted entries", () => {
  const storage = fakeStorage();
  const cache = createFilesListCache<string>({ maxAgeMs: 300_000, storage });
  cache.set("user-1:org-1", "root|{}", "listing-a");
  cache.set("user-1:org-1", "folder-9|{}", "listing-b");
  assert.equal(storage.map.size, 2);

  cache.invalidate("user-1:org-1");
  assert.equal(storage.map.size, 0);
  assert.equal(cache.get("user-1:org-1", "root|{}"), null);

  cache.set("user-1:org-1", "root|{}", "listing-c");
  cache.invalidate(null);
  assert.equal(storage.map.size, 0);
});

test("persisted files list entry expires by max age", () => {
  const storage = fakeStorage();
  let now = 5_000;
  const make = () => createFilesListCache<string>({
    maxAgeMs: 10_000, storage, now: () => now,
  });
  make().set("user-1:org-1", "root|{}", "listing-a");
  now += 10_001;
  assert.equal(make().get("user-1:org-1", "root|{}"), null);
  assert.equal(storage.map.size, 0);
});
