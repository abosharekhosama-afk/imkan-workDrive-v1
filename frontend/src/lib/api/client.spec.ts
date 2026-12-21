import test from "node:test";
import assert from "node:assert/strict";
import { apiRequest, ApiError, parseRetryAfter, retryDelayMs } from "./client.ts";

test("apiRequest sends the bearer token to the API base URL", async () => {
  process.env.NEXT_PUBLIC_DEV_JWT = "jwt-tenant-a";
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://api.test";
  const calls: Array<{ url: string; auth: string | null }> = [];
  globalThis.fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(input),
      auth: headers.get("Authorization"),
    });
    return new Response(JSON.stringify({ folders: [], files: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const body = await apiRequest<{ folders: unknown[] }>("/folders");
  assert.deepEqual(body, { folders: [], files: [] });
  assert.equal(calls[0]?.url, "http://api.test/folders");
  assert.equal(calls[0]?.auth, "Bearer jwt-tenant-a");
});

test("apiRequest fails closed without a token", async () => {
  delete process.env.NEXT_PUBLIC_DEV_JWT;
  await assert.rejects(() => apiRequest("/folders"), (error: unknown) => {
    assert.equal(error instanceof ApiError, true);
    assert.equal((error as ApiError).status, 401);
    return true;
  });
});

test("apiRequest rejects an HTML document returned by an API origin", async () => {
  process.env.NEXT_PUBLIC_DEV_JWT = "jwt-tenant-a";
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://api.test";
  globalThis.fetch = async () => new Response("<!doctype html><html></html>", {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
  await assert.rejects(() => apiRequest("/workflows"), (error: unknown) => {
    assert.equal(error instanceof ApiError, true);
    assert.equal((error as ApiError).status, 502);
    assert.equal((error as ApiError).message, "WORKFLOW_API_INVALID_RESPONSE");
    return true;
  });
});


function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function useTestApi(): void {
  process.env.NEXT_PUBLIC_DEV_JWT = "jwt-tenant-a";
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://api.test";
}

test("concurrent identical GETs dedupe to one network request", async () => {
  useTestApi();
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return jsonResponse({ ok: true });
  };
  const [a, b, c] = await Promise.all([
    apiRequest<{ ok: boolean }>("/bootstrap"),
    apiRequest<{ ok: boolean }>("/bootstrap"),
    apiRequest<{ ok: boolean }>("/bootstrap"),
  ]);
  assert.deepEqual([a, b, c], [{ ok: true }, { ok: true }, { ok: true }]);
  assert.equal(calls, 1);

  // Dedupe is in-flight only, not a cache: a later GET refetches.
  await apiRequest("/bootstrap");
  assert.equal(calls, 2);

  // Different paths are not merged.
  await Promise.all([apiRequest("/folders"), apiRequest("/favorites")]);
  assert.equal(calls, 4);
});

test("GET retries 503 honouring Retry-After, then succeeds", async () => {
  useTestApi();
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) return jsonResponse({ message: "busy" }, 503, { "Retry-After": "0" });
    return jsonResponse({ ok: true });
  };
  assert.deepEqual(await apiRequest("/folders"), { ok: true });
  assert.equal(calls, 2);
});

test("GET retry is capped at 2 and ApiError carries retryAfter", async () => {
  useTestApi();
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return jsonResponse({ message: "slow down" }, 429, { "Retry-After": "0" });
  };
  await assert.rejects(() => apiRequest("/folders"), (error: unknown) => {
    assert.equal(error instanceof ApiError, true);
    assert.equal((error as ApiError).status, 429);
    assert.equal((error as ApiError).retryAfter, 0);
    return true;
  });
  assert.equal(calls, 3);
});

test("GET retries a network failure once and recovers", async () => {
  useTestApi();
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) throw new TypeError("fetch failed");
    return jsonResponse({ ok: true });
  };
  assert.deepEqual(await apiRequest("/folders"), { ok: true });
  assert.equal(calls, 2);
});

test("mutations are never auto-retried on transient statuses", async () => {
  useTestApi();
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return jsonResponse({ message: "busy" }, 503, { "Retry-After": "0" });
  };
  await assert.rejects(
    () => apiRequest("/folders", { method: "POST", body: JSON.stringify({ name: "x" }) }),
    (error: unknown) => error instanceof ApiError && (error as ApiError).status === 503,
  );
  assert.equal(calls, 1);
});

test("parseRetryAfter handles delta-seconds and HTTP-dates", () => {
  assert.equal(parseRetryAfter("5"), 5);
  assert.equal(parseRetryAfter("0"), 0);
  assert.equal(parseRetryAfter(null), undefined);
  assert.equal(parseRetryAfter("nonsense"), undefined);
  const now = Date.parse("2026-12-21T00:00:00Z");
  assert.equal(parseRetryAfter("Mon, 21 Dec 2026 00:00:10 GMT", now), 10);
  assert.equal(parseRetryAfter("Mon, 20 Dec 2026 23:59:00 GMT", now), 0);
});

test("retryDelayMs: Retry-After wins (capped), else exponential backoff + jitter", () => {
  assert.equal(retryDelayMs(0, 2), 2_000);
  assert.equal(retryDelayMs(0, 999), 10_000);
  assert.equal(retryDelayMs(0, undefined, () => 0), 300);
  assert.equal(retryDelayMs(1, undefined, () => 0), 600);
  assert.equal(retryDelayMs(0, undefined, () => 0.999), 300 + 249);
});
