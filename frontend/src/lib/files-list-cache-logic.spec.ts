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
