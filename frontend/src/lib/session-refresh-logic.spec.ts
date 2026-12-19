import assert from "node:assert/strict";
import test from "node:test";
import {
  accessCookieMaxAgeSec,
  assertSecureApiUrl,
  isAccessTokenExpired,
  landingSessionAction,
  readCookieValue,
  shouldClearSessionAfterRefreshFailure,
} from "./session-refresh-logic.ts";

function jwt(expSec: number): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "none" })}.${enc({ exp: expSec })}.sig`;
}

test("expired / near-expiry access tokens are detected, fresh ones are not", () => {
  const now = 1_700_000_000_000;
  assert.equal(isAccessTokenExpired(jwt(now / 1000 - 10), now), true);
  assert.equal(isAccessTokenExpired(jwt(now / 1000 + 10), now), true); // inside 30s skew
  assert.equal(isAccessTokenExpired(jwt(now / 1000 + 3600), now), false);
  assert.equal(isAccessTokenExpired("not-a-jwt", now), false);
  assert.equal(isAccessTokenExpired(null, now), false);
});

test("cookie max-age never outlives the JWT", () => {
  const now = 1_700_000_000_000;
  assert.equal(accessCookieMaxAgeSec(jwt(now / 1000 + 120), 3600, now), 120);
  assert.equal(accessCookieMaxAgeSec(jwt(now / 1000 - 5), 3600, now), 0);
  assert.equal(accessCookieMaxAgeSec("opaque", 3600, now), 3600);
});

test("refresh failure must not clear a session another tab already rotated", () => {
  assert.equal(shouldClearSessionAfterRefreshFailure("old", "old"), true);
  assert.equal(shouldClearSessionAfterRefreshFailure("old", "newer"), false);
  assert.equal(shouldClearSessionAfterRefreshFailure("old", null), false);
  assert.equal(shouldClearSessionAfterRefreshFailure(null, null), false);
});

test("refresh token cookie fallback parsing", () => {
  assert.equal(readCookieValue("a=1; workdrive_refresh_token=abc%20def; b=2", "workdrive_refresh_token"), "abc def");
  assert.equal(readCookieValue("a=1", "workdrive_refresh_token"), null);
});

test("API URL must be https in production / on https pages, localhost dev allowed", () => {
  assert.throws(() => assertSecureApiUrl("http://api.example.com", { production: true }));
  assert.throws(() => assertSecureApiUrl("http://api.example.com", { production: false, pageProtocol: "https:" }));
  assert.doesNotThrow(() => assertSecureApiUrl("https://api.example.com", { production: true }));
  assert.doesNotThrow(() => assertSecureApiUrl("http://localhost:3001", { production: true }));
  assert.doesNotThrow(() => assertSecureApiUrl("http://127.0.0.1:3001", { production: false, pageProtocol: "https:" }));
  assert.doesNotThrow(() => assertSecureApiUrl("http://api.test", { production: false }));
});

test("landing only sends a provably valid session to /files", () => {
  const now = 1_700_000_000_000;
  assert.equal(landingSessionAction(null, false, now), "stay");
  assert.equal(landingSessionAction(jwt(now / 1000 + 3600), false, now), "files");
  assert.equal(landingSessionAction(jwt(now / 1000 + 3600), true, now), "files");
  // Expired access token must prove itself via refresh, never bounce via /files.
  assert.equal(landingSessionAction(jwt(now / 1000 - 3600), true, now), "refresh");
  assert.equal(landingSessionAction(jwt(now / 1000 - 3600), false, now), "stay");
  assert.equal(landingSessionAction(null, true, now), "refresh");
  assert.equal(landingSessionAction("not-a-jwt", true, now), "refresh");
  assert.equal(landingSessionAction("not-a-jwt", false, now), "stay");
});
